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
 *   - effet TEMPORAIRE du boss sur sa propre défense (« −50 % DEF, 4 tours »,
 *     posé par un événement du combat) : `turns`, à déclarer (z `cs`) ;
 *   - toute autre condition : `unresolved`, contribution 0.
 *
 * Buff de GROUPE sur l'équipe du joueur (`BT_GROUP`, World Boss) : la ligne
 * teste chaque héros (sa classe, son élément) et pose son buff ENFANT sur
 * toute l'équipe, au nom du boss. L'effet suit donc la COMPOSITION (`perTeam` :
 * Venion donne +500 % CRIT DMG à tous par Striker, 4 stacks au plus).
 *
 * Buffs AJOUTÉS au kit (`addedBossPassives`, en queue des entrées) : les
 * options du RANG et l'EX Buff de la Dimensional Singularity (singularity.ts),
 * la Regional Resonance du Very Hard, le tier et les effets tirés du Chaos Rift
 * (content-rules.ts, origine `rank` elle aussi),
 * les GEAS du boss principal de Guild Raid, et les buffs de BREAK de la cible
 * (`breakBuffIds`, coche « Break »). Un geas `buff_boss` est posé sur le boss,
 * un geas `buff_character` sur CHAQUE héros (`CDungeonScene`,
 * `SetGuildRaidBuffTempletList`) : dans ce second cas `ME` est le héros et
 * `ENEMY_TEAM` le boss (`heroRow`).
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
 *   - `BT_STAT` sur `ME` : compté quand il est PERMANENT (`TurnDuration` −1),
 *     posé par l'enrage ou déclaré (`turns`), sur une stat que le rapport
 *     consomme (DEFENDER_STAT_CHANNEL) — inputs.ts l'applique aux stats de la
 *     cible par l'identité § 16.1 ;
 *   - créations dynamiques (`ON_TURN`, `SKILL_FINISH`…) : boucliers, drains —
 *     état de combat, pas des passifs statiques → ignorés, sauf un buff posé à
 *     l'entrée en combat ou permanent (`isStandingRow`) et les stacks
 *     ci-dessus ; les lignes du skill d'enrage échappent à ce filtre (posées
 *     AU CAST de l'enrage, cf. `rage`).
 */

import { isDebuffType, isPassiveCrit, STAT_ENHANCE_TYPES, type ActiveBuff } from './aggregate';
import { getElementSuperiority } from './formula';
import { Element, ElementSuperiority, TARGET_OWN_STATS, REPORT_SKILL_TYPES } from './types';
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
  /** Buff donné par CHAQUE héros d'un élément ou d'une classe (attaquant
   *  compris), jusqu'à `max` fois. */
  perTeam?: { element?: Element; class?: string; max: number };
  /** Effet temporaire posé par un événement du combat, en tours : actif
   *  seulement déclaré (`stateful`). */
  turns?: number;
  /**
   * Buff posé par le skill d'ENRAGE du boss (`SKT_RAGE_ENTER*`) — actif
   * seulement quand le scénario déclare le boss enragé (coche, z `en`).
   * Les durées de tour ne sont pas simulées : enragé = buffs d'enrage actifs.
   */
  rage?: true;
}

/** D'où vient un buff que le kit du boss ne porte pas : option de son rang,
 *  EX Buff (équipe du joueur), geas, buff de break (actif cible en break). */
export type AddedBuffOrigin = 'rank' | 'ex_buff' | 'geas' | 'break';

/** Buffs d'un geas (`glossaries.geas`) et qui les porte. */
export interface GeasBuffs {
  id: string;
  holder: 'boss' | 'hero';
  buffIds: readonly string[];
}

