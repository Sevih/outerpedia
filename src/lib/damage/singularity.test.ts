/**
 * Dimensional Singularity — réduction et règles de rang, EX Buff, break.
 *
 * Règles lues dans le client 1.4.23 (cf. singularity.ts). Les MONTANTS viennent
 * des tables (buffs.json) ; les taux attendus sont posés à la main, pour qu'un
 * changement du moteur se voie même si la donnée bouge avec lui. Témoin :
 * Belial (Feu, donjon 75000101), sans passif propre actif hors conditions.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import encountersData from '../../../data/generated/encounters.json';
import singularityData from '../../../data/generated/singularity.json';
import {
  buildDamageReport,
  type AttackerBuildInput,
  type DamageData,
  type DamageReportResult,
  type TargetBuildInput,
} from './inputs';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ } from './scenario';
import {
  pickExBuff,
  singularityExBuffOf,
  singularityExChoice,
  type SingularityData,
} from './singularity';

const FIRE_BUFF = 'singularity_passive_ex_up_fire';
const STRIKER_BUFF = 'singularity_passive_ex_up_attack';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
} as unknown as DamageData;

const DUNGEON = '75000101';
const BELIAL = '60000001';
const RANKS = (encountersData as unknown as Record<string, { ranks: { name: string }[] }>)[DUNGEON]
  .ranks;
const rankIdx = (name: string): number => {
  const i = RANKS.findIndex((r) => r.name === name);
  expect(i, `rang ${name}`).toBeGreaterThanOrEqual(0);
  return i;
};

// Contre un boss Feu : Caren (Eau, Striker) a l'avantage, Eris (Feu, Striker)
// est neutre, Rhona (Terre, Striker) est désavantagée.
const CAREN = '2000089';
const ERIS = '2000117';
const RHONA = '2000008';

/** Dégâts critiques de 300 % : l'écart de taux se lit sans toucher au plancher. */
const attacker = (id: string): AttackerBuildInput => ({
  id,
  level: 120,
  affinityLevel: 0,
  codexLevel: 0,
  skillLevels: {},
  sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
});

const target = (rank: string, over: Partial<TargetBuildInput> = {}): TargetBuildInput => {
  const r = resolvePresetTarget(`${DUNGEON}:${BELIAL}`, rankIdx(rank));
  expect(r).toBeDefined();
  return {
    element: r!.element,
    stats: r!.stats,
    boss: true,
    mode: r!.mode,
    monsterId: r!.monsterId,
    ...(r!.rankOptions ? { rankOptions: r!.rankOptions } : {}),
    ...over,
  };
};

const s1 = (r: DamageReportResult) =>
  Object.fromEntries(r.slots[0].report.states[0].branches.map((b) => [b.branch, b]));
const run = (id: string, t: TargetBuildInput) => s1(buildDamageReport(attacker(id), t, data));

/** Réduction de la FICHE de Belial, à tout rang (celle du rang s'y ajoute). */
const BASE_REDUCE = 500;

