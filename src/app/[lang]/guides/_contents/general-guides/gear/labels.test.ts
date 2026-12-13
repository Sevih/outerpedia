/**
 * Les plafonds d'équipement du guide (+10, +15, T4, paliers de l'Ascension,
 * durabilité du Chaos Gear) sont des tags `{V/clé}` : clés du registre, mêmes
 * tags dans les six langues.
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { gameValueTagIssues } from '../game-value-tags';
import { renderAllTabs } from '../render-all-tabs';
import GearGuide from './index';
import { LABELS } from './labels';

describe('gear — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    expect(gameValueTagIssues(LABELS)).toEqual([]);
  });

  // parse-text tourne en strict : une clé fausse jette ; un texte taggé rendu
  // sans parse-text laisserait le tag en clair.
  it.each(LANGS)('%s : tous les onglets se rendent, aucun tag V en clair', async (lang) => {
    expect(renderAllTabs(await GearGuide({ lang }))).not.toMatch(/\{V\//);
  });
});
