/**
 * Accès à `data/generated/stamina-costs.json` : coûts en Stamina que cite le
 * guide Daily Stamina (Special Request par mode et stage, avec sa limite
 * quotidienne, Irregular Pursuit par tentative, boss limités de Story Hard par
 * saison). Import statique figé ;
 * lecture tolérante, une entrée absente rend `undefined`.
 */
import staminaData from '@data/generated/stamina-costs.json';

export interface StoryHardLimitedBoss {
  stamina: number;
  dailyLimit: number;
  episodes: number[];
}

/** Limite quotidienne d'un stage de Special Request : entrées par jour et boss par entrée. */
export interface SpecialRequestLimit {
  dailyLimit: number;
  bosses: number;
}

interface StaminaCostsFile {
  specialRequest?: Record<string, Record<string, number>>;
  specialRequestLimit?: Record<string, Record<string, SpecialRequestLimit>>;
  irregularChase?: Record<string, { owner?: number[]; join?: number[] }>;
  storyHardLimitedBoss?: Record<string, StoryHardLimitedBoss>;
}

const DATA = staminaData as StaminaCostsFile;

/** Stamina d'un stage de Special Request (`DM_RAID_1`, `DM_RAID_2`). */
export function specialRequestStamina(mode: string, stage: number): number | undefined {
  return DATA.specialRequest?.[mode]?.[String(stage)];
}

/** Limite quotidienne d'un stage de Special Request (`DM_RAID_1`, `DM_RAID_2`). */
export function specialRequestLimit(mode: string, stage: number): SpecialRequestLimit | undefined {
  return DATA.specialRequestLimit?.[mode]?.[String(stage)];
}

/** Stamina d'Irregular Pursuit, par difficulté (1 à 3) et tentative (0 = la première). */
export function irregularChaseStamina(
  difficulty: number,
  role: 'owner' | 'join',
  attempt: number,
): number | undefined {
  return DATA.irregularChase?.[String(difficulty)]?.[role]?.[attempt];
}

/** Boss limités de Story Hard d'une saison. */
export function storyHardLimitedBoss(season: number): StoryHardLimitedBoss | undefined {
  return DATA.storyHardLimitedBoss?.[String(season)];
}