describe('Singularity — réduction de dégâts du rang', () => {
  it.each([
    ['E++', 0],
    ['D', 50],
    ['C', 150],
    ['B', 150],
    ['A', 250],
    ['AA', 300],
    ['AAA', 400],
    ['S', 700],
    ['S+', 900],
    ['S++', 1100],
    ['SS', 1300],
    ['SS+', 1500],
    ['SS++', 1700],
    ['SSS', 2000],
    ['EX', 2000],
    ['EX+++', 2000],
  ])('rang %s : %i ‰, celle du rang seul (jamais la somme des précédents)', (rank, reduce) => {
    const r = buildDamageReport(attacker(CAREN), target(rank), data);
    expect(r.targetStats.dmgRed).toBe(BASE_REDUCE + reduce);
    // Le taux critique perd exactement cette réduction.
    const bare = s1(
      buildDamageReport(attacker(CAREN), target(rank, { rankOptions: undefined }), data),
    );
    expect(bare.critical!.damageRate - s1(r).critical!.damageRate).toBe(reduce);
  });

  // `CFormula.CalcFinalStat` : (base + buffs) — fiche et rang se cumulent, sans
  // plafond en Singularity. L'EX Buff ne rend donc que la part du rang.
  it.each([
    ['Belial', '75000101:60000001', 500],
    ['Ksai', '75000102:60000002', 1500],
    ['Tyrant Toddler', '75000104:60000004', 1500],
  ])('%s : réduction de la fiche + celle du rang EX', (_name, id, base) => {
    const at = (rank: string) => {
      const r = resolvePresetTarget(id, rankIdx(rank))!;
      return buildDamageReport(
        attacker(CAREN),
        {
          element: r.element,
          stats: r.stats,
          monsterId: r.monsterId,
          ...(r.rankOptions ? { rankOptions: r.rankOptions } : {}),
        },
        data,
      ).targetStats.dmgRed;
    };
    expect(at('E')).toBe(base);
    expect(at('EX')).toBe(base + 2000);
  });

  it('coup normal en SSS : le taux tombe au plancher de 300 ‰', () => {
    expect(run(CAREN, target('SSS')).normal!.damageRate).toBe(300);
  });

  it('s’ajoute à la réduction de l’enrage (+400 ‰)', () => {
    const r = buildDamageReport(attacker(CAREN), target('SSS', { enraged: true }), data);
    expect(r.targetStats.dmgRed).toBe(BASE_REDUCE + 2000 + 400);
  });
});

describe('Singularity — règle d’élément à partir de S (−70 % au final)', () => {
  /** Part du coup gardée par la règle (options du rang, moins la réduction). */
  const kept = (id: string, rank: string): number => {
    const t = target(rank);
    const without = (t.rankOptions ?? []).filter((o) => !/_Normal_1_/.test(o));
    return (
      run(id, t).critical!.totalDamage /
      run(id, { ...t, rankOptions: without }).critical!.totalDamage
    );
  };

  it('avantage : rien ; neutre ou désavantage : 30 % des dégâts', () => {
    expect(kept(CAREN, 'S')).toBe(1);
    expect(kept(ERIS, 'S')).toBeCloseTo(0.3, 2);
    expect(kept(RHONA, 'S')).toBeCloseTo(0.3, 2);
  });

  it('avant S : pas de règle d’élément', () => {
    expect(kept(ERIS, 'AAA++')).toBe(1);
    expect(kept(RHONA, 'AAA++')).toBe(1);
  });
});

describe('Singularity — DoT réduits, une réduction par rang, qui se cumulent', () => {
  // Gnosis Beth : l'Eternal Bleeding de son S1, sans le renfort de sa transcendance.
  const tick = (rank: string): number => {
    const r = buildDamageReport(
      {
        ...attacker('2000092'),
        transcendIndex: 0,
        sheet: { ...attacker('2000092').sheet, buff_chance: 3000 },
      },
      target(rank),
      data,
    );
    return r.slots[0].dots![0].damagePerTick;
  };

  it('EX −20 %, EX+ −50 %, plus rien dès EX++', () => {
    const full = tick('SSS++');
    expect(full).toBeGreaterThan(0);
    expect(tick('EX') / full).toBeCloseTo(0.8, 2);
    expect(tick('EX+') / full).toBeCloseTo(0.5, 2);
    expect(tick('EX++')).toBeLessThanOrEqual(1);
    expect(tick('EX+++')).toBeLessThanOrEqual(1);
  });

  it('la réduction de dégâts directs, elle, n’est portée qu’une fois', () => {
    const held = target('EX+').rankOptions!;
    expect(held.filter((o) => /limit_dot/.test(o))).toHaveLength(2);
    expect(new Set(held).size).toBe(held.length);
  });
});

