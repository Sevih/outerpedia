/**
 * La règle « quelles stats pilotent les dégâts » sur les CAS QUI DIVERGEAIENT
 * entre damage-scaling et le solver (audit G11) — lignes recopiées des tables
 * du jeu, réduites aux colonnes lues. Une erreur ici passe tout le reste : le
 * calculateur demanderait une stat inutile, ou gear-solver en oublierait une.
 *
 * Tourne SANS `.gamedata` (tables fournies à la main).
 */
import { describe, expect, it } from 'vitest';
import type { BuffGroup } from './buff';
import { kitScaling, type KitScalingTables } from './kit-scaling';
import type { Row } from './tables';

/** Tables réduites : skill → CSV de buffs (un niveau), buffs → lignes, base → formes. */
function tables(
  skills: Record<string, string>,
  buffRows: Row[],
  groups: Record<string, BuffGroup> = {},
  forms: Record<string, Row[]> = {},
): KitScalingTables {
  const buffs = new Map<string, Row[]>();
  for (const b of buffRows) buffs.set(b.BuffID, [...(buffs.get(b.BuffID) ?? []), b]);
  return {
    levelsBySkill: new Map(
      Object.entries(skills).map(([SkillID, BuffID]) => [
        SkillID,
        [{ SkillID, SkillLevel: '1', BuffID }],
      ]),
    ),
    buffs,
    groups: new Map(Object.entries(groups)),
    formsByBase: new Map(Object.entries(forms)),
  };
}

const ownerStat = (BuffID: string, StatType: string, Value: string, rest: Row = {}): Row => ({
  BuffID,
  Level: '1',
  Type: 'BT_DMG_OWNER_STAT',
  TargetType: 'ME',
  StatType,
  Value,
  ...rest,
});

const BACKUP = { CallerSkillType: 'SKT_BACKUP_AERIAL,SKT_BACKUP_GROUND' };

describe('kitScaling — les quatre divergences de G11', () => {
  it('Leo : la DEF ne sert que son attaque de soutien (Skill_10)', () => {
    const t = tables({ '4210': '2000042_backup_1_1' }, [
      ownerStat('2000042_backup_1_1', 'ST_DEF', '200', BACKUP),
    ]);
    expect(kitScaling({ ID: '2000042', Skill_9: '4209', Skill_10: '4210' }, t)).toEqual({
      bonus: [],
    });
  });

  it('Sterope : le HP ne sert que ses attaques de soutien (Skill_9 et Skill_10)', () => {
    const t = tables({ '5709': '2000057_backup_1_1', '5710': '2000057_backup_1_1' }, [
      ownerStat('2000057_backup_1_1', 'ST_HP', '20', BACKUP),
    ]);
    expect(kitScaling({ ID: '2000057', Skill_9: '5709', Skill_10: '5710' }, t)).toEqual({
      bonus: [],
    });
  });

  it('Tamara : la SPD ne sert que ses attaques de soutien (Skill_9 et Skill_10)', () => {
    const t = tables({ '6009': '2000060_backup_1_1', '6010': '2000060_backup_1_1' }, [
      ownerStat('2000060_backup_1_1', 'ST_SPEED', '1500', BACKUP),
    ]);
    expect(kitScaling({ ID: '2000060', Skill_9: '6009', Skill_10: '6010' }, t)).toEqual({
      bonus: [],
    });
  });

  it("Kuro : le « gold rate » posé sur l'équipe est un compteur de stacks, pas une stat", () => {
    const t = tables({ '7902': '2000079_2_8,2000079_2_9' }, [
      ownerStat('2000079_2_8', 'ST_GET_GOLD_RATE', '1000', { TargetType: 'MY_TEAM' }),
      {
        BuffID: '2000079_2_9',
        Level: '1',
        Type: 'BT_STAT',
        TargetType: 'MY_TEAM',
        StatType: 'ST_GET_GOLD_RATE',
        Value: '100',
      },
    ]);
    expect(kitScaling({ ID: '2000079', Skill_2: '7902' }, t)).toEqual({ bonus: [] });
  });
});

describe('kitScaling — ce qui compte', () => {
  it('une stat lue par le kit principal reste, même si le soutien la lit aussi', () => {
    const t = tables({ '301': 'main_spd', '310': 'backup_spd' }, [
      ownerStat('main_spd', 'ST_SPEED', '500'),
      ownerStat('backup_spd', 'ST_SPEED', '1500', BACKUP),
    ]);
    // Le ratio est celui du kit principal, pas le plus fort du soutien.
    expect(kitScaling({ ID: 'X', Skill_1: '301', Skill_10: '310' }, t)).toEqual({
      bonus: [{ stat: 'ST_SPEED', ratio: 0.5 }],
    });
  });

  it('swap et bonus des passifs : transcendance (8), classe (22), core (23)', () => {
    const t = tables({ '8': 'trans_eff', '22': 'class_swap', '23': 'core_def' }, [
      ownerStat('trans_eff', 'ST_BUFF_CHANCE', '300'),
      {
        BuffID: 'class_swap',
        Level: '1',
        Type: 'BT_SWAP_STAT_ATTACK',
        TargetType: 'ME',
        StatType: 'ST_HP',
      },
      ownerStat('core_def', 'ST_DEF', '100'),
    ]);
    expect(kitScaling({ ID: 'X', Skill_8: '8', Skill_22: '22', Skill_23: '23' }, t)).toEqual({
      attackStat: 'ST_HP',
      bonus: [
        { stat: 'ST_BUFF_CHANCE', ratio: 0.3 },
        { stat: 'ST_DEF', ratio: 0.1 },
      ],
    });
  });

  it('ratio = le plus haut des niveaux du buff ; une valeur nulle ne compte pas', () => {
    const t = tables({ '1': 'grow,zero' }, [
      ownerStat('grow', 'ST_HP', '20'),
      ownerStat('grow', 'ST_HP', '40', { Level: '5' }),
      ownerStat('zero', 'ST_DEF', '0'),
    ]);
    expect(kitScaling({ ID: 'X', Skill_1: '1' }, t)).toEqual({
      bonus: [{ stat: 'ST_HP', ratio: 0.04 }],
    });
  });

  it("l'enfant d'un groupe BT_GROUP compte comme un buff posé directement", () => {
    const t = tables(
      { '2': 'grp' },
      [
        { BuffID: 'grp', Level: '1', Type: 'BT_GROUP', TargetType: 'ME', Value: 'G1' },
        ownerStat('kid', 'ST_SPEED', '250'),
      ],
      { G1: { kids: ['kid'], all: true } },
    );
    expect(kitScaling({ ID: 'X', Skill_2: '2' }, t)).toEqual({
      bonus: [{ stat: 'ST_SPEED', ratio: 0.25 }],
    });
  });
});

