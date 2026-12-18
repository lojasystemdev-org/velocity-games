import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { confirm, createState, draw, load, save, type DrawError, type State } from '@/lib/sorteo';
import { prizeImage } from '@/lib/prizeImages';
import { easeOutQuart, fitLabel, indexAtPointer, segmentPath, segmentTone, targetRotation } from '@/lib/wheel';

const errorMessages: Record<DrawError, string> = {
  prizeNotFound: 'No se encontró el premio.',
  prizeAwarded: 'Este premio ya tiene ganador.',
  pendingDraw: 'Confirma primero si el candidato está presente.',
  noParticipants: 'No quedan participantes para sortear.',
  noPendingDraw: 'No hay un candidato pendiente.',
};

// Velocity wheel tones, in the order of the visual guide. Names are navy on tones 1 and 3, white on the rest.
const wheelTones = ['#A9D2FA', '#0B63BD', '#62A8EC', '#003F82', '#2F86DC'];
const confettiColors = ['#0059AF', '#00B988', '#45E0B8', '#A9D2FA', '#2F86DC', '#FFFFFF'];

const spinDurationMs = 9000;
const spinTurns = 8;
const wheelRadius = 497;
const hubRadius = 132;
const labelInner = hubRadius + 10;
const labelOuter = wheelRadius - 14;
const bulbCount = 24;
const desktopQuery = '(width > 1000px)';

const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-velocity-green';
const buttonBase = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full ${focusRing} disabled:cursor-not-allowed motion-safe:transition`;
const primaryButton = `${buttonBase} px-6 font-extrabold text-white shadow-[0_8px_20px_rgb(0_89_175/0.3)] enabled:active:scale-[0.98] disabled:bg-[#5d97d3] disabled:shadow-none`;
const blue = 'bg-velocity enabled:hover:bg-velocity-light';
const softButton = `${buttonBase} font-semibold disabled:opacity-50`;
const soft = 'bg-velocity-sky text-velocity enabled:hover:bg-velocity-line';
const textarea = `mt-1 w-full rounded-2xl border border-velocity-line bg-velocity-sky/60 p-3 text-sm text-velocity-ink placeholder:text-slate-400 ${focusRing}`;

type Celebration = { name: string; prize: string };
type ConfettiPiece = { id: number; left: number; delay: number; drift: number; spin: number; color: string; size: number; round: boolean };

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function makeConfetti(): ConfettiPiece[] {
  return Array.from({ length: 160 }, (_, id) => ({
    id,
    left: Math.random() * 100,
    delay: Math.random() * 1.2,
    drift: (Math.random() - 0.5) * 300,
    spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 900),
    color: confettiColors[id % confettiColors.length],
    size: 7 + Math.random() * 9,
    round: Math.random() > 0.6,
  }));
}

// Small Web Audio synth: no audio files needed.
function useSound() {
  const context = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);

  function audio() {
    if (muted) return null;
    context.current ??= new AudioContext();
    if (context.current.state === 'suspended') void context.current.resume();
    return context.current;
  }

  function tone(frequency: number, start: number, duration: number, type: OscillatorType, volume: number) {
    const ctx = audio();
    if (!ctx) return;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, ctx.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(ctx.currentTime + start);
    oscillator.stop(ctx.currentTime + start + duration);
  }

  return {
    muted,
    setMuted,
    unlock: () => audio(),
    tick: () => tone(1400, 0, 0.04, 'square', 0.04),
    reveal: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.25, 'triangle', 0.15)),
    fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.13, i === 5 ? 0.9 : 0.22, 'triangle', 0.18)),
  };
}

function PrizePicture({ name, className = '' }: { name: string; className?: string }) {
  const src = prizeImage(name);
  if (src) return <img src={src} alt="" draggable={false} className={`object-contain ${className}`} />;
  return <span aria-hidden="true" className={`grid place-items-center leading-none ${className}`}><span className="text-[0.7em]">🎁</span></span>;
}

