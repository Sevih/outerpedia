/**
 * `skillPriority` est un ORDRE : une permutation de 1, 2, 3. La fiche affiche
 * tout ordre présent comme un conseil ; un 0/0/0 laissé par la saisie y passait
 * pour « S1, S2, ultime ». Pas d'ordre choisi = pas de champ.
 */
import { expect, it } from 'vitest';
import curatedData from '../../data/curated/characters.json';
import type { CharacterCurated } from '../contracts';

const curated = curatedData as unknown as Record<string, CharacterCurated>;

it('chaque ordre de compétences est une permutation de 1, 2, 3', () => {
  const bad = Object.entries(curated)
    .filter(([, c]) => c.skillPriority)
    .filter(([, { skillPriority: p }]) => {
      return [p!.first, p!.second, p!.ultimate].sort().join() !== '1,2,3';
    })
    .map(([id]) => id);
  expect(bad).toEqual([]);
});
