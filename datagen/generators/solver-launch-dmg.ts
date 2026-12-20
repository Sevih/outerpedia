/**
 * Générateur SOLVER — BONUS DE DÉGÂTS QUE LE HÉROS SE DONNE, au moment du coup :
 * `characters.json` › `kitDmg` (compétences, transcendance, passif de classe ou de
 * fusion) et `eeDmg` (option unique de l'EE porté). Ajout du 20/12/2026, `schema`
 * inchangé.
 *
 * Même forme et mêmes règles de lecture que `kitPen` / `eePen`
 * (`solver-launch-pen.ts`) ; `value` = ‰ à ajouter au TAUX DE DÉGÂTS, négatif
 * compris (malus sous condition). `target.broken` = la cible est en Break.
 *
 * Retenu : `BT_DMG`, `BT_DMG_TO_BOSS`, `BT_DMG_TARGET_BREAK`, et la stat DMG
 * Increase posée au lancement (`BT_STAT ST_DMG_BOOST`, hors fiche).
 *
 * `per: 'missing_ally'` (`BT_DMG_MY_TEAM_DECREASE`) : `value` vaut pour un allié
 * manquant, mort ou place vide, donc × 3 pour un héros seul (mesuré sur Demiurge Luna).
 *
 * `per: 'own_stack'` (`BT_STACK_STAT`, stat DMG Increase comme les `BT_STAT` d'ici) :
 * `value` par stack de la ressource propre du héros, `max` stacks au plus, à déclarer
 * par le joueur (mesuré sur Lambda : +50 par stack de Light of the Deep Sea).
 *
 * `per: 'missing_enemy'` (`BT_DMG_ENEMY_TEAM_DECREASE`) : `value` × (4 − ennemis
 * présents), ajouté APRÈS le plancher de 300 ‰ du taux, et aux seules attaques de
 * portée ALL (`attackRange`), critiques et ratées comprises (calculateur du site,
 * `addCheckEnemyTeamDecreaseDamageRate` ; mesuré sur Noa contre un ennemi seul).
 *
 * Pas ici :
 *   - ce qu'il donne à l'ÉQUIPE, lui compris : `teamPassives`, jamais les deux ;
 *   - le DMG Increase permanent de transcendance (`BT_STAT_PREMIUM`), sur la fiche ;
 *   - la stat convertie en dégâts : `dmgSec`, `kitDmgSec`, `eeDmgSec` ;
 *   - l'avantage d'élément forcé : `advantage` (kit), ci-dessous ;
 *   - `NOT_SERVED` ci-dessous : ce qui dépend d'un compte ou d'une jauge en combat ;
 *   - la ligne principale de l'EE (`options.json`, `buffs.json`).
 *
 * Un type, une cible ou une condition non prévus jettent.
 */
import { num, type Row } from '../lib/tables';
import type { KitPen, LaunchBonusKind } from './solver-launch-pen';

const SERVED = new Set([
  'BT_DMG',
  'BT_DMG_TO_BOSS',
  'BT_DMG_TARGET_BREAK',
  'BT_DMG_MY_TEAM_DECREASE',
  'BT_DMG_ENEMY_TEAM_DECREASE',
]);

/** Types de dégâts écartés exprès. */
const NOT_SERVED = new Set([
  // Réduction de dégâts subis.
  'BT_DMG_REDUCE',
  'BT_DMG_REDUCE_FINAL',
  // Stat convertie en dégâts, ou stat de la cible.
  'BT_DMG_OWNER_STAT',
  'BT_DMG_CASTER_STAT',
  'BT_DMG_TARGET_STAT',
  // PV perdus, nombre de buffs ou de débuffs.
  'BT_DMG_OWNER_LOST_HP_RATE',
  'BT_DMG_CASTER_LOST_HP_RATE',
  'BT_DMG_TARGET_LOST_HP_RATE',
  'BT_DMG_OWNER_TEAM_BUFF',
  'BT_DMG_TARGET_BUFF',
  'BT_DMG_TARGET_DEBUFF',
  'BT_DMG_TARGET_DEBUFF_LIMIT',
  'BT_DMG_KILL_COUNT_STACK',
  // Tours seulement.
  'BT_DMG_TOWER_CONTENT',
  // Avantage d'élément forcé : pas un bonus chiffré, cf. `ADVANTAGE`.
  'BT_DMG_ELEMENT_SUPERIORITY',
]);

export const LAUNCH_DMG: LaunchBonusKind = {
  serves: (b: Row) => {
    if (b.Type === 'BT_STAT' || b.Type === 'BT_STACK_STAT') return b.StatType === 'ST_DMG_BOOST';
    if (SERVED.has(b.Type)) return true;
    if (b.Type?.startsWith('BT_DMG') && !NOT_SERVED.has(b.Type))
      throw new Error(`launch-dmg : buff ${b.BuffID}, type ${b.Type} non prévu`);
    return false;
  },
  targets: ['ME'],
  check: (b) => {
    const ap = b.StatType === 'ST_DMG_BOOST' ? 'OAT_ADD' : 'OAT_RATE';
    const malus = num(b.Value) < 0 && (b.BuffConditionType || 'NONE') === 'NONE';
    if (b.ApplyingType !== ap || malus)
      throw new Error(`launch-dmg : buff ${b.BuffID}, application non prévue`);
  },
  gate: (b) =>
    b.Type === 'BT_DMG_TO_BOSS'
      ? { target: { boss: true } }
      : b.Type === 'BT_DMG_TARGET_BREAK'
        ? { target: { broken: true } }
        : {},
  per: (b) =>
    b.Type === 'BT_DMG_MY_TEAM_DECREASE'
      ? 'missing_ally'
      : b.Type === 'BT_DMG_ENEMY_TEAM_DECREASE'
        ? 'missing_enemy'
        : b.Type === 'BT_STACK_STAT'
          ? 'own_stack'
          : undefined,
};

/**
 * `characters.json` › `advantage` : le coup compte comme ayant l'avantage d'élément
 * (`BT_DMG_ELEMENT_SUPERIORITY`), taux d'élément, conditions `weak` et geas
 * d'avantage compris. Mesuré le 20/12/2026 sur Skadi. Aucun EE n'en porte.
 */
export const ADVANTAGE: LaunchBonusKind = {
  serves: (b) => b.Type === 'BT_DMG_ELEMENT_SUPERIORITY',
  targets: ['ME'],
  check: () => {},
  gate: () => ({}),
  valueless: true,
};

export type Advantage = Omit<KitPen, 'value' | 'shared'>;
export const advantageOf = (found: KitPen[]): Advantage[] =>
  found.map(({ id, skills, target, state, minStars, minFusion }) => ({
    id,
    ...(skills ? { skills } : {}),
    ...(target ? { target } : {}),
    ...(state ? { state } : {}),
    ...(minStars !== undefined ? { minStars } : {}),
    ...(minFusion !== undefined ? { minFusion } : {}),
  }));
