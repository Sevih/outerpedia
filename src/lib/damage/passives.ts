/**
 * PASSIFS DE BOSS — les buffs que le kit d'un monstre preset pose en
 * PERMANENT au combat (`SkillSubType == PASSIVE`, `BuffCreateType` `PASSIVE`
 * ou `PASSIVE2` — le jeu charge les deux pareil, `CSkillManager.
 * GetPassiveBuffList`, spec § 16.3), demandés par Sevih (05/08/2026) : « c'est
 * un débuff comme un autre » — ils traversent le système de buffs du moteur,
 * on ne trafique JAMAIS les stats saisies pour les simuler.
 *
 * Chaîne de données (tout est DÉJÀ extrait, aucune table nouvelle) :
 *   targets.json (kit du monstre, slots `Skill_<n>`) → skills PASSIVE →
 *   `buffIds` du niveau unique (650/650 passifs de boss preset sont
 *   mono-niveau en 1.4.9 — garde testée) → buffs.json (lignes BuffTemplet :
 *   type, cible, valeur, condition).
 *
 * Classement par CIBLE du buff (`TargetType`, point de vue du BOSS) :
 *   - `ENEMY_TEAM` = l'équipe du JOUEUR → côté ATTAQUANT (ex. « Starving
 *     Devil » : taux crit +100 %, dégâts crit −85 % sur toute l'équipe) ;
 *     `ENEMY_TEAM_<CLASSE>` (`TEAM_CLASS_TARGETS`) ne touche que l'attaquant
 *     de cette classe (`targetClass`, évalué contre la classe du scénario) ;
 *     les autres sélections (`ENEMY_TEAM_HIGHEST_ATK`…) → unresolved ;
 *   - `ME`/`MY_TEAM` = le boss → côté DÉFENSEUR (ex. réductions de dégâts
 *     conditionnées à l'élément de l'attaquant, `BT_WG_DMG_REDUCE` lu par la
 *     jauge — CalcDamageWG, spec § 11).
 *   - `BT_STAT_BUFF/DEBUFF_ENHANCE` (§ 14.1) : du côté de leur PORTEUR, comme
 *     un BT_STAT — sur `ME`, ils renforcent les BT_STAT visibles du boss
 *     (`4086032_4_2` à −3000 les INVERSE) ; sur `ENEMY_TEAM`, ceux de
 *     l'attaquant (`4500347_4_2` : ses débuffs +100 %).
 *
 * Conditions ÉVALUABLES statiquement : les trois élémentaires
 * (`ATTACKER_ELEMENT_WIN/EQUAL/LOSE`) et `TARGET_ELEMENT`, par
 * `elementConditionMet` — LA fonction de condition, partagée avec gear.ts et
 * le calculateur (supériorité FORCÉE de l'attaquant comprise : elle se lit
 * par coup, cf. `bossPassiveActive`). `OWNER_RAGE` et les buffs des skills
 * d'ENRAGE (`SKT_RAGE_ENTER*`) sont gatés par la DÉCLARATION du scénario
 * (coche « Enragé », z `en` — 17/08/2026), jamais devinés.
 *
 * Autres conditions (20/12/2026) — pour une ligne sur `ME`, `OWNER`/`CASTER`
 * est le boss et `TARGET` l'attaquant ; sur `ENEMY_TEAM`, `OWNER` est
 * l'attaquant, `TARGET`/`CASTER` le boss (`CBuff.CheckCondition`) :
 *   - élément, classe, PV actuels d'un combattant, nombre EXACT de membres
 *     d'un élément ou d'une classe dans l'équipe du joueur (`CheckTeamElement
 *     Count` : `==`) : évalués par le scénario ;
 *   - skill du coup (`TARGET_SKILL_123`, `TARGET_SKILL_RANGE_*`,
 *     `CallerSkillType`) : `callers`, versé aux seules lignes concernées ;
 *   - état du combat (`BOSS_STATE_CONDITIONS` : buff porté, comparaison de
 *     stats, contre-attaque, CP) : `stateful`, inactif tant que le scénario ne
 *     le déclare pas (z `cs`) — sauf un buff référencé que les chips portent
 *     déjà (`tooltipId`). Une paire « a le buff X / n'a pas le buff X » se lit
 *     sur une seule déclaration (`unless`) ;
 *   - buff qui MONTE en combat (`StackCount` > 1, permanent) : stacks déclarés
 *     (z `ab`), comme les procs du kit ;
 *   - toute autre condition : `unresolved`, contribution 0.
 *
 * Buffs AJOUTÉS au kit (`addedBossPassives`, en queue des entrées) : les
 * options du RANG et l'EX Buff de la Dimensional Singularity (singularity.ts),
 * et les buffs de BREAK de la cible (`breakBuffIds`, coche « Break »).
 *
 * HORS périmètre (documenté, jamais tu quand c'est damage-pertinent) :
 *   - `BT_LIMIT_DMG_TURN` (plafond de dégâts par tour) : non simulé →
 *     unresolved ;
 *   - `BT_STAT_PREMIUM` sur `ME`/`MY_TEAM` de création `PASSIVE` : passif de
 *     FICHE du monstre, émis par datagen (`Monster.statPremium`, même règle
 *     que `CSkillManager.GetStatPremiumBuffList`) et versé par le moteur au
 *     canal de stat de la cible (preset-target.ts → inputs.ts) → ni entrée
 *     ni unresolved ici (`statPremiumCovered`). Les autres (`MY_TEAM`
 *     conditionnelle, création d'enrage) → unresolved ;
 *   - `BT_DMG*` sur `ME` : les dégâts SORTANTS du boss — le rapport ne
 *     calcule jamais les dégâts de la cible (report-inputs § 1) → ignoré
 *     silencieusement ;
 *   - `BT_STAT` sur `ME` : compté quand il est PERMANENT (`TurnDuration` −1)
 *     ou posé par l'enrage, sur une stat que le rapport consomme
 *     (DEFENDER_STAT_CHANNEL) — inputs.ts l'applique aux stats de la cible par
 *     l'identité § 16.1 ; à durée limitée (« +50 % DEF, 2 tours ») → unresolved,
 *     il se déclare par la chip ;
 *   - créations dynamiques (`ON_TURN`, `SKILL_FINISH`…) : boucliers, drains —
 *     état de combat, pas des passifs statiques → ignorés, sauf un buff posé à
 *     l'entrée en combat ou permanent (`isStandingRow`) et les stacks
 *     ci-dessus ; les lignes du skill d'enrage échappent à ce filtre (posées
 *     AU CAST de l'enrage, cf. `rage`).
 */

