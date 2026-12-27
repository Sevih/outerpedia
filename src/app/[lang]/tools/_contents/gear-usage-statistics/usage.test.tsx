// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { buttons, click, links, mount, type, unmount } from '@/lib/testing/dom';
import { GearUsageBrowser, type GearUsageRow } from './GearUsageBrowser';
import { computeGearUsage } from './usage';

afterEach(unmount);

it('données curées : un perso compte une fois par pièce, classement décroissant', () => {
  for (const [cat, list] of Object.entries(computeGearUsage())) {
    expect(list.length, cat).toBeGreaterThan(0);
    expect(new Set(list.map((e) => e.key)).size, cat).toBe(list.length);
    for (const [i, e] of list.entries()) {
      expect(new Set(e.characters).size, e.key).toBe(e.characters.length);
      expect(e.icon, e.key).toBeTruthy();
      if (i) expect(list[i - 1].characters.length).toBeGreaterThanOrEqual(e.characters.length);
    }
  }
});

const row = (name: string, count: number): GearUsageRow => ({
  key: name,
  name,
  searchNames: [name.toLowerCase()],
  icon: 'x',
  grade: 'unique',
  count,
  characters: [{ id: 'a', slug: 'ana', name: 'Ana', element: 'fire', class: 'mage', rarity: 3 }],
});

it('écran : recherche, dépli, et changement d’onglet', () => {
  mount(
    <GearUsageBrowser
      data={{
        weapon: [row('Sword', 8), row('Bow', 4)],
        amulet: [row('Ring', 1)],
        set: [],
        talisman: [],
      }}
      labels={{
        disclaimer: '',
        searchPlaceholder: 'search',
        tabs: { weapon: 'W', amulet: 'A', set: 'S', talisman: 'T' },
        charsUnit: 'chars',
        clear: 'clear',
      }}
    />,
  );
  click(/Bow/);
  expect(links().map((a) => a.getAttribute('href'))).toEqual(['/characters/ana']);
  // Une pièce cherchée garde son rang et sa barre du classement entier.
  type('search', 'BOW');
  expect(buttons(/^#/).map((b) => b.textContent)).toEqual([expect.stringMatching(/^#2/)]);
  expect(document.querySelector<HTMLElement>('[style*="width: 50%"]')).not.toBeNull();
  type('search', 'SWO');
  expect(buttons(/Bow/)).toHaveLength(0);
  expect(document.body.textContent).toContain('1 / 2');
  click('clear');
  click(/^A/);
  expect(buttons(/Ring/)).toHaveLength(1);
  expect(links()).toHaveLength(0);
});
