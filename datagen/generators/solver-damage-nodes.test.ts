/**
 * `damage-nodes.json` et `characters.json` › `trust` contre le MOTEUR du
 * calculateur du site : ce que gear-solver lira doit donner le même taux de dégâts
 * (`resolveQuirkPassives`) et les mêmes plats d'affinité (`trustBuffs`).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import buffsData from '../../data/generated/damage/buffs.json';
import charactersData from '../../data/generated/damage/characters.json';
import growthData from '../../data/generated/damage/growth.json';
import { findBuffAdditionalDamage } from '../../src/lib/damage/aggregate';
import { resolveQuirkPassives } from '../../src/lib/damage/gear';
import { trustBuffs, type DamageData } from '../../src/lib/damage/inputs';
import { Element } from '../../src/lib/damage/types';
import type { DamageAwakeningNode } from '../damage/growth';
import { STAT_KEYS } from '../lib/stat-keys';
import type { Row } from '../lib/tables';
import { damageNodeOf, type DamageNode, type DamageNodesFile } from './solver-damage-nodes';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
} as unknown as DamageData;

// Le build local tient lieu de fichier committé jusqu'à la promotion.
const load = <T>(name: string, ready: (v: T) => boolean): T | undefined =>
  ['data/generated/solver', 'data/extracted/solver']
    .map((dir) => resolve(dir, name))
    .filter((p) => existsSync(p))
    .map((p) => JSON.parse(readFileSync(p, 'utf8')) as T)
    .find(ready);

type Hero = { trust?: { stat: string; steps: [number, number][] } };
const nodes = load<DamageNodesFile>('damage-nodes.json', () => true);
const heroes = load<Record<string, Hero>>('characters.json', (all) =>
  Object.values(all).some((h) => h.trust),
);

/** Feu > Terre > Eau > Feu ; Lumière et Ténèbres se dominent l'une l'autre. */
const BEATS: Record<string, string> = {
  CET_FIRE: 'CET_EARTH',
  CET_EARTH: 'CET_WATER',
  CET_WATER: 'CET_FIRE',
  CET_LIGHT: 'CET_DARK',
  CET_DARK: 'CET_LIGHT',
};
const ELEMENTS = Object.entries(Element).map(([name, value]) => ({
  key: `CET_${name.toUpperCase()}`,
  value,
}));

describe.skipIf(!nodes)('damage-nodes.json — parité avec le calculateur', () => {
  it('geas : même taux que le moteur, par élément, classe, boss et Break', () => {
    const bad: string[] = [];
    let seen = 0;
    const read = (
      n: DamageNode | undefined,
      level: number,
      c: { element: string; class: string },
      t: { element: string; boss: boolean; broken: boolean },
    ): number => {
      if (!n) return 0;
      if (n.hero?.element && n.hero.element !== c.element) return 0;
      if (n.hero?.class && n.hero.class !== c.class) return 0;
      if (n.when === 'advantage' && BEATS[c.element] !== t.element) return 0;
      if (n.when === 'boss' && !t.boss) return 0;
      if (n.when === 'break' && !t.broken) return 0;
      return n.values[level - 1];
    };
    for (const node of data.growth.awakening)
      for (const { level } of node.levels)
        for (const own of ELEMENTS)
          for (const cls of ['CCT_MAGE', 'CCT_ATTACKER'])
            for (const foe of ELEMENTS)
              for (const boss of [true, false])
                for (const broken of [true, false]) {
                  const info = resolveQuirkPassives(
                    { [node.id]: level },
                    data.growth.awakening,
                    { element: own.value, class: cls },
                    data.buffs,
                    foe.value,
                    undefined,
                    { isBoss: boss },
                  );
                  // Un S1 : les bonus réservés aux chaînes n'y comptent pas.
                  const active = info.entries
                    .filter((e) => e.active && e.side === 'attacker')
                    .filter((e) => !e.callers || e.callers.includes('SKT_FIRST'))
                    .map((e) => e.buff);
                  const want = findBuffAdditionalDamage(active, {
                    targetIsBoss: boss,
                    targetIsBreak: broken,
                  } as Parameters<typeof findBuffAdditionalDamage>[1]);
                  const got = read(
                    nodes!.geas[node.id],
                    level,
                    { element: own.key, class: cls },
                    { element: foe.key, boss, broken },
                  );
                  if (want) seen++;
                  if (got !== want)
                    bad.push(
                      `${node.id} niv. ${level} ${own.key} ${cls} → ${foe.key} boss=${boss} break=${broken} : fichier ${got}, moteur ${want}`,
                    );
                }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(seen).toBeGreaterThan(1000);
  });

  it('aucun nœud déjà sur la fiche : geasByNode et personal-gift.json portent les autres', () => {
    const gift = load<{ byNode: object }>('personal-gift.json', () => true)!.byNode;
    expect(Object.keys(nodes!.personalGift).filter((id) => id in gift)).toEqual([]);
    const all = load<Record<string, { ingredients: { geasByNode?: object } }>>(
      'characters.json',
      () => true,
    )!;
    const onSheet = new Set(
      Object.values(all).flatMap((h) => Object.keys(h.ingredients.geasByNode ?? {})),
    );
    expect(onSheet.size).toBeGreaterThan(0);
    expect(Object.keys(nodes!.geas).filter((id) => onSheet.has(id))).toEqual([]);
  });

  // Demande de gear-solver (21/12/2026) : « par buff de l'équipe » de H. Dianne compte
  // l'Effectiveness que ces nœuds posent au lancement (mesuré par le site, nœud 53).
  it.skipIf(!nodes?.launch)('launch : les sept nœuds qui posent un buff au lancement', () => {
    const normal = (element: string) => ({
      buff: 'Awakening_Element_Normal_ACCURACY',
      hero: { element },
      when: 'advantage',
    });
    const darkLight = (element: string) => ({
      buff: 'Awakening_Element_Dark_Light_ACCURACY',
      hero: { element },
    });
    expect(nodes!.launch).toEqual({
      '12': normal('CET_EARTH'),
      '31': normal('CET_WATER'),
      '53': normal('CET_FIRE'),
      '67': darkLight('CET_LIGHT'),
      '69': darkLight('CET_LIGHT'),
      '87': darkLight('CET_DARK'),
      '93': darkLight('CET_DARK'),
    });
  });

  it('Personal Gift : les deux nœuds mesurés en jeu le 20/12/2026', () => {
    expect(nodes!.personalGift).toEqual({
      '1003': { values: [150, 300, 450, 600, 750], when: 'advantage' },
      '1004': { values: [150, 300, 450, 600, 750], when: 'break' },
    });
  });
});

