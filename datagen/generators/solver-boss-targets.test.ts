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
import encountersData from '../../data/generated/encounters.json';
import singularityData from '../../data/generated/singularity.json';
import {
  buildDamageReport,
  type AttackerBuildInput,
  type DamageData,
  type TargetBuildInput,
} from '../../src/lib/damage/inputs';
import { resolvePresetTarget } from '../../src/lib/damage/preset-target';
import { singularityExBuffOf, type SingularityData } from '../../src/lib/damage/singularity';
import { gamedata } from '../lib/paths';
import { buildSingularity } from './singularity';
import {
  buildBossTargets,
  type BossTarget,
  type BossTargetPassive,
  type BossTargetsFile,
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
}

/** Ce que le FICHIER ajoute, par effet — la lecture que fait gear-solver. */
function read(boss: BossTarget, s: Scenario): Record<BossTargetPassive['effect'], number> {
  const out = { dmg: 0, def: 0, chc: 0, crit_dmg: 0 };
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
    out[p.effect] += p.value * (p.stacks ? 4 : p.per ? 3 : 1);
  }
  return out;
}

/** Le même scénario dans le moteur, avec ou sans le kit du boss. */
function engine(monsterId: string | undefined, s: Scenario) {
  const has = (f: (p: BossTargetPassive) => unknown): BossTargetPassive[] => s.declared.filter(f);
  const says = (what: string): boolean => has((p) => p.state?.en === what).length > 0;
  const attacker: AttackerBuildInput = {
    id: s.id,
    level: 120,
    affinityLevel: 0,
    codexLevel: 0,
    skillLevels: {},
    sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 900, critical_dmg: 9000 },
    allies: s.team.map((id) => ({ id })),
    metConditions: has((p) => p.state).map((p) => p.id),
    buffStacks: Object.fromEntries(has((p) => p.stacks).map((p) => [p.id, 4])),
    ...(has((p) => p.per === 'hero_buffs').length ? { buffCount: 3 } : {}),
    ...(has((p) => p.per === 'hero_debuffs').length ? { debuffCount: 3 } : {}),
    ...(has((p) => p.state?.en.startsWith('Attacker HP')).length ? { hpPct: 50 } : {}),
  };
  const target: TargetBuildInput = {
    element: 'fire',
    stats: { hp: 5_000_000, def: 2000, dmgRed: 500 },
    boss: true,
    ...(monsterId !== undefined
      ? { monsterId, enraged: says('Boss enraged'), broken: says('Boss broken') }
      : {}),
  };
  const r = buildDamageReport(attacker, target, data);
  const branches = r.slots[0].report.states[0].branches;
  const rate = (b: string): number => branches.find((x) => x.branch === b)!.damageRate;
  return {
    critical: rate('critical'),
    def: r.targetStats.def!,
    chc: r.combatStats.critical_rate!,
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
        : buildBossTargets(buildSingularity());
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
