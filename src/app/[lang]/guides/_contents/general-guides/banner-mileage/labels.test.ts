/**
 * Les garanties du recrutement (tous les 100, deux au plus) sont des tags
 * `{V/clé}` : clés du registre, mêmes tags dans les six langues, page rendue
 * sans tag en clair (onglets compris).
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { gameValueTagIssues } from '../game-value-tags';
import { renderAllTabs } from '../render-all-tabs';
import BannerMileageGuide from './index';
import { LABELS } from './labels';

/** Textes à plat : les sections du guide (pickup, rateup…) sont des groupes de textes. */
function flatTexts(
  obj: Record<string, unknown>,
  prefix = '',
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!v || typeof v !== 'object') continue;
    if (typeof (v as Record<string, unknown>).en === 'string')
      out[prefix + k] = v as Record<string, string>;
    else Object.assign(out, flatTexts(v as Record<string, unknown>, `${prefix}${k}.`));
  }
  return out;
}

describe('banner-mileage — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    const texts = flatTexts(LABELS);
    expect(Object.keys(texts).length).toBeGreaterThan(50);
    expect(gameValueTagIssues(texts)).toEqual([]);
  });

  it.each(LANGS)('%s : tous les onglets se rendent, aucun tag V en clair', async (lang) => {
    expect(renderAllTabs(await BannerMileageGuide({ lang }))).not.toMatch(/\{V\//);
  });
});
