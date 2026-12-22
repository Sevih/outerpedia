/**
 * Résolution d'une cible PRESET du calculateur (`ti`/`si` de l'état `?z=`) —
 * élément du monstre + stats de FICHE au spawn, par le MÊME calcul que le
 * wrapper serveur (`statAt` : niveau + adv + bossHp), et à part son passif de
 * fiche (`presetSpawnPremium`), que le moteur verse au canal de stat de la
 * cible avec ses autres buffs (quirks « boss » du compte, chips, enrage).
 * Node-safe : le rejeu des fixtures (harnais § 4) résout ici ce que l'UI
 * affichait, le wrapper construit ses spawns avec `presetSpawnStats` et
 * `presetSpawnPremium` — une seule source.
 *
 * PAS exporté du barrel `src/lib/damage/index.ts` : ce module lit au DISQUE
 * (loadDataJson — `getMonster` ET `encounters.json`, une seule voie de
 * chargement, audit D5 07/08/2026) — serveur/node UNIQUEMENT, l'inclure dans
 * le barrel le tirerait dans les bundles client qui l'importent.
 */

import type { EncountersFile, Glossaries, Monster } from '@contracts';
import { loadDataJson } from '@/lib/data/disk';
import { encounterSpawnContexts, type Encounter } from '@/lib/data/encounters';
import { getMonster } from '@/lib/data/monsters';
import { combatStatAt, quirkBossType, statAt, type SpawnContext } from '@/lib/monster-stats';
import { guildRaidGeas } from './geas';
import {
  regionalResonance,
  riftDrawnBuffs,
  riftTierBuffs,
  type ChaosRiftRules,
  type VeryHardRules,
} from './content-rules';
import type { DamageData, TargetStatKey } from './inputs';
import type { ResolvedPresetTarget } from './scenario';
import type { TargetOwnStatKey } from './types';
import { heldRankOptions, singularityExChoice, type SingularityData } from './singularity';

const dungeons = (): EncountersFile => loadDataJson<EncountersFile>('generated/encounters.json');
const geasPool = (): NonNullable<Glossaries['geas']> =>
  loadDataJson<Glossaries>('generated/glossaries.json').geas ?? {};
const singularity = (): SingularityData =>
  loadDataJson<SingularityData>('generated/singularity.json');
const veryHard = (): VeryHardRules => loadDataJson<VeryHardRules>('generated/very-hard.json');
const chaosRift = (): ChaosRiftRules => loadDataJson<ChaosRiftRules>('generated/chaos-rift.json');

const buffs = (): DamageData['buffs'] =>
  loadDataJson<DamageData['buffs']>('generated/damage/buffs.json');

/** Buffs que le CONTENU pose sur un monstre à ce spawn : options de rang de la
 *  Singularity, celles des rangs passés comprises (`heldRankOptions`), tier du
 *  Chaos Rift, Regional Resonance du Very Hard ; ailleurs, celles du spawn. */
export function presetRankOptions(
  encounterId: string,
  ref: EncountersFile[string],
  monsterId: string,
  ctx: SpawnContext,
): string[] | undefined {
  if (ref.mode === 'origin_very_hard') return regionalResonance(veryHard(), encounterId, monsterId);
  if (ref.mode === 'chaos_rift') return riftTierBuffs(chaosRift(), ctx.stage);
  if (ref.mode !== 'monad_battle_2') return ctx.options?.length ? ctx.options : undefined;
  return heldRankOptions(
    ref.ranks ?? [],
    ctx.rank,
    (id) => buffs().buffs[id]?.[0]?.isTypeOverlap === true,
  );
}

/** Effets que le serveur peut tirer contre ce boss (Chaos Rift). */
export function presetDrawnBuffs(encounterId: string, ref: EncountersFile[string]) {
  return ref.mode === 'chaos_rift' ? riftDrawnBuffs(chaosRift(), encounterId) : undefined;
}

/**
 * Clé de tri d'une cible d'Infiltration Operation (`DungeonRef.infiltration`),
 * comparable terme à terme : étage, puis zone (un combat d'événement, sans
 * zone, passe après les zones de son étage), puis nœud (ordre des combats
 * d'une zone ; 0 pour un événement : un tri stable garde entre eux l'ordre
 * d'`encounters.json`).
 */
export function infiltrationOrder(ref: EncountersFile[string]): [number, number, number] {
  const i = ref.infiltration;
  return [i?.floor ?? Infinity, i?.zone ?? Infinity, i?.node ?? 0];
}

/** Clés du calculateur → slugs des tables monstre (les MÊMES stats). */
const PRESET_STAT_SLUGS: readonly (readonly [TargetStatKey, string])[] = [
  ['hp', 'hp'],
  ['def', 'def'],
  ['dmgRed', 'dmg_reduce'],
  ['cdmgRed', 'enemy_critical_dmg_reduce'],
  // RES : le jet de pose des débuffs (§ 5).
  ['res', 'buff_resist'],
];

/** Stats que la cible n'oppose pas aux coups, lues par quelques effets. */
const PRESET_OWN_SLUGS: readonly (readonly [TargetOwnStatKey, string])[] = [
  ['atk', 'atk'],
  ['speed', 'speed'],
  ['eff', 'buff_chance'],
];

/** ATK, SPD et EFF de FICHE d'un monstre à un spawn, zéros omis. */
export function presetOwnStats(monster: Monster, ctx: SpawnContext): ResolvedPresetTarget['stats'] {
  return statsAt(PRESET_OWN_SLUGS, monster, ctx);
}

