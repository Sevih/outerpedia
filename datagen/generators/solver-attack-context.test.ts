/**
 * Ce que gear-solver lit pour appliquer un Chaos Module ou jouer une forme de
 * combat : `attackRange` et `form` (`characters.json`), `skills` / `dualOnly` /
 * `condStat` (`chaos-module-options.json`), `atk` / `eff` (`boss-targets.json`).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import charactersData from '../../data/generated/damage/characters.json';

/** Fichier committé, sinon le build local tant que le champ n'est pas promu. */
function load<T>(file: string, has: (data: T) => boolean): T | undefined {
  for (const dir of ['data/generated/solver', 'data/extracted/solver']) {
    const path = join(process.cwd(), dir, file);
    if (!existsSync(path)) continue;
    const data = JSON.parse(readFileSync(path, 'utf8')) as T;
    if (has(data)) return data;
  }
  return undefined;
}

interface Kit {
  bestSkill?: { slot: string; burst?: number };
  rotation?: { uses: Record<string, number>; factors: Record<string, number> };
  attackRange?: Record<string, string>;
  kitDmg?: { id: string; value: number; per?: string }[];
}
type Heroes = Record<string, Kit & { form?: Kit & { id: string } }>;
const heroes = load<Heroes>('characters.json', (d) => Object.values(d).some((h) => h.attackRange));

describe.skipIf(!heroes)('solver — portée des attaques et forme de combat', () => {
  it('chaque attaque de bestSkill et de rotation a sa portée', () => {
    const bad: string[] = [];
    for (const [id, h] of Object.entries(heroes!))
      for (const [what, kit] of [
        [id, h],
        [`${id} form`, h.form],
      ] as const) {
        if (!kit?.bestSkill) continue;
        const { slot, burst } = kit.bestSkill;
        const played = Object.keys(kit.rotation!.uses).filter((s) => kit.rotation!.factors[s]);
        for (const s of [burst ? `B${burst}` : slot, ...played])
          if (!kit.attackRange?.[s]) bad.push(`${what} ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('aucune portée hors des quatre que documente solver.ts', () => {
    const seen = new Set(Object.values(heroes!).flatMap((h) => Object.values(h.attackRange ?? {})));
    expect([...seen].sort()).toEqual(['ALL', 'DOUBLE', 'DOUBLE_SPEED', 'SINGLE']);
  });

  it('les deux formes de combat, et elles seules', () => {
    const forms = Object.entries(heroes!).flatMap(([id, h]) => (h.form ? [[id, h.form.id]] : []));
    expect(forms).toEqual(
      Object.values(charactersData.forms)
        .map((f) => [f.baseId, f.id])
        .sort(),
    );
    // Luna : S3 sur une cible, puis sur toutes après sa transformation.
    expect(heroes!['2000119'].attackRange?.S3).toBe('SINGLE');
    expect(heroes!['2000119'].form?.attackRange?.S3).toBe('ALL');
  });
});

// Mesuré le 20/12/2026 (Harshna, Dimensional Singularity) : + 150 % seule en combat.
const withPer = load<Heroes>('characters.json', (d) =>
  Object.values(d).some((h) => h.form?.kitDmg?.some((k) => k.per)),
);
it.skipIf(!withPer)(
  'Demiurge Luna en Polar Night : + 50 % par allié manquant, et là seulement',
  () => {
    const luna = withPer!['2000119'];
    expect(luna.form?.kitDmg).toContainEqual({
      id: '2000120_2_2',
      value: 500,
      per: 'missing_ally',
    });
    const per = Object.entries(withPer!).filter(([, h]) => h.kitDmg?.some((k) => k.per));
    expect(per).toEqual([]);
  },
);

type Modules = Record<
  string,
  { effect: string; combatEffects: { skills?: string[]; dualOnly?: true; condStat?: string }[] }
>;
const modules = load<Modules>('chaos-module-options.json', (d) =>
  Object.values(d).some((o) => o.combatEffects.some((e) => e.skills)),
);

it.skipIf(!modules)('Chaos Modules : attaques servies et stat comparée, à tous les rangs', () => {
  const want: Record<string, object> = {
    UO_MODULE_ATTACKER_01: { skills: ['S3'] },
    UO_MODULE_ATTACKER_02: { dualOnly: true },
    UO_MODULE_ATTACKER_03: { skills: ['S1'] },
    UO_MODULE_ATTACKER_04: { condStat: 'ST_ATK' },
    UO_MODULE_RANGER_03: { skills: ['S1'] },
    UO_MODULE_RANGER_04: { skills: ['S1'] },
    UO_MODULE_MAGE_03: { condStat: 'ST_BUFF_CHANCE' },
    UO_MODULE_MAGE_04: { skills: ['S3'] },
    UO_MODULE_PRIEST_03: { condStat: 'ST_BUFF_RESIST' },
  };
  for (const [id, o] of Object.entries(modules!))
    for (const { skills, dualOnly, condStat } of o.combatEffects)
      expect(
        {
          ...(skills ? { skills } : {}),
          ...(dualOnly ? { dualOnly } : {}),
          ...(condStat ? { condStat } : {}),
        },
        id,
      ).toEqual(want[o.effect] ?? {});
});

type Tier = { atk?: number; eff?: number };
interface Bosses {
  modes: Record<string, { bosses: Record<string, { tiers: Record<string, Tier> }> }>;
}
const tiersOf = (d: Bosses): Tier[] =>
  Object.values(d.modes['dimensional-singularity'].bosses).flatMap((b) => Object.values(b.tiers));
const bosses = load<Bosses>('boss-targets.json', (d) => tiersOf(d).some((t) => t.atk));

it.skipIf(!bosses)('boss-targets : ATK et Effectiveness à chaque rang', () => {
  for (const t of tiersOf(bosses!)) {
    expect(t.atk).toBeGreaterThan(0);
    expect(t.eff).toBeGreaterThan(0);
  }
});
