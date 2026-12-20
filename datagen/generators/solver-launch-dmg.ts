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
 * `per` par compte (ajout du 20/12/2026, `FindBuffAdditionalDamage`) : `value` pour UN
 * effet compté au coup, `cap` = plafond du total de l'entrée (`LimitValue`, familles
 * `_LIMIT`). Un buff ou débuff compte s'il a un `ToolTipID` et n'est pas neutre
 * (`GetBuffCount`), icône ou pas :
 *   - `hero_buffs` / `hero_debuffs` : portés par le héros ;
 *   - `target_buffs` / `target_debuffs` : portés par la cible (`boss-targets.json` ›
 *     `buffs` pour les permanents du boss ; `ownDebuffs` pour ceux que l'attaque pose) ;
 *   - `team_buffs` : buffs À DURÉE (tours restants > 0) de toute l'équipe du héros,
 *     morts compris, hors neutres, sans condition de `ToolTipID` (`GetBuffList`).
 * Pas servi : le bonus qu'Ember donne à l'équipe par débuff de la cible (lecteur).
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
import type { DamageCharacter, DamageSkill } from '../damage/characters';
import { buffRowAtLevel } from '../lib/buff';
import { bool, num, splitCsv, type Row } from '../lib/tables';
import { skillMaxFactor } from './solver-best-skill';
import {
  SLOT_OF,
  type KitPen,
  type LaunchBonusKind,
  type LaunchPen,
  type LaunchSkill,
} from './solver-launch-pen';

/** Familles « par buff » ou « par débuff » compté au coup (`FindBuffAdditionalDamage`). */
const COUNTED: Record<string, NonNullable<LaunchPen['per']>> = {
  BT_DMG_OWNER_BUFF: 'hero_buffs',
  BT_DMG_OWNER_DEBUFF: 'hero_debuffs',
  BT_DMG_OWNER_TEAM_BUFF: 'team_buffs',
  BT_DMG_TARGET_BUFF: 'target_buffs',
  BT_DMG_TARGET_DEBUFF: 'target_debuffs',
  BT_DMG_TARGET_BUFF_LIMIT: 'target_buffs',
  BT_DMG_TARGET_DEBUFF_LIMIT: 'target_debuffs',
};

const SERVED = new Set([
  'BT_DMG',
  'BT_DMG_TO_BOSS',
  'BT_DMG_TARGET_BREAK',
  'BT_DMG_MY_TEAM_DECREASE',
  'BT_DMG_ENEMY_TEAM_DECREASE',
  ...Object.keys(COUNTED),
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
  // PV perdus, victimes.
  'BT_DMG_OWNER_LOST_HP_RATE',
  'BT_DMG_CASTER_LOST_HP_RATE',
  'BT_DMG_TARGET_LOST_HP_RATE',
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
          : COUNTED[b.Type],
  cap: (b) => {
    if (!b.Type.endsWith('_LIMIT')) return undefined;
    const cap = num(b.LimitValue);
    if (cap <= 0) throw new Error(`launch-dmg : buff ${b.BuffID}, plafond absent`);
    return cap;
  },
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

/**
 * `characters.json` › `ownDebuffs` : par attaque qui fait des dégâts, les TYPES des
 * débuffs qu'elle pose elle-même AVANT de frapper et qui comptent dès ce coup dans un
 * `per: target_debuffs` (un type posé deux fois y est deux fois). Ne compte pas un type
 * de la liste `immune` de la cible (`boss-targets.json`). Même règle que le calculateur du site (`inputs.ts`) : posés
 * au lancement (`SKILL_START`) sur l'ennemi, cumulables (id et type), avec tooltip,
 * sûrs, qui ignorent la résistance, du bon skill ; `OWNER_IS_BOSS` lu contre un boss.
 * Un débuff de stat (immunité par stat) jette : le contrat ne sait pas le dire. Mesuré sur le Punishment de Demiurge Saeran,
 * dans son propre tour ; une contre-attaque ne compte pas encore le sien.
 */
export function ownDebuffsOf(
  char: Pick<DamageCharacter, 'skills'>,
  skills: Record<string, DamageSkill>,
  buffs: Map<string, Row[]>,
): Partial<Record<LaunchSkill, string[]>> {
  const out: Partial<Record<LaunchSkill, string[]>> = {};
  for (const { id } of char.skills) {
    const sk = skills[id];
    const slot = sk && SLOT_OF[sk.type];
    const top = sk?.levels.at(-1);
    if (!slot || !top || !skillMaxFactor(sk)) continue;
    const posed = top.buffIds.flatMap((b) => {
      const r = buffRowAtLevel(buffs, b, top.level);
      if (!r) return [];
      const callers = splitCsv(r.CallerSkillType);
      const cond = r.BuffConditionType || 'NONE';
      const counted =
        r.BuffCreateType === 'SKILL_START' &&
        r.TargetType.startsWith('ENEMY') &&
        bool(r.IsIDOverlap) &&
        bool(r.IsTypeOverlap) &&
        num(r.ToolTipID) > 0 &&
        num(r.CreateRate || '1000') >= 1000 &&
        (r.BuffDebuffType === 'DEBUFF_IGNORE_RESIST' || r.BuffDebuffType === 'DEBUFF_IGNORE_ALL') &&
        (!callers.length || callers.includes('SKT_ALL') || callers.includes(sk.type)) &&
        (cond === 'NONE' || (cond === 'OWNER_IS_BOSS' && num(r.BuffConditionValue) === 1));
      if (!counted) return [];
      if (r.StatType && r.StatType !== 'ST_NONE' && /^BT_STAT/.test(r.Type))
        throw new Error(`ownDebuffs : ${b}, débuff de stat non prévu`);
      return [r.Type];
    });
    if (posed.length) out[slot] = [...(out[slot] ?? []), ...posed];
  }
  return out;
}
