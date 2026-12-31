/**
 * PASSIFS D'ÉQUIPEMENT du PORTEUR (spec § 15, canal 2) — arme, accessoire,
 * sets, Rogue's Charm, EE. Demandé par Sevih (05/08/2026) : « brancher les
 * moteurs » avant de chasser les deltas — un passif d'équipement est un
 * `CBuffTemplet` ordinaire (spec § 15 : mêmes agrégations § 9/§ 16.1 que les
 * buffs de skills), on ne trafique JAMAIS les stats saisies pour le simuler.
 *
 * Périmètre — même doctrine que les passifs de boss (passives.ts) :
 *   - créations `PASSIVE`/`PASSIVE2` : appliquées STATIQUEMENT quand le type
 *     est consommé par le pipeline attaquant (BT_STAT, familles BT_DMG* § 9.1,
 *     drapeaux § 6/§ 10.1, stats « PV perdus » § 14) ;
 *   - procs `SKILL_START` : posés AU LANCEMENT, ils pèsent sur le hit du
 *     lanceur (PROUVÉ par les captures du 18/08/2026 — Rhona S1 vs boss exact
 *     avec son +300 ‰ pierce `TARGET_IS_BOSS` ; Caren : pierce sur S3/B2/B3
 *     seuls, ratio B2/B1 exact) : entrées gatées par leurs lanceurs
 *     (`GearPassiveEntry.proc`), chaque ligne restant un PREMIER lancement
 *     état-neutre (durées non simulées) ;
 *   - autres procs (`SKILL_FINISH`, `ON_SPAWN`…) damage-pertinents : NON
 *     simulés — remontés `dynamic` (ex. le marking de Rampaging Caracal se
 *     représente par la chip « cible marquée ») ; les procs hors-dégâts
 *     (soins, CP/AP, jauge d'action…) sont ignorés silencieusement ;
 *   - `BT_WG_DMG` du porteur : entrée côté attaquant, lue par la jauge
 *     (CalcDamageWG, spec § 11) ; les autres `BT_WG_*` sur le porteur →
 *     unresolved ; conditions non évaluables (§ 12.1) → unresolved.
 *
 * Sélections de niveau (spec § 17.5, prouvé binaire) :
 *   - option principale à BUFF (EE « dégâts vs élément ») : niveau de buff
 *     = `enchant + 1` ;
 *   - options SPÉCIALES (`ItemSpecialOptionTemplet`) : lignes de niveau
 *     ≤ `max(enchant, 1)` — `IsAdd=false` remplace les niveaux inférieurs,
 *     `IsAdd=true` s'ajoute (EE Lv10 `_ADD`/`_CHANGE`) ;
 *   - SETS : la ligne dont `breakLimitCounts` contient le nombre de break de
 *     la pièce (0 = base, 4 = enchantée) ; 1 set choisi = 4 pièces (2P + 4P),
 *     2 sets = 2P chacun (convention UI). Niveau de buff de l'effet 2P/4P =
 *     colonne `BuffLevel_xP` + 1 (constructeur de `CItemSpecialOption`),
 *     résolu par datagen (`setBuffLevel`) : 1 à la base, 2 à l'enchanté ;
 *     le BUFF lui-même passe par la table de corrections de datagen
 *     (`setBuffId`, `datagen/lib/buff.ts`) : le 4P de Pulverization enchanté
 *     y lit `BID_ITEM_UO_SET_17_1` (50 %), que la table du jeu remplace par
 *     le buff du 2P ;
 *   - ligne de buff (`pickBuffRow`, comme `CBuffTempletContainer.GetBuffTemplet`) :
 *     la DERNIÈRE ligne de niveau ≤ demandé, rien sous la première ligne ;
 *   - arme/accessoire : le buff unique porte 5 niveaux = breakthrough T0..T4
 *     → niveau `tier + 1` (convention validée par l'affichage wiki) ;
 *   - Rogue's Charm : interrupteur « +10 » (seul état damage-pertinent — la
 *     ligne Lv10 `BT_DMG_TARGET_BREAK` ; le Lv1 est un buff de CP, ignoré).
 *
 * Condition `TARGET_ELEMENT` (prouvée 05/08/2026) : `BuffConditionValue` =
 * `CHARACTER_ELEMENT_TYPE` de la CIBLE (EARTH=0, WATER=1, FIRE=2, LIGHT=3,
 * DARK=4 — dump.cs ; valeur absente = 0 = terre). Corroboration : la desc
 * officielle de l'EE 2000019 (« damage dealt to Fire enemies ») porte
 * `BuffConditionValue = 2` = CET_FIRE. Les conditions élémentaires passent
 * par `elementConditionMet` (passives.ts), la fonction partagée ; la
 * supériorité forcée de l'attaquant y est réappliquée par inputs.ts (le
 * drapeau dépend des entrées collectées ici).
 */

import {
  isDebuffType,
  isPassiveCrit,
  LIMIT_FAMILIES,
  STAT_ENHANCE_TYPES,
  type ActiveBuff,
} from './aggregate';
import {
  CLASS_ENUM,
  elementConditionMet,
  TEAM_CLASS_TARGETS,
  TEAM_ELEMENT_TARGETS,
} from './passives';
import { Element, DUAL_ATTACK_SKILL, REPORT_SKILL_TYPES, type ReportSlot } from './types';
import type {
  DamageBuffsData,
  DamageEquipmentData,
  DataBuffLevel,
  DataSpecialOption,
} from './inputs';

// ── Entrées (résolues par le pont — slugs UI → groupes des tables) ──────────

/** Arme ou accessoire : groupes d'options uniques + breakthrough 0..4. */
export interface GearUniqueInput {
  groups: string[];
  tier: number;
}

/** Un set choisi (GroupID = id de set des tables, jointure 1:1 vérifiée). */
export interface GearSetInput {
  groupId: string;
  enchanted: boolean;
  /** 1 set choisi = 4 pièces (2P + 4P), 2 sets = 2P chacun (convention UI). */
  pieces: 2 | 4;
}

export interface GearSelection {
  weapon?: GearUniqueInput;
  amulet?: GearUniqueInput;
  sets?: GearSetInput[];
  /** Rogue's Charm +10 — groupes du talisman 6★ (résolus par le pont). */
  roguesCharm?: { groups: string[] };
  /** Main stat du TALISMAN porté : un buff d'ÉQUIPE (`BID_ITEM_STAT_OOPARTS_*`
   *  = `BT_STAT_PREMIUM` cible `MY_TEAM`, permanent, `isEquipBuff`) — PAS une
   *  stat d'item. `buffId` résolu par le pont depuis les pools réels ;
   *  `enchant` 0..10 = niveau de la ligne − 1 (le 6★ a 11 niveaux, L1:120 ‰
   *  → L11:150 ‰ pour l'ATK — même motif que la main « dégâts vs élément »
   *  des EE). Constat 24/08/2026 : le sondage du 23/08 (« aucun consommateur
   *  damage-pertinent ») était mal cadré — il cherchait les familles
   *  caster-stat et a raté ces buffs d'équipe directs. */
  talismanMain?: { buffId: string; enchant: number };
  /** EE porté (pièce trouvée par `characterLimit` = perso) + enchant 0..10. */
  ee?: { enchant: number };
}

// ── Sorties ─────────────────────────────────────────────────────────────────

export type GearSource =
  | 'weapon'
  | 'amulet'
  | 'set'
  | 'talisman'
  | 'ee'
  | 'kit'
  | 'quirk'
  // Croissance Chaos (chaos-growth.ts) : Personal Gift, prisme, Chaos Module,
  // Gift Infusion.
  | 'gift'
  | 'prism'
  | 'module'
  | 'infusion'
  | 'ascension';

export interface GearPassiveEntry {
  source: GearSource;
  /** GroupID / id de set — lien vers le libellé côté UI. */
  sourceId: string;
  buffId: string;
  /** Id du personnage ALLIÉ dont vient l'entrée (resolveAllyPassives) —
   *  absent : entrée du porteur lui-même. */
  ally?: string;
  /** `attacker` = le porteur ; `defender` = débuff permanent sur l'ennemi ;
   *  `allies` = MY_TEAM_WITHOUT_ME — ne profite JAMAIS au porteur (affiché
   *  inactif, ex. Absolute Music : +dégâts aux boss pour les ALLIÉS). */
  side: 'attacker' | 'defender' | 'allies';
  buff: ActiveBuff;
  condition?: string;
  /** `BuffConditionValue` brut — seuil des conditions qui en portent un
   *  (HPRATE en ‰…) ; l'UI le verse dans le libellé de la condition. */
  conditionValue?: number;
  /** Élément visé par `TARGET_ELEMENT` (enum binaire). */
  conditionElement?: Element;
  /**
   * `CallerSkillType` du buff (SKT_* ∩ lignes du rapport) : l'entrée ne pèse
   * que sur les slots dont le skill lanceur matche (application par slot,
   * branchée 10/08/2026 — preuve fixture Noa : 2000022_2_2 sur le S2 seul,
   * EE BID_CEQUIP_2000022 sur le S3 seul). Absent = tous les slots.
   */
  callers?: string[];
  /**
   * Condition d'ÉTAT DE COMBAT (STATE_CONDITIONS — mécanique perso) : le
   * moteur ne l'évalue pas, `active` reflète la DÉCLARATION du scénario
   * (z `cs` : condition remplie en jeu). Défaut : inactive.
   */
  stateful?: boolean;
  /** Case partagée d'une entrée `stateful` du kit (`kitStateGroups` d'inputs.ts,
   *  R-279) : les entrées du même groupe se cochent ensemble. */
  stateGroup?: string;
  /**
   * Proc `SKILL_START` : posé AU LANCEMENT du skill, il pèse sur le hit du
   * lanceur (PROUVÉ par fixture : Rhona S1 vs boss exact au point près avec
   * son +300 ‰ pierce `TARGET_IS_BOSS`, captures 18/08/2026). `callers` porte
   * les lanceurs : les skills ACTIFS qui référencent le buff, ou le CSV
   * `CallerSkillType` quand seul un passif/équipement le porte. Chaque ligne
   * du rapport reste un PREMIER lancement état-neutre : le proc ne persiste
   * pas d'une ligne à l'autre (durées non simulées).
   */
  proc?: true;
}

export interface GearPassiveApplied extends GearPassiveEntry {
  active: boolean;
}

/** Proc damage-pertinent NON simulé — à représenter par une chip d'état. */
export interface GearDynamicEntry {
  source: GearSource;
  sourceId: string;
  buffId: string;
  createType: string;
  buff: ActiveBuff;
  /** Id du personnage ALLIÉ dont vient le proc (resolveAllyPassives). */
  ally?: string;
  /** Côté du proc d'ALLIÉ (`attacker` = atteint le receveur) — seuls les
   *  procs côté attaquant sont DÉCLARABLES (stacks, z `ab`). */
  side?: 'attacker' | 'defender';
  /** `StackCount` de la ligne — plafond de la déclaration. PROUVÉ in-game
   *  23/08/2026 (Francesca + Eris alliée) : 1 S2 d'Eris = 1 stack de
   *  2000117_2_5 (+200 ‰ § 9.1 additif), S1 crit 25276 EXACT. */
  maxStacks?: number;
  /** `ToolTipID` de la ligne — jointure vers le glossaire des effets (tag
   *  inline icône + nom + desc, comme les conditions et les DoT) ; absent =
   *  mécanique sans entrée de glossaire. */
  tooltipId?: number;
  /** Classe `CCT_*` visée quand la cible est `MY_TEAM_<CLASSE>` (présent
   *  seulement si le receveur matche) — l'UI l'affiche (« Striker … »). */
  targetClass?: string;
  /** Slot UI du skill SOURCE (kit seulement — S1/S2/S3, bursts rattachés au
   *  slot du burstable) ; absent : passif, EE, quirk. */
  slot?: ReportSlot;
}

