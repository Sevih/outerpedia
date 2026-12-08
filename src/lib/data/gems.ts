/**
 * Accès aux GEMMES (`data/generated/solver/gems.json`, id d'objet → type, rang,
 * stat, valeur). Fichier brut, un module par JSON : la vue de l'onglet gemmes de
 * `/equipment` vit dans `equipment-detail.ts`.
 */
import gemsData from '@data/generated/solver/gems.json';

/** Une gemme : `v` en dixièmes de % quand `ap` = `OAT_RATE` (règle du jeu). */
export interface GemRow {
  type: string;
  level: number;
  st: string;
  ap: string;
  v: number;
}

const GEMS = gemsData as unknown as Record<string, GemRow>;

export function getGems(): Record<string, GemRow> {
  return GEMS;
}
