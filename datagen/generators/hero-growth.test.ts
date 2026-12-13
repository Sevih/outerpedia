/**
 * Tests du générateur hero-growth (guide « Growth Systems ») — les DEUX registres :
 *
 *   1. CŒURS PURS en synthétique : `costsFrom` (paires ItemID_n/ItemCnt_n →
 *      coûts, en écartant id=0 et count=0) et `itemRef` (résolution catalogue,
 *      jette si absent). Aucune table requise.
 *
 *   2. INVARIANTS RÉFÉRENTIELS sur `data/generated/hero-growth.json` committé :
 *      paliers de limit break ordonnés, améliorations triées par niveau, chaque
 *      item de coût résolu dans le catalogue. Une dérive rendrait un tableau de
 *      coûts faux sans symptôme.
 *
 * La suite tourne SANS `.gamedata` (contrainte CI).
 */
import { describe, expect, it } from 'vitest';
import { emptyDict } from '../lib/lang';
import heroGrowthData from '../../data/generated/hero-growth.json';
import damageConfigData from '../../data/generated/damage/config.json';
import itemsData from '../../data/generated/items.json';
import type { Row } from '../lib/tables';
import type { CatalogEntry } from './item-catalog';
import {
  buildAffinityStatLevels,
  buildGifts,
  buildPreferredGiftBonus,
  costsFrom,
  cumulativeCurve,
  eeAffinityLevelOf,
  itemRef,
  type HeroGrowthData,
} from './hero-growth';

const dict = (en: string) => ({ ...emptyDict(), en });
const catalog = {
  '20201': { name: dict('Basic Skill Manual'), icon: 'ic_manual', grade: 'magic' },
  '20202': { name: dict('Advanced Manual'), icon: 'ic_adv', grade: 'rare' },
} as unknown as Record<string, CatalogEntry>;

// ─── 1. Cœurs purs (synthétique) ─────────────────────────────────────────────

describe('itemRef — résolution catalogue', () => {
  it('renvoie id/name/icon/grade de l’entrée', () => {
    expect(itemRef('20201', catalog)).toEqual({
      id: '20201',
      name: dict('Basic Skill Manual'),
      icon: 'ic_manual',
      grade: 'magic',
    });
  });

  it('jette si l’item est absent du catalogue (SSG strict)', () => {
    expect(() => itemRef('99999', catalog)).toThrow();
  });
});

describe('costsFrom — paires ItemID_n/ItemCnt_n → coûts', () => {
  const pairs: [string, string][] = [
    ['ItemID_1', 'ItemCnt_1'],
    ['ItemID_2', 'ItemCnt_2'],
  ];

  it('garde les paires (id≠0, count>0), résout l’item', () => {
    const row: Row = { ItemID_1: '20201', ItemCnt_1: '3', ItemID_2: '20202', ItemCnt_2: '1' };
    const out = costsFrom(row, pairs, catalog);
    expect(out.map((c) => [c.item.id, c.count])).toEqual([
      ['20201', 3],
      ['20202', 1],
    ]);
  });

  it('écarte id=0 et count=0', () => {
    const row: Row = { ItemID_1: '0', ItemCnt_1: '5', ItemID_2: '20202', ItemCnt_2: '0' };
    expect(costsFrom(row, pairs, catalog)).toEqual([]);
  });
});

describe('cumulativeCurve — courbes d’XP cumulé', () => {
  const rows = (vals: [string, string][]): Row[] =>
    vals.map(([Level, TotalExp]) => ({ Level, TotalExp }));

  it('trie par niveau et rend le cumul, index = niveau − 1', () => {
    expect(
      cumulativeCurve(
        rows([
          ['3', '221'],
          ['1', '0'],
          ['2', '105'],
        ]),
        'TotalExp',
      ),
    ).toEqual([0, 105, 221]);
  });

  it('S’ARRÊTE au premier 0 de queue — TrustExp meurt au niveau 100, la table va à 120', () => {
    // Sans cette coupure, les niveaux 101+ vaudraient 0 point cumulé : le coût
    // retomberait à zéro au lieu de sortir de la plage jouable.
    const curve = cumulativeCurve(
      rows([
        ['1', '0'],
        ['2', '1000'],
        ['3', '3000'],
        ['4', '0'],
        ['5', '0'],
      ]),
      'TotalExp',
    );
    expect(curve).toEqual([0, 1000, 3000]);
  });

  it('jette si la courbe recule (donnée corrompue) ou est inexploitable', () => {
    expect(() =>
      cumulativeCurve(
        rows([
          ['1', '0'],
          ['2', '500'],
          ['3', '400'],
        ]),
        'TotalExp',
      ),
    ).toThrow(/non monotone/);
    expect(() => cumulativeCurve(rows([['1', '42']]), 'TotalExp')).toThrow(/inexploitable/);
  });
});