import { isDebuffType, STAT_ENHANCE_TYPES, type ActiveBuff } from './aggregate';
import { getElementSuperiority } from './formula';
import { Element, ElementSuperiority } from './types';
import type { DamageBuffsData, DamageTargetsData } from './inputs';

/** Un buff passif STATIQUE du boss, classé et prêt à évaluer. */
export interface BossPassiveEntry {
  /** Skill porteur (pour remonter au nom affichable côté UI). */
  skillId: string;
  buffId: string;
  /** Côté du scénario qui le reçoit (cf. en-tête). */
  side: 'attacker' | 'defender';
  /** La forme consommée par l'agrégateur (§ 9 / § 16.1). */
  buff: ActiveBuff;
  /** Condition élémentaire (`ATTACKER_ELEMENT_*`, `TARGET_ELEMENT`) ou
   *  `OWNER_RAGE` — absente = toujours actif. */
  condition?: string;
  /** `ConditionValue` de la ligne (élément CET_* pour `TARGET_ELEMENT`). */
  conditionValue?: number;
  /** Cible `ENEMY_TEAM_<CLASSE>` : classe `CCT_*` du seul attaquant touché. */
  targetClass?: string;
  /** Cible `ENEMY_TEAM_ELEMENT_<ÉLÉMENT>_ALL` : élément du seul attaquant
   *  touché (EX Buff de la Singularity). */
  targetElement?: Element;
  /** Provenance d'un buff AJOUTÉ au kit (cf. en-tête) — absente = kit. */
  added?: AddedBuffOrigin;
  /** Skills (`SKT_*`) de l'attaquant sur lesquels l'entrée joue — absent =
   *  toutes les lignes du rapport. */
  callers?: string[];
  /** Condition d'ÉTAT DE COMBAT : active seulement si le scénario la déclare
   *  remplie (z `cs`) ou porte déjà le buff qu'elle teste. */
  stateful?: true;
  /** Condition « n'a PAS le buff » dont le contraire est une autre entrée du
   *  boss (son buffId) : vraie tant que celle-ci n'est pas remplie. */
  unless?: string;
  /** Condition « n'a PAS le buff » sans contraire chez le boss : vraie au début
   *  du combat, donc comptée d'office sauf si une chip pose le buff. La
   *  déclaration (z `cs`) dit alors l'inverse : le buff est là. */
  assumed?: true;
  /** Buff qui monte en combat : plafond des stacks déclarés (z `ab`). */
  maxStacks?: number;
  /**
   * Buff posé par le skill d'ENRAGE du boss (`SKT_RAGE_ENTER*`) — actif
   * seulement quand le scénario déclare le boss enragé (coche, z `en`).
   * Les durées de tour ne sont pas simulées : enragé = buffs d'enrage actifs.
   */
  rage?: true;
}

/** D'où vient un buff que le kit du boss ne porte pas : option de son rang,
 *  EX Buff (équipe du joueur), buff de break (actif cible en break). */
export type AddedBuffOrigin = 'rank' | 'ex_buff' | 'break';

/** Buffs (ids de buffs.json) ajoutés au kit d'une cible par le contenu. */
export interface BossAddedBuffs {
  rankOptions?: readonly string[];
  exBuff?: string;
}

export interface BossPassivesStatic {
  entries: BossPassiveEntry[];
  /** Damage-pertinent mais NON évaluable statiquement — affiché, jamais tu. */
  unresolved: { buffId: string; reason: string }[];
}

/** Entrée évaluée contre les éléments du scénario (rapport + affichage). */
export interface BossPassiveApplied extends BossPassiveEntry {
  /** État sur les lignes du rapport (avantage forcé GLOBAL de l'attaquant
   *  compris). */
  active: boolean;
  /**
   * État par type de skill (`SKT_*`) quand il DIFFÈRE de `active` : la
   * supériorité forcée ne vaut que pour ces skills (buff restreint par
   * lanceur — ex. le S2 et les bursts d'Ame) et retourne la condition
   * élémentaire sur leurs lignes (inputs.ts, évaluation par coup).
   */
  bySkill?: Record<string, boolean>;
  /** `stateful` ou `maxStacks` dont tout le reste est rempli (classe, nombre
   *  d'alliés…) : la déclaration du joueur suffirait — l'UI la propose. */
  declarable?: true;
}

export interface BossPassivesInfo {
  entries: BossPassiveApplied[];
  unresolved: { buffId: string; reason: string }[];
}

/** Conditions ÉLÉMENTAIRES — `elementConditionMet` les évalue. */
const ELEMENT_CONDITIONS = new Set([
  'ATTACKER_ELEMENT_WIN',
  'ATTACKER_ELEMENT_EQUAL',
  'ATTACKER_ELEMENT_LOSE',
  // TARGET_ELEMENT (BUFF_CONDITION_TYPE 104) : `CheckElementEqual(cible,
  // ConditionValue)` = égalité STRICTE avec l'élément CET_* (désassemblé le
  // 24/08/2026, 40 octets). Ex. Ars Nova buff `9` : DMG_REDUCE −450 si
  // l'attaquant est LUMIÈRE (3) — avec le buff `7` (+300 EQUAL), rend le S1
  // de Beth au raid EXACT (4571).
  'TARGET_ELEMENT',
]);

/** Les conditions que la supériorité FORCÉE de l'attaquant peut retourner
 *  (`CheckElementWin`) — celles à réévaluer par coup. */
export function isForcedSensitiveCondition(condition: string | undefined): boolean {
  return condition !== undefined && condition.startsWith('ATTACKER_ELEMENT_');
}

