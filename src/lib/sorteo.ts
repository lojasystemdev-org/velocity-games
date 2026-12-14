type Entry = { id: string; name: string };
type Prize = Entry & { winner: string | null };

export type State = {
  participants: Entry[];
  prizes: Prize[];
  pending: { prizeId: string; participantId: string } | null;
};

export type DrawError = 'prizeNotFound' | 'prizeAwarded' | 'pendingDraw' | 'noParticipants' | 'noPendingDraw';
type Result = State | { error: DrawError };
const storageKey = 'sorteo:v1';
const uint32Range = 2 ** 32;

export function parseLines(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

export function createState(participantText: string, prizeText: string): State {
  return {
    participants: parseLines(participantText).map((name, index) => ({ id: `participant-${index}`, name })),
    prizes: parseLines(prizeText).map((name, index) => ({ id: `prize-${index}`, name, winner: null })),
    pending: null,
  };
}

function randomUint32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// rand supplies an unsigned 32-bit integer. Reject the tail to avoid modulo bias.
export function draw(state: State, prizeId: string, rand = randomUint32): Result {
  const prize = state.prizes.find(entry => entry.id === prizeId);
  if (!prize) return { error: 'prizeNotFound' };
  if (prize.winner !== null) return { error: 'prizeAwarded' };
  if (state.pending !== null) return { error: 'pendingDraw' };
  const count = state.participants.length;
  if (count === 0) return { error: 'noParticipants' };

  const limit = uint32Range - uint32Range % count;
  let value: number;
  do { value = rand(); } while (value >= limit);
  return { ...state, pending: { prizeId, participantId: state.participants[value % count].id } };
}

export function confirm(state: State, present: boolean): Result {
  if (!state.pending) return { error: 'noPendingDraw' };
  const { prizeId, participantId } = state.pending;
  const participant = state.participants.find(entry => entry.id === participantId);
  if (!participant) return { error: 'noPendingDraw' };

  return {
    participants: state.participants.filter(entry => entry.id !== participantId),
    prizes: present
      ? state.prizes.map(prize => prize.id === prizeId ? { ...prize, winner: participant.name } : prize)
      : state.prizes,
    pending: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isEntry(value: unknown): value is Entry {
  return isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';
}

function isPrize(value: unknown): value is Prize {
  return isRecord(value) && (value.winner === null || typeof value.winner === 'string') && isEntry(value);
}

function isState(value: unknown): value is State {
  if (!isRecord(value)) return false;
  const { participants, prizes, pending } = value;
  if (!Array.isArray(participants) || !participants.every(isEntry) ||
      !Array.isArray(prizes) || !prizes.every(isPrize)) return false;
  if (new Set(participants.map(entry => entry.id)).size !== participants.length ||
      new Set(prizes.map(entry => entry.id)).size !== prizes.length) return false;
  if (pending === null) return true;
  return isRecord(pending) && participants.some(entry => entry.id === pending.participantId) &&
    prizes.some(entry => entry.id === pending.prizeId && entry.winner === null);
}

export function load(storage: Pick<Storage, 'getItem'>): State {
  const raw = storage.getItem(storageKey);
  if (raw === null) return createState('', '');
  const state: unknown = JSON.parse(raw);
  if (!isState(state)) throw new Error('Invalid saved draw state');
  return state;
}

export function save(state: State, storage: Pick<Storage, 'setItem'>): void {
  storage.setItem(storageKey, JSON.stringify(state));
}
