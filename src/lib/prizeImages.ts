// Prize graphics from the Velocity raffle guide, matched by keywords in the prize name.
const images: [RegExp, string][] = [
  [/caja navidena/, 'caja-navidena'],
  [/yomi/, 'gift-yomi-munoz'],
  [/elite/, 'gift-elite-gym'],
  [/vitalia/, 'gift-vitalia'],
  [/dermipiel/, 'gift-dermipiel'],
  [/parlante|bluetooth/, 'parlante'],
  [/barra/, 'barra-sonido'],
  [/arrocera|\bolla\b/, 'olla-arrocera'],
  [/televisor|\btv\b/, 'televisor'],
];

export function prizeImage(name: string): string | null {
  const key = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const match = images.find(([pattern]) => pattern.test(key));
  return match ? `/sorteo/${match[1]}.webp` : null;
}