/**
 * Cibles d'équipe FILTRÉES PAR CLASSE (`CCT_*` du receveur). La sémantique
 * « classe » (et non « membre en train d'agir ») est prouvée par la desc
 * officielle du S2 d'Eris : « increases the damage of ally Strikers » =
 * `MY_TEAM_ATTACKER` (2000117_2_5) — Striker = `CCT_ATTACKER` en interne.
 * Côté boss, `ENEMY_TEAM_<CLASSE>` vise la même classe dans l'équipe du
 * joueur (`teamClassOf`).
 */
export const TEAM_CLASS_TARGETS: Record<string, string> = {
  MY_TEAM_DEFENDER: 'CCT_DEFENDER',
  MY_TEAM_ATTACKER: 'CCT_ATTACKER',
  MY_TEAM_RANGER: 'CCT_RANGER',
  MY_TEAM_MAGE: 'CCT_MAGE',
  MY_TEAM_PRIEST: 'CCT_PRIEST',
};

/** Stats comparées par les conditions `*_COMPARE_TO_STAT_CASTER` (`STAT_TYPE`
 *  du client) ; les autres numéros ne sont pas des stats de combat. */
export const COMPARED_STATS: Record<number, string> = {
  1: 'ST_HP',
  3: 'ST_SPEED',
  4: 'ST_ATK',
  5: 'ST_DEF',
  15: 'ST_BUFF_CHANCE',
  16: 'ST_BUFF_RESIST',
};

/** `CHARACTER_CLASS_TYPE` du client — valeur d'une condition de classe. */
export const CLASS_ENUM: Record<string, number> = {
  CCT_DEFENDER: 1,
  CCT_ATTACKER: 2,
  CCT_RANGER: 3,
  CCT_MAGE: 4,
  CCT_PRIEST: 5,
};

/** Classe `CCT_*` d'une cible `MY_TEAM_<CLASSE>` ou `ENEMY_TEAM_<CLASSE>`. */
export function teamClassOf(target: string): string | undefined {
  if (target.startsWith('ENEMY_TEAM_'))
    return TEAM_CLASS_TARGETS[`MY_TEAM_${target.slice('ENEMY_TEAM_'.length)}`];
  return TEAM_CLASS_TARGETS[target];
}

/** Élément d'une cible `ENEMY_TEAM_ELEMENT_<ÉLÉMENT>_ALL` — celle d'un boss.
 *  Les buffs d'équipe des héros disent `MY_TEAM_ELEMENT_…` (gear.ts). */
export const TEAM_ELEMENT_TARGETS: Record<string, Element> = {
  ENEMY_TEAM_ELEMENT_EARTH_ALL: Element.Earth,
  ENEMY_TEAM_ELEMENT_WATER_ALL: Element.Water,
  ENEMY_TEAM_ELEMENT_FIRE_ALL: Element.Fire,
  ENEMY_TEAM_ELEMENT_LIGHT_ALL: Element.Light,
  ENEMY_TEAM_ELEMENT_DARK_ALL: Element.Dark,
};

/** Types côté DÉFENSEUR réellement consommés par le pipeline (§ 9.2/9.3, drapeaux). */
const DEFENDER_TYPES = new Set([
  'BT_DMG_REDUCE',
  'BT_DMG_REDUCE_FINAL',
  'BT_DMG_REDUCE_FINAL_WITH_OUT_FIRST_SKILL',
  'BT_DMG_REDUCE_MY_TEAM_INCREASE',
  'BT_STEALTHED',
  'BT_INVINCIBLE',
  'BT_WG_INVINCIBLE',
  // Jauge (CalcDamageWG § 11) : retranché des dégâts de jauge du coup.
  'BT_WG_DMG_REDUCE',
]);

/** Renforts de DoT lus chez le boss qui les subit (§ 11). */
const DOT_ENHANCE_TYPES = new Set([
  'BT_BURN_ENHANCE',
  'BT_BLEED_ENHANCE',
  'BT_POISON_ENHANCE',
  'BT_LIGHTNING_ENHANCE',
  'BT_CURSE_ENHANCE',
  'BT_2000092_ENHANCE',
  'BT_PUNISH_ENHANCE',
  'BT_ENHANCE_COMMON',
  'BT_ENHANCE_ALL',
]);

/** Bonus de dégâts posés sur l'ÉQUIPE du joueur : ceux que lit
 *  `findBuffAdditionalDamage` (§ 9.1) chez l'attaquant. */
const TEAM_DAMAGE_TYPES = new Set([
  'BT_DMG',
  'BT_DMG_OWNER_STAT',
  'BT_DMG_TARGET_STAT',
  'BT_DMG_OWNER_BUFF',
  'BT_DMG_OWNER_DEBUFF',
  'BT_DMG_TARGET_BUFF',
  'BT_DMG_TARGET_DEBUFF',
  'BT_DMG_TO_BOSS',
  'BT_DMG_TARGET_BREAK',
  'BT_DMG_NOT_CRITICAL',
]);

/** Conditions d'ÉTAT DE COMBAT qu'un scénario peut déclarer remplies. */
const BOSS_STATE_CONDITIONS = new Set([
  'OWNER_HAS_BUFF',
  'OWNER_HAS_ALL_BUFF',
  'OWNER_HAS_NOT_BUFF',
  'OWNER_ALONE',
  'OWNER_TOGETHER',
  'OWNER_RUN_COUNTER',
  'OWNER_OVER_COMPARE_TO_STAT_CASTER',
  'OWNER_UNDER_COMPARE_TO_STAT_CASTER',
  'CASTER_HAS_BUFF',
  'CASTER_HAS_NOT_BUFF',
  'TARGET_HAS_BUFF',
  'TARGET_HAS_NOT_BUFF',
  'TARGET_RUN_COUNTER',
  'TARGET_OVER_COMPARE_TO_STAT_CASTER',
  'TARGET_UNDER_COMPARE_TO_STAT_CASTER',
  'TARGET_CP_OVER',
]);

/** Conditions sur le SKILL du coup → skills qui les remplissent : `S123`
 *  compare `SkillType <= SKT_ULTIMATE` (un burst s'enregistre sous son propre
 *  type, plus loin dans l'enum : `SkillRecord.SkillType = UsingSkill.Type`),
 *  les autres la portée du skill. */
