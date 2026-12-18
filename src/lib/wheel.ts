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

// Palette index for a segment. Five tones cycle in order; the last segment avoids matching the first.
export function segmentTone(index: number, count: number, tones = 5): number {
  const tone = index % tones;
  return count > 1 && index === count - 1 && tone === 0 ? 2 : tone;
}

// Shrinks a label until it fits `maxWidth`; below `minSize` it is cut with an ellipsis.
// Width is estimated as `charWidth` em per character (Montserrat ExtraBold averages ~0.62em).
export function fitLabel(name: string, maxWidth: number, maxSize: number, minSize: number, charWidth = 0.62) {
  const size = Math.min(maxSize, maxWidth / (charWidth * name.length));
  if (size >= minSize) return { text: name, size };
  const chars = Math.max(1, Math.floor(maxWidth / (charWidth * minSize)) - 1);
  return { text: `${name.slice(0, chars).trimEnd()}…`, size: minSize };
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
