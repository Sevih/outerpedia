/**
 * Tests de `hero-growth.json` (suivi de progression de gear-solver) :
 *   1. cœurs purs en synthétique : limit break, cadeaux réservés ;
 *   2. invariants sur le fichier committé, contre les fichiers du
 *      site qui disent la même chose (mêmes tables, même build).
 * Tourne sans `.gamedata`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import siteGrowth from '../../data/generated/hero-growth.json';
import siteTranscend from '../../data/generated/transcend.json';
import siteCharacters from '../../data/generated/characters.json';
import solverCharacters from '../../data/generated/solver/characters.json';
import solverItems from '../../data/generated/solver/items.json';
import { progressionItemIds } from './solver-chests';
import sitePersonalGift from '../../data/generated/personal-gift.json';
import solverPersonalGift from '../../data/generated/solver/personal-gift.json';
import {
  limitBreakCosts,
  personalGiftCosts,
  presentTypeOf,
  solverGifts,
  type SolverHeroGrowthFile,
} from './solver-hero-growth';

describe('limitBreakCosts', () => {
  const row = (over: Record<string, string> = {}) => ({
    ID: '1',
    BasicStar: '3',
    Element: 'CET_FIRE',
    Step: '1',
    RequireLevel: '100',
    MaxLevel: '105',
    MaterialID: '0',
    MaterialCount: '0',
    CharBreakPieceQuantity: '50',
    CharBreakPieceRecallItemID: '30512',
    Price: '500000',
    ...over,
  });

  it('clé <étoile>_<CET_*>, paliers triés', () => {
    const out = limitBreakCosts([row({ Step: '2', RequireLevel: '105', MaxLevel: '110' }), row()]);
    expect(Object.keys(out)).toEqual(['3_CET_FIRE']);
    expect(out['3_CET_FIRE'].map((s) => s.step)).toEqual([1, 2]);
    expect(out['3_CET_FIRE'][0]).toEqual({
      step: 1,
      fromLevel: 100,
      maxLevel: 105,
      itemId: '30512',
      count: 50,
      gold: 500000,
    });
  });

  it('jette sans objet, et sur un second matériau que le contrat ne dit pas', () => {
    expect(() => limitBreakCosts([row({ CharBreakPieceRecallItemID: '0' })])).toThrow(/sans objet/);
    expect(() => limitBreakCosts([row({ MaterialID: '9', MaterialCount: '2' })])).toThrow(/aussi/);
  });
});

describe('solverGifts', () => {
  const exp = [
    { ItemSubType: 'ITS_PRESENT_05', ItemGrade: 'IG_MAGIC', BasicStar: '0', ExpValue: '200' },
    { ItemSubType: 'ITS_PRESENT_MAX', ItemGrade: 'IG_UNIQUE', BasicStar: '0', ExpValue: '170000' },
  ];
  const item = (ID: string, ItemSubType: string, ItemGrade: string, CharacterLimit?: string) => ({
    ID,
    ItemType: 'IT_PRESENT',
    ItemSubType,
    ItemGrade,
    ...(CharacterLimit ? { CharacterLimit } : {}),
  });

  it('points de la table, characterId sur un cadeau réservé seulement', () => {
    const items = [
      item('23044', 'ITS_PRESENT_MAX', 'IG_UNIQUE', '2000129'),
      item('23021', 'ITS_PRESENT_05', 'IG_MAGIC', '2000008'),
      item('23018', 'ITS_PRESENT_05', 'IG_MAGIC', '0'),
      { ID: '1', ItemType: 'IT_EQUIP' },
    ];
    expect(solverGifts(items, exp)).toEqual([
      { id: '23018', points: 200, presentType: 'present_05' },
      { id: '23021', points: 200, presentType: 'present_05', characterId: '2000008' },
      { id: '23044', points: 170000, presentType: 'present_max', characterId: '2000129' },
    ]);
  });

  it('jette sur un cadeau sans points', () => {
    expect(() => solverGifts([item('1', 'ITS_PRESENT_01', 'IG_RARE')], exp)).toThrow(/cadeau 1 /);
  });

  it('presentTypeOf', () => expect(presentTypeOf('ITS_PRESENT_03')).toBe('present_03'));
});

describe('personalGiftCosts', () => {
  const groups = [
    { AwakeningGroupID: '1', AwakeningType: 'PVE' },
    { AwakeningGroupID: '6', AwakeningType: 'PERSONAL' },
  ];
  const node = (ID: string, main: boolean, sub: string, lg: string, over = {}) => ({
    ID,
    AwakeningGroupID: '6',
    AwakeningNodeType: main ? 'ANT_MAIN' : 'ANT_NORMAL',
    AwakeningSubTypeValue: sub,
    RequireMainNodeID: main ? '0' : String(Number(ID) - (Number(ID) % 5 || 5) + 1),
    RequireMainNodeLevel: '0',
    AwakeningLevelGroupID: lg,
    NodeNameID: `n${ID}`,
    ...over,
  });
  const level = (
    lg: string,
    l: number,
    ids: string,
    counts: string,
    gold: string,
    asset = '0',
  ) => ({
    AwakeningLevelGroupID: lg,
    AwakeningLevel: String(l),
    RequireItemID: ids,
    RequireItemValue: counts,
    RequireGold: gold,
    RequirePersonalGiftAssetValue: asset,
  });
  const nodes = [
    node('1002', false, '0', '50310', { RequireMainNodeLevel: '2' }),
    node('1006', true, '1', '50400'),
    node('1001', true, '0', '50300'),
    { ...node('9', true, '0', '50300'), AwakeningGroupID: '1' },
  ];
  const levels = [
    level('50300', 2, '24004', '20', '100000', '3'),
    level('50300', 1, '24004', '20', '100000'),
    level('50310', 1, '24004,0', '10,0', '50000'),
    level('50400', 1, '24004', '20', '100000'),
  ];

  const name = (id: string | undefined) => id ?? '';

  it('par arbre, principal d’abord, borne et coût par niveau atteint', () => {
    expect(personalGiftCosts(groups, nodes, levels, name).nodes).toEqual([
      {
        id: '1001',
        name: 'n1001',
        tree: 'attack',
        main: true,
        requireMainLevel: 0,
        levels: [
          { level: 1, gold: 100000, items: [{ id: '24004', count: 20 }], personalAsset: 0 },
          { level: 2, gold: 100000, items: [{ id: '24004', count: 20 }], personalAsset: 3 },
        ],
      },
      {
        id: '1002',
        name: 'n1002',
        tree: 'attack',
        main: false,
        limitedBy: '1001',
        requireMainLevel: 2,
        levels: [{ level: 1, gold: 50000, items: [{ id: '24004', count: 10 }], personalAsset: 0 }],
      },
      {
        id: '1006',
        name: 'n1006',
        tree: 'defense',
        main: true,
        requireMainLevel: 0,
        levels: [{ level: 1, gold: 100000, items: [{ id: '24004', count: 20 }], personalAsset: 0 }],
      },
    ]);
  });

  it('jette sur un niveau manquant, des listes qui divergent, un groupe absent', () => {
    const one = [node('1001', true, '0', '50300')];
    expect(() =>
      personalGiftCosts(groups, one, [level('50300', 2, '24004', '20', '1')], name),
    ).toThrow(/niveau 1 absent/);
    expect(() =>
      personalGiftCosts(groups, one, [level('50300', 1, '24004,24005', '20', '1')], name),
    ).toThrow(/divergent/);
    expect(() => personalGiftCosts([groups[0]], one, [], name)).toThrow(/PERSONAL/);
  });
});

const path = resolve('data/generated/solver/hero-growth.json');
describe('hero-growth.json — invariants', () => {
  const file = (): SolverHeroGrowthFile =>
    JSON.parse(readFileSync(path, 'utf8')) as SolverHeroGrowthFile;
  const heroes = Object.entries(
    solverCharacters as unknown as Record<string, { star: number; element: string; gift?: string }>,
  );

  it('chaque héros trouve ses coûts par `star` et `element` de characters.json', () => {
    const f = file();
    const missing = heroes.filter(
      ([id, c]) =>
        f.limitBreak[`${c.star}_${c.element}`]?.length !== 3 ||
        !f.skillUpgrade[c.star] ||
        !(f.transcend.overrides[id] ?? f.transcend.byStar[c.star]),
    );
    expect(missing.map(([id]) => id)).toEqual([]);
  });

  it('cadeau préféré : celui du site, et celui de la base pour un fusionné', () => {
    const gift = new Map(heroes.map(([id, c]) => [id, c.gift]));
    const site = siteCharacters as unknown as Record<string, { gift?: string }>;
    expect(heroes.filter(([id, c]) => site[id] && site[id].gift !== c.gift)).toEqual([]);
    for (const x of file().fusion) expect(gift.get(x.fusionId)).toBe(gift.get(x.baseId));
  });

  it('mêmes chiffres que hero-growth.json et transcend.json du site', () => {
    const f = file();
    const free = f.gifts.filter((g) => !g.characterId && g.presentType !== 'present_max');
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect([...free].sort(byId)).toEqual(
      siteGrowth.gifts
        .map((g) => ({ id: g.id, points: g.points, presentType: g.presentType }))
        .sort(byId),
    );
    expect(f.ee.map((r) => r.gold)).toEqual(siteGrowth.specialEquip.ee.map((r) => r.gold));
    for (const [star, steps] of Object.entries(siteTranscend.byStar))
      expect(f.transcend.byStar[star]).toEqual(
        steps.map((s) => ({ star: s.star, pieces: s.materials, gold: s.price })),
      );
  });

  // Absent d'un hero-growth.json promu avant le 18/12.
  it.skipIf(!file().personalGift)('Personal Gift : les nœuds du site et de byNode', () => {
    const f = file();
    const site = sitePersonalGift.trees.flatMap((t) =>
      t.nodes.map((n) => ({
        id: String(n.id),
        name: n.name.en,
        tree: t.key,
        main: n.type === 'main',
      })),
    );
    const mine = f.personalGift.nodes;
    expect(mine.map(({ id, name, tree, main }) => ({ id, name, tree, main }))).toEqual(site);
    expect(
      Object.keys(solverPersonalGift.byNode).filter((id) => !mine.some((n) => n.id === id)),
    ).toEqual([]);
    const mains = new Set(mine.filter((n) => n.main).map((n) => n.id));
    for (const n of mine) {
      expect(n.main ? n.limitedBy : mains.has(n.limitedBy ?? '')).toBe(n.main ? undefined : true);
      expect(n.levels.map((l) => l.level)).toEqual(n.levels.map((_, i) => i + 1));
    }
    // Mêmes coûts que la page du site (mêmes tables, même build).
    const siteLevels = sitePersonalGift.trees.flatMap((t) =>
      t.nodes.flatMap((n) => n.levels.map((l) => ({ gold: l.gold, items: l.items }))),
    );
    expect(mine.flatMap((n) => n.levels.map((l) => ({ gold: l.gold, items: l.items })))).toEqual(
      siteLevels,
    );
  });

  it('chaque objet cité est dans items.json', () => {
    const known = solverItems as Record<string, unknown>;
    expect([...progressionItemIds(file())].filter((id) => !(id in known))).toEqual([]);
  });
});
