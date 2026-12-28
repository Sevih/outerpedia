/**
 * Demiurge Lambda seule contre Harshna, mesurée en jeu coup par coup (vidéo de
 * Sevih, 20/12/2026, Dimensional Singularity) : cinq attaques d'affilée, le
 * boss passant du rang E au rang A+. Les totaux sont aussi en fixtures.
 *
 * Ce que les mesures établissent :
 *  - Light of the Deep Sea : +5 % d'ATK (EE) et +5 % de DMG Increase par stack,
 *    +100 % contre un boss à 10 ;
 *  - Death's Hold : +3 % de pénétration par coup reçu ;
 *  - la riposte du S2 suit le calcul du S2.
 */
import { describe, expect, it } from 'vitest';
import eS1 from './fixtures/dlambda-harshna-e-s1.json';
import ePlusS2 from './fixtures/dlambda-harshna-eplus-s2.json';
import dS1 from './fixtures/dlambda-harshna-d-s1.json';
import cS1 from './fixtures/dlambda-harshna-c-s1.json';
import bS1 from './fixtures/dlambda-harshna-b-s1.json';
import { playAcrossRanks } from './fixtures/singularity-replay';

const times = (n: number, damage: number): number[] => Array<number>(n).fill(damage);

describe('Demiurge Lambda contre Harshna, mesurée coup par coup', () => {
  it.each([
    ['S1, rang E', eS1, 'S1', 0, [...times(2, 24638), ...times(5, 14783)]],
    [
      'S2 en riposte, rang E+',
      ePlusS2,
      'S2',
      123_191,
      [...times(5, 5515), ...times(5, 5487), 21950, ...times(4, 6551), 7148],
    ],
    ['S1, rang D', dS1, 'S1', 233_503, [27807, 27673, 16604, ...times(3, 16524), 17380]],
    ['S1, rang C', cS1, 'S1', 372_539, [34734, 34599, 20759, ...times(2, 20683), 20605, 21611]],
    [
      'S1, rang B',
      bS1,
      'S1',
      546_213,
      [36471, 36371, ...times(2, 21762), ...times(2, 21703), 22585],
    ],
  ] as const)('%s', (_, fixture, slot, dealtBefore, seen) => {
    const played = playAcrossRanks({ fixture, slot, dealtBefore });
    expect(played).toEqual(seen);
    expect(played.reduce((a, b) => a + b, 0)).toBe(fixture.observed[0].damage);
  });
});