describe.skipIf(!heroes)('characters.json › trust — parité avec le calculateur', () => {
  it('même plat que le moteur à chaque palier, et juste avant', () => {
    let seen = 0;
    for (const [id, char] of Object.entries(data.characters.characters)) {
      const trust = heroes![id]?.trust;
      expect(!!trust, id).toBe(!!char.trust?.length);
      for (const level of [0, 19, 20, 59, 60, 100]) {
        const buffs = trustBuffs(level, char, data.buffs);
        const want = buffs.reduce((sum, b) => sum + (b.value ?? 0), 0);
        const steps = trust?.steps.filter(([l]) => l <= level) ?? [];
        expect(
          steps.reduce((sum, [, v]) => sum + v, 0),
          `${id} affinité ${level}`,
        ).toBe(want);
        for (const b of buffs) expect(STAT_KEYS[b.stat!].OAT_ADD, id).toBe(trust!.stat);
        if (want) seen++;
      }
    }
    expect(seen).toBeGreaterThan(400);
    // Caren : + 200 de DEF à 100 d'affinité (mesuré en combat).
    expect(heroes!['2000089'].trust).toMatchObject({ stat: 'def' });
  });
});

describe('damageNodeOf — règles', () => {
  const node = (over: Partial<DamageAwakeningNode> = {}): DamageAwakeningNode => ({
    id: '1',
    groupId: '1',
    groupType: 'PVE',
    nodeType: 'ANT_NORMAL',
    applyType: 'AAT_NONE',
    applyTypeValue: 0,
    requireMainNodeId: '0',
    requireMainNodeLevel: 0,
    levels: [{ level: 1, optionType: 'IOT_BUFF', buffId: 'x' }],
    ...over,
  });
  const run = (row: Row, over?: Partial<DamageAwakeningNode>) =>
    damageNodeOf(
      node(over),
      new Map([
        [
          'x',
          [
            {
              BuffID: 'x',
              Level: '1',
              Type: 'BT_DMG',
              TargetType: 'ME',
              CallerSkillType: 'SKT_ALL',
              Value: '50',
              ...row,
            },
          ],
        ],
      ]),
    );

  it('écarte ce qui n’ajoute rien aux attaques servies', () => {
    expect(run({})).toEqual({ values: [50] });
    expect(run({ Type: 'BT_DMG_REDUCE' })).toBeUndefined();
    expect(run({ CallerSkillType: 'SKT_STRIKE_AERIAL,SKT_STRIKE_GROUND' })).toBeUndefined();
    expect(run({}, { groupType: 'ADVENTURE_LICENSE' })).toBeUndefined();
  });

  it('jette sur une condition, une portée ou une attaque non prévues', () => {
    expect(() => run({ BuffConditionType: 'TARGET_ELEMENT' })).toThrow(/condition TARGET_ELEMENT/);
    expect(() => run({}, { applyType: 'AAT_SUBCLASS', applyTypeValue: 1 })).toThrow(/portée/);
    expect(() => run({ CallerSkillType: 'SKT_FIRST' })).toThrow(/attaques non prévus/);
  });
});
