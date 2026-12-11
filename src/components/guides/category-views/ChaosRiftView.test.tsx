import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getT } from '@/i18n';
import { LANGS } from '@/lib/i18n/config';
import { listGuides } from '@/lib/data/guides';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { hubCards, hubGuides } from './ChaosRiftView';
import ChaosRiftHub, { type ChaosRiftHubCard, type ChaosRiftHubLabels } from './ChaosRiftHub';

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
  pendingBanner: 'Chaos Rift guides are being written.',
  soon: 'Boss guides are coming soon.',
};

/** Les `<a>` du rendu, par slug (la carte porte `/guides/chaos-rift/<slug>`). */
const linkedSlugs = (html: string) =>
  [...html.matchAll(/<a [^>]*href="[^"]*\/guides\/chaos-rift\/([a-z0-9-]+)"/g)].map((m) => m[1]);

/**
 * Hub Chaos Rift (R-022, règle de sevih du 11/12 09:48) : chaque guide de la
 * catégorie a sa carte, en dev comme en production. Celle d'un guide `hidden`
 * (en rédaction) est grise et SANS lien ; les autres sont cliquables.
 */
describe.each(['production', 'development'])('ChaosRiftView — NODE_ENV=%s', (env) => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const all = listGuides().filter((g) => g.category === 'chaos-rift');

  it('une carte par guide du Rift, hidden compris, dans l’ordre des meta', () => {
    vi.stubEnv('NODE_ENV', env);
    const out = hubGuides('chaos-rift');
    expect(out.map((g) => g.slug).sort()).toEqual(all.map((g) => g.slug).sort());
    const orders = out.map((g) => g.order ?? Infinity);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });

  it('carte d’un guide hidden : grise et sans lien ; sinon cliquable', async () => {
    vi.stubEnv('NODE_ENV', env);
    const cards = hubCards(hubGuides('chaos-rift'), 'en', await getT('en'));
    for (const c of cards) {
      expect(c.pending === true, c.slug).toBe(all.find((g) => g.slug === c.slug)!.hidden === true);
    }
    const html = renderToStaticMarkup(<ChaosRiftHub cards={cards} tiers={[]} labels={labels} />);
    expect(linkedSlugs(html).sort()).toEqual(
      cards
        .filter((c) => !c.pending)
        .map((c) => c.slug)
        .sort(),
    );
    expect(html.match(/data-pending/g)?.length ?? 0).toBe(cards.filter((c) => c.pending).length);
  });

  it('badge « en mise à jour » : guide publié avec meta.updating, jamais sur une carte grise', async () => {
    vi.stubEnv('NODE_ENV', env);
    const cards = hubCards(hubGuides('chaos-rift'), 'en', await getT('en'));
    for (const c of cards) {
      const g = all.find((x) => x.slug === c.slug)!;
      expect(c.updating, c.slug).toBe(!g.hidden && g.updating ? 'Updating' : undefined);
    }
  });
});

/**
 * Pastille d'obligation d'élément (R-023) : nombre et élément lus dans
 * `chaos-rift.json`, libellé COMPOSÉ (jamais le `desc` du jeu, tronqué en fr).
 */
describe('ChaosRiftView — obligation d’élément', () => {
  const guides = hubGuides('chaos-rift');

  it('chaque guide du Rift a sa pastille, lue dans les données de son donjon', async () => {
    const t = await getT('en');
    const dungeons = getChaosRift().dungeons;
    for (const c of hubCards(guides, 'en', t)) {
      const g = guides.find((x) => x.slug === c.slug)!;
      const r = dungeons[g.dungeons![0]!]!.restrictions.find((x) => x.type === 'element')!;
      expect(c.requirement, c.slug).toBeDefined();
      expect(c.requirement!.count, c.slug).toBe(r.count);
      expect(c.requirement!.icon, c.slug).toContain(`Element_${r.subType[0]!.toUpperCase()}`);
    }
  });

  it('Leo : 2 héros Lumière (capture du jeu, 11/12)', async () => {
    const leo = hubCards(guides, 'en', await getT('en')).find((c) => c.slug === 'leo')!;
    expect(leo.requirement).toMatchObject({ count: 2, label: 'At least 2 Light heroes' });
    expect(leo.requirement!.icon).toContain('IG_Turn_Element_Light');
    expect(leo.elementLabel).toBe('Dark');
  });

  it.each(LANGS)('%s : libellés sans gabarit ni texte tronqué', async (lang) => {
    for (const c of hubCards(guides, lang, await getT(lang))) {
      for (const label of [c.requirement!.label, c.elementLabel ?? '']) {
        expect(label, `${lang}/${c.slug}`).not.toMatch(/\{|\}|\.\s*$|dépl\.|Ténè\./);
      }
      expect(c.requirement!.label, `${lang}/${c.slug}`).toContain('2');
    }
  });
});

describe('ChaosRiftHub — cartes et bandeau', () => {
  const card = (slug: string, pending?: boolean): ChaosRiftHubCard => ({
    slug,
    href: `/guides/chaos-rift/${slug}` as ChaosRiftHubCard['href'],
    image: '/x.webp',
    name: slug,
    ...(pending ? { pending: true } : {}),
  });

  it('un guide en rédaction : carte grise sans lien, et le bandeau', () => {
    const html = renderToStaticMarkup(
      <ChaosRiftHub cards={[card('leo', true), card('ksai')]} tiers={[]} labels={labels} />,
    );
    expect(linkedSlugs(html)).toEqual(['ksai']);
    expect(html).toMatch(/<div data-pending[^>]*grayscale/);
    expect(html).toContain(labels.pendingBanner);
  });

  it('un guide publié en mise à jour : en couleur, cliquable, avec son badge', () => {
    const html = renderToStaticMarkup(
      <ChaosRiftHub
        cards={[{ ...card('deckard'), updating: 'Updating' }, card('leo', true)]}
        tiers={[]}
        labels={labels}
      />,
    );
    expect(linkedSlugs(html)).toEqual(['deckard']);
    expect(html.match(/>Updating</g)).toHaveLength(1);
    expect(html.match(/data-pending/g)).toHaveLength(1);
    expect(html).toContain(labels.pendingBanner);
  });

  it('tous les guides publiés : pas de bandeau, toutes les cartes cliquables', () => {
    const html = renderToStaticMarkup(
      <ChaosRiftHub cards={[card('leo'), card('ksai')]} tiers={[]} labels={labels} />,
    );
    expect(linkedSlugs(html)).toEqual(['leo', 'ksai']);
    expect(html).not.toContain(labels.pendingBanner);
    expect(html).not.toContain('data-pending');
  });
});

describe('ChaosRiftHub — garde sans tiers (R-021)', () => {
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
