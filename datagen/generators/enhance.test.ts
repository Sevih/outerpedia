/**
 * Invariants du générateur enhance sur `data/generated/equipment/enhance.json`
 * committé : les règles d'amélioration (facteurs, ascension Singularity, bonus
 * +15 parsés dans les descriptions du jeu) — une dérive rendrait la page détail
 * d'équipement fausse sans symptôme.
 *
 * Le générateur est tout en closures sur les tables (parsing de descriptions,
 * agrégation élémentaire) → invariants seuls, comme progression/quirks. Tourne
 * SANS `.gamedata`.
 */
import { describe, expect, it } from 'vitest';
import enhanceData from '../../data/generated/equipment/enhance.json';
import { loadTable, tablesStamp, type Row } from '../lib/tables';
import { subOptionLevelsOf, type EnhanceRules } from './enhance';

const e = enhanceData as unknown as EnhanceRules;

describe('enhance.json — facteurs & exemples', () => {
  it('facteurs de croissance positifs', () => {
    expect(e.enhanceFactor).toBeGreaterThan(0);
    expect(e.maxEnhance).toBeGreaterThan(0);
    expect(e.tierFactor).toBeGreaterThan(0);
  });

  it('exemples d’enhancement : grade/star/base bien formés', () => {
    expect(e.examples.length).toBeGreaterThan(0);
    const bad = e.examples.filter((x) => !x.grade || !(x.star > 0) || !x.statKey || !(x.base > 0));
    expect(bad).toEqual([]);
  });
});

describe('enhance.json — ascension Singularity', () => {
  it('éligibilité + activation cohérentes', () => {
    expect(e.singularity.minGrade).toBeTruthy();
    expect(e.singularity.minStar).toBeGreaterThan(0);
    expect(e.singularity.activation.factor).toBeGreaterThan(0);
  });

  it('paliers +11..+15 : `to` croissant, taux dans [0,100], facteur > 0', () => {
    const bad: string[] = [];
    let prev = -1;
    for (const s of e.singularity.steps) {
      if (s.to <= prev) bad.push(`to ${s.to} après ${prev}`);
      prev = s.to;
      if (s.rate < 0 || s.rate > 100) bad.push(`to ${s.to} : rate ${s.rate}`);
      if (!(s.factor > 0)) bad.push(`to ${s.to} : factor ${s.factor}`);
    }
    expect(bad).toEqual([]);
  });

  it('bonus +15 (armes/armure) : chaque grade a grade/color/range et un taux 0..100', () => {
    const bad: string[] = [];
    const groups = [
      ['weapon', e.singularity.bonuses.weapon],
      ['armor', e.singularity.bonuses.armor],
    ] as const;
    for (const [label, bonuses] of groups) {
      expect(bonuses.length, label).toBeGreaterThan(0);
      for (const b of bonuses) {
        if (!b.name?.en) bad.push(`${label} : bonus sans nom`);
        if (!b.grades.length) bad.push(`${label}/${b.name?.en} : 0 grade`);
        for (const g of b.grades) {
          if (!g.grade || !g.color)
            bad.push(`${label}/${b.name?.en} : grade « ${g.grade} » incomplet`);
          if (g.rate < 0 || g.rate > 100)
            bad.push(`${label}/${b.name?.en}/${g.grade} : rate ${g.rate}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('subOptionLevelsOf — segments jaunes au tirage', () => {
  // Un groupe comme en 1.11.802 : niveaux 0..2 sans limite, niveau 3 une fois.
  const group = (
    g: string,
    over: Partial<Record<'max3' | 'rate3' | 'count', string>> = {},
  ): Row[] =>
    [0, 1, 2, 3].map((level) => ({
      GroupID: g,
      ...(level ? { Level: String(level) } : {}), // le parseur omet les zéros
      Rate: level === 3 ? (over.rate3 ?? '50000') : '316666',
      MaxCount: level === 3 ? (over.max3 ?? '1') : '4',
      SubOptionCount: over.count ?? '4',
    }));

  it('4/3/3/3 : une seule sous-stat à 4 segments', () => {
    expect(subOptionLevelsOf([...group('1'), ...group('2')])).toEqual({
      maxYellow: 4,
      maxYellowSubstats: 1,
      randomCap: [4, 3, 3, 3],
    });
  });

  it('suit la table : MaxCount 2 au niveau 3 → 4/4/3/3', () => {
    expect(subOptionLevelsOf(group('1', { max3: '2' })).randomCap).toEqual([4, 4, 3, 3]);
  });

  it('un niveau jamais tiré (Rate 0) ne compte pas', () => {
    expect(subOptionLevelsOf(group('1', { rate3: '0' }))).toEqual({
      maxYellow: 3,
      maxYellowSubstats: 4,
      randomCap: [3, 3, 3, 3],
    });
  });

  it('lève sur une table vide ou des groupes divergents', () => {
    expect(() => subOptionLevelsOf([])).toThrow(/vide/);
    expect(() => subOptionLevelsOf([...group('1'), ...group('2', { max3: '2' })])).toThrow(
      /divergents/,
    );
  });
});

describe.skipIf(tablesStamp(['ItemSubOptionLevelTemplet']).includes('absent'))(
  'subOptionLevels — rejoint à ItemSubOptionLevelTemplet',
  () => {
    it('la table se résout, 4 segments au plus', () => {
      const r = subOptionLevelsOf(loadTable('ItemSubOptionLevelTemplet'));
      expect(r.maxYellow).toBeGreaterThan(0);
      expect(r.randomCap[0]).toBe(r.maxYellow);
    });
  },
);

// Forme seulement (R-087) ; ignoré tant que enhance.json promu n'a pas le champ.
const promoted = (enhanceData as unknown as Partial<EnhanceRules>).subOptionLevels;
describe.skipIf(!promoted)('enhance.json promu — subOptionLevels', () => {
  it('forme : entiers positifs, randomCap décroissant, commence par maxYellow', () => {
    const r = promoted!;
    const pos = (v: number): boolean => Number.isInteger(v) && v > 0;
    expect(pos(r.maxYellow) && pos(r.maxYellowSubstats)).toBe(true);
    expect(r.randomCap.length).toBeGreaterThan(0);
    expect(r.randomCap.every(pos)).toBe(true);
    expect(r.randomCap[0]).toBe(r.maxYellow);
    expect([...r.randomCap].sort((a, b) => b - a)).toEqual(r.randomCap);
  });
});
