/**
 * Choix de difficulté du browser story : Very Hard n'est proposé que si la
 * famille a des stages Very Hard (1.4.23 : l'Origin seulement).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { StoryDifficulty } from '@/lib/data/encounters';
import type { DcLabels, DcTarget } from './contracts';
import { StoryTargetBrowser } from './target-pickers';

const labels = {
  target: {
    diffNormal: 'Normal',
    diffHard: 'Hard',
    diffVeryHard: 'Very Hard',
    seasonTpl: 'Season {n}',
    episode: 'Episode',
  },
} as unknown as DcLabels;

const tg = (difficulty: StoryDifficulty, family: 'story' | 'origin' = 'origin'): DcTarget =>
  ({
    id: `${family}_${difficulty}:1`,
    story: { family, difficulty, season: 1, episode: 1, episodeName: 'E', waves: [] },
  }) as unknown as DcTarget;

const render = (entries: DcTarget[]) =>
  renderToStaticMarkup(
    <StoryTargetBrowser
      entries={entries}
      labels={labels}
      onPick={() => {}}
      season={null}
      episode={null}
      onSeason={() => {}}
      onEpisode={() => {}}
    />,
  );

describe('StoryTargetBrowser : difficultés', () => {
  it('trois choix quand la famille a des stages Very Hard', () => {
    const html = render([tg('normal'), tg('hard'), tg('very_hard')]);
    expect(html).toContain('>Normal<');
    expect(html).toContain('>Hard<');
    expect(html).toContain('>Very Hard<');
  });

  it('pas de choix Very Hard sans stage Very Hard', () => {
    const html = render([tg('normal', 'story'), tg('hard', 'story')]);
    expect(html).toContain('>Hard<');
    expect(html).not.toContain('Very Hard');
  });
});