describe('Singularity — EX Buff', () => {
  const boost = (id: string, exBuff: string): number =>
    run(id, target('EX', { exBuff })).critical!.damageRate -
    run(id, target('EX')).critical!.damageRate;

  it('+200 % pour l’élément ou la classe visés, rien pour les autres', () => {
    expect(boost(ERIS, FIRE_BUFF)).toBe(2000);
    expect(boost(CAREN, FIRE_BUFF)).toBe(0);
    expect(boost(CAREN, STRIKER_BUFF)).toBe(2000);
    expect(boost('2000093', STRIKER_BUFF)).toBe(0); // Holy Night Dianne, Ranger
  });

  it('une option absente des tables est signalée, jamais comptée', () => {
    const r = buildDamageReport(attacker(CAREN), target('EX', { exBuff: 'inconnu' }), data);
    expect(r.bossPassives!.unresolved.some((u) => u.buffId === 'inconnu')).toBe(true);
  });

  const rules = singularityData as unknown as SingularityData;

  it('offert dès le rang EX, pas avant', () => {
    expect(singularityExChoice(rules, DUNGEON, RANKS, 'SSS++')).toBeUndefined();
    expect(singularityExChoice(rules, DUNGEON, RANKS, undefined)).toBeUndefined();
    for (const rank of ['EX', 'EX+++'])
      expect(singularityExChoice(rules, DUNGEON, RANKS, rank)!.options).toHaveLength(
        Object.keys(singularityData.exBuffs).length,
      );
  });

  it('chaque boss de la rotation a le sien, offert dans la liste', () => {
    for (const g of rules.groups)
      for (const b of g.bosses) {
        const own = singularityExBuffOf(rules, b.dungeon);
        expect(own, b.dungeon).toBeDefined();
        expect(singularityExChoice(rules, b.dungeon, RANKS, 'EX')!.default).toBe(own);
      }
  });

  it('le choix déclaré l’emporte s’il est offert, sinon celui du boss', () => {
    const choice = { default: 'a', options: ['a', 'b'] };
    expect(pickExBuff(choice, 'b')).toBe('b');
    expect(pickExBuff(choice, 'zz')).toBe('a');
    expect(pickExBuff(choice, undefined)).toBe('a');
    expect(pickExBuff(undefined, 'b')).toBeUndefined();
  });

  it('z `xb` et le rang traversent le pont jusqu’au moteur', () => {
    const z = (rank: string, xb?: string) =>
      buildInputsFromZ(
        { a: CAREN, ti: `${DUNGEON}:${BELIAL}`, si: rankIdx(rank), ...(xb ? { xb } : {}) },
        { resolvePreset: resolvePresetTarget },
      ).target!;
    expect(z('EX').exBuff).toBe(singularityExBuffOf(rules, DUNGEON));
    expect(z('EX', FIRE_BUFF).exBuff).toBe(FIRE_BUFF);
    expect(z('S', FIRE_BUFF).exBuff).toBeUndefined();
    expect(z('E').rankOptions).toBeUndefined();
    expect(z('S').rankOptions).toContain('Singularity_Passive_Dmg_down_aaa_3');
  });
});

describe('Break — buffs que la cible porte pendant son break', () => {
  it('dégâts subis +200 ‰, au-dessus de la réduction du rang', () => {
    const rate = (broken: boolean) => run(CAREN, target('SS', { broken })).critical!.damageRate;
    expect(rate(true) - rate(false)).toBe(200);
  });

  it('cible manuelle : les buffs de break communs', () => {
    const t = (broken: boolean): TargetBuildInput => ({
      element: 'fire',
      stats: { hp: 500000, def: 2000, res: 300 },
      broken,
    });
    const on = buildDamageReport(attacker(CAREN), t(true), data);
    const off = buildDamageReport(attacker(CAREN), t(false), data);
    expect(s1(on).critical!.damageRate - s1(off).critical!.damageRate).toBe(200);
    expect(on.targetStats.res).toBe(0);
    expect(off.targetStats.res).toBe(300);
  });

  it('un boss peut en porter d’autres : ceux de son kit font foi', () => {
    const [id, t] = Object.entries(data.targets!.targets).find(([, x]) =>
      x.rage?.breakBuffIds?.includes('BID_BREAK_1_4'),
    )!;
    const rate = (broken: boolean) =>
      run(CAREN, { element: t.element, stats: { hp: 500000, def: 2000 }, monsterId: id, broken })
        .critical!.damageRate;
    expect(rate(true) - rate(false)).toBe(1000);
  });
});
