/**
 * GEAS DU GUILD RAID — les modificateurs que l'équipe choisit contre le boss
 * PRINCIPAL (règles lues dans le client 1.4.23).
 *
 * Chaque palier d'un sous-boss en débloque deux (`geasRewards`) ; les deux
 * sous-boss d'une saison donnent la liste offerte contre le boss principal de
 * la même saison. On en prend autant qu'on veut (`CUIGuildRaidGeisSelectPopup`
 * n'a pas de plafond). Un `buff_boss` est posé sur le boss, un `buff_character`
 * sur chaque héros ; les geas d'interdiction ou de changement de boss ne
 * portent aucun buff.
 *
 * Fonctions PURES : tout vient d'encounters.json et de glossaries.json.
 * L'application est celle de tout passif de boss (`addedBossPassives`,
 * passives.ts).
 */
import type { GeasBuffs } from './passives';

/** Ce que ce module lit d'une rencontre. */
interface GeasEncounter {
  mode: string;
  group?: string;
  geasRewards?: readonly string[];
}

/** Ce que ce module lit d'un geas du glossaire. */
interface GeasSource {
  type: string;
  values?: readonly string[];
}

/** N° de saison d'un combat de Guild Raid — lu sur la CLÉ STABLE du groupe
 *  (`guild_raid:SYS_TITLE_GUILD_RAID_SEASON4_MAIN`), jamais sur un libellé. */
export function guildRaidSeason(ref: { group?: string }): number | undefined {
  const m = /SEASON(\d+)_/.exec(ref.group ?? '');
  return m ? Number(m[1]) : undefined;
}

/** Geas à buffs offerts contre un boss principal, dans l'ordre des ids —
 *  `undefined` pour tout autre combat. */
export function guildRaidGeas(
  ref: GeasEncounter,
  encounters: Readonly<Record<string, GeasEncounter>>,
  glossary: Readonly<Record<string, GeasSource>>,
): GeasBuffs[] | undefined {
  if (ref.mode !== 'guild_raid_main_boss') return undefined;
  const season = guildRaidSeason(ref);
  if (season === undefined) return undefined;
  const ids = new Set(
    Object.values(encounters)
      .filter((e) => e.mode === 'guild_raid_sub_boss' && guildRaidSeason(e) === season)
      .flatMap((e) => e.geasRewards ?? []),
  );
  const out = [...ids]
    .sort((a, b) => Number(a) - Number(b))
    .flatMap((id): GeasBuffs[] => {
      const g = glossary[id];
      const holder = { buff_boss: 'boss', buff_character: 'hero' }[g?.type ?? ''];
      return g?.values && (holder === 'boss' || holder === 'hero')
        ? [{ id, holder, buffIds: g.values }]
        : [];
    });
  return out.length ? out : undefined;
}

/** Les geas du scénario : les ids DÉCLARÉS que le combat offre. */
export function pickGeas(
  offered: readonly GeasBuffs[] | undefined,
  declared: unknown,
): GeasBuffs[] | undefined {
  if (!offered || !Array.isArray(declared)) return undefined;
  const picked = offered.filter((g) => declared.includes(g.id));
  return picked.length ? picked : undefined;
}
