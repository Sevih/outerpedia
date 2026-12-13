/**
 * Les chiffres du jeu du guide (Limit Break, affinité, plafonds d'équipement)
 * sont des tags `{V/clé}` : clés du registre, mêmes tags dans les six langues.
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { gameValueTagIssues } from '../game-value-tags';
import { renderAllTabs } from '../render-all-tabs';
import HeroesGrowthGuide from './index';
import { GEAR_POINTS, LABELS } from './labels';

describe('heroes-growth — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    const texts = { ...LABELS, ...Object.fromEntries(GEAR_POINTS.map((p, i) => [`gear${i}`, p])) };
    expect(gameValueTagIssues(texts)).toEqual([]);
  });

  // parse-text tourne en strict : une clé fausse jette ; un texte taggé rendu
  // sans parse-text laisserait le tag en clair.
  it.each(LANGS)('%s : tous les onglets se rendent, aucun tag V en clair', async (lang) => {
    expect(renderAllTabs(await HeroesGrowthGuide({ lang }))).not.toMatch(/\{V\//);
  });
});
