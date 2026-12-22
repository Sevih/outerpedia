import { expect, it } from 'vitest';
import { effectNamer } from './solver-effect-name';

const effect = (en: string) => ({ name: { en } });
const glossary = {
  effects: new Map([
    ['51', effect('Unrelated')],
    ['7', effect('Increased Attack')],
    ['1', effect('Burn')],
    ['2', effect('Bleed')],
    ['900', effect('Fierce Offensive')],
  ]),
  byTooltip: new Map([['2000056', '900']]),
} as unknown as Parameters<typeof effectNamer>[0];
const groups = new Map([
  ['51', ['2000056']],
  ['7', ['7', '1']],
  ['60', ['1', '2']],
  ['61', ['1', '404']],
]);
const nameOf = effectNamer(glossary, groups);

it('un numéro à la fois groupe et effet sans rapport : le groupe l’emporte', () => {
  expect(nameOf('51')).toBe('Fierce Offensive');
});

it('hors groupe, ou groupe qui se contient lui-même : l’effet de ce numéro', () => {
  expect(nameOf('1')).toBe('Burn');
  expect(nameOf('2000056')).toBe('Fierce Offensive');
  expect(nameOf('7')).toBe('Increased Attack');
});

it('membres de noms différents ou sans nom, id inconnu : lève', () => {
  for (const id of ['60', '61', '404']) expect(() => nameOf(id)).toThrow(`effet ${id} sans nom`);
});
