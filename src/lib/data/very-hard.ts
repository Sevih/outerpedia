/**
 * Accès au STORY VERY HARD (`data/generated/very-hard.json`) — onglet Very Hard
 * d'Adventure et ses guides de boss : Regional Resonance de chaque région et
 * stages qui la reçoivent (seuls les boss et boss de zone, cf. `targets`).
 */
import type { VeryHardArea, VeryHardFile, VeryHardStage } from '@contracts';
import veryHardData from '@data/generated/very-hard.json';

const VERY_HARD = veryHardData as unknown as VeryHardFile;

export function getVeryHard(): VeryHardFile {
  return VERY_HARD;
}

/** Les régions dans l'ordre des épisodes. */
export function veryHardAreas(): (VeryHardArea & { id: string })[] {
  return Object.entries(VERY_HARD.areas)
    .map(([id, area]) => ({ ...area, id }))
    .sort((a, b) => a.episode - b.episode);
}

/** La région et le stage d'un donjon Very Hard, s'il en est un. */
export function veryHardStageOf(
  dungeon: string,
): { area: VeryHardArea & { id: string }; stage: VeryHardStage } | undefined {
  for (const area of veryHardAreas()) {
    const stage = area.stages.find((s) => s.dungeon === dungeon);
    if (stage) return { area, stage };
  }
  return undefined;
}
