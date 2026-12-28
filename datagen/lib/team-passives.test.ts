/**
 * Passifs d'équipe : règles de lecture sur des lignes recopiées des tables,
 * réduites aux colonnes lues (tourne SANS `.gamedata`), puis invariants du
 * contrat committé dès la promotion du champ.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Row } from './tables';
import { replacementKey, teamEffectOf, teamPassiveReader, type TeamPassive } from './team-passives';

const buff = (BuffID: string, rest: Row): Row => ({
  BuffID,
  Level: '1',
  Type: 'BT_STAT_PREMIUM',
  TargetType: 'MY_TEAM',
  ApplyingType: 'OAT_RATE',
  CallerSkillType: 'SKT_ALL',
  BuffCreateType: 'PASSIVE',
  BuffConditionType: 'NONE',
  ...rest,
});

/** Skill_8 à quatre niveaux, paliers 3, 4, 6 et 9 étoiles. */
const STARS: Record<number, number> = { 1: 3, 2: 4, 3: 6, 4: 9 };

function read(o: {
  c?: Row;
  skill?: Record<string, string[]>;
  ee?: Row[];
  buffs: Row[];
}): TeamPassive[] {
  const buffs = new Map<string, Row[]>();
  for (const b of o.buffs) buffs.set(b.BuffID, [...(buffs.get(b.BuffID) ?? []), b]);
  const cols = Object.keys(o.skill ?? {});
  return teamPassiveReader({
    buffs,
    groups: new Map(),
    levelsBySkill: new Map(
      cols.map((col) => [
        col,
        o.skill![col].map((BuffID, i) => ({ SkillID: col, SkillLevel: String(i + 1), BuffID })),
      ]),
    ),
    items: [
      {
        ID: 'E',
        ItemSubType: 'ITS_EQUIP_EXCLUSIVE',
        CharacterLimit: 'X',
        UniqueOptionID: (o.ee ?? []).map((r) => r.ID).join(','),
      },
    ],
    options: o.ee ?? [],
  })(
    { ID: 'X', ...Object.fromEntries(cols.map((col) => [col, col])) },
    (level) => STARS[level],
    (level) => level * 2 + 1,
  );
}

describe('teamPassiveReader', () => {
  it('Resonance Hanbyul Lee : RES en points et en taux se cumulent, le taux monte de palier', () => {
    const res = { StatType: 'ST_BUFF_RESIST' };
    const out = read({
      skill: { Skill_8: ['', 'team', 'team,flat', 'up,flat'] },
      buffs: [
        buff('team', { ...res, Value: '30' }),
        buff('up', { ...res, Value: '60' }),
        buff('flat', { ...res, Value: '150', ApplyingType: 'OAT_ADD' }),
      ],
    });
    const common = { from: 'transcend', effect: 'res', to: 'team', inSheet: true };
    expect(out).toEqual([
      { ...common, minStars: 4, ap: 'rate', value: 30 },
      { ...common, minStars: 6, ap: 'add', value: 150 },
      { ...common, minStars: 9, ap: 'rate', value: 60 },
    ]);
  });

  it('Ritri : le niveau du buff suit celui de la compétence', () => {
    const lv = (Level: string, Value: string): Row =>
      buff('s2', { Type: 'BT_DMG_REDUCE', StatType: 'ST_NONE', Level, Value });
    const out = read({
      skill: { Skill_2: ['s2', 's2', 's2'] },
      buffs: [lv('1', '25'), lv('3', '50')],
    });
    const common = { from: 'skill', skill: 'S2', effect: 'dmg_taken', ap: 'rate', to: 'team' };
    expect(out).toEqual([
      { ...common, value: 25 },
      { ...common, level: 3, value: 50 },
    ]);
  });

  it('Core Fusion Veronica : palier en niveau de fusion', () => {
    const out = read({
      skill: { Skill_23: ['', 'core'] },
      buffs: [
        buff('core', {
          Type: 'BT_DMG',
          Value: '500',
          BuffConditionType: 'OWNER_HAS_BUFF',
          BuffConditionValue: '6',
        }),
      ],
    });
    expect(out).toEqual([
      {
        from: 'skill',
        skill: 'fusion',
        level: 5,
        effect: 'dmg',
        ap: 'rate',
        value: 500,
        to: 'team',
        when: 'owner_def_up',
      },
    ]);
  });

  it("EE : le +10 remplace (Bryn) ou s'ajoute (Liselotte)", () => {
    const opt = (ID: string, Level: string, BuffID: string, IsAdd: string): Row => ({
      ID,
      Level,
      BuffID,
      IsAdd,
      OptionType: 'IOT_BUFF',
    });
    const barrier = { BuffConditionType: 'OWNER_HAS_BUFF', BuffConditionValue: '29' };
    const bryn = read({
      ee: [opt('1', '1', 'a', 'False'), opt('2', '10', 'b', 'False')],
      buffs: [
        buff('a', { Type: 'BT_DMG', Value: '300', ...barrier }),
        buff('b', { Type: 'BT_DMG', Value: '600', ...barrier }),
      ],
    });
    expect(bryn.map((p) => [p.eeLevel, p.value, p.when])).toEqual([
      [0, 300, 'owner_barrier'],
      [10, 600, 'owner_barrier'],
    ]);
    const liselotte = read({
      ee: [opt('1', '1', 'a', 'False'), opt('2', '10', 'b', 'True')],
      buffs: [
        buff('a', { Type: 'BT_DMG_REDUCE', Value: '300', ...barrier }),
        buff('b', { Type: 'BT_DMG', Value: '300', ...barrier }),
      ],
    });
    expect(liselotte.map((p) => [p.eeLevel, p.effect])).toEqual([
      [0, 'dmg_taken'],
      [10, 'dmg'],
    ]);
  });

  it('jette quand un palier perd un effet, ou en porte deux de même clé', () => {
    const atk = { StatType: 'ST_ATK', Value: '100' };
    const buffs = [buff('a', atk), buff('b', { ...atk, Value: '200' })];
    expect(() => read({ skill: { Skill_8: ['a', ''] }, buffs })).toThrow(/perdu à 2/);
    expect(() => read({ skill: { Skill_8: ['a,b'] }, buffs })).toThrow(/deux lignes/);
  });
});