describe('kitScaling — formes de combat', () => {
  it('une forme qui pose BT_DMG_OWNER_STAT compte pour sa base (Demiurge Saeran)', () => {
    // 2000129 → 2000130 (ON_DIE) : la VIT ne vient que du kit de la forme.
    const t = tables(
      { '12901': 'base_dot', '13002': '2000130_2_3' },
      [
        { BuffID: 'base_dot', Level: '1', Type: 'BT_DOT_POISON', TargetType: 'ENEMY' },
        ownerStat('2000130_2_3', 'ST_SPEED', '2500'),
      ],
      {},
      { '2000129': [{ ID: '2000130', Skill_2: '13002' }] },
    );
    expect(kitScaling({ ID: '2000129', Skill_1: '12901' }, t)).toEqual({
      bonus: [{ stat: 'ST_SPEED', ratio: 2.5 }],
    });
  });

  it('union base + forme : même stat → le plus haut ratio, mêmes colonnes filtrées', () => {
    const t = tables(
      { '1': 'b_hp', '2': 'f_hp', '10': 'f_backup' },
      [
        ownerStat('b_hp', 'ST_HP', '20'),
        ownerStat('f_hp', 'ST_HP', '40'),
        ownerStat('f_backup', 'ST_DEF', '200', BACKUP),
      ],
      {},
      { X: [{ ID: 'XF', Skill_1: '2', Skill_10: '10' }] },
    );
    // Le soutien de la forme (Skill_10) reste hors du kit principal.
    expect(kitScaling({ ID: 'X', Skill_1: '1' }, t)).toEqual({
      bonus: [{ stat: 'ST_HP', ratio: 0.04 }],
    });
  });
});

describe('kitScaling — une entrée par buff', () => {
  it('Snow : trois buffs de même stat, chacun pour ses compétences', () => {
    const t = tables({ '1': 'a', '2': 'b', '3': 'c' }, [
      ownerStat('a', 'ST_SPEED', '1000', { CallerSkillType: 'SKT_FIRST' }),
      ownerStat('b', 'ST_SPEED', '1000', {
        CallerSkillType: 'SKT_SECOND,SKT_BURST_1,SKT_BURST_2,SKT_BURST_3',
      }),
      ownerStat('c', 'ST_SPEED', '1000', { CallerSkillType: 'SKT_ULTIMATE' }),
    ]);
    expect(kitScaling({ ID: 'X', Skill_1: '1', Skill_2: '2', Skill_3: '3' }, t).bonus).toEqual([
      { stat: 'ST_SPEED', ratio: 1, skills: ['S1'] },
      { stat: 'ST_SPEED', ratio: 1, skills: ['S2', 'burst'] },
      { stat: 'ST_SPEED', ratio: 1, skills: ['S3'] },
    ]);
  });

  it('Nella : deux buffs actifs ensemble, chacun à partir de son niveau de Skill_8', () => {
    const t = tables({}, [
      ownerStat('dmg_1', 'ST_BUFF_CHANCE', '1200'),
      ownerStat('dmg_2', 'ST_BUFF_CHANCE', '1200'),
    ]);
    t.levelsBySkill.set('9108', [
      { SkillID: '9108', SkillLevel: '1', BuffID: '' },
      { SkillID: '9108', SkillLevel: '2', BuffID: 'dmg_1' },
      { SkillID: '9108', SkillLevel: '3', BuffID: 'dmg_1,dmg_2' },
    ]);
    expect(kitScaling({ ID: '2000091', Skill_8: '9108' }, t).bonus).toEqual([
      { stat: 'ST_BUFF_CHANCE', ratio: 1.2, from: { col: 'Skill_8', level: 2 } },
      { stat: 'ST_BUFF_CHANCE', ratio: 1.2, from: { col: 'Skill_8', level: 3 } },
    ]);
  });

  it('un buff du kit principal réservé au soutien ne compte pas', () => {
    const t = tables({ '1': 'a' }, [ownerStat('a', 'ST_HP', '20', BACKUP)]);
    expect(kitScaling({ ID: 'X', Skill_1: '1' }, t).bonus).toEqual([]);
  });
});
