/**
 * RÈGLES DE CONTENU du Story Very Hard et du Chaos Rift : les buffs que le jeu
 * pose sur le boss en plus de son kit (règles lues dans le client 1.4.24).
 *
 * - Very Hard : la Regional Resonance de la région (`CDungeonScene.CreateAreaBuff`),
 *   sur les seuls boss et boss de zone (`stages[].buffed`).
 * - Chaos Rift : les buffs du TIER (`CreateChaosRiftLevelBuff`), puis 0 à 2
 *   effets TIRÉS par le serveur à chaque combat (`CreateChaosRiftBossBuff`).
 *   Le tirage ne se devine pas : le joueur déclare les effets de son combat.
 *
 * Tous passent par `CBuffManager` et portent `IsTypeOverlap` : la réduction
 * d'un effet tiré S'AJOUTE à celle du tier. `CSkillManager.GetBuffList` ne
 * filtre pas `BT_STAT_PREMIUM` sur ces deux listes : ils entrent au canal de
 * stat en combat, comme une option de rang (`rankOptions`, passives.ts).
 *
 * Fonctions PURES, sans valeur en dur : tout vient de very-hard.json et de
 * chaos-rift.json.
 */

/** Ce que ce module lit de `very-hard.json`. */
export interface VeryHardRules {
  areas: Record<
    string,
    {
      buffs: readonly { buff: string }[];
      stages: readonly { dungeon: string; buffed: readonly string[] }[];
    }
  >;
}

/** Ce que ce module lit de `chaos-rift.json`. */
export interface ChaosRiftRules {
  tiers: readonly { tier: number; buffs: readonly string[] }[];
  bossBuffs: readonly { buff: string }[];
  groups: Record<
    string,
    { waves: readonly { choices: readonly { dungeon: string; bossBuffCount: number }[] }[] }
  >;
}

/** Effets de boss d'un combat du Rift : ceux du pool, et combien au plus. */
export interface DrawnBossBuffs {
  max: number;
  options: string[];
}

/** Buffs de la Regional Resonance que reçoit un monstre — `undefined` pour un
 *  ennemi qui n'est pas visé (nommé, autre vague). */
export function regionalResonance(
  data: VeryHardRules,
  dungeonId: string,
  monsterId: string,
): string[] | undefined {
  for (const area of Object.values(data.areas))
    if (area.stages.some((s) => s.dungeon === dungeonId && s.buffed.includes(monsterId)))
      return area.buffs.map((b) => b.buff);
  return undefined;
}

/** Buffs d'un tier du Chaos Rift. */
export function riftTierBuffs(
  data: ChaosRiftRules,
  tier: number | undefined,
): string[] | undefined {
  const buffs = data.tiers.find((t) => t.tier === tier)?.buffs;
  return buffs?.length ? [...buffs] : undefined;
}

/** Effets que le serveur peut tirer contre un donjon du Rift. */
export function riftDrawnBuffs(
  data: ChaosRiftRules,
  dungeonId: string,
): DrawnBossBuffs | undefined {
  let max = 0;
  for (const g of Object.values(data.groups))
    for (const w of g.waves)
      for (const c of w.choices) if (c.dungeon === dungeonId) max = Math.max(max, c.bossBuffCount);
  return max > 0 ? { max, options: data.bossBuffs.map((b) => b.buff) } : undefined;
}

/** Les effets DÉCLARÉS que le combat offre, sans dépasser son tirage. */
export function pickDrawnBuffs(offered: DrawnBossBuffs | undefined, declared: unknown): string[] {
  if (!offered || !Array.isArray(declared)) return [];
  return offered.options.filter((o) => declared.includes(o)).slice(0, offered.max);
}