const SKILL_CONDITIONS: Record<string, 'S123' | 'ALL' | 'SINGLE'> = {
  TARGET_SKILL_123: 'S123',
  TARGET_SKILL_RANGE_ALL: 'ALL',
  TARGET_SKILL_RANGE_SINGLE: 'SINGLE',
};
const S123 = ['SKT_FIRST', 'SKT_SECOND', 'SKT_ULTIMATE'];
/** Skills que le rapport aligne : un buff réservé à d'autres (Chain, Dual
 *  Attack) ne pèse sur aucune ligne. */
const REPORT_SKILLS = new Set([...S123, 'SKT_BURST_1', 'SKT_BURST_2', 'SKT_BURST_3']);

/** `<OWNER|TARGET>_TEAM_<ELEMENT|CLASS>_<X>_COUNT`. */
const TEAM_COUNT = /^(OWNER|TARGET)_TEAM_(ELEMENT|CLASS)_([A-Z]+)_COUNT$/;
const COUNT_ELEMENTS: Record<string, Element> = {
  EARTH: Element.Earth,
  WATER: Element.Water,
  FIRE: Element.Fire,
  LIGHT: Element.Light,
  DARK: Element.Dark,
};

/** Le combattant dont parle une condition : un buff sur `ME` est porté par le
 *  boss (sa cible est l'attaquant), un buff sur l'équipe par l'attaquant. */
function conditionSubject(
  condition: string,
  side: BossPassiveEntry['side'],
): 'attacker' | 'boss' | undefined {
  if (condition.startsWith('CASTER_')) return 'boss';
  if (condition.startsWith('OWNER_')) return side === 'attacker' ? 'attacker' : 'boss';
  if (condition.startsWith('TARGET_')) return side === 'attacker' ? 'boss' : 'attacker';
  return undefined;
}

/** Condition de NOMBRE dans l'équipe du joueur, ou `undefined` (autre
 *  condition, ou équipe du boss, hors du scénario). */
function teamCountOf(
  condition: string,
  side: BossPassiveEntry['side'],
): { element: Element } | { class: string } | undefined {
  const m = TEAM_COUNT.exec(condition);
  if (!m || conditionSubject(condition, side) !== 'attacker') return undefined;
  if (m[2] === 'ELEMENT') {
    const element = COUNT_ELEMENTS[m[3]];
    return element !== undefined ? { element } : undefined;
  }
  const cls = TEAM_CLASS_TARGETS[`MY_TEAM_${m[3]}`];
  return cls !== undefined ? { class: cls } : undefined;
}

/** Condition que le scénario sait trancher seul (hors `OWNER_RAGE`). */
function isEvaluable(condition: string, side: BossPassiveEntry['side']): boolean {
  return (
    ELEMENT_CONDITIONS.has(condition) ||
    /^(OWNER|TARGET|CASTER)_(ELEMENT|CLASS|HPRATE_OVER|HPRATE_UNDER)$/.test(condition) ||
    SKILL_CONDITIONS[condition] !== undefined ||
    teamCountOf(condition, side) !== undefined
  );
}

/** Types damage-pertinents SANS chemin d'application → unresolved, par raison. */
const UNRESOLVED_REASONS: Record<string, string> = {
  BT_LIMIT_DMG_TURN: 'plafond de dégâts par tour non simulé — contribution 0',
  BT_STAT_PREMIUM: 'stat premium hors passif de fiche (conditionnelle, enrage) — contribution 0',
};

/**
 * La ligne est-elle un passif de FICHE, donc portée par `Monster.statPremium`
 * (datagen, spec monstre `statPremiumOf`) ? `BT_STAT_PREMIUM` de création
 * `PASSIVE`, sur `ME`, ou sur `MY_TEAM` sans condition (une `MY_TEAM` revient
 * en `CBuff` au combat, sa condition y est lue). Le moteur la verse au canal
 * de stat de la cible : la compter ici serait un double. Les lignes de
 * niveau > 1 d'un même buff (ex. `2000065_2_2`, niveaux 1, 3 et 4, chez
 * 62005205) ne sont jamais posées sur un monstre, dont les skills sont au
 * niveau 1 : tues aussi.
 */
export function statPremiumCovered(
  row: Pick<
    NonNullable<DamageBuffsData['buffs'][string]>[number],
    'type' | 'targetType' | 'createType' | 'conditionType'
  >,
): boolean {
  if (row.type !== 'BT_STAT_PREMIUM' || row.createType !== 'PASSIVE') return false;
  if (row.targetType === 'ME') return true;
  return row.targetType === 'MY_TEAM' && row.conditionType === undefined;
}

/**
 * Stats du DÉFENSEUR que le pipeline consomme (les 4 entrées cibles du
 * rapport) : un `BT_STAT` d'ENRAGE sur l'une d'elles devient une entrée —
 * inputs.ts l'applique aux stats de la cible par l'identité § 16.1 (A = 0
 * pour un monstre : `stat' = trunc((stat + buffVal) × (1000 + buffRate) /
 * 1000)`). Ex. Common_Rage_Buff_3 : DMG Reduce +40 pts pendant l'enrage.
 */
const DEFENDER_STAT_CHANNEL = new Set([
  'ST_HP',
  'ST_DEF',
  'ST_DMG_REDUCE_RATE',
  'ST_E_CRI_DMG_REDUCE',
]);

type BuffRow = NonNullable<DamageBuffsData['buffs'][string]>[number];

/**
 * Une ligne de buff → entrée classée, raison de non-application, ou rien
 * (hors périmètre). Le canal de STAT du défenseur n'est ouvert qu'aux lignes
 * posées EN COMBAT (enrage, rang, break) : celles du kit sont de la fiche.
 */
