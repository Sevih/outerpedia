/**
 * Canon FIGÉ des liens de partage (`canon-order.json`). Trois garanties :
 * un lien `?z=` produit avant le gel se relit à l'identique, un item ajouté ne
 * décale aucun index existant, et tout item des données promues est dans la
 * liste figée (sinon le test dit quoi ajouter en queue).
 */
import { describe, expect, it } from 'vitest';
import { currentCanonItems } from './canon-items';
import {
  CANON_ORDER,
  buildCanon,
  decodeState,
  sortUnfrozen,
  type Canon,
  type CanonItem,
} from './share-codec';

// Produits le 13/12/2026 par l'ancien buildCanon (tri par id, fusions après)
// sur les données promues : Eliza, 2700019, des fusions, un héros de tête.
const LINK_MONO = '1QXZhbnQgbGUgY2Fub24gZmlnw6k,Uw,p0,QQ,p1,Qg,p2,A9AMDAu3r8QAneO0EA';
const LINK_MONO_ITEMS = [
  ['c2700035', 'c2700019', 'c2700070'],
  ['c2000001', 'c2000041', 'c2000129'],
  ['c2700056', 'c2000006'],
];
const LINK_MIXED = '1TWl4dGU,Uw,p0,QQ,p1,wGAh2oDgOPNQYA';
const LINK_MIXED_ITEMS = [
  ['c2700035', 'e2000004', 'b2000008'],
  ['c2700070', 'e2700070'],
];

const items = currentCanonItems();
const canonNow = buildCanon(items.characters, items.ee, items.bosses);

const itemsOf = (z: string, canon: Canon) => decodeState(z, canon)?.tiers.map((t) => t.items);

/** Données de demain : un héros 2000xxx, un costume 2010xxx, une fusion, un EE, un boss. */
function withNewcomers() {
  const characters: CanonItem[] = [
    { key: 'c2000999' },
    ...items.characters,
    { key: 'c2010999' },
    { key: 'c2700999', isFusion: true },
  ];
  return buildCanon(
    characters,
    [{ key: 'e2000999' }, ...items.ee],
    [{ key: 'b2000999' }, ...items.bosses],
  );
}

describe('canon figé', () => {
  it('relit à l’identique les liens produits avant le gel', () => {
    expect(itemsOf(LINK_MONO, canonNow)).toEqual(LINK_MONO_ITEMS);
    expect(itemsOf(LINK_MIXED, canonNow)).toEqual(LINK_MIXED_ITEMS);
  });

  it('un item ajouté ne décale aucun index et finit en queue de son type', () => {
    const later = withNewcomers();
    for (const [key, ref] of canonNow.index) expect(later.index.get(key), key).toEqual(ref);
    const lengths = canonNow.byType.map((l) => l.length);
    for (const key of ['c2000999', 'c2010999', 'c2700999', 'e2000999', 'b2000999']) {
      const ref = later.index.get(key)!;
      expect(ref.idx, key).toBeGreaterThanOrEqual(lengths[ref.type]);
    }
    expect(itemsOf(LINK_MONO, later)).toEqual(LINK_MONO_ITEMS);
    expect(itemsOf(LINK_MIXED, later)).toEqual(LINK_MIXED_ITEMS);
  });

  it('un item figé absent des données garde sa place, et le lien le saute', () => {
    const without = buildCanon(
      items.characters.filter((c) => c.key !== 'c2700019'),
      items.ee,
      items.bosses,
    );
    for (const [key, ref] of without.index) expect(canonNow.index.get(key), key).toEqual(ref);
    expect(without.index.has('c2700019')).toBe(false);
    expect(itemsOf(LINK_MONO, without)).toEqual([
      ['c2700035', 'c2700070'],
      LINK_MONO_ITEMS[1],
      LINK_MONO_ITEMS[2],
    ]);
  });

  it('contient tous les items des données promues (sinon : les ajouter en queue)', () => {
    const types = [
      ['characters', items.characters],
      ['ee', items.ee],
      ['bosses', items.bosses],
    ] as const;
    const missing = Object.fromEntries(
      types
        .map(([name, list]) => {
          const fixed = new Set(CANON_ORDER[name]);
          return [name, sortUnfrozen(list.filter((it) => !fixed.has(it.key))).map((it) => it.key)];
        })
        .filter(([, keys]) => keys.length),
    );
    // Un écart : copier ces clés, dans cet ordre, à la FIN de leur liste dans
    // canon-order.json. Jamais au milieu, jamais en réordonnant.
    expect(missing).toEqual({});
  });

  it("n'a aucune clé en double", () => {
    for (const name of ['characters', 'ee', 'bosses'] as const)
      expect(new Set(CANON_ORDER[name]).size, name).toBe(CANON_ORDER[name].length);
  });
});
