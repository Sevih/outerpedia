// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buttons, click, links, mount, type, unmount } from '@/lib/testing/dom';
import { MostUsedUnitsBrowser, type MostUsedLabels, type UsageRow } from './MostUsedUnitsBrowser';
import { listGuides } from '@/lib/data/guides';
import { GUIDE_CATEGORIES } from '@/lib/data/guide-categories';
import { LANGS } from '@/lib/i18n/config';
import { computeUsage, USAGE_CATEGORIES } from './usage';

vi.mock('next/navigation', () => ({ usePathname: () => '/most-used-units' }));

beforeEach(() => window.history.replaceState(null, '', '/most-used-units'));
afterEach(unmount);

it('guides réels : chaque catégorie compte, un guide visible une fois par perso', () => {
  const seen = new Set<string>();
  for (const [character, usage] of computeUsage())
    for (const [cat, guides] of usage) {
      seen.add(cat);
      expect(new Set(guides).size, character.id).toBe(guides.length);
      for (const g of guides) {
        expect(g.category).toBe(cat);
        expect(g.hidden, g.slug).toBeFalsy();
      }
    }
  expect([...seen].sort()).toEqual([...USAGE_CATEGORIES].sort());
});

it('Chaos Rift : tous ses guides visibles comptent, libellé dans les six langues', () => {
  const visible = listGuides().filter((g) => g.category === 'chaos-rift' && !g.hidden);
  const counted = new Set(
    [...computeUsage().values()].flatMap((usage) =>
      (usage.get('chaos-rift') ?? []).map((g) => g.slug),
    ),
  );
  expect(visible.length).toBeGreaterThan(0);
  expect([...counted].sort()).toEqual(visible.map((g) => g.slug).sort());
  for (const lang of LANGS) expect(GUIDE_CATEGORIES['chaos-rift'].label[lang], lang).toBeTruthy();
});

const guides = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ slug: `g${i}`, title: `G${i}` }));
const row = (name: string, element: string, raid: number, boss: number): UsageRow => ({
  id: name,
  slug: name.toLowerCase(),
  name,
  searchNames: [name.toLowerCase()],
  element,
  class: 'mage',
  rarity: 3,
  categories: {
    ...(raid ? { raid: guides(raid) } : {}),
    ...(boss ? { boss: guides(boss) } : {}),
  },
  total: raid + boss,
});
const labels = {
  bar: {
    searchPlaceholder: 'search',
    clear: 'clear',
    elements: 'elements',
    classes: 'classes',
    rarity: 'rarity',
    filtersTitle: 'filters',
    advanced: 'advanced',
    starAria: '{count}',
  },
  categoryFilter: 'category',
  all: 'All',
  categories: { raid: 'Raid', boss: 'Boss' },
  elements: {},
  classes: {},
  guidesUnit: 'guides',
} as unknown as MostUsedLabels;
const rows = [row('Ana', 'fire', 1, 5), row('Bob', 'water', 3, 0), row('Mia', 'fire', 0, 2)];
const ranking = () =>
  buttons(/^#/).map((b) =>
    /(Ana|Bob|Mia).*?(\d+)guides/
      .exec(b.textContent ?? '')
      ?.slice(1)
      .join(' '),
  );

it('cocher une catégorie recompte le total et reclasse', () => {
  mount(<MostUsedUnitsBrowser rows={rows} labels={labels} />);
  expect(ranking()).toEqual(['Ana 6', 'Bob 3', 'Mia 2']);
  click('Raid');
  expect(ranking()).toEqual(['Bob 3', 'Ana 1']);
  click(/^#1/);
  expect(links().map((a) => a.getAttribute('href'))).toEqual([
    '/guides/raid/g0',
    '/guides/raid/g1',
    '/guides/raid/g2',
  ]);
});

it('un perso cherché garde son rang du classement affiché', () => {
  mount(<MostUsedUnitsBrowser rows={rows} labels={labels} />);
  const ranks = () => buttons(/^#/).map((b) => /^#\d+/.exec(b.textContent ?? '')?.[0]);
  type('search', 'ana');
  expect(ranks()).toEqual(['#1']);
  type('search', 'mia');
  expect(ranks()).toEqual(['#3']);
  type('search', 'ana');
  click('Raid');
  expect(ranks()).toEqual(['#2']);
});

it('les filtres se lisent dans l’adresse et y retournent', async () => {
  window.history.replaceState(null, '', '/most-used-units?el=fire&cat=boss');
  mount(<MostUsedUnitsBrowser rows={rows} labels={labels} />);
  expect(ranking()).toEqual(['Ana 5', 'Mia 2']);
  click('All');
  await vi.waitFor(() => expect(window.location.search).toBe('?el=fire'));
});