function classifyRow(
  skillId: string,
  buffId: string,
  row: BuffRow,
  opts: { rage?: boolean; added?: AddedBuffOrigin } = {},
): { entry?: BossPassiveEntry; reason?: string } {
  const target = row.targetType ?? '';
  const { rage, added } = opts;
  // Option de rang en `BT_STAT_PREMIUM` (réduction de dégâts de la
  // Singularity) : posée par `CBuffManager.CreateBuff` au passage de rang,
  // elle entre au canal de stat comme un BT_STAT — jamais dans la fiche.
  const isStat = row.type === 'BT_STAT' || (added === 'rank' && row.type === 'BT_STAT_PREMIUM');
  const classify = (): {
    side?: BossPassiveEntry['side'];
    reason?: string;
    targetClass?: string;
    targetElement?: Element;
  } => {
    if (target.startsWith('ENEMY_TEAM')) {
      // Équipe du JOUEUR : les canaux de stats § 16.1 (et leur renfort
      // ENHANCE § 14.1) et les bonus de dégâts § 9.1 jouent sur les coups —
      // soins/CP/boucliers sur l'équipe : hors périmètre. Un BT_STAT sans stat
      // est un marqueur d'état.
      if (row.type === 'BT_STAT' ? row.stat === undefined : !STAT_ENHANCE_TYPES.has(row.type))
        if (!TEAM_DAMAGE_TYPES.has(row.type)) return {};
      if (target === 'ENEMY_TEAM') return { side: 'attacker' };
      // ENEMY_TEAM_<CLASSE> : l'attaquant seulement s'il est de la classe.
      const targetClass = teamClassOf(target);
      if (targetClass !== undefined) return { side: 'attacker', targetClass };
      const targetElement = TEAM_ELEMENT_TARGETS[target];
      if (targetElement !== undefined) return { side: 'attacker', targetElement };
      return { reason: `cible ${target} — sélection d'équipe situationnelle, non attribuable` };
    }
    if (target === 'ME' || target === 'MY_TEAM') {
      // Passif de fiche : versé par le moteur depuis `Monster.statPremium`.
      if (added === undefined && statPremiumCovered(row)) return {};
      if (DEFENDER_TYPES.has(row.type) || STAT_ENHANCE_TYPES.has(row.type))
        return { side: 'defender' };
      // DoT subis renforcés ou réduits (§ 11), ex. rangs EX de la Singularity.
      if (DOT_ENHANCE_TYPES.has(row.type)) return { side: 'defender' };
      // Un BT_STAT permanent ou posé en combat, sur une stat que le rapport
      // consomme côté cible, devient une entrée (inputs.ts l'applique par
      // l'identité § 16.1).
      const standing = row.type === 'BT_STAT' && row.turnDuration === -1;
      if ((rage || added !== undefined || standing) && isStat && row.stat !== undefined) {
        const read =
          DEFENDER_STAT_CHANNEL.has(row.stat) ||
          // Break : RES à 0, lue par le jet de pose des débuffs (§ 5).
          (added === 'break' && row.stat === 'ST_BUFF_RESIST');
        return read ? { side: 'defender' } : {}; // stat hors rapport (SPD…) : sans effet sur les dégâts reçus
      }
      // Break sans stat ni valeur : marqueur d'état, sans effet propre.
      if (added === 'break' && row.type === 'BT_STAT') return {};
      const known = UNRESOLVED_REASONS[row.type];
      if (known !== undefined) return { reason: known };
      if (row.type === 'BT_STAT')
        return { reason: 'stat du défenseur à durée limitée — contribution 0' };
      return {}; // BT_DMG* sortants du boss : jamais calculés (§ 1)
    }
    return {};
  };
  const { side, reason: typeReason, targetClass, targetElement } = classify();
  if (typeReason !== undefined) return { reason: typeReason };
  if (side === undefined) return {};

  // Buff qui MONTE : sa condition est l'ÉVÉNEMENT qui pose un stack (le joueur
  // déclare les stacks) — sauf un nombre d'alliés, qui se vérifie.
  const maxStacks = isStackingRow(row) ? row.stackCount : undefined;
  const condition =
    maxStacks !== undefined &&
    row.conditionType !== undefined &&
    teamCountOf(row.conditionType, side) === undefined
      ? undefined
      : row.conditionType;
  const stateful = condition !== undefined && BOSS_STATE_CONDITIONS.has(condition);
  if (
    condition !== undefined &&
    !stateful &&
    condition !== 'OWNER_RAGE' &&
    !isEvaluable(condition, side)
  )
    return { reason: `condition ${condition} non évaluable statiquement` };

  // Skill du coup — sur une ligne d'ENRAGE, le champ nomme le skill du boss qui
  // la pose (`SKT_RAGE_ENTER1`), pas une restriction.
  let callers: string[] | undefined;
  if (!rage && row.callerSkillType !== undefined && row.callerSkillType !== 'SKT_ALL') {
    callers = row.callerSkillType.split(',').filter((c) => REPORT_SKILLS.has(c.trim()));
    if (!callers.length)
      return {
        reason: `réservé à ${row.callerSkillType} (hors des lignes du rapport) — contribution 0`,
      };
  }
  return {
    entry: {
      skillId,
      buffId,
      side,
      buff: {
        type: isStat ? 'BT_STAT' : row.type,
        ...(row.stat !== undefined ? { stat: row.stat } : {}),
        ...(row.applyingType !== undefined ? { applyingType: row.applyingType } : {}),
        ...(row.value !== undefined ? { value: row.value } : {}),
        // Buff VISIBLE et polarité : ce que lit le renfort ENHANCE (§ 14.1).
        ...(row.tooltipId ? { tooltipId: row.tooltipId } : {}),
        ...(isDebuffType(row.buffDebuffType) ? { debuff: true } : {}),
      },
      ...(condition !== undefined ? { condition } : {}),
      ...(row.conditionValue !== undefined ? { conditionValue: row.conditionValue } : {}),
      ...(targetClass !== undefined ? { targetClass } : {}),
      ...(targetElement !== undefined ? { targetElement } : {}),
      ...(rage ? { rage: true as const } : {}),
      ...(added !== undefined ? { added } : {}),
      ...(callers !== undefined ? { callers } : {}),
      ...(stateful ? { stateful: true as const } : {}),
      ...(maxStacks !== undefined ? { maxStacks } : {}),
    },
  };
}

/** Ligne de passif qui MONTE en combat sur l'équipe du joueur : permanente et
 *  empilable. */
function isStackingRow(row: BuffRow): row is BuffRow & { stackCount: number } {
  return (
    row.createType !== 'PASSIVE' &&
    row.createType !== 'PASSIVE2' &&
    row.turnDuration === -1 &&
    (row.stackCount ?? 1) > 1 &&
    (row.targetType ?? '').startsWith('ENEMY_TEAM')
  );
}

