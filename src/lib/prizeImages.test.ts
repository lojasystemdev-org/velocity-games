import { expect, test } from 'bun:test';
import { prizeImage } from './prizeImages';

test('known prizes map to their graphic regardless of case and accents', () => {
  expect(prizeImage('Caja navideña')).toBe('/sorteo/caja-navidena.webp');
  expect(prizeImage('CAJA NAVIDENA')).toBe('/sorteo/caja-navidena.webp');
  expect(prizeImage('Gift card Yomi Muñoz')).toBe('/sorteo/gift-yomi-munoz.webp');
  expect(prizeImage('Gift card Elite Gym')).toBe('/sorteo/gift-elite-gym.webp');
  expect(prizeImage('Gift card Vitalia Center Detox')).toBe('/sorteo/gift-vitalia.webp');
  expect(prizeImage('Gift card Dermipiel')).toBe('/sorteo/gift-dermipiel.webp');
  expect(prizeImage('Parlante Bluetooth')).toBe('/sorteo/parlante.webp');
  expect(prizeImage('Barra de sonido')).toBe('/sorteo/barra-sonido.webp');
  expect(prizeImage('Olla arrocera')).toBe('/sorteo/olla-arrocera.webp');
  expect(prizeImage('Televisor 55"')).toBe('/sorteo/televisor.webp');
  expect(prizeImage('Smart TV')).toBe('/sorteo/televisor.webp');
});

test('unknown prizes have no graphic', () => {
  expect(prizeImage('Bicicleta')).toBeNull();
  expect(prizeImage('Tvista')).toBeNull();
});
