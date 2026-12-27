import { expect, it } from 'vitest';
import { collectionName } from './IrregularChaseMap';

const of = (...names: string[]) => collectionName(names.map((name) => ({ name })));

it('nom de collection : au début, ou à la fin en espagnol', () => {
  expect(of("Gorgon's Wrath", "Gorgon's Vanity")).toBe('Gorgon');
  expect(of('ゴルゴンの憎悪', 'ゴルゴンの虚夢')).toBe('ゴルゴン');
  expect(of('Ira de Gorgon', 'Vanidad de Gorgon')).toBe('Gorgon');
  expect(of('Temeridad de Briareos', 'Ambición de Briareos')).toBe('Briareos');
  expect(of('Ira', 'Vanidad')).toBeUndefined();
});
