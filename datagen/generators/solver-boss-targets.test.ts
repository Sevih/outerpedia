/**
 * `boss-targets.json` rend-il les mêmes dégâts que le calculateur du site ? Un
 * petit lecteur du fichier (ce que fait gear-solver) est comparé au MOTEUR, boss
 * par boss, sur des héros et des équipes variés, chaque condition déclarée seule
 * puis toutes ensemble.
 *
 * Source : le fichier committé ; avant sa promotion, il est construit depuis les
 * tables (sauté sans GAMEDATA_ROOT).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import charactersData from '../../data/generated/damage/characters.json';
import growthData from '../../data/generated/damage/growth.json';
import buffsData from '../../data/generated/damage/buffs.json';
import targetsData from '../../data/generated/damage/targets.json';
import glossariesData from '../../data/generated/glossaries.json';
import encountersData from '../../data/generated/encounters.json';
import chaosRiftData from '../../data/generated/chaos-rift.json';
import riftData from '../../data/generated/solver/chaos-rift.json';
import teamBossesData from '../../data/generated/solver/team-bosses.json';
import singularityData from '../../data/generated/singularity.json';
import {
  buildDamageReport,
  type AttackerBuildInput,
  type DamageData,
  type TargetBuildInput,
} from '../../src/lib/damage/inputs';
import { resolvePresetTarget } from '../../src/lib/damage/preset-target';
import { singularityExBuffOf, type SingularityData } from '../../src/lib/damage/singularity';
import { guildRaidGeas } from '../../src/lib/damage/geas';
import { getElementSuperiority } from '../../src/lib/damage/formula';
import type { GeasBuffs } from '../../src/lib/damage/passives';
import {
  Element,
  ELEMENT_SUPERIOR_RATE_PERMILLE,
  ElementSuperiority,
} from '../../src/lib/damage/types';
import { gamedata } from '../lib/paths';
import { buildChaosRift } from './chaos-rift';
import { buildSingularity } from './singularity';
import {
  buildBossTargets,
  checkRiftBoss,
  defDownOnceOf,
  projectPassives,
  riftEffectOf,
  riftTierBonus,
  type BossTarget,
  type BossTargetPassive,
  type BossTargetsFile,
  type GuildRaidTarget,
  type WorldBossTarget,
} from './solver-boss-targets';

const path = resolve('data/generated/solver/boss-targets.json');
const tables = existsSync(gamedata('files/bundles/manifest.dat'));

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
} as unknown as DamageData;
const rules = singularityData as unknown as SingularityData;
const ranksOf = (dungeon: string): string[] =>
  (encountersData as unknown as Record<string, { ranks: { name: string }[] }>)[dungeon].ranks.map(
    (r) => r.name,
  );

const hero = (id: string) => data.characters.characters[id];
/**
 * Le kit pose-t-il un buff permanent compté sans icône (Rhona `2000008_3_4`) ? Le
 * moteur le compte dans « par buff de l'attaquant », le fichier ne le connaît pas :
 * ces héros sortent des scénarios (le site le compte depuis sa série du 20/12/2026).
 */
const hidden = (c: (typeof data.characters.characters)[string]): boolean =>
  c.skills.some(({ id }) =>
    (data.characters.skills[id]?.levels ?? []).some((l) =>
      l.buffIds.some((b) =>
        (data.buffs.buffs[b] ?? []).some(
          (r) =>
            r.noIcon &&
            ['PASSIVE', 'PASSIVE2', 'ON_SPAWN', 'ON_SPAWN2'].includes(r.createType ?? '') &&
            !['NEUTRAL', 'NEUTRAL2'].includes(r.buffDebuffType ?? ''),
        ),
      ),
    ),
  );

const find = (element: string, cls: string, not: string[] = []): string =>
  Object.values(data.characters.characters).find(
    (c) =>
      c.element === `CET_${element}` &&
      c.class === `CCT_${cls}` &&
      !not.includes(c.id) &&
      !hidden(c),
  )!.id;

interface Scenario {
  id: string;
  team: string[];
  declared: BossTargetPassive[];
  /** Relation d'élément du héros face au boss, avantage forcé compris. */
  relation?: BossTargetPassive['when'];
  /** Geas choisi, tel que le lit le moteur. */
  geas?: GeasBuffs;
}