/**
 * Taux PREMIUM (‰) d'une stat du porteur — `BT_STAT_PREMIUM` passif
 * inconditionnel en `OAT_RATE` (skill_8 de transcendance, EE Lv10, quirk
 * IOT_BUFF, artefact). DÉJÀ compté dans la fiche affichée (prouvé 18/08/2026 :
 * fiche nue de Caren 2314 exacte avec le taux, 2109 sans) : le moteur ne le
 * recompte pas, il DÉFACTORISE la fiche saisie puis l'applique aux plats du
 * canal buff (terme croisé trust × premiums — sheet.ts).
 */
export interface GearPremiumEntry {
  source: GearSource;
  sourceId: string;
  buffId: string;
  /** ST_* visé. */
  stat: string;
  /** Taux per-mille (`OAT_RATE`). */
  valueRate: number;
}

export interface HiddenBuffHint {
  buffId: string;
  /** `after_attack` : après une attaque sur un boss, jusqu'au skill suivant ;
   *  `full_resource` : skill lancé avec la ressource pleine ; `boss_skill` :
   *  posé par la cible dès son premier skill. */
  when: 'after_attack' | 'full_resource' | 'boss_skill';
  /** Skills qui le portent (absent = tous). */
  callers?: string[];
}

/** Déclencheurs des DoT de passif (`passiveDots`). */
export const PASSIVE_DOT_TRIGGERS = new Set([
  'ON_SPAWN',
  'ON_SPAWN2',
  'ON_TURN',
  'ON_TURN_END_DEFENDER',
]);

export interface PassiveDotRef {
  buffId: string;
  /** Niveau de buff servi (celui du skill source). */
  level: number;
  /** `CreateType` de la ligne (`PASSIVE_DOT_TRIGGERS`). */
  trigger: string;
  /** Slot UI du skill source quand c'est un skill de la fiche. */
  slot?: ReportSlot;
}

export interface GearPassivesInfo {
  /** `ToolTipID` des marqueurs que le porteur garde tout le combat (buff
   *  PASSIVE sur lui-même, sans durée ni condition : les deux marqueurs de l'EE
   *  de Bell Cranel) — lus par les conditions `CASTER_HAS_BUFF` des DoT. */
  marks?: number[];
  /** DoT que les passifs du kit posent hors de ses skills : au début du
   *  combat (`ON_SPAWN`), à chaque tour (`ON_TURN`), quand le porteur est
   *  frappé (`ON_TURN_END_DEFENDER`). Le rapport en calcule le tick. */
  passiveDots?: PassiveDotRef[];
  /** Buffs permanents du porteur que le jeu COMPTE (`GetBuffCount`) sans leur
   *  donner d'icône : le joueur ne peut pas les voir, donc pas les saisir. */
  hiddenBuffs?: string[];
  /** Buffs sans icône que le jeu compte, mais seulement après une action que
   *  le scénario ne connaît pas : la consigne les nomme, le joueur les compte. */
  hiddenBuffHints?: HiddenBuffHint[];
  /** Premiums que le porteur donne à toute l'équipe (`MY_TEAM`) : déjà dans sa
   *  fiche, mais que la Gift Infusion lui compte deux fois. */
  teamPremium?: { sourceId: string; buffId: string; row: DataBuffLevel }[];
  entries: GearPassiveApplied[];
  dynamic: GearDynamicEntry[];
  /** Taux premium par stat, déjà dans la fiche — cf. `GearPremiumEntry`. */
  premium: GearPremiumEntry[];
  unresolved: {
    source: GearSource;
    sourceId: string;
    buffId: string;
    reason: string;
    /** Id du personnage ALLIÉ concerné (resolveAllyPassives). */
    ally?: string;
  }[];
}

// ── Référentiels de classement ──────────────────────────────────────────────

/** Types côté ATTAQUANT réellement consommés (§ 9.1, § 16.1, drapeaux § 6/10.1,
 *  stats « PV perdus » § 14 — implémentées dans collectStatChannels). */
const ATTACKER_TYPES = new Set([
  'BT_STAT',
  'BT_STAT_OWNER_LOST_HP_RATE',
  'BT_STAT_OWNER_LOST_HP_RATE_HALF',
  'BT_DMG',
  'BT_DMG_TO_BOSS',
  'BT_DMG_TARGET_BREAK',
  'BT_DMG_NOT_CRITICAL',
  'BT_DMG_OWNER_STAT',
  'BT_DMG_CASTER_STAT',
  'BT_DMG_TARGET_STAT',
  'BT_DMG_OWNER_BUFF',
  'BT_DMG_OWNER_DEBUFF',
  'BT_DMG_TARGET_BUFF',
  'BT_DMG_TARGET_DEBUFF',
  'BT_DMG_TARGET_BUFF_LIMIT',
  'BT_DMG_TARGET_DEBUFF_LIMIT',
  'BT_DMG_OWNER_TEAM_BUFF',
  'BT_DMG_MY_TEAM_DECREASE',
  'BT_DMG_OWNER_LOST_HP_RATE',
  'BT_DMG_TARGET_LOST_HP_RATE',
  'BT_DMG_CASTER_LOST_HP_RATE',
  'BT_DMG_KILL_COUNT_STACK',
  'BT_DMG_PVP_CONTENT',
  'BT_DMG_MONADGATE_CONTENT',
  'BT_DMG_TOWER_CONTENT',
  'BT_DMG_ELEMENT_SUPERIORITY',
  'BT_DMG_ELEMENT_INFERIORITY',
  'BT_DMG_ELEMENT_ENCHANT',
  'BT_DMG_ENEMY_TEAM_DECREASE',
  'BT_SWAP_STAT_ATTACK',
  // Jauge (CalcDamageWG § 11) : ajouté aux dégâts de jauge du coup.
  'BT_WG_DMG',
  // Renfort des BT_STAT visibles du porteur (§ 14.1 — aggregate.ts,
  // `applyStatEnhance`) : T8 de Bell Cranel, S3 de Demiurge Saeran (allié).
  ...STAT_ENHANCE_TYPES,
]);

/**
 * Suite additionnelle d'un skill (`CCharacterBattle.EventAdditiveAttack`,
 * spec damage-clips-joues § 1.2) : le buff ne pèse sur AUCUN montant — il
 * décide si le clip d'index 1 s'enchaîne. Collecté comme une entrée du kit
 * pour sa CONDITION (état de combat déclaré par z `cs`, ou évaluée
 * statiquement : cible boss) ; `inputs.ts` en lit `active` pour compter la
 * suite de la variante (`buildReportStates`). Hors `ATTACKER_TYPES` : ni
 * proc déclarable, ni apport d'allié.
 */
export const ADDITIVE_ATTACK_TYPE = 'BT_ADDITIVE_ATTACK_ON_EVENT';

/**
 * Buffs qui CHOISISSENT la variante d'un lancer (`CCharacterBattle.
 * GetUseTriggerName`, spec damage-clips-joues § 1.1) : `BT_SECOND_TRIGGER`
 * (index 1 : Ember, Demiurge Astei, Ais) et les deux buffs d'Ame (index 1 et
 * 2 de son S3 et de son S1). Sans montant, collectés comme la suite
 * additionnelle, pour leur condition : `inputs.ts` met en tête la variante dont
 * le buff est actif. Un `BT_SECOND_TRIGGER` à moins de 1000 ‰
 * (`FindBuffSecondTrigger` tire `Templet.Value`) n'est pas collecté : la
 * variante reste un tirage, dans l'infobulle.
 */
export const TRIGGER_GATE_TYPES: ReadonlySet<string> = new Set([
  'BT_SECOND_TRIGGER',
  'BT_2000065_A',
  'BT_2000065_B',
]);

/** Un buff de variante tiré au sort (`BT_SECOND_TRIGGER` sous 1000 ‰). */
function isRandomTriggerGate(row: { type: string; value?: number }): boolean {
  return row.type === 'BT_SECOND_TRIGGER' && (row.value ?? 1000) < 1000;
}

/** Types côté DÉFENSEUR consommés (mêmes que passives.ts § 9.2/9.3). */
const DEFENDER_TYPES = new Set([
  'BT_DMG_REDUCE',
  'BT_DMG_REDUCE_FINAL',
  'BT_DMG_REDUCE_FINAL_WITH_OUT_FIRST_SKILL',
  'BT_DMG_REDUCE_MY_TEAM_INCREASE',
  'BT_STEALTHED',
  'BT_INVINCIBLE',
  'BT_WG_INVINCIBLE',
  'BT_MARKING',
]);

/** `BT_*_ENHANCE` des DoT (BUFF_TYPE 70..76, 78, 79 — dump 1.4.14) : posés
 *  SUR L'ENNEMI, lus sur la CIBLE au tick (`GetDotDamageIncreaseBuffValue`,
 *  désassemblé 24/08/2026 : Σ spécifique + COMMON [DoT standard seulement]
 *  + ALL, `ApplyRate` sur le taux du DoT) et par `BT_DOT_CURSE_CAP` (77,
 *  plafond du tick CURSE). Classés côté défenseur — consommés par les lignes
 *  DoT du rapport (inputs.ts), jamais par le hit. */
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
  'BT_DOT_CURSE_CAP',
]);

/**
 * Conditions d'ÉTAT DE COMBAT (mécaniques perso — ressource unique, buffs
 * posés, seuils de PV, position…) : `CBuff.CheckAvailable` (§ 12.1, non
 * désassemblé) les évalue en combat, le calculateur ne PEUT pas — et ne
 * devine jamais. L'entrée sort `stateful` : INACTIVE par défaut, activée
 * seulement si le scénario déclare la condition remplie (z `cs`, coche du
 * harnais — ex. les 5 Kaizer Energy du S3 de Noa, `2000022_3_3`). Toute
 * condition hors de cette liste ET hors évaluation statique reste signalée
 * `unresolved` (§ 12.1).
 */
const STATE_CONDITIONS = new Set([
  'OWNER_RESOURCE',
  'OWNER_HAS_BUFF',
  'OWNER_HAS_ALL_BUFF',
  'OWNER_HAS_NOT_BUFF',
  'OWNER_ALONE',
  'OWNER_TOGETHER',
  // Groupe posé sur l'ennemi, enfant sur le lanceur (`groupChildren`).
  'TARGET_ALONE',
  'TARGET_TOGETHER',
  'OWNER_RUN_COUNTER',
  'CASTER_HAS_BUFF',
  'CASTER_HAS_NOT_BUFF',
  'CASTER_ENEMY_TEAM_HAS_BUFF',
  'CASTER_HPRATE_OVER',
  'TARGET_HAS_BUFF',
  'TARGET_HAS_NOT_BUFF',
  'TARGET_HPRATE_OVER',
  'TARGET_HPRATE_UNDER',
  'TARGET_RUN_COUNTER',
  // Stacks du marqueur propre au héros (Demiurge Lambda, Santa Sweetheart
  // Luna) : `Caster.GetBuffStackByToolTipID(valeur) >= BuffConditionValue2`.
  'CASTER_STACK_OVER',
  // Stat de la cible contre celle du porteur, au moment du coup (`STAT_TYPE` :
  // DEF pour l'EE d'Anarky, VIT pour Gnosis Domine) — buffs des deux côtés
  // compris, donc lue en jeu et déclarée.
  'TARGET_OVER_COMPARE_TO_STAT_CASTER',
  'TARGET_UNDER_COMPARE_TO_STAT_CASTER',
  // Évaluée quand la cible vient du picker ; sans classe connue, déclarée.
  'TARGET_CLASS',
]);

/**
 * La ligne peut-elle porter une case de mécanique (R-281) ? Types que le
 * collecteur range en entrée (`ATTACKER_TYPES`, `DEFENDER_TYPES`, renforts de
 * DoT, suite additionnelle, variante non tirée, bascule de portée) ou que le
 * rapport montre en condition de DoT (`BT_DOT_*`, `BT_REVERSE_HEAL_BASED_*`),
 * lancée par au moins un skill du rapport. Les autres (jauge d'action,
 * silence, aggro, recharge…) n'ont pas de case : elles ne relient pas deux
 * cases dans `kitStateGroups`.
 */
