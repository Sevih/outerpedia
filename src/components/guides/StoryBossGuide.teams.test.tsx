/** Clé `teams` d'un `content.json` : le carrousel des World Boss, au même endroit. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { listGuides, readGuideFile } from '@/lib/data/guides';
import { getT } from '@/i18n';
import { renderAllTabsAsync } from '@/app/[lang]/guides/_contents/general-guides/render-all-tabs';
import { StoryBossGuide, type StoryGuideContent } from './StoryBossGuide';
import type { GuideTeams } from './TeamSections';

vi.mock('@/lib/data/guides', async (original) => {
  const real = await original<typeof import('@/lib/data/guides')>();
  return { ...real, readGuideFile: vi.fn(real.readGuideFile) };
});

const guide = listGuides().find((g) => g.category === 'chaos-rift')!;
const content = readGuideFile<StoryGuideContent>(guide, 'content.json')!;
const TITLE = { en: 'T-en', jp: 'T-jp', kr: 'T-kr', zh: 'T-zh', fr: 'T-fr', es: 'T-es' };
const videos = [{ id: 'dQw4w9WgXcQ', title: 'V' }] as unknown as StoryGuideContent['videos'];

const render = async (teams?: GuideTeams, lang: (typeof LANGS)[number] = 'en') => {
  vi.mocked(readGuideFile).mockReturnValue({
    ...content,
    recommended: [{ characters: ['Caren'] }],
    videos,
    teams,
  });
  return renderAllTabsAsync(await StoryBossGuide({ lang, guide }));
};

describe('StoryBossGuide — équipes en carrousel', () => {
  afterEach(() => vi.mocked(readGuideFile).mockReset());

  it.each(LANGS)(
    '%s : une section titrée par équipe, entre les persos et les vidéos',
    async (l) => {
      const t = await getT(l);
      const html = await render(
        { sections: [{ title: TITLE, slots: [['Caren', 'Kanon'], ['Tamara']] }] },
        l,
      );
      const at = [
        t('guides.recommended.title'),
        `${t('guides.team_selector')} — ${TITLE[l]}`,
        t('guides.combat_footage'),
      ].map((s) => html.indexOf(s));
      expect(at[0]).toBeGreaterThan(-1);
      expect(at[1]).toBeGreaterThan(at[0]);
      expect(at[2]).toBeGreaterThan(at[1]);
    },
  );

  it('rien sans `teams`', async () => {
    const t = await getT('en');
    expect(await render()).not.toContain(t('guides.team_selector'));
  });

  it('un héros inconnu jette', async () => {
    await expect(render({ sections: [{ slots: [['Nobody']] }] })).rejects.toThrow(/Nobody/);
  });
});
