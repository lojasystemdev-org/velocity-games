import { useEffect, useRef, useState, type FormEvent } from 'react';
import { confirm, createState, draw, load, save, type DrawError, type State } from '@/lib/sorteo';

const errorMessages: Record<DrawError, string> = {
  prizeNotFound: 'No se encontró el premio.',
  prizeAwarded: 'Este premio ya tiene ganador.',
  pendingDraw: 'Confirma primero si el candidato está presente.',
  noParticipants: 'No quedan participantes para sortear.',
  noPendingDraw: 'No hay un candidato pendiente.',
};

const panel = 'rounded-3xl border border-white/15 bg-slate-950/40 p-5 shadow-xl shadow-indigo-950/30 backdrop-blur-md sm:p-6';
const button = 'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 font-bold shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-safe:transition-all motion-safe:duration-200 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';
const primaryButton = `${button} bg-gradient-to-r from-fuchsia-600 to-violet-600 shadow-fuchsia-900/40 enabled:hover:from-fuchsia-500 enabled:hover:to-violet-500 enabled:hover:shadow-fuchsia-500/40`;
const textarea = 'mt-2 w-full rounded-2xl border border-white/20 bg-slate-950/60 p-3 text-white placeholder:text-slate-500 focus-visible:border-fuchsia-400 focus-visible:outline-2 focus-visible:outline-fuchsia-400/60 motion-safe:transition-colors';

// Rotating accent palette for participant chips and prize cards.
const chipColors = [
  'from-pink-500 to-rose-500',
  'from-amber-400 to-orange-500',
  'from-emerald-400 to-teal-500',
  'from-sky-400 to-blue-500',
  'from-violet-500 to-purple-600',
  'from-lime-400 to-green-500',
];
const prizeAccents = ['border-l-pink-400', 'border-l-amber-400', 'border-l-emerald-400', 'border-l-sky-400', 'border-l-violet-400'];
const confettiColors = ['#f472b6', '#fbbf24', '#34d399', '#38bdf8', '#a78bfa', '#fb7185'];

const rollDurationMs = 2600;

type Rolling = { prizeName: string; name: string };
type ConfettiPiece = { id: number; left: number; delay: number; drift: number; spin: number; color: string; size: number; round: boolean };

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function makeConfetti(): ConfettiPiece[] {
  return Array.from({ length: 90 }, (_, id) => ({
    id,
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    drift: (Math.random() - 0.5) * 240,
    spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720),
    color: confettiColors[id % confettiColors.length],
    size: 6 + Math.random() * 8,
    round: Math.random() > 0.6,
  }));
}

