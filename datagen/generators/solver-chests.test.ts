/**
 * Tests de `chests.json` (contenu des coffres, suivi de progression de gear-solver) :
 *   1. cœurs purs en synthétique : les trois modes, l'or donné contre l'or tiré, les
 *      tirages en plus, la remontée d'un coffre à l'autre, les coffres omis ;
 *   2. invariants sur le fichier committé, dès sa promotion.
 * Tourne sans `.gamedata`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import solverEquipment from '../../data/generated/solver/equipment.json';
import solverItems from '../../data/generated/solver/items.json';
import { buildChests, type SolverChest } from './solver-chests';
import { rewardTables } from './solver-rewards';

const box = (ID: string, kind: string, MaterialValue = ID) => ({
  ID,
  ItemSubType: `ITS_BOX_TYPE_${kind}`,
  MaterialValue,
});
const line = (GroupID: string, Type: string, TypeID: string, n: string, max = n) => ({
  ID: `${GroupID}-${Type}-${TypeID}`,
  GroupID,
  Type,
  ...(TypeID ? { TypeID } : {}),
  MinCount: n,
  MaxCount: max,
});
const assetTypes = new Map([
  ['0', 'AT_GOLD'],
  ['2', 'AT_CRYSTAL_FREE'],
]);

function build(
  items: Record<string, string>[],
  rewards: Record<string, string>[],
  groups: Record<string, string>[],
  desc: Record<string, string> = {},
): { chests: Record<string, SolverChest>; warnings: string[] } {
  const warnings: string[] = [];
  const chests = buildChests({
    items,
    tables: rewardTables(rewards, groups, items),
    progressionIds: new Set(['20201', '20202']),
    assetTypes,
    desc: (it) => desc[it.ID] ?? null,
    warn: (l) => warnings.push(l),
  });
  return { chests, warnings };
}

describe('buildChests', () => {
  it('choice : une ligne au choix', () => {
    const { chests } = build(
      [box('1', 'CHOICE_ITEM')],
      [{ ID: '1', StaticGroupID: '10' }],
      [line('10', 'RIT_ITEM', '20201', '15'), line('10', 'RIT_ITEM', '20202', '10')],
    );
    expect(chests['1']).toEqual({
      mode: 'choice',
      items: [
        { id: '20201', min: 15, max: 15 },
        { id: '20202', min: 10, max: 10 },
      ],
    });
  });

  it('all : type RANDOM à groupes statiques (« 1, 2 » avec espaces), or et monnaies donnés', () => {
    const { chests } = build(
      [box('1', 'RANDOM')],
      [{ ID: '1', CreditMin: '100', CreditMax: '200', Crystal: '5', StaticGroupID: '10, 11' }],
      [
        line('10', 'RIT_ITEM', '20201', '1'),
        line('11', 'RIT_ASSET', '', '50'),
        line('11', 'RIT_TICKET', '', '15'),
      ],
    );
    expect(chests['1']).toEqual({
      mode: 'all',
      gold: { min: 150, max: 250 },
      items: [{ id: '20201', min: 1, max: 1 }],
      assets: [
        { type: 'AT_CRYSTAL_FREE', min: 5, max: 5 },
        { type: 'TICKET_STAMINA', min: 15, max: 15 },
      ],
    });
  });

  it('random : l’or de CreditMin est donné, une ligne d’or est une issue du tirage', () => {
    const { chests } = build(
      [box('1', 'RANDOM')],
      [{ ID: '1', CreditMin: '2000', CreditMax: '2000', RandomGroupID: '10' }],
      [line('10', 'RIT_ITEM', '20201', '1', '5'), line('10', 'RIT_ASSET', '', '15000')],
    );
    expect(chests['1']).toEqual({
      mode: 'random',
      gold: { min: 2000, max: 2000 },
      items: [{ id: '20201', min: 1, max: 5 }],
      assets: [{ type: 'AT_GOLD', min: 15000, max: 15000 }],
    });
  });

  it('draws : groupe statique et tirages à part, un par groupe', () => {
    const { chests } = build(
      [box('1', 'RANDOM')],
      [{ ID: '1', StaticGroupID: '10', RandomGroupID: '11,12' }],
      [
        line('10', 'RIT_ITEM', '20201', '1'),
        line('11', 'RIT_ITEM', '20202', '1'),
        line('12', 'RIT_ITEM', '999', '1'),
      ],
    );
    expect(chests['1']).toEqual({
      mode: 'all',
      items: [{ id: '20201', min: 1, max: 1 }],
      draws: [
        { items: [{ id: '20202', min: 1, max: 1 }] },
        { items: [{ id: '999', min: 1, max: 1 }] },
      ],
    });
  });

  it('retient un coffre de coffre, écarte ce qui ne mène à rien', () => {
    const { chests, warnings } = build(
      [box('3', 'RANDOM'), box('2', 'RANDOM'), box('1', 'CHOICE_ITEM'), box('4', 'RANDOM')],
      [
        { ID: '1', StaticGroupID: '10' },
        { ID: '2', StaticGroupID: '20' },
        { ID: '3', RandomGroupID: '30' },
        { ID: '4', StaticGroupID: '40' },
      ],
      [
        line('10', 'RIT_ITEM', '20201', '1'),
        line('20', 'RIT_ITEM', '1', '3'),
        line('30', 'RIT_ITEM', '2', '1'),
        line('40', 'RIT_ITEM', '999', '1'),
      ],
    );
    expect(Object.keys(chests)).toEqual(['1', '2', '3']);
    expect(chests['2'].items).toEqual([{ id: '1', min: 3, max: 3 }]);
    expect(warnings).toEqual([]);
  });

  it('omet avec un avertissement : ligne non portée, or que la description ne cite pas', () => {
    const { chests, warnings } = build(
      [box('1', 'RANDOM'), box('2', 'RANDOM'), box('3', 'RANDOM')],
      [
        { ID: '1', StaticGroupID: '10' },
        { ID: '2', CreditMin: '65000', CreditMax: '65000' },
        { ID: '3', CreditMin: '300000', CreditMax: '300000' },
      ],
      [line('10', 'RIT_ITEM', '20201', '1'), line('10', 'RIT_PIECE', '2000008', '10')],
      { '2': 'Obtain 20 of one of the five.', '3': 'Obtain 300,000 Gold.' },
    );
    expect(Object.keys(chests)).toEqual(['3']);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/coffre 1 omis.*RIT_PIECE 2000008/);
    expect(warnings[1]).toMatch(/coffre 2 omis.*65000/);
  });

  it('liste en un avertissement les coffres sans récompense en table', () => {
    const { chests, warnings } = build(
      [
        box('30348', 'RANDOM', ''),
        box('30347', 'RANDOM', 'None'),
        box('5', 'RANDOM'),
        box('6', 'RANDOM'),
        // coffre de héros : une récompense en table, que le contrat ne porte pas
        box('7', 'CHOICE_CHAR'),
      ],
      [{ ID: '5' }, { ID: '6', RandomGroupID: '60' }, { ID: '7', StaticGroupID: '70' }],
      [line('70', 'RIT_CHARACTER', '2000008', '1')],
      { '30347': 'Obtain 20 Steak Dish and 200,000 Gold.' },
    );
    expect(chests).toEqual({});
    expect(warnings).toEqual([
      '4 coffre(s) sans récompense en table, omis de chests.json : 5, 6, 30347, 30348',
    ]);
  });
});

const path = resolve('data/generated/solver/chests.json');
describe.runIf(existsSync(path))('chests.json — invariants (dès sa promotion)', () => {
  const chests = (): Record<string, SolverChest> =>
    JSON.parse(readFileSync(path, 'utf8')) as Record<string, SolverChest>;

  it('objets connus, quantités bien formées, jamais un coffre vide', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(chests())) {
      const parts = [c, ...(c.draws ?? [])];
      const lines = parts.flatMap((p) => [...p.items, ...(p.assets ?? [])]);
      if (!lines.length && !c.gold) bad.push(`${id} : vide`);
      if (c.draws && c.mode !== 'all') bad.push(`${id} : draws en ${c.mode}`);
      if (lines.some((l) => !(l.min > 0 && l.min <= l.max))) bad.push(`${id} : quantité`);
      for (const l of parts.flatMap((p) => p.items))
        if (!(l.id in solverItems) && !(l.id in solverEquipment)) bad.push(`${id} → ${l.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('témoins : sélection de cadeaux, coffre de coffres, coffre tiré', () => {
    const c = chests();
    expect(c['30206'].mode).toBe('choice');
    expect(c['30349'].mode).toBe('all');
    expect(c['30349'].items).toContainEqual({ id: '30254', min: 3, max: 3 });
    expect(c['30384'].mode).toBe('random');
  });
});
