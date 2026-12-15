import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { confirm, createState, draw, load, save, type DrawError, type State } from '@/lib/sorteo';
import { easeOutQuart, indexAtPointer, segmentPath, targetRotation } from '@/lib/wheel';

const errorMessages: Record<DrawError, string> = {
  prizeNotFound: 'No se encontró el premio.',
  prizeAwarded: 'Este premio ya tiene ganador.',
  pendingDraw: 'Confirma primero si el candidato está presente.',
  noParticipants: 'No quedan participantes para sortear.',
  noPendingDraw: 'No hay un candidato pendiente.',
};

const panel = 'rounded-3xl border border-white/15 bg-slate-950/50 p-5 shadow-xl backdrop-blur-md';
const button = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 font-bold shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-safe:transition-all motion-safe:duration-200 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';
const textarea = 'mt-2 w-full rounded-2xl border border-white/20 bg-slate-950/60 p-3 text-white placeholder:text-slate-500 focus-visible:border-amber-400 focus-visible:outline-2 focus-visible:outline-amber-400/60';

const segmentColors = ['#e11d48', '#f59e0b', '#7c3aed', '#f97316', '#db2777', '#eab308'];
const darkTextColors = new Set(['#f59e0b', '#eab308', '#f97316']);
const confettiColors = ['#f43f5e', '#fbbf24', '#a855f7', '#fb923c', '#facc15', '#ffffff'];

const spinDurationMs = 9000;
const spinTurns = 10;
const wheelRadius = 480;
const bulbCount = 28;

