import { expect, test } from 'bun:test';
import { easeOutQuart, indexAtPointer, segmentPath, targetRotation } from './wheel';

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