describe('buildAffinityStatLevels — niveaux à RewardBuffID', () => {
  const row = (CharacterID: string, TrustLevel: number, RewardBuffID?: string): Row => ({
    CharacterID,
    TrustLevel: String(TrustLevel),
    ...(RewardBuffID ? { RewardBuffID } : {}),
  });

  it('niveaux distincts et triés, lignes sans buff écartées', () => {
    const rows = [
      row('a', 40, '2'),
      row('a', 20, '1'),
      row('a', 30),
      row('b', 20, '1'),
      row('b', 40, '2'),
    ];
    expect(buildAffinityStatLevels(rows)).toEqual([20, 40]);
  });

  it('aucun buff → jette (table vidée ou colonne renommée)', () => {
    expect(() => buildAffinityStatLevels([row('a', 20)])).toThrow(/aucun RewardBuffID/);
  });
});

describe('buildGifts — points lus dans ItemEnchantExpTemplet', () => {
  const present = {
    kind: 'item',
    name: dict('Gift'),
    // Le texte dit 100 : il ne compte plus, seule la table fait foi.
    desc: dict('Use to increase their Affinity level by 100.'),
    icon: 'ic_gift',
    grade: 'normal',
    type: 'present',
    subType: 'present_01',
    star: 0,
  } as unknown as CatalogEntry;
  const items: Row[] = [{ ID: '23001', ItemSubType: 'ITS_PRESENT_01', ItemGrade: 'IG_NORMAL' }];
  const exp = (ExpValue: string, BasicStar = '0'): Row => ({
    ItemSubType: 'ITS_PRESENT_01',
    ItemGrade: 'IG_NORMAL',
    BasicStar,
    ExpValue,
  });

  it('points = ExpValue de (sous-type, grade, BasicStar 0), sans lire le texte', () => {
    const out = buildGifts({ '23001': present }, { items, enchantExp: [exp('300')] });
    expect(out.map((g) => [g.id, g.points, g.presentType])).toEqual([['23001', 300, 'present_01']]);
  });

  it('ligne manquante (ou seulement à BasicStar ≠ 0) → jette', () => {
    expect(() =>
      buildGifts({ '23001': present }, { items, enchantExp: [exp('300', '1')] }),
    ).toThrow(/ItemEnchantExpTemplet/);
  });

  it('cadeau réservé à un héros : écarté', () => {
    const own = { ...present, characterLimit: '2000001' } as CatalogEntry;
    expect(() => buildGifts({ '23001': own }, { items, enchantExp: [exp('300')] })).toThrow(
      /aucun cadeau/,
    );
  });
});

describe('eeAffinityLevelOf — niveau d’affinité qui débloque l’EE', () => {
  const ee = (id: string, trust: string): Row => ({
    ID: id,
    ItemSubType: 'ITS_EQUIP_EXCLUSIVE',
    TrustLevelLimit: trust,
  });

  it('TrustLevelLimit commun aux EE, les autres objets ignorés', () => {
    expect(
      eeAffinityLevelOf([
        ee('1', '10'),
        ee('2', '10'),
        { ID: '3', ItemSubType: 'ITS_EQUIP_OOPARTS', TrustLevelLimit: '30' },
      ]),
    ).toBe(10);
  });

  it('aucune EE, valeurs divergentes ou nulles → jette', () => {
    expect(() => eeAffinityLevelOf([])).toThrow(/aucun ITS_EQUIP_EXCLUSIVE/);
    expect(() => eeAffinityLevelOf([ee('1', '10'), ee('2', '20')])).toThrow(/TrustLevelLimit/);
    expect(() => eeAffinityLevelOf([ee('1', ''), ee('2', '')])).toThrow(
      /TrustLevelLimit des EE nul/,
    );
  });
});

