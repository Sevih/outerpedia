import { describe, expect, it } from 'vitest';
import {
  buffRowAtLevel,
  buffValuesAt,
  fillPlaceholders,
  isStatSheetBuff,
  resolveSkillPlaceholders,
  setBuffId,
  skillBuffVars,
  isGroupType,
} from './buff';
import type { Row } from './tables';

// Buff per-mille (OAT_RATE) : Value 10 (lv1) → 20 (lv5), CreateRate 1000, 1 tour
const rateBuff: Row[] = [
  {
    BuffID: 'B_RATE',
    Level: '1',
    ApplyingType: 'OAT_RATE',
    StatType: 'ST_HP',
    Value: '10',
    CreateRate: '1000',
    TurnDuration: '1',
  },
  {
    BuffID: 'B_RATE',
    Level: '5',
    ApplyingType: 'OAT_RATE',
    StatType: 'ST_HP',
    Value: '20',
    CreateRate: '1000',
    TurnDuration: '1',
  },
];
// Buff plat (OAT_ADD) : Value 250
const flatBuff: Row[] = [
  {
    BuffID: 'B_FLAT',
    Level: '1',
    ApplyingType: 'OAT_ADD',
    StatType: 'ST_SPEED',
    Value: '250',
    CreateRate: '0',
    TurnDuration: '2',
  },
];

const index = new Map<string, Row[]>([
  ['B_RATE', rateBuff],
  ['B_FLAT', flatBuff],
]);

describe('isGroupType', () => {
  it('reconnaît les deux genres de groupe, lève sur un genre neuf', () => {
    expect(isGroupType('BT_GROUP')).toBe(true);
    expect(isGroupType('BT_GROUP_CASTER_TOOLTIP_CHECK')).toBe(true);
    expect(isGroupType('BT_STAT')).toBe(false);
    expect(isGroupType(undefined)).toBe(false);
    expect(() => isGroupType('BT_GROUP_NEW')).toThrow(/BT_GROUP_NEW/);
  });
});

describe('buffValuesAt', () => {
  it('extrait value (per-mille), rate, turn', () => {
    expect(buffValuesAt(index, 'B_RATE', 1)).toEqual({ value: '1%', rate: '100%', turn: '1' });
    // pas de CreateRate → pas de clé rate
    expect(buffValuesAt(index, 'B_FLAT', 1)).toEqual({ value: '250', turn: '2' });
  });
});

describe('fillPlaceholders', () => {
  it('remplit depuis un objet de valeurs (template + values), avec option couleur', () => {
    const v = { value: '2%' };
    expect(fillPlaceholders('deal [Value] dmg', v)).toBe('deal 2% dmg');
    expect(fillPlaceholders('deal [Value] dmg', v, true)).toBe(
      'deal <color=#28d9ed>2%</color> dmg',
    );
  });

  it('placeholder sans valeur → ?', () => {
    expect(fillPlaceholders('[Value] for [Turn]', { value: '5%' })).toBe('5% for ?');
  });
});

// Buff de skill à niveaux creux (1,3,5) : la chance scale, valeur/tours fixes.
const skillBuff: Row[] = [
  {
    BuffID: '2000001_3_1',
    Level: '1',
    ApplyingType: 'OAT_RATE',
    StatType: 'ST_ATK',
    Value: '-300',
    CreateRate: '700',
    TurnDuration: '2',
  },
  {
    BuffID: '2000001_3_1',
    Level: '3',
    ApplyingType: 'OAT_RATE',
    StatType: 'ST_ATK',
    Value: '-300',
    CreateRate: '850',
    TurnDuration: '2',
  },
  {
    BuffID: '2000001_3_1',
    Level: '5',
    ApplyingType: 'OAT_RATE',
    StatType: 'ST_ATK',
    Value: '-300',
    CreateRate: '1000',
    TurnDuration: '2',
  },
];
const skillIndex = new Map<string, Row[]>([['2000001_3_1', skillBuff]]);

describe('buffRowAtLevel', () => {
  it('à égalité de niveau, la dernière ligne (règle du client)', () => {
    const rows = [
      { Level: '1', BuffCreateType: 'SKILL_START' },
      { Level: '1', BuffCreateType: 'SKILL_FINISH' },
    ];
    expect(buffRowAtLevel(new Map([['x', rows]]), 'x', 1)?.BuffCreateType).toBe('SKILL_FINISH');
  });

  it('niveau exact', () => {
    expect(buffRowAtLevel(skillIndex, '2000001_3_1', 3)?.CreateRate).toBe('850');
  });
  it('niveau creux → retombe sur le ≤ le plus proche', () => {
    expect(buffRowAtLevel(skillIndex, '2000001_3_1', 4)?.CreateRate).toBe('850'); // 4 → niveau 3
    expect(buffRowAtLevel(skillIndex, '2000001_3_1', 2)?.CreateRate).toBe('700'); // 2 → niveau 1
  });
  it('sous le minimum → plancher au plus bas', () => {
    expect(buffRowAtLevel(skillIndex, '2000001_3_1', 0)?.CreateRate).toBe('700');
  });
  it('buff inconnu → undefined', () => {
    expect(buffRowAtLevel(skillIndex, 'NOPE', 1)).toBeUndefined();
  });
});

