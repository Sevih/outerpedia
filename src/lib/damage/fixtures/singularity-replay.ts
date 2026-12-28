/**
 * Rejoue une attaque contre un boss de Dimensional Singularity coup par coup,
 * pour les mesures où le boss change de rang PENDANT l'attaque : une ligne du
 * rapport, calculée à un seul rang, ne le rend pas.
 *
 * Règles établies par les vidéos (Ame, Demiurge Lambda) : la DEF du boss suit
 * son rang à chaque coup ; ses options de rang et l'ATK que lit Thumping
 * Odyssey restent celles du lancer ; chaque clip fixe son total à son premier
 * coup, son dernier coup comble.
 */
import charactersData from '../../../../data/generated/damage/characters.json';
import growthData from '../../../../data/generated/damage/growth.json';
import buffsData from '../../../../data/generated/damage/buffs.json';
import targetsData from '../../../../data/generated/damage/targets.json';
import equipmentData from '../../../../data/generated/damage/equipment.json';
import type { EncountersFile } from '@contracts';
import LZString from 'lz-string';
import { loadDataJson } from '@/lib/data/disk';
import { buildDamageReport, type DamageData } from '../inputs';
import { resolveGearGroups, resolveTalismanMainBuff } from '../preset-gear';
import { resolvePresetTarget } from '../preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from '../scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

/** Index du rang (`si` du scénario) du boss après `dealt` dégâts cumulés. */
type RankAfter = (dealt: number) => number;

/** Rangs de la rencontre visée (`ti`), chacun avec sa plage de dégâts cumulés. */
function rankAfterOf(targetId: string | undefined): RankAfter {
  const encounterId = targetId?.split(':')[0] ?? '';
  const ranks = loadDataJson<EncountersFile>('generated/encounters.json')[encounterId]?.ranks;
  if (!ranks?.length) throw new Error(`rencontre ${encounterId} sans rangs`);
  const upAt = ranks.slice(0, -1).map((r) => {
    const max = r.damage?.max;
    if (max === undefined)
      throw new Error(`rencontre ${encounterId}, rang ${r.name} sans plage de dégâts`);
    return max;
  });
  return (dealt) => upAt.filter((max) => dealt > max).length;
}

const scenarioOf = (attack: SingularityAttack): CalculatorUrlState =>
  JSON.parse(LZString.decompressFromEncodedURIComponent(attack.fixture.z) ?? 'null');

export interface SingularityAttack {
  fixture: { z: string; codex: number; guild: number; quirks: Record<string, number> };
  slot: 'S1' | 'S2' | 'S3';
  /** Clé de la variante jouée ; la première ligne du skill sinon. */
  variant?: string;
  /** Dégâts cumulés avant l'attaque : ils donnent le rang au lancer. */
  dealtBefore: number;
  /** Coups du rapport → clips joués ; un seul clip sinon. */
  clips?: (hits: { id: string; damage: number }[]) => number[][];
}

/** Les clips de l'attaque lancée au rang `launchRank`, le boss ayant la DEF du rang `rank`. */
function clipsAt(attack: SingularityAttack, launchRank: number, rank: number): number[][] {
  const { fixture, slot, variant } = attack;
  const { attacker, target } = buildInputsFromZ(
    { ...scenarioOf(attack), si: rank },
    {
      codexLevel: fixture.codex,
      guildLevel: fixture.guild,
      premiumHp: false,
      quirks: fixture.quirks,
      resolvePreset: (id, i) => {
        const now = resolvePresetTarget(id, i);
        const launch = resolvePresetTarget(id, launchRank);
        return now && launch && { ...launch, stats: { ...launch.stats, def: now.stats.def } };
      },
      resolveGear: resolveGearGroups,
      resolveTalismanMain: resolveTalismanMainBuff,
    },
  );
  if (!attacker || !target) throw new Error('scénario non résolu');
  const states = buildDamageReport(attacker, target, data).slots.find(
    (s) => s.slot === slot && s.burst === undefined,
  )?.report.states;
  const state = variant === undefined ? states?.[0] : states?.find((s) => s.chain === variant);
  const line = state?.branches.find((b) => b.branch === 'critical');
  if (!line) throw new Error(`ligne ${variant ?? ''} absente du ${slot}`);
  return attack.clips?.(line.hits) ?? [line.hits.map((h) => h.damage)];
}

/** Dégâts de chaque coup, dans l'ordre. */
export function playAcrossRanks(attack: SingularityAttack): number[] {
  const rankAfter = rankAfterOf(scenarioOf(attack).ti);
  const launchRank = rankAfter(attack.dealtBefore);
  const cache = new Map<number, number[][]>();
  /** Les clips au rang que donnent `dealt` dégâts, calculés une fois par rang. */
  const clipsAfter = (dealt: number): number[][] => {
    const rank = rankAfter(dealt);
    const clips = cache.get(rank) ?? clipsAt(attack, launchRank, rank);
    cache.set(rank, clips);
    return clips;
  };
  let dealt = attack.dealtBefore;
  const played: number[] = [];
  clipsAfter(dealt).forEach((clip, c) => {
    const total = clipsAfter(dealt)[c].reduce((a, b) => a + b, 0);
    let done = 0;
    clip.forEach((_, i) => {
      const damage = i === clip.length - 1 ? total - done : clipsAfter(dealt)[c][i];
      played.push(damage);
      done += damage;
      dealt += damage;
    });
  });
  return played;
}
