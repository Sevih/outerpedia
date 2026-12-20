/**
 * Scalings de dégâts portés par l'EE : lignes recopiées des tables du jeu,
 * réduites aux colonnes lues. Tourne SANS `.gamedata`.
 */
import { describe, expect, it } from 'vitest';
import { eeScalings } from './ee-scaling';
import { skillsOfCaller } from './kit-scaling';
import type { Row } from './tables';

const ee = (id: string, buffs: string, upgrade?: string): { item: Row; options: Row[] } => ({
  item: {
    ID: id,
    ItemSubType: 'ITS_EQUIP_EXCLUSIVE',
    CharacterLimit: id,
    UniqueOptionID: `${id},1${id}`,
  },
  options: [
    { ID: id, GroupID: id, Level: '1', OptionType: 'IOT_BUFF', BuffID: buffs },
    upgrade
      ? { ID: `1${id}`, GroupID: id, Level: '10', OptionType: 'IOT_BUFF', BuffID: upgrade }
      : { ID: `1${id}`, GroupID: id, Level: '10', OptionType: 'IOT_STAT' },
  ],
});

const buff = (
  BuffID: string,
  Type: string,
  StatType: string,
  Value: string,
  rest: Row = {},
): Row => ({
  BuffID,
  Level: '1',
  Type,
  TargetType: 'ME',
  StatType,
  Value,
  CallerSkillType: 'SKT_ALL',
  ...rest,
});

function run(defs: { item: Row; options: Row[] }[], rows: Row[]) {
  const buffs = new Map<string, Row[]>();
  for (const b of rows) buffs.set(b.BuffID, [...(buffs.get(b.BuffID) ?? []), b]);
  return eeScalings({
    items: defs.map((d) => d.item),
    options: defs.flatMap((d) => d.options),
    buffs,
    groups: new Map(),
  });
}

describe('eeScalings', () => {
  it('Tamamo-no-Mae : EFF × 1,2 dès +0', () => {
    const out = run(
      [ee('2000086', 'BID_CEQUIP_2000086', 'BID_CEQUIP_2000086_ADD')],
      [
        buff('BID_CEQUIP_2000086', 'BT_DMG_OWNER_STAT', 'ST_BUFF_CHANCE', '1200'),
        buff('BID_CEQUIP_2000086_ADD', 'BT_SEALED', 'ST_NONE', '', { TargetType: 'ENEMY_TEAM' }),
      ],
    );
    expect(out.get('2000086')).toEqual([{ stat: 'ST_BUFF_CHANCE', ratio: 1.2, levelThreshold: 1 }]);
  });

  it('Cindy : SPD × 1,5 à +10, ultime et bursts seulement', () => {
    const out = run(
      [ee('2000031', 'BID_CEQUIP_2000031', 'BID_CEQUIP_2000031_ADD')],
      [
        buff('BID_CEQUIP_2000031', 'BT_ACTION_GAUGE', 'ST_NONE', '150'),
        buff('BID_CEQUIP_2000031_ADD', 'BT_DMG_OWNER_STAT', 'ST_SPEED', '1500', {
          CallerSkillType: 'SKT_ULTIMATE,SKT_BURST_1,SKT_BURST_2,SKT_BURST_3',
        }),
      ],
    );
    expect(out.get('2000031')).toEqual([
      { stat: 'ST_SPEED', ratio: 1.5, levelThreshold: 10, skills: ['S3', 'burst'] },
    ]);
  });

  it('Fatal : CASTER_STAT posé sur soi = sa propre SPD ; TARGET_STAT lit la cible, écarté', () => {
    const out = run(
      [ee('2000078', 'BID_CEQUIP_2000078,BID_CEQUIP_2000078_1')],
      [
        buff('BID_CEQUIP_2000078', 'BT_DMG_CASTER_STAT', 'ST_SPEED', '500'),
        buff('BID_CEQUIP_2000078_1', 'BT_DMG_TARGET_STAT', 'ST_SPEED', '500'),
      ],
    );
    expect(out.get('2000078')).toEqual([{ stat: 'ST_SPEED', ratio: 0.5, levelThreshold: 1 }]);
  });

  it('Eliza : le buff `_old`, référencé par aucune option, ne compte pas', () => {
    const out = run(
      [ee('2000035', 'BID_CEQUIP_2000035')],
      [
        buff('BID_CEQUIP_2000035', 'BT_DOT_BLEED', 'ST_ATK', '755', { TargetType: 'ENEMY_TEAM' }),
        buff('BID_CEQUIP_2000035_old', 'BT_DMG_OWNER_STAT', 'ST_SPEED', '1500'),
      ],
    );
    expect(out.size).toBe(0);
  });

  it('une stat donnée aux alliés (hors ME) ne compte pas ; deux buffs restent deux entrées', () => {
    const out = run(
      [ee('X', 'ally,a,b')],
      [
        buff('ally', 'BT_DMG_CASTER_STAT', 'ST_DEF', '50', { TargetType: 'MY_TEAM_WITHOUT_ME' }),
        buff('a', 'BT_DMG_OWNER_STAT', 'ST_HP', '20'),
        buff('b', 'BT_DMG_OWNER_STAT', 'ST_HP', '30'),
      ],
    );
    expect(out.get('X')?.map((s) => s.ratio)).toEqual([0.02, 0.03]);
  });

  it('un buff à plusieurs niveaux jette', () => {
    const b = buff('a', 'BT_DMG_OWNER_STAT', 'ST_HP', '20');
    expect(() => run([ee('X', 'a')], [b, { ...b, Level: '2' }])).toThrow(/2 niveaux/);
  });
});

describe('skillsOfCaller', () => {
  it('toutes les compétences = absent ; soutien ou chaîne seuls = aucune', () => {
    expect(skillsOfCaller('SKT_ALL')).toBeUndefined();
    expect(skillsOfCaller(undefined)).toBeUndefined();
    expect(
      skillsOfCaller('SKT_FIRST,SKT_SECOND,SKT_ULTIMATE,SKT_BURST_1,SKT_BURST_2,SKT_BURST_3'),
    ).toBeUndefined();
    expect(skillsOfCaller('SKT_BACKUP_AERIAL,SKT_BACKUP_GROUND')).toEqual([]);
  });

  it('une partie des bursts seulement jette', () => {
    expect(() => skillsOfCaller('SKT_FIRST,SKT_BURST_3')).toThrow(/bursts/);
  });
});
