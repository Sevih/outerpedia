import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getT } from '@/i18n';
import { LANGS } from '@/lib/i18n/config';
import { listGuides } from '@/lib/data/guides';
import { veryHardAreas, veryHardStageOf } from '@/lib/data/very-hard';
import { stageCard, veryHardGuides } from './AdventureSeasons';
import { AdventureGrid, type AdventureTab, type StageCard } from './AdventureGrid';
import { VeryHardInfo } from './VeryHardInfo';

/**
 * Onglet Very Hard d'Adventure (sevih, 11/12 14:16 et 14:18) : disposition du hub
 * Chaos Rift. Les cartes d'abord, `hidden` comprises (grises, sans lien, avec le
 * bandeau), le texte du mode en bas ; l'icône de Regional Resonance en haut à
 * gauche de chaque carte, sa bulle au survol, au focus et au tap.
 */
describe.each(['production', 'development'])('AdventureSeasons Very Hard — NODE_ENV=%s', (env) => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const all = listGuides().filter((g) => g.category === 'adventure' && g.slug.startsWith('s1vh-'));

  it('tous les guides Very Hard, hidden compris, dans l’ordre des meta', () => {
    vi.stubEnv('NODE_ENV', env);
    const out = veryHardGuides('adventure');
    expect(out.map((g) => g.slug).sort()).toEqual(all.map((g) => g.slug).sort());
    const orders = out.map((g) => g.order ?? Infinity);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
  });

  it('carte grise exactement pour un guide hidden ; badge Updating seulement sur un guide publié', async () => {
    vi.stubEnv('NODE_ENV', env);
    const t = await getT('en');
    for (const g of veryHardGuides('adventure')) {
      const c = stageCard(g, 'en', t);
      expect(c.pending === true, g.slug).toBe(g.hidden === true);
      expect(c.updatingText, g.slug).toBe(!g.hidden && g.updating ? 'Updating' : undefined);
    }
  });
});

/**
 * R-039 : un brouillon VH caché, créé dans quick avec un meta incomplet, ne doit
 * pas faire tomber /guides/adventure en production : sa carte est sautée, avec
 * un avertissement. Un guide publié incomplet n'est pas couvert : il lève.
 */
