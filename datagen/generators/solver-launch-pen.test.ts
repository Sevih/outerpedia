/**
 * `kitPen` / `eePen` contre le MOTEUR du calculateur du site : pour chaque héros,
 * un lecteur du champ (ce que fait gear-solver) et `resolveKitPassives` /
 * `resolveGearPassives` doivent donner la même PEN par attaque, boss ou non, avec
 * et sans conditions remplies.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import buffsData from '../../data/generated/damage/buffs.json';
import charactersData from '../../data/generated/damage/characters.json';
import equipmentData from '../../data/generated/damage/equipment.json';
import growthData from '../../data/generated/damage/growth.json';
import {
  resolveGearPassives,
  resolveKitPassives,
  type GearPassivesInfo,
} from '../../src/lib/damage/gear';
import type { DamageData } from '../../src/lib/damage/inputs';
import { Element } from '../../src/lib/damage/types';
import type { Row } from '../lib/tables';
import { launchPenOf, type EePen, type KitPen, type LaunchSkill } from './solver-launch-pen';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  equipment: equipmentData,
} as unknown as DamageData;

type Hero = { kitPen?: KitPen[]; eePen?: EePen[]; ingredients: { transcendByStar: object } };
const load = (path: string): Record<string, Hero> | undefined => {
  if (!existsSync(resolve(path))) return undefined;
  const all = JSON.parse(readFileSync(resolve(path), 'utf8')) as Record<string, Hero>;
  return Object.values(all).some((h) => h.kitPen) ? all : undefined;
};
// Le build local tient lieu de fichier committé jusqu'à la promotion du champ.
const heroes =
  load('data/generated/solver/characters.json') ?? load('data/extracted/solver/characters.json');

const SKILLS: Record<LaunchSkill, string> = {
  S1: 'SKT_FIRST',
  S2: 'SKT_SECOND',
  S3: 'SKT_ULTIMATE',
  B1: 'SKT_BURST_1',
  B2: 'SKT_BURST_2',
  B3: 'SKT_BURST_3',
};
const CLASSES = ['CCT_ATTACKER', 'CCT_PRIEST'];
const ELEMENTS = Object.entries(Element).map(([name, value]) => ({
  key: `CET_${name.toUpperCase()}`,
  value,
}));
/** Feu > Terre > Eau > Feu ; Lumière et Ténèbres se dominent l'une l'autre. */
const BEATS: Record<string, string> = {
  CET_FIRE: 'CET_EARTH',
  CET_EARTH: 'CET_WATER',
  CET_WATER: 'CET_FIRE',
  CET_LIGHT: 'CET_DARK',
  CET_DARK: 'CET_LIGHT',
};

interface Scenario {
  boss: boolean;
  class: string;
  element: (typeof ELEMENTS)[number];
  declared: boolean;
}

function read(pens: KitPen[], element: string, skill: LaunchSkill, s: Scenario): number {
  const best = new Map<string, number>();
  for (const p of pens) {
    if (p.skills && !p.skills.includes(skill)) continue;
    const t = p.target ?? {};
    if (t.boss !== undefined && t.boss !== s.boss) continue;
    if (t.class !== undefined && t.class !== s.class) continue;
    if (t.element !== undefined && t.element !== s.element.key) continue;
    if (t.weak && BEATS[element] !== s.element.key) continue;
    if ((p.state || t.singularity) && !s.declared) continue;
    best.set(p.id, Math.max(best.get(p.id) ?? 0, p.value));
  }
  return [...best.values()].reduce((a, b) => a + b, 0);
}

/**
 * Deux écarts connus du moteur (signalés au site le 20/12/2026), tenus hors de la
 * comparaison des deux côtés : il ne lit pas les enfants d'un `BT_GROUP`, et prend
 * `TARGET_IS_BOSS` à 0 (« pas un boss ») pour « est un boss ».
 */
const GAPS = new Set([
  ...Object.values(buffsData.groups).flatMap((g) => g.buffIds),
  ...Object.entries(data.buffs.buffs)
    .filter(([, rows]) =>
      rows.some((b) => b.conditionType === 'TARGET_IS_BOSS' && !b.conditionValue),
    )
    .map(([id]) => id),
]);

function engine(info: GearPassivesInfo, skill: LaunchSkill): number {
  return info.entries
    .filter(
      (e) =>
        e.active &&
        !GAPS.has(e.buffId) &&
        e.side === 'attacker' &&
        e.buff.type === 'BT_STAT' &&
        e.buff.stat === 'ST_PIERCE_POWER_RATE' &&
        (!e.callers || e.callers.includes(SKILLS[skill])),
    )
    .reduce((sum, e) => sum + (e.buff.value ?? 0), 0);
}

