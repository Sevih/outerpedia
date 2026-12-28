/**
 * S1 d'Ame sous Ume Ichirin, mesuré en jeu coup par coup (vidéo de Sevih,
 * 28/12/2026, Dimensional Singularity, Harshna). À part des fixtures : le boss
 * passe trois rangs PENDANT l'attaque (300 000, 350 000 puis 400 000 de dégâts
 * cumulés), ce qu'une ligne du rapport, calculée à un seul rang, ne rend pas.
 *
 * Ce que la mesure établit :
 *  - Ume Ichirin = `BT_2000065_B` = variante `third` : 500 ‰ puis 1 000 ‰ ;
 *  - deux cascades, une par clip : chacune fixe son total à son premier coup,
 *    le dernier coup comble ;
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

/** Rang D+ au lancer ; D++, C puis C+ pendant l'attaque (index de spawn). */
const LAUNCH_RANK = 4;
const RANK_UP_AT = [300_000, 350_000, 400_000];
/** Dégâts cumulés avant l'attaque : S1 46 295 + S3 231 778. */
const DEALT_BEFORE = 46_295 + 231_778;

/** Les coups de la variante `third`, le boss ayant la DEF du rang `rank`. */
function hitsAt(rank: number) {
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
        const launch = resolvePresetTarget(id, LAUNCH_RANK);
        return now && launch && { ...launch, stats: { ...launch.stats, def: now.stats.def } };
      },
      resolveGear: resolveGearGroups,
      resolveTalismanMain: resolveTalismanMainBuff,
    },
  );
  if (!attacker || !target) throw new Error('scénario non résolu');
  const s1 = buildDamageReport(attacker, target, data).slots.find(
    (s) => s.slot === 'S1' && s.burst === undefined,
  );
  const state = s1?.report.states.find((s) => s.chain === 'third');
  const line = state?.branches.find((b) => b.branch === 'critical');
  if (!line) throw new Error('variante third absente du S1');
  return line.hits;
}

describe('Ame S1 sous Ume Ichirin, mesuré coup par coup', () => {
  it('retrouve les 17 coups et le total affiché au point près', () => {
    const byRank = [0, 1, 2, 3].map((i) => hitsAt(LAUNCH_RANK + i));
    const isSecondClip = (i: number) => byRank[0][i].id.startsWith('2000065_Skill_2_2_');
    // Coups qui portent des dégâts : l'event à facteur 0 pose un buff.
    const count = byRank[0].filter((h) => h.id !== '2000065_Skill_2_2_5').length;
    const firstClip = byRank[0].filter((_, i) => !isSecondClip(i)).length;

    let dealt = DEALT_BEFORE;
    const played: number[] = [];
    let clipTotal = 0;
    let clipDone = 0;
    for (let i = 0; i < count; i++) {
      const hits = byRank[RANK_UP_AT.filter((t) => dealt > t).length];
      if (i === 0 || i === firstClip) {
        clipDone = 0;
        clipTotal = hits
          .filter((_, j) => isSecondClip(j) === isSecondClip(i))
          .reduce((sum, h) => sum + h.damage, 0);
      }
      const last = i === firstClip - 1 || i === count - 1;
      const damage = last ? clipTotal - clipDone : hits[i].damage;
      played.push(damage);
      clipDone += damage;
      dealt += damage;
    }

    expect(played).toEqual([
      ...[8881, 6661, 4440, 4440, 4396, 6595, 8994],
      ...[24094, 26380, 26122, 1567, 1552, 1552, 1552, 1552, 1552, 2013],
    ]);
    expect(played.reduce((a, b) => a + b, 0)).toBe(132_343);
  });
});
