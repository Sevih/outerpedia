/**
 * Tests de `hero-growth.json` (suivi de progression de gear-solver) :
 *   1. cœurs purs en synthétique : limit break, cadeaux réservés ;
 *   2. invariants sur le fichier committé, dès sa promotion, contre les fichiers du
 *      site qui disent la même chose (mêmes tables, même build).
 * Tourne sans `.gamedata`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import siteGrowth from '../../data/generated/hero-growth.json';
import siteTranscend from '../../data/generated/transcend.json';
import siteCharacters from '../../data/generated/characters.json';
import solverCharacters from '../../data/generated/solver/characters.json';
import solverItems from '../../data/generated/solver/items.json';
import { progressionItemIds } from './solver-chests';
import {
  limitBreakCosts,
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

const path = resolve('data/generated/solver/hero-growth.json');
describe.runIf(existsSync(path))('hero-growth.json — invariants (dès sa promotion)', () => {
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

  it('chaque objet cité est dans items.json', () => {
    const known = solverItems as Record<string, unknown>;
    expect([...progressionItemIds(file())].filter((id) => !(id in known))).toEqual([]);
  });
});
