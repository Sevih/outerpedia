/**
 * Croissance Chaos — Personal Gift, prismes, option du Chaos Module.
 * Montants posés à la main (tables du jeu 1.4.23).
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import { moduleBuffId, parsePrismCode } from './chaos-growth';
import { buildDamageReport, type DamageData } from './inputs';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
} as unknown as DamageData;

// Caren (Eau, Striker) contre une cible manuelle : Feu (avantage) ou Lumière.
const report = (
  z: Partial<CalculatorUrlState>,
  target: { mode?: string; broken?: boolean; element?: string } = {},
) => {
  const { attacker } = buildInputsFromZ({
    a: '2000089',
    eo: 0,
    v: { atk: '10000', def: '5000', hp: '20000', critical_dmg: '300' },
    ...z,
  });
  return buildDamageReport(
    attacker!,
    { element: target.element ?? 'CET_FIRE', stats: { def: 1000 }, boss: true, ...target },
    data,
  );
};
const rate = (r: ReturnType<typeof report>, slot = 0) =>
  r.slots[slot].report.states[0].branches.find((b) => b.branch === 'critical')!.damageRate;

describe('Personal Gift', () => {
  it('avantage d’élément : +15 % par niveau, rien sans avantage', () => {
    const gain = (lv: number, element: string) =>
      rate(report({ pg: [lv, 0] }, { element })) - rate(report({}, { element }));
    expect(gain(1, 'CET_FIRE')).toBe(150);
    expect(gain(5, 'CET_FIRE')).toBe(750);
    expect(gain(5, 'CET_LIGHT')).toBe(0);
  });

  it('cible en break : +75 % au niveau 5, rien hors break', () => {
    const gain = (broken: boolean) =>
      rate(report({ pg: [0, 5] }, { broken })) - rate(report({}, { broken }));
    expect(gain(true)).toBe(750);
    expect(gain(false)).toBe(0);
  });
});

describe('Astral Prisms', () => {
  const six = { pr: ['atk3', 'atk3', 'atk3', 'damage_boost1', 'damage_boost2', ''] };

  it('en Singularity et en Chaos Rift seulement', () => {
    const base = report({}).combatStats;
    for (const mode of ['monad_battle_2', 'chaos_rift']) {
      const s = report(six, { mode }).combatStats;
      expect(s.atk).toBeGreaterThan(base.atk);
      expect(s.damage_boost - (base.damage_boost ?? 0)).toBe(150 + 187);
    }
    expect(report(six, { mode: 'raid_1' }).combatStats).toEqual(
      report({}, { mode: 'raid_1' }).combatStats,
    );
  });

  it('codes de z : stat connue, niveau 1 à 3', () => {
    expect(parsePrismCode('atk3')).toEqual({ stat: 'atk', level: 3 });
    for (const bad of ['atk4', 'atk0', 'toString1', '', 3])
      expect(parsePrismCode(bad)).toBeUndefined();
  });
});

describe('Chaos Module', () => {
  it('dégâts de l’attaque de base : le S1 seul', () => {
    const plain = report({});
    const r = report({ cm: 'ATTACKER_03_1' });
    expect(rate(r, 0) - rate(plain, 0)).toBe(500);
    expect(rate(r, 2) - rate(plain, 2)).toBe(0);
  });

  it('dégâts de l’ultime : le S3 seul', () => {
    const plain = report({});
    const r = report({ cm: 'ATTACKER_01_1' });
    expect(rate(r, 0) - rate(plain, 0)).toBe(0);
    expect(rate(r, 2) - rate(plain, 2)).toBe(500);
  });

  it('sous condition de stat : déclarée par le joueur', () => {
    const plain = rate(report({}));
    expect(rate(report({ cm: 'ATTACKER_04_1' }))).toBe(plain);
    expect(
      rate(report({ cm: 'ATTACKER_04_1', cs: ['BID_CHAOS_MODULE_ATTACKER_04_1'] })) - plain,
    ).toBe(500);
  });

  it('un code hors format est écarté', () => {
    expect(moduleBuffId('MAGE_06')).toBe('BID_CHAOS_MODULE_MAGE_06');
    expect(moduleBuffId('../x')).toBeUndefined();
  });
});
