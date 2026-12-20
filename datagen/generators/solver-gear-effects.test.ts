/**
 * `gear-effects.json` : contre le calculateur du site (`resolveGearPassives`) pour
 * l'ensemble des buffs retenus, et sur des entrées témoins.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import buffsData from '../../data/generated/damage/buffs.json';
import equipmentData from '../../data/generated/damage/equipment.json';
import { resolveGearPassives } from '../../src/lib/damage/gear';
import type { DamageData } from '../../src/lib/damage/inputs';
import { Element } from '../../src/lib/damage/types';
import type { Row } from '../lib/tables';
import { gearEffectOf, type GearEffectEntry } from './solver-gear-effects';

const load = (path: string): Record<string, GearEffectEntry[]> | undefined =>
  existsSync(resolve(path)) ? JSON.parse(readFileSync(resolve(path), 'utf8')) : undefined;
// Le build local tient lieu de fichier committé jusqu'à la promotion.
const effects =
  load('data/generated/solver/gear-effects.json') ??
  load('data/extracted/solver/gear-effects.json');

/** Vus par le calculateur, écartés ici exprès (en-tête de solver-gear-effects.ts). */
const LEFT_OUT = new Set([
  // Réduction de dégâts subis et Counterattack du porteur (Phantasm Necrosis).
  'BID_ITEM_UO_WEAPON_21_2',
  'BID_ITEM_UO_WEAPON_21_3',
  // Baisse d'ATK ou de dégâts critiques de l'ennemi : sans effet sur un coup du porteur.
  'BID_EVENTITEM_UO_WEAPON_08',
  'BID_ITEM_UO_ACC_18',
  'BID_ITEM_UO_ACC_22',
  // Stealth et Resilience.
  'BID_IRREGULAR_UO_WEAPON_5',
  'BID_IRREGULAR_UO_WEAPON_9',
  // Counterattack, PvP.
  'BID_IRREGULAR_UO_WEAPON_7',
  'BID_ITEM_UO_ACC_20',
  // Texte et buff disent deux stats différentes (`TEXT_MISMATCH`).
  'BID_EVENTITEM_UO_ACC_12',
  'BID_EVENTITEM_UO_ACC_13',
  'BID_FESTIVAL_UO_ACC_1',
]);

describe.skipIf(!effects)('gear-effects.json', () => {
  const all = Object.values(effects ?? {}).flat();

  it('mêmes buffs que le calculateur du site, moins ceux écartés exprès', () => {
    const eq = equipmentData as unknown as NonNullable<DamageData['equipment']>;
    const groups = new Set<string>();
    for (const p of Object.values(equipmentData.pieces))
      if (p.subType === 'ITS_EQUIP_WEAPON' || p.subType === 'ITS_EQUIP_ACCESSORY')
        for (const g of p.uniqueOptionGroups) groups.add(g);
    const site = new Set<string>();
    for (const g of groups) {
      const r = resolveGearPassives(
        '0',
        { weapon: { groups: [g], tier: 4 } },
        eq,
        buffsData as unknown as DamageData['buffs'],
        Element.Fire,
        Element.Water,
        new Set(),
      );
      for (const e of [...r.entries, ...r.dynamic, ...r.unresolved]) site.add(e.buffId);
    }
    const mine = new Set(all.map((e) => e.buff));
    expect([...site].filter((b) => !mine.has(b) && !LEFT_OUT.has(b))).toEqual([]);
    expect([...mine].filter((b) => !site.has(b))).toEqual([]);
    expect([...LEFT_OUT].filter((b) => mine.has(b) || !site.has(b))).toEqual([]);
  });

  it('entrées témoins', () => {
    expect(effects!['1001']).toEqual([
      {
        buff: 'BID_ITEM_UO_WEAPON_01',
        effect: 'dmg',
        apply: 'rate',
        values: [10, 12, 15, 17, 20],
        range: 'single',
        scale: { of: 'target', stat: 'hp', cap: 1000 },
      },
    ]);
    expect(effects!['2029']).toEqual([
      {
        buff: 'BID_IRREGULAR_UO_ACC_01',
        effect: 'dmg_red',
        apply: 'add',
        values: [-300, -350, -400, -450, -500],
        to: 'target',
      },
    ]);
    expect(effects!['2025']?.[0]).toMatchObject({ to: 'others', target: { boss: true } });
    expect(effects!['1016']?.[0].state).toEqual({ en: 'Attacker HP above 70%' });
    expect(effects!['2008']?.map((e) => [e.effect, e.trigger, e.tooltipId])).toEqual([
      ['chc', 'battle_start', 11],
      ['eff', 'battle_start', 9],
    ]);
    // Counterattack : la seule entrée de 1034 l'est, l'effet disparaît.
    expect(effects!['1034']).toBeUndefined();
  });

  it('cinq niveaux partout, chances et temps de recharge aussi', () => {
    for (const e of all) {
      expect(e.values, e.buff).toHaveLength(5);
      if (e.chances) expect(e.chances, e.buff).toHaveLength(5);
      if (e.cooldowns) expect(e.cooldowns, e.buff).toHaveLength(5);
    }
  });
});

describe('gearEffectOf — règles', () => {
  const run = (over: Row) =>
    gearEffectOf('x', {
      buffs: new Map([
        [
          'x',
          [1, 2, 3, 4, 5].map((l) => ({
            BuffID: 'x',
            Level: String(l),
            Type: 'BT_DMG',
            ApplyingType: 'OAT_RATE',
            TargetType: 'ME',
            BuffCreateType: 'PASSIVE',
            CreateRate: '1000',
            Value: String(100 * l),
            ...over,
          })),
        ],
      ]),
      groups: new Map(),
      effectName: (id) => `#${id}`,
      tooltipGroups: new Map(),
    });

  it('un type inconnu jette ; un type sans effet sur le coup est écarté', () => {
    expect(() => run({ Type: 'BT_FOO' })).toThrow(/BT_FOO/);
    expect(run({ Type: 'BT_HEAL_BASED_TARGET' })).toBeNull();
    expect(run({ BuffConditionType: 'OWNER_RUN_COUNTER' })).toBeNull();
  });

  it('une forme qui change d’un niveau à l’autre jette', () => {
    expect(() =>
      gearEffectOf('x', {
        buffs: new Map([
          [
            'x',
            [1, 2, 3, 4, 5].map((l) => ({
              BuffID: 'x',
              Level: String(l),
              Type: 'BT_DMG',
              ApplyingType: 'OAT_RATE',
              TargetType: l === 5 ? 'MY_TEAM' : 'ME',
              BuffCreateType: 'PASSIVE',
              CreateRate: '1000',
              Value: '100',
            })),
          ],
        ]),
        groups: new Map(),
        effectName: (id) => `#${id}`,
        tooltipGroups: new Map(),
      }),
    ).toThrow(/forme différente/);
  });
});
