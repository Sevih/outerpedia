import { describe, expect, it } from 'vitest';
import { getChaosRift } from './chaos-rift';
import { encounterSpawnContexts, encountersOfIds, getEncounter } from './encounters';
import { veryHardAreas, veryHardStageOf } from './very-hard';

/** Toutes les vagues des pools, mode par mode. */
const waves = (mode: 'normal' | 'depths') => {
  const { modes, groups } = getChaosRift();
  return modes[mode].pool.flatMap(({ group }) => groups[group].waves);
};

describe('chaos-rift', () => {
  it('chaque donjon des pools existe dans encounters.json, en mode chaos_rift', () => {
    const choices = [...waves('normal'), ...waves('depths')].flatMap((w) => w.choices);
    expect(choices.length).toBeGreaterThan(0);
    for (const c of choices) {
      expect(getEncounter(c.dungeon)?.mode).toBe('chaos_rift');
      expect([0, 1, 2]).toContain(c.bossBuffCount);
    }
  });

  it('un donjon sort au moins dans une vague du mode normal, vagues 1 à 3', () => {
    const dungeons = (mode: 'normal' | 'depths') =>
      waves(mode).flatMap((w) => w.choices.map((c) => c.dungeon));
    const normal = new Set(dungeons('normal'));
    expect(dungeons('depths').filter((d) => !normal.has(d))).toEqual([]);
    for (const w of [...waves('normal'), ...waves('depths')]) expect([1, 2, 3]).toContain(w.wave);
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

describe('stageTerm — les paliers du Chaos Rift sont des tiers (R-016)', () => {
  const contexts = (dungeon: string, monster: string) => {
    const [e] = encountersOfIds([dungeon]);
    const m = e.monsters.find((x) => x.id === monster);
    if (!m) throw new Error(`${monster} absent de ${dungeon}`);
    return encounterSpawnContexts(e, m, 'en');
  };

  it('un spawn chaos_rift porte stageTerm « tier », boss et Maxwell', () => {
    for (const [d, id] of [
      ['76000101', '724024001'],
      ['76000106', '724004002'],
      ['76000106', '82100028'],
    ]) {
      const ctx = contexts(d, id);
      expect(ctx.length).toBeGreaterThan(0);
      for (const c of ctx) expect(c.stageTerm, `${d}/${id}`).toBe('tier');
    }
  });

  it('hors chaos_rift, aucun stageTerm : Maxwell au Very Hard, un boss de Story', () => {
    for (const [d, id] of [
      ['410605', '82100028'],
      ['100805', getEncounter('100805')?.monsters?.find((m) => m.role === 'boss')?.id ?? ''],
    ]) {
      for (const c of contexts(d, id)) expect(c.stageTerm, `${d}/${id}`).toBeUndefined();
    }
  });
});