describe('isStatSheetBuff', () => {
  const premium: Row = {
    Type: 'BT_STAT_PREMIUM',
    BuffCreateType: 'PASSIVE',
    TargetType: 'ME',
    BuffConditionType: 'OWNER_HAS_BUFF',
    TurnDuration: '2',
  };
  it('BT_STAT_PREMIUM PASSIVE sur ME ou MY_TEAM, condition et durée ignorées', () => {
    expect(isStatSheetBuff(premium)).toBe(true);
    expect(isStatSheetBuff({ ...premium, TargetType: 'MY_TEAM' })).toBe(true);
  });
  it('autre type, autre création (PASSIVE2 compris) ou autre cible → non', () => {
    expect(isStatSheetBuff({ ...premium, Type: 'BT_DMG' })).toBe(false);
    expect(isStatSheetBuff({ ...premium, BuffCreateType: 'PASSIVE2' })).toBe(false);
    expect(isStatSheetBuff({ ...premium, TargetType: 'ENEMY_TEAM' })).toBe(false);
  });
});

describe('resolveSkillPlaceholders', () => {
  it('[Buff_C/V/T_<id>] résolus au niveau (chance scale, magnitude absolue)', () => {
    const tmpl =
      'has a [Buff_C_2000001_3_1] chance to lower ATK by [Buff_V_2000001_3_1] for [Buff_T_2000001_3_1] turns';
    expect(resolveSkillPlaceholders(tmpl, skillIndex, 1)).toBe(
      'has a 70% chance to lower ATK by 30% for 2 turns',
    );
    expect(resolveSkillPlaceholders(tmpl, skillIndex, 5)).toBe(
      'has a 100% chance to lower ATK by 30% for 2 turns',
    );
  });
  it('id de buff avec underscores + balises color conservées', () => {
    const tmpl = '<color=#28d9ed>[Buff_C_2000001_3_1]</color> chance';
    expect(resolveSkillPlaceholders(tmpl, skillIndex, 3)).toBe('<color=#28d9ed>85%</color> chance');
  });
  it('buff introuvable → ?', () => {
    expect(resolveSkillPlaceholders('[Buff_V_UNKNOWN]', skillIndex, 1)).toBe('?');
  });
});

describe('skillBuffVars', () => {
  it('chance (incl. 100%), valeur absolue, tours', () => {
    expect(skillBuffVars(skillIndex, '2000001_3_1', 5)).toEqual({ c: '100%', v: '30%', t: '2' });
    expect(skillBuffVars(skillIndex, '2000001_3_1', 1)).toEqual({ c: '70%', v: '30%', t: '2' });
  });
  it('buff introuvable → objet vide', () => {
    expect(skillBuffVars(skillIndex, 'NOPE', 1)).toEqual({});
  });
});

describe('[Buff_V] : signe et « % » du client (décision du 17/10)', () => {
  const row = (BuffID: string, ApplyingType: string, StatType: string, Value: string): Row => ({
    BuffID,
    Level: '1',
    ApplyingType,
    StatType,
    Value,
    CreateRate: '1000',
    TurnDuration: '1',
  });
  const idx = new Map<string, Row[]>([
    ['ap_down', [row('ap_down', 'OAT_ADD', 'ST_NONE', '-20')]],
    ['res_down', [row('res_down', 'OAT_ADD', 'ST_BUFF_RESIST', '-50')]],
    ['cool_up', [row('cool_up', 'OAT_ADD', 'ST_NONE', '-1')]],
    ['crit', [row('crit', 'OAT_ADD', 'ST_CRITICAL_RATE', '80')]],
    ['atk_down', [row('atk_down', 'OAT_RATE', 'ST_ATK', '-300')]],
  ]);

  it('« by » + valeur négative → absolu', () => {
    expect(resolveSkillPlaceholders('decreases AP by [Buff_V_ap_down]', idx, 1)).toBe(
      'decreases AP by 20',
    );
  });
  it('sans « by » → signe du client gardé', () => {
    expect(resolveSkillPlaceholders('[buff_v_res_down] boss Resilience', idx, 1)).toBe(
      '-50 boss Resilience',
    );
  });

  it('« % » par IsPercentStat (pas « 80 » pour 8 % de CHC) ; OAT_RATE toujours en magnitude', () => {
    expect(skillBuffVars(idx, 'crit', 1).v).toBe('8%');
    expect(skillBuffVars(idx, 'res_down', 1).v).toBe('-50');
    expect(skillBuffVars(idx, 'atk_down', 1).v).toBe('30%');
    expect(skillBuffVars(idx, 'res_down', 1, { absolute: true }).v).toBe('50');
  });
});

describe('setBuffId', () => {
  const row = (id: string, b2: string, b4: string): Row => ({
    ID: id,
    BuffID_2P: b2,
    BuffID_4P: b4,
  });

  it('rend la colonne telle quelle hors table de corrections, undefined si vide', () => {
    expect(setBuffId(row('17', 'BID_ITEM_UO_SET_17', 'BID_ITEM_UO_SET_17_1'), '4P')).toBe(
      'BID_ITEM_UO_SET_17_1',
    );
    expect(setBuffId(row('18', 'BID_X', ''), '4P')).toBeUndefined();
    // La ligne corrigée garde son 2P tel quel.
    expect(setBuffId(row('117', 'BID_ITEM_UO_SET_17', 'BID_ITEM_UO_SET_17'), '2P')).toBe(
      'BID_ITEM_UO_SET_17',
    );
  });

  it('corrige le 4P de la ligne 117 (Pulverization enchanté) quand la table porte la valeur fautive', () => {
    expect(setBuffId(row('117', 'BID_ITEM_UO_SET_17', 'BID_ITEM_UO_SET_17'), '4P')).toBe(
      'BID_ITEM_UO_SET_17_1',
    );
  });

  it('jette si la valeur fautive attendue a disparu (le jeu a changé sa table)', () => {
    expect(() => setBuffId(row('117', 'BID_ITEM_UO_SET_17', 'BID_ITEM_UO_SET_17_1'), '4P')).toThrow(
      /retirer la correction/,
    );
    expect(() => setBuffId(row('117', 'BID_ITEM_UO_SET_17', ''), '4P')).toThrow(
      /retirer la correction/,
    );
  });
});