/** Ligne d'un passif en place pendant tout le combat : chargée avec le kit,
 *  posée à l'entrée en combat sur l'équipe, ou posée une fois pour toutes
 *  (`TurnDuration` −1) à l'entrée ou au premier skill. */
function isStandingRow(row: BuffRow): boolean {
  if (row.createType === 'PASSIVE' || row.createType === 'PASSIVE2') return true;
  if ((row.stackCount ?? 1) > 1) return false;
  const spawn = row.createType === 'ON_SPAWN' || row.createType === 'ON_SPAWN2';
  if (spawn && (row.targetType ?? '').startsWith('ENEMY_TEAM')) return true;
  return (spawn || row.createType === 'SKILL_START') && row.turnDuration === -1;
}

/**
 * Stats ATTAQUANT que le pipeline consomme TOUJOURS pour un MONTANT : ATK
 * (facteurs § 8), CDMG (branche crit § 7.5), pierce/damage_boost (agrégats § 9).
 * Les AUTRES stats ne pèsent un montant que si le SCÉNARIO les lit — swap
 * d'attaque § 10.1, familles `*_STAT` § 9.1 (ex. 2000067_2_6 : +50 % du taux
 * CRIT en dégâts), contexte PV § 14 — détecté par inputs.ts dans les buffs
 * actifs (`attackerAmountStats` du rapport). Crit CHANCE et buff chance hors
 * lecture de kit ne pèsent que sur des PROBABILITÉS de branche (§ 4).
 */
export const BASE_AMOUNT_STATS: readonly string[] = [
  'ST_ATK',
  'ST_CRITICAL_DMG_RATE',
  'ST_PIERCE_POWER_RATE',
  'ST_DMG_BOOST',
];

/**
 * L'entrée peut-elle changer un MONTANT de dégâts affiché ? — filtre des
 * chips du panneau contexte (Sevih 17/08/2026 : « les crit chance
 * n'interviennent pas dans les dégâts » — sauf quand le kit les lit, cf.
 * 2000067) : le moteur GARDE l'entrée (la crit chance du scénario nourrit
 * P(crit) § 4), seul l'affichage la tait. `amountStats` = les stats lues par
 * le scénario COURANT (`attackerAmountStats` du rapport, base sans rapport).
 * Côté défenseur, feedRow ne laisse déjà passer que les canaux consommés.
 */
export function passiveAffectsDamageAmount(
  e: BossPassiveEntry,
  amountStats: ReadonlySet<string>,
): boolean {
  if (e.side === 'defender') return true;
  if (e.buff.type !== 'BT_STAT') return true;
  return e.buff.stat !== undefined && amountStats.has(e.buff.stat);
}

/**
 * Les passifs STATIQUES d'un monstre preset — conditions NON évaluées (le
 * wrapper serveur s'en sert pour bâtir des props légères, le moteur les
 * évalue via `bossPassiveActive`). `undefined` si le monstre est inconnu
 * des tables targets.
 */
export function staticBossPassives(
  monsterId: string,
  targets: DamageTargetsData,
  buffs: DamageBuffsData,
): BossPassivesStatic | undefined {
  const monster = targets.targets[monsterId];
  if (!monster) return undefined;

  const entries: BossPassiveEntry[] = [];
  const unresolved: BossPassivesStatic['unresolved'] = [];
  const feedRow = (skillId: string, buffId: string, row: BuffRow, rage: boolean): void => {
    const { entry, reason } = classifyRow(skillId, buffId, row, { rage });
    if (reason !== undefined) unresolved.push({ buffId, reason });
    if (entry) entries.push(entry);
  };
  // Un même BuffID listé deux fois (ex. `guild_raid_common_10` dans le
  // passif 170057 des raids de guilde) ne fait qu'UNE instance sans
  // `IsIDOverlap` : la seconde pose retrouve la première (`CBuff`,
  // `FindBuff(BuffID)`) — seules les lignes à `IsIDOverlap` se cumulent.
  const fed = new Set<string>();
  for (const ref of monster.skills) {
    const skill = targets.skills[ref.id];
    if (!skill) continue;
    const isPassive = skill.subType === 'PASSIVE';
    // Skill d'ENRAGE (`SKT_RAGE_ENTER*`) : ses buffs sont POSÉS quand le boss
    // s'enrage — gatés par la coche du scénario, jamais devinés. Les durées
    // (3 tours…) ne sont pas simulées : « enragé » = ils sont actifs.
    const isRage = skill.type.startsWith('SKT_RAGE_ENTER');
    if (!isPassive && !isRage) continue;
    // 650/650 passifs de boss preset sont mono-niveau (garde datagen) — le
    // niveau unique est LE niveau appliqué.
    const level = skill.levels[0];
    if (!level) continue;
    for (const buffId of level.buffIds) {
      const rows = buffs.buffs[buffId] ?? [];
      if (fed.has(buffId) && !rows.some((r) => r.isIdOverlap === true)) continue;
      fed.add(buffId);
      for (const row of rows) {
        // Passif : seules les lignes en place tout le combat ou empilables
        // comptent (le reste est dynamique — état de combat). Enrage : les
        // lignes sont posées au cast du skill d'enrage, quel que soit leur
        // createType.
        if (isPassive && !isRage && !isStandingRow(row) && !isStackingRow(row)) continue;
        feedRow(ref.id, buffId, row, isRage);
      }
    }
  }
  // « N'a pas le buff X » dont le contraire est une autre entrée du boss : une
  // seule déclaration pour les deux, sinon aucune ne serait remplie.
  for (const e of entries) {
    if (!e.condition?.endsWith('_HAS_NOT_BUFF')) continue;
    const has = e.condition.replace('_HAS_NOT_BUFF', '_HAS_BUFF');
    const twin = entries.find(
      (o) => o.side === e.side && o.condition === has && o.conditionValue === e.conditionValue,
    );
    if (!twin) {
      e.assumed = true;
      continue;
    }
    e.unless = twin.buffId;
    delete e.stateful;
  }
  return { entries, unresolved };
}

/** Buffs de break COMMUNS (dégâts subis, esquive, RES) — ceux d'une cible sans
 *  kit connu (saisie manuelle) ; un monstre porte les siens (`rage`). */
export const COMMON_BREAK_BUFFS = ['BID_BREAK_1', 'BID_BREAK_2', 'BID_BREAK_3'];

