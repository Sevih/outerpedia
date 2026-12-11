// Le panneau « Combat » de l'éditeur de guides, sur le corpus RÉEL (lecture
// seule de data/generated) : Deckard au Chaos Rift, Gustav au Very Hard.
import { describe, expect, it } from 'vitest';
import { guideBattle } from './guide-battle';

describe('guideBattle — le combat d’un guide de stage', () => {
  it('Chaos Rift, Deckard (76000106) : le boss puis son renfort, dix tiers, skills et infobulles', () => {
    const { dungeons, missing } = guideBattle(['76000106']);
    expect(missing).toEqual([]);
    const [d] = dungeons;
    expect(d.mode).toBe('chaos_rift');
    expect(d.monsters.map((m) => [m.name, m.role])).toEqual([
      ['Deckard', 'boss'],
      ['Maxwell', 'add'],
    ]);
    const boss = d.monsters[0];
    expect(boss.element).toBe('fire');
    expect(boss.levels).toEqual(Array.from({ length: 10 }, (_, i) => `Tier ${i + 1}`));
    // Une valeur par tier, et les stats montent avec le tier.
    const hp = boss.stats.find((s) => s.slug === 'hp');
    expect(hp?.values).toHaveLength(10);
    expect(Number(hp!.values[9])).toBeGreaterThan(Number(hp!.values[0]));
    expect(boss.rage?.trigger).toBe('turn_count');
    expect(boss.immunities.length).toBeGreaterThan(0);
    // Les skills : description résolue (aucun placeholder) et chips décrites.
    expect(boss.skills.length).toBeGreaterThan(3);
    for (const s of boss.skills) expect(s.desc ?? '').not.toMatch(/\[Buff_[VCT]_/);
    const storm = boss.skills.find((s) => s.name === 'Lightning Storm');
    expect(storm?.chips.map((c) => c.name)).toContain('Shocked');
    expect(storm?.chips.every((c) => c.desc)).toBe(true);
    // Le Chaos Rift : l'obligation d'élément, les dix tiers, les Boss Effects.
    expect(d.chaosRift?.restrictions).toEqual(['2 Water hero(es) must be deployed']);
    expect(d.chaosRift?.tiers.map((t) => t.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(d.chaosRift?.bossEffects.length).toBeGreaterThan(0);
  });

  it('Very Hard, Gustav (410105) : un seul niveau, pas de bloc Chaos Rift', () => {
    const [d] = guideBattle(['410105']).dungeons;
    expect(d.mode).toBe('origin_very_hard');
    expect(d.chaosRift).toBeUndefined();
    expect(d.monsters[0]).toMatchObject({ name: 'Gustav', role: 'boss' });
    expect(d.monsters.every((m) => m.levels.length === 1)).toBe(true);
  });

  it('un donjon inconnu est signalé, pas jeté', () => {
    expect(guideBattle(['nope'])).toEqual({ dungeons: [], missing: ['nope'] });
  });
});