describe('teamEffectOf', () => {
  it('receveurs, fiche du porteur, mort du porteur', () => {
    const eris = buff('eris', {
      StatType: 'ST_CRITICAL_DMG_RATE',
      ApplyingType: 'OAT_ADD',
      Value: '500',
      TargetType: 'MY_TEAM_WITHOUT_ME',
      BuffCreateType: 'PASSIVE2',
      BuffConditionType: 'OWNER_CLASS',
      BuffConditionValue: '2',
    });
    expect(teamEffectOf(eris)).toEqual({
      effect: 'chd',
      ap: 'add',
      value: 500,
      to: 'others',
      class: 'CCT_ATTACKER',
    });
    // Kappa : élément 0 (Terre) omis par la table.
    const kappa = buff('kappa', {
      Type: 'BT_DMG',
      Value: '300',
      BuffConditionType: 'OWNER_ELEMENT',
    });
    expect(teamEffectOf(kappa)?.element).toBe('CET_EARTH');
    const eliza = buff('eliza', {
      Type: 'BT_STAT',
      StatType: 'ST_DMG_REDUCE_RATE',
      ApplyingType: 'OAT_ADD',
      Value: '300',
      RemoveOnCasterDie: 'True',
    });
    expect(teamEffectOf(eliza)).toEqual({
      effect: 'dmg_red',
      ap: 'add',
      value: 300,
      to: 'team',
      endsOnDeath: true,
    });
  });

  it('Ember : dégâts par débuff de la cible, distincts d’un `dmg` simple', () => {
    const ember = buff('ember', { Type: 'BT_DMG_TARGET_DEBUFF', StatType: 'ST_NONE', Value: '50' });
    const effect = { effect: 'dmg', ap: 'rate', value: 50, to: 'team', per: 'target_debuffs' };
    expect(teamEffectOf(ember)).toEqual(effect);
    expect(
      read({
        skill: { Skill_2: ['ember,plain', 'ember,plain'] },
        buffs: [ember, buff('plain', { Type: 'BT_DMG', Value: '100' })],
      }),
    ).toEqual([
      { from: 'skill', skill: 'S2', ...effect },
      { from: 'skill', skill: 'S2', effect: 'dmg', ap: 'rate', value: 100, to: 'team' },
    ]);
  });

  it('écarte les buffs posés par une action et les types exclus, jette sur un inconnu', () => {
    expect(teamEffectOf(buff('a', { BuffCreateType: 'SKILL_FINISH', Value: '1' }))).toBeUndefined();
    expect(teamEffectOf(buff('a', { TargetType: 'ME', Value: '1' }))).toBeUndefined();
    expect(teamEffectOf(buff('a', { Type: 'BT_WG_DMG', Value: '500' }))).toBeUndefined();
    expect(() => teamEffectOf(buff('a', { Type: 'BT_NEW', Value: '1' }))).toThrow(/non prévu/);
    expect(() =>
      teamEffectOf(buff('a', { Type: 'BT_DMG', Value: '1', BuffConditionType: 'NEW' })),
    ).toThrow(/condition NEW/);
  });
});

type Characters = Record<
  string,
  { ingredients: { transcendByStar: Record<string, unknown> }; teamPassives?: TeamPassive[] }
>;
const committed = JSON.parse(
  readFileSync(resolve('data/generated/solver/characters.json'), 'utf8'),
) as Characters;
const all = Object.entries(committed).flatMap(([id, c]) =>
  (c.teamPassives ?? []).map((p) => ({ id, p, c })),
);

// Dès la promotion du champ (geste de sevih).
describe.skipIf(!all.length)('characters.json › teamPassives', () => {
  it('paliers connus, fiche jamais avec « others », clés uniques par palier', () => {
    const seen = new Set<string>();
    for (const { id, p, c } of all) {
      if (p.minStars) expect(Object.keys(c.ingredients.transcendByStar)).toContain(`${p.minStars}`);
      if (p.inSheet) expect(p.to, id).toBe('team');
      const tier = p.minStars ?? p.level ?? p.eeLevel ?? 0;
      const key = [id, p.from, p.skill, replacementKey(p), tier].join('|');
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });
});