/**
 * Les buffs que le CONTENU et le break ajoutent au kit (cf. en-tête) —
 * `breakBuffIds` : ceux d'une cible EN BREAK, vide sinon. Une option absente de
 * buffs.json est signalée, jamais tue. Les buffs d'un rang
 * remplacent ceux du précédent (`CBuff`, recouvrement par type) : seules les
 * options du rang CHOISI comptent, jamais la somme des rangs franchis.
 */
export function addedBossPassives(
  breakBuffIds: readonly string[],
  added: BossAddedBuffs | undefined,
  buffs: DamageBuffsData,
): BossPassivesStatic {
  const entries: BossPassiveEntry[] = [];
  const unresolved: BossPassivesStatic['unresolved'] = [];
  const feed = (buffId: string, origin: AddedBuffOrigin): void => {
    const rows = buffs.buffs[buffId];
    if (!rows?.length) {
      unresolved.push({ buffId, reason: 'buff absent des tables — contribution 0' });
      return;
    }
    const { entry, reason } = classifyRow(origin, buffId, rows[0], { added: origin });
    if (reason !== undefined) unresolved.push({ buffId, reason });
    if (entry) entries.push(entry);
  };
  for (const id of added?.rankOptions ?? []) feed(id, 'rank');
  if (added?.exBuff !== undefined) feed(added.exBuff, 'ex_buff');
  for (const id of breakBuffIds) feed(id, 'break');
  return { entries, unresolved };
}

/** Ce que voit une condition élémentaire sur UN coup. */
export interface ElementConditionContext {
  attackerElement: Element;
  defenderElement: Element;
  /** L'attaquant porte `BT_DMG_ELEMENT_SUPERIORITY` sur CE coup — le même
   *  drapeau que le taux élémentaire § 6 (`collectCombatFlags`). */
  forcedSuperiority?: boolean;
}

/**
 * LA fonction de condition élémentaire (passifs de boss, équipement, kit,
 * calculateur) — `undefined` si la condition n'est pas élémentaire (à
 * l'appelant d'en décider).
 *
 * - `ATTACKER_ELEMENT_WIN/EQUAL/LOSE` : `CheckElementWin` — la supériorité
 *   FORCÉE de l'attaquant rend « attaquant gagnant » d'office ; l'infériorité
 *   forcée n'y joue pas (spec § 16.3). Sinon MÊME relation que le taux § 6
 *   (`getElementSuperiority`) : l'enum n'a que trois valeurs, EQUAL couvre
 *   tout ce qui n'est ni avantage ni désavantage.
 * - `TARGET_ELEMENT` : égalité STRICTE (`CheckElementEqual`) de l'élément de
 *   l'ADVERSAIRE du porteur du buff avec `ConditionValue` — absente = 0 =
 *   `CET_EARTH` (l'extracteur omet les zéros). `holder` = côté du PORTEUR :
 *   `defender` pour un passif de boss (l'élément lu est celui de
 *   l'attaquant), `attacker` pour un buff d'équipement ou de kit (celui de la
 *   cible).
 */
export function elementConditionMet(
  condition: string,
  conditionValue: number | undefined,
  ctx: ElementConditionContext,
  holder: 'attacker' | 'defender',
): boolean | undefined {
  if (!ELEMENT_CONDITIONS.has(condition)) return undefined;
  if (condition === 'TARGET_ELEMENT') {
    const opponent = holder === 'defender' ? ctx.attackerElement : ctx.defenderElement;
    return opponent === ((conditionValue ?? 0) as Element);
  }
  const sup = ctx.forcedSuperiority
    ? ElementSuperiority.AttackerWin
    : getElementSuperiority(ctx.attackerElement, ctx.defenderElement);
  if (condition === 'ATTACKER_ELEMENT_WIN') return sup === ElementSuperiority.AttackerWin;
  if (condition === 'ATTACKER_ELEMENT_LOSE') return sup === ElementSuperiority.AttackerLose;
  return sup === ElementSuperiority.Equal;
}

/** Le scénario contre lequel s'évalue un passif de boss. */
export interface BossPassiveContext extends ElementConditionContext {
  /** Classe `CCT_*` de l'attaquant — cibles `ENEMY_TEAM_<CLASSE>`. */
  attackerClass?: string;
  /** Boss déclaré enragé (coche, z `en`). */
  enraged?: boolean;
  /** Cible déclarée en break (coche, z `bk`). */
  broken?: boolean;
  /** Équipe du joueur, attaquant COMPRIS — absente = l'attaquant seul. */
  team?: readonly { element: Element; class?: string }[];
  /** PV actuels en % (100 par défaut). */
  attackerHpPct?: number;
  defenderHpPct?: number;
  /** Conditions d'état déclarées remplies (buffIds, z `cs`). */
  metConditions?: ReadonlySet<string>;
  /** Stacks déclarés par buffId (z `ab`). */
  buffStacks?: Readonly<Record<string, number>>;
  /** Buffs (`ToolTipID`) que les chips posent sur chaque combattant. */
  attackerTooltips?: ReadonlySet<number>;
  defenderTooltips?: ReadonlySet<number>;
  /** Portée (`SINGLE`, `ALL`…) des skills de l'attaquant, par type `SKT_*`. */
  skillRanges?: Readonly<Record<string, string | undefined>>;
}

/** La condition est-elle remplie, la déclaration du joueur mise à part ?
 *  `undefined` = état de combat, à lui de le dire. */