/** Buffs (ids de buffs.json) ajoutés au kit d'une cible par le contenu. */
export interface BossAddedBuffs {
  rankOptions?: readonly string[];
  exBuff?: string;
  geas?: readonly GeasBuffs[];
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
  /** Actif, mais le jeu ne garde que cet autre buff : buffId d'un passif du boss
   *  (`replacedPassives`) ou clé de la chip de cible cochée. Contribution 0. */
  replacedBy?: string;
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
  13: 'ST_ACCURACY',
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

/** Renforts de DoT lus chez le boss qui les subit (§ 11), et ses plafonds :
 *  tick de CURSE (`BT_DOT_CURSE_CAP`), perte de PV (`BT_REVERSE_HEAL_CAP`,
 *  § 14.5) et détonation (`BT_IMMEDIATELY_*_CAP`, § 14.6). */
const DOT_ENHANCE_TYPES = new Set([
  'BT_DOT_CURSE_CAP',
  'BT_REVERSE_HEAL_CAP',
  // Plafonds de détonation (§ 14.6) : par type, ou tous types.
  'BT_IMMEDIATELY_ALL_CAP',
  'BT_IMMEDIATELY_BURN_CAP',
  'BT_IMMEDIATELY_BLEED_CAP',
  'BT_IMMEDIATELY_POISON_CAP',
  'BT_IMMEDIATELY_LIGHTNING_CAP',
  'BT_IMMEDIATELY_CURSE_CAP',
  'BT_IMMEDIATELY_2000092_CAP',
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
  'BT_DMG_KILL_COUNT_STACK',
  // Avantage élémentaire forcé (§ 6) et dégâts de jauge (§ 11) : mêmes
  // collecteurs que les buffs d'équipement et de kit.
  'BT_DMG_ELEMENT_SUPERIORITY',
  'BT_WG_DMG',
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
  // ATK, SPD, EFF du boss : lues par `BT_DMG_TARGET_STAT` seulement.
  ...Object.keys(TARGET_OWN_STATS),
]);

type BuffRow = NonNullable<DamageBuffsData['buffs'][string]>[number];

/** Effets du porteur lus au coup avec `CheckAvailable()` sans skill (client,
 *  `CCharacterBattle` : réductions de dégâts, réduction finale, jauge). */
const READ_ON_HIT_TYPES: ReadonlySet<string> = new Set([
  'BT_DMG_REDUCE',
  'BT_DMG_REDUCE_MY_TEAM_INCREASE',
  'BT_DOT_PUNISH',
  'BT_DMG_REDUCE_FINAL',
  'BT_DMG_REDUCE_FINAL_MY_TEAM_INCREASE',
  'BT_WG_DMG_REDUCE',
  'BT_WG_INVINCIBLE',
]);

/**
 * Une ligne de buff → entrée classée, raison de non-application, ou rien
 * (hors périmètre). Le canal de STAT du défenseur n'est ouvert qu'aux lignes
 * posées EN COMBAT (enrage, rang, break) : celles du kit sont de la fiche.
 */
function classifyRow(
  skillId: string,
  buffId: string,
  row: BuffRow,
  opts: {
    rage?: boolean;
    added?: AddedBuffOrigin;
    perTeam?: BossPassiveEntry['perTeam'];
  } = {},
): { entry?: BossPassiveEntry; reason?: string } {
  const target = row.targetType ?? '';
  const { rage, added, perTeam } = opts;
  const turns = rage || added !== undefined ? undefined : timedTurns(row);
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
      if (
        (rage || added !== undefined || standing || turns !== undefined) &&
        isStat &&
        row.stat !== undefined
      ) {
        const read =
          DEFENDER_STAT_CHANNEL.has(row.stat) ||
          // RES, lue par le jet de pose des débuffs (§ 5) : à 0 en break,
          // changée par un geas ou par un tier du Chaos Rift.
          (added !== undefined && row.stat === 'ST_BUFF_RESIST');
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
  // `perTeam` : la condition a déjà trié les héros qui donnent le buff.
  const condition =
    perTeam !== undefined ||
    (maxStacks !== undefined &&
      row.conditionType !== undefined &&
      teamCountOf(row.conditionType, side) === undefined)
      ? undefined
      : row.conditionType;
  // Effet temporaire : sa condition est l'ÉVÉNEMENT qui le pose, déclaré.
  const stateful =
    turns !== undefined || (condition !== undefined && BOSS_STATE_CONDITIONS.has(condition));
  if (
    condition !== undefined &&
    !stateful &&
    condition !== 'OWNER_RAGE' &&
    !isEvaluable(condition, side)
  )
    return { reason: `condition ${condition} non évaluable statiquement` };

  // Réduction portée par le BOSS et lue quand on le frappe (`FindBuffDamageReduce`,
  // `GetBuffDamgeFinalReduce`, jauge) : `CheckAvailable` teste le skill EN COURS
  // du porteur, toujours SKT_NONE quand il est frappé (`OnReturnFinishAll`).
  // Réservée à un de ses skills, elle ne compte donc jamais (Regina
  // `4500288_2_3`, −300 % au S2 ; inventaire datagen du 20/12/2026).
  if (
    side === 'defender' &&
    READ_ON_HIT_TYPES.has(row.type) &&
    row.callerSkillType !== undefined &&
    row.callerSkillType !== 'SKT_ALL' &&
    row.callerSkillType !== 'SKT_NONE'
  )
    return {
      reason: `réservé à ${row.callerSkillType} du boss, lu quand il est frappé (sans skill en cours) — ne compte jamais`,
    };
  // Skill du coup — sur une ligne d'ENRAGE, le champ nomme le skill du boss qui
  // la pose (`SKT_RAGE_ENTER1`), pas une restriction. De même un effet
  // temporaire : une fois posé, il vaut pour tous les coups reçus.
  let callers: string[] | undefined;
  if (
    !rage &&
    turns === undefined &&
    row.callerSkillType !== undefined &&
    row.callerSkillType !== 'SKT_ALL'
  ) {
    callers = row.callerSkillType.split(',').filter((c) => REPORT_SKILL_TYPES.has(c.trim()));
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
        ...(isPassiveCrit(row) ? { passive: true as const } : {}),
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
      ...(perTeam !== undefined ? { perTeam } : {}),
      ...(turns !== undefined ? { turns } : {}),
    },
  };
}

/** Durée d'un effet TEMPORAIRE que le boss pose sur sa propre défense, sans
 *  stacks — `undefined` pour toute autre ligne. */
function timedTurns(row: BuffRow): number | undefined {
  if (row.createType === 'PASSIVE' || row.createType === 'PASSIVE2') return undefined;
  if ((row.turnDuration ?? -1) <= 0 || (row.stackCount ?? 1) > 1) return undefined;
  if (row.targetType !== 'ME' && row.targetType !== 'MY_TEAM') return undefined;
  const defends =
    row.type === 'BT_STAT'
      ? DEFENDER_STAT_CHANNEL.has(row.stat ?? '')
      : row.type.startsWith('BT_DMG_REDUCE') && DEFENDER_TYPES.has(row.type);
  return defends ? row.turnDuration : undefined;
}

/** Élément ou classe testé par une condition `OWNER_ELEMENT`/`OWNER_CLASS`
 *  (`CASTER_…` pour un geas, posé par le héros sur lui-même). */
function memberOf(row: BuffRow): { element: Element } | { class: string } | undefined {
  const value = row.conditionValue ?? 0;
  if (/^(OWNER|CASTER)_ELEMENT$/.test(row.conditionType ?? ''))
    return { element: value as Element };
  if (!/^(OWNER|CASTER)_CLASS$/.test(row.conditionType ?? '')) return undefined;
  const cls = Object.keys(CLASS_ENUM).find((c) => CLASS_ENUM[c] === value);
  return cls !== undefined ? { class: cls } : undefined;
}

/**
 * Les buffs enfants d'un `BT_GROUP` posé sur l'équipe du joueur, quand ils
 * visent TOUTE l'équipe : un par héros qui remplit la condition du groupe. Le
 * boss en est le lanceur (`CBuffManager.CreateBuff(enfant, Caster, Owner)`) et
 * sa condition propre (`CASTER_HAS_BUFF` : marqueur d'un tour du boss) n'est
 * lue qu'à la POSE — `CStatValue.SetBuffValue` additionne ensuite sans la
 * retester —, elle ne dit donc que « une seule distribution ». Vide pour tout
 * autre groupe.
 */
function teamGroupRows(
  row: BuffRow,
  buffs: DamageBuffsData,
): { buffId: string; row: BuffRow; perTeam: NonNullable<BossPassiveEntry['perTeam']> }[] {
  if (row.type !== 'BT_GROUP' || row.targetType !== 'ENEMY_TEAM') return [];
  const member = memberOf(row);
  const group = buffs.groups?.[String(row.value ?? '')];
  if (!member || !group || (group.buffIds.length > 1 && group.all !== true)) return [];
  return group.buffIds.flatMap((buffId) => {
    const child = buffs.buffs[buffId]?.[0];
    if (child?.targetType !== 'ENEMY_TEAM' || child.value === undefined) return [];
    return [{ buffId, row: child, perTeam: { ...member, max: child.stackCount ?? 1 } }];
  });
}

/**
 * Une ligne de geas posée sur les HÉROS, vue du boss comme les autres : `ME`
 * est l'attaquant (chaque héros a le sien), `CASTER` aussi. Sur `ENEMY_TEAM`,
 * chaque héros qui remplit la condition l'ajoute au boss (`perTeam`).
 */
function heroRow(row: BuffRow): { row: BuffRow; perTeam?: BossPassiveEntry['perTeam'] } {
  if (row.targetType === 'ENEMY_TEAM') {
    const member = memberOf(row);
    return {
      row: { ...row, targetType: 'ME' },
      ...(member ? { perTeam: { ...member, max: row.stackCount ?? 1 } } : {}),
    };
  }
  const { conditionType } = row;
  return {
    row: {
      ...row,
      ...(row.targetType === 'ME' ? { targetType: 'ENEMY_TEAM' } : {}),
      ...(conditionType !== undefined
        ? { conditionType: conditionType.replace(/^CASTER_/, 'OWNER_') }
        : {}),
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
 *  (`TurnDuration` −1) à l'entrée, au premier tour ou au premier skill. */
function isStandingRow(row: BuffRow): boolean {
  if (row.createType === 'PASSIVE' || row.createType === 'PASSIVE2') return true;
  if ((row.stackCount ?? 1) > 1) return false;
  // Sans valeur, une ligne d'équipe ne fait qu'EFFACER le buff d'une phase
  // précédente (Venion, même groupe de priorité).
  if (row.type === 'BT_STAT' && row.stat !== undefined && row.value === undefined) return false;
  const spawn = row.createType === 'ON_SPAWN' || row.createType === 'ON_SPAWN2';
  if (spawn && (row.targetType ?? '').startsWith('ENEMY_TEAM')) return true;
  // Reposée à chaque changement de tour sans jamais s'effacer (Dahlia en
  // World Boss : 0 % de critique aux Defenders, Strikers et Healers).
  if (row.createType === 'ON_TURN_CHANGE') return row.turnDuration === -1;
  return (
    (spawn || row.createType === 'SKILL_START' || row.createType === 'ON_TURN') &&
    row.turnDuration === -1
  );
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
 * Côté défenseur, feedRow ne laisse passer que les canaux consommés ; l'ATK, la
 * SPD et l'EFF du boss ne pèsent que si un buff les lit (`targetStatsRead`).
 */
export function passiveAffectsDamageAmount(
  e: BossPassiveEntry,
  amountStats: ReadonlySet<string>,
  targetStatsRead: ReadonlySet<string> = new Set(),
): boolean {
  if (e.buff.type !== 'BT_STAT') return true;
  if (e.side === 'defender')
    return !((e.buff.stat ?? '') in TARGET_OWN_STATS) || targetStatsRead.has(e.buff.stat ?? '');
  return e.buff.stat !== undefined && amountStats.has(e.buff.stat);
}

/**
 * La ligne d'un buff que pose un MONSTRE : il joue ses skills au niveau 1, donc
 * la dernière ligne de niveau ≤ 1. Les autres niveaux d'un buff de perso (Lyla
 * `2000047_2_2` : 50, 100, 150 ‰ aux niveaux 1, 3, 5) ne s'additionnent pas.
 * Aucune ligne de niveau ≤ 1 : le buff n'est pas posé.
 */
function levelOneRows(rows: readonly BuffRow[] | undefined): BuffRow[] {
  return (rows ?? []).filter((r) => r.level <= 1).slice(-1);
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
  const feedRow = (
    skillId: string,
    buffId: string,
    row: BuffRow,
    rage: boolean,
    perTeam?: BossPassiveEntry['perTeam'],
  ): void => {
    const { entry, reason } = classifyRow(skillId, buffId, row, {
      rage,
      ...(perTeam ? { perTeam } : {}),
    });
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
      const rows = levelOneRows(buffs.buffs[buffId]);
      if (fed.has(buffId) && !rows.some((r) => r.isIdOverlap === true)) continue;
      fed.add(buffId);
      for (const row of rows) {
        // Passif : seules comptent les lignes en place tout le combat, celles
        // qui s'empilent, et l'effet temporaire du boss sur sa défense (le
        // reste est dynamique — état de combat). Enrage : les
        // lignes sont posées au cast du skill d'enrage, quel que soit leur
        // createType.
        if (!isRage) {
          const given = teamGroupRows(row, buffs);
          for (const g of given) feedRow(ref.id, g.buffId, g.row, false, g.perTeam);
          if (given.length) continue;
          const counted = isStandingRow(row) || isStackingRow(row);
          if (!counted && (timedTurns(row) === undefined || row !== rows[0])) continue;
        }
        feedRow(ref.id, buffId, row, isRage);
      }
    }
  }
  // « N'a pas le buff X » dont le contraire est une autre entrée du boss : une
  // seule déclaration pour les deux, sinon aucune ne serait remplie.
  for (const e of entries) {
    // Un effet temporaire se DÉCLARE (`turns`) : jamais supposé, ni contraire
    // d'une autre entrée.
    if (e.turns !== undefined || !e.condition?.endsWith('_HAS_NOT_BUFF')) continue;
    const has = e.condition.replace('_HAS_NOT_BUFF', '_HAS_BUFF');
    const twin = entries.find(
      (o) =>
        o.turns === undefined &&
        o.side === e.side &&
        o.condition === has &&
        o.conditionValue === e.conditionValue,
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
  const feed = (buffId: string, origin: AddedBuffOrigin, hero = false): void => {
    const rows = buffs.buffs[buffId];
    if (!rows?.length) {
      unresolved.push({ buffId, reason: 'buff absent des tables — contribution 0' });
      return;
    }
    const { row, perTeam } = hero ? heroRow(rows[0]) : { row: rows[0], perTeam: undefined };
    // Geas à retardement (soins, CP, DoT posés en combat) : hors des montants.
    if (origin === 'geas' && !isStandingRow(rows[0])) return;
    const { entry, reason } = classifyRow(origin, buffId, row, {
      added: origin,
      ...(perTeam ? { perTeam } : {}),
    });
    if (reason !== undefined) unresolved.push({ buffId, reason });
    if (entry) entries.push(entry);
  };
  for (const id of added?.rankOptions ?? []) feed(id, 'rank');
  if (added?.exBuff !== undefined) feed(added.exBuff, 'ex_buff');
  // Deux geas peuvent porter le même buff (35 et 81) : il n'est posé qu'une
  // fois, sauf `IsIDOverlap`.
  const geasFed = new Set<string>();
  for (const g of added?.geas ?? [])
    for (const id of g.buffIds) {
      if (geasFed.has(id) && buffs.buffs[id]?.[0]?.isIdOverlap !== true) continue;
      geasFed.add(id);
      feed(id, 'geas', g.holder === 'hero');
    }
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
  /** Groupes d'infobulles que lisent les conditions « a le buff X »
   *  (`tooltipGroups` de buffs.json) — absent : X seul. */
  tooltipGroups?: Readonly<Record<string, readonly number[]>>;
  /** Tours finis par une victime — `BT_DMG_KILL_COUNT_STACK`. */
  killCount?: number;
  /** Portée (`SINGLE`, `ALL`…) des skills de l'attaquant, par type `SKT_*`. */
  skillRanges?: Readonly<Record<string, string | undefined>>;
}

/** L'équipe du joueur, à défaut l'attaquant seul. */
const teamOf = (ctx: BossPassiveContext): readonly { element: Element; class?: string }[] =>
  ctx.team ?? [{ element: ctx.attackerElement, class: ctx.attackerClass }];

/** Nombre de héros d'un élément ou d'une classe. */
function membersLike(ctx: BossPassiveContext, who: { element?: Element; class?: string }): number {
  return teamOf(ctx).filter((m) =>
    who.element !== undefined ? m.element === who.element : m.class === who.class,
  ).length;
}

/** Un combattant porte-t-il un buff du groupe `value` (`IsCheckHasBuff`) ? */
function wears(ctx: BossPassiveContext, attacker: boolean, value: number): boolean {
  const worn = attacker ? ctx.attackerTooltips : ctx.defenderTooltips;
  if (!worn?.size) return false;
  return worn.has(value) || (ctx.tooltipGroups?.[String(value)] ?? []).some((t) => worn.has(t));
}

/**
 * Le contexte, les infobulles des passifs du boss EN PLACE ajoutées à celles des
 * chips : la case « DEF augmentée » du boss vaut la chip pour les conditions
 * « a le buff X ». Un passif qui attend lui-même un buff n'y compte pas, sauf
 * s'il est temporaire (sa condition est celle de la pose, le joueur l'a
 * déclaré) : une seule passe, sans boucle entre deux conditions.
 */
function withWornPassives(
  entries: readonly BossPassiveEntry[],
  ctx: BossPassiveContext,
): BossPassiveContext {
  const worn = {
    attacker: new Set(ctx.attackerTooltips),
    defender: new Set(ctx.defenderTooltips),
  };
  for (const e of entries) {
    if (e.buff.tooltipId === undefined) continue;
    if (e.turns === undefined && /_HAS_(NOT_)?BUFF$/.test(e.condition ?? '')) continue;
    if (callersOf(e, ctx) !== undefined || !bossPassiveActive(e, ctx, entries)) continue;
    worn[e.side].add(e.buff.tooltipId);
  }
  return { ...ctx, attackerTooltips: worn.attacker, defenderTooltips: worn.defender };
}

/** La condition est-elle remplie, la déclaration du joueur mise à part ?
 *  `undefined` = état de combat, à lui de le dire. */
function conditionMet(e: BossPassiveEntry, ctx: BossPassiveContext): boolean | undefined {
  const { condition, side } = e;
  if (e.turns !== undefined) {
    // Posé quand un héros d'une classe agit : sans elle, il n'arrive jamais.
    if (condition !== 'TARGET_TEAM_ACTIVED_CLASS') return undefined;
    const cls = e.conditionValue;
    return teamOf(ctx).some((m) => CLASS_ENUM[m.class ?? ''] === cls) ? undefined : false;
  }
  if (condition === undefined) return true;
  if (condition === 'OWNER_RAGE') return ctx.enraged === true;
  if (SKILL_CONDITIONS[condition] !== undefined) return true; // porté par `callers`
  const value = e.conditionValue ?? 0;
  if (condition.startsWith('ATTACKER_ELEMENT_'))
    return elementConditionMet(condition, value, ctx, 'defender') ?? false;
  const attacker = conditionSubject(condition, side) === 'attacker';
  const count = teamCountOf(condition, side);
  if (count !== undefined) {
    // `==`, jamais « au moins » : 4 Fire ne remplit pas « 3 Fire ».
    return membersLike(ctx, count) === value;
  }
  if (condition.endsWith('_HAS_BUFF')) {
    return wears(ctx, attacker, value) ? true : undefined;
  }
  if (condition.endsWith('_HAS_NOT_BUFF')) {
    return wears(ctx, attacker, value) ? false : undefined;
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
  if (e.perTeam !== undefined && membersLike(ctx, e.perTeam) < 1) return false;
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
  const declared = ctx.metConditions?.has(e.buffId) === true;
  // Effet temporaire : sa condition est celle de la POSE, remplie ou non au
  // moment du coup — seule la déclaration dit qu'il est en place.
  if (e.turns !== undefined) return declared && conditionMet(e, ctx) !== false;
  return conditionMet(e, ctx) ?? declared !== (e.assumed === true);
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

/** Ce qu'un buff posé par le contenu change au rapport (effet tiré du Rift). */
export function contentBuffEntries(buffId: string, buffs: DamageBuffsData): BossPassiveEntry[] {
  return addedBossPassives([], { rankOptions: [buffId] }, buffs).entries;
}

/** Ce qu'un geas change au rapport — les DoT renforcés n'y sont pas comptés. */
export function geasEntries(geas: GeasBuffs, buffs: DamageBuffsData): BossPassiveEntry[] {
  return addedBossPassives([], { geas: [geas] }, buffs).entries.filter(
    (e) => !DOT_ENHANCE_TYPES.has(e.buff.type),
  );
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

/** Lequel de deux buffs du même porteur le jeu garde ; `undefined` : les deux.
 *  `b` est celui posé en second. */
function keptBuff(a: BuffRow, b: BuffRow): 'a' | 'b' | undefined {
  // Un premium n'est pas un `CBuff` : il ne remplace rien.
  if (a.type === 'BT_STAT_PREMIUM' || b.type === 'BT_STAT_PREMIUM') return undefined;
  if (a.priorityGroup || b.priorityGroup)
    return a.priorityGroup !== b.priorityGroup
      ? undefined
      : (a.priorityLevel ?? 0) >= (b.priorityLevel ?? 0)
        ? 'a'
        : 'b';
  if (a.isTypeOverlap || b.isTypeOverlap || a.type !== b.type || a.stat !== b.stat)
    return undefined;
  if (a.stat !== undefined && isDebuffType(a.buffDebuffType) !== isDebuffType(b.buffDebuffType))
    return undefined;
  const turns = (r: BuffRow) => (r.turnDuration === -1 ? Infinity : (r.turnDuration ?? 0));
  return turns(b) < turns(a) ? 'a' : 'b';
}

/**
 * Parmi des buffs portés EN MÊME TEMPS, ceux que le jeu retire au profit d'un
 * autre (entrée → celle qui reste). `CBuff`, à la pose :
 *   - même `PriorityGroup` : le `PriorityLevel` le plus haut reste ;
 *   - sans groupe, `IsTypeOverlap` à faux des deux côtés, même type, même stat
 *     et même polarité (sans stat : même type) : le nouveau remplace l'ancien,
 *     sauf s'il dure moins longtemps que ce qui lui reste.
 *     Un permanent (−1) et un temporaire : le premier posé reste, le client
 *     compare −1 comme un nombre (`CheckCreateBuffRemainTurnCountDisable`).
 *
 * L'ordre de pose n'est pas connu, d'où trois choix d'ici, pas du jeu :
 *   - la durée la plus longue l'emporte, puis la dernière entrée de la liste ;
 *   - entre un permanent et un temporaire, le permanent ;
 *   - un buff à groupe et un buff sans groupe : les deux restent. En jeu, c'est
 *     vrai si celui à groupe arrive en second ; sinon la règle par type
 *     s'applique aussi entre eux. Une seule paire en donnée, sur la vitesse du
 *     boss (`4086001_5_10` / `4086007_4_25`).
 * Les paires que cette fonction départage ont toutes la même valeur en donnée :
 * aucun montant n'en dépend (gardé par un test).
 */
export function replacedPassives<T extends Pick<BossPassiveEntry, 'buffId' | 'side' | 'callers'>>(
  entries: readonly T[],
  buffs: Pick<DamageBuffsData, 'buffs'>,
): Map<T, T> {
  const out = new Map<T, T>();
  const covers = (winner: T, loser: T) =>
    !winner.callers || loser.callers?.every((c) => winner.callers!.includes(c)) === true;
  entries.forEach((b, i) => {
    for (const a of entries.slice(0, i)) {
      if (out.has(a) || out.has(b) || a.side !== b.side || a.buffId === b.buffId) continue;
      const [ra] = levelOneRows(buffs.buffs[a.buffId]);
      const [rb] = levelOneRows(buffs.buffs[b.buffId]);
      const kept = ra && rb && keptBuff(ra, rb);
      if (!kept) continue;
      const [winner, loser] = kept === 'a' ? [a, b] : [b, a];
      if (covers(winner, loser)) out.set(loser, winner);
    }
  });
  return out;
}

/** Tours au plus d'un buff standard posé par un héros, tous niveaux de skill
 *  compris (S3 de 2000129 au niveau qui le porte à 4) : ce que vaut une chip,
 *  qui n'a pas de durée. */
const CHIP_MAX_TURNS = 4;

/**
 * Une chip et un passif du boss sur le même porteur : lequel le jeu garde ;
 * `undefined`, les deux. Même infobulle : le même effet, la chip le dit. Sinon la
 * règle sans groupe de `CBuff` (`IsTypeOverlap` à faux, même type, même stat,
 * même polarité). À valeurs égales, la chip : le montant est le même.
 *
 * À valeurs différentes, un CHOIX : le client compare la durée du nouveau buff
 * aux tours RESTANTS de l'ancien, que le scénario ne dit pas.
 *   - passif permanent : il est posé le premier et refuse la chip ;
 *   - passif que le boss repose à chaque tour (`createType` `ON_TURN…`), au moins
 *     aussi long qu'une chip : il reprend la place, il reste ;
 *   - passif posé une seule fois (à l'enrage) : la chip le remplace dès qu'il lui
 *     reste aussi peu de tours qu'à elle, et la cocher décrit cet état.
 * Un passif reposé mais plus court qu'une chip n'existe pas en donnée (gardé par
 * un test). Un passif à groupe d'une autre infobulle : ordre inconnu, les deux.
 */
export function chipVersusPassive(
  chip: ActiveBuff,
  passive: BuffRow,
): 'chip' | 'passive' | undefined {
  if (chip.type !== 'BT_STAT' || passive.type !== 'BT_STAT' || passive.isTypeOverlap)
    return undefined;
  if (chip.tooltipId !== undefined && chip.tooltipId === passive.tooltipId) return 'chip';
  if (
    passive.priorityGroup ||
    chip.stat !== passive.stat ||
    (chip.debuff === true) !== isDebuffType(passive.buffDebuffType)
  )
    return undefined;
  if (chip.value === passive.value && chip.applyingType === passive.applyingType) return 'chip';
  const turns = passive.turnDuration ?? 0;
  if (turns === -1) return 'passive';
  if (!passive.createType?.startsWith('ON_TURN')) return 'chip';
  return turns >= CHIP_MAX_TURNS ? 'passive' : undefined;
}

/** Entrées statiques → entrées évaluées contre le scénario. */
export function evaluateBossPassives(
  stat: BossPassivesStatic,
  scenario: BossPassiveContext,
): BossPassivesInfo {
  const ctx = withWornPassives(stat.entries, scenario);
  return {
    entries: stat.entries.map((e) => {
      const n = stacksOf(e, ctx);
      const callers = callersOf(e, ctx);
      const open =
        (e.stateful === true || e.maxStacks !== undefined) &&
        inScope(e, ctx) &&
        conditionMet(e, ctx) !== false;
      return {
        ...e,
        ...(n !== undefined ? { buff: { ...e.buff, stacks: n } } : {}),
        ...(callers !== undefined ? { callers } : {}),
        ...(open ? { declarable: true as const } : {}),
        active: callers?.length !== 0 && bossPassiveActive(e, ctx, stat.entries),
      };
    }),
    unresolved: stat.unresolved,
  };
}

/** Stacks d'une entrée dans ce scénario — `undefined` = elle n'en a pas, ou
 *  aucun n'est déclaré (elle est alors inactive, son montant dit un stack). */
function stacksOf(e: BossPassiveEntry, ctx: BossPassiveContext): number | undefined {
  if (e.maxStacks !== undefined)
    return Math.min(ctx.buffStacks?.[e.buffId] ?? 0, e.maxStacks) || undefined;
  if (e.perTeam !== undefined)
    return Math.min(membersLike(ctx, e.perTeam), e.perTeam.max) || undefined;
  // Le seul buff qui naît à 0 stack (`CBuff.Initialize`).
  return e.buff.type === 'BT_DMG_KILL_COUNT_STACK' ? (ctx.killCount ?? 0) : undefined;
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
