/**
 * Perte de PV infligée par un skill (reverse heal) — miroir de CBuff.OnCreate.
 * Réf : docs/specs/damage-formula.md § 14. Mêmes conventions que formula.ts
 * (entiers, troncature vers zéro, ‰).
 */

import { getStatValuePermille } from './formula';

/** Valeur stat-ou-plate d'une perte de PV (§ 14.5). */
export function statOrFlatValue(value: number, sourceStatValue?: number): number {
  // StatType == 0 → valeur plate ; sinon trunc(stat × value / 1000).
  return sourceStatValue === undefined ? value : getStatValuePermille(sourceStatValue, value);
}

export interface ReverseHealInput {
  /** Valeur du buff (Templet.Value × stacks). */
  value: number;
  /** Stat de la source (caster pour BT 16, porteur pour BT 17) si StatType != 0. */
  sourceStatValue?: number;
  /** Plus petit cap BT_REVERSE_HEAL_CAP (20) actif (valeur × stacks), s'il existe. */
  capValue?: number;
  /** PV courants et shield du porteur (protection létale). */
  hp: number;
  shieldHP: number;
  /**
   * Branche létale, décidée par l'appelant (§ 14.5) : type `_ABLE_KILL` (BT 18/19,
   * tue partout), OU scène létale (guild dungeon, event challenge, world boss,
   * singularité Monad) ET porteur boss — les deux conditions ensemble (C#,
   * 26/08/2026 : l'ASM lisait « ou »). Variante périodique (OnTurnStart) : cf. spec.
   */
  canKill?: boolean;
  /**
   * Le buff est un type `_ABLE_KILL` (BT 18/19) : depuis 1.4.17, ces types
   * IGNORENT le cap BT 20 (`CheckReverseHealCAP` les rend non plafonnés) — et
   * ils tuent partout (implique la branche létale, sans poser `canKill`).
   */
  ableKill?: boolean;
  /** Le porteur a BT_INVINCIBLE (3) : garde d'entrée, aucune perte de PV. */
  invincible?: boolean;
}

/**
 * Perte de PV effective d'un reverse heal (§ 14.5) : stat-ou-plat, cappé par le
 * plus petit BT 20 (sauf `_ABLE_KILL`, 1.4.17), et hors branche létale la cible
 * reste à 1 (PV + shield). Ignore défense/élément/crit/DMG_REDUCE ; passe par
 * le shield.
 */
export function calcReverseHealValue(input: ReverseHealInput): number {
  if (input.invincible) return 0;
  let v = statOrFlatValue(input.value, input.sourceStatValue);
  if (!input.ableKill && input.capValue !== undefined && input.capValue < v) v = input.capValue;
  const total = input.hp + input.shieldHP;
  if (total > v || input.canKill || input.ableKill) return v;
  return total - 1; // AddHP(1 − (HP+shield)) : laisse exactement 1
}