function conditionMet(e: BossPassiveEntry, ctx: BossPassiveContext): boolean | undefined {
  const { condition, side } = e;
  if (condition === undefined) return true;
  if (condition === 'OWNER_RAGE') return ctx.enraged === true;
  if (SKILL_CONDITIONS[condition] !== undefined) return true; // porté par `callers`
  const value = e.conditionValue ?? 0;
  if (condition.startsWith('ATTACKER_ELEMENT_'))
    return elementConditionMet(condition, value, ctx, 'defender') ?? false;
  const attacker = conditionSubject(condition, side) === 'attacker';
  const count = teamCountOf(condition, side);
  if (count !== undefined) {
    const team = ctx.team ?? [{ element: ctx.attackerElement, class: ctx.attackerClass }];
    // `==`, jamais « au moins » : 4 Fire ne remplit pas « 3 Fire ».
    return (
      team.filter((m) =>
        'element' in count ? m.element === count.element : m.class === count.class,
      ).length === value
    );
  }
  if (condition.endsWith('_HAS_BUFF')) {
    const worn = attacker ? ctx.attackerTooltips : ctx.defenderTooltips;
    return worn?.has(value) === true ? true : undefined;
  }
  if (condition.endsWith('_HAS_NOT_BUFF')) {
    const worn = attacker ? ctx.attackerTooltips : ctx.defenderTooltips;
    return worn?.has(value) === true ? false : undefined;
  }
  if (condition.endsWith('_ELEMENT'))
    return (attacker ? ctx.attackerElement : ctx.defenderElement) === (value as Element);
  if (condition.endsWith('_CLASS'))
    return attacker && ctx.attackerClass !== undefined && CLASS_ENUM[ctx.attackerClass] === value;
  if (/_HPRATE_(OVER|UNDER)$/.test(condition)) {
    const permille = ((attacker ? ctx.attackerHpPct : ctx.defenderHpPct) ?? 100) * 10;
    return condition.endsWith('_OVER') ? permille > value : permille <= value;
  }
  return undefined;
}

/** Les conditions qui ne dépendent pas d'une déclaration : enrage, classe et
 *  élément visés. */
function inScope(e: BossPassiveEntry, ctx: BossPassiveContext): boolean {
  if (e.rage === true && ctx.enraged !== true) return false;
  if (e.targetElement !== undefined && e.targetElement !== ctx.attackerElement) return false;
  return e.targetClass === undefined || e.targetClass === ctx.attackerClass;
}

/** Un passif de boss est-il actif sur ce coup ? L'enrage, un état de combat et
 *  des stacks ne sont JAMAIS devinés : sans déclaration, l'entrée est tue. */
export function bossPassiveActive(
  e: BossPassiveEntry,
  ctx: BossPassiveContext,
  entries: readonly BossPassiveEntry[] = [],
): boolean {
  if (!inScope(e, ctx)) return false;
  if (e.maxStacks !== undefined && (ctx.buffStacks?.[e.buffId] ?? 0) < 1) return false;
  if (e.unless !== undefined) {
    const twin = entries.find((o) => o.buffId === e.unless);
    return twin === undefined || !bossPassiveActive(twin, ctx);
  }
  return (
    conditionMet(e, ctx) ?? (ctx.metConditions?.has(e.buffId) === true) !== (e.assumed === true)
  );
}

/**
 * Une condition vue de l'ATTAQUANT, pour l'affichage : `OWNER_…` parle de lui,
 * `TARGET_…` du boss, quel que soit le porteur du buff (les libellés du
 * calculateur disent « Self » et « Target » dans ce sens).
 */
export function conditionForAttacker(
  e: Pick<BossPassiveEntry, 'condition' | 'side'>,
): string | undefined {
  const { condition, side } = e;
  if (condition === undefined || condition === 'OWNER_RAGE') return condition;
  // Le coup de l'attaquant, quel que soit celui chez qui le client le lit.
  if (condition.endsWith('_RUN_COUNTER')) return 'OWNER_RUN_COUNTER';
  const subject = conditionSubject(condition, side);
  if (subject === undefined) return condition;
  return condition.replace(/^[A-Z]+_/, subject === 'attacker' ? 'OWNER_' : 'TARGET_');
}

/**
 * Les passifs ÉVALUÉS contre le scénario (éléments, classe, enrage, break,
 * supériorité forcée GLOBALE de l'attaquant) — la réévaluation par coup
 * (supériorité forcée d'un seul skill) est faite par inputs.ts. Les buffs
 * ajoutés au kit suivent ceux du kit : l'index des entrées de
 * `staticBossPassives` reste celui des chips de l'UI.
 */
export function resolveBossPassives(
  monsterId: string,
  targets: DamageTargetsData,
  buffs: DamageBuffsData,
  ctx: BossPassiveContext,
  added?: BossAddedBuffs,
): BossPassivesInfo | undefined {
  const stat = staticBossPassives(monsterId, targets, buffs);
  if (!stat) return undefined;
  const more = addedBossPassives(
    ctx.broken === true ? (targets.targets[monsterId]?.rage?.breakBuffIds ?? []) : [],
    added,
    buffs,
  );
  return evaluateBossPassives(
    {
      entries: [...stat.entries, ...more.entries],
      unresolved: [...stat.unresolved, ...more.unresolved],
    },
    ctx,
  );
}

/** Entrées statiques → entrées évaluées contre le scénario. */
export function evaluateBossPassives(
  stat: BossPassivesStatic,
  ctx: BossPassiveContext,
): BossPassivesInfo {
  return {
    entries: stat.entries.map((e) => {
      const n = e.maxStacks !== undefined ? (ctx.buffStacks?.[e.buffId] ?? 0) : 0;
      const callers = callersOf(e, ctx);
      const open =
        (e.stateful === true || e.maxStacks !== undefined) &&
        inScope(e, ctx) &&
        conditionMet(e, ctx) !== false;
      return {
        ...e,
        ...(n > 0 ? { buff: { ...e.buff, stacks: Math.min(n, e.maxStacks!) } } : {}),
        ...(callers !== undefined ? { callers } : {}),
        ...(open ? { declarable: true as const } : {}),
        active: callers?.length !== 0 && bossPassiveActive(e, ctx, stat.entries),
      };
    }),
    unresolved: stat.unresolved,
  };
}

/** Skills de l'attaquant sur lesquels l'entrée joue (`CallerSkillType` ∩
 *  condition de skill) — `undefined` = tous. */
function callersOf(e: BossPassiveEntry, ctx: BossPassiveContext): string[] | undefined {
  const kind = e.condition !== undefined ? SKILL_CONDITIONS[e.condition] : undefined;
  if (kind === undefined) return e.callers;
  const matching =
    kind === 'S123'
      ? S123
      : Object.entries(ctx.skillRanges ?? {})
          .filter(([, range]) => range === kind)
          .map(([type]) => type);
  return e.callers ? matching.filter((c) => e.callers!.includes(c)) : matching;
}