describe('buildPreferredGiftBonus — GameConfig TRUST_ENCHANT_INCREASE_VALUE', () => {
  const cfg = (ValueString?: string): Row[] => [
    { ID: 'OTHER', ValueString: '7' },
    { ID: 'TRUST_ENCHANT_INCREASE_VALUE', ...(ValueString !== undefined ? { ValueString } : {}) },
  ];

  it('Value × 0,01 (50 → 0,5)', () => {
    expect(buildPreferredGiftBonus(cfg('50'))).toBe(0.5);
    expect(buildPreferredGiftBonus(cfg('30'))).toBe(0.3);
  });

  it('absent ou non numérique → jette', () => {
    expect(() => buildPreferredGiftBonus(cfg())).toThrow(/TRUST_ENCHANT_INCREASE_VALUE/);
    expect(() => buildPreferredGiftBonus(cfg('abc'))).toThrow(/TRUST_ENCHANT_INCREASE_VALUE/);
    expect(() => buildPreferredGiftBonus([{ ID: 'OTHER', ValueString: '7' }])).toThrow(
      /TRUST_ENCHANT_INCREASE_VALUE/,
    );
  });
});

// ─── 2. Invariants sur la donnée committée ───────────────────────────────────

const h = heroGrowthData as unknown as HeroGrowthData;
const itemIds = new Set(Object.keys(itemsData as Record<string, unknown>));