/** Ce que le FICHIER ajoute, par effet — la lecture que fait gear-solver. */
function read(boss: Pick<BossTarget, 'passives'>, s: Scenario) {
  const out = { dmg: 0, def: 0, chc: 0, crit_dmg: 0, atk: 0, hp: 0, hero_def: 0, eff: 0 };
  const flat = { chc_rate: 0, eff_flat: 0, pen: 0, advantage: 0 };
  const all: Record<BossTargetPassive['effect'], number> = { ...out, ...flat };
  const members = [s.id, ...s.team].map(hero);
  for (const p of boss.passives) {
    const me = hero(s.id);
    // Un même libellé = une seule case (les deux lignes de l'enrage du Sphinx).
    const declared = s.declared.some(
      (d) => d.id === p.id || (p.state && d.state?.en === p.state.en),
    );
    if (p.class && me.class !== p.class) continue;
    if (p.element && me.element !== p.element) continue;
    if (p.team) {
      const { count, element, class: cls } = p.team;
      const n = members.filter((m) => (element ? m.element === element : m.class === cls)).length;
      if (n !== count) continue;
    }
    if ((p.state || p.stacks || p.per) && !declared) continue;
    if (p.unless && s.declared.some((d) => d.id === p.unless)) continue;
    // Skill 1 du scénario, sur une seule cible.
    if (p.range === 'all') continue;
    if (p.when && p.when !== s.relation) continue;
    if (p.needs && !members.some((m) => m.class === p.needs!.class)) continue;
    const each = p.each;
    const times = each
      ? Math.min(
          each.max,
          members.filter((m) =>
            each.element ? m.element === each.element : m.class === each.class,
          ).length,
        )
      : p.stacks
        ? 4
        : p.per
          ? 3
          : 1;
    all[p.effect] += (p.value ?? 1) * times;
  }
  return all;
}

/** Le même scénario dans le moteur, avec ou sans le kit du boss. */
function engine(monsterId: string | undefined, s: Scenario, element = 'fire', trace = false) {
  const has = (f: (p: BossTargetPassive) => unknown): BossTargetPassive[] => s.declared.filter(f);
  const says = (what: string): boolean => has((p) => p.state?.en === what).length > 0;
  const attacker: AttackerBuildInput = {
    id: s.id,
    level: 120,
    affinityLevel: 0,
    codexLevel: 0,
    skillLevels: {},
    sheet: {
      atk: 10000,
      def: 5000,
      hp: 20000,
      critical_rate: 900,
      critical_dmg: 9000,
      buff_chance: 200,
    },
    allies: s.team.map((id) => ({ id })),
    metConditions: has((p) => p.state).map((p) => p.id),
    buffStacks: Object.fromEntries(has((p) => p.stacks).map((p) => [p.id, 4])),
    ...(has((p) => p.stacks === 99).length ? { killCount: 4 } : {}),
    ...(has((p) => p.per === 'hero_buffs').length ? { buffCount: 3 } : {}),
    ...(has((p) => p.per === 'hero_debuffs').length ? { debuffCount: 3 } : {}),
    ...(has((p) => p.state?.en.startsWith('Attacker HP')).length ? { hpPct: 50 } : {}),
  };
  const target: TargetBuildInput = {
    element,
    stats: { hp: 5_000_000, def: 2000, dmgRed: 500 },
    boss: true,
    ...(has((p) => p.per === 'target_debuffs').length ? { debuffCount: 3 } : {}),
    ...(monsterId !== undefined && s.geas ? { geas: [s.geas] } : {}),
    ...(monsterId !== undefined
      ? { monsterId, enraged: says('Boss enraged'), broken: says('Boss broken') }
      : {}),
  };
  const r = buildDamageReport(attacker, target, data, { trace });
  const branches = r.slots[0].report.states[0].branches;
  const rate = (b: string): number => branches.find((x) => x.branch === b)!.damageRate;
  return {
    critical: rate('critical'),
    def: r.targetStats.def!,
    chc: r.combatStats.critical_rate!,
    stats: r.combatStats,
    // Taux élémentaire, connu de la seule trace.
    elemental: branches[0].trace?.find((t) => t.ref === '§ 6')?.out,
  };
}

