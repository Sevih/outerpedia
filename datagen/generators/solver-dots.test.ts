/**
 * `dots` / `dotBoost` : les règles de lecture sur des lignes faites main, puis le contrat
 * entier contre le calculateur du site (mêmes DoT par attaque, même tick, même chance).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import buffsData from '../../data/generated/damage/buffs.json';
import charactersData from '../../data/generated/damage/characters.json';
import growthData from '../../data/generated/damage/growth.json';
import { buildDamageReport, type DamageData } from '../../src/lib/damage/inputs';
import { buildDotLine } from '../../src/lib/damage/report';
import type { DamageSkill } from '../damage/characters';
import type { Row } from '../lib/tables';
import { DOT_BOOST, dotsOf, kitDotBoosts, type DotBoost, type SolverDots } from './solver-dots';
import { launchPenOf, type LaunchPenTables } from './solver-launch-pen';

const row = (over: Row): Row => ({
  BuffID: 'x',
  Level: '1',
  Type: 'BT_DOT_BLEED',
  StatType: 'ST_ATK',
  ApplyingType: 'OAT_RATE',
  TargetType: 'ENEMY',
  BuffDebuffType: 'DEBUFF',
  BuffCreateType: 'SKILL_FINISH',
  CallerSkillType: 'SKT_ALL',
  CreateRate: '1000',
  TurnDuration: '2',
  StackCount: '1',
  Value: '725',
  IsIDOverlap: 'True',
  IsTypeOverlap: 'True',
  ...over,
});
const tables = (...rows: Row[]): LaunchPenTables => ({
  buffs: new Map(rows.map((r) => [r.BuffID, [r]])),
  groups: new Map(),
  effectName: (id) => `#${id}`,
  tooltipGroups: new Map([['51', ['2000056']]]),
});
const hero = { class: 'CCT_MAGE', element: 'CET_WATER', skills: [{ id: '1' }] };
const skill = (type: string, ...buffIds: string[]) =>
  ({ 1: { id: '1', type, levels: [{ level: 1, buffIds }] } }) as unknown as Record<
    string,
    DamageSkill
  >;
const base = { id: 'x', type: 'BT_DOT_BLEED', stat: 'atk', rate: 725, turns: 2, chance: 1000 };
const one = (over: Row, marks?: Map<number, number>) =>
  dotsOf(hero as never, skill('SKT_FIRST', 'x'), tables(row(over)), marks).S1;

describe('dotsOf — une ligne', () => {
  it('stat du tick : celle de la ligne, l’ATK d’une Burn, l’Effectiveness, les PV de la cible', () => {
    expect(one({})).toEqual([base]);
    expect(one({ StatType: 'ST_HP' })?.[0].stat).toBe('hp');
    expect(one({ Type: 'BT_DOT_BURN', StatType: 'ST_NONE' })?.[0]).toMatchObject({
      stat: 'atk',
      ignoresDef: true,
    });
    expect(one({ Type: 'BT_DOT_2000092' })?.[0]).toMatchObject({ stat: 'eff', ignoresDef: true });
    expect(one({ Type: 'BT_DOT_CURSE' })?.[0].stat).toBe('targetHp');
  });

  it('conditions : cible, avantage, état, niveau d’EE', () => {
    const cond = (c: string, v = '0', marks?: Map<number, number>) => {
      const found = one({ BuffConditionType: c, BuffConditionValue: v }, marks);
      return Object.fromEntries(Object.entries(found?.[0] ?? {}).filter(([k]) => !(k in base)));
    };
    expect(cond('OWNER_IS_BOSS', '1')).toEqual({ target: { boss: true } });
    expect(cond('OWNER_ALONE')).toEqual({ target: { alone: true } });
    expect(cond('ATTACKER_ELEMENT_WIN')).toEqual({ when: 'advantage' });
    // Le porteur d'un DoT est la cible.
    expect(cond('OWNER_HAS_BUFF', '26')).toEqual({ state: { en: 'Target has #26' } });
    expect(cond('CASTER_HAS_BUFF', '51')).toEqual({ state: { en: 'Self has #51' } });
    const ee = new Map([[2200095, 10]]);
    expect(cond('CASTER_HAS_BUFF', '2200095', ee)).toEqual({ eeFrom: 10 });
    expect(cond('CASTER_HAS_NOT_BUFF', '2200095', ee)).toEqual({ eeBelow: 10 });
    expect(() => cond('OWNER_FOO')).toThrow(/FOO/);
  });

  it('écarte les passifs et les renforts, jette sur une pose non prévue', () => {
    expect(one({ BuffCreateType: 'ON_TURN' })).toBeUndefined();
    expect(one({ Type: 'BT_BLEED_ENHANCE' })).toBeUndefined();
    expect(one({ TargetType: 'ME' })).toBeUndefined();
    expect(() => one({ TargetType: 'ENEMY_TEAM_ONE_RANDOM' })).toThrow(/pose non prévue/);
    expect(() => one({ BuffCreateType: 'ON_FOO' })).toThrow(/pose non prévue/);
    expect(() => one({ Type: 'BT_DOT_9999999' })).toThrow(/sans formule/);
  });
});

describe('dotsOf — une attaque', () => {
  it('deux poses du même buff : deux entrées', () => {
    expect(dotsOf(hero as never, skill('SKT_ULTIMATE', 'x', 'x'), tables(row({}))).S3).toEqual([
      base,
      base,
    ]);
  });

  it('état posé par l’attaque avant le DoT : rien à déclarer ; après : à déclarer', () => {
    const dot = row({ BuffConditionType: 'CASTER_HAS_BUFF', BuffConditionValue: '51' });
    const mark = row({ BuffID: 'm', Type: 'BT_STAT', TargetType: 'ME', ToolTipID: '2000056' });
    const t = tables(dot, mark);
    expect(dotsOf(hero as never, skill('SKT_BURST_1', 'm', 'x'), t).B1).toEqual([base]);
    expect(dotsOf(hero as never, skill('SKT_BURST_1', 'x', 'm'), t).B1?.[0].state).toBeDefined();
  });
});

describe('dotBoost — renforts posés sur la cible', () => {
  const boost = (over: Row) =>
    row({
      Type: 'BT_ENHANCE_COMMON',
      TargetType: 'ENEMY_TEAM',
      BuffCreateType: 'PASSIVE',
      TurnDuration: '-1',
      Value: '500',
      ...over,
    });
  const tiers = { stars: (l: number) => l + 2, fusion: (l: number) => l };
  const run = (over: Row) =>
    kitDotBoosts(hero as never, skill('SKT_CLASS_PASSIVE', 'x'), tiers, tables(boost(over)));

  it('COMMON ne touche ni Eternal Bleeding ni Punishment', () => {
    const [common] = run({});
    expect(common).toMatchObject({ value: 500, from: 'kit' });
    expect(common.types).toHaveLength(5);
    expect(common.types).not.toContain('BT_DOT_2000092');
    expect(common.types).not.toContain('BT_DOT_PUNISH');
    expect(run({ Type: 'BT_ENHANCE_ALL' })[0].types).toHaveLength(7);
  });

  it('écarte ceux que le héros porte lui-même', () => {
    expect(run({ TargetType: 'ME', Value: '-500' })).toEqual([]);
  });

  it('la cible porte le renfort : OWNER_IS_BOSS = la cible est un boss', () => {
    const b = boost({ BuffConditionType: 'OWNER_IS_BOSS', BuffConditionValue: '1' });
    const found = launchPenOf('x', 1, undefined, hero, tables(b), DOT_BOOST);
    expect(found).toEqual([{ id: 'x', value: 500, target: { boss: true } }]);
  });
});

// ---- le contrat émis, contre le calculateur du site --------------------------------
type Hero = { dots?: SolverDots; dotBoost?: DotBoost[] };
const load = (path: string): Record<string, Hero> | undefined => {
  if (!existsSync(resolve(path))) return undefined;
  const all = JSON.parse(readFileSync(resolve(path), 'utf8')) as Record<string, Hero>;
  return Object.values(all).some((h) => h.dots) ? all : undefined;
};
// Le build local tient lieu de fichier committé jusqu'à la promotion des champs.
const heroes =
  load('data/generated/solver/characters.json') ?? load('data/extracted/solver/characters.json');
const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
} as unknown as DamageData;
const BEATEN: Record<string, string> = {
  CET_FIRE: 'earth',
  CET_EARTH: 'water',
  CET_WATER: 'fire',
  CET_LIGHT: 'dark',
  CET_DARK: 'light',
};

describe.skipIf(!heroes)('contrat émis contre le calculateur du site', () => {
  const posing = Object.entries(heroes ?? {}).filter(([, h]) => h.dots);

  it('couvre les héros à DoT', () => expect(posing.length).toBeGreaterThanOrEqual(27));

  it('un état nomme l’effet que cherche la condition, pas celui du même numéro', () => {
    // La condition de Notia nomme le groupe 51 = { 2000056 } ; l'effet 51 est sans rapport.
    expect(heroes!['2000056'].dots?.S2?.[0].state?.en).toBe('Self has Fierce Offensive');
  });

  it('renforts d’EE : palier et cible', () => {
    const ee = (id: string) => heroes![id].dotBoost?.filter((b) => b.from === 'ee');
    expect(ee('2000092')).toMatchObject([{ levelThreshold: 1, target: { boss: true } }]);
    expect(ee('2000107')).toMatchObject([{ levelThreshold: 10, types: ['BT_DOT_BLEED'] }]);
    expect(ee('2700056')).toMatchObject([{ levelThreshold: 10, types: ['BT_DOT_POISON'] }]);
    // Il ne réduit que les DoT que le héros subit.
    expect(heroes!['2000102'].dotBoost).toBeUndefined();
  });

  it.each(posing.flatMap(([id, h]) => [true, false].map((boss) => ({ id, h, boss }))))(
    '$id, boss $boss : mêmes DoT, même tick, même chance',
    ({ id, h, boss }) => {
      const char = data.characters.characters[id];
      const report = buildDamageReport(
        {
          id,
          level: 120,
          affinityLevel: 0,
          codexLevel: 0,
          skillLevels: {},
          sheet: { atk: 10000, hp: 30000, buff_chance: 200, pierce_power_rate: 100 },
        },
        {
          element: BEATEN[char.element],
          stats: { hp: 500000, def: 2000, dmgRed: 0, cdmgRed: 0, res: 100 },
          boss,
        } as never,
        data,
      );
      const stats = report.combatStats;
      const stat: Record<string, number> = {
        atk: stats.atk,
        hp: stats.hp,
        eff: stats.buff_chance,
        targetHp: 500000,
      };
      // Transcendance au maximum (défaut du calculateur), sans EE ni état déclaré,
      // contre une cible seule d'élément désavantagé.
      const enhance = (type: string) =>
        (h.dotBoost ?? [])
          .filter((b) => b.from !== 'ee' && !b.state && b.types.includes(type))
          .filter((b) => b.target?.boss === undefined || b.target.boss === boss)
          .reduce((s, b) => s + b.value, 0);
      for (const s of report.slots) {
        if (s.slot === 'DA') continue; // Dual Attack : hors du contrat solver
        const key = (s.burst ? `B${s.burst}` : s.slot) as keyof SolverDots;
        const live = (h.dots?.[key] ?? []).filter(
          (d) =>
            !d.state &&
            d.eeFrom === undefined &&
            (d.target?.boss === undefined || d.target.boss === boss),
        );
        const site = s.dots ?? [];
        expect(
          site.map((d) => [d.type, d.poses ?? 1]),
          key,
        ).toEqual(
          [...new Set(live.map((d) => d.type))].map((t) => [
            t,
            live.filter((d) => d.type === t).length,
          ]),
        );
        for (const line of site) {
          const mine = live.filter((d) => d.type === line.type);
          const lines = mine.map((d) =>
            buildDotLine({
              attackRate: d.rate,
              statValue: stat[d.stat],
              formula: d.ignoresDef ? 'flat' : 'defense',
              enhancePermille: enhance(d.type),
              defense: 2000,
              piercePowerRate: stats.pierce_power_rate ?? 0,
              piercePower: 0,
              dmgReduceRate: 0,
              createRatePermille: d.chance,
              buffChancePermille: stats.buff_chance,
              buffResistPermille: 100,
              ignoreResist: d.ignoreResist === true,
            }),
          );
          expect(line.damagePerTick, `${key} ${line.type}`).toBe(lines[0].damagePerTick);
          expect(line.turnDuration, key).toBe(mine[0].turns);
          const chance = 1 - lines.reduce((p, l) => p * (1 - l.applyProbability), 1);
          expect(line.applyProbability, `${key} ${line.type}`).toBeCloseTo(chance, 6);
        }
      }
    },
  );
});