export default function Sorteo() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedPrizeId, setSelectedPrizeId] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const [resetArmed, setResetArmed] = useState(false);
  const rotation = useRef(0);
  const wheelRef = useRef<SVGGElement>(null);
  const pointerRef = useRef<SVGGElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const signRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const sound = useSound();

  useEffect(() => {
    try {
      setState(load(window.localStorage));
    } catch {
      setError('No se pudo leer el sorteo guardado en este navegador.');
    }
    return () => cancelAnimationFrame(frameRef.current);
  }, []);

  // Reset needs a second tap within a few seconds.
  useEffect(() => {
    if (!resetArmed) return;
    const timer = window.setTimeout(() => setResetArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [resetArmed]);

  const participants = state?.participants ?? [];
  const prizes = state?.prizes ?? [];
  const pending = state?.pending;
  const candidate = participants.find(entry => entry.id === pending?.participantId);
  const pendingPrize = prizes.find(entry => entry.id === pending?.prizeId);
  const activePrize = prizes.find(prize => prize.id === selectedPrizeId && prize.winner === null) ?? prizes.find(prize => prize.winner === null);
  const awarded = prizes.filter(prize => prize.winner !== null);
  const finished = prizes.length > 0 && !activePrize;
  const canSpin = !!state && !spinning && !pending && !celebration && !!activePrize && participants.length > 0;
  const featuredPrize = activePrize ?? awarded[0];

  // The marquee text is written imperatively while spinning; otherwise it shows the resting message.
  useEffect(() => {
    if (spinning || !nameRef.current) return;
    nameRef.current.textContent = candidate?.name ??
      (finished ? '¡Sorteo terminado!' : !prizes.length ? 'Carga las listas' : participants.length ? '¿Quién ganará?' : 'Sin participantes');
  }, [spinning, candidate, finished, prizes.length, participants.length]);

  function apply(result: ReturnType<typeof draw>, message = '') {
    setNotice('');
    if ('error' in result) {
      setError(errorMessages[result.error]);
      return false;
    }
    try {
      save(result, window.localStorage);
      setState(result);
      setError('');
      setNotice(message);
      return true;
    } catch {
      setError('No se pudo guardar el sorteo. No se aplicó el cambio.');
      return false;
    }
  }

  function setRotation(degrees: number) {
    rotation.current = degrees;
    wheelRef.current?.setAttribute('transform', `rotate(${degrees})`);
  }

  function spin() {
    if (!state || !canSpin || !activePrize) return;
    const result = draw(state, activePrize.id);
    if ('error' in result || !result.pending) {
      apply(result);
      return;
    }
    sound.unlock();
    const reduced = prefersReducedMotion();
    // On phones and tablets the page scrolls down to the marquee so the audience follows the names.
    if (!window.matchMedia(desktopQuery).matches) signRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    const count = state.participants.length;
    const winnerIndex = state.participants.findIndex(entry => entry.id === result.pending?.participantId);
    const from = rotation.current;
    // A random stop inside the segment avoids always landing dead center.
    const to = targetRotation(from, winnerIndex, count, spinTurns, Math.random() * 0.7 - 0.35);
    const names = state.participants.map(entry => entry.name);

    if (reduced) {
      setRotation(to);
      if (apply(result)) sound.reveal();
      return;
    }

    setSpinning(true);
    setNotice('');
    setError('');
    const start = performance.now();
    let lastIndex = -1;
    const frame = (now: number) => {
      const progress = Math.min(1, (now - start) / spinDurationMs);
      const current = from + (to - from) * easeOutQuart(progress);
      setRotation(current);
      const index = indexAtPointer(current, count);
      if (index !== lastIndex) {
        lastIndex = index;
        if (nameRef.current) nameRef.current.textContent = names[index];
        sound.tick();
        pointerRef.current?.animate([{ transform: 'rotate(-16deg)' }, { transform: 'rotate(0deg)' }], { duration: 140, easing: 'ease-out' });
      }
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(frame);
        return;
      }
      setSpinning(false);
      if (apply(result)) sound.reveal();
    };
    frameRef.current = requestAnimationFrame(frame);
  }

  function handlePresent() {
    if (!state || !candidate || !pendingPrize) return;
    if (!apply(confirm(state, true), `¡${candidate.name} ganó ${pendingPrize.name}!`)) return;
    setCelebration({ name: candidate.name, prize: pendingPrize.name });
    sound.fanfare();
    if (!prefersReducedMotion()) {
      setConfetti(makeConfetti());
      window.setTimeout(() => setConfetti([]), 5000);
    }
  }

  function handleLoad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || state.pending || spinning) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const next = createState(String(data.get('participants')), String(data.get('prizes')));
    if (!next.participants.length || !next.prizes.length) {
      setNotice('');
      setError('Ingresa al menos un participante y un premio.');
      return;
    }
    if ((state.participants.length || state.prizes.length) &&
        !window.confirm('¿Reemplazar el sorteo actual? Se perderán sus listas y resultados.')) return;
    if (apply(next, 'Listas guardadas. Empieza un sorteo nuevo.')) form.reset();
  }

  function handleReset(form: HTMLFormElement | null) {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setResetArmed(false);
    setCelebration(null);
    if (apply(createState('', ''), 'Sorteo reiniciado.')) form?.reset();
  }

  // Space bar spins, so the presenter can drive the show from a clicker or keyboard.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest('textarea, input, button, select, summary, a')) return;
      event.preventDefault();
      spin();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => setError('El navegador no permitió la pantalla completa.'));
  }

  const count = participants.length;
  const segmentSize = 360 / Math.max(count, 1);
  const labelMid = (labelInner + labelOuter) / 2;
  const labelMax = Math.min(30, (segmentSize * Math.PI / 180) * labelMid * 0.8);
  const actionLabel = spinning ? 'Girando…' : 'Girar la ruleta';

  function actionButton(className: string) {
    return (
      <button type="button" onClick={spin} disabled={!canSpin} className={`${primaryButton} ${blue} ${className}`}>
        {actionLabel}<span aria-hidden="true">→</span>
      </button>
    );
  }

  return (
    <div className="min-h-dvh bg-[linear-gradient(155deg,#fff_30%,#E6F1FC_68%,#CDEFE7)] font-montserrat text-velocity-ink desk:flex desk:h-dvh desk:overflow-hidden">
      {confetti.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] overflow-hidden">
          {confetti.map(piece => (
            <span key={piece.id}
              className={`absolute top-0 animate-confetti ${piece.round ? 'rounded-full' : 'rounded-sm'}`}
              style={{
                left: `${piece.left}%`, width: piece.size, height: piece.round ? piece.size : piece.size * 0.45,
                backgroundColor: piece.color, animationDelay: `${piece.delay}s`,
                ['--drift' as string]: `${piece.drift}px`, ['--spin' as string]: `${piece.spin}deg`,
              }} />
          ))}
        </div>
      )}

      <main className="grid content-start gap-x-8 gap-y-4 px-[max(1rem,env(safe-area-inset-left))] pb-6 pt-[max(1rem,env(safe-area-inset-top))] land:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] land:gap-y-2 desk:min-w-0 desk:flex-1 desk:grid-cols-[minmax(14rem,24rem)_minmax(0,1fr)] desk:grid-rows-[auto_minmax(0,1fr)] desk:px-8 desk:py-6">
        <a href="/" aria-label="Volver"
          className={`${softButton} ${soft} z-10 col-start-1 row-start-1 size-11 justify-self-start self-center land:w-auto land:px-4 desk:w-auto desk:px-4`}>
          <span aria-hidden="true" className="text-xl leading-none">‹</span>
          <span className="hidden text-sm land:inline desk:inline">Volver</span>
        </a>

        <header className="relative col-start-1 row-start-1 flex h-14 items-center justify-center land:col-span-2 land:h-11 desk:col-start-2 desk:h-[3.25rem]">
          <img src="/sorteo/velocity-logo.svg" alt="Velocity, internet y televisión por fibra" className="h-full w-auto" />
          <div className="absolute right-0 flex gap-2">
            <button type="button" onClick={() => sound.setMuted(!sound.muted)} aria-pressed={sound.muted}
              className={`${softButton} ${soft} size-11`} aria-label={sound.muted ? 'Activar sonido' : 'Silenciar'}>
              <span aria-hidden="true">{sound.muted ? '🔇' : '🔊'}</span>
            </button>
            <button type="button" onClick={toggleFullscreen} className={`${softButton} ${soft} size-11`} aria-label="Pantalla completa">
              <span aria-hidden="true">⛶</span>
            </button>
          </div>
        </header>

        {/* Intro: title and the prize being drawn. */}
        <section aria-label="Premio en juego" className="flex flex-col items-center text-center land:items-start land:text-left desk:row-start-2 desk:items-start desk:self-center desk:text-left">
          <h1 className="text-[2.5rem] font-extrabold leading-none tracking-[-0.025em] text-velocity land:text-[1.75rem] desk:text-[3.25rem]">
            Gran <span className="text-velocity-green">sorteo</span>
          </h1>
          <p className="mt-1 text-sm">{finished ? 'Todos los premios tienen ganador' : 'Ahora sorteamos'}</p>
          {featuredPrize ? (
            <>
              <div className="relative my-3 grid w-full place-items-center land:place-items-start desk:my-4 desk:place-items-start">
                <div aria-hidden="true" className="absolute inset-[10%] rounded-full bg-velocity-mint/25 blur-3xl" />
                <PrizePicture key={featuredPrize.id} name={featuredPrize.name}
                  className="relative h-44 w-full animate-pop-in text-[9rem] land:h-28 land:w-auto land:max-w-full land:text-[6rem] desk:h-[18.75rem] desk:w-auto desk:max-w-full desk:text-[14rem]" />
              </div>
              <p className={`text-xl font-extrabold tracking-[-0.01em] land:text-lg desk:text-[1.5rem] ${finished ? 'text-velocity-green' : 'text-velocity'}`}>
                {finished ? '¡Felicitaciones a los ganadores!' : featuredPrize.name}
              </p>
            </>
          ) : <p className="my-6 text-velocity">Carga los premios en “Configurar listas”.</p>}
          <div className="mt-6 hidden w-full max-w-[24rem] land:mt-3 land:block desk:block">{actionButton('h-12 w-full text-base desk:h-[3.5rem] desk:text-[1.125rem]')}</div>
        </section>

        {/* Stage: marquee, wheel and controls. */}
        <section aria-label="Ruleta" className="flex min-h-0 flex-col items-center land:col-start-2 land:row-start-2 desk:col-start-2 desk:row-start-2">
          {error && <p role="alert" className="mb-3 w-full max-w-[36rem] animate-fade-up rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-center text-sm font-semibold text-rose-700">{error}</p>}
          <p role="status" className="sr-only">{notice}</p>

          {/* Marquee: the name under the pointer, big enough for a projector. */}
          <div ref={signRef}
            className={`w-full max-w-[36rem] scroll-mt-4 rounded-[1.5rem] bg-[linear-gradient(135deg,#0A6CCB,#00468F)] px-4 py-2.5 text-center text-white shadow-[0_10px_30px_rgb(0_70_143/0.35)] land:py-1.5 desk:min-h-[5.2rem] desk:py-3 ${spinning ? 'motion-safe:animate-sign-glow' : ''}`}>
            <p className="truncate text-sm">
              {finished ? 'Todos los premios fueron entregados' : activePrize ? <>Jugando por: <strong className="font-extrabold">{activePrize.name}</strong></> : 'Sin premios cargados'}
            </p>
            <span ref={nameRef} aria-live="off" className="block truncate pb-0.5 text-[1.75rem] font-extrabold leading-tight tracking-[-0.015em] land:text-xl desk:text-[2.125rem]" />
          </div>

          <div className="mt-3 grid w-full place-items-center desk:mt-4 desk:min-h-0 desk:flex-1 desk:[container-type:size]">
            <div className="relative aspect-square w-full max-w-[38.5rem] @container land:max-w-[calc(100dvh-10.5rem)] desk:w-[min(100cqw,100cqh)] desk:max-w-none">
              <div aria-hidden="true" className={`absolute inset-[4%] rounded-full bg-[radial-gradient(circle,rgb(69_224_184/0.45),rgb(10_108_203/0.25)_60%,transparent_72%)] blur-2xl ${spinning ? 'motion-safe:animate-pulse' : ''}`} />
              <svg viewBox="-575 -575 1150 1150" className="relative size-full drop-shadow-[0_18px_30px_rgb(0_70_143/0.35)]" role="img"
                aria-label={`Ruleta con ${count} participantes`}>
                <defs>
                  <linearGradient id="velocity-rim" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#0A6CCB" />
                    <stop offset="100%" stopColor="#00468F" />
                  </linearGradient>
                </defs>

                <circle r="558" fill="#fff" />
                <circle r="546" fill="url(#velocity-rim)" />
                {Array.from({ length: bulbCount }, (_, i) => {
                  const angle = (i / bulbCount) * Math.PI * 2;
                  return (
                    <circle key={i} cx={522 * Math.sin(angle)} cy={-522 * Math.cos(angle)} r="9" fill="#fff"
                      className={spinning ? 'animate-bulb-fast' : 'animate-bulb'} style={{ animationDelay: i % 2 ? '0s' : spinning ? '0.12s' : '0.6s' }} />
                  );
                })}

                <g ref={wheelRef} transform={`rotate(${rotation.current})`}>
                  {count ? participants.map((entry, i) => {
                    const tone = segmentTone(i, count);
                    const angle = (i + 0.5) * segmentSize;
                    // Names on the left half are flipped so they never read upside down.
                    const flip = angle > 180;
                    const label = fitLabel(entry.name, labelOuter - labelInner, labelMax, Math.min(12, labelMax));
                    return (
                      <g key={entry.id}>
                        <path d={count === 1 ? `M0 ${-wheelRadius} A${wheelRadius} ${wheelRadius} 0 1 1 0 ${wheelRadius} A${wheelRadius} ${wheelRadius} 0 1 1 0 ${-wheelRadius}Z` : segmentPath(i, count, wheelRadius)}
                          fill={wheelTones[tone]} stroke="#fff" strokeWidth={count > 40 ? 1.5 : 4} />
                        <text transform={`rotate(${angle}) translate(0 ${-labelMid}) rotate(${flip ? 90 : -90})`}
                          fontSize={label.size} fontWeight="800" textAnchor="middle" dominantBaseline="central"
                          fill={tone === 0 || tone === 2 ? '#00264F' : '#ffffff'}>
                          {label.text}
                        </text>
                      </g>
                    );
                  }) : <circle r={wheelRadius} fill="#A9D2FA" />}
                </g>

                <circle r={wheelRadius} fill="none" stroke="#fff" strokeWidth="6" />
                <circle r={hubRadius} fill="#fff" style={{ filter: 'drop-shadow(0 6px 10px rgb(0 38 79 / 0.3))' }} />

                {/* Pointer, pivoting near its top so it kicks on every name. */}
                <g transform="translate(0 -522)">
                  <g ref={pointerRef} style={{ transformOrigin: '50% 20%', transformBox: 'fill-box' }}>
                    <path d="M-34 -44 L34 -44 L0 46 Z" fill="#00B988" stroke="#fff" strokeWidth="10" strokeLinejoin="round" />
                    <circle cy="-22" r="10" fill="#45E0B8" />
                  </g>
                </g>
              </svg>

              <button type="button" onClick={spin} disabled={!canSpin} aria-label="Girar la ruleta"
                className={`absolute left-1/2 top-1/2 grid size-[21%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#0A6CCB,#00468F)] text-[5.2cqw] font-extrabold uppercase text-white shadow-[inset_0_-4px_0_rgb(0_0_0/0.2)] ${focusRing} enabled:hover:scale-105 enabled:active:scale-95 disabled:cursor-not-allowed motion-safe:transition-transform`}>
                {spinning ? '…' : 'Girar'}
              </button>
            </div>
          </div>

          <p className="mt-3 text-center text-xs desk:text-sm">
            {count} {count === 1 ? 'participante' : 'participantes'} en la ruleta<span className="hidden desk:inline"> · pulsa <kbd className="rounded-md bg-velocity-sky font-montserrat px-1.5 py-0.5 font-semibold text-velocity">Espacio</kbd> o el botón central para girar</span>
          </p>
          <div className="mt-4 w-full max-w-[24rem] land:hidden desk:hidden">{actionButton('h-12 w-full text-base')}</div>
        </section>
      </main>

      <aside aria-label="Premios"
        className="border-velocity-line bg-white px-[max(1rem,env(safe-area-inset-right))] py-6 shadow-[0_-10px_30px_rgb(0_70_143/0.08)] desk:h-dvh desk:w-[24rem] desk:shrink-0 desk:overflow-y-auto desk:border-l desk:p-[1.5rem] desk:shadow-[-10px_0_30px_rgb(0_70_143/0.08)]">
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <h2 className="text-xl font-extrabold tracking-[-0.01em] text-velocity desk:text-[1.5rem]">Premios</h2>
          <span className="text-xs">{awarded.length} de {prizes.length} sorteados</span>
        </div>

        {prizes.length ? (
          <ul className="space-y-2">
            {prizes.map(prize => {
              const won = prize.winner !== null;
              const active = prize.id === activePrize?.id;
              return (
                <li key={prize.id}>
                  <button type="button" disabled={won || spinning || !!pending} onClick={() => setSelectedPrizeId(prize.id)} aria-pressed={active}
                    className={`flex min-h-[4.6rem] w-full items-center gap-3 rounded-[1.25rem] border px-3 py-2 text-left ${focusRing} motion-safe:transition ${
                      active ? 'border-velocity bg-velocity text-white shadow-[0_8px_20px_rgb(0_89_175/0.3)]'
                        : won ? 'border-velocity-line bg-velocity-sky/70' : 'border-velocity-line bg-white enabled:hover:border-velocity-light enabled:hover:shadow-md'} disabled:cursor-default`}>
                    <span className={`grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl p-1 ${active ? 'bg-white/15' : 'bg-velocity-sky'}`}>
                      <PrizePicture name={prize.name} className="size-full min-h-0 text-[2.5rem]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className={`block break-words text-[0.9375rem] font-extrabold leading-tight ${active ? '' : 'text-velocity'}`}>{prize.name}</strong>
                      <span className={`text-xs ${active ? 'text-white/85' : ''}`}>
                        {won ? `Ganó ${prize.winner}` : active ? 'Sorteando ahora' : 'Pendiente'}
                      </span>
                    </span>
                    {won ? (
                      <span aria-label="Entregado" className="grid size-6 shrink-0 place-items-center rounded-full bg-velocity-green text-xs font-extrabold text-white">✓</span>
                    ) : <span aria-hidden="true" className={`shrink-0 text-xl ${active ? 'text-white' : 'text-velocity'}`}>›</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm">No hay premios cargados.</p>}

        <details className="mt-5 rounded-[1.25rem] border border-velocity-line p-4" open={!prizes.length}>
          <summary className={`cursor-pointer rounded-lg font-extrabold text-velocity ${focusRing}`}>Configurar listas</summary>
          <form onSubmit={handleLoad} className="mt-3">
            <fieldset disabled={!!pending || spinning} className="space-y-3 disabled:opacity-60">
              <legend className="text-xs">Escribe uno por línea. Al guardar empieza un sorteo nuevo.</legend>
              <label className="block text-sm font-semibold text-velocity">Participantes<textarea name="participants" rows={6} placeholder={'Ana Torres\nLuis Cabrera\nMaría Ordóñez'} className={textarea} /></label>
              <label className="block text-sm font-semibold text-velocity">Premios<textarea name="prizes" rows={4} placeholder={'Caja navideña\nGift card Elite Gym'} className={textarea} /></label>
              <button type="submit" className={`${primaryButton} ${blue} w-full text-sm`}>Guardar listas</button>
            </fieldset>
            <button type="button"
              className={`${softButton} mt-2 w-full px-4 text-sm ${resetArmed ? 'bg-rose-50 text-rose-700 enabled:hover:bg-rose-100' : soft}`}
              disabled={spinning || (!participants.length && !prizes.length)}
              onClick={({ currentTarget }) => handleReset(currentTarget.form)}>
              {resetArmed ? 'Toca otra vez para borrar todo' : 'Reiniciar sorteo'}
            </button>
            {notice && <p className="mt-3 text-center text-sm font-semibold text-velocity-green">{notice}</p>}
          </form>
        </details>
      </aside>

      {state && !spinning && (candidate && pendingPrize ? (
        <Stage label="Candidato del sorteo" prize={pendingPrize.name}>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-velocity-light">La ruleta eligió a…</p>
          <p className="mt-1 break-words text-[2rem] font-extrabold leading-tight tracking-[-0.015em] text-velocity desk:text-[2.5rem]">{candidate.name}</p>
          <p className="mt-1 text-sm">para <strong className="text-velocity">{pendingPrize.name}</strong> · ¿Está presente?</p>
          <div className="mt-5 grid gap-2">
            <button type="button" onClick={handlePresent} className={`${primaryButton} h-14 bg-velocity-green text-lg enabled:hover:bg-[#00a57a]`}>
              <span aria-hidden="true">✓</span>Presente
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => apply(confirm(state, false), `${candidate.name} fue retirado del sorteo.`)} className={`${softButton} ${soft} h-12 px-4`}>
                <span aria-hidden="true">✗</span>Ausente
              </button>
              <button type="button" onClick={() => apply(confirm(state, false), `${candidate.name} fue eliminado del sorteo.`)} className={`${softButton} h-12 bg-velocity-sky px-4 text-velocity-ink enabled:hover:bg-velocity-line`}>
                <span aria-hidden="true">🗑</span>Eliminar
              </button>
            </div>
          </div>
          <p className="mt-3 text-xs">Si está ausente o se elimina, sale de la ruleta y se vuelve a girar por el mismo premio.</p>
        </Stage>
      ) : celebration && (
        <Stage label="Ganador del sorteo" prize={celebration.prize} winner>
          <p className="break-words text-[2rem] font-extrabold leading-tight tracking-[-0.015em] text-velocity desk:text-[2.5rem]">¡Ganó {celebration.name}!</p>
          <p className="mt-1 text-sm">Se lleva: {celebration.prize}</p>
          <button type="button" onClick={() => setCelebration(null)} className={`${primaryButton} ${blue} mt-5 h-14 w-full text-lg`}>
            {activePrize ? 'Siguiente premio' : 'Ver resultados'}
          </button>
        </Stage>
      ))}
    </div>
  );
}

function Stage({ label, prize, winner = false, children }: { label: string; prize: string; winner?: boolean; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-velocity-dark/60 p-4 backdrop-blur-sm">
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 size-[180vmax] -translate-x-1/2 -translate-y-1/2 bg-[repeating-conic-gradient(rgb(69_224_184/0.14)_0deg_10deg,transparent_10deg_20deg)] motion-safe:animate-[spin_40s_linear_infinite]" />
      <div className="relative w-full max-w-[28rem] animate-pop-in rounded-[1.75rem] bg-white p-3 pb-6 text-center font-montserrat text-velocity-ink shadow-[0_30px_80px_rgb(0_38_79/0.45)]">
        <div className="relative grid h-52 place-items-center rounded-[1.25rem] bg-[linear-gradient(155deg,#EEF4FB,#E6F1FC_55%,#CDEFE7)] desk:h-64">
          <PrizePicture name={prize} className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] text-[8rem]" />
          {winner && (
            <span aria-hidden="true" className="absolute -bottom-7 left-1/2 grid size-14 -translate-x-1/2 place-items-center rounded-full border-4 border-white bg-velocity-green text-2xl font-extrabold text-white shadow-lg">✓</span>
          )}
        </div>
        <div className={`px-4 ${winner ? 'mt-10' : 'mt-5'}`}>{children}</div>
      </div>
    </div>
  );
}
