import { expect, test } from 'bun:test';
import { confirm, draw, load, parseLines, save, type State } from './sorteo';

const state: State = {
  participants: [{ id: 'a', name: 'Ana' }, { id: 'l', name: 'Luis' }],
  prizes: [{ id: 'p1', name: 'P1', winner: null }],
  pending: null,
};

function success(result: ReturnType<typeof draw>): State {
  if ('error' in result) throw new Error(result.error);
  return result;
}

test('parses non-empty, trimmed lines in order', () => {
  expect(parseLines('Ana\n\n Luis ')).toEqual(['Ana', 'Luis']);
});

test('present removes the candidate, awards the prize, and clears the pending draw', () => {
  const pending = success(draw(state, 'p1', () => 0));
  const confirmed = success(confirm(pending, true));
  expect(confirmed).toEqual({
    participants: [state.participants[1]],
    prizes: [{ ...state.prizes[0], winner: 'Ana' }],
    pending: null,
  });
  expect(state.prizes[0].winner).toBeNull();
  expect(state.participants).toHaveLength(2);
  expect(pending.pending).toEqual({ prizeId: 'p1', participantId: 'a' });
});

test('absent removes the candidate, leaves the prize free, and permits a redraw', () => {
  const absent = success(confirm(success(draw(state, 'p1', () => 0)), false));
  expect(absent).toEqual({ participants: [state.participants[1]], prizes: state.prizes, pending: null });
  expect(success(draw(absent, 'p1', () => 0)).pending).toEqual({ prizeId: 'p1', participantId: 'l' });
});

test('an absent participant never appears in 50 draws from the remaining list', () => {
  const absent = success(confirm(success(draw(state, 'p1', () => 0)), false));
  for (let value = 0; value < 50; value++) {
    expect(success(draw(absent, 'p1', () => value)).pending?.participantId).toBe('l');
  }
});

test('draw with no participants returns an error without changing state', () => {
  const empty = { ...state, participants: [] };
  const before = structuredClone(empty);
  expect(draw(empty, 'p1', () => { throw new Error('Unexpected random call'); })).toEqual({ error: 'noParticipants' });
  expect(empty).toEqual(before);
});

test('pending draw survives save and load under the versioned key', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  const pending = success(draw(state, 'p1', () => 0));
  save(pending, storage);
  expect(values.get('sorteo:v1')).toBe(JSON.stringify(pending));
  expect(load(storage)).toEqual(pending);
});

test('draw rejects both an awarded prize and a second draw while one is pending', () => {
  const pending = success(draw(state, 'p1', () => 0));
  expect(draw(pending, 'p1')).toEqual({ error: 'pendingDraw' });
  expect(draw(success(confirm(pending, true)), 'p1')).toEqual({ error: 'prizeAwarded' });
});

test('draw rejects the biased tail of the 32-bit random range', () => {
  const three = { ...state, participants: [...state.participants, { id: 'm', name: 'María' }] };
  const values = [0xffffffff, 2];
  expect(success(draw(three, 'p1', () => values.shift()!)).pending?.participantId).toBe('m');
  expect(values).toHaveLength(0);
});
