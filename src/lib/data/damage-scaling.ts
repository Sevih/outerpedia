/** Accès aux ÉCHELLES de dégâts par skill (`data/generated/damage-scaling.json`, calculateur). */
import type { DamageScalingFile } from '@contracts';
import scalingData from '@data/generated/damage-scaling.json';

const SCALING = scalingData as unknown as DamageScalingFile;

export function getDamageScaling(): DamageScalingFile {
  return SCALING;
}

/** Stat de base des dégâts telle que la montre le filtre « Damage scaling » de la liste des héros. */
export type CharacterScaling = 'atk' | 'hp' | 'def';

const SCALING_STATS = new Set<string>(['hp', 'def']);

/**
 * Stat de base des dégâts d'un perso, lue dans la mécanique du jeu
 * (`attackStat`, `BT_SWAP_STAT_ATTACK`) et non dans les textes du kit.
 * Absent du fichier, ou sans `attackStat` : l'ATK. Une stat que le filtre ne
 * connaît pas retombe aussi sur l'ATK ; le test de concordance la signale.
 */
export function characterScaling(id: string): CharacterScaling {
  const stat = SCALING[id]?.attackStat;
  return stat && SCALING_STATS.has(stat) ? (stat as CharacterScaling) : 'atk';
}
