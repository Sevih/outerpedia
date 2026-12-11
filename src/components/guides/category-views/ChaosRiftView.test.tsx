import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listGuides, listGuidesByCategory } from '@/lib/data/guides';
import { hubGuides } from './ChaosRiftView';
import ChaosRiftHub, { type ChaosRiftHubLabels } from './ChaosRiftHub';

/**
 * Hub Chaos Rift : un guide `hidden` n'a sa carte que dans l'aperçu de DEV
 * (R-022). Un build de production ne liste que les guides visibles.
 */
describe('ChaosRiftView — cartes des guides hidden', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const all = listGuides().filter((g) => g.category === 'chaos-rift');
  const visible = listGuidesByCategory('chaos-rift');

  it('les guides du Rift existent, et certains sont encore hidden', () => {
    expect(all.length).toBeGreaterThan(0);
    expect(all.some((g) => g.hidden)).toBe(true);
  });

  it('production : les seuls guides visibles, aucun hidden', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const out = hubGuides('chaos-rift', visible);
    expect(out).toEqual(visible);
    expect(out.some((g) => g.hidden)).toBe(false);
    expect(out.length).toBe(all.filter((g) => !g.hidden).length);
  });

  it('test (ni dev ni prod) : comme la production', () => {
    vi.stubEnv('NODE_ENV', 'test');
    expect(hubGuides('chaos-rift', visible)).toEqual(visible);
  });

  it('dev : tous les guides du Rift, hidden compris, dans l’ordre des meta', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const out = hubGuides('chaos-rift', visible);
    expect(out.map((g) => g.slug).sort()).toEqual(all.map((g) => g.slug).sort());
    expect(out.every((g) => g.category === 'chaos-rift')).toBe(true);
    const orders = out.map((g) => g.order ?? Infinity);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });
});

describe('ChaosRiftHub — garde sans tiers (R-021)', () => {
  const labels: ChaosRiftHubLabels = {
    riftTier: 'Rift Tier: {0}',
    monsterLevel: 'Monster Level: {0}',
    tierRewards: 'Tier Rewards',
    tierRewardsDesc: '',
    rewardMultiplier: 'Reward Multiplier',
    bossStats: '',
    tier: 'Tier',
    prev: 'Previous tier',
    next: 'Next tier',
    preview: 'Hidden',
    soon: 'Boss guides are coming soon.',
  };

  it('aucun tier : pas de fenêtre, le reste se rend', () => {
    const html = renderToStaticMarkup(
      <ChaosRiftHub cards={[]} tiers={[]} labels={labels}>
        <p>effets</p>
      </ChaosRiftHub>,
    );
    expect(html).not.toContain('Rift Tier');
    expect(html).toContain('effets');
    expect(html).toContain('coming soon');
  });

  it('avec des tiers : la fenêtre du T1', () => {
    const html = renderToStaticMarkup(
      <ChaosRiftHub
        cards={[]}
        tiers={[{ tier: 1, monsterLevel: 201, rewardPct: 0, desc: [], stats: [] }]}
        labels={labels}
      />,
    );
    expect(html).toContain('Rift Tier: 1');
    expect(html).toContain('Monster Level: 201');
  });
});
