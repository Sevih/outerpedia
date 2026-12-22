/**
 * Libellés des spawns du sélecteur du panneau cible (R-017) : les paliers du
 * Chaos Rift s'affichent « Tier n », comme la glissière de BossPanel (R-016),
 * les autres stages gardent « #n ».
 */
import { describe, expect, it } from 'vitest';
import { encounterSpawnContexts, encountersOfIds } from '@/lib/data/encounters';
import { spawnLabel } from './target-tables';

const tier = (n: string) => `Tier ${n}`;
const labels = (dungeon: string, monster: string) => {
  const [e] = encountersOfIds([dungeon]);
  const m = e.monsters.find((x) => x.id === monster);
  if (!m) throw new Error(`${monster} absent de ${dungeon}`);
  return encounterSpawnContexts(e, m, 'en', { overgrade: true }).map((s, i) =>
    spawnLabel(s, i, tier),
  );
};

describe('calculateur — libellé des spawns', () => {
  it('Chaos Rift : « Tier n », boss et Maxwell', () => {
    for (const [d, id] of [
      ['76000101', '724024001'],
      ['76000106', '82100028'],
    ]) {
      const l = labels(d, id);
      expect(l.length, `${d}/${id}`).toBeGreaterThan(1);
      l.forEach((x, i) => expect(x, `${d}/${id}`).toBe(`Tier ${i + 1}`));
    }
  });

  it('hors Chaos Rift, aucun « Tier » : Maxwell au Very Hard', () => {
    for (const x of labels('410605', '82100028')) expect(x).not.toMatch(/^Tier/);
  });

  it('ordre de priorité : libellé de la donnée, rang, stage, index', () => {
    expect(spawnLabel({ stageLabel: 'Phase 2', stage: 3 }, 0, tier)).toBe('Phase 2');
    expect(spawnLabel({ rank: '4' }, 0, tier)).toBe('Rank 4');
    expect(spawnLabel({ stage: 3 }, 0, tier)).toBe('#3');
    expect(spawnLabel({ stage: 3, stageTerm: 'tier' }, 0, tier)).toBe('Tier 3');
    expect(spawnLabel({}, 0, tier)).toBe('');
    expect(spawnLabel({}, 2, tier)).toBe('#3');
  });
});
