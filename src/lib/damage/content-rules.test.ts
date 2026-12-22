/**
 * Story Very Hard et Chaos Rift : buffs posés sur le boss par le contenu
 * (content-rules.ts), du preset jusqu'au taux du coup. Les montants viennent
 * des tables : ils changent à un patch d'équilibrage.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import encountersData from '../../../data/generated/encounters.json';
import riftData from '../../../data/generated/chaos-rift.json';
import veryHardData from '../../../data/generated/very-hard.json';
import {
  pickDrawnBuffs,
  regionalResonance,
  riftDrawnBuffs,
  riftTierBuffs,
  type ChaosRiftRules,
  type VeryHardRules,
} from './content-rules';
import { buildDamageReport, type DamageData, type TargetBuildInput } from './inputs';
import { contentBuffEntries } from './passives';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ } from './scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
} as unknown as DamageData;
const rift = riftData as unknown as ChaosRiftRules;
const veryHard = veryHardData as unknown as VeryHardRules;
type Enc = Record<string, { mode: string; monsters: { id: string; role?: string }[] }>;
const encounters = encountersData as unknown as Enc;
const rows = buffsData.buffs as unknown as Record<string, { stat?: string; value?: number }[]>;

const ERIS = '2000117';
const DUNGEON = '76000101';
const GUSTAV = '724024001';
const RIFT_TARGET = `${DUNGEON}:${GUSTAV}`;

/** Somme des valeurs d'une stat dans une liste de buffs. */
const sumOf = (ids: readonly string[], stat: string): number =>
  ids.reduce((n, id) => n + (rows[id][0].stat === stat ? (rows[id][0].value ?? 0) : 0), 0);
const drawnOf = (stat: string): string => {
  const b = rift.bossBuffs.find((x) => rows[x.buff][0].stat === stat);
  expect(b, stat).toBeDefined();
  return b!.buff;
};

const run = (target: TargetBuildInput) =>
  buildDamageReport(
    {
      id: ERIS,
      level: 120,
      affinityLevel: 0,
      codexLevel: 0,
      skillLevels: {},
      sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
    },
    target,
    data,
  );
const fromZ = (ti: string, si: number, rb?: string[]): TargetBuildInput => {
  const { target } = buildInputsFromZ(
    { a: ERIS, ti, si, ...(rb ? { rb } : {}) },
    { resolvePreset: resolvePresetTarget },
  );
  expect(target).toBeDefined();
  return target!;
};
const bare = (t: TargetBuildInput): TargetBuildInput => ({ ...t, rankOptions: undefined });

describe('Story Very Hard : Regional Resonance', () => {
  const stages = Object.values(veryHard.areas).flatMap((a) => a.stages);

  it('chaque région réduit les dégâts reçus par ses boss', () => {
    expect(stages.length).toBeGreaterThan(0);
    for (const s of stages)
      for (const m of s.buffed) {
        const t = fromZ(`${s.dungeon}:${m}`, 0);
        const reduce = sumOf(t.rankOptions ?? [], 'ST_DMG_REDUCE_RATE');
        expect(reduce, s.dungeon).toBeGreaterThan(0);
        expect(run(t).targetStats.dmgRed! - (run(bare(t)).targetStats.dmgRed ?? 0)).toBe(reduce);
      }
  });

  it('les autres ennemis du stage ne la reçoivent pas', () => {
    for (const s of stages)
      for (const m of encounters[s.dungeon].monsters.filter((x) => !s.buffed.includes(x.id)))
        expect(regionalResonance(veryHard, s.dungeon, m.id)).toBeUndefined();
  });
});

describe('Chaos Rift : tiers', () => {
  it.each(rift.tiers.map((t) => [t.tier, t.buffs] as const))(
    'tier %i : ses buffs, et eux seuls',
    (tier, buffs) => {
      const t = fromZ(RIFT_TARGET, tier - 1);
      expect(t.rankOptions).toEqual(buffs);
      const on = run(t).targetStats;
      const off = run(bare(t)).targetStats;
      expect(on.dmgRed! - (off.dmgRed ?? 0)).toBe(sumOf(buffs, 'ST_DMG_REDUCE_RATE'));
      // RES du tier : lue par le jet de pose des débuffs.
      expect(on.res!).toBeGreaterThan(off.res!);
    },
  );

  it('tier inconnu : rien', () => {
    expect(riftTierBuffs(rift, 99)).toBeUndefined();
    expect(riftTierBuffs(rift, undefined)).toBeUndefined();
  });
});

describe('Chaos Rift : effets de boss tirés au sort', () => {
  const REDUCE = drawnOf('ST_DMG_REDUCE_RATE');
  const HP = drawnOf('ST_HP');

  it('rien sans déclaration ; déclaré, l’effet s’ajoute au tier', () => {
    const none = run(fromZ(RIFT_TARGET, 0)).targetStats;
    const both = run(fromZ(RIFT_TARGET, 0, [REDUCE, HP])).targetStats;
    expect(both.dmgRed! - none.dmgRed!).toBe(rows[REDUCE][0].value);
    expect(both.hp!).toBeGreaterThan(none.hp!);
  });

  it('jamais plus que le tirage, jamais un effet hors du pool', () => {
    const offered = riftDrawnBuffs(rift, DUNGEON)!;
    expect(offered.max).toBe(2);
    expect(pickDrawnBuffs(offered, offered.options)).toHaveLength(2);
    expect(pickDrawnBuffs(offered, ['inconnu'])).toEqual([]);
    expect(pickDrawnBuffs(undefined, [REDUCE])).toEqual([]);
    expect(riftDrawnBuffs(rift, 'inconnu')).toBeUndefined();
  });

  it('un autre contenu ignore les effets déclarés', () => {
    const s = Object.values(veryHard.areas)[0].stages[0];
    const ti = `${s.dungeon}:${s.buffed[0]}`;
    expect(fromZ(ti, 0, [REDUCE]).rankOptions).toEqual(fromZ(ti, 0).rankOptions);
  });

  it('l’écran propose la réduction finale, pas les dégâts du boss', () => {
    const final = rift.bossBuffs.find((b) => b.buff === 'chaos_random_final_reduce')!;
    expect(contentBuffEntries(final.buff, data.buffs)).toHaveLength(1);
    expect(contentBuffEntries(drawnOf('ST_DMG_BOOST'), data.buffs)).toEqual([]);
  });
});
