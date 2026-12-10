import { describe, expect, it } from 'vitest';
import { chaosRiftAppearances, getChaosRift } from './chaos-rift';
import { getEncounter } from './encounters';
import { veryHardAreas, veryHardStageOf } from './very-hard';

describe('chaos-rift', () => {
  it('chaque donjon des pools existe dans encounters.json, en mode chaos_rift', () => {
    const apps = chaosRiftAppearances();
    expect(apps.length).toBeGreaterThan(0);
    for (const a of apps) expect(getEncounter(a.dungeon)?.mode).toBe('chaos_rift');
  });

  it('un donjon sort au moins dans une vague du mode normal, vagues 1 à 3', () => {
    for (const a of chaosRiftAppearances()) {
      expect(a.waves.normal.length).toBeGreaterThan(0);
      for (const w of [...a.waves.normal, ...a.waves.depths]) expect([1, 2, 3]).toContain(w);
      for (const n of a.bossBuffCounts) expect([0, 1, 2]).toContain(n);
    }
  });

  it('les Tiers vont de 1 à N, dans l’ordre', () => {
    const tiers = getChaosRift().tiers;
    expect(tiers.map((t) => t.tier)).toEqual(tiers.map((_, i) => i + 1));
  });
});

describe('very-hard', () => {
  it('régions triées par épisode, sans trou', () => {
    const eps = veryHardAreas().map((a) => a.episode);
    expect(eps).toEqual(eps.map((_, i) => i + 1));
  });

  it('chaque stage est un donjon origin_very_hard retrouvé par veryHardStageOf', () => {
    for (const area of veryHardAreas()) {
      for (const s of area.stages) {
        expect(getEncounter(s.dungeon)?.mode).toBe('origin_very_hard');
        expect(veryHardStageOf(s.dungeon)?.area.id).toBe(area.id);
      }
    }
  });
});