describe.skipIf(!existsSync(path) && !tables)(
  'boss-targets.json — parité avec le calculateur',
  () => {
    let mode: BossTargetsFile['modes']['dimensional-singularity'];
    beforeAll(() => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const file = existsSync(path)
        ? (JSON.parse(readFileSync(path, 'utf8')) as BossTargetsFile)
        : buildBossTargets(buildSingularity(), buildChaosRift());
      warn.mockRestore();
      mode = file.modes['dimensional-singularity'];
    }, 120_000);

    it('tous les boss de la rotation, aux rangs et à l’EX Buff du moteur', () => {
      const rotation = singularityData.groups.flatMap((g) => g.bosses);
      expect(Object.keys(mode.bosses).sort()).toEqual(
        [...new Set(rotation.flatMap((b) => b.monsters))].sort(),
      );
      for (const { dungeon, monsters } of rotation)
        for (const id of monsters)
          for (const [rank, tier] of Object.entries(mode.bosses[id].tiers)) {
            const t = resolvePresetTarget(`${dungeon}:${id}`, ranksOf(dungeon).indexOf(rank))!;
            const r = buildDamageReport(
              {
                // Pas un Ranger : seul dans l'équipe, il entame la DEF du Tyrant.
                id: find('EARTH', 'ATTACKER'),
                level: 120,
                affinityLevel: 0,
                codexLevel: 0,
                skillLevels: {},
                sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
              },
              {
                element: t.element,
                stats: t.stats,
                monsterId: id,
                ...(t.rankOptions ? { rankOptions: t.rankOptions } : {}),
              },
              data,
            );
            expect(tier.def, `${id} ${rank}`).toBe(r.targetStats.def);
            expect(tier.dmgRed, `${id} ${rank}`).toBe(r.targetStats.dmgRed);
            const ex = rank.startsWith('EX') ? singularityExBuffOf(rules, dungeon) : undefined;
            expect(
              tier.exBuff && singularityData.exBuffs[tier.exBuff as '1'].option,
              `${id} ${rank}`,
            ).toBe(ex);
          }
    });

    it('passifs : même taux, même DEF, même taux critique que le moteur', () => {
      const bad: string[] = [];
      let checked = 0;
      const trios: [string, string][][] = [
        [],
        [
          ['EARTH', 'MAGE'],
          ['EARTH', 'RANGER'],
          ['EARTH', 'ATTACKER'],
        ],
        [
          ['WATER', 'ATTACKER'],
          ['WATER', 'MAGE'],
          ['WATER', 'RANGER'],
        ],
        [
          ['FIRE', 'ATTACKER'],
          ['FIRE', 'PRIEST'],
          ['FIRE', 'RANGER'],
        ],
        [
          ['LIGHT', 'PRIEST'],
          ['DARK', 'MAGE'],
        ],
      ];
      for (const [bossId, boss] of Object.entries(mode.bosses))
        for (const [element, cls] of [
          ['EARTH', 'ATTACKER'],
          ['WATER', 'MAGE'],
          ['FIRE', 'DEFENDER'],
          ['FIRE', 'RANGER'],
        ])
          for (const trio of trios) {
            const id = find(element, cls);
            const team: string[] = [];
            for (const [e, c] of trio) team.push(find(e, c, [id, ...team]));
            const options = boss.passives.filter((p) => p.state || p.stacks || p.per);
            for (const declared of [[], ...options.map((p) => [p]), options]) {
              const s: Scenario = { id, team, declared };
              const file = read(boss, s);
              const bare = engine(undefined, s);
              const real = engine(bossId, s);
              checked++;
              const got = [real.critical - bare.critical, real.def, real.chc];
              const want = [
                file.dmg + file.crit_dmg,
                Math.trunc((2000 * (1000 + file.def)) / 1000),
                Math.max(0, bare.chc + file.chc),
              ];
              if (JSON.stringify(got) !== JSON.stringify(want))
                bad.push(
                  `${bossId} ${element} ${cls} +${team.length} [${declared.map((p) => p.id)}] : moteur ${got}, fichier ${want}`,
                );
            }
          }
      expect(checked).toBeGreaterThan(1000);
      expect(bad.slice(0, 8)).toEqual([]);
    }, 120_000);
  },
);

