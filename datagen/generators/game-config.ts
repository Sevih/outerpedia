/**
 * `game-config.json` — les réglages de `GameConfigTemplet` que les guides
 * citent, pour que le registre `{V/…}` du site les lise au lieu de les taper.
 *
 * LISTE BLANCHE : seule une clé citée par un guide entre ici (avec le guide
 * qui la cite). Une clé retirée ou rendue non numérique par un patch LÈVE au
 * build : un build rouge plutôt qu'un nombre faux sur le site. Même forme que
 * `damage/config.json` (`{ resVersion, config: { CLÉ: valeur } }`), fichier
 * à part pour ne pas mêler les guides au moteur de dégâts.
 *
 * Valeurs BRUTES de la table (unité dans le commentaire) : la conversion
 * (minutes → heures…) est l'affaire de l'entrée du registre côté site.
 *
 * Recherche des sources : docs/audit/sources-faits-du-jeu.md.
 */
import { indexBy, loadTable, type Row } from '../lib/tables';

/** Une clé de la liste blanche : son type et le guide qui la cite. */
interface GameConfigKeySpec {
  type: 'int';
  /** Guide (chemin sous `guides/_contents`) et ligne qui cite la valeur. */
  citedBy: string;
}

export const GAME_CONFIG_KEYS = {
  /** Niveau max d'un héros (Limit Break compris), entier. */
  MAX_CHARACTER_LEVEL: {
    type: 'int',
    citedBy: 'general-guides/heroes-growth/labels.ts « up to Lv. 120 through Limit Break »',
  },
  /** Stamina d'une exploration de Terminus Isle, entier. */
  EXPLORATION_REQUIRE_STAMINA: {
    type: 'int',
    citedBy: 'general-guides/daily-stamina/labels.ts « 30 {I-I/Stamina}/day »',
  },
  /** Accumulation max du générateur d'antiparticules sans amélioration, en MINUTES (720 = 12 h). */
  AETHER_BASIC_TIME: {
    type: 'int',
    citedBy: 'general-guides/ether-income/labels.ts « Antiparticle generator (2×12h) »',
  },
  /** Durabilité max d'un Reactor ou d'un Module Chaos, entier. */
  CHAOS_EQUIP_MAX_DURABILITY: {
    type: 'int',
    citedBy: 'general-guides/gear/labels.ts « a maximum Durability of 6 »',
  },
  /** Pièces de héros données pour un doublon 1★, entier. */
  CHARACTER_PIECE_1: {
    type: 'int',
    citedBy: 'general-guides/banner-mileage/index.tsx « { stars: 1, wildcard: 0, heroPiece: 5 } »',
  },
  /** Pièces de héros données pour un doublon 2★, entier. */
  CHARACTER_PIECE_2: {
    type: 'int',
    citedBy: 'general-guides/banner-mileage/index.tsx « { stars: 2, wildcard: 1, heroPiece: 10 } »',
  },
  /** Pièces de héros données pour un doublon 3★, entier. */
  CHARACTER_PIECE_3: {
    type: 'int',
    citedBy: 'general-guides/terminology/labels.ts « a duplicate 3★ (a dupe) converts into 150 »',
  },
} as const satisfies Record<string, GameConfigKeySpec>;

export type GameConfigKey = keyof typeof GAME_CONFIG_KEYS;

export interface GameConfigFile {
  resVersion?: string;
  config: Record<GameConfigKey, number>;
}

/** Valeur entière stricte : vide, décimale ou texte → lève (pas de 0 par défaut). */
function intOf(key: string, raw: string | undefined): number {
  const s = (raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) {
    throw new Error(`GameConfigTemplet : « ${key} » n'est pas un entier (${JSON.stringify(raw)}).`);
  }
  return Number(s);
}

/** Cœur pur : lignes de `GameConfigTemplet` → `config`. Lève sur une clé absente. */
export function pickGameConfig(rows: Row[]): GameConfigFile['config'] {
  const byId = indexBy(rows);
  const out = {} as GameConfigFile['config'];
  for (const key of Object.keys(GAME_CONFIG_KEYS) as GameConfigKey[]) {
    const row = byId.get(key);
    if (!row) {
      throw new Error(
        `GameConfigTemplet : clé « ${key} » absente (citée par ${GAME_CONFIG_KEYS[key].citedBy}).`,
      );
    }
    out[key] = intOf(key, row.ValueString);
  }
  return out;
}

export function buildGameConfig(resVersion?: string): GameConfigFile {
  return { resVersion, config: pickGameConfig(loadTable('GameConfigTemplet')) };
}
