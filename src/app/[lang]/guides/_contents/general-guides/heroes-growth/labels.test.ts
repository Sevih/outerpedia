/**
 * Les chiffres du jeu du guide (Limit Break, affinité, plafonds d'équipement)
 * sont des tags `{V/clé}` : clés du registre, mêmes tags dans les six langues.
 */
import { describe, expect, it } from 'vitest';
import { gameValueTagIssues } from '../game-value-tags';
import { GEAR_POINTS, LABELS } from './labels';

describe('heroes-growth — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    const texts = { ...LABELS, ...Object.fromEntries(GEAR_POINTS.map((p, i) => [`gear${i}`, p])) };
    expect(gameValueTagIssues(texts)).toEqual([]);
  });
});
