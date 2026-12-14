import { useEffect, useState, type FormEvent } from 'react';
import { confirm, createState, draw, load, save, type DrawError, type State } from '@/lib/sorteo';

const errorMessages: Record<DrawError, string> = {
  prizeNotFound: 'No se encontró el premio.',
  prizeAwarded: 'Este premio ya tiene ganador.',
  pendingDraw: 'Confirma primero si el candidato está presente.',
  noParticipants: 'No quedan participantes para sortear.',
  noPendingDraw: 'No hay un candidato pendiente.',
};

const panel = 'rounded-2xl border border-white/20 bg-slate-950/30 p-5 shadow-lg shadow-slate-950/15';
const button = 'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-safe:transition-colors disabled:cursor-not-allowed disabled:opacity-50';
const primaryButton = `${button} bg-sky-700 enabled:hover:bg-sky-600`;
const textarea = 'mt-2 w-full rounded-xl border border-white/30 bg-slate-950/50 p-3 text-white focus-visible:outline-2 focus-visible:outline-sky-300';

export default function Sorteo() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try {
      setState(load(window.localStorage));
    } catch {
      setError('No se pudo leer el sorteo guardado en este navegador.');
    }
  }, []);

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

  function handleLoad(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || state.pending) return;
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

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pb-12 pt-24 text-white">
      <header className="flex items-center gap-4 rounded-3xl border border-sky-200/30 bg-gradient-to-br from-sky-950 via-blue-950 to-indigo-950 p-5 sm:p-7">
        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/10 text-3xl">🎁</span>
        <div>
          <h1 className="text-4xl font-black md:text-5xl">Sorteo</h1>
          <p className="mt-2 text-sky-100">Prepara las listas, elige un premio y confirma a la persona ganadora.</p>
        </div>
      </header>
      {error && <p role="alert" className="rounded-xl border border-rose-300/30 bg-rose-950/70 px-4 py-3 text-rose-100">{error}</p>}
      {!state ? (!error && <p role="status">Cargando sorteo…</p>) : (
        <>
          <form onSubmit={handleLoad} className={panel}>
            <fieldset disabled={!!pending} className="space-y-4 disabled:opacity-60">
              <legend className="text-xl font-bold">Cargar listas</legend>
              <p className="text-gray-300">Escribe un nombre por línea en cada lista.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <label><span aria-hidden="true" className="mr-2">👥</span>Participantes<textarea name="participants" rows={4} className={textarea} /></label>
                <label><span aria-hidden="true" className="mr-2">🎁</span>Premios<textarea name="prizes" rows={4} className={textarea} /></label>
              </div>
              <button type="submit" className={primaryButton}><span aria-hidden="true">✓</span>Guardar participantes y premios</button>
            </fieldset>
            <button
              type="button"
              className={`${button} mt-4 border border-rose-300/40 bg-rose-950/70 enabled:hover:bg-rose-900`}
              disabled={!state.participants.length && !state.prizes.length}
              onClick={({ currentTarget }) => {
                if (!window.confirm('¿Reiniciar el sorteo? Se borrarán las listas y resultados guardados en este dispositivo.')) return;
                if (apply(createState('', ''), 'Sorteo reiniciado.')) currentTarget.form?.reset();
              }}
            ><span aria-hidden="true">↻</span>Reiniciar sorteo</button>
          </form>

          <div role="status" aria-atomic="true" className={candidate && pendingPrize ? 'rounded-2xl border border-amber-300/40 bg-amber-950/75 p-4 text-amber-100' : notice ? 'rounded-xl border border-sky-300/30 bg-sky-950/75 px-4 py-3 text-sky-100' : 'sr-only'}>
            {candidate && pendingPrize ? (
              <p className="break-words text-lg"><span aria-hidden="true" className="mr-2">✨</span>Candidato para <strong>{pendingPrize.name}</strong>: <strong>{candidate.name}</strong></p>
            ) : notice}
          </div>
          {candidate && pendingPrize && (
            <div className="flex flex-wrap gap-3">
              <button type="button" className={`${button} bg-emerald-800 enabled:hover:bg-emerald-700`} onClick={() => apply(confirm(state, true), `Ganador: ${candidate.name}.`)}><span aria-hidden="true">✓</span>Presente</button>
              <button type="button" className={`${button} border border-white/30 bg-slate-800 enabled:hover:bg-slate-700`} onClick={() => apply(confirm(state, false), `${candidate.name} fue retirado del sorteo.`)}><span aria-hidden="true">−</span>Ausente</button>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className={panel}>
              <h2 className="mb-3 text-xl font-bold"><span aria-hidden="true" className="mr-2">👥</span>Participantes disponibles</h2>
              {state.participants.length ? (
                <ul className="list-inside list-disc space-y-1 break-words">
                  {state.participants.map(entry => <li key={entry.id}>{entry.name}</li>)}
                </ul>
              ) : <p>No quedan participantes para sortear.</p>}
            </section>
            <section className={panel}>
              <h2 className="mb-3 text-xl font-bold"><span aria-hidden="true" className="mr-2">🏆</span>Premios cargados</h2>
              {state.prizes.length ? (
                <ul className="space-y-3">
                  {state.prizes.map(prize => (
                    <li key={prize.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/5 p-3 break-words">
                      <div className="min-w-0"><strong>{prize.name}</strong><p className={prize.winner === null ? 'text-slate-200' : 'font-semibold text-emerald-200'}>{prize.winner !== null && <span aria-hidden="true" className="mr-1">🏆</span>}{prize.winner === null ? 'Sin ganador' : `Ganador: ${prize.winner}`}</p></div>
                      <button type="button" className={primaryButton} aria-label={`Sortear ${prize.name}`}
                        disabled={prize.winner !== null || !!pending || !state.participants.length}
                        onClick={() => apply(draw(state, prize.id))}><span aria-hidden="true">🎲</span>Sortear</button>
                    </li>
                  ))}
                </ul>
              ) : <p>No hay premios cargados.</p>}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