export default function Sorteo() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rolling, setRolling] = useState<Rolling | null>(null);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    try {
      setState(load(window.localStorage));
    } catch {
      setError('No se pudo leer el sorteo guardado en este navegador.');
    }
    return () => timers.current.forEach(id => window.clearTimeout(id));
  }, []);

  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }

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

  function handleDraw(current: State, prizeId: string, prizeName: string) {
    const result = draw(current, prizeId);
    if ('error' in result || prefersReducedMotion()) {
      apply(result);
      return;
    }
    // The winner is already decided; the drum roll only builds suspense before it is saved.
    const names = current.participants.map(entry => entry.name);
    const start = performance.now();
    const tick = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= rollDurationMs) {
        setRolling(null);
        apply(result);
        return;
      }
      setRolling({ prizeName, name: names[Math.floor(Math.random() * names.length)] });
      // Ease out: ticks get slower as the roll approaches its end.
      later(tick, 50 + (elapsed / rollDurationMs) ** 2 * 300);
    };
    setNotice('');
    setError('');
    tick();
  }

  function celebrate() {
    if (prefersReducedMotion()) return;
    setConfetti(makeConfetti());
    later(() => setConfetti([]), 3600);
  }

  function handleLoad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || state.pending || rolling) return;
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

  const pending = state?.pending;
  const candidate = state?.participants.find(entry => entry.id === pending?.participantId);
  const pendingPrize = state?.prizes.find(entry => entry.id === pending?.prizeId);
  const awarded = state?.prizes.filter(prize => prize.winner !== null).length ?? 0;
  const totalPrizes = state?.prizes.length ?? 0;
  const progress = totalPrizes ? Math.round((awarded / totalPrizes) * 100) : 0;
  const busy = !!pending || !!rolling;

  return (
    <main className="relative mx-auto max-w-5xl space-y-6 px-4 pb-16 pt-24 text-white">
      {confetti.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          {confetti.map(piece => (
            <span
              key={piece.id}
              className={`absolute top-0 animate-confetti ${piece.round ? 'rounded-full' : 'rounded-sm'}`}
              style={{
                left: `${piece.left}%`,
                width: piece.size,
                height: piece.round ? piece.size : piece.size * 0.45,
                backgroundColor: piece.color,
                animationDelay: `${piece.delay}s`,
                ['--drift' as string]: `${piece.drift}px`,
                ['--spin' as string]: `${piece.spin}deg`,
              }}
            />
          ))}
        </div>
      )}

      <header className="relative overflow-hidden rounded-[2rem] border border-white/20 bg-gradient-to-r from-fuchsia-700 via-violet-700 to-indigo-700 bg-[length:200%_100%] p-6 shadow-2xl shadow-fuchsia-950/40 motion-safe:animate-shimmer sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 size-48 rounded-full bg-amber-300/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 left-1/3 size-56 rounded-full bg-pink-400/20 blur-3xl" />
        <div className="relative flex items-center gap-5">
          <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/15 text-4xl shadow-inner motion-safe:animate-float sm:size-20 sm:text-5xl">🎁</span>
          <div>
            <h1 className="text-4xl font-black tracking-tight drop-shadow md:text-6xl">
              Gran <span className="bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">Sorteo</span>
            </h1>
            <p className="mt-2 text-fuchsia-100">Prepara las listas, elige un premio y confirma a la persona ganadora.</p>
          </div>
        </div>

        {state && totalPrizes > 0 && (
          <div className="relative mt-6 grid gap-3 sm:grid-cols-3">
            <Stat icon="👥" label="Participantes en juego" value={state.participants.length} />
            <Stat icon="🏆" label="Premios entregados" value={`${awarded} / ${totalPrizes}`} />
            <div className="rounded-2xl bg-white/10 p-3">
              <p className="text-sm text-fuchsia-100">Progreso del sorteo</p>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-950/40" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso del sorteo">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-emerald-400 motion-safe:transition-all motion-safe:duration-700" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-1 text-right text-sm font-bold">{progress}%</p>
            </div>
          </div>
        )}
      </header>

      {error && <p role="alert" className="animate-fade-up rounded-2xl border border-rose-300/40 bg-rose-950/80 px-4 py-3 text-rose-100"><span aria-hidden="true" className="mr-2">⚠️</span>{error}</p>}

      {!state ? (!error && <p role="status" className="text-center text-lg motion-safe:animate-pulse">Cargando sorteo…</p>) : (
        <>
          {rolling && (
            <section aria-live="off" className="animate-pop-in overflow-hidden rounded-[2rem] border-2 border-fuchsia-300/50 bg-gradient-to-br from-violet-900 via-fuchsia-900 to-indigo-900 p-8 text-center shadow-2xl shadow-fuchsia-900/50">
              <p className="text-sm font-bold uppercase tracking-[0.3em] text-fuchsia-200">Sorteando <span aria-hidden="true">🥁</span></p>
              <p className="mt-1 text-lg text-fuchsia-100">{rolling.prizeName}</p>
              <p className="mt-6 break-words text-4xl font-black text-white drop-shadow-lg motion-safe:animate-drum md:text-6xl">{rolling.name}</p>
            </section>
          )}

          {!rolling && (
            <div role="status" aria-atomic="true">
              {candidate && pendingPrize ? (
                <section className="animate-pop-in relative overflow-hidden rounded-[2rem] border-2 border-amber-300/70 bg-gradient-to-br from-amber-500 via-orange-500 to-pink-600 p-8 text-center shadow-2xl motion-safe:animate-glow">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.35),transparent_60%)]" />
                  <p className="relative text-sm font-bold uppercase tracking-[0.3em] text-amber-50">¡Tenemos candidato! <span aria-hidden="true">✨</span></p>
                  <p className="relative mt-1 text-lg text-amber-50">Para <strong>{pendingPrize.name}</strong></p>
                  <p className="relative mt-4 break-words text-4xl font-black text-white drop-shadow-lg md:text-6xl">{candidate.name}</p>
                  <p className="relative mt-4 text-amber-50">¿Está presente?</p>
                  <div className="relative mt-4 flex flex-wrap justify-center gap-3">
                    <button type="button" className={`${button} bg-emerald-600 text-lg shadow-emerald-950/40 enabled:hover:scale-105 enabled:hover:bg-emerald-500`}
                      onClick={() => { if (apply(confirm(state, true), `🎉 ¡${candidate.name} ganó ${pendingPrize.name}!`)) celebrate(); }}>
                      <span aria-hidden="true">✓</span>Presente
                    </button>
                    <button type="button" className={`${button} border border-white/40 bg-slate-900/70 text-lg enabled:hover:bg-slate-800`}
                      onClick={() => apply(confirm(state, false), `${candidate.name} fue retirado del sorteo.`)}>
                      <span aria-hidden="true">−</span>Ausente
                    </button>
                  </div>
                </section>
              ) : notice ? (
                <p key={notice} className="animate-fade-up rounded-2xl border border-emerald-300/40 bg-emerald-950/70 px-4 py-3 text-center text-lg font-semibold text-emerald-100">{notice}</p>
              ) : null}
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-5">
            <section className={`${panel} md:col-span-3`}>
              <h2 className="mb-4 flex items-center gap-2 text-2xl font-black"><span aria-hidden="true">🏆</span>Premios</h2>
              {state.prizes.length ? (
                <ul className="space-y-3">
                  {state.prizes.map((prize, index) => {
                    const won = prize.winner !== null;
                    const isPending = prize.id === pending?.prizeId;
                    return (
                      <li key={prize.id} style={{ animationDelay: `${index * 60}ms` }}
                        className={`animate-fade-up flex flex-wrap items-center justify-between gap-3 break-words rounded-2xl border border-l-4 p-4 motion-safe:transition-all ${
                          won ? 'border-amber-300/50 border-l-amber-300 bg-gradient-to-r from-amber-500/25 to-transparent'
                            : isPending ? 'border-fuchsia-300/60 border-l-fuchsia-300 bg-fuchsia-500/20'
                            : `border-white/10 ${prizeAccents[index % prizeAccents.length]} bg-white/5 hover:bg-white/10`}`}>
                        <div className="min-w-0">
                          <strong className="text-lg">{prize.name}</strong>
                          <p className={won ? 'font-bold text-amber-200' : 'text-slate-300'}>
                            {won ? <><span aria-hidden="true" className="mr-1">🥇</span>Ganador: {prize.winner}</> : isPending ? 'Esperando confirmación…' : 'Sin ganador'}
                          </p>
                        </div>
                        {won ? (
                          <span className="rounded-full bg-amber-300 px-3 py-1 text-sm font-black text-amber-950">Entregado</span>
                        ) : (
                          <button type="button" className={`${primaryButton} enabled:hover:scale-105`} aria-label={`Sortear ${prize.name}`}
                            disabled={busy || !state.participants.length}
                            onClick={() => handleDraw(state, prize.id, prize.name)}>
                            <span aria-hidden="true">🎲</span>Sortear
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : <EmptyHint icon="🎀" text="No hay premios cargados." />}
            </section>

            <section className={`${panel} md:col-span-2`}>
              <h2 className="mb-4 flex items-center gap-2 text-2xl font-black">
                <span aria-hidden="true">👥</span>Participantes
                <span className="ml-auto rounded-full bg-white/15 px-3 py-0.5 text-base">{state.participants.length}</span>
              </h2>
              {state.participants.length ? (
                <ul className="flex flex-wrap gap-2">
                  {state.participants.map((entry, index) => (
                    <li key={entry.id} style={{ animationDelay: `${Math.min(index, 20) * 30}ms` }}
                      className={`animate-pop-in max-w-full break-words rounded-full bg-gradient-to-r px-3 py-1 text-sm font-bold text-slate-950 shadow ${chipColors[index % chipColors.length]} ${
                        entry.id === pending?.participantId ? 'ring-4 ring-amber-200' : ''}`}>
                      {entry.name}
                    </li>
                  ))}
                </ul>
              ) : <EmptyHint icon="🙈" text="No quedan participantes para sortear." />}
            </section>
          </div>

          <form onSubmit={handleLoad} className={panel}>
            <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
              <legend className="flex items-center gap-2 text-2xl font-black"><span aria-hidden="true">📝</span>Cargar listas</legend>
              <p className="text-slate-300">Escribe un nombre por línea en cada lista.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="font-semibold"><span aria-hidden="true" className="mr-2">👥</span>Participantes<textarea name="participants" rows={5} placeholder={'Ana\nLuis\nMaría'} className={textarea} /></label>
                <label className="font-semibold"><span aria-hidden="true" className="mr-2">🎁</span>Premios<textarea name="prizes" rows={5} placeholder={'Auriculares\nTaza\nGift card'} className={textarea} /></label>
              </div>
              <button type="submit" className={primaryButton}><span aria-hidden="true">✓</span>Guardar participantes y premios</button>
            </fieldset>
            <button
              type="button"
              className={`${button} mt-4 border border-rose-300/40 bg-rose-950/70 shadow-none enabled:hover:bg-rose-900`}
              disabled={!!rolling || (!state.participants.length && !state.prizes.length)}
              onClick={({ currentTarget }) => {
                if (!window.confirm('¿Reiniciar el sorteo? Se borrarán las listas y resultados guardados en este dispositivo.')) return;
                if (apply(createState('', ''), 'Sorteo reiniciado.')) currentTarget.form?.reset();
              }}
            ><span aria-hidden="true">↻</span>Reiniciar sorteo</button>
          </form>
        </>
      )}
    </main>
  );
}

function Stat({ icon, label, value }: { icon: string; label: string; value: number | string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
      <span aria-hidden="true" className="text-3xl">{icon}</span>
      <div>
        <p className="text-sm text-fuchsia-100">{label}</p>
        <p key={String(value)} className="animate-pop-in text-2xl font-black">{value}</p>
      </div>
    </div>
  );
}

function EmptyHint({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-white/20 p-6 text-center text-slate-300">
      <span aria-hidden="true" className="text-4xl">{icon}</span>
      <p>{text}</p>
    </div>
  );
}