export function givesStateCase(row: DataBuffLevel): boolean {
  const typed =
    ATTACKER_TYPES.has(row.type) ||
    DEFENDER_TYPES.has(row.type) ||
    DOT_ENHANCE_TYPES.has(row.type) ||
    row.type === ADDITIVE_ATTACK_TYPE ||
    (TRIGGER_GATE_TYPES.has(row.type) && !isRandomTriggerGate(row)) ||
    row.type in SKILL_RANGE_SWITCHES ||
    row.type.startsWith('BT_DOT_') ||
    row.type.startsWith('BT_REVERSE_HEAL_BASED_');
  const callers = row.callerSkillType?.split(',').map((c) => c.trim());
  return (
    typed &&
    (!callers || callers.includes('SKT_ALL') || callers.some((c) => REPORT_SKILL_TYPES.has(c)))
  );
}

/**
 * Fait de jeu qu'une condition d'état déclare : « tel porteur porte tel buff ».
 * Deux lignes du même kit au même fait, pour un lanceur commun, partagent une
 * case (R-279, `kitStateGroups` d'inputs.ts : variante, pénétration et portée
 * du S3 d'Ais sous le même buff). Porteur : `CASTER_*`
 * = l'attaquant ; `OWNER_*` = le receveur du buff (l'attaquant sous `ME`, la
 * cible sous `ENEMY*`) ; `TARGET_*` = la cible. Hors conditions de buff :
 * `undefined`, chaque entrée garde sa case.
 */
export function stateGroupKey(
  condition: string | undefined,
  value: number | undefined,
  targetType: string | undefined,
): string | undefined {
  const m = condition
    ? /^(CASTER|OWNER|TARGET)_(HAS_BUFF|HAS_NOT_BUFF|HAS_ALL_BUFF)$/.exec(condition)
    : null;
  if (!m || value === undefined) return undefined;
  const who = m[1] !== 'OWNER' ? m[1] : targetType?.startsWith('ENEMY') ? 'TARGET' : 'CASTER';
  return `${who}_${m[2]}:${value}`;
}

/**
 * Conditions dont `conditionValue` référence un BUFF précis (id de tooltip du
 * jeu) — sous-ensemble de STATE_CONDITIONS ci-dessus. Les valeurs 9996..9999
 * sont des SENTINELLES de catégorie (« n'importe quel buff/débuff » — vérifié
 * sur la donnée : 2000001_1_1 « remove N buff(s) », générique), pas des ids.
 */
const BUFF_REF_CONDITIONS = new Set([
  'OWNER_HAS_BUFF',
  'OWNER_HAS_ALL_BUFF',
  'OWNER_HAS_NOT_BUFF',
  'CASTER_HAS_BUFF',
  'CASTER_HAS_NOT_BUFF',
  'CASTER_ENEMY_TEAM_HAS_BUFF',
  'TARGET_HAS_BUFF',
  'TARGET_HAS_NOT_BUFF',
  'CASTER_STACK_OVER',
]);

/**
 * Id du buff RÉFÉRENCÉ par une condition, ou `undefined` (condition d'un
 * autre genre, valeur absente, ou sentinelle de catégorie — le gabarit
 * générique est alors le bon libellé). Prédicat UNIQUE du nommage des
 * conditions : le wrapper collecte les noms sur lui, le client décide du
 * suffixe sur lui — plus deux regex à garder d'accord (revue 18/08/2026).
 */
export function conditionBuffRef(
  condition: string | undefined,
  conditionValue: number | undefined,
): string | undefined {
  if (condition === undefined || conditionValue === undefined) return undefined;
  if (!BUFF_REF_CONDITIONS.has(condition)) return undefined;
  if (conditionValue >= 9996 && conditionValue <= 9999) return undefined;
  return String(conditionValue);
}

/** Ce que le scénario sait du combat : la cible, le lieu, les skills. */
/** Marque (`ToolTipID`) que portent les boss de Dimensional Singularity : c'est
 *  elle que cherchent les bonus « dans la Dimensional Singularity ». */
const SINGULARITY_MARK = 4089003;

export interface FightFacts {
  isBoss?: boolean;
  /** Cible en break — évalue `TARGET_BREAK`. */
  broken?: boolean;
  /** Combat de Dimensional Singularity — évalue `TARGET_HAS_BUFF` sur la
   *  marque de ses boss ; absent (cible manuelle) : la condition se déclare. */
  singularity?: boolean;
  /** Classe `CCT_*` du monstre — évalue `TARGET_CLASS` ; absente (cible
   *  manuelle) : la condition se déclare. */
  class?: string;
  /** Combat dans une tour (`IsTowerModes` : tours normales et élémentaires). */
  tower?: boolean;
  /** Portée (`SINGLE`, `DOUBLE`, `ALL`…) des skills de l'attaquant, par type
   *  `SKT_*`, bascule de portée déclarée comprise — `CASTER_SKILL_RANGE_*`. */
  skillRanges?: Readonly<Record<string, string | undefined>>;
  /** Buffs que chaque skill pose sur son lanceur AVANT de frapper, par type
   *  `SKT_*` : `ToolTipID` → rang dans la liste de l'attaque. */
  selfPosed?: ReadonlyMap<string, ReadonlyMap<number, number>>;
  /** Liste des buffs de chaque attaque (`SKT_*`), dans l'ordre de création. */
  attackBuffs?: ReadonlyMap<string, readonly string[]>;
  /** Marqueurs que le kit porte en permanence (`ToolTipID` : Polar Night de
   *  Demiurge Luna transformée). */
  ownMarks?: ReadonlySet<number>;
  /** Les mêmes SANS la bascule : le client ne l'applique qu'après avoir créé
   *  les buffs de début de skill, qui vérifient donc les deux portées. */
  baseSkillRanges?: Readonly<Record<string, string | undefined>>;
  /** Stacks déclarés des ressources propres de l'attaquant (`BT_STACK` :
   *  Demiurge Lambda, Santa Sweetheart Luna), par `ToolTipID`. */
  resources?: Readonly<Record<number, { stacks: number; max: number }>>;
  /** PV de la cible en % (réglage du scénario) — évalue `TARGET_HPRATE_*` des
   *  buffs de variante posés au lancement (Ame S3), seulement eux. */
  targetHpPct?: number;
}

/** Stats d'un seul contenu, un BT_STAT une fois dedans : la tour (filtrée par le
 *  collecteur), la Singularity et le Chaos Rift (prismes, posés par
 *  chaos-growth.ts dans leur contenu seulement). */
const CONTENT_STAT_TYPES: ReadonlySet<string> = new Set([
  'BT_STAT_TOWER_CONTENT',
  'BT_STAT_SINGULARITY',
  'BT_STAT_CHAOS_LIFT',
]);

/** `CheckUseSkillRange` : la portée du skill LANCÉ, donc une restriction par
 *  ligne du rapport. */
const SKILL_RANGE_CONDITIONS: Record<string, string> = {
  CASTER_SKILL_RANGE_ALL: 'ALL',
  CASTER_SKILL_RANGE_SINGLE: 'SINGLE',
};

/** Bascule de portée d'un skill (Lisha, Core Fusion Lisha, Sakura Ame, Ais
 *  Wallenstein) : portée obtenue tant que sa condition est remplie. */
export const SKILL_RANGE_SWITCHES: Record<string, string> = {
  BT_SKILL_RANGE_ALL: 'ALL',
  BT_SKILL_RANGE_SINGLE: 'SINGLE',
};

/** Une condition d'équipement est-elle satisfaite ? `undefined` = non
 *  évaluable statiquement (§ 12.1) → l'appelant remonte `unresolved`. */
export function gearConditionMet(
  condition: string | undefined,
  conditionValue: number | undefined,
  attackerElement: Element,
  defenderElement: Element,
  /** La cible : boss — évalue `TARGET_IS_BOSS` (preuve runtime : le +300 ‰
   *  pierce de Rhona, fixture 18/08/2026) — et classe (`TARGET_CLASS`) ;
   *  absent = non évaluable. */
  fight?: FightFacts,
  /** Classe `CCT_*` du PORTEUR du buff — évalue `OWNER_CLASS`
   *  (`BuffConditionValue` = enum CLASS_ENUM du binaire, même table que les
   *  quirks AAT_CLASS) ; absente = non évaluable. */
  ownerClass?: string,
  /** Le PORTEUR du buff est-il un boss ? — évalue `OWNER_IS_BOSS`. L'appelant
   *  le résout par le `TargetType` de la ligne : débuff `ENEMY_*` → porteur =
   *  la CIBLE (boss du scénario) ; `ME`/`MY_TEAM` → un héros, jamais boss.
   *  Ex. l'ENHANCE de l'EE de Gnosis Beth (`BID_CEQUIP_2000092`, ENEMY_TEAM,
   *  OWNER_IS_BOSS) : actif contre un boss — PROUVÉ par la mesure EE on/off
   *  du 24/08/2026 (tick ×2,0 → ×1,5). Absent = non évaluable. */
  ownerIsBoss?: boolean,
  /** Élément du PORTEUR du buff — évalue `OWNER_ELEMENT` (`CheckElementEqual`,
   *  valeur absente = 0 = Earth) ; absent = non évaluable. */
  ownerElement?: Element,
): boolean | undefined {
  if (condition === undefined) return true;
  // Élémentaires et TARGET_ELEMENT (CET_* de la CIBLE, cf. en-tête) : la
  // fonction partagée, le PORTEUR étant côté attaquant.
  const element = elementConditionMet(
    condition,
    conditionValue,
    { attackerElement, defenderElement },
    'attacker',
  );
  if (element !== undefined) return element;
  // `CheckIsBoss` : la valeur dit l'état attendu, 1 = boss, absente (0) = PAS un
  // boss (Monad Iota : +30 % de pénétration hors boss).
  const wantsBoss = conditionValue === 1;
  if (condition === 'TARGET_IS_BOSS')
    return fight?.isBoss === undefined ? undefined : fight.isBoss === wantsBoss;
  if (condition === 'TARGET_BREAK') return fight?.broken;
  if (condition === 'TARGET_HAS_BUFF' && conditionValue === SINGULARITY_MARK)
    return fight?.singularity;
  if (condition === 'TARGET_CLASS')
    return fight?.class !== undefined ? CLASS_ENUM[fight.class] === conditionValue : undefined;
  if (condition === 'OWNER_IS_BOSS')
    return ownerIsBoss === undefined ? undefined : ownerIsBoss === wantsBoss;
  if (condition === 'OWNER_ELEMENT')
    return ownerElement !== undefined
      ? ownerElement === ((conditionValue ?? 0) as Element)
      : undefined;
  if (condition === 'OWNER_CLASS')
    return ownerClass !== undefined ? CLASS_ENUM[ownerClass] === conditionValue : undefined;
  return undefined;
}

// ── Sélections de niveau (§ 17.5) ───────────────────────────────────────────

/** La ligne de buff au niveau demandé, comme `CBuffTempletContainer.GetBuffTemplet` :
 *  la liste parcourue DEPUIS LA FIN, la première ligne de niveau ≤ demandé —
 *  donc la plus haute ≤ demandé (un buff mono-niveau sert tous les paliers
 *  au-dessus), la DERNIÈRE de la table à égalité de niveau (Sigma
 *  `2000052_u_3` : `SKILL_START` puis `SKILL_FINISH`), et `undefined` sous la
 *  première ligne (le client rend `null`). Les lignes arrivent dans l'ordre de
 *  la table (`buffs.json`, tri stable par niveau). Exportée : la main de
 *  talisman et la sélection des lignes DoT (inputs.ts) suivent la MÊME règle. */
