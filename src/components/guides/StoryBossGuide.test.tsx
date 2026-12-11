import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { getMonster } from '@/lib/data/monsters';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText } from '@/lib/parse-text';
import { listGuides, readGuideFile } from '@/lib/data/guides';
import { veryHardStageOf } from '@/lib/data/very-hard';
import { VeryHardResonance, type StoryGuideContent } from './StoryBossGuide';

describe('StoryBossGuide — Regional Resonance', () => {
  it('rien pour un stage Hard (guides existants inchangés)', () => {
    expect(renderToStaticMarkup(<VeryHardResonance dungeon="110905" lang="en" />)).toBe('');
  });

  it.each(LANGS)('%s : un stage Very Hard montre ses 3 effets et le monstre touché', (lang) => {
    const html = renderToStaticMarkup(<VeryHardResonance dungeon="410105" lang={lang} />);
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).not.toContain('&lt;color');
    if (lang === 'en') {
      expect(html).toContain('Regional Resonance');
      expect(html).toContain(getMonster('84024001')!.name.en);
    }
  });
});

describe('StoryBossGuide — guides Very Hard (s1vh-*)', () => {
  const vh = listGuides().filter((g) => g.category === 'adventure' && g.slug.startsWith('s1vh-'));

  // Publiés un par un dans quick (s1vh-6-5 le 11/12, « en mise à jour ») : le
  // test ne fige plus lesquels sont cachés. L'order vient du slug, comme en
  // Normal / Hard : c'est lui qui range la carte dans sa saison.
  it('dix guides, un donjon Very Hard chacun, order = saison × 100 + épisode', () => {
    expect(vh).toHaveLength(10);
    for (const g of vh) {
      const [, season, episode] = /^s(\d+)vh-(\d+)-\d+$/.exec(g.slug)!;
      expect(g.order, g.slug).toBe(Number(season) * 100 + Number(episode));
      expect(g.dungeons).toHaveLength(1);
      expect(veryHardStageOf(g.dungeons![0])).toBeDefined();
    }
  });

  it.each(LANGS)('%s : les intros se rendent en strict, sans balise en clair', async (lang) => {
    const t = await getT(lang);
    for (const g of vh) {
      const content = readGuideFile<StoryGuideContent>(g, 'content.json')!;
      const html = renderToStaticMarkup(
        <>{parseText(lRec(content.intro, lang), { lang, t, strict: true })}</>,
      );
      expect(html).not.toMatch(/\{[A-Za-z-]+\//);
      expect(html).not.toMatch(/\{[ms]:\d+\}/);
    }
  });
});

describe('StoryBossGuide — guides Chaos Rift', () => {
  const cr = listGuides().filter((g) => g.category === 'chaos-rift');

  // Publication guide par guide dans quick (Deckard visible et « en mise à
  // jour » le 11/12) : le test ne fige plus lesquels sont cachés.
  it('onze guides, un donjon chaos_rift chacun, sans Regional Resonance', () => {
    expect(cr).toHaveLength(11);
    for (const g of cr) {
      expect(g.dungeons).toHaveLength(1);
      expect(g.dungeons![0]).toMatch(/^760001(0[1-9]|1[01])$/);
      expect(renderToStaticMarkup(<VeryHardResonance dungeon={g.dungeons![0]} lang="en" />)).toBe(
        '',
      );
    }
  });

  it.each(LANGS)('%s : les intros se rendent en strict, sans balise en clair', async (lang) => {
    const t = await getT(lang);
    for (const g of cr) {
      const content = readGuideFile<StoryGuideContent>(g, 'content.json')!;
      const html = renderToStaticMarkup(
        <>{parseText(lRec(content.intro, lang), { lang, t, strict: true })}</>,
      );
      expect(html).not.toMatch(/\{[A-Za-z-]+\//);
      expect(html).not.toMatch(/\{[ms]:\d+\}/);
    }
  });
});
