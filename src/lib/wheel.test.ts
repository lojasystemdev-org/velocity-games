import { expect, test } from 'bun:test';
import { easeOutQuart, fitLabel, indexAtPointer, segmentPath, segmentTone, targetRotation } from './wheel';

test('labels shrink to fit and truncate with an ellipsis below the minimum size', () => {
  expect(fitLabel('Ana', 300, 30, 12)).toEqual({ text: 'Ana', size: 30 });
  const shrunk = fitLabel('Gabriela Ochoa Jaramillo', 300, 30, 12);
  expect(shrunk.text).toBe('Gabriela Ochoa Jaramillo');
  expect(shrunk.size).toBeLessThan(30);
  expect(shrunk.size).toBeGreaterThanOrEqual(12);
  const cut = fitLabel('María Fernanda de los Ángeles Castillo Ordóñez', 200, 30, 12);
  expect(cut.size).toBe(12);
  expect(cut.text.endsWith('…')).toBe(true);
  expect(cut.text.length * 0.62 * 12).toBeLessThan(200 + 0.62 * 12);
});

test('segment tones follow the palette order and never repeat across the seam', () => {
  expect([0, 1, 2, 3, 4, 5].map(i => segmentTone(i, 12))).toEqual([0, 1, 2, 3, 4, 0]);
  for (const count of [2, 6, 11, 91, 92]) {
    for (let i = 0; i < count; i++) expect(segmentTone(i, count)).not.toBe(segmentTone((i + 1) % count, count));
  }
  expect(segmentTone(0, 1)).toBe(0);
});

test('target rotation stops the chosen segment under the pointer', () => {
  for (const count of [1, 2, 7, 92]) {
    for (const current of [0, 123.4, -50, 7200.5]) {
      for (const offset of [-0.4, 0, 0.4]) {
        for (let index = 0; index < count; index += Math.max(1, Math.floor(count / 9))) {
          const target = targetRotation(current, index, count, 8, offset);
          expect(indexAtPointer(target, count)).toBe(index);
          expect(target).toBeGreaterThanOrEqual(current + 8 * 360);
          expect(target).toBeLessThan(current + 9 * 360);
        }
      }
    }
  }
});

test('pointer index follows clockwise rotation', () => {
  expect(indexAtPointer(0, 4)).toBe(0);
  expect(indexAtPointer(-100, 4)).toBe(1);
  expect(indexAtPointer(10, 4)).toBe(3);
});

test('easing starts at 0 and ends at 1', () => {
  expect(easeOutQuart(0)).toBe(0);
  expect(easeOutQuart(1)).toBe(1);
});

test('segment path starts at the center', () => {
  expect(segmentPath(0, 4, 100)).toStartWith('M0 0 L0.000 -100.000 A100 100 0 0 1 100.000');
});
