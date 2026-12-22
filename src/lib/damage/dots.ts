/**
 * Tables des DoT par type, lues par le calculateur (`inputs.ts`) et par le contrat
 * solver (`datagen/generators/solver-dots.ts`). Sans dépendance, exprès.
 *
 * TICK : `switch` de `CBattleManager.ProcessDamageOverTime` (damage-formula § 11). La
 * stat `row` est celle qu'écrit la ligne du buff ; `maxhp`, les PV max de la CIBLE.
 */
export const DOT_TICK: Record<
  string,
  { formula: 'defense' | 'flat'; stat: 'row' | 'atk' | 'maxhp' | 'buff_chance' }
> = {
  BT_DOT_BURN: { formula: 'flat', stat: 'atk' }, // get_Atk en dur, SANS défense
  BT_DOT_BLEED: { formula: 'defense', stat: 'row' }, // CalcDamageDOT § 11
  BT_DOT_POISON: { formula: 'defense', stat: 'row' },
  BT_DOT_LIGHTNING: { formula: 'defense', stat: 'row' },
  BT_DOT_CURSE: { formula: 'flat', stat: 'maxhp' }, // % PV max de la CIBLE (`_Defender`), cap 77
  BT_DOT_2000092: { formula: 'flat', stat: 'buff_chance' }, // Effectiveness, SANS défense
  BT_DOT_PUNISH: { formula: 'defense', stat: 'row' },
};

// Σ des ENHANCE par type de DoT (GetDotDamageIncreaseBuffValue) : le
// spécifique + COMMON (DoT standard 56..60 SEULEMENT — le binaire exclut
// 2000092 et PUNISH du COMMON) + ALL.
export const DOT_ENHANCE_OF: Record<string, string[]> = {
  BT_DOT_BURN: ['BT_BURN_ENHANCE', 'BT_ENHANCE_COMMON', 'BT_ENHANCE_ALL'],
  BT_DOT_BLEED: ['BT_BLEED_ENHANCE', 'BT_ENHANCE_COMMON', 'BT_ENHANCE_ALL'],
  BT_DOT_POISON: ['BT_POISON_ENHANCE', 'BT_ENHANCE_COMMON', 'BT_ENHANCE_ALL'],
  BT_DOT_LIGHTNING: ['BT_LIGHTNING_ENHANCE', 'BT_ENHANCE_COMMON', 'BT_ENHANCE_ALL'],
  BT_DOT_CURSE: ['BT_CURSE_ENHANCE', 'BT_ENHANCE_COMMON', 'BT_ENHANCE_ALL'],
  BT_DOT_2000092: ['BT_2000092_ENHANCE', 'BT_ENHANCE_ALL'],
  BT_DOT_PUNISH: ['BT_PUNISH_ENHANCE', 'BT_ENHANCE_ALL'],
};