describe.skipIf(!heroes)('kitPen / eePen — parité avec le calculateur', () => {
  it('même PEN par attaque que le moteur, pour chaque héros', () => {
    const declared = new Set(Object.keys(data.buffs.buffs));
    const bad: string[] = [];
    let seen = 0;
    for (const [id, hero] of Object.entries(heroes!)) {
      const char = data.characters.characters[id];
      if (!char) continue;
      const own = ELEMENTS.find((e) => e.key === char.element)!.value;
      for (const boss of [true, false])
        for (const element of ELEMENTS)
          for (const cls of CLASSES)
            for (const all of [true, false]) {
              const s: Scenario = { boss, class: cls, element, declared: all };
              const met = all ? declared : undefined;
              const fight = { isBoss: boss, class: cls };
              const kit = resolveKitPassives(
                char as Parameters<typeof resolveKitPassives>[0],
                9,
                data.characters.skills as unknown as Parameters<typeof resolveKitPassives>[2],
                data.growth.transcend,
                data.buffs,
                own,
                element.value,
                {},
                met,
                fight,
              );
              const ee = resolveGearPassives(
                id,
                { ee: { enchant: 10 } },
                data.equipment!,
                data.buffs,
                own,
                element.value,
                met,
                fight,
              );
              for (const skill of Object.keys(SKILLS) as LaunchSkill[])
                for (const [what, pens, info] of [
                  ['kitPen', hero.kitPen ?? [], kit],
                  ['eePen', hero.eePen ?? [], ee],
                ] as const) {
                  const got = read(
                    pens.filter((p) => !GAPS.has(p.id)),
                    char.element,
                    skill,
                    s,
                  );
                  const want = engine(info, skill);
                  if (want) seen++;
                  if (got !== want)
                    bad.push(
                      `${id} ${what} ${skill} boss=${boss} ${element.key} ${cls} déclaré=${all} : champ ${got}, moteur ${want}`,
                    );
                }
            }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(seen).toBeGreaterThan(1000);
  });

  it('témoins lus sur les descriptions du jeu', () => {
    const pen = (id: string): KitPen[] => heroes![id].kitPen ?? [];
    // Demiurge Stella : 10 %, et 50 % de plus à l'ultime contre un boss.
    expect(pen('2000053')).toEqual([
      { id: '2000053_1_5', value: 100, skills: ['S1', 'S3', 'B1', 'B2', 'B3'] },
      { id: '2000053_3_5', value: 500, skills: ['S3'], target: { boss: true } },
    ]);
    // Rhona : 30 % contre un boss, partout ; sa baisse de DEF n'en est pas.
    expect(pen('2000008')).toEqual([
      { id: '2000008_passive_3', value: 300, target: { boss: true } },
    ]);
    // Monad Iota S3 : 30 %, 100 % contre un boss (jamais les deux).
    expect(pen('2000111').filter((p) => p.skills?.[0] === 'S3')).toEqual([
      { id: '2000111_3_3', value: 300, skills: ['S3'], target: { boss: false } },
      { id: '2000111_3_4', value: 1000, skills: ['S3'], target: { boss: true } },
    ]);
  });
});

describe('launchPenOf — règles', () => {
  const row = (over: Row): Row => ({
    BuffID: 'x',
    Level: '1',
    Type: 'BT_STAT',
    StatType: 'ST_PIERCE_POWER_RATE',
    ApplyingType: 'OAT_ADD',
    TargetType: 'ME',
    BuffCreateType: 'SKILL_START',
    CreateRate: '1000',
    Value: '300',
    IsTypeOverlap: 'True',
    ...over,
  });
  const hero = { class: 'CCT_MAGE', element: 'CET_WATER' };
  const run = (over: Row, refs?: LaunchSkill[]) =>
    launchPenOf('x', 1, refs, hero, {
      buffs: new Map([['x', [row(over)]]]),
      groups: new Map(),
      effectName: (id) => `#${id}`,
    });

  it('écarte ce qui ne pèse pas sur le coup, et les attaques de soutien', () => {
    expect(run({ BuffCreateType: 'SKILL_FINISH' })).toEqual([]);
    expect(run({ Type: 'BT_STAT_PREMIUM', BuffCreateType: 'PASSIVE' })).toEqual([]);
    expect(run({ CallerSkillType: 'SKT_BACKUP_AERIAL' })).toEqual([]);
    expect(run({ TargetType: 'ENEMY_TEAM' })).toEqual([]);
  });

  it('les attaques qui portent le buff priment sur CallerSkillType', () => {
    expect(run({ CallerSkillType: 'SKT_ALL' }, ['S3', 'B2'])).toEqual([
      { id: 'x', value: 300, skills: ['S3', 'B2'] },
    ]);
  });

  it('condition sur l’élément du héros : tranchée ; condition inconnue : jette', () => {
    expect(run({ BuffConditionType: 'OWNER_ELEMENT', BuffConditionValue: '1' })).toEqual([
      { id: 'x', value: 300 },
    ]);
    expect(run({ BuffConditionType: 'OWNER_ELEMENT', BuffConditionValue: '2' })).toEqual([]);
    expect(() => run({ BuffConditionType: 'OWNER_FOO' })).toThrow(/OWNER_FOO/);
    expect(() => run({ CreateRate: '500' })).toThrow(/application/);
  });
});