describe('AdventureSeasons — brouillon caché incomplet (R-039)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const base = listGuides().find((g) => g.slug === 's1vh-1-5')!;
  const draft = (slug: string, patch: Partial<typeof base>, drop?: 'bossId' | 'order') => {
    const g = { ...base, slug, hidden: true, ...patch };
    if (drop) delete g[drop];
    return g;
  };

  it.each([
    ['sans bossId', draft('d-boss', {}, 'bossId')],
    ['sans order', draft('d-order', {}, 'order')],
    ['donjon inconnu', draft('d-dungeon', { dungeons: ['999999999'] })],
    ['donjon inconnu avant le VH', draft('d-ladder', { dungeons: ['999999999', '410105'] })],
    ['monstre inconnu', draft('d-monster', { bossId: '999999999' })],
  ])('%s : carte sautée, avertissement, le reste se rend', async (_, g) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = veryHardGuides('adventure', [base, g]);
    expect(out.map((x) => x.slug)).toEqual(['s1vh-1-5']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`adventure/${g.slug}`));
    const t = await getT('en');
    for (const x of out) expect(() => stageCard(x, 'en', t)).not.toThrow();
  });

  it('R-043 : un brouillon Normal / Hard incomplet ne passe pas et ne prévient pas', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const story = listGuides().find((g) => g.slug === 'S1-8-5')!;
    const nh = { ...story, slug: 'd-nh', hidden: true };
    delete (nh as { bossId?: string }).bossId;
    expect(veryHardGuides('adventure', [base, nh]).map((x) => x.slug)).toEqual(['s1vh-1-5']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('un brouillon caché complet garde sa carte grise, sans avertissement', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = veryHardGuides('adventure', [base, draft('d-ok', { order: 102 })]);
    expect(out.map((x) => x.slug)).toEqual(['s1vh-1-5', 'd-ok']);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('AdventureSeasons — Regional Resonance des cartes', () => {
  it('chaque carte Very Hard porte la Resonance de sa région, icône du jeu comprise', async () => {
    const t = await getT('en');
    for (const g of veryHardGuides('adventure')) {
      const r = stageCard(g, 'en', t).resonance;
      const vh = veryHardStageOf(g.dungeons!.at(-1)!)!;
      expect(r, g.slug).toBeDefined();
      expect(r!.icon).toMatch(/\/images\/ui\/very-hard\/CM_Story_Icon_Resonance\.webp$/);
      expect(r!.title).toBe('Regional Resonance');
      expect(r!.area).toBe(vh.area.name.en);
      expect(r!.lines).toHaveLength(vh.area.buffs.length);
    }
  });

  it('une carte Normal / Hard n’a pas d’icône', async () => {
    const t = await getT('en');
    const story = listGuides().filter(
      (g) => g.category === 'adventure' && !g.hidden && !g.slug.startsWith('s1vh-'),
    );
    expect(story.length).toBeGreaterThan(0);
    for (const g of story) expect(stageCard(g, 'en', t).resonance, g.slug).toBeUndefined();
  });

  it.each(LANGS)('%s : titre, région et effets renseignés', async (lang) => {
    const t = await getT(lang);
    for (const g of veryHardGuides('adventure')) {
      const r = stageCard(g, lang, t).resonance!;
      expect(r.title, `${lang}/${g.slug}`).not.toBe('');
      expect(r.area, `${lang}/${g.slug}`).not.toBe('');
      for (const line of r.lines) expect(line, `${lang}/${g.slug}`).not.toBe('');
    }
  });
});

describe('AdventureGrid — onglet à la manière du hub CR', () => {
  const card = (slug: string, extra: Partial<StageCard> = {}): StageCard => ({
    slug,
    href: `/guides/adventure/${slug}` as StageCard['href'],
    episode: 'Ep. 1',
    area: `Area ${slug}`,
    src: '/x.webp',
    boss: {
      name: 'Boss',
      thumb: { icon: 'b', type: 'boss', stars: 0, element: 'fire', cls: 'striker' },
    },
    resonance: { icon: '/r.webp', title: 'Regional Resonance', area: 'Zone', lines: ['+300%'] },
    ...extra,
  });
  const tab = (stages: StageCard[]): AdventureTab => ({
    key: 'very-hard',
    label: 'Very Hard',
    sections: [{ season: 1, label: 'Season 1', stages }],
    footer: <p>MODE-TEXT</p>,
    emptyText: 'soon',
    pendingBanner: 'BANNER',
  });
  const render = (t: AdventureTab) =>
    renderToStaticMarkup(<AdventureGrid tabs={[t]} labels={{ reveal: 'r', hide: 'h' }} />);

  it('guide caché : carte grise sans lien, bandeau en haut, texte du mode en bas', () => {
    const html = render(tab([card('s1vh-1-5', { pending: true }), card('s1vh-2-5')]));
    const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(['/guides/adventure/s1vh-2-5']);
    expect(html.match(/<div data-pending[^>]*grayscale/g)).toHaveLength(1);
    expect(html.indexOf('BANNER')).toBeLessThan(html.indexOf('Area s1vh-1-5'));
    expect(html.indexOf('MODE-TEXT')).toBeGreaterThan(html.indexOf('Area s1vh-2-5'));
  });

  it('l’icône est un bouton hors du lien, nommé par la Resonance', () => {
    const html = render(tab([card('s1vh-2-5')]));
    expect(html).toContain('aria-label="Regional Resonance — Zone"');
    const link = html.slice(html.indexOf('<a '), html.indexOf('</a>'));
    expect(link).not.toContain('<button');
  });

  it('tous publiés : pas de bandeau ; sans carte : le texte « soon » puis le mode', () => {
    expect(render(tab([card('a'), card('b')]))).not.toContain('BANNER');
    const empty = render(tab([]));
    expect(empty).toContain('soon');
    expect(empty).toContain('MODE-TEXT');
    expect(empty).not.toContain('BANNER');
  });
});

/**
 * Le texte du mode, au pied de l'onglet (sevih, 11/12 14:30) : déblocage, titre
 * et deux phrases. Plus de grille par région : ses effets sont dans la bulle de
 * chaque carte.
 */
describe('VeryHardInfo — sans le détail par région', () => {
  it.each(LANGS)('%s : déblocage et titre, ni région ni effet', (lang) => {
    const html = renderToStaticMarkup(<VeryHardInfo lang={lang} />);
    expect(html).toContain('<h2');
    for (const area of veryHardAreas()) {
      expect(html, `${lang}/${area.id}`).not.toContain(area.name[lang] || area.name.en);
      for (const b of area.buffs) expect(html).not.toContain(b.desc[lang] || b.desc.en);
    }
  });

  it('le vrai pied vient après les cartes, le bandeau avant', () => {
    const html = renderToStaticMarkup(
      <AdventureGrid
        tabs={[
          {
            key: 'very-hard',
            label: 'Very Hard',
            sections: [
              {
                season: 1,
                label: 'Season 1',
                stages: [
                  {
                    slug: 's1vh-1-5',
                    href: '/guides/adventure/s1vh-1-5' as StageCard['href'],
                    episode: 'Ep. 1',
                    area: 'CARD-AREA',
                    src: '/x.webp',
                    boss: {
                      name: 'Boss',
                      thumb: { icon: 'b', type: 'boss', stars: 0, element: 'fire', cls: 'striker' },
                    },
                    pending: true,
                  },
                ],
              },
            ],
            footer: <VeryHardInfo lang="en" />,
            pendingBanner: 'BANNER',
          },
        ]}
        labels={{ reveal: 'r', hide: 'h' }}
      />,
    );
    const banner = html.indexOf('BANNER');
    const cardAt = html.indexOf('CARD-AREA');
    const unlock = html.indexOf('Very Hard unlocks');
    expect(banner).toBeGreaterThan(-1);
    expect(banner).toBeLessThan(cardAt);
    expect(cardAt).toBeLessThan(unlock);
    expect(html.indexOf('Regional Resonance')).toBeGreaterThan(cardAt);
  });
});