export function pickBuffRow(rows: DataBuffLevel[], level: number): DataBuffLevel | undefined {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].level <= level) return rows[i];
  return undefined;
}

/**
 * Les buffs qu'une ligne `BT_GROUP` pose (`Value` = id du groupe), au niveau
 * de la ligne. Chaque enfant prend le MOMENT de la ligne de groupe (création,
 * skills lanceurs) et sa condition quand elle en a une ; une condition
 * `OWNER_*` d'un groupe posé sur l'ennemi parle de la CIBLE (Edelweiss S3 :
 * « si la cible est seule ») et se lit `TARGET_*` sur un enfant qui vise le
 * lanceur. Groupe à TIRAGE (un enfant au hasard, Holy Night's Blessing
 * Dianne) : non développé, la ligne reste signalée — ses enfants sont des
 * buffs ordinaires (ATK, dégâts crit…) que les chips représentent déjà.
 * `undefined` : groupe absent ou non développé.
 */
export function groupChildren(
  row: DataBuffLevel,
  buffs: DamageBuffsData,
  level: number,
): { id: string; row: DataBuffLevel; own: DataBuffLevel }[] | undefined {
  const group = buffs.groups?.[String(row.value ?? '')];
  if (!group?.buffIds.length) return undefined;
  if (group.buffIds.length > 1 && group.all !== true) return undefined;
  const onEnemy = row.targetType?.startsWith('ENEMY') === true;
  const out: { id: string; row: DataBuffLevel; own: DataBuffLevel }[] = [];
  for (const id of group.buffIds) {
    const own = pickBuffRow(buffs.buffs[id] ?? [], level);
    // Marqueur sans stat (2000106, 2000079 S2) : rien pour le coup.
    if (!own || (own.type === 'BT_STAT' && own.stat === undefined)) continue;
    const cond = row.conditionType;
    const toTarget = onEnemy && own.targetType?.startsWith('ENEMY') !== true;
    out.push({
      id,
      own,
      row: {
        ...own,
        createType: row.createType,
        callerSkillType: row.callerSkillType,
        ...(cond !== undefined
          ? {
              conditionType: toTarget ? cond.replace(/^OWNER_/, 'TARGET_') : cond,
              conditionValue: row.conditionValue,
              conditionValue2: row.conditionValue2,
            }
          : {}),
      },
    });
  }
  return out.length ? out : undefined;
}

/** Lignes spéciales actives au niveau donné : la plus haute `IsAdd=false`
 *  ≤ niveau (remplace), plus toutes les `IsAdd=true` ≤ niveau (s'ajoutent). */
function activeSpecialRows(rows: DataSpecialOption[], level: number): DataSpecialOption[] {
  let base: DataSpecialOption | undefined;
  for (const r of rows)
    if (!r.isAdd && r.level <= level && (!base || r.level > base.level)) base = r;
  const adds = rows.filter((r) => r.isAdd && r.level <= level);
  return [...(base ? [base] : []), ...adds];
}

// ── Résolution ──────────────────────────────────────────────────────────────

/** Un buff est-il pertinent pour les dégâts du hit (signalement des procs) ? */
/** Ressource propre à un héros : un compteur, sans montant à lui seul. */
export const RESOURCE_TYPE = 'BT_STACK';

function damageRelevant(row: DataBuffLevel): boolean {
  return ATTACKER_TYPES.has(row.type) || DEFENDER_TYPES.has(row.type);
}

export function toActiveBuff(row: DataBuffLevel, buffId: string): ActiveBuff {
  return {
    type: row.type,
    ...(row.stat !== undefined ? { stat: row.stat } : {}),
    ...(row.applyingType !== undefined ? { applyingType: row.applyingType } : {}),
    ...(row.value !== undefined ? { value: row.value } : {}),
    // Buff VISIBLE et polarité : ce que lit le renfort ENHANCE (§ 14.1).
    ...(row.tooltipId ? { tooltipId: row.tooltipId } : {}),
    ...(isDebuffType(row.buffDebuffType) ? { debuff: true } : {}),
    ...(isPassiveCrit(row) ? { passive: true as const } : {}),
    // Familles plafonnées par BuffID (§ 9.1, 164/165) : l'id fait la clé du
    // cumul, `LimitValue` le plafond (absent = 0).
    ...(LIMIT_FAMILIES.has(row.type)
      ? { id: buffId, ...(row.limitValue !== undefined ? { limitValue: row.limitValue } : {}) }
      : {}),
  };
}

/** Collecteur partagé équipement/kit : classe et range les lignes de buff.
 *  `metConditions` : buffIds dont la condition d'ÉTAT est déclarée remplie
 *  par le scénario (z `cs`) — consommé par la branche `stateful`. */