describe('boss-targets.json — gardes du Chaos Rift', () => {
  const tier = { hp: 1, atk: 1, eff: 1, def: 1, dmgRed: 1 };
  const two = { '1': tier, '2': tier };

  it('un tier manquant fait échouer le build', () => {
    expect(() => checkRiftBoss('76000101', two, 2, undefined)).not.toThrow();
    expect(() => checkRiftBoss('76000101', two, 3, undefined)).toThrow(/des tiers manquent/);
  });

  it('un taux propre de PV ou d’ATK aussi, pas une réduction en points', () => {
    const premium = (stat: string, by: object) =>
      ({ [stat]: by }) as unknown as Parameters<typeof checkRiftBoss>[3];
    for (const stat of ['hp', 'atk'])
      expect(() => checkRiftBoss('76000101', two, 2, premium(stat, { rate: 100 }))).toThrow(
        /taux de PV ou d'ATK/,
      );
    expect(() =>
      checkRiftBoss('76000103', two, 2, premium('dmg_reduce', { flat: 1500 })),
    ).not.toThrow();
  });

  it('les deux passifs de Dual Attack laissés de côté se taisent, tout autre reste signalé', () => {
    const lostOf = (buffId: string): string[] => {
      const entry = {
        buffId,
        side: 'attacker',
        buff: { type: 'BT_INCONNU', applyingType: 'OAT_RATE', value: 300 },
      } as unknown as Parameters<typeof projectPassives>[0][number];
      return projectPassives([entry], (id) => `effet ${id}`).lost;
    };
    expect(lostOf('guild_raid_02_passive_1_3')).toEqual([]);
    expect(lostOf('Singularity_Passive_SHA_A_3')).toEqual([]);
    expect(lostOf('guild_raid_02_passive_1_4')).toHaveLength(1);
  });

  it('deux passifs dont le jeu ne garde qu’un : une ligne sous la même case, deux sinon', () => {
    const idsOf = (conditions: [string | undefined, number?][]) => {
      const entries = conditions.map(([condition, conditionValue], i) => ({
        buffId: `b${i + 1}`,
        side: 'defender',
        condition,
        conditionValue,
        buff: { type: 'BT_STAT', stat: 'ST_DEF', applyingType: 'OAT_RATE', value: 500 },
      })) as unknown as Parameters<typeof projectPassives>[0];
      const row = (priorityLevel: number) => [
        { level: 1, type: 'BT_STAT', stat: 'ST_DEF', priorityGroup: 9, priorityLevel },
      ];
      const buffs = { buffs: { b1: row(1), b2: row(2) } } as unknown as Parameters<
        typeof projectPassives
      >[3];
      return projectPassives(entries, (id) => id, undefined, buffs).passives.map((p) => p.id);
    };
    expect(idsOf([[undefined], [undefined]])).toEqual(['b2']);
    expect(
      idsOf([
        ['TARGET_HAS_BUFF', 9996],
        ['TARGET_HAS_BUFF', 9997],
      ]),
    ).toEqual(['b1', 'b2']);
  });

  it('baisse de DEF non cumulable : débuff permanent de même taux, sinon rien ou une erreur', () => {
    const row = (more: object) => [
      {
        level: 1,
        type: 'BT_STAT',
        stat: 'ST_DEF',
        applyingType: 'OAT_RATE',
        value: -500,
        buffDebuffType: 'DEBUFF_IGNORE_ALL',
        turnDuration: -1,
        tooltipId: 1017,
        ...more,
      } as unknown as Parameters<typeof defDownOnceOf>[1][string][number],
    ];
    const once = (more: object, value = -500) =>
      defDownOnceOf([{ id: 'x', effect: 'def', value }], { x: row({ value, ...more }) });
    expect(once({})).toEqual(['x']);
    expect(once({ buffDebuffType: 'NEUTRAL' })).toEqual([]);
    expect(once({ isTypeOverlap: true })).toEqual([]);
    expect(once({ priorityGroup: 13 })).toEqual([]);
    expect(once({}, 500)).toEqual([]);
    expect(() => once({}, -300)).toThrow(/non prévu/);
    expect(() => once({ turnDuration: 4 })).toThrow(/non prévu/);
  });

  it('« a un buff » ou « a un débuff » selon la catégorie visée', () => {
    const labelOf = (conditionValue: number): string | undefined => {
      const entry = {
        buffId: 'x',
        side: 'defender',
        condition: 'TARGET_HAS_BUFF',
        conditionValue,
        buff: { type: 'BT_DMG_REDUCE', applyingType: 'OAT_RATE', value: 500 },
      } as unknown as Parameters<typeof projectPassives>[0][number];
      return projectPassives([entry], (id) => `effet ${id}`).passives[0]?.state?.en;
    };
    expect([9996, 9997, 9998, 9999].map(labelOf)).toEqual([
      'Attacker has a buff',
      'Attacker has a debuff',
      'Attacker has a buff',
      'Attacker has a debuff',
    ]);
    expect(labelOf(32)).toBe('Attacker has effet 32');
  });
});

/** Les boss du Chaos Rift de l'écran Teams, dans l'ordre. */
const riftBossIds = teamBossesData.modes
  .find((m) => m.id === 'chaos-rift')!
  .bosses.map((b) => b.id);

/** Le fichier committé porte-t-il déjà tous les modes ? */
const committed = existsSync(path)
  ? (JSON.parse(readFileSync(path, 'utf8')) as BossTargetsFile)
  : undefined;
const served = committed?.modes['chaos-rift'] !== undefined;
/** … et `statImmune` (27/12/2026), que tout World Boss a ? */
const statServed = Object.values(committed?.modes['world-boss']?.bosses ?? {}).some(
  (b) => b.statImmune,
);

