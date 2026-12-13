/**
 * Les coûts en stamina tirés des tables sont des tags `{V/clé}` : clés du
 * registre, mêmes tags dans les six langues, page rendue sans tag en clair.
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { gameValueTagIssues } from '../game-value-tags';
import { renderAllTabs } from '../render-all-tabs';
import DailyStaminaGuide from './index';
import { LABELS, SWEEP_OPTIONAL, SWEEP_ROWS } from './labels';

describe('daily-stamina — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    const sweep = [...SWEEP_ROWS, SWEEP_OPTIONAL].flatMap((r, i) => [
      [`sweep${i}.name`, r.name],
      [`sweep${i}.cost`, r.cost],
      [`sweep${i}.reason`, r.reason],
    ]);
    expect(gameValueTagIssues({ ...LABELS, ...Object.fromEntries(sweep) })).toEqual([]);
  });

  it.each(LANGS)('%s : la page se rend, aucun tag V en clair', async (lang) => {
    expect(renderAllTabs(await DailyStaminaGuide({ lang }))).not.toMatch(/\{V\//);
  });
});