describe('hero-growth.json — invariants', () => {
  // Ajout du 13/12 : vérifié dès que le fichier promu le porte.
  it('eeAffinityLevel : entier positif quand présent', () => {
    const v = (h as Partial<HeroGrowthData>).eeAffinityLevel;
    if (v !== undefined) expect(Number.isInteger(v) && v > 0).toBe(true);
  });

  it('limit break : paliers ordonnés (fromLevel croissant, toLevel > fromLevel)', () => {
    const bad: string[] = [];
    expect(Object.keys(h.limitBreak).length).toBeGreaterThan(0);
    for (const [star, steps] of Object.entries(h.limitBreak)) {
      let prev = -1;
      for (const s of steps) {
        if (s.fromLevel <= prev) bad.push(`${star} : fromLevel ${s.fromLevel} après ${prev}`);
        prev = s.fromLevel;
        if (s.toLevel <= s.fromLevel) bad.push(`${star} : toLevel ${s.toLevel} ≤ ${s.fromLevel}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('skill upgrade & special equip triés par niveau', () => {
    const bad: string[] = [];
    const sorted = (levels: number[], label: string) => {
      if ([...levels].sort((a, b) => a - b).join() !== levels.join()) bad.push(label);
    };
    for (const [star, rows] of Object.entries(h.skillUpgrade))
      sorted(
        rows.map((r) => r.level),
        `skillUpgrade ${star}`,
      );
    sorted(
      h.specialEquip.ee.map((r) => r.level),
      'ee',
    );
    sorted(
      h.specialEquip.talisman.map((r) => r.level),
      'talisman',
    );
    expect(bad).toEqual([]);
  });

  it('xpFood trié par XP croissant, XP > 0', () => {
    const bad: string[] = [];
    let prev = -1;
    for (const f of h.xpFood) {
      if (f.xp <= 0) bad.push(`${f.id} : xp ${f.xp}`);
      if (f.xp < prev) bad.push(`${f.id} : non trié (${f.xp} < ${prev})`);
      prev = f.xp;
    }
    expect(bad).toEqual([]);
  });

  it('courbes : cumulées strictement croissantes, démarrant à 0 (héros 120, affinité 100)', () => {
    const bad: string[] = [];
    for (const [label, curve] of [
      ['xpCurve', h.xpCurve],
      ['affinityCurve', h.affinityCurve],
    ] as const) {
      if (curve[0] !== 0) bad.push(`${label} : démarre à ${curve[0]}`);
      for (let i = 1; i < curve.length; i++)
        if (curve[i] <= curve[i - 1]) bad.push(`${label} : palier ${i + 1} = ${curve[i]}`);
    }
    expect(bad).toEqual([]);
    // Le niveau max EST le contrat de l'outil (la saisie lit la longueur de la
    // courbe) : un cran de plus et elle accepterait une valeur que le jeu
    // refuse. On l'adosse donc à la constante du jeu, pas à « 120 » écrit ici.
    const maxLevel = (damageConfigData as { config: { MAX_CHARACTER_LEVEL: number } }).config
      .MAX_CHARACTER_LEVEL;
    expect(h.xpCurve).toHaveLength(maxLevel);
    // Pas de constante de jeu pour l'affinité max (100 au 2026-07-16) : la
    // parité avec trust-character est tenue par solver.test.ts.
    expect(h.affinityCurve.length).toBeGreaterThan(1);
  });

  it('cadeaux : points > 0, types present_0X, chaque grade a son palier', () => {
    const bad: string[] = [];
    for (const g of h.gifts) {
      if (g.points <= 0) bad.push(`${g.id} : ${g.points} pts`);
      if (!/^present_0\d$/.test(g.presentType)) bad.push(`${g.id} : type ${g.presentType}`);
      if (!itemIds.has(g.id)) bad.push(`${g.id} : absent d’items.json`);
    }
    expect(bad).toEqual([]);
    // Un palier de points par grade, qui monte avec le grade (100 → 200 → 500
    // → 1000 au 2026-07-16 : le barème est au jeu, la règle est ici).
    const GRADES = ['normal', 'magic', 'rare', 'unique'];
    const byGrade = new Map<string, Set<number>>();
    for (const g of h.gifts) {
      expect(GRADES, `${g.id} : grade ${g.grade}`).toContain(g.grade);
      byGrade.set(g.grade, (byGrade.get(g.grade) ?? new Set()).add(g.points));
    }
    const ladder = GRADES.filter((g) => byGrade.has(g)).map((g) => [...byGrade.get(g)!]);
    for (const pts of ladder) expect(pts).toHaveLength(1);
    for (let i = 1; i < ladder.length; i++) expect(ladder[i][0]).toBeGreaterThan(ladder[i - 1][0]);
  });

  it('bonus du cadeau préféré : une fraction positive', () => {
    expect(h.preferredGiftBonus).toBeGreaterThan(0);
    expect(h.preferredGiftBonus).toBeLessThan(10);
  });

  it('fusion : paliers 1→5 continus, coût > 0, couple base ≠ fusionné', () => {
    const bad: string[] = [];
    expect(h.fusion.length).toBeGreaterThan(0);
    for (const f of h.fusion) {
      if (f.baseId === f.fusionId) bad.push(`${f.fusionId} : fusionne sur lui-même`);
      if (f.requiredStar <= 0) bad.push(`${f.fusionId} : étoile requise ${f.requiredStar}`);
      f.levels.forEach((l, i) => {
        if (l.level !== i + 1) bad.push(`${f.fusionId} : palier ${l.level} en position ${i + 1}`);
        if (l.cost.count <= 0) bad.push(`${f.fusionId} L${l.level} : coût ${l.cost.count}`);
        if (!itemIds.has(l.cost.item.id))
          bad.push(`${f.fusionId} L${l.level} : item ${l.cost.item.id} absent`);
      });
    }
    expect(bad).toEqual([]);
    // Le premier palier EST le déblocage, et il coûte plus cher que les suivants :
    // l'outil s'appuie dessus pour distinguer « pas encore fusionné » de « à monter ».
    for (const f of h.fusion) {
      expect(f.levels[0].cost.count).toBeGreaterThan(f.levels[1].cost.count);
    }
  });

  it('chaque item de coût est résolu (id dans items.json, name/icon/grade)', () => {
    const bad: string[] = [];
    const chk = (id: string, name: { en?: string }, where: string) => {
      if (!itemIds.has(id)) bad.push(`${where} : item ${id} absent`);
      if (!name?.en) bad.push(`${where} : item ${id} sans nom`);
    };
    for (const [star, rows] of Object.entries(h.skillUpgrade))
      for (const r of rows) for (const m of r.manuals) chk(m.item.id, m.item.name, `skill ${star}`);
    for (const [k, grp] of Object.entries(h.specialEquip))
      for (const r of grp) for (const m of r.materials) chk(m.item.id, m.item.name, k);
    for (const f of h.xpFood) chk(f.id, f.name, 'xpFood');
    for (const f of h.fusion)
      for (const l of f.levels) chk(l.cost.item.id, l.cost.item.name, `fusion ${f.fusionId}`);
    expect(bad).toEqual([]);
  });
});
