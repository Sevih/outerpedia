/**
 * DIMENSIONAL SINGULARITY — ce que le contenu ajoute au kit de ses boss
 * (règles lues dans le client 1.4.23, `CCustomBossData.ChangeNextLevelData`).
 *
 * Le RANG monte pendant le combat avec les dégâts cumulés. À chaque passage,
 * le jeu recalcule niveau et stats, puis pose les buffs du rang atteint
 * (`DungeonRank.options`) : réduction de dégâts, règle d'élément à partir de
 * S, DoT réduits en EX. La réduction d'un rang REMPLACE celle du précédent ;
 * celles des DoT, d'ids différents, se CUMULENT (`heldRankOptions`).
 * Dès le rang de l'EX Buff, les héros d'un élément ou d'une classe gagnent un
 * bonus de dégâts : celui du boss, ou celui choisi au Mock Battle.
 *
 * Fonctions PURES, sans valeur en dur : tout vient d'encounters.json,
 * singularity.json et buffs.json. L'application est celle de tout passif de
 * boss (`addedBossPassives`, passives.ts).
 */

/** Ce que ce module lit de `singularity.json`. */
export interface SingularityData {
  groups: { bosses: { dungeon: string; exBuff?: string; effectiveExBuff?: string }[] }[];
  exBuffs?: Record<string, { rank: string; option: string }>;
}

/** EX Buffs d'un spawn : celui que le jeu applique, et tous ceux au choix. */
export interface SingularityExChoice {
  /** Buff (id de buffs.json) appliqué en combat réel — absent si la donnée ne
   *  le donne pas. */
  default?: string;
  options: string[];
}

/** EX Buff appliqué par le jeu à un donjon — son option (id de buffs.json). */
export function singularityExBuffOf(data: SingularityData, dungeonId: string): string | undefined {
  for (const g of data.groups)
    for (const b of g.bosses) {
      if (b.dungeon !== dungeonId) continue;
      const id = b.effectiveExBuff ?? b.exBuff;
      const option = id !== undefined ? data.exBuffs?.[id]?.option : undefined;
      if (option !== undefined) return option;
    }
  return undefined;
}

/**
 * Les EX Buffs au choix à un rang donné — ceux dont le rang d'activation est
 * atteint dans l'échelle `ranks` du donjon (du plus bas au plus haut).
 * `undefined` sous ce rang, ou si le rang est inconnu de l'échelle.
 */
export function singularityExChoice(
  data: SingularityData,
  dungeonId: string,
  ranks: readonly { name?: string }[],
  rank: string | undefined,
): SingularityExChoice | undefined {
  const at = rank === undefined ? -1 : ranks.findIndex((r) => r.name === rank);
  if (at < 0) return undefined;
  const options = Object.values(data.exBuffs ?? {})
    .filter((x) => {
      const from = ranks.findIndex((r) => r.name === x.rank);
      return from >= 0 && from <= at;
    })
    .map((x) => x.option);
  if (!options.length) return undefined;
  const own = singularityExBuffOf(data, dungeonId);
  return { ...(own !== undefined && options.includes(own) ? { default: own } : {}), options };
}

/**
 * Options PORTÉES à un rang atteint en combat. Au passage de rang, le jeu pose
 * les buffs du nouveau sans retirer ceux d'avant : `IsTypeOverlap` décide. À
 * faux (réduction de dégâts directs), le nouveau remplace l'ancien ; à vrai, les
 * deux restent — DoT −20 % en EX, −50 % en EX+, −100 % dès EX++ (tics de
 * Punishment mesurés contre Urd, 20/12/2026).
 */
export function heldRankOptions(
  ranks: readonly { name?: string; options?: string[] }[],
  rank: string | undefined,
  overlaps: (buffId: string) => boolean,
): string[] | undefined {
  const at = rank === undefined ? -1 : ranks.findIndex((r) => r.name === rank);
  if (at < 0) return undefined;
  const own = ranks[at].options ?? [];
  const before = ranks.slice(0, at).flatMap((r) => r.options ?? []);
  const held = [...new Set([...before.filter(overlaps), ...own])];
  return held.length ? held : undefined;
}

/** L'EX Buff du scénario : le choix DÉCLARÉ s'il est offert, sinon celui du
 *  boss. */
export function pickExBuff(
  choice: SingularityExChoice | undefined,
  declared: string | undefined,
): string | undefined {
  if (!choice) return undefined;
  return declared !== undefined && choice.options.includes(declared) ? declared : choice.default;
}