export function makeCollector(
  buffs: DamageBuffsData,
  attackerElement: Element,
  defenderElement: Element,
  metConditions?: ReadonlySet<string>,
  fight?: FightFacts,
  /** Mode ALLIÉ (resolveAllyPassives) : les lignes viennent du kit/EE d'un
   *  AUTRE membre de l'équipe et le RECEVEUR est l'attaquant — seules les
   *  cibles `MY_TEAM*` qui l'atteignent (et les auras `ENEMY*`) comptent.
   *  `class` = classe `CCT_*` du receveur (cibles par classe, OWNER_CLASS). */
  allyReceiver?: { class?: string },
  /** Classe `CCT_*` du PORTEUR (mode classique) — décide si un proc ciblé
   *  `MY_TEAM_<CLASSE>` l'atteint (déclarabilité) ; absente = signalé sans
   *  témoin, jamais deviné. */
  wearerClass?: string,
): {
  info: GearPassivesInfo;
  feed: (
    source: GearSource,
    sourceId: string,
    buffId: string,
    row: DataBuffLevel,
    procCallers?: string[],
  ) => void;
  feedBuff: (
    source: GearSource,
    sourceId: string,
    buffId: string,
    level: number,
    procCallers?: string[],
  ) => void;
} {
  const info: GearPassivesInfo = { entries: [], dynamic: [], premium: [], unresolved: [] };

  /** Classe et range une ligne de buff (au niveau déjà choisi). `procCallers` :
   *  types des skills ACTIFS qui référencent un buff `SKILL_START` — ses
   *  lanceurs (cf. `GearPassiveEntry.proc`). */
  const feed = (
    source: GearSource,
    sourceId: string,
    buffId: string,
    tableRow: DataBuffLevel,
    procCallers?: string[],
  ): void => {
    // Stat de TOUR (`BT_STAT_TOWER_CONTENT` : trans_8 de Core Fusion Snow,
    // transcendance de Sigma) : un BT_STAT que le client n'ajoute que dans une
    // tour (`IsTowerModes`).
    if (tableRow.type === 'BT_STAT_TOWER_CONTENT' && !fight?.tower) return;
    // Buff d'équipe réservé à un ÉLÉMENT (Demiurge Lambda, EE de Titia) : le
    // receveur est toujours l'attaquant, son élément est connu — un buff
    // d'équipe ordinaire s'il correspond, rien sinon.
    const toElement = tableRow.targetType?.startsWith('MY_TEAM_ELEMENT_')
      ? TEAM_ELEMENT_TARGETS[tableRow.targetType.replace('MY_TEAM', 'ENEMY_TEAM')]
      : undefined;
    if (toElement !== undefined && toElement !== attackerElement) return;
    // `GetBuffCount` compte tout effet non neutre à ToolTipID, icône ou non.
    // Un PASSIVE ou un ON_SPAWN se pose sans tester sa condition (`CBuff`
    // l. 197) : Rhona (TARGET_IS_BOSS), Ryu Lion (OWNER_ELEMENT) l'ont toujours.
    if (tableRow.noIcon && (tableRow.tooltipId ?? 0) > 0 && tableRow.buffDebuffType === 'BUFF') {
      const tgt = tableRow.targetType ?? '';
      const cls = TEAM_CLASS_TARGETS[tgt];
      const receiverClass = allyReceiver ? allyReceiver.class : wearerClass;
      const reaches =
        (!allyReceiver && tgt === 'ME') ||
        tgt === 'MY_TEAM' ||
        (allyReceiver !== undefined && tgt === 'MY_TEAM_WITHOUT_ME') ||
        (cls !== undefined && receiverClass === cls);
      const ct0 = tableRow.createType ?? '';
      if (reaches && (ct0 === 'PASSIVE' || ct0 === 'ON_SPAWN'))
        (info.hiddenBuffs ??= []).push(buffId);
      else if (
        reaches &&
        (ct0 === 'PASSIVE2' || ct0 === 'ON_SPAWN2') &&
        tableRow.conditionType === undefined
      )
        (info.hiddenBuffs ??= []).push(buffId);
      // Posé à la fin d'une attaque sur un boss, retiré à la fin du skill
      // suivant (Ryu Lion, Heatwave Cop Delta) : présent dès la deuxième
      // attaque, ce que le scénario ne sait pas.
      else if (
        !allyReceiver &&
        tgt === 'ME' &&
        ct0 === 'SKILL_FINISH' &&
        tableRow.removeType === 'ON_SKILL_FINISH' &&
        tableRow.conditionType === 'TARGET_IS_BOSS' &&
        (tableRow.conditionValue === 1) === (fight?.isBoss === true)
      )
        (info.hiddenBuffHints ??= []).push({ buffId, when: 'after_attack' });
      // Posé au lancement d'un skill, sous la ressource pleine (Summer
      // Knight's Dream Ember, ultime).
      else if (
        !allyReceiver &&
        tgt === 'ME' &&
        ct0 === 'SKILL_START' &&
        tableRow.conditionType === 'OWNER_RESOURCE'
      )
        (info.hiddenBuffHints ??= []).push({
          buffId,
          when: 'full_resource',
          callers: (tableRow.callerSkillType ?? 'SKT_ALL').split(','),
        });
    }
    // Ressource propre du porteur : `BT_STACK_STAT` vaut stat × stacks
    // (`CBuff.RefreshStackStat`), `CASTER_STACK_OVER` se lit sur le même compte.
    // Sans seuil dans la donnée (`conditionValue2`), le plafond de la ressource.
    const resource =
      !allyReceiver && tableRow.conditionValue !== undefined
        ? fight?.resources?.[tableRow.conditionValue]
        : undefined;
    const resourceStat = tableRow.type === 'BT_STACK_STAT' && resource !== undefined;
    const row = {
      ...tableRow,
      ...(resourceStat ? { type: 'BT_STAT' } : {}),
      ...(CONTENT_STAT_TYPES.has(tableRow.type) ? { type: 'BT_STAT' } : {}),
      ...(toElement !== undefined ? { targetType: 'MY_TEAM' } : {}),
    };
    const ct = row.createType;
    // ── Mode ALLIÉ : sélection de cible AVANT tout — la ligne ne compte que
    // si elle ATTEINT le receveur (MY_TEAM*) ou l'ennemi (auras ENEMY*).
    let allyTarget: string | undefined;
    let allyTargetClass: string | undefined;
    if (allyReceiver) {
      const tgt = row.targetType ?? '';
      if (tgt.startsWith('MY_TEAM')) {
        const cls = TEAM_CLASS_TARGETS[tgt];
        if (cls !== undefined) {
          // Cible filtrée par CLASSE (preuve : « ally Strikers » d'Eris =
          // MY_TEAM_ATTACKER) — hors classe, la ligne ne touche pas le receveur.
          if (allyReceiver.class !== cls) return;
          allyTargetClass = cls;
        } else if (tgt !== 'MY_TEAM' && tgt !== 'MY_TEAM_WITHOUT_ME') {
          // Sélection SITUATIONNELLE (LOWEST_HP_RATE, HIGHEST_ATK, ONE…) :
          // non attribuable statiquement — signalée si damage-pertinente.
          if (damageRelevant(row)) {
            info.unresolved.push({
              source,
              sourceId,
              buffId,
              reason: `cible ${tgt} — sélection d'équipe situationnelle, non attribuable`,
            });
          }
          return;
        }
        allyTarget = 'MY_TEAM'; // atteint le receveur : classement côté attaquant
      } else if (tgt.startsWith('ENEMY')) {
        allyTarget = tgt; // aura sur l'ennemi : même classement que le porteur
      } else {
        return; // ME/self de l'allié : sans effet sur le hit de l'attaquant
      }
      // Familles CASTER (§ 9.1) : le client lit les stats du POSEUR
      // (`buff.Caster`) — ici l'allié, dont les stats ne sont pas saisies.
      // Contribution 0 signalée, jamais les stats de l'attaquant à sa place
      // (revue R18 : +27,5 % à 5 000 DEF pour BID_ITEM_UO_WEAPON_22).
      if (row.type === 'BT_DMG_CASTER_STAT' || row.type === 'BT_DMG_CASTER_LOST_HP_RATE') {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: 'stats du poseur allié non saisies — contribution 0',
        });
        return;
      }
      // Créations DYNAMIQUES (SKILL_START inclus : le proc part d'un skill de
      // l'ALLIÉ, pas d'une ligne du rapport) : jamais simulées d'office — mais
      // DÉCLARABLES côté attaquant (`side` + `maxStacks`, stacks déclarés
      // z `ab`) : prouvé in-game 23/08/2026 (le +20 % Strikers d'Eris à
      // 1 stack rend le S1 de Francesca exact).
      if (ct !== 'PASSIVE' && ct !== 'PASSIVE2') {
        if (
          damageRelevant(row) ||
          row.type === 'BT_STAT_PREMIUM' ||
          row.type === 'BT_MARKING' ||
          row.type.startsWith('BT_GROUP')
        ) {
          info.dynamic.push({
            source,
            sourceId,
            buffId,
            createType: ct ?? '',
            buff: toActiveBuff(row, buffId),
            side: allyTarget === 'MY_TEAM' ? 'attacker' : 'defender',
            ...(row.stackCount !== undefined && row.stackCount > 1
              ? { maxStacks: row.stackCount }
              : {}),
            ...(row.tooltipId !== undefined ? { tooltipId: row.tooltipId } : {}),
            ...(allyTargetClass !== undefined ? { targetClass: allyTargetClass } : {}),
          });
        }
        return;
      }
      // Passif restreint par skill : celui du RECEVEUR. Hors des lignes du
      // rapport (Skill Chain…) : contribution 0, signalé.
      if (
        row.callerSkillType !== undefined &&
        row.callerSkillType !== 'SKT_ALL' &&
        !row.callerSkillType.split(',').some((c) => REPORT_SKILL_TYPES.has(c.trim()))
      ) {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: `ne joue que sur ${row.callerSkillType} (hors des lignes du rapport) — contribution 0`,
        });
        return;
      }
    }
    // Proc SKILL_START : posé au LANCEMENT, il pèse sur le hit du lanceur
    // (preuve fixture Rhona 18/08/2026) — traité comme une entrée gatée par
    // ses lanceurs. Les autres créations dynamiques restent non simulées
    // d'office — mais DÉCLARABLES quand elles atteignent le porteur (`side`
    // + `maxStacks`, stacks déclarés z `ab` — même mécanique que les procs
    // d'alliés, demande Sevih 23/08/2026 : « dire ce perso a cette méca
    // stack N fois »).
    const isSkillStart = ct === 'SKILL_START';
    if (ct !== 'PASSIVE' && ct !== 'PASSIVE2' && !isSkillStart) {
      // Proc — jamais simulé ; signalé seulement s'il peut peser sur le hit.
      if (
        damageRelevant(row) ||
        row.type === RESOURCE_TYPE ||
        row.type === 'BT_MARKING' ||
        row.type.startsWith('BT_GROUP')
      ) {
        // Côté du proc, pour la DÉCLARATION : seuls les procs à valeur
        // (damageRelevant) qui atteignent le PORTEUR sont déclarables —
        // cibles ME/MY_TEAM, ou MY_TEAM_<CLASSE> si sa classe matche
        // (sémantique classe prouvée, cf. TEAM_CLASS_TARGETS) ; classe
        // inconnue = signalé sans témoin, jamais deviné. MARKING/GROUP
        // (flags sans valeur à stacker) et cibles ENEMY* (représentables
        // par les chips cible) restent signalés non déclarables.
        let side: GearDynamicEntry['side'];
        let targetClass: string | undefined;
        if (damageRelevant(row) || row.type === RESOURCE_TYPE) {
          const tgt = row.targetType ?? '';
          const cls = TEAM_CLASS_TARGETS[tgt];
          if (tgt === '' || tgt === 'ME' || tgt === 'MY_TEAM') side = 'attacker';
          else if (cls !== undefined && wearerClass !== undefined && wearerClass === cls) {
            side = 'attacker';
            targetClass = cls;
          } else if (tgt.startsWith('ENEMY')) side = 'defender';
        }
        info.dynamic.push({
          source,
          sourceId,
          buffId,
          createType: ct ?? '',
          buff: toActiveBuff(row, buffId),
          ...(side !== undefined ? { side } : {}),
          ...(side !== undefined && row.stackCount !== undefined && row.stackCount > 1
            ? { maxStacks: row.stackCount }
            : {}),
          ...(row.tooltipId !== undefined ? { tooltipId: row.tooltipId } : {}),
          ...(targetClass !== undefined ? { targetClass } : {}),
        });
      }
      return;
    }
    // BT_STAT_PREMIUM visant le PORTEUR (`ME` comme `MY_TEAM` — un buff
    // d'équipe couvre son porteur) : AFFICHÉ dans la fiche du héros, donc déjà
    // dans les stats SAISIES — jamais recompté comme un buff. Mais son TAUX
    // doit être CONNU du moteur : la fiche le porte en multiplicateur
    // (`buffRate` de CalcFinalStat, en ville comme en combat), et les plats du
    // canal buff (affinité, buffs plats de scénario) sont multipliés par lui.
    // PROUVÉ 18/08/2026 (Caren) : fiche nue 2314 (+732) exacte avec
    // Rp=100 (skill_8), fiche équipée 5631 → sub 4291 avec Rp=300 (+200 EE
    // Lv10), DEF de combat 5891 EXACTE = « le +60 » des 6 captures — c'était
    // le terme croisé trust(200) × Rp(300), pas un buff d'équipe à assiette
    // mystérieuse. Compatible avec la preuve Dianne 05/08/2026 (pierce 30 %
    // identique sur deux équipements : sans plats de trust sur la stat, le
    // terme croisé est nul et « déjà dans la fiche » suffisait).
    // Les plats (`OAT_ADD`) sont dans le sous-total défactorisé : rien à
    // collecter. `MY_TEAM_WITHOUT_ME` ne touche pas le porteur (l'apport aux
    // ALLIÉS attend le lot « buffs d'alliés »). Un premium CONDITIONNEL ou
    // non-passif n'existe pas en donnée 1.4.14 côté porteur : signalé, jamais
    // deviné.
    // En mode ALLIÉ, un premium N'EST PAS dans la fiche saisie du receveur
    // (la fiche est celle de la VILLE, sans équipe) : il descend le canal
    // buff normal — § 16.4 : le premium EST (une part de) buffVal/buffRate.
    // La main de talisman suit la MÊME règle (`SetBuffPremiumValue` : un seul
    // `m_nBuffValueRate`), PROUVÉE le 20/12/2026 sur Caren (DEF 9050 → 9340
    // avec Rp = 100 + 200 + 150, sept coups exacts). L'exception posée le
    // 24/08 lisait une Beth dont la fiche (190) ne portait pas ce talisman.
    if (row.type === 'BT_STAT_PREMIUM' && !allyReceiver) {
      const tgt = row.targetType ?? '';
      if (tgt !== 'ME' && tgt !== 'MY_TEAM') return; // apport aux alliés : resolveAllyPassives
      if (row.conditionType !== undefined || isSkillStart) {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: 'premium conditionnel/dynamique — hors doctrine fiche, contribution 0',
        });
        return;
      }
      if (tgt === 'MY_TEAM') (info.teamPremium ??= []).push({ sourceId, buffId, row });
      if (row.applyingType === 'OAT_RATE' && row.stat !== undefined) {
        info.premium.push({ source, sourceId, buffId, stat: row.stat, valueRate: row.value ?? 0 });
      }
      return;
    }
    const target = allyTarget ?? row.targetType ?? '';
    let side: GearPassiveEntry['side'] | undefined;
    if (target === 'MY_TEAM_WITHOUT_ME') side = 'allies';
    else if (target === 'ME' || target === 'MY_TEAM' || target === '') {
      // BT_STAT_PREMIUM n'arrive ici qu'en mode allié (canal buff, cf. supra).
      // La suite additionnelle (ADDITIVE_ATTACK_TYPE) : côté porteur seulement,
      // pour sa condition (cf. la constante).
      if (
        ATTACKER_TYPES.has(row.type) ||
        row.type === 'BT_STAT_PREMIUM' ||
        (row.type === ADDITIVE_ATTACK_TYPE && !allyReceiver) ||
        (TRIGGER_GATE_TYPES.has(row.type) && !allyReceiver && !isRandomTriggerGate(row)) ||
        // Sans montant propre : lue par `buildDamageReport` (portée du skill).
        (SKILL_RANGE_SWITCHES[row.type] !== undefined && !allyReceiver)
      )
        side = 'attacker';
      else if (row.type.startsWith('BT_WG_')) {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: 'agrégation jauge non désassemblée (§ 12.3)',
        });
        return;
      } else if (DEFENDER_TYPES.has(row.type)) {
        // Réduction des dégâts SUBIS par le héros ou son équipe : rien à voir
        // avec les dégâts qu'il inflige.
        return;
      } else if (row.type.startsWith('BT_DMG')) {
        // Famille DAMAGE hors référentiel — typiquement un BT inédit d'un
        // patch (1.4.15 : `BT_DMG_TARGET_DEBUFF_LIMIT` 164, trans_8 de
        // Demiurge Saeran, branché depuis). Sa sémantique n'est pas
        // désassemblée : contribution 0 SIGNALÉE, jamais devinée — l'écarter
        // en silence comme un soin cachait l'apparition du type.
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: `famille damage inconnue (${row.type}) — non desassemblee, contribution 0`,
        });
        return;
      } else return; // soins, CP/AP, boucliers… : sans effet sur le hit calculé
    } else if (target.startsWith('ENEMY')) {
      // BT_STAT posé sur l'ennemi (débuff de stat permanent ou au lancement —
      // ex. Rhona 2000008_3_3 : DEF -50 % au début du S3) : canal § 16.1 des
      // stats de la CIBLE, global ou par slot (branché 18/08/2026). Les
      // `BT_*_ENHANCE` de DoT (ex. le trans_8 de Gnosis Beth, l'ENHANCE de
      // son EE OWNER_IS_BOSS) : idem — consommés par les TICKS, pas par le
      // hit. Les passifs ENEMY_* SONT posés in-game : PROUVÉ le 24/08/2026
      // par la mesure discriminante EE on/off de Beth (tick ×2,0 avec EE,
      // ×1,5 sans — la lecture « jamais posé » du même jour était l'autre
      // branche d'une ambiguïté numérique 2 poses × 1,0 ≡ 1 pose × 2,0,
      // levée par cette mesure).
      if (
        DEFENDER_TYPES.has(row.type) ||
        row.type === 'BT_STAT' ||
        DOT_ENHANCE_TYPES.has(row.type) ||
        STAT_ENHANCE_TYPES.has(row.type)
      )
        side = 'defender';
      else return;
    } else return;

    // Buff restreint à UN skill (`TargetSkillType`) : gate de MÉCANIQUE
    // (ressource, cooldown… du skill VISÉ), pas de lanceur — non branché,
    // signalé, contribution 0 (jamais versé à tous).
    if (row.targetSkillType !== undefined && side !== 'allies') {
      info.unresolved.push({
        source,
        sourceId,
        buffId,
        reason: `restreint à ${row.targetSkillType} (TargetSkillType) — non branché`,
      });
      return;
    }
    // Restriction par skill LANCEUR — application PAR SLOT (10/08/2026) :
    // l'entrée porte ses lanceurs, `buildDamageReport` ne la verse qu'aux
    // slots qui matchent (les BT_STAT restreints passent par le canal § 16.1
    // PAR SLOT depuis le 18/08/2026 — stats recalculées pour la ligne). Pour
    // un proc SKILL_START, les lanceurs sont les skills ACTIFS qui le
    // référencent (`procCallers` — Caren 2000089_3_1 : S3/B2/B3, mesuré) ;
    // le CSV `CallerSkillType` ne décide que lorsqu'aucun skill actif ne le
    // porte (proc de passif/équipement — Rhona 2000008_passive_3, mesuré).
    // Hors intersection avec les lignes du rapport : contribution 0, signalé.
    let callers: string[] | undefined;
    if (isSkillStart && procCallers !== undefined) {
      callers = procCallers.filter((c) => REPORT_SKILL_TYPES.has(c));
      if (!callers.length) {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: 'proc SKILL_START porté hors des lignes du rapport — contribution 0',
        });
        return;
      }
    } else if (
      isSkillStart &&
      (row.callerSkillType === undefined || row.callerSkillType === 'SKT_ALL')
    ) {
      // SKILL_START « à tout skill » sans référent (ex. les quirks ACCURACY
      // dark/light : durée 1 tour, retiré ON_SKILL_FINISH) : le buff n'existe
      // QUE pendant le lancement — gated sur CHAQUE ligne du rapport, JAMAIS
      // global (sinon il gonflerait les stats servies aux TICKS des DoT :
      // c'était le −71 % du tick d'Eternal Bleeding, 24/08/2026 — le binaire
      // lit l'Effectiveness AU TICK, le proc a déjà expiré).
      callers = [...REPORT_SKILL_TYPES];
    } else if (row.callerSkillType !== undefined && row.callerSkillType !== 'SKT_ALL') {
      const all = row.callerSkillType.split(',').map((s) => s.trim());
      callers = all.filter((c) => REPORT_SKILL_TYPES.has(c));
      if (!callers.length) {
        info.unresolved.push({
          source,
          sourceId,
          buffId,
          reason: `réservé à ${row.callerSkillType} (hors des lignes du rapport) — contribution 0`,
        });
        return;
      }
    }

    const condition = row.conditionType;
    // Portée du skill lancé : le buff ne joue que sur les lignes de cette
    // portée. D'un allié, elle parlerait de SON skill : non évaluable ici.
    const range = condition !== undefined ? SKILL_RANGE_CONDITIONS[condition] : undefined;
    const ranges = allyReceiver ? undefined : fight?.skillRanges;
    const byRange = range !== undefined && ranges !== undefined;
    if (byRange)
      callers = (callers ?? [...REPORT_SKILL_TYPES]).filter(
        (c) => ranges[c] === range && (!isSkillStart || fight?.baseSkillRanges?.[c] === range),
      );
    // Buff que le skill vient de poser lui-même (Rush de Skadi, au début de son
    // S3) : un passif le lit au moment du coup, la condition est remplie. Les
    // buffs créés au lancement le sont un par un (`CSkillManager.GetBuffList` :
    // ceux de l'attaque d'abord, dans leur ordre, puis ceux des passifs) : un
    // buff de passif voit tous ceux de l'attaque, un buff de l'attaque ceux
    // placés avant lui (pénétration de la transcendance de Skadi).
    // La condition nomme un GROUPE d'effets (`ToolTipGroupTemplet`, R-269) :
    // remplie par un buff dont le tooltip en est membre.
    const group = row.conditionValue ?? 0;
    const members = buffs.tooltipGroups?.[String(group)] ?? [group];
    const posedBefore = (c: string): boolean => {
      const posed = fight?.selfPosed?.get(c);
      const ranks = members.flatMap((m) => posed?.get(m) ?? []);
      if (!ranks.length) return false;
      const at = Math.min(...ranks);
      if (!isSkillStart || procCallers === undefined) return true;
      return (fight?.attackBuffs?.get(c)?.indexOf(buffId) ?? -1) > at;
    };
    // Variante d'Ame : son S3 pose A ou B au lancement, d'après les PV de la
    // cible à cet instant (`CheckAvailable`, `HP * 1000 > MaxHP * valeur` pour
    // OVER, `<=` pour UNDER) — le réglage des PV de la cible les donne.
    const gateHp =
      TRIGGER_GATE_TYPES.has(row.type) &&
      isSkillStart &&
      (condition === 'TARGET_HPRATE_OVER' || condition === 'TARGET_HPRATE_UNDER')
        ? condition === 'TARGET_HPRATE_OVER'
          ? (fight?.targetHpPct ?? 100) * 10 > (row.conditionValue ?? 0)
          : (fight?.targetHpPct ?? 100) * 10 <= (row.conditionValue ?? 0)
        : undefined;
    const selfMet =
      !allyReceiver &&
      (condition === 'OWNER_HAS_BUFF' || condition === 'CASTER_HAS_BUFF') &&
      (members.some((m) => fight?.ownMarks?.has(m) === true) ||
        (callers !== undefined && callers.every(posedBefore)));
    // `allies` : jamais appliqué au porteur — affiché inactif, pas de condition.
    const met =
      side === 'allies'
        ? false
        : gateHp !== undefined
          ? gateHp
          : selfMet
            ? true
            : byRange
              ? callers!.length > 0
              : resource !== undefined && (resourceStat || condition === 'CASTER_STACK_OVER')
                ? resource.stacks >= (resourceStat ? 1 : (row.conditionValue2 ?? resource.max))
                : gearConditionMet(
                    condition,
                    row.conditionValue,
                    attackerElement,
                    defenderElement,
                    fight,
                    // OWNER_CLASS : le porteur du buff est le RECEVEUR (mode allié) —
                    // évaluable ; côté porteur classique, la classe n'est pas fournie.
                    allyReceiver?.class,
                    // OWNER_IS_BOSS : porteur = la CIBLE pour un débuff ENEMY_*
                    // (boss du scénario), un héros sinon (jamais boss).
                    target.startsWith('ENEMY') ? fight?.isBoss : false,
                    // OWNER_ELEMENT : même porteur — l'attaquant reçoit un buff
                    // d'équipe (« +30 % de dégâts aux alliés Earth »).
                    target.startsWith('ENEMY') ? defenderElement : attackerElement,
                  );
    if (met === undefined) {
      // Condition d'ÉTAT DE COMBAT (STATE_CONDITIONS) : entrée `stateful`,
      // active seulement si le scénario la déclare remplie — jamais devinée.
      if (condition !== undefined && STATE_CONDITIONS.has(condition)) {
        // Remplie d'office sur les attaques qui posent elles-mêmes le buff
        // attendu (S3 de Skadi), à déclarer sur les autres.
        const self =
          !allyReceiver &&
          (condition === 'OWNER_HAS_BUFF' || condition === 'CASTER_HAS_BUFF') &&
          callers !== undefined
            ? callers.filter(posedBefore)
            : [];
        if (self.length) {
          info.entries.push({
            source,
            sourceId,
            buffId,
            side,
            buff: toActiveBuff(row, buffId),
            condition,
            ...(row.conditionValue !== undefined ? { conditionValue: row.conditionValue } : {}),
            callers: self,
            ...(isSkillStart ? { proc: true as const } : {}),
            active: true,
          });
          callers = callers!.filter((c) => !self.includes(c));
        }
        info.entries.push({
          source,
          sourceId,
          buffId,
          side,
          buff: toActiveBuff(row, buffId),
          condition,
          ...(row.conditionValue !== undefined ? { conditionValue: row.conditionValue } : {}),
          ...(callers ? { callers } : {}),
          ...(isSkillStart ? { proc: true as const } : {}),
          stateful: true,
          active: metConditions?.has(buffId) === true,
        });
        return;
      }
      info.unresolved.push({
        source,
        sourceId,
        buffId,
        reason: `condition ${condition} non évaluable statiquement (§ 12.1)`,
      });
      return;
    }
    info.entries.push({
      source,
      sourceId,
      buffId,
      side,
      buff: {
        ...toActiveBuff(row, buffId),
        ...(resourceStat ? { stacks: resource.stacks } : {}),
      },
      ...(condition !== undefined ? { condition } : {}),
      ...(condition === 'TARGET_ELEMENT'
        ? { conditionElement: (row.conditionValue ?? 0) as Element }
        : {}),
      ...(callers ? { callers } : {}),
      ...(isSkillStart ? { proc: true as const } : {}),
      active: met,
    });
  };

  /** Toutes les lignes de buff d'un id, au niveau demandé. */
  const feedBuff = (
    source: GearSource,
    sourceId: string,
    buffId: string,
    level: number,
    procCallers?: string[],
  ): void => {
    const rows = buffs.buffs[buffId];
    if (!rows?.length) {
      info.unresolved.push({ source, sourceId, buffId, reason: 'buff absent de buffs.json' });
      return;
    }
    const row = pickBuffRow(rows, level);
    if (
      row &&
      !allyReceiver &&
      row.createType === 'PASSIVE' &&
      row.targetType === 'ME' &&
      row.turnDuration === -1 &&
      row.conditionType === undefined &&
      row.tooltipId !== undefined
    )
      (info.marks ??= []).push(row.tooltipId);
    if (!row) return;
    const expanded = row.type.startsWith('BT_GROUP') ? groupChildren(row, buffs, level) : undefined;
    if (!expanded) {
      feed(source, sourceId, buffId, row, procCallers);
      return;
    }
    // Ligne `BT_GROUP` : elle pose les buffs de son groupe — un buff posé par
    // deux chemins (deux lignes du même skill vers le même enfant : Delta
    // contre un boss OU une cible plus lente) reste UN buff, compté une fois.
    for (const { id, row: child } of expanded) {
      const before = { entries: info.entries.length, dynamic: info.dynamic.length };
      feed(source, sourceId, id, child, procCallers);
      const added = info.entries.splice(before.entries);
      const known = info.entries.filter((e) => e.buffId === id);
      if (known.some((e) => e.active)) {
        // déjà posé par un autre chemin : rien de plus
      } else if (added.some((e) => e.active)) {
        info.entries = info.entries.filter((e) => e.buffId !== id);
        info.entries.push(...added);
      } else info.entries.push(...added);
      const dyn = info.dynamic.splice(before.dynamic);
      for (const d of dyn)
        if (!info.dynamic.some((o) => o.buffId === d.buffId)) info.dynamic.push(d);
    }
  };

  return { info, feed, feedBuff };
}

