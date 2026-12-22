import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import CategoryView from './index';
import { WORLD_BOSS_POINTS, WorldBossInfo } from './WorldBossInfo';

describe('WorldBossInfo', () => {
  it.each(LANGS)('%s : quatre points, chacun dans sa langue', (lang) => {
    const html = renderToStaticMarkup(<WorldBossInfo lang={lang} />);
    expect(html.match(/<li/g)).toHaveLength(4);
    for (const p of WORLD_BOSS_POINTS) {
      expect(p[lang]).toBeTruthy();
      if (lang !== 'en') expect(p[lang]).not.toBe(p.en);
    }
  });

  it('les limites de tours sont les mêmes dans toutes les langues', () => {
    const numbers = (s: string) => [...new Set(s.match(/\d+/g))].filter((n) => n !== '1').sort();
    for (const lang of LANGS)
      expect(numbers(WORLD_BOSS_POINTS[3][lang] ?? ''), lang).toEqual(['15', '20', '40']);
  });

  it('seulement sur le hub World Boss', () => {
    const has = (category: 'world-boss' | 'guild-raid' | 'joint-challenge') =>
      JSON.stringify(CategoryView({ lang: 'en', category, guides: [] }), (_k, v) =>
        typeof v === 'function' ? v.name : v,
      ).includes('WorldBossInfo');
    expect(has('world-boss')).toBe(true);
    expect(has('guild-raid')).toBe(false);
    expect(has('joint-challenge')).toBe(false);
  });
});
