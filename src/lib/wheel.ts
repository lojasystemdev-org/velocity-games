// Wheel geometry. Angles are degrees, clockwise, with 0 pointing up (where the pointer sits).

export function normalize(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

// Index of the segment under the top pointer when the wheel is rotated clockwise by `rotation`.
export function indexAtPointer(rotation: number, count: number): number {
  return Math.floor(normalize(-rotation) / (360 / count)) % count;
}

// Final rotation that spins forward `turns` full turns and stops with segment `index` under the pointer.
// `offset` shifts the stop inside the segment, as a fraction of its width in [-0.5, 0.5).
export function targetRotation(current: number, index: number, count: number, turns: number, offset = 0): number {
  const desired = normalize(-(index + 0.5 + offset) * (360 / count));
  return current + turns * 360 + normalize(desired - normalize(current));
}

export function easeOutQuart(t: number): number {
  return 1 - (1 - t) ** 4;
}

function point(radius: number, degrees: number): string {
  const radians = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(radians)).toFixed(3)} ${(-radius * Math.cos(radians)).toFixed(3)}`;
}

// SVG path of a pie segment centered on the origin.
export function segmentPath(index: number, count: number, radius: number): string {
  const size = 360 / count;
  const start = index * size;
  const end = start + size;
  return `M0 0 L${point(radius, start)} A${radius} ${radius} 0 ${size > 180 ? 1 : 0} 1 ${point(radius, end)} Z`;
}