type Celebration = { name: string; prize: string };
type ConfettiPiece = { id: number; left: number; delay: number; drift: number; spin: number; color: string; size: number; round: boolean };

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shortName(name: string) {
  return name.length > 18 ? `${name.slice(0, 17)}…` : name;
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

export default function Sorteo() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedPrizeId, setSelectedPrizeId] = useState('');
  const [spinning, setSpinning] = useState(false);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const rotation = useRef(0);
  const wheelRef = useRef<SVGGElement>(null);
  const pointerRef = useRef<SVGGElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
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

  const participants = state?.participants ?? [];
  const prizes = state?.prizes ?? [];
  const pending = state?.pending;
  const candidate = participants.find(entry => entry.id === pending?.participantId);
  const pendingPrize = prizes.find(entry => entry.id === pending?.prizeId);
  const activePrize = prizes.find(prize => prize.id === selectedPrizeId && prize.winner === null) ?? prizes.find(prize => prize.winner === null);
  const awarded = prizes.filter(prize => prize.winner !== null);
  const canSpin = !!state && !spinning && !pending && !celebration && !!activePrize && participants.length > 0;

  // The marquee text is written imperatively while spinning; otherwise it shows the resting message.
  useEffect(() => {
    if (spinning || !nameRef.current) return;
    nameRef.current.textContent = candidate?.name ?? (participants.length ? '¿Quién ganará?' : 'Carga los participantes');
  }, [spinning, candidate, participants.length]);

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
    const count = state.participants.length;
    const winnerIndex = state.participants.findIndex(entry => entry.id === result.pending?.participantId);
    const from = rotation.current;
    // A random stop inside the segment avoids always landing dead center.
    const to = targetRotation(from, winnerIndex, count, spinTurns, Math.random() * 0.7 - 0.35);
    const names = state.participants.map(entry => entry.name);

    if (prefersReducedMotion()) {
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
        pointerRef.current?.animate([{ transform: 'rotate(-28deg)' }, { transform: 'rotate(0deg)' }], { duration: 140, easing: 'ease-out' });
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
    if (apply(next, 'Listas cargadas.')) form.reset();
  }

  // Space bar spins, so the presenter can drive the show from a clicker or keyboard.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat) return;
      const target = event.target as HTMLElement;
      if (target.closest('textarea, input, button, select, summary')) return;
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

  const segmentSize = 360 / Math.max(participants.length, 1);
  const fontSize = Math.max(9, Math.min(30, segmentSize * 4.6));

  return (
    <div className="min-h-dvh bg-[radial-gradient(ellipse_at_top,#7c1d4f_0%,#3b0a45_40%,#0f0524_100%)] text-white">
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

      <main className="mx-auto max-w-7xl px-4 pb-16 pt-20">
        <header className="mb-4 flex flex-wrap items-center justify-center gap-3 text-center">
          <h1 className="bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-600 bg-clip-text text-5xl font-black uppercase tracking-tight text-transparent drop-shadow-[0_4px_0_rgba(0,0,0,0.35)] md:text-7xl">
            Gran Sorteo
          </h1>
          <div className="flex gap-2">
            <button type="button" onClick={() => sound.setMuted(!sound.muted)} aria-pressed={sound.muted}
              className={`${button} bg-white/10 px-3 shadow-none enabled:hover:bg-white/20`} aria-label={sound.muted ? 'Activar sonido' : 'Silenciar'}>
              <span aria-hidden="true">{sound.muted ? '🔇' : '🔊'}</span>
            </button>
            <button type="button" onClick={toggleFullscreen} className={`${button} bg-white/10 px-3 shadow-none enabled:hover:bg-white/20`} aria-label="Pantalla completa">
              <span aria-hidden="true">⛶</span>
            </button>
          </div>
        </header>

        {error && <p role="alert" className="mx-auto mb-4 max-w-3xl animate-fade-up rounded-2xl border border-rose-300/40 bg-rose-950/80 px-4 py-3 text-center text-rose-100">{error}</p>}
        <p role="status" className="sr-only">{notice}</p>

        {!state ? (!error && <p className="text-center text-lg motion-safe:animate-pulse">Cargando sorteo…</p>) : (
          <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
            <section aria-label="Ruleta" className="flex flex-col items-center">
              {/* Marquee: the name under the pointer, big enough for a projector. */}
              <div className="relative mb-4 w-full max-w-2xl rounded-2xl border-4 border-amber-400 bg-gradient-to-b from-red-700 to-red-900 px-4 py-3 text-center shadow-[0_0_40px_rgba(251,191,36,0.45)]">
                <p className="text-xs font-bold uppercase tracking-[0.35em] text-amber-200">
                  {activePrize ? <>Jugando por: <span className="text-white">{activePrize.name}</span></> : prizes.length ? 'Todos los premios fueron entregados' : 'Sin premios cargados'}
                </p>
                <span ref={nameRef} aria-live="off" className="block truncate pb-1 text-4xl font-black leading-tight text-white drop-shadow md:text-6xl" />
              </div>

              <div className="relative aspect-square w-[min(92vw,62vh)]">
                <div aria-hidden="true" className="absolute inset-[6%] rounded-full bg-amber-400/30 blur-3xl motion-safe:animate-pulse" />
                <svg viewBox="-560 -560 1120 1120" className="relative size-full drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" role="img"
                  aria-label={`Ruleta con ${participants.length} participantes`}>
                  <defs>
                    <radialGradient id="hub" cx="40%" cy="35%">
                      <stop offset="0%" stopColor="#fef3c7" />
                      <stop offset="60%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#b45309" />
                    </radialGradient>
                    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#fde68a" />
                      <stop offset="50%" stopColor="#d97706" />
                      <stop offset="100%" stopColor="#fde68a" />
                    </linearGradient>
                  </defs>

                  <circle r={wheelRadius + 50} fill="#7f1d1d" stroke="url(#rim)" strokeWidth="16" />
                  {Array.from({ length: bulbCount }, (_, i) => {
                    const angle = (i / bulbCount) * Math.PI * 2;
                    return (
                      <circle key={i} cx={(wheelRadius + 30) * Math.sin(angle)} cy={-(wheelRadius + 30) * Math.cos(angle)} r="10"
                        fill="#fef9c3" className={spinning ? 'animate-bulb-fast' : 'animate-bulb'} style={{ animationDelay: i % 2 ? '0s' : spinning ? '0.12s' : '0.6s' }} />
                    );
                  })}

                  <g ref={wheelRef} transform={`rotate(${rotation.current})`}>
                    {participants.length ? participants.map((entry, i) => {
                      const color = segmentColors[i % segmentColors.length];
                      return (
                        <g key={entry.id}>
                          <path d={segmentPath(i, participants.length, wheelRadius)} fill={participants.length === 1 ? segmentColors[0] : color} stroke="#fde68a" strokeWidth="1.5" />
                          <text transform={`rotate(${(i + 0.5) * segmentSize}) translate(0 ${-wheelRadius + 18}) rotate(90)`}
                            fontSize={fontSize} fontWeight="800" dominantBaseline="middle"
                            fill={darkTextColors.has(color) ? '#3b0764' : '#ffffff'}>
                            {shortName(entry.name)}
                          </text>
                        </g>
                      );
                    }) : <circle r={wheelRadius} fill="#3b0764" />}
                  </g>

                  <circle r="92" fill="url(#hub)" stroke="#fde68a" strokeWidth="8" />

                  {/* Pointer, pivoting from its top so it kicks on every tick. */}
                  <g transform={`translate(0 ${-wheelRadius - 62})`}>
                    <g ref={pointerRef} style={{ transformOrigin: '50% 15%', transformBox: 'fill-box' }}>
                      <path d="M-34 -10 L34 -10 L0 78 Z" fill="#dc2626" stroke="#fde68a" strokeWidth="7" strokeLinejoin="round" />
                      <circle r="14" fill="#fde68a" />
                    </g>
                  </g>
                </svg>

                <button type="button" onClick={spin} disabled={!canSpin}
                  className="absolute left-1/2 top-1/2 grid size-[17%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-b from-red-500 to-red-800 text-[clamp(0.9rem,2.6vw,1.8rem)] font-black uppercase text-white shadow-[0_6px_0_#7f1d1d,0_0_30px_rgba(239,68,68,0.7)] ring-4 ring-amber-300 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-white enabled:hover:scale-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:grayscale-[0.6] motion-safe:transition-transform">
                  {spinning ? '…' : 'Girar'}
                </button>
              </div>

              <p className="mt-4 text-center text-sm text-fuchsia-200">
                {participants.length} participantes en la ruleta · pulsa <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono">Espacio</kbd> o el botón central para girar
              </p>
            </section>

            <aside className="space-y-4">
              <section className={panel}>
                <h2 className="mb-3 flex items-center gap-2 text-xl font-black"><span aria-hidden="true">🎁</span>Premios</h2>
                {prizes.length ? (
                  <ul className="space-y-2">
                    {prizes.map(prize => {
                      const won = prize.winner !== null;
                      const active = prize.id === activePrize?.id;
                      return (
                        <li key={prize.id}>
                          <button type="button" disabled={won || spinning || !!pending} onClick={() => setSelectedPrizeId(prize.id)} aria-pressed={active}
                            className={`w-full rounded-2xl border-2 p-3 text-left motion-safe:transition-all ${
                              won ? 'border-emerald-400/40 bg-emerald-900/40' : active ? 'border-amber-300 bg-amber-500/25 shadow-[0_0_20px_rgba(251,191,36,0.4)]' : 'border-white/10 bg-white/5 enabled:hover:border-white/30'} disabled:cursor-default`}>
                            <strong className="block break-words">{prize.name}</strong>
                            <span className={`text-sm ${won ? 'font-bold text-emerald-300' : 'text-slate-300'}`}>
                              {won ? `🏆 ${prize.winner}` : active ? '▶ Siguiente en sortear' : 'Pendiente'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="text-slate-300">No hay premios cargados.</p>}
              </section>

              {awarded.length > 0 && (
                <section className={panel}>
                  <h2 className="mb-3 flex items-center gap-2 text-xl font-black"><span aria-hidden="true">🏆</span>Ganadores</h2>
                  <ol className="space-y-1">
                    {awarded.map(prize => (
                      <li key={prize.id} className="animate-fade-up break-words"><strong className="text-amber-300">{prize.winner}</strong> · {prize.name}</li>
                    ))}
                  </ol>
                </section>
              )}

              <details className={panel} open={!prizes.length}>
                <summary className="cursor-pointer text-xl font-black"><span aria-hidden="true" className="mr-2">⚙️</span>Configurar listas</summary>
                <form onSubmit={handleLoad} className="mt-4">
                  <fieldset disabled={!!pending || spinning} className="space-y-3 disabled:opacity-60">
                    <legend className="sr-only">Cargar listas</legend>
                    <p className="text-sm text-slate-300">Escribe un nombre por línea en cada lista.</p>
                    <label className="block font-semibold">Participantes<textarea name="participants" rows={6} placeholder={'Ana\nLuis\nMaría'} className={textarea} /></label>
                    <label className="block font-semibold">Premios<textarea name="prizes" rows={4} placeholder={'Televisor\nAuriculares'} className={textarea} /></label>
                    <button type="submit" className={`${button} w-full bg-gradient-to-r from-amber-500 to-orange-600 enabled:hover:brightness-110`}>Guardar participantes y premios</button>
                  </fieldset>
                  <button type="button"
                    className={`${button} mt-3 w-full border border-rose-300/40 bg-rose-950/70 shadow-none enabled:hover:bg-rose-900`}
                    disabled={spinning || (!participants.length && !prizes.length)}
                    onClick={({ currentTarget }) => {
                      if (!window.confirm('¿Reiniciar el sorteo? Se borrarán las listas y resultados guardados en este dispositivo.')) return;
                      setCelebration(null);
                      if (apply(createState('', ''), 'Sorteo reiniciado.')) currentTarget.form?.reset();
                    }}>
                    <span aria-hidden="true">↻</span>Reiniciar sorteo
                  </button>
                  {notice && <p className="mt-3 text-center text-sm text-emerald-300">{notice}</p>}
                </form>
              </details>
            </aside>
          </div>
        )}
      </main>

      {state && !spinning && (candidate && pendingPrize ? (
        <Stage label="Candidato del sorteo">
          <p className="text-lg font-bold uppercase tracking-[0.35em] text-amber-200">La ruleta eligió a…</p>
          <p className="my-4 break-words text-6xl font-black text-white drop-shadow-[0_6px_0_rgba(0,0,0,0.4)] md:text-8xl">{candidate.name}</p>
          <p className="text-xl text-amber-100">para <strong className="text-white">{pendingPrize.name}</strong></p>
          <p className="mt-6 text-2xl font-bold">¿Está presente?</p>
          <div className="mt-5 flex flex-wrap justify-center gap-4">
            <button type="button" onClick={handlePresent} className={`${button} bg-emerald-500 px-8 py-4 text-2xl text-emerald-950 enabled:hover:scale-105 enabled:hover:bg-emerald-400`}>
              <span aria-hidden="true">✓</span>Presente
            </button>
            <button type="button" onClick={() => apply(confirm(state, false), `${candidate.name} fue retirado del sorteo.`)}
              className={`${button} border-2 border-white/50 bg-slate-900/80 px-8 py-4 text-2xl enabled:hover:bg-slate-800`}>
              <span aria-hidden="true">✗</span>Ausente
            </button>
            <button type="button" onClick={() => apply(confirm(state, false), `${candidate.name} fue eliminado del sorteo.`)}
              className={`${button} border-2 border-amber-300/60 bg-amber-950/80 px-8 py-4 text-2xl enabled:hover:bg-amber-900`}>
              <span aria-hidden="true">🗑</span>Eliminar
            </button>
          </div>
          <p className="mt-4 text-sm text-slate-300">Si está ausente o se elimina, sale de la ruleta y se vuelve a girar por el mismo premio.</p>
        </Stage>
      ) : celebration && (
        <Stage label="Ganador del sorteo">
          <p className="text-2xl font-black uppercase tracking-[0.3em] text-amber-300 motion-safe:animate-bounce">¡Felicidades!</p>
          <p className="my-4 break-words text-6xl font-black text-white drop-shadow-[0_6px_0_rgba(0,0,0,0.4)] md:text-8xl">{celebration.name}</p>
          <p className="text-2xl text-amber-100">ganó <strong className="text-white">{celebration.prize}</strong> <span aria-hidden="true">🎉</span></p>
          <button type="button" autoFocus onClick={() => setCelebration(null)} className={`${button} mt-8 bg-gradient-to-r from-amber-400 to-orange-500 px-8 py-4 text-2xl text-red-950 enabled:hover:scale-105`}>
            Continuar
          </button>
        </Stage>
      ))}
    </div>
  );
}

function Stage({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-black/80 p-4 backdrop-blur-sm">
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 size-[180vmax] -translate-x-1/2 -translate-y-1/2 bg-[repeating-conic-gradient(rgba(251,191,36,0.16)_0deg_10deg,transparent_10deg_20deg)] motion-safe:animate-[spin_30s_linear_infinite]" />
      <div className="relative w-full max-w-3xl animate-pop-in rounded-[2.5rem] border-4 border-amber-300 bg-gradient-to-b from-red-600 via-rose-700 to-purple-900 p-8 text-center text-white shadow-[0_0_80px_rgba(251,191,36,0.55)] md:p-12">
        {children}
      </div>
    </div>
  );
}