/**
 * Les passifs d'équipement du porteur, ÉVALUÉS contre les éléments du
 * scénario. `attackerId` sert à retrouver l'EE (`characterLimit`).
 */
export function resolveGearPassives(
  attackerId: string,
  gear: GearSelection,
  equipment: DamageEquipmentData,
  buffs: DamageBuffsData,
  attackerElement: Element,
  defenderElement: Element,
  metConditions?: ReadonlySet<string>,
  fight?: FightFacts,
  /** Mode ALLIÉ : `attackerId` est l'ALLIÉ porteur, le receveur est
   *  l'attaquant du scénario (cf. makeCollector). */
  allyReceiver?: { class?: string },
  /** Classe `CCT_*` du porteur — déclarabilité des procs `MY_TEAM_<CLASSE>`. */
  wearerClass?: string,
): GearPassivesInfo {
  const { info, feedBuff } = makeCollector(
    buffs,
    attackerElement,
    defenderElement,
    metConditions,
    fight,
    allyReceiver,
    wearerClass,
  );

  /** Groupes d'options UNIQUES (arme/accessoire/talisman/EE) au niveau spécial
   *  donné ; `buffLevel` = niveau demandé aux buffs de ces lignes. */
  const feedUnique = (
    source: GearSource,
    groups: string[],
    specialLevel: number,
    buffLevel: number,
  ): void => {
    for (const gid of groups) {
      const rows = equipment.specialGroups[gid];
      if (!rows?.length) {
        info.unresolved.push({
          source,
          sourceId: gid,
          buffId: gid,
          reason: 'groupe absent des tables equipment',
        });
        continue;
      }
      for (const r of activeSpecialRows(rows, specialLevel))
        for (const b of r.buffIds ?? []) feedBuff(source, gid, b, buffLevel);
    }
  };

  if (gear.weapon) feedUnique('weapon', gear.weapon.groups, 1, gear.weapon.tier + 1);
  if (gear.amulet) feedUnique('amulet', gear.amulet.groups, 1, gear.amulet.tier + 1);
  // Rogue's Charm : interrupteur « +10 » (cf. en-tête) — lignes Lv1 + Lv10.
  if (gear.roguesCharm) feedUnique('talisman', gear.roguesCharm.groups, 10, 1);
  // Main stat du talisman : buff d'ÉQUIPE `MY_TEAM` (cf. GearSelection) —
  // niveau de ligne = enchant + 1 (pickBuffRow replie les paliers sans lignes
  // hautes, ex. 4★/5★ mono-niveau). En mode ALLIÉ : canal buff du receveur
  // (même doctrine PROUVÉE que l'EE premium d'Eris, 23/08/2026). En mode
  // PORTEUR : déjà dans la fiche, taux PREMIUM collecté comme les autres.
  if (gear.talismanMain) {
    const { buffId, enchant } = gear.talismanMain;
    feedBuff('talisman', buffId, buffId, Math.max(enchant, 0) + 1);
  }

  for (const s of gear.sets ?? []) {
    const rows = equipment.specialGroups[s.groupId];
    const breakCount = s.enchanted ? 4 : 0;
    const row = rows?.find((r) => r.breakLimitCounts.includes(breakCount)) ?? rows?.[0];
    if (!row) {
      info.unresolved.push({
        source: 'set',
        sourceId: s.groupId,
        buffId: s.groupId,
        reason: 'set absent des tables equipment',
      });
      continue;
    }
    // `IgnoreLowSet` (client : `CCharacterData.CreateBuffSetItem`) : quand la
    // ligne 4P retenue porte un buff 4P et le drapeau, les buffs du 2P ne
    // sont pas posés. Aucune ligne du jeu ne combine les deux au 15/10/2026
    // (Penetration, Speed, set 14 : 4P en stat ; Fortification : 4P vide).
    const fourBuff = s.pieces === 4 && row.fourPiece?.optionType === 'IOT_BUFF';
    const skipTwo = fourBuff && !!row.fourPiece?.buffId && row.ignoreLowSet === true;
    const effects = [
      ...(skipTwo ? [] : [row.twoPiece]),
      ...(s.pieces === 4 ? [row.fourPiece] : []),
    ];
    for (const e of effects) {
      // IOT_STAT (ATK %…) : canal 1 du § 15 — déjà dans la fiche SAISIE.
      if (!e || e.optionType !== 'IOT_BUFF' || !e.buffId) continue;
      // `buffLevel` RÉSOLU par datagen (`BuffLevel_xP` + 1, cf. l'en-tête) :
      // présent sur toute ligne à buff, une absence est une donnée cassée.
      if (e.buffLevel === undefined) {
        info.unresolved.push({
          source: 'set',
          sourceId: s.groupId,
          buffId: e.buffId,
          reason: 'buffLevel absent de equipment.json',
        });
        continue;
      }
      feedBuff('set', s.groupId, e.buffId, e.buffLevel);
    }
  }

  if (gear.ee) {
    const piece = Object.values(equipment.pieces).find(
      (p) => p.characterLimit === attackerId && p.subType === 'ITS_EQUIP_EXCLUSIVE',
    );
    // Pas de pièce liée au perso = il n'a PAS d'EE (état normal — l'UI envoie
    // « EE porté » par défaut sans savoir si le perso en a un).
    if (piece) {
      const enchant = gear.ee.enchant;
      // Lignes spéciales : niveau max(enchant, 1) (§ 17.5) — Lv1 base, Lv10 ADD/CHANGE.
      feedUnique('ee', piece.uniqueOptionGroups, Math.max(enchant, 1), 1);
      // Option principale à BUFF (« dégâts vs élément ») : niveau enchant + 1.
      for (const gid of piece.mainOptionGroups) {
        for (const o of equipment.optionGroups[gid] ?? []) {
          if (o.optionType !== 'IOT_BUFF' || !o.buffId) continue;
          feedBuff('ee', gid, o.buffId, enchant + 1);
        }
      }
    }
  }

  return info;
}

