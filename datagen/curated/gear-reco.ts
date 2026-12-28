/**
 * Couche CURÉE — recommandations d'équipement (gear reco).
 *
 * Format actuel, refonte de l'ancien reco (écrit main, référencé par noms EN) :
 *   - les équipements sont référencés par ID (`data/generated/equipment/*`),
 *     plus de correspondance par nom d'affichage fragile ;
 *   - les presets partagés vivent dans `data/curated/gear-presets.json` et se
 *     référencent par `$slug` (talismans, combos de sets, priorités de substats) ;
 *   - les stats s'écrivent en abréviations canoniques (src/lib/stats.ts) ;
 *   - la note est localisée et passe par parse-text.
 * Fichier : `data/curated/gear-reco.json`, clé = id de personnage.
 */
import { validate, type Schema } from '../extractor/core/validate';
import type { LocalizedText } from './character';

/** Un équipement recommandé : id + main stat conseillée (« ATK% », « PEN%/CHD »). */
export interface GearPick {
  id: string;
  mainStat?: string;
}

/** Une pièce d'un combo de sets (id de set + nombre de pièces). */
export interface SetComboPiece {
  set: string;
  count: number;
}

/** Un combo de sets : soit un preset (`$…` sans le `$`), soit des pièces inline. */
export interface SetCombo {
  preset?: string;
  pieces?: SetComboPiece[];
}

/**
 * Ce que les sets d'un build ne disent pas : contenu visé, rôle. Liste FERMÉE,
 * pour que deux builds semblables se disent pareil, et dans l'ordre d'écriture ; chaque valeur a son libellé
 * traduit (`BUILD_TAG_KEY`, src/lib/data/gear-build-words.ts).
 */
export const BUILD_TAGS = [
  'dps',
  'sub-dps',
  'support',
  'tank',
  'pve',
  'pvp',
  'guild-raid',
  'singularity',
  'immortality',
] as const;
export type BuildTag = (typeof BUILD_TAGS)[number];

/**
 * Un build recommandé pour un personnage. Son NOM n'est pas écrit : il se
 * calcule depuis `sets` et `tags` (`buildName`, src/lib/gear-build-name.ts).
 */
export interface GearBuild {
  /** Mentions ajoutées au nom, dans l'ordre (« Speed (Support / PvP) »). */
  tags?: BuildTag[];
  weapons?: GearPick[];
  amulets?: GearPick[];
  /** Ids de talismans, ou référence de preset (`$CPdps`). */
  talismans?: string[];
  sets?: SetCombo[];
  /** Priorité de substats (« ATK>CHC=CHD>SPD ») ou preset (`$dps`). */
  substats?: string;
  /**
   * Réacteur Chaos : priorité de ses lignes, même syntaxe que `substats`
   * (« ELEM DMG UP%>ATK%=CHD »), jetons de `REACTOR_LINES` (src/lib/stats.ts).
   * Pas de preset : le `$` est réservé.
   */
  reactor?: string;
  /**
   * Module Chaos : effets visés, ids du jeu (« UO_MODULE_ATTACKER_01 »), liste OU
   * ordonnée (le premier préféré). Le module est celui de la classe du perso.
   */
  module?: string[];
  note?: LocalizedText;
}

/** Presets partagés entre tous les personnages (référencés par `$slug`). */
export interface GearPresets {
  talismans: Record<string, string[]>;
  sets: Record<string, SetComboPiece[]>;
  substats: Record<string, string>;
}

const gearPickSchema: Schema = {
  kind: 'object',
  fields: {
    id: { kind: 'string' },
    mainStat: { kind: 'string', optional: true },
  },
};

const setComboSchema: Schema = {
  kind: 'object',
  fields: {
    preset: { kind: 'string', optional: true },
    pieces: {
      kind: 'array',
      optional: true,
      of: {
        kind: 'object',
        fields: {
          set: { kind: 'string' },
          count: { kind: 'number', int: true, min: 2 },
        },
      },
    },
  },
};

export const gearBuildSchema: Schema = {
  kind: 'object',
  fields: {
    tags: { kind: 'array', of: { kind: 'string', enum: BUILD_TAGS }, optional: true },
    weapons: { kind: 'array', of: gearPickSchema, optional: true },
    amulets: { kind: 'array', of: gearPickSchema, optional: true },
    talismans: { kind: 'array', of: { kind: 'string' }, optional: true },
    sets: { kind: 'array', of: setComboSchema, optional: true },
    substats: { kind: 'string', optional: true },
    reactor: { kind: 'string', optional: true },
    module: { kind: 'array', of: { kind: 'string' }, optional: true },
    note: { kind: 'record', of: { kind: 'string' }, optional: true },
  },
};

export const gearPresetsSchema: Schema = {
  kind: 'object',
  fields: {
    talismans: { kind: 'record', of: { kind: 'array', of: { kind: 'string' } } },
    sets: {
      kind: 'record',
      of: {
        kind: 'array',
        of: {
          kind: 'object',
          fields: {
            set: { kind: 'string' },
            count: { kind: 'number', int: true, min: 2 },
          },
        },
      },
    },
    substats: { kind: 'record', of: { kind: 'string' } },
  },
};

/** Valide la liste de builds d'un perso ; renvoie les écarts (vide = OK). */
export function validateGearBuilds(id: string, builds: GearBuild[]): string[] {
  return validate(builds, { kind: 'array', of: gearBuildSchema }, `gearReco[${id}]`).map(
    (i) => `${i.path} — ${i.message}`,
  );
}

/** Valide le fichier de presets ; renvoie les écarts (vide = OK). */
export function validateGearPresets(p: GearPresets): string[] {
  return validate(p, gearPresetsSchema, 'gearPresets').map((i) => `${i.path} — ${i.message}`);
}
