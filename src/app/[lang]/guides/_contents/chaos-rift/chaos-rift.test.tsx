/** Chaque guide du Chaos Rift se rend en strict dans les six langues, cadre commun compris. */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { listGuides } from '@/lib/data/guides';
import { renderAllTabsAsync } from '../general-guides/render-all-tabs';
import advice from './advice.json';
import { ChaosRiftGuide } from './ChaosRiftGuide';

describe.each(listGuides().filter((g) => g.category === 'chaos-rift'))('$slug', (guide) => {
  it.each(LANGS)('%s : cadre commun et guide, aucune balise en clair', async (lang) => {
    const html = await renderAllTabsAsync(await ChaosRiftGuide({ lang, guide }));
    expect(html).toContain(advice.title[lang]);
    expect(html).not.toMatch(/\{[A-Z]+(-[A-Z]+)?\//);
    expect(html).not.toMatch(/\bundefined\b|\[object Object\]/);
  });
});
