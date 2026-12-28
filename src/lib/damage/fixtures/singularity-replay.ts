/**
 * Rejoue une attaque contre Harshna (Dimensional Singularity) coup par coup,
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
import LZString from 'lz-string';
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

/**
 * Dégâts cumulés au-delà desquels Harshna passe au rang suivant, d'après
 * la barre du boss (« 372,539/400,000 » au rang C) :
 * E, E+, E++, D, D+, D++, C, C+, C++, B, B+, B++, A, A+.
 */
const RANK_UP_AT = [
  100_000, 150_000, 200_000, 250_000, 300_000, 350_000, 400_000, 450_000, 500_000, 550_000, 600_000,
  650_000, 700_000,
];

/** Index du rang (`si` du scénario) après `dealt` dégâts cumulés. */
export const harshnaRank = (dealt: number): number => RANK_UP_AT.filter((t) => dealt > t).length;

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

/** Les clips de l'attaque, le boss ayant la DEF du rang `rank`. */
function clipsAt(attack: SingularityAttack, rank: number): number[][] {
  const { fixture, slot, variant } = attack;
  const st = JSON.parse(
    LZString.decompressFromEncodedURIComponent(fixture.z) ?? 'null',
  ) as CalculatorUrlState;
  const { attacker, target } = buildInputsFromZ(
    { ...st, si: rank },
    {
      codexLevel: fixture.codex,
      guildLevel: fixture.guild,
      premiumHp: false,
      quirks: fixture.quirks,
      resolvePreset: (id, i) => {
        const now = resolvePresetTarget(id, i);
        const launch = resolvePresetTarget(id, harshnaRank(attack.dealtBefore));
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
  const byRank = Array.from({ length: RANK_UP_AT.length + 1 }, (_, r) => clipsAt(attack, r));
  let dealt = attack.dealtBefore;
  const played: number[] = [];
  byRank[0].forEach((clip, c) => {
    const total = byRank[harshnaRank(dealt)][c].reduce((a, b) => a + b, 0);
    let done = 0;
    clip.forEach((_, i) => {
      const damage = i === clip.length - 1 ? total - done : byRank[harshnaRank(dealt)][c][i];
      played.push(damage);
      done += damage;
      dealt += damage;
    });
  });
  return played;
}
