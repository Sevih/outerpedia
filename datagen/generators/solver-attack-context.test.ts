/**
 * Ce que gear-solver lit pour appliquer un Chaos Module ou jouer une forme de
 * combat : `attackRange` et `form` (`characters.json`), `skills` / `dualOnly` /
 * `condStat` (`chaos-module-options.json`), `atk` / `eff` / `hp` / `enemies`
 * (`boss-targets.json`), les `per` de `kitDmg` / `eeDmg`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import charactersData from '../../data/generated/damage/characters.json';
import { scoredBossHp } from './solver-boss-targets';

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
  kitDmg?: Dmg[];
  eeDmg?: Dmg[];
  ownDebuffs?: Record<string, string[]>;
}
interface Dmg {
  id: string;
  value: number;
  per?: string;
  max?: number;
  cap?: number;
  skills?: string[];
  minStars?: number;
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
    const per = Object.entries(withPer!).filter(([, h]) =>
      h.kitDmg?.some((k) => k.per === 'missing_ally'),
    );
    expect(per).toEqual([]);
  },
);

const perOf = (h: Kit, per: string) =>
  [...(h.kitDmg ?? []), ...(h.eeDmg ?? [])]
    .filter((k) => k.per === per)
    .map(({ id, value, skills, max }) => ({
      id,
      value,
      ...(skills ? { skills } : {}),
      ...(max ? { max } : {}),
    }));
const withEnemy = load<Heroes>('characters.json', (d) =>
  Object.values(d).some((h) => h.kitDmg?.some((k) => k.per === 'missing_enemy')),
);
it.skipIf(!withEnemy)('par ennemi manquant : les sept bonus du jeu, et eux seuls', () => {
  const found = Object.fromEntries(
    Object.entries(withEnemy!).flatMap(([id, h]) => {
      const p = perOf(h, 'missing_enemy');
      return p.length ? [[id, p]] : [];
    }),
  );
  expect(found).toEqual({
    '2000005': [{ id: 'BID_CEQUIP_2000005', value: 100, skills: ['S3'] }],
    '2000008': [{ id: '2000008_1_2', value: 150, skills: ['S2', 'S3', 'B1', 'B2', 'B3'] }],
    '2000022': [{ id: 'BID_CEQUIP_2000022', value: 150, skills: ['S3'] }],
    '2000028': [{ id: '2000028_1_3', value: 100 }],
    '2000033': [{ id: 'BID_CEQUIP_2000033', value: 100, skills: ['S3'] }],
    '2000059': [{ id: '2000059_3_2', value: 200, skills: ['S3'] }],
    '2000075': [{ id: '2000075_3_3', value: 200, skills: ['S3'] }],
  });
});

// Mesuré le 20/12/2026 sur Lambda : + 50 par stack de Light of the Deep Sea.
it.skipIf(!withEnemy)('par stack de la ressource du héros : Lambda et Luna', () => {
  const found = Object.fromEntries(
    Object.entries(withEnemy!).flatMap(([id, h]) => {
      const p = perOf(h, 'own_stack');
      return p.length ? [[id, p]] : [];
    }),
  );
  expect(found).toEqual({
    '2000124': [{ id: '2000124_2_8', value: 50, max: 10 }],
    '2000125': [{ id: '2000125_2_0_2', value: 200, max: 10 }],
  });
});

// FindBuffAdditionalDamage : un compte de buffs ou de débuffs au coup (demande de
// gear-solver, 20/12/2026). Ember (à l'équipe) reste hors de kitDmg.
const COUNTED = ['hero_buffs', 'hero_debuffs', 'team_buffs', 'target_buffs', 'target_debuffs'];
const withCount = load<Heroes>('characters.json', (d) =>
  Object.values(d).some((h) => h.kitDmg?.some((k) => COUNTED.includes(k.per ?? ''))),
);
it.skipIf(!withCount)('par buff ou débuff compté : les bonus des kits, et eux seuls', () => {
  const found = Object.fromEntries(
    Object.entries(withCount!).flatMap(([id, h]) =>
      [
        [id, h],
        [`${id} form`, h.form],
      ].flatMap(([what, kit]) => {
        const p = [...((kit as Kit)?.kitDmg ?? []), ...((kit as Kit)?.eeDmg ?? [])].filter((k) =>
          COUNTED.includes(k.per ?? ''),
        );
        return p.length ? [[what as string, p]] : [];
      }),
    ),
  );
  const saeran = {
    id: 'trancendent_8_2000129_2',
    value: 200,
    per: 'target_debuffs',
    cap: 2000,
    minStars: 6,
  };
  expect(found).toEqual({
    '2000044': [{ id: '2000044_3_1', value: 300, per: 'target_debuffs', skills: ['S3'] }],
    '2000062': [
      { id: '2000062_1_1', value: 70, per: 'target_debuffs', skills: ['S1'] },
      { id: '2000062_3_2', value: 200, per: 'target_debuffs', skills: ['S3'] },
      { id: '2000062_3_3', value: 200, per: 'target_buffs', skills: ['S3'] },
    ],
    '2000082': [{ id: '2000082_3_3', value: 200, per: 'target_debuffs', skills: ['S3'] }],
    '2000093': [{ id: '2000093_3_1', value: 100, per: 'team_buffs', skills: ['S3'] }],
    '2000107': [{ id: '2000107_3_5', value: 200, per: 'target_debuffs', skills: ['S3'] }],
    '2000117': [{ id: '2000117_2_4', value: 200, per: 'target_debuffs', skills: ['S2', 'S3'] }],
    '2000129': [saeran],
    '2000129 form': [saeran],
  });
});

// Débuffs que l'attaque pose avant de frapper (règle du site, mesurée sur Saeran).
const withOwn = load<Heroes>('characters.json', (d) =>
  Object.values(d).some((h) => h.ownDebuffs || h.form?.ownDebuffs),
);
it.skipIf(!withOwn)(
  'débuffs posés avant le coup : par attaque, Saeran transformée comprise',
  () => {
    const found = Object.fromEntries(
      Object.entries(withOwn!).flatMap(([id, h]) => [
        ...(h.ownDebuffs ? [[id, h.ownDebuffs]] : []),
        ...(h.form?.ownDebuffs ? [[`${id} form`, h.form.ownDebuffs]] : []),
      ]),
    );
    expect(found).toEqual({
      '2000032': { B3: ['BT_DOT_BURN'] },
      '2000109': { S3: ['BT_DOT_POISON'] },
      '2000117': { S3: ['BT_DOT_BURN', 'BT_DOT_BLEED'] },
      // 2000130_1_1 au S1 et aux bursts ; 2000130_3_1 et _3_2 (contre un boss) à l'ultime.
      '2000129 form': {
        S1: ['BT_DOT_PUNISH'],
        S3: ['BT_DOT_PUNISH', 'BT_DOT_PUNISH'],
        B1: ['BT_DOT_PUNISH'],
        B2: ['BT_DOT_PUNISH'],
        B3: ['BT_DOT_PUNISH'],
      },
    });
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

type Tier = { atk?: number; eff?: number; hp?: number };
interface Bosses {
  modes: Record<
    string,
    {
      bosses: Record<
        string,
        { enemies?: number; buffs?: number; immune?: string[]; tiers: Record<string, Tier> }
      >;
    }
  >;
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

const withHp = load<Bosses>('boss-targets.json', (d) => tiersOf(d).some((t) => t.hp));
it.skipIf(!withHp)('boss-targets : PV de combat du rang, boss seul en Singularity', () => {
  // `CCustomBossData.CalcBasicStatHp` : la largeur de la tranche du rang.
  for (const b of Object.values(withHp!.modes['dimensional-singularity'].bosses)) {
    expect(b.tiers.SSS.hp).toBe(300000);
    expect(b.tiers.EX.hp).toBe(5000000);
  }
  for (const b of Object.values(withHp!.modes['dimensional-singularity'].bosses))
    expect(b.enemies).toBe(1);
});

const withBuffs = load<Bosses>('boss-targets.json', (d) =>
  Object.values(d.modes['dimensional-singularity'].bosses).some((b) => b.buffs),
);
it.skipIf(!withBuffs)('boss-targets : buffs permanents comptés, invisibles compris', () => {
  // Singularity_check (sans icône) et la pénétration de rang (Singularity_Pasive_S_1) ;
  // Planet Purification Unit porte en plus singularity_passive_ks_b_1.
  const counts = Object.fromEntries(
    Object.entries(withBuffs!.modes['dimensional-singularity'].bosses).map(([id, b]) => [
      id,
      b.buffs,
    ]),
  );
  expect(Object.keys(counts)).toHaveLength(15);
  for (const [id, n] of Object.entries(counts)) expect(n, id).toBe(id === '60000002' ? 3 : 2);
  // Immunisés aux DoT : les débuffs que posent Saeran, Eris… ne comptent pas contre eux.
  const all = withBuffs!.modes['dimensional-singularity'].bosses;
  for (const id of ['60000002', '60000007'])
    expect(all[id].immune, id).toEqual(
      expect.arrayContaining(['BT_DOT_PUNISH', 'BT_DOT_BURN', 'BT_DOT_BLEED', 'BT_DOT_POISON']),
    );
  expect(all['60000010'].immune).not.toContain('BT_DOT_PUNISH');
});

it('PV d’un boss à score : la tranche, une de moins au premier rang', () => {
  // SingularityGradeTemplet, rangs E, E+, D, SSS et EX.
  expect(scoredBossHp({ min: 1, max: 100000 }, true)).toBe(99999);
  expect(scoredBossHp({ min: 100001, max: 150000 }, false)).toBe(50000);
  expect(scoredBossHp({ min: 200001, max: 250000 }, false)).toBe(50000);
  expect(scoredBossHp({ min: 3000001, max: 3300000 }, false)).toBe(300000);
  expect(scoredBossHp({ min: 5000001, max: 10000000 }, false)).toBe(5000000);
  expect(() => scoredBossHp(undefined, false)).toThrow(/tranche/);
});