// ── Passifs du PERSONNAGE (kit — même canal que les boss, côté joueur) ──────

/** Miroir minimal du kit (characters.json) consommé ici. */
export interface KitCharacter {
  id: string;
  basicStar: number;
  /** Classe `CCT_*` — déclarabilité des procs `MY_TEAM_<CLASSE>` du kit. */
  class?: string;
  skills: { slot: number; id: string }[];
}

export interface KitSkill {
  id: string;
  type: string;
  levels: { level: number; buffIds: string[] }[];
  /** Marqueur BURSTABLE (coûts d'AP des bursts) — cf. `burstableSlotOf`. */
  burstAP?: number[];
}

/**
 * Slot UI du skill BURSTABLE d'un kit (marqueur `burstAP`, extrait de
 * `RequireAP` en CSV — datagen/lib/burst.ts) : S1 chez Caren/Valentine, S2
 * chez la plupart, S3 chez quelques-uns. `undefined` sans marqueur — l'appelant
 * décide de la dégradation (le moteur OMET les lignes burst et le signale,
 * jamais un slot supposé : le vieux « toujours S2 » était faux pour 74/125
 * persos, revue 18/08/2026).
 */
export function burstableSlotOf(
  skills: Iterable<{ type: string; burstAP?: number[] } | undefined>,
): Exclude<ReportSlot, 'DA'> | undefined {
  for (const s of skills) {
    if (!s?.burstAP?.length) continue;
    const slot = MAIN_SLOT_OF[s.type];
    if (slot !== undefined && slot !== 'DA') return slot;
  }
  return undefined;
}

/** Palier du passif UNIQUE par transcendance (`growth.transcend.skillLevel`,
 *  prouvé tables : basicStar 3 → transStar 9 = niveau 4). */
export function uniquePassiveLevel(
  transcend: { basicStar: number; transStar: number; skillLevel: number }[],
  basicStar: number,
  transStar: number,
): number {
  let best = 0;
  for (const r of transcend) {
    if (r.basicStar !== basicStar || r.transStar > transStar) continue;
    if (r.skillLevel > best) best = r.skillLevel;
  }
  return best;
}

/**
 * Les passifs STATIQUES du kit de l'attaquant (skills `*_PASSIVE`), évalués
 * contre les éléments du scénario — même doctrine que l'équipement :
 * `BT_STAT_PREMIUM` (déjà dans la fiche) jamais recompté comme buff mais son
 * TAUX est collecté (`info.premium`, défactorisation sheet.ts — 18/08/2026),
 * procs/GROUP signalés `dynamic` (ex. le passif par tour de H.Dianne = les
 * chips atk/chd/crit/spd), restrictions par skill signalées.
 *
 * Sélection de niveau : `SKT_UNIQUE_PASSIVE` = palier de TRANSCENDANCE
 * (`growth.transcend.skillLevel`) ; les autres passifs (classe, chain…) au
 * niveau MAX (pas de saisie UI — les niveaux ne portent que des textes en
 * 1.4.9 pour ces slots).
 */
// ── QUIRKS du compte (nœuds d'éveil « à impact » — buffs, jamais les stats) ──

/** Miroir minimal d'un nœud d'éveil (growth.awakening). */
export interface QuirkNode {
  id: string;
  groupType: string;
  applyType: string;
  applyTypeValue: number;
  levels: { level: number; optionType: string; buffId?: string }[];
}

/** Enum du binaire (dump.cs) — portée d'un nœud par sous-classe (classe :
 *  CLASS_ENUM, passives.ts). */
const SUBCLASS_ENUM: Record<string, number> = {
  ATTACKER: 1,
  BRUISER: 2,
  WIZARD: 3,
  ENCHANTER: 4,
  VANGUARD: 5,
  TACTICIAN: 6,
  SWEEPER: 7,
  PHALANX: 8,
  RELIEVER: 9,
  SAGE: 10,
};

/**
 * Buffs des nœuds d'éveil « boss » — lignes 198 à 201 de
 * `CharacterAwakeningLevelTemplet`, portées par les nœuds PVE 233 à 247 :
 * `CCharacterData.CheckNodeApply` ne les applique qu'à un monstre de type
 * ≥ `CT_BOSS_MONSTER`, JAMAIS au héros. Des `BT_STAT_PREMIUM` `ME` qui baissent
 * la RES (`…_Buff_RESIST_Down_*`) et l'EFF (`…_Avoid_Down_*`) de la CIBLE boss,
 * au canal de buff de sa stat (`bossQuirkRates`, même canal que son passif de
 * fiche) ; `resolveQuirkPassives` les écarte de l'attaquant.
 */
export const BOSS_QUIRK_BUFFS: ReadonlySet<string> = new Set([
  'Awakening_Boss_Buff_RESIST_Down_1',
  'Awakening_Boss_Buff_RESIST_Down_2',
  'Awakening_Boss_Avoid_Down_1',
  'Awakening_Boss_Avoid_Down_2',
]);

/** La ligne de niveau d'un nœud au niveau saisi (le niveau REMPLACE les inférieurs). */
function quirkLevelRow(node: QuirkNode, level: number): QuirkNode['levels'][number] | undefined {
  return node.levels.find((l) => l.level === level) ?? node.levels[node.levels.length - 1];
}

/**
 * Taux ‰ par `ST_*` que les quirks « boss » du compte (`BOSS_QUIRK_BUFFS`,
 * arbre PVE) posent sur une cible boss — le canal de buff de sa stat, sommé
 * avec son passif de fiche (spec § 16.3).
 */
export function bossQuirkRates(
  quirks: Record<string, number>,
  awakening: QuirkNode[],
  buffs: DamageBuffsData,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [nodeId, level] of Object.entries(quirks)) {
    if (level < 1) continue;
    const node = awakening.find((n) => n.id === nodeId);
    if (node?.groupType !== 'PVE') continue;
    const row = quirkLevelRow(node, level);
    if (!row?.buffId || !BOSS_QUIRK_BUFFS.has(row.buffId)) continue;
    const b = pickBuffRow(buffs.buffs[row.buffId] ?? [], 1);
    if (b?.type !== 'BT_STAT_PREMIUM' || b.applyingType !== 'OAT_RATE' || !b.stat) continue;
    out[b.stat] = (out[b.stat] ?? 0) + (b.value ?? 0);
  }
  return out;
}

/**
 * Les QUIRKS actifs du compte (réglage UI, hors z — comme le Codex), niveau
 * par nœud → buff du niveau (les nœuds `IOT_STAT` sont dans la fiche
 * AFFICHÉE via le paramètre éveil de CalcFinalStat § 17.4 — jamais recomptés,
 * l'UI ne propose d'ailleurs que les nœuds « à impact »). Portée du nœud :
 * `AAT_NONE` = tous, `AAT_ELEMENTAL`/`AAT_CLASS`/`AAT_SUBCLASS` = l'attaquant
 * doit matcher (enums du binaire ci-dessus) ; un type de portée inconnu est
 * SIGNALÉ, jamais deviné.
 */