/** Lignes de buff des skills d'un héros, d'un type de skill au besoin. */
const rowsOf = (id: string, skillType?: string) =>
  hero(id).skills.flatMap((ref) => {
    const skill = data.characters.skills[ref.id];
    return !skill || (skillType && skill.type !== skillType)
      ? []
      : skill.levels.flatMap((l) => l.buffIds.flatMap((b) => data.buffs.buffs[b] ?? []));
  });
/** Un passif premium est déjà dans la fiche : le taux du boss ne porte plus sur elle
 *  mais sur la fiche sans lui, que ce test ne refait pas. */
const premium = (id: string, stat: string): boolean =>
  rowsOf(id).some((r) => r.type === 'BT_STAT_PREMIUM' && r.stat === stat);

describe.skipIf(!served && !tables)(
  'boss-targets.json — World Boss, Guild Raid et Chaos Rift',
  () => {
    let file: BossTargetsFile;
    beforeAll(() => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      file = served ? committed! : buildBossTargets(buildSingularity(), buildChaosRift());
      warn.mockRestore();
    }, 120_000);

    type Ref = {
      mode: string;
      retired?: boolean;
      group?: string;
      difficulty?: { key: string };
      monsters: { id: string; role?: string }[];
      ranks?: { name: string }[];
    };
    const encounters = encountersData as unknown as Record<string, Ref>;
    const fights = (mode: RegExp): [string, Ref, string][] =>
      Object.entries(encounters)
        .filter(([, d]) => mode.test(d.mode) && !d.retired)
        .flatMap(([k, d]) =>
          d.monsters
            .filter((m) => m.role === 'boss')
            .map((m): [string, Ref, string] => [k, d, m.id]),
        );
    const raidKey = (d: Ref): string => /SEASON\d+_\w+$/.exec(d.group ?? '')![0];
    const slug = (cet: string): string => cet.slice('CET_'.length).toLowerCase();

    /** Stats de combat du calculateur, sans quirks de compte. */
    const site = (dungeon: string, monster: string, spawn: number, drawn: string[] = []) => {
      const t = resolvePresetTarget(`${dungeon}:${monster}`, spawn)!;
      const s: Scenario = { id: find('EARTH', 'ATTACKER'), team: [], declared: [] };
      const attacker: AttackerBuildInput = {
        id: s.id,
        level: 120,
        affinityLevel: 0,
        codexLevel: 0,
        skillLevels: {},
        sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
      };
      const target: TargetBuildInput = {
        element: t.element,
        stats: t.stats,
        ...(t.premium ? { premium: t.premium } : {}),
        // Buffs du tier et effets tirés du Chaos Rift ; aucun ailleurs ici.
        ...(t.rankOptions || drawn.length
          ? { monsterId: monster, rankOptions: [...(t.rankOptions ?? []), ...drawn] }
          : {}),
      };
      const { targetStats } = buildDamageReport(attacker, target, data);
      return { hp: targetStats.hp, def: targetStats.def, dmgRed: targetStats.dmgRed };
    };

    it('World Boss : tous les boss, chaque rang à sa phase, stats du calculateur', () => {
      const { bosses } = file.modes['world-boss'];
      const all = fights(/^world_boss$/);
      expect(Object.keys(bosses).sort()).toEqual(all.map(([, , m]) => m).sort());
      for (const [dungeon, , monster] of all) {
        const boss = bosses[monster];
        Object.values(boss.tiers).forEach((tier, i) =>
          expect(
            { hp: tier.hp, def: tier.def, dmgRed: tier.dmgRed },
            `${monster} rang ${i}`,
          ).toEqual(site(dungeon, monster, i)),
        );
      }
      // Une ligue à deux phases se partage les rangs, sans trou ni doublon.
      for (const [dungeon, d] of Object.entries(encounters))
        if (d.mode === 'world_boss' && !d.retired)
          expect(
            d.monsters.flatMap((m) => Object.keys(bosses[m.id].tiers)),
            dungeon,
          ).toEqual(d.ranks!.map((r) => r.name));
    });

    it('Guild Raid : tous les boss et stages, stats du calculateur', () => {
      const { bosses } = file.modes['guild-raid'];
      const all = fights(/^guild_raid_(main|sub)_boss$/);
      expect(Object.keys(bosses).sort()).toEqual(
        [...new Set(all.map(([, d]) => raidKey(d)))].sort(),
      );
      for (const [dungeon, d, monster] of all) {
        const tier = bosses[raidKey(d)].tiers[d.difficulty!.key.slice('stage_'.length)];
        expect({ hp: tier.hp, def: tier.def, dmgRed: tier.dmgRed }, dungeon).toEqual(
          site(dungeon, monster, 0),
        );
      }
    });

    it('Chaos Rift : tous les boss, dix tiers, stats du calculateur buffs de tier compris', () => {
      const { bosses, effects } = file.modes['chaos-rift'];
      const all = fights(/^chaos_rift$/);
      expect(Object.keys(bosses)).toEqual(riftBossIds);
      expect(all.map(([dungeon]) => dungeon).sort()).toEqual(Object.keys(bosses).sort());
      for (const [dungeon, , monster] of all) {
        const { tiers } = bosses[dungeon];
        expect(Object.keys(tiers), dungeon).toEqual(Object.keys(riftData.tiers));
        Object.values(tiers).forEach((tier, i) => {
          expect(
            { hp: tier.hp, def: tier.def, dmgRed: tier.dmgRed },
            `${dungeon} ${i + 1}`,
          ).toEqual(site(dungeon, monster, i));
          expect(tier, dungeon).not.toHaveProperty('offElement');
        });
      }
      // Reptil : 1500 de son passif, 2000 du tier 1, 6000 du tier 10.
      expect(bosses['76000103'].tiers['1'].dmgRed).toBe(3500);
      expect(bosses['76000103'].tiers['10'].dmgRed).toBe(7500);
      // EFF du boss au tier 1 : 424 de fiche + 10 %.
      expect(bosses['76000101'].tiers['1'].eff).toBe(466);
      expect(effects).toEqual({
        '1': { hp: 100 },
        '2': { atk: 100 },
        '3': { dmgRed: 500 },
        '9': { final: 50 },
      });
      for (const id of Object.keys(effects)) expect(riftData.effects).toHaveProperty(id);
    });

    it('Chaos Rift : effets tirés, mêmes PV et même réduction que le moteur', () => {
      const { bosses, effects } = file.modes['chaos-rift'];
      const rift = chaosRiftData.bossBuffs;
      for (const [dungeon, , monster] of fights(/^chaos_rift$/)) {
        const tier = bosses[dungeon].tiers['10'];
        for (const [id, effect] of Object.entries(effects)) {
          const { buff } = rift.find((b) => b.id === id)!;
          const got = site(dungeon, monster, 9, [buff]);
          expect(got, `${dungeon} effet ${id}`).toEqual({
            hp: Math.trunc((tier.hp * (1000 + (effect.hp ?? 0))) / 1000),
            def: tier.def,
            dmgRed: tier.dmgRed + (effect.dmgRed ?? 0),
          });
        }
      }
    });

    it('Chaos Rift : un buff de tier ou un effet inconnu fait échouer le build', () => {
      const row = {
        level: 1,
        type: 'BT_STAT',
        targetType: 'ME',
        createType: 'PASSIVE',
        turnDuration: -1,
        stat: 'ST_DEF',
        applyingType: 'OAT_RATE',
        value: 100,
      } as unknown as Parameters<typeof riftEffectOf>[1] & object;
      expect(() => riftTierBonus(['x'], { x: [row] })).toThrow(/non prévu/);
      expect(() => riftTierBonus(['absent'], {})).toThrow(/non prévu/);
      expect(() => riftEffectOf('1', row)).toThrow(/non prévu/);
      expect(() => riftEffectOf('1', undefined)).toThrow(/non prévu/);
    });

    it.skipIf(!statServed && !tables)(
      'immunités : celles du monstre, effets et baisses de stat, dans les quatre modes',
      () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { modes } = statServed
          ? committed!
          : buildBossTargets(buildSingularity(), buildChaosRift());
        warn.mockRestore();
        const check = (boss: BossTarget, monster: string): void => {
          const { buffImmune, statBuffImmune } = data.targets!.targets[monster];
          expect({ immune: boss.immune, statImmune: boss.statImmune }, monster).toEqual({
            immune: buffImmune,
            statImmune: statBuffImmune,
          });
        };
        for (const [id, b] of Object.entries(modes['world-boss'].bosses)) {
          check(b, id);
          expect(b.statImmune, id).toContain('ST_DEF');
        }
        for (const [id, b] of Object.entries(modes['dimensional-singularity'].bosses)) check(b, id);
        for (const [, d, monster] of fights(/^guild_raid_/))
          check(modes['guild-raid'].bosses[raidKey(d)], monster);
        const rift = fights(/^chaos_rift/).filter(([k]) => modes['chaos-rift'].bosses[k]);
        expect(rift.length).toBe(Object.keys(modes['chaos-rift'].bosses).length);
        for (const [dungeon, , monster] of rift)
          check(modes['chaos-rift'].bosses[dungeon], monster);
        // Dans un même raid, un sous-boss l'a et le boss principal non.
        expect(modes['guild-raid'].bosses.SEASON2_SUB1.statImmune).toContain('ST_DEF');
        expect(modes['guild-raid'].bosses.SEASON2_MAIN.statImmune).toBeUndefined();
      },
      120_000,
    );

    it('baisse de DEF non cumulable : Tyrant Toddler seul, dans les quatre modes', () => {
      const marked = Object.values(file.modes).flatMap((m) =>
        Object.entries(m.bosses as Record<string, BossTarget>).flatMap(([id, b]) =>
          b.defDownOnce ? [[id, b.defDownOnce]] : [],
        ),
      );
      expect(marked).toEqual([['60000004', ['singularity_passive_td_b_1']]]);
    });

    it('non compté : dit pour Drakhan et Dahlia, nulle part ailleurs', () => {
      const said = Object.values(file.modes).flatMap((m) =>
        Object.entries(m.bosses as Record<string, BossTarget>).flatMap(([id, b]) =>
          (b.uncounted ?? []).map((u) => [id, u.element, u.what.en]),
        ),
      );
      const buffs = 'stat buffs on this hero are 70% stronger';
      const cap = "this hero's damage is capped at 1,000 per turn";
      expect(said).toEqual([
        ['4086023', 'CET_DARK', cap],
        ['4086024', 'CET_DARK', cap],
        ['4086031', 'CET_FIRE', buffs],
        ['4086032', undefined, `${buffs} with a Fire hero in the team`],
        ['4086033', 'CET_FIRE', buffs],
        ['4086034', undefined, `${buffs} with a Fire hero in the team`],
        ['4086035', 'CET_FIRE', buffs],
        ['4086036', undefined, `${buffs} with a Fire hero in the team`],
      ]);
    });

    it('passifs et geas : même effet que le moteur sur un S1', () => {
      const CLASSES = ['ATTACKER', 'MAGE', 'DEFENDER', 'RANGER', 'PRIEST'];
      const ELEMENTS = ['EARTH', 'WATER', 'FIRE', 'LIGHT', 'DARK'];
      const heroes = ELEMENTS.flatMap((e) =>
        CLASSES.flatMap(
          (c) =>
            Object.values(data.characters.characters).find(
              (h) => h.element === `CET_${e}` && h.class === `CCT_${c}` && plain(h),
            )?.id ?? [],
        ),
      );
      // S1 sur une cible, qui ne pose rien : « par débuff du boss » compte les siens.
      function plain(c: (typeof data.characters.characters)[string]): boolean {
        const s1 = c.skills.map((x) => data.characters.skills[x.id]);
        return (
          !hidden(c) &&
          // Heavy Strike (Rhona, Nella, Tamamo-no-Mae) : pas de coup critique à comparer.
          !rowsOf(c.id).some((r) => r.stat === 'ST_CRITICAL_RATE' && (r.value ?? 0) <= -1000) &&
          s1.some((x) => x?.type === 'SKT_FIRST' && x.rangeType === 'SINGLE') &&
          !rowsOf(c.id, 'SKT_FIRST').some((r) => (r.buffDebuffType ?? '').startsWith('DEBUFF'))
        );
      }
      const of = (what: string): string[] =>
        heroes.filter((h) => hero(h).element === what || hero(h).class === what);
      expect(heroes.length).toBeGreaterThan(8);
      const bad: string[] = [];
      const effects = new Set<string>();
      let checked = 0;
      const compare = (
        name: string,
        monster: string,
        boss: Pick<BossTarget, 'element' | 'passives'>,
        extra: BossTargetPassive[] = [],
        geas?: GeasBuffs,
      ): void => {
        const passives = [...boss.passives, ...extra];
        const options = passives.filter((p) => p.state || p.stacks || p.per);
        // Chaque case seule (toutes les lignes de même libellé ensemble), puis toutes.
        const boxes = options.map((p) =>
          options.filter((o) => o === p || (p.state && o.state?.en === p.state.en)),
        );
        const forced = passives.some((p) => p.effect === 'advantage');
        for (const id of heroes) {
          const mates = [
            [],
            of('CCT_DEFENDER'),
            of('CET_DARK'),
            of('CCT_ATTACKER'),
            of('CCT_MAGE'),
            of('CET_EARTH'),
          ].map((list) => list.filter((m) => m !== id).slice(0, 3));
          for (const team of mates)
            for (const declared of [[], ...boxes, options]) {
              const cet = (e: string): Element => ELEMENTS.indexOf(e.slice(4)) as Element;
              const sup = getElementSuperiority(cet(hero(id).element), cet(boss.element));
              const relation: BossTargetPassive['when'] =
                forced || sup === ElementSuperiority.AttackerWin
                  ? 'advantage'
                  : sup === ElementSuperiority.AttackerLose
                    ? 'disadvantage'
                    : 'equal';
              const s: Scenario = { id, team, declared, relation, ...(geas ? { geas } : {}) };
              const want = read({ passives }, s);
              // La trace quadruple le temps : une fois par héros suffit.
              const trace = !team.length && !declared.length;
              const bare = engine(undefined, s, slug(boss.element), trace);
              const real = engine(monster, s, slug(boss.element), trace);
              for (const [effect, v] of Object.entries(want)) if (v) effects.add(effect);
              checked++;
              const rated = (slug: string, st: string, sheet: number, rate: number) =>
                premium(id, st)
                  ? 'premium'
                  : Math.max(0, bare.stats[slug] + Math.trunc((sheet * rate) / 1000));
              // Un bonus tiré d'une stat (le sien ou celui d'un allié) suit la stat changée.
              const reads =
                (want.atk || want.hp || want.hero_def || want.eff || want.eff_flat) &&
                [id, ...team].some((m) => rowsOf(m).some((r) => /^BT_DMG_\w*STAT$/.test(r.type)));
              const seen = (slug: string, st: string): number | string =>
                premium(id, st) ? 'premium' : real.stats[slug];
              const chc = Math.max(
                0,
                Math.trunc((bare.chc * (1000 + want.chc_rate)) / 1000) + want.chc,
              );
              const expected = [
                reads ? 'stat' : Math.max(300, bare.critical + want.dmg + want.crit_dmg),
                Math.max(0, Math.trunc((2000 * (1000 + want.def)) / 1000)),
                chc,
                rated('atk', 'ST_ATK', 10000, want.atk),
                rated('hp', 'ST_HP', 20000, want.hp),
                rated('def', 'ST_DEF', 5000, want.hero_def),
                // Les points s'ajoutent à la fiche AVANT les taux, ceux des alliés compris.
                premium(id, 'ST_BUFF_CHANCE')
                  ? 'premium'
                  : Math.max(
                      0,
                      Math.trunc(
                        ((200 + want.eff_flat) * (bare.stats.buff_chance * 5 + want.eff)) / 1000,
                      ),
                    ),
                (bare.stats.pierce_power_rate ?? 0) + want.pen,
                trace && want.advantage ? ELEMENT_SUPERIOR_RATE_PERMILLE : bare.elemental,
              ];
              const got = [
                reads ? 'stat' : real.critical,
                real.def,
                real.chc,
                seen('atk', 'ST_ATK'),
                seen('hp', 'ST_HP'),
                seen('def', 'ST_DEF'),
                seen('buff_chance', 'ST_BUFF_CHANCE'),
                real.stats.pierce_power_rate ?? 0,
                real.elemental,
              ];
              if (JSON.stringify(got) !== JSON.stringify(expected))
                bad.push(
                  `${name} ${id} +[${team}] [${declared.map((p) => p.id)}] : moteur ${got}, fichier ${expected}`,
                );
            }
        }
      };

      // Ligues hautes : elles portent tous les passifs des ligues basses.
      for (const [monster, boss] of Object.entries(file.modes['world-boss'].bosses))
        if ((boss as WorldBossTarget).league === 'Extreme League')
          compare(`${boss.name} ${boss.phase}`, monster, boss);
      for (const [dungeon, , monster] of fights(/^chaos_rift$/))
        compare(`Rift ${dungeon}`, monster, file.modes['chaos-rift'].bosses[dungeon]);
      const pool = (glossariesData as unknown as { geas: Parameters<typeof guildRaidGeas>[2] })
        .geas;
      for (const [dungeon, d, monster] of fights(/^guild_raid_(main|sub)_boss$/)) {
        if (d.difficulty!.key !== 'stage_5') continue;
        const boss: GuildRaidTarget = file.modes['guild-raid'].bosses[raidKey(d)];
        compare(raidKey(d), monster, boss);
        const offered = guildRaidGeas(encounters[dungeon], encounters, pool) ?? [];
        for (const g of boss.geas ?? [])
          compare(
            `${raidKey(d)} geas ${g.id}`,
            monster,
            boss,
            g.passives,
            offered.find((o) => o.id === g.id)!,
          );
      }
      expect(checked).toBeGreaterThan(1000);
      expect([...effects]).toEqual(
        expect.arrayContaining([
          'advantage',
          'atk',
          'chc',
          'crit_dmg',
          'def',
          'dmg',
          'eff',
          'eff_flat',
          'hero_def',
          'hp',
          'pen',
        ]),
      );
      expect(bad.length, bad.slice(0, 12).join('\n')).toBe(0);
    }, 240_000);
  },
);
