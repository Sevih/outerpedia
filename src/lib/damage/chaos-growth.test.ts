/**
 * Croissance Chaos — Personal Gift, prismes, option du Chaos Module.
 * Montants posés à la main (tables du jeu 1.4.23).
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import chaosModuleData from '../../../data/generated/equipment/chaos-module.json';
import {
  ascensionBuffId,
  moduleBuffId,
  moduleFitsClass,
  moduleOptionWeighs,
  parsePrismCode,
} from './chaos-growth';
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

  it('un module d’une autre classe ne pèse pas (code venu de l’URL)', () => {
    // 2000089 est Striker (CCT_ATTACKER) : son module pose, ceux des autres non.
    expect(report({ cm: 'ATTACKER_03_1' }).chaosPassives?.entries.length).toBeGreaterThan(0);
    for (const cm of ['RANGER_02_1', 'MAGE_02_1', 'DEFENDER_02_1', 'PRIEST_02_1']) {
      const p = report({ cm }).chaosPassives;
      expect(p?.entries.filter((e) => e.source === 'module')).toEqual([]);
      expect(p?.unresolved.map((u) => u.reason)).toEqual(["module d'une autre classe"]);
    }
  });

  it('un code hors format est écarté', () => {
    expect(moduleBuffId('MAGE_06')).toBe('BID_CHAOS_MODULE_MAGE_06');
    expect(moduleBuffId('../x')).toBeUndefined();
  });

  it('classe du module lue dans son code', () => {
    expect(moduleFitsClass('BID_CHAOS_MODULE_RANGER_03_1', 'CCT_RANGER')).toBe(true);
    expect(moduleFitsClass('BID_CHAOS_MODULE_RANGER_03_1', 'CCT_DEFENDER')).toBe(false);
    expect(moduleFitsClass('BID_CHAOS_MODULE_PRIEST_07', 'CCT_PRIEST')).toBe(true);
    expect(moduleFitsClass('BID_CHAOS_MODULE_MAGE_07', undefined)).toBe(true);
  });
});

describe('Gift Infusion', () => {
  const boost = (a: string, z: Partial<CalculatorUrlState> = {}) =>
    report({ a, ...z }).combatStats.damage_boost ?? 0;

  it('+40 % ou +20 % selon le héros, rien pour les autres', () => {
    const ids = Object.entries(data.characters.characters);
    const of = (buff?: string) => ids.find(([, c]) => c.dailyGiftBuffId === buff)![0];
    for (const [id, gain] of [
      [of('Interacion_DMG_Boost_01'), 400],
      [of('Interacion_DMG_Boost_02'), 200],
      [of(undefined), 0],
    ] as const)
      expect(boost(id, { gi: 1 }) - boost(id)).toBe(gain);
  });
});

describe('bonus +15 (Singularity Ascension)', () => {
  it('« dans la Singularity » : l’arme et l’accessoire s’ajoutent, rien ailleurs', () => {
    const z = { ab15: ['singularity_15', 'singularity_15'] };
    const gain = (mode: string) => rate(report(z, { mode })) - rate(report({}, { mode }));
    expect(gain('monad_battle_2')).toBe(2 * 1320);
    expect(gain('raid_1')).toBe(0);
  });

  it('contre un élément : seulement face à cet élément', () => {
    const z = { ab15: ['fire_21', ''] };
    const gain = (element: string) => rate(report(z, { element })) - rate(report({}, { element }));
    expect(gain('CET_FIRE')).toBe(1000);
    expect(gain('CET_LIGHT')).toBe(0);
  });

  // Montants des rangs extrêmes, posés à la main (tables du jeu 1.4.23).
  it.each([
    ['earth', 'CET_EARTH'],
    ['waher', 'CET_WATER'], // orthographe de la table
    ['fire', 'CET_FIRE'],
    ['light', 'CET_LIGHT'],
    ['dark', 'CET_DARK'],
  ])('%s : +40 à +100 %% face à %s, rien face aux autres', (code, own) => {
    for (const element of ['CET_EARTH', 'CET_WATER', 'CET_FIRE', 'CET_LIGHT', 'CET_DARK'])
      for (const [level, value] of [
        [1, 400],
        [21, 1000],
      ]) {
        const gain =
          rate(report({ ab15: [`${code}_${level}`, ''] }, { element })) -
          rate(report({}, { element }));
        expect(gain, `${level} ${element}`).toBe(element === own ? value : 0);
      }
  });

  it('« ultime dans la Singularity » : +200 % au S3 seul, rien ailleurs', () => {
    const gains = (mode: string) => {
      const base = report({}, { mode });
      const withBonus = report({ ab15: ['singularity_skill03_5', ''] }, { mode });
      return base.slots.map((s, i) => [s.slot, rate(withBonus, i) - rate(base, i)] as const);
    };
    const inside = gains('monad_battle_2');
    expect(inside.some(([slot]) => slot === 'S3')).toBe(true);
    for (const [slot, gain] of inside) expect(gain, slot).toBe(slot === 'S3' ? 2000 : 0);
    for (const [slot, gain] of gains('raid_1')) expect(gain, slot).toBe(0);
  });

  it('refuse le bonus déjà dans la fiche et les bonus défensifs', () => {
    expect(ascensionBuffId('common_21')).toBeUndefined();
    expect(ascensionBuffId('reduce__fire_1')).toBeUndefined();
  });
});

describe('héros transformé (Demiurge Saeran)', () => {
  const saeran = (z: Partial<CalculatorUrlState>, target = {}) =>
    buildDamageReport(
      buildInputsFromZ({ a: '2000129', eo: 0, x: 0, v: { atk: '10000', hp: '20000' }, ...z })
        .attacker!,
      { element: 'CET_FIRE', stats: { def: 1000 }, boss: true, ...target },
      data,
    );
  const dmg = (r: ReturnType<typeof report>, slot: string, burst?: number) =>
    r.slots
      .find((s) => s.slot === slot && s.burst === burst)!
      .report.states[0].branches.find((b) => b.branch === 'normal')!;

  it('prend le kit de la forme, dont les Punishments', () => {
    const dots = (r: ReturnType<typeof report>) => r.slots.flatMap((s) => s.dots ?? []);
    expect(dots(saeran({})).some((d) => d.type === 'BT_DOT_PUNISH')).toBe(false);
    expect(dots(saeran({ fm: 1 })).some((d) => d.type === 'BT_DOT_PUNISH')).toBe(true);
  });

  it('chaque Punishment déclaré retire 300 ‰', () => {
    const r = (punishments: number) => dmg(saeran({ fm: 1 }, { punishments }), 'S1').damageRate;
    expect(r(0) - r(2)).toBe(600);
  });

  it('l’ATK posée par le burst 2 ne s’ajoute pas à l’ATK déjà cochée', () => {
    const b2 = (b: string[]) => dmg(saeran({ fm: 1, b }), 'S1', 2).totalDamage;
    expect(b2(['atk'])).toBe(b2([]));
  });
});

// Seul Skadi sans transformation est mesuré (relevés `skadi-harshna-infusion-*`) ;
// les deux formes sont lues dans le client, pas encore vues en jeu.
describe('Gift Infusion et changement de forme', () => {
  const gain = (a: string, stat: string, fm: boolean) => {
    const z = { a, tm: 'atk', cs: [], ...(fm ? { fm: 1 as const } : {}) };
    const target = { element: 'CET_EARTH' };
    return report({ ...z, gi: 1 }, target).combatStats[stat] - report(z, target).combatStats[stat];
  };

  it('avant transformation, les bonus d’équipe du héros comptent deux fois', () => {
    const r = (z: Partial<CalculatorUrlState>) =>
      report({ a: '2000114', ...z }).chaosPassives?.entries.filter((e) => e.source === 'infusion');
    expect(r({ gi: 1 })!.length).toBeGreaterThan(1);
    expect(r({})).toBeUndefined();
  });

  it('Demiurge Saeran transformée : plus rien n’est doublé', () => {
    for (const stat of ['atk', 'hp', 'def']) expect(gain('2000129', stat, true), stat).toBe(0);
  });

  it('Demiurge Luna transformée : seuls ses PV max restent ceux d’avant', () => {
    for (const stat of ['atk', 'def']) expect(gain('2000119', stat, true), stat).toBe(0);
    expect(gain('2000119', 'hp', true)).toBe(gain('2000119', 'hp', false));
  });
});

describe("options de module proposées à l'écran", () => {
  // Celles que le rapport lit : dégâts du porteur et perte de PV du Ranger.
  // Les autres (priorité, soins, réductions subies, débuffs prolongés) ne
  // changent aucune ligne. Un code par effet, pris dans les options du module
  // (certains codes ont un seul numéro, `BID_CHAOS_MODULE_MAGE_01`, d'autres
  // deux, `…_MAGE_02_1`).
  it('les dégâts et la perte de PV, pas le reste', () => {
    const buffs = (buffsData as unknown as DamageData['buffs']).buffs;
    const byEffect = new Map<string, string>();
    for (const rows of Object.values(chaosModuleData.groups))
      for (const r of rows) if (!byEffect.has(r.effect)) byEffect.set(r.effect, r.buffId);
    expect(byEffect.size).toBe(20);
    for (const id of byEffect.values()) expect(buffs[id], id).toBeDefined();
    const kept = [...byEffect]
      .filter(([, id]) => moduleOptionWeighs(buffs[id]?.[0]))
      .map(([effect]) => effect)
      .sort();
    expect(kept).toEqual([
      'UO_MODULE_ATTACKER_01',
      'UO_MODULE_ATTACKER_02', // Dual Attack
      'UO_MODULE_ATTACKER_03',
      'UO_MODULE_ATTACKER_04',
      'UO_MODULE_MAGE_01',
      'UO_MODULE_MAGE_02',
      'UO_MODULE_MAGE_03',
      'UO_MODULE_RANGER_03',
    ]);
  });
});