function statsAt(
  slugs: readonly (readonly [TargetStatKey, string])[],
  monster: Monster,
  ctx: SpawnContext,
): ResolvedPresetTarget['stats'] {
  const stats: ResolvedPresetTarget['stats'] = {};
  for (const [key, slug] of slugs) {
    const r = monster.stats[slug];
    const v = r ? statAt(slug, r, ctx) : 0;
    if (v) stats[key] = v;
  }
  return stats;
}

/**
 * Stats de FICHE d'un monstre à un spawn — celles qui pèsent sur les dégâts
 * reçus (décision Sevih 27/07/2026) et la RES de la pose des débuffs. Les
 * zéros sont OMIS (élagage du payload, un champ absent vaut 0).
 */
export function presetSpawnStats(
  monster: Monster,
  ctx: SpawnContext,
): ResolvedPresetTarget['stats'] {
  return statsAt(PRESET_STAT_SLUGS, monster, ctx);
}

/**
 * Passif de FICHE d'un monstre (`Monster.statPremium`) sur les stats du
 * calculateur, au spawn : les PV REMPLACÉS (`bossHp`, overgrade) n'en
 * prennent pas — le jeu les pose hors du taux de buff (`combatStatAt`).
 * `undefined` sans passif sur ces stats.
 */
export function presetSpawnPremium(
  monster: Monster,
  ctx: SpawnContext,
): ResolvedPresetTarget['premium'] {
  const out: NonNullable<ResolvedPresetTarget['premium']> = {};
  for (const [key, slug] of [...PRESET_STAT_SLUGS, ...PRESET_OWN_SLUGS]) {
    const p = monster.statPremium?.[slug];
    if (!p || (key === 'hp' && (ctx.bossHp || ctx.overGrade))) continue;
    out[key] = { ...p };
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Stats de COMBAT d'un monstre à un spawn, celles de la page du boss
 * (`combatStatAt` : passif de fiche et `quirkMods` au taux de buff) — les
 * seules clés qui DIFFÈRENT de la fiche (`presetSpawnStats`), `undefined`
 * sinon. Affichage seulement : le moteur compose fiche, passif et quirks
 * réglés dans le calculateur.
 */
export function presetSpawnCombat(
  monster: Monster,
  ctx: SpawnContext,
  quirkMods: Record<string, number>,
): ResolvedPresetTarget['stats'] | undefined {
  const out: ResolvedPresetTarget['stats'] = {};
  for (const [key, slug] of PRESET_STAT_SLUGS) {
    const r = monster.stats[slug];
    if (!r) continue;
    const v = combatStatAt(slug, r, ctx, monster.statPremium, quirkMods);
    if (v.combat !== v.sheet) out[key] = v.combat;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * `ti` (= `${encounterId}:${monsterId}`) + index de spawn → cible résolue.
 * `undefined` si l'id ne se résout pas — jamais de stats plausibles.
 *
 * TOUT monstre de la rencontre est ciblable (boss ET renforts — les vagues du
 * picker story, 06/08/2026 ; boss seuls avant). Un monstre répété dans le
 * donjon à PLUSIEURS niveaux y a plusieurs entrées de même id : la PREMIÈRE
 * fait foi (même dédup que l'UI, qui n'émet qu'une entrée par id).
 */
export function resolvePresetTarget(
  targetId: string,
  spawnIdx: number,
): ResolvedPresetTarget | undefined {
  const sep = targetId.lastIndexOf(':');
  if (sep <= 0) return undefined;
  const encounterId = targetId.slice(0, sep);
  const monsterId = targetId.slice(sep + 1);
  const ref = dungeons()[encounterId];
  if (!ref?.monsters?.length) return undefined;
  const entry = ref.monsters.find((m) => m.id === monsterId);
  const monster = getMonster(monsterId);
  if (!entry || !monster) return undefined;
  const e: Encounter = { id: encounterId, ref, monsters: ref.monsters };
  // La langue ne teinte que les LIBELLÉS des contextes — jamais les stats.
  // `overgrade` : les stages au-delà du dernier templeté du main boss de
  // guild raid sont des contextes de spawn du MÊME donjon (si = index).
  const contexts = encounterSpawnContexts(e, entry, 'en', {
    overgrade: true,
    worldBossMaxHp: true,
  });
  const ctx = contexts[Math.min(Math.max(spawnIdx, 0), contexts.length - 1)];
  if (!ctx) return undefined;
  const premium = presetSpawnPremium(monster, ctx);
  const exBuffs =
    ref.mode === 'monad_battle_2'
      ? singularityExChoice(singularity(), encounterId, ref.ranks ?? [], ctx.rank)
      : undefined;
  const rankOptions = presetRankOptions(encounterId, ref, monsterId, ctx);
  const drawnBuffs = presetDrawnBuffs(encounterId, ref);
  const geas = guildRaidGeas(ref, dungeons(), geasPool());
  return {
    element: monster.element,
    stats: { ...presetSpawnStats(monster, ctx), ...presetOwnStats(monster, ctx) },
    ...(premium ? { premium } : {}),
    ...(quirkBossType(monster.type) ? { quirkBoss: true as const } : {}),
    mode: ref.mode,
    // La cible du preset EST le monstre : ses passifs s'activent (passives.ts).
    monsterId,
    ...(rankOptions ? { rankOptions } : {}),
    ...(exBuffs ? { exBuffs } : {}),
    ...(geas ? { geas } : {}),
    ...(drawnBuffs ? { drawnBuffs } : {}),
  };
}