export function resolveQuirkPassives(
  quirks: Record<string, number>,
  awakening: QuirkNode[],
  char: { element: Element; class?: string; subClass?: string },
  buffs: DamageBuffsData,
  defenderElement: Element,
  metConditions?: ReadonlySet<string>,
  fight?: FightFacts,
): GearPassivesInfo {
  const { info, feedBuff } = makeCollector(
    buffs,
    char.element,
    defenderElement,
    metConditions,
    fight,
    undefined,
    char.class,
  );
  for (const [nodeId, level] of Object.entries(quirks)) {
    if (level < 1) continue;
    const node = awakening.find((n) => n.id === nodeId);
    if (!node) {
      info.unresolved.push({
        source: 'quirk',
        sourceId: nodeId,
        buffId: nodeId,
        reason: 'nœud absent des tables awakening',
      });
      continue;
    }
    // Arbres que le jeu APPLIQUE (`CCharacterData.CheckNodeApply`, client
    // 1.4.18) : ELEMENTAL/JOB/UTILITY = tous contenus ; PVE = tout le PvE
    // (seule scène du rapport). ADVENTURE_LICENSE est encore dans les tables
    // mais refusé sans condition par le client depuis la fermeture du mode
    // (patch du 06/10/2026, arbre remboursé) — un niveau encore enregistré
    // chez un visiteur est signalé, contribution 0, comme un arbre inconnu.
    if (!['ELEMENTAL', 'JOB', 'UTILITY', 'PVE'].includes(node.groupType)) {
      info.unresolved.push({
        source: 'quirk',
        sourceId: nodeId,
        buffId: nodeId,
        reason: `arbre ${node.groupType} — jamais appliqué par le jeu, contribution 0`,
      });
      continue;
    }
    // Portée du nœud : ne s'applique qu'à l'attaquant qui matche.
    if (node.applyType === 'AAT_ELEMENTAL') {
      if (char.element !== (node.applyTypeValue as Element)) continue;
    } else if (node.applyType === 'AAT_CLASS') {
      if (CLASS_ENUM[char.class ?? ''] !== node.applyTypeValue) continue;
    } else if (node.applyType === 'AAT_SUBCLASS') {
      if (SUBCLASS_ENUM[char.subClass ?? ''] !== node.applyTypeValue) continue;
    } else if (node.applyType !== 'AAT_NONE') {
      info.unresolved.push({
        source: 'quirk',
        sourceId: nodeId,
        buffId: nodeId,
        reason: `portée ${node.applyType} inconnue — contribution 0`,
      });
      continue;
    }
    // Le niveau saisi REMPLACE les inférieurs (un buff par niveau).
    const row = quirkLevelRow(node, level);
    if (row?.optionType !== 'IOT_BUFF' || !row.buffId) continue; // stat : déjà en fiche
    // Nœud « boss » : la CIBLE seule le reçoit (`bossQuirkRates`).
    if (BOSS_QUIRK_BUFFS.has(row.buffId)) continue;
    feedBuff('quirk', nodeId, row.buffId, 1);
  }
  return info;
}

/** Slot UI des 3 skills PRINCIPAUX et du Dual Attack — les bursts tiennent leur
 *  niveau du slot du skill BURSTABLE (`burstableSlotOf`, garde datagen : niveaux
 *  alignés). Le Dual Attack, au sol ou en l'air, a le niveau de Chain Passive
 *  (`CSkillManager`, `_SkillLevelList[3]`). */
const MAIN_SLOT_OF: Record<string, ReportSlot> = {
  SKT_FIRST: 'S1',
  SKT_SECOND: 'S2',
  SKT_ULTIMATE: 'S3',
  [DUAL_ATTACK_SKILL]: 'DA',
  SKT_BACKUP_AERIAL: 'DA',
};

export function resolveKitPassives(
  char: KitCharacter,
  transStar: number,
  skills: Record<string, KitSkill>,
  transcend: { basicStar: number; transStar: number; skillLevel: number }[],
  buffs: DamageBuffsData,
  attackerElement: Element,
  defenderElement: Element,
  /** Niveaux de skill SAISIS (z `k`) — sélection des lignes de buff des skills
   *  ACTIFS ; absent = niveau max (défaut UI). */
  skillLevels: Partial<Record<ReportSlot, number>> = {},
  metConditions?: ReadonlySet<string>,
  fight?: FightFacts,
  /** Mode ALLIÉ : `char` est le kit de l'ALLIÉ, le receveur est l'attaquant
   *  du scénario (cf. makeCollector) — niveaux de skill au max (pas de
   *  saisie UI pour les alliés). */
  allyReceiver?: { class?: string },
): GearPassivesInfo {
  const selfPosed = new Map<string, Map<number, number>>();
  const attackBuffs = new Map<string, string[]>();
  const ownMarks = new Set<number>();
  const { info, feedBuff } = makeCollector(
    buffs,
    attackerElement,
    defenderElement,
    metConditions,
    { ...fight, selfPosed, attackBuffs, ownMarks },
    allyReceiver,
    char.class,
  );
  // Slot du skill BURSTABLE : ses déclinaisons burst tiennent leur niveau de
  // LUI (S1 chez Caren — le « toujours S2 » d'avant faussait la sélection des
  // lignes de buff pour 74/125 persos, revue 18/08/2026). Sans marqueur, un
  // burst retombe sur son niveau max (même règle que les actifs hors slot).
  const burstSlot = burstableSlotOf(char.skills.map((r) => skills[r.id]));
  // (Niveau effectif : passif UNIQUE = palier de transcendance ; skill ACTIF
  // = niveau saisi, clampé — ses `buffIds` par niveau portent les passifs
  // permanents du kit ; autres passifs (classe, chain…) = max.)
  const levelOf = (sk: KitSkill): { wanted: number; lv?: { buffIds: string[] } } => {
    let wanted: number;
    if (sk.type === 'SKT_UNIQUE_PASSIVE') {
      wanted = uniquePassiveLevel(transcend, char.basicStar, transStar);
    } else if (sk.type.includes('PASSIVE')) {
      wanted = sk.levels.length;
    } else {
      const slot =
        MAIN_SLOT_OF[sk.type] ?? (sk.type.startsWith('SKT_BURST_') ? burstSlot : undefined);
      if (slot === undefined && !sk.levels.some((l) => l.buffIds.length)) return { wanted: 0 };
      const asked = slot !== undefined ? skillLevels[slot] : undefined;
      wanted = Math.min(Math.max(asked ?? sk.levels.length, 1), sk.levels.length);
    }
    if (wanted < 1) return { wanted: 0 };
    const lv =
      sk.levels.filter((l) => l.level <= wanted).sort((a, b) => b.level - a.level)[0] ??
      sk.levels[0];
    return { wanted, lv };
  };
  // Lanceurs des procs SKILL_START : les skills ACTIFS (lignes du rapport)
  // qui référencent le buff au niveau servi — Caren 2000089_3_1 (+300 ‰
  // pierce) vit dans les buffIds de S3/B2/B3 : il pèse sur CES hits-là et
  // pas sur S1/B1 (mesuré 18/08/2026, ratio B2/B1 exact). Quand aucun skill
  // actif ne le porte (proc d'un skill passif — Rhona 2000008_passive_3), le
  // CSV `CallerSkillType` du buff décide (feed).
  const activeRefs = new Map<string, Set<string>>();
  for (const ref of char.skills) {
    const own = skills[ref.id];
    for (const b of (own && levelOf(own).lv?.buffIds) ?? []) {
      const row = buffs.buffs[b]?.[0];
      if (
        row?.type === 'BT_NONE' &&
        row.createType === 'PASSIVE' &&
        row.targetType === 'ME' &&
        row.turnDuration === -1 &&
        row.conditionType === undefined &&
        row.tooltipId !== undefined
      )
        ownMarks.add(row.tooltipId);
    }
    const sk = own;
    if (!sk || !REPORT_SKILL_TYPES.has(sk.type)) continue;
    const { lv } = levelOf(sk);
    attackBuffs.set(sk.type, lv?.buffIds ?? []);
    for (const [at, b] of (lv?.buffIds ?? []).entries()) {
      let refs = activeRefs.get(b);
      if (!refs) activeRefs.set(b, (refs = new Set()));
      refs.add(sk.type);
      const row = buffs.buffs[b]?.[0];
      if (
        row?.createType === 'SKILL_START' &&
        row.tooltipId !== undefined &&
        row.conditionType === undefined &&
        (row.createRate ?? 1000) >= 1000 &&
        (row.targetType === 'ME' || row.targetType === 'MY_TEAM')
      ) {
        const posed = selfPosed.get(sk.type) ?? new Map<number, number>();
        if (!posed.has(row.tooltipId)) posed.set(row.tooltipId, at);
        selfPosed.set(sk.type, posed);
      }
    }
  }
  // Un buff référencé par PLUSIEURS skills (CSV caller « S2,B1..B3 » : le même
  // templet couvre ses déclinaisons) est UNE instance en jeu — servi au premier
  // référent seulement. Sans cette dédup, chaque référence redevenait une
  // entrée et les lignes multi-callers comptaient N fois le même buff (Rhona
  // 2000008_1_4 : +1500 ‰ vs boss au lieu de +500 — revue 18/08/2026). Les
  // seuls buffs multi-référencés à PLUSIEURS niveaux sont hors pipeline dégâts
  // (garde datagen) : le niveau du premier référent est donc sans perte.
  const served = new Set<string>();
  for (const ref of char.skills) {
    const sk = skills[ref.id];
    if (!sk) continue;
    const { wanted, lv } = levelOf(sk);
    if (!lv) continue;
    for (const b of lv.buffIds) {
      if (served.has(b)) continue;
      served.add(b);
      const refs = activeRefs.get(b);
      feedBuff('kit', sk.id, b, wanted, refs ? [...refs] : undefined);
      const own = pickBuffRow(buffs.buffs[b] ?? [], wanted);
      // L'enfant d'un groupe déjà servi ne l'est pas une seconde fois par sa
      // propre référence (Midnight Rush Skadi S1 : groupe 159 et son enfant).
      if (own?.type.startsWith('BT_GROUP'))
        for (const c of groupChildren(own, buffs, wanted) ?? []) served.add(c.id);
      // Un DoT peut venir d'un groupe (Gnosis Beth, trans_8 : frappée, elle
      // pose son DoT) : moment du groupe, conditions de l'enfant lues au tick.
      const dotRows = own?.type.startsWith('BT_GROUP')
        ? (groupChildren(own, buffs, wanted) ?? []).map((c) => ({
            id: c.id,
            row: c.own,
            trigger: own.createType ?? '',
          }))
        : own
          ? [{ id: b, row: own, trigger: own.createType ?? '' }]
          : [];
      for (const { id, row: dotRow, trigger } of dotRows) {
        if (
          allyReceiver ||
          !dotRow.type.startsWith('BT_DOT_') ||
          dotRow.type === 'BT_DOT_CURSE_CAP' ||
          dotRow.targetType?.startsWith('ENEMY') !== true ||
          !PASSIVE_DOT_TRIGGERS.has(trigger)
        )
          continue;
        const slot =
          MAIN_SLOT_OF[sk.type] ?? (sk.type.startsWith('SKT_BURST_') ? burstSlot : undefined);
        (info.passiveDots ??= []).push({
          buffId: id,
          level: wanted,
          trigger,
          ...(slot !== undefined ? { slot } : {}),
        });
      }
    }
  }
  // Slot UI du skill SOURCE des procs signalés (affichage « Pilgrimage S2 »,
  // « Eris S2 ») — bursts rattachés au slot du burstable, comme partout.
  for (const d of info.dynamic) {
    const sk = skills[d.sourceId];
    if (!sk) continue;
    const slot =
      MAIN_SLOT_OF[sk.type] ?? (sk.type.startsWith('SKT_BURST_') ? burstSlot : undefined);
    if (slot !== undefined) d.slot = slot;
  }
  if (ownMarks.size) info.marks = [...new Set([...(info.marks ?? []), ...ownMarks])];
  return info;
}
