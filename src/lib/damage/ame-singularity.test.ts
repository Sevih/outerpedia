/**
 * Ame mesurée en jeu coup par coup (vidéos de Sevih, 28/12/2026, Dimensional
 * Singularity, Harshna) : S1 sous Ume Ichirin, S3 sous Sakura, Chiru et sous
 * Ume Ichirin. À part des fixtures : le boss change de rang PENDANT l'attaque,
 * ce qu'une ligne du rapport, calculée à un seul rang, ne rend pas.
 *
 * Ce que les mesures établissent :
 *  - Sakura, Chiru = `BT_2000065_A` = variante `second` : S3 à 1 000 ‰ ;
 *  - Ume Ichirin = `BT_2000065_B` = variante `third` : S1 à 500 ‰ puis
 *    1 000 ‰, S3 à 1 200 ‰ ;
 *  - une cascade par clip : chacune fixe son total à son premier coup, le
 *    dernier coup comble ;
 *  - la DEF du boss suit son rang à chaque coup ; ses options de rang et l'ATK
 *    que lit Thumping Odyssey restent celles du lancer.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import LZString from 'lz-string';
import ameS1 from './fixtures/ame-harshna-e-s1.json';
import { buildDamageReport, type DamageData } from './inputs';
import { resolveGearGroups, resolveTalismanMainBuff } from './preset-gear';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

/** Dégâts cumulés au-delà desquels Harshna passe au rang suivant (E → C+). */
const RANK_UP_AT = [100_000, 150_000, 200_000, 250_000, 300_000, 350_000, 400_000];
const rankOf = (dealt: number): number => RANK_UP_AT.filter((t) => dealt > t).length;

interface Attack {
  slot: 'S1' | 'S3';
  /** Clé de la variante jouée. */
  variant: string;
  /** Dégâts cumulés avant l'attaque : ils donnent le rang au lancer. */
  dealtBefore: number;
}

/** Les clips de l'attaque, coup par coup, le boss ayant la DEF du rang `rank`. */
function clipsAt(attack: Attack, rank: number): number[][] {
  const st = JSON.parse(
    LZString.decompressFromEncodedURIComponent(ameS1.z) ?? 'null',
  ) as CalculatorUrlState;
  const { attacker, target } = buildInputsFromZ(
    { ...st, si: rank },
    {
      codexLevel: ameS1.codex,
      guildLevel: ameS1.guild,
      premiumHp: false,
      quirks: ameS1.quirks,
      resolvePreset: (id, i) => {
        const now = resolvePresetTarget(id, i);
        const launch = resolvePresetTarget(id, rankOf(attack.dealtBefore));
        return now && launch && { ...launch, stats: { ...launch.stats, def: now.stats.def } };
      },
      resolveGear: resolveGearGroups,
      resolveTalismanMain: resolveTalismanMainBuff,
    },
  );
  if (!attacker || !target) throw new Error('scénario non résolu');
  const state = buildDamageReport(attacker, target, data)
    .slots.find((s) => s.slot === attack.slot && s.burst === undefined)
    ?.report.states.find((s) => s.chain === attack.variant);
  const line = state?.branches.find((b) => b.branch === 'critical');
  if (!line) throw new Error(`variante ${attack.variant} absente du ${attack.slot}`);
  // Le S1 enchaîne un second clip (`2000065_Skill_2_*`), sa propre cascade.
  // Le rapport verse l'arrondi à son event à facteur 0, qui ne frappe pas en
  // jeu : il revient au dernier coup.
  const clips: number[][] = [[]];
  const isFirstClip = (id: string): boolean => !id.startsWith('2000065_Skill_2_');
  for (const h of line.hits) {
    if (!isFirstClip(h.id) && clips.length === 1) clips.push([]);
    const clip = clips.at(-1)!;
    if (h.id === '2000065_Skill_2_2_5') clip[clip.length - 1] += h.damage;
    else clip.push(h.damage);
  }
  return clips;
}

/** Rejoue l'attaque : la DEF suit le rang, chaque clip comble au total fixé. */
function play(attack: Attack): number[] {
  const byRank = Array.from({ length: RANK_UP_AT.length + 1 }, (_, r) => clipsAt(attack, r));
  let dealt = attack.dealtBefore;
  const played: number[] = [];
  byRank[0].forEach((clip, c) => {
    const total = byRank[rankOf(dealt)][c].reduce((a, b) => a + b, 0);
    let done = 0;
    clip.forEach((_, i) => {
      const damage = i === clip.length - 1 ? total - done : byRank[rankOf(dealt)][c][i];
      played.push(damage);
      done += damage;
      dealt += damage;
    });
  });
  return played;
}

const sum = (hits: number[]): number => hits.reduce((a, b) => a + b, 0);

describe('Ame contre Harshna, mesurée coup par coup', () => {
  it('S1 sous Ume Ichirin, après un S1 et un S3 passé : 17 coups', () => {
    const played = play({ slot: 'S1', variant: 'third', dealtBefore: 46_295 + 231_778 });
    expect(played).toEqual([
      ...[8881, 6661, 4440, 4440, 4396, 6595, 8994],
      ...[24094, 26380, 26122, 1567, 1552, 1552, 1552, 1552, 1552, 2013],
    ]);
    expect(sum(played)).toBe(132_343);
  });

  it('S3 sous Sakura, Chiru, au tour 0 : 8 coups', () => {
    const played = play({ slot: 'S3', variant: 'second', dealtBefore: 0 });
    expect(played).toEqual([23177, 23177, 23177, 23177, 23177, 22989, 22989, 69915]);
    expect(sum(played)).toBe(231_778);
  });

  it('S3 sous Ume Ichirin, après un S1, animation regardée : 8 coups', () => {
    const played = play({ slot: 'S3', variant: 'third', dealtBefore: 46_295 });
    expect(played).toEqual([23177, 23177, 23177, 22989, 22989, 22808, 22808, 117009]);
    expect(sum(played)).toBe(278_134);
  });
});
