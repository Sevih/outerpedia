/**
 * AMONT PUR du moteur — du CONTRAT de l'UI (`debugState`, harnais § 1) aux
 * entrées de `report.ts`, importable côté node (harnais § 4 : le test des
 * fixtures rejoue un scénario SANS UI par ce même chemin).
 *
 * Étapes couvertes (report-inputs § 2) :
 *  - fiche saisie → stats de COMBAT par stat (identité § 16.1 via
 *    `sheetToCombatStat` : base au niveau, terme Codex, canaux de buffs) ;
 *  - affinité (Trust) : la chaîne PROPRE au perso (`trust` de
 *    characters.json — PV, ATK ou DEF), lignes dont le niveau requis est
 *    atteint, buffs plats RÉSOLUS dans buffs.json (jamais codés en dur) et
 *    versés au canal `buffValue` ;
 *  - chips de scénario → `ActiveBuff` via le catalogue FX (magnitudes
 *    STANDARD du jeu, doublement sourcées : desc officielle du glossaire +
 *    valeur dominante des occurrences réelles de buffs.json — cf. FX_CATALOG) ;
 *    un chip SANS magnitude standard (« certain percentage ») n'est JAMAIS
 *    deviné : il est remonté dans `unresolvedFx` et contribue 0 ;
 *  - kit → lignes de rapport : S1/S2/S3 (SKT_FIRST/SECOND/ULTIMATE), les
 *    états burst (SKT_BURST_1..3) rattachés au slot du skill BURSTABLE
 *    (`burstAP` — S1 chez Caren/Valentine, S2 chez la plupart) en SOUS-LIGNES
 *    avec LEUR `skillFactor` et LEURS chaînes (garde datagen : tous les
 *    bursts du roster ont le même nombre de niveaux que leur burstable — le
 *    niveau saisi s'applique 1:1).
 *
 * HORS périmètre v1 (documenté, jamais comblé en douce) : lignes DOT
 * (liaison buffIds → templets de buff), immunités de cible. Les passifs
 * d'équipement § 15 (canal 2 — buffs) sont branchés via gear.ts ; le canal 1
 * (stats chiffrées main/sub/sets %) reste dans la fiche SAISIE.
 */

import {
  isDebuffType,
  applyStatEnhance,
  collectStatChannels,
  effectiveValue,
  STAT_ENHANCE_TYPES,
  type ActiveBuff,
} from './aggregate';
import {
  addInfusedTeamBonuses,
  resolveChaosGrowth,
  type ChaosGrowthInput,
  moduleFitsClass,
  PRISM_CONTENT,
} from './chaos-growth';
import { DOT_ENHANCE_OF, DOT_TICK } from './dots';
import { applyRate, calcBaseStat } from './formula';
import {
  ADDITIVE_ATTACK_TYPE,
  TRIGGER_GATE_TYPES,
  stateGroupKey,
  bossQuirkRates,
  burstableSlotOf,
  gearConditionMet,
  pickBuffRow,
  groupChildren,
  givesStateCase,
  resolveGearPassives,
  resolveKitPassives,
  resolveQuirkPassives,
  type GearDynamicEntry,
  type GearPassiveApplied,
  type GearPassivesInfo,
  type HiddenBuffHint,
  type FightFacts,
  RESOURCE_TYPE,
  SKILL_RANGE_SWITCHES,
  toActiveBuff,
  type GearSelection,
} from './gear';
import {
  BASE_AMOUNT_STATS,
  bossPassiveActive,
  elementConditionMet,
  isForcedSensitiveCondition,
  resolveBossPassives,
  addedBossPassives,
  COMMON_BREAK_BUFFS,
  evaluateBossPassives,
  chipVersusPassive,
  replacedPassives,
  type GeasBuffs,
  type BossAddedBuffs,
  type BossPassiveContext,
  type BossPassivesInfo,
  TEAM_CLASS_TARGETS,
} from './passives';
import {
  buildDotLine,
  buildReportStates,
  buildSkillReport,
  permilleSuccessProbability,
  resistProbability,
  type ReportScenario,
  type ReportVariantInput,
  type SkillReport,
  type SkillReportOptions,
} from './report';
import { calcReverseHealValue, statOrFlatValue } from './recovery';
import { sheetToCombatStat } from './sheet';
import {
  Element,
  MAX_USER_TEAM_MEMBER,
  TARGET_OWN_STATS,
  type TargetOwnStatKey,
  DUAL_ATTACK_SKILL,
  type ReportSlot,
} from './types';

// ── Types structurels des JSON `data/generated/damage/` ─────────────────────
// (miroirs minimaux — la vérité est produite par datagen/damage/*)

export interface DataStatPair {
  min: number;
  max: number;
}

export interface DataSkillLevel {
  level: number;
  damageFactor: number;
  wgReduce: number;
  buffIds: string[];
}

export interface DataHit {
  id: string;
  chain: string;
  hit: number;
  damageFactor: number;
  maxHitCount: number;
}

export interface DataSkill {
  id: string;
  type: string;
  rangeType: string;
  levels: DataSkillLevel[];
  /** Coûts d'AP des bursts (CSV `RequireAP`) — marque le skill BURSTABLE :
   *  ses déclinaisons `SKT_BURST_1..3` se rattachent à SON slot. */
  burstAP?: number[];
  hits: DataHit[];
  hitsUnresolved?: boolean;
  /** Variantes de lancer du skill (un clip par index de trigger, suite
   *  additionnelle conditionnelle — datagen/damage/clips.ts, § 8.1 par clip). */
  variants?: ReportVariantInput[];
  /** Chaînes à l'affectation de clips NON résolue — fallback § 12.4. */
  clipsUnresolvedChains?: string[];
}

/** Forme obtenue en combat : `changeType` = ce qui la déclenche. */
export interface DataForm extends DataCharacter {
  baseId: string;
  changeType?: string;
}

export interface DataCharacter {
  id: string;
  element: string;
  basicStar: number;
  /** `CCT_*` / nom d'enum de sous-classe — portée des quirks (gear.ts). */
  class?: string;
  subClass?: string;
  baseStats: Record<string, DataStatPair>;
  skills: { slot: number; id: string }[];
  /** Chaîne d'affinité du perso (`TrustRewardTemplet` → `TrustBuffTemplet`,
   *  origine pour un fusionné sans lignes) — absente : aucun bonus. */
  trust?: { level: number; buffId: string }[];
  /** Buff de la Gift Infusion du héros — absent : il n'en a pas. */
  dailyGiftBuffId?: string;
}

export interface DamageCharactersData {
  characters: Record<string, DataCharacter>;
  /** Héros TRANSFORMÉS (Demiurge Saeran, Demiurge Luna), par id de forme. */
  forms?: Record<string, DataForm>;
  skills: Record<string, DataSkill>;
}

export interface DamageGrowthData {
  archive: { level: number; atkRate: number; defRate: number; hpRate: number }[];
  /** Paliers de transcendance — `skillLevel` = niveau du passif UNIQUE. */
  transcend: { basicStar: number; transStar: number; skillLevel: number }[];
  /** Nœuds d'éveil (quirks du compte) — les `IOT_BUFF` seuls comptent ici. */
  awakening: {
    id: string;
    /** `ELEMENTAL`/`JOB`/`UTILITY` (tous contenus), `PVE` ; tout autre arbre
     *  (`ADVENTURE_LICENSE`, encore dans les tables) n'est jamais appliqué. */
    groupType: string;
    applyType: string;
    applyTypeValue: number;
    levels: { level: number; optionType: string; value?: number; buffId?: string }[];
  }[];
  /** Nœuds du Personal Gift, propres à chaque héros (chaos-growth.ts). */
  personalGift?: DamageGrowthData['awakening'];
  maxLevelSteps: {
    basicStar: number;
    element: string;
    requireLevel: number;
    maxLevel: number;
    modifierAfter100: number;
  }[];
  /** Buff de guilde (§ 16.2) : par niveau 1..10, la part MAX_HP et ses modes. */
  guildMaxHp: {
    level: number;
    maxHpValue: number;
    modes: string[];
    ignoreModes?: string[];
  }[];
  /** Event buffs MAX_HP HORS guilde (§ 16.2) — buff de titre « Premium
   *  Body » en 1.4.9 ; même somme du manager. */
  titleMaxHp: {
    group: number;
    title: string;
    maxHpValue: number;
    modes: string[];
    ignoreModes?: string[];
  }[];
}

export interface DataBuffLevel {
  level: number;
  type: string;
  stat?: string;
  applyingType?: string;
  value?: number;
  /** `LimitValue` — plafond par `BuffID` des familles `*_LIMIT` (§ 9.1). */
  limitValue?: number;
  /** Cible du buff (`ME`, `ENEMY_TEAM`…) — classement des passifs de boss. */
  targetType?: string;
  /** `PASSIVE` = permanent au combat ; le reste est dynamique (état). */
  createType?: string;
  /** `BUFF_CONDITION_TYPE` brut (`ATTACKER_ELEMENT_WIN`…). */
  conditionType?: string;
  /** `BuffConditionValue` — pour `TARGET_ELEMENT` : CET_* de la CIBLE
   *  (absent = 0 = terre, preuve gear.ts). */
  conditionValue?: number;
  /** Seuil de stacks de `CASTER_STACK_OVER` (`>=`) ; `conditionValue` dit alors
   *  l'effet compté. */
  conditionValue2?: number;
  /** `TargetSkillType` (`SKT_*`) — buff restreint à UN skill. */
  targetSkillType?: string;
  /** `CallerSkillType` (`SKT_*`, CSV) — buff restreint aux skills LANCEURS
   *  (ex. nœuds « Chain Damage » : SKT_STRIKE_* seulement). */
  callerSkillType?: string;
  /** ‰ — proba de pose (`CheckProbabilityPermille` puis CheckResist § 5). */
  createRate?: number;
  /** Valeur effective = `value × stacks` (§ 14.1). */
  stackCount?: number;
  /** `IsIDOverlap` — deux poses du même `BuffID` coexistent ; sinon la
   *  seconde retrouve la première (`CBuff`, `FindBuff(BuffID)`). */
  isIdOverlap?: boolean;
  /** `IsTypeOverlap` — coexiste avec un buff du même type et d'un autre
   *  `BuffID` ; sinon il le remplace (`heldRankOptions`, singularity.ts). */
  isTypeOverlap?: boolean;
  /** `PriorityGroup` / `PriorityLevel` — un seul buff du groupe par porteur, le
   *  niveau le plus haut (`replacedPassives`, passives.ts). */
  priorityGroup?: number;
  priorityLevel?: number;
  /** `BuffRemoveType` (`ON_SKILL_FINISH`, `ON_TURN_END`…). */
  removeType?: string;
  /** Compté par le jeu comme buff ou débuff, mais sans icône en combat. */
  noIcon?: true;
  /** `IsEquip` — buff porté par un équipement (EE, set…), pas par le kit. */
  isEquip?: boolean;
  /** Pose sans jet de résistance § 5 si `isIgnoreResist` (dont
   *  `DEBUFF_IGNORE_RESIST`, `DEBUFF_IGNORE_ALL`) ; ≥ DEBUFF = débuff
   *  (`IsDebuff`, polarité du renfort ENHANCE § 14.1). */
  buffDebuffType?: string;
  /** Tours de présence (`-1` = permanent) — affichage des lignes DoT. */
  turnDuration?: number;
  /** Jointure vers le glossaire des effets (même espace d'ids que
   *  `conditionValue` des conditions `*_HAS_BUFF*`) — icône/nom UI. */
  tooltipId?: number;
}

export interface DamageBuffsData {
  buffs: Record<string, DataBuffLevel[]>;
  /** Buffs posés par une ligne `BT_GROUP` (`Value` = id du groupe) : tous
   *  (`all`), sinon un seul, tiré au sort quand il y en a plusieurs. */
  groups?: Record<string, { buffIds: string[]; all?: boolean }>;
  /** `ToolTipGroupTemplet` : groupe → `ToolTipID` membres, pour les groupes qui
   *  ne se réduisent pas à leur propre id. Une condition `*_HAS_BUFF` nomme un
   *  GROUPE : le client cherche un buff porté dont le tooltip en est membre
   *  (R-269). Absent : chaque groupe vaut son seul id. */
  tooltipGroups?: Record<string, number[]>;
}

// ── Miroirs minimaux d'equipment.json (la vérité : datagen/damage/equipment.ts) ──

export interface DataItemOption {
  id: string;
  optionType: string;
  stat?: string;
  applyingType?: string;
  value?: number;
  factor?: number;
  maxValue?: number;
  buffId?: string;
  rate: number;
}

export interface DataSetEffect {
  optionType: string;
  stat?: string;
  applyingType?: string;
  value?: number;
  buffId?: string;
  buffLevel?: number;
}

export interface DataSpecialOption {
  level: number;
  isAdd: boolean;
  breakLimitCounts: number[];
  /** `IgnoreLowSet` : un buff 4P posé retire les buffs du 2P (sets, cf. gear.ts). */
  ignoreLowSet?: boolean;
  twoPiece?: DataSetEffect;
  fourPiece?: DataSetEffect;
  buffIds?: string[];
}

export interface DataPiece {
  id: string;
  subType: string;
  characterLimit?: string;
  mainOptionGroups: string[];
  uniqueOptionGroups: string[];
  setOptionGroups: string[];
}

export interface DamageEquipmentData {
  pieces: Record<string, DataPiece>;
  optionGroups: Record<string, DataItemOption[]>;
  specialGroups: Record<string, DataSpecialOption[]>;
}

/** Kit d'un monstre preset (miroir minimal de targets.json). */
export interface DataTargetSkill {
  id: string;
  /** `SKT_MONSTER_*`, `SKT_RAGE_ENTER*` (skill d'enrage — passives.ts)… */
  type: string;
  subType: string;
  levels: { level: number; buffIds: string[] }[];
}

export interface DataTarget {
  id: string;
  element: string;
  /** Classe `CCT_*` du monstre. */
  class?: string;
  /** Immunités : types `BT_*` qui ne prennent pas, stats `ST_*` qu'aucun
   *  débuff ne baisse (`IsImmune`, `IsImmuneStat`). */
  buffImmune?: string[];
  statBuffImmune?: string[];
  skills: { slot: number; id: string }[];
  /** `breakBuffIds` : buffs que la cible porte tant qu'elle est en break. */
  rage?: { breakBuffIds?: string[] };
}

export interface DamageTargetsData {
  targets: Record<string, DataTarget>;
  skills: Record<string, DataTargetSkill>;
}

export interface DamageData {
  characters: DamageCharactersData;
  growth: DamageGrowthData;
  buffs: DamageBuffsData;
  /** Cibles preset (kits → passifs de boss) — OPTIONNEL : sans elle, un
   *  `monsterId` de cible est signalé non résolu, jamais tu. */
  targets?: DamageTargetsData;
  /** Pièces/groupes d'options (passifs d'équipement § 15) — OPTIONNEL : sans
   *  elle, un équipement sélectionné est signalé non résolu, jamais tu. */
  equipment?: DamageEquipmentData;
}

// ── Référentiels ─────────────────────────────────────────────────────────────

/** `CET_*` (données) et slugs UI → enum du moteur. */
const ELEMENT_BY_KEY: Record<string, Element> = {
  CET_EARTH: Element.Earth,
  CET_WATER: Element.Water,
  CET_FIRE: Element.Fire,
  CET_LIGHT: Element.Light,
  CET_DARK: Element.Dark,
  earth: Element.Earth,
  water: Element.Water,
  fire: Element.Fire,
  light: Element.Light,
  dark: Element.Dark,
};

export function elementOf(key: string): Element | undefined {
  return ELEMENT_BY_KEY[key];
}

/** Slug de fiche UI → enum `ST_*` et clé de `baseStats` (characters.json). */
const SHEET_STAT_MAP: Record<string, { st: string; base?: string }> = {
  atk: { st: 'ST_ATK', base: 'Atk' },
  def: { st: 'ST_DEF', base: 'Def' },
  hp: { st: 'ST_HP', base: 'HP' },
  speed: { st: 'ST_SPEED', base: 'Speed' },
  critical_rate: { st: 'ST_CRITICAL_RATE', base: 'CriticalRate' },
  critical_dmg: { st: 'ST_CRITICAL_DMG_RATE', base: 'CriticalDMGRate' },
  pierce_power_rate: { st: 'ST_PIERCE_POWER_RATE' },
  damage_boost: { st: 'ST_DMG_BOOST' },
  buff_chance: { st: 'ST_BUFF_CHANCE', base: 'BuffChance' },
};

/** Enum `ST_*` → slug de fiche UI (libellés des passifs de boss, § 9.1). */
export function sheetSlugOfStat(st: string): string | undefined {
  return Object.entries(SHEET_STAT_MAP).find(([, m]) => m.st === st)?.[0];
}

/** Enum `ST_*` → clé des stats de CIBLE du scénario (famille TARGET_STAT
 *  § 9.1) — pendant défenseur de SHEET_STAT_MAP : les seules stats que la
 *  cible du scénario porte (preset ou saisie), le reste contribue 0. */
const TARGET_STAT_MAP: Record<string, TargetStatKey> = {
  ST_HP: 'hp',
  ST_DEF: 'def',
  ST_DMG_REDUCE_RATE: 'dmgRed',
  ST_E_CRI_DMG_REDUCE: 'cdmgRed',
  // RES : le jet de pose des débuffs (§ 5, `CFormula.CheckResist`).
  ST_BUFF_RESIST: 'res',
  // Lues par `BT_DMG_TARGET_STAT` (Thumping Odyssey : 10 % de l'ATK du boss).
  ...TARGET_OWN_STATS,
};

/** Taux Codex par stat (‰ CUMULÉS au niveau du compte) — seuls ATK/DEF/HP. */
function archiveRateFor(slug: string, codexLevel: number, growth: DamageGrowthData): number {
  if (codexLevel < 1) return 0;
  const row = growth.archive.find((r) => r.level === codexLevel);
  if (!row) return 0;
  if (slug === 'atk') return row.atkRate;
  if (slug === 'def') return row.defRate;
  if (slug === 'hp') return row.hpRate;
  return 0;
}

// ── Buff de guilde (spec § 16.2 — event buff MAX_HP, prouvé binaire) ────────

/**
 * Slug de mode d'encounters → `DUNGEON_MODE` brut. Les SIX slugs story
 * (`normal`, `normal_hard`, `normal_very_hard`, `origin`, `origin_hard`,
 * `origin_very_hard` — DM_NORMAL éclaté par type de zone AreaTemplet, cf.
 * STORY_MODES du générateur encounters ; Very Hard ajoutés au patch 1.4.23)
 * sont le MÊME mode DM_NORMAL ; tous les autres slugs sont l'enum en minuscules sans
 * préfixe (vérifié sur la liste 1.4.9 — qui ne connaît ni AGT_NEW_* ni
 * l'Origin Story : découpage purement site).
 */
export function dungeonModeOf(encounterMode: string): string {
  return encounterMode === 'normal_hard' ||
    encounterMode === 'normal_very_hard' ||
    encounterMode === 'origin' ||
    encounterMode === 'origin_hard' ||
    encounterMode === 'origin_very_hard'
    ? 'DM_NORMAL'
    : `DM_${encounterMode.toUpperCase()}`;
}

/** `MaxHPRate` (CCharacterData, C#) : `float32(100 + Σ) × 0.01f` —
 *  Σ = somme des `BuffValue` de TOUS les event buffs MAX_HP actifs. */
export function eventMaxHpRate(sum: number): number {
  return Math.fround((sum + 100) * Math.fround(0.01));
}

/** `get_MaxHP` : `floor(float32(rate × float32(HP)))`. */
export function applyMaxHpRate(hp: number, rate: number): number {
  return Math.floor(Math.fround(rate * Math.fround(hp)));
}

/** Une part de la somme MAX_HP § 16.2 (guilde, titre…), active ou non. */
export interface MaxHpBuffPart {
  source: 'guild' | 'title';
  /** Niveau de guilde retenu (part guilde seulement, clampé au dernier palier). */
  level?: number;
  /** `BuffValue` brut des tables (‰ de rien — des points de %). */
  value: number;
  /** Vrai si le mode du contenu est éligible (ou coche manuelle). */
  active: boolean;
}

/** La somme MAX_HP appliquée (ou pas) au scénario — exposée pour le harnais. */
export interface MaxHpBuffInfo {
  parts: MaxHpBuffPart[];
  /** Σ des valeurs ACTIVES (0 = rien ne s'applique dans ce contenu). */
  sum: number;
  /** Multiplicateur float32 réellement appliqué quand Σ > 0. */
  rate: number;
  hpBefore: number;
  /** HP de combat après application — égal à `hpBefore` si Σ = 0. */
  hpAfter: number;
}

/**
 * Palier post-100 applicable au niveau donné (spec § 3.2) — 0 sinon. Le jeu
 * filtre les lignes sur le step de niveau max COURANT du perso
 * (`CCharacterData`) : à un plafond de percée (lv 105, lv 110), un perso qui a
 * DÉJÀ franchi la percée suivante (step 2, step 3) n'a pas encore le palier du
 * step suivant (0), alors que celui qui ne l'a pas franchie garde celui de son
 * step (200, 400 ‰ selon la ligne). Le calculateur ne demande pas le step :
 * il suppose la percée suivante NON franchie, comme toujours (décision Sevih
 * du 15/10/2026, revue B6) — dit en infobulle du niveau dans l'UI.
 */
export function modifierAfter100For(
  char: Pick<DataCharacter, 'element'> & { basicStar?: number },
  level: number,
  growth: DamageGrowthData,
): number {
  if (level <= 100) return 0;
  const step = growth.maxLevelSteps.find(
    (s) =>
      s.element === char.element &&
      (char.basicStar === undefined || s.basicStar === char.basicStar) &&
      s.requireLevel < level &&
      level <= s.maxLevel,
  );
  return step?.modifierAfter100 ?? 0;
}

// ── Catalogue des chips de scénario (magnitudes STANDARD du jeu) ─────────────

/**
 * Chaque entrée est doublement sourcée (04/08/2026) : la desc OFFICIELLE du
 * glossaire du jeu (« Increases Attack by 30%. ») et la valeur DOMINANTE des
 * occurrences réelles de buffs.json (ex. ST_ATK OAT_RATE : 300 ‰ sur 183/244
 * lignes). `null` = magnitude non standardisée par le jeu (« a certain
 * percentage ») : le chip est remonté `unresolvedFx`, contribution 0.
 *
 * Chaque chip est un buff VISIBLE : il porte le `ToolTipID` de l'effet du
 * glossaire qu'elle affiche (clé `effectByKey` de l'UI — index.tsx ; aussi
 * le tooltip dominant des lignes de même magnitude de buffs.json, 17/10/2026)
 * et sa polarité — le renfort STAT_BUFF/DEBUFF_ENHANCE du porteur s'y
 * applique (§ 14.1).
 */
/** Famille `IsBuffStat` du client (`CBuff`) : immunité jugée sur la stat. */
const STAT_BUFF_TYPES: ReadonlySet<string> = new Set([
  'BT_STAT',
  'BT_STACK_STAT',
  'BT_STAT_PREMIUM',
  'BT_STAT_TOWER_CONTENT',
  'BT_STAT_WORLD_BOSS',
  'BT_STAT_SINGULARITY',
  'BT_STAT_GUILD_RAID',
  'BT_STAT_CHAOS_LIFT',
]);

/** L'immunité de la cible vise ses débuffs et ses NEUTRAL2 (`CBuff`,
 *  `IsDebuff || IsNeutral2`), jamais un buff ni un NEUTRAL. */
function immunityApplies(buffDebuffType: string | undefined): boolean {
  return isDebuffType(buffDebuffType) || buffDebuffType === 'NEUTRAL2';
}

export const FX_CATALOG: Record<string, ActiveBuff | null> = {
  // Attaquant — buffs.
  atk: { type: 'BT_STAT', stat: 'ST_ATK', applyingType: 'OAT_RATE', value: 300, tooltipId: 7 },
  def: { type: 'BT_STAT', stat: 'ST_DEF', applyingType: 'OAT_RATE', value: 500, tooltipId: 6 },
  chd: {
    type: 'BT_STAT',
    stat: 'ST_CRITICAL_DMG_RATE',
    applyingType: 'OAT_ADD',
    value: 500,
    tooltipId: 12,
  },
  pen: {
    type: 'BT_STAT',
    stat: 'ST_PIERCE_POWER_RATE',
    applyingType: 'OAT_ADD',
    value: 300,
    tooltipId: 8,
  },
  spd: { type: 'BT_STAT', stat: 'ST_SPEED', applyingType: 'OAT_RATE', value: 300, tooltipId: 15 },
  eff: {
    type: 'BT_STAT',
    stat: 'ST_BUFF_CHANCE',
    applyingType: 'OAT_RATE',
    value: 1000,
    tooltipId: 9,
  },
  // Attaquant — débuffs (miroir).
  atk_down: {
    type: 'BT_STAT',
    stat: 'ST_ATK',
    applyingType: 'OAT_RATE',
    value: -300,
    tooltipId: 18,
    debuff: true,
  },
  def_down: {
    type: 'BT_STAT',
    stat: 'ST_DEF',
    applyingType: 'OAT_RATE',
    value: -500,
    tooltipId: 17,
    debuff: true,
  },
  chd_down: {
    type: 'BT_STAT',
    stat: 'ST_CRITICAL_DMG_RATE',
    applyingType: 'OAT_ADD',
    value: -500,
    tooltipId: 23,
    debuff: true,
  },
  pen_down: {
    type: 'BT_STAT',
    stat: 'ST_PIERCE_POWER_RATE',
    applyingType: 'OAT_ADD',
    value: -300,
    tooltipId: 19,
    debuff: true,
  },
  spd_down: {
    type: 'BT_STAT',
    stat: 'ST_SPEED',
    applyingType: 'OAT_RATE',
    value: -300,
    tooltipId: 26,
    debuff: true,
  },
  eff_down: {
    type: 'BT_STAT',
    stat: 'ST_BUFF_CHANCE',
    applyingType: 'OAT_RATE',
    value: -1000,
    tooltipId: 20,
    debuff: true,
  },
  // Cible.
  t_def: { type: 'BT_STAT', stat: 'ST_DEF', applyingType: 'OAT_RATE', value: 500, tooltipId: 6 },
  t_def_down: {
    type: 'BT_STAT',
    stat: 'ST_DEF',
    applyingType: 'OAT_RATE',
    value: -500,
    tooltipId: 17,
    debuff: true,
  },
  t_res: {
    type: 'BT_STAT',
    stat: 'ST_BUFF_RESIST',
    applyingType: 'OAT_RATE',
    value: 1000,
    tooltipId: 10,
  },
  t_res_down: {
    type: 'BT_STAT',
    stat: 'ST_BUFF_RESIST',
    applyingType: 'OAT_RATE',
    value: -1000,
    tooltipId: 21,
    debuff: true,
  },
  t_marked: { type: 'BT_MARKING', tooltipId: 36, debuff: true },
  // Magnitude propre à chaque skill : plus de chip (20/12/2026), l'effet se
  // déclare sous le nom du skill (`isDeclarableTargetDebuff`). Les clés restent
  // pour les anciens liens, signalées non résolues.
  t_dmg_red: null,
  t_dmg_taken: null,
};

/**
 * Tooltips des 6 buffs STANDARDS couverts par les chips attaquant ci-dessus
 * (tooltip → clé de chip). Un proc de skill qui porte un de ces tooltips EST
 * ce buff visible en jeu, LITTÉRALEMENT (vérifié table entière 23/08/2026 :
 * magnitudes identiques aux chips — ex. tooltip 7 = ST_ATK 300 ‰ sur 75/76
 * lignes) et il ne se cumule pas avec lui (`isTypeOverlap`) : il se déclare
 * par la CHIP, jamais par un stepper de stacks (retour Sevih 23/08 — « les
 * buffs de Pilgrimage sont les mêmes que dans caster buffs, là tu déclares
 * en double »). Un effet visible mais DISTINCT (tooltip propre au perso, ex.
 * +50 % vs break) garde son stepper : ce n'est pas le même buff.
 */
export const FX_CHIP_TOOLTIPS: Record<number, string> = {
  6: 'def',
  7: 'atk',
  8: 'pen',
  9: 'eff',
  12: 'chd',
  15: 'spd',
};

/** Tooltips des débuffs STANDARD de la cible (chips `t_*`) : déclarés par leur
 *  chip, jamais par un stepper. */
const TARGET_CHIP_TOOLTIPS: ReadonlySet<number> = new Set(
  Object.entries(FX_CATALOG).flatMap(([key, b]) =>
    key.startsWith('t_') && b?.tooltipId !== undefined ? [b.tooltipId] : [],
  ),
);

/**
 * Débuff à valeur PROPRE qu'un skill laisse sur la cible (Alice : −200 ‰ de
 * réduction de dégâts ; Mystic Sage Ame : −5 % de DEF par stack, 5 au plus) :
 * le scénario le déclare comme un effet à stacks. Les débuffs standard gardent
 * leur chip, les stats que la cible du scénario ne porte pas ne pèsent rien.
 */
export function isDeclarableTargetDebuff(d: GearDynamicEntry): boolean {
  if (d.side !== 'defender') return false;
  if (d.tooltipId !== undefined && TARGET_CHIP_TOOLTIPS.has(d.tooltipId)) return false;
  if (d.buff.type === 'BT_DMG_REDUCE') return true;
  const key = d.buff.type === 'BT_STAT' ? TARGET_STAT_MAP[d.buff.stat ?? ''] : undefined;
  return key === 'def' || key === 'dmgRed' || key === 'cdmgRed';
}

/** Chips → buffs actifs ; les clés sans magnitude standard partent en `unresolved`. */
/**
 * Buffs que l'attaquant se pose AU LANCEMENT du skill (SKILL_START, 1 tour au
 * moins) : le compteur de BT_DMG_OWNER_TEAM_BUFF (`GetBuffList`,
 * CCharacterBattle l. 4694) prend tout buff non neutre aux tours restants
 * > 0, infobulle ou pas, alors que le joueur ne les voit pas avant le coup
 * (bonus +15 de Singularity, quirk Awakening_Element_Normal_ACCURACY_2). Un
 * passif permanent (durée −1) n'y entre pas. Ce n'est PAS la règle de
 * GetBuffCount (BT_DMG_OWNER_BUFF, infobulle exigée). Un BT_STAT déjà coché
 * remplace le buff porté (`IsTypeOverlap` à faux) : rien de plus. Mesuré sur
 * H. Dianne : S3 contre Harshna (2 vus + 2) et contre VI=E-11-A (2 vus + 3).
 *
 * Un exemplaire par SOURCE (pièce, nœud) quand le buff se cumule avec
 * lui-même (`IsIDOverlap`) : le même +15 sur l'arme et l'accessoire, les
 * nœuds 67 et 69 (Awakening_Element_Dark_Light_ACCURACY_1) comptent deux
 * fois (GetAwakeningBuffTempletList ne dédoublonne pas, R-273/R-274).
 * Dédoublonné par buffId sinon.
 */
export function countLaunchSelfBuffs(
  entries: readonly GearPassiveApplied[],
  buffs: DamageBuffsData,
  skillType: string,
  tickedTooltips: ReadonlySet<number> = new Set(),
  removed: ReadonlySet<ActiveBuff> = new Set(),
): number {
  const single = new Set<string>();
  let stacked = 0;
  for (const e of entries) {
    if (e.ally || e.side !== 'attacker' || !e.active || !e.proc || removed.has(e.buff)) continue;
    if (!e.callers?.includes(skillType)) continue;
    if (
      e.buff.type === 'BT_STAT' &&
      e.buff.tooltipId !== undefined &&
      tickedTooltips.has(e.buff.tooltipId)
    )
      continue;
    const row = (buffs.buffs[e.buffId] ?? []).at(-1);
    if (
      row?.createType !== 'SKILL_START' ||
      row.buffDebuffType !== 'BUFF' ||
      (row.turnDuration ?? 0) < 1 ||
      row.removeType === 'ON_HIT_OVER' ||
      (row.createRate ?? 1000) < 1000
    )
      continue;
    if (row.isIdOverlap === true) stacked++;
    else single.add(e.buffId);
  }
  return stacked + single.size;
}

export function resolveFx(keys: string[]): { buffs: ActiveBuff[]; unresolved: string[] } {
  const buffs: ActiveBuff[] = [];
  const unresolved: string[] = [];
  for (const key of keys) {
    const entry = FX_CATALOG[key];
    if (entry) buffs.push(entry);
    else unresolved.push(key);
  }
  return { buffs, unresolved };
}

/**
 * Buffs plats d'affinité (Trust), comme `CDungeonScene.CreateTrustBuff` : la
 * chaîne PROPRE au perso (`trust` de characters.json — une stat par perso,
 * PV, ATK ou DEF), lignes dont le `TrustLevel` ≤ niveau d'affinité saisi
 * (0..100), chaque buff lu au niveau 1 dans buffs.json (report-inputs § 3.1 —
 * +60 ATK, +40 DEF ou +300 PV par ligne au 15/10/2026). Rien en Monad Gate
 * (`IsMonadGate` = `DM_MONAD_BATTLE_1` seul : la Singularity,
 * `monad_battle_2`, garde l'affinité) ; le client n'en pose pas non plus en
 * PvP, que le calculateur ne propose pas comme cible.
 */
export function trustBuffs(
  level: number,
  char: Pick<DataCharacter, 'trust'>,
  buffs: DamageBuffsData,
  targetMode?: string,
): ActiveBuff[] {
  if (targetMode !== undefined && dungeonModeOf(targetMode) === 'DM_MONAD_BATTLE_1') return [];
  const out: ActiveBuff[] = [];
  for (const line of char.trust ?? []) {
    if (line.level > level) continue;
    const l = pickBuffRow(buffs.buffs[line.buffId] ?? [], 1);
    if (l?.type === 'BT_STAT' && l.stat && l.value !== undefined) {
      out.push({ type: l.type, stat: l.stat, applyingType: l.applyingType, value: l.value });
    }
  }
  return out;
}

// ── Entrées (miroir typé du `debugState` de l'UI) ───────────────────────────

export interface AttackerBuildInput {
  id: string;
  /** Niveau 1..120 (slider UI). */
  level: number;
  /** INDEX du palier de transcendance (z `x`) — transStar = basicStar + index ;
   *  absent = palier MAX (défaut UI). Sert au passif UNIQUE du kit. */
  transcendIndex?: number;
  /** Niveau d'affinité 0..100 (saisie UI, z `af`) — comparé au `TrustLevel`
   *  de chaque ligne de la chaîne du perso, comme le client. */
  affinityLevel: number;
  /** Niveau du Codex du COMPTE (0..11). */
  codexLevel: number;
  /** Niveaux de skill par slot. */
  skillLevels: Partial<Record<ReportSlot, number>>;
  /** Fiche SAISIE, par slug UI (`atk`, `critical_dmg`…) — champs absents = 0. */
  sheet: Record<string, number>;
  /** PV actuels en % (défaut 100). */
  hpPct?: number;
  /** Chips de scénario actifs (clés du catalogue FX). */
  fx?: string[];
  /** Niveau de GUILDE du compte (0..10) — buff MAX_HP § 16.2, hors z. */
  guildLevel?: number;
  /** Buff de TITRE « Premium Body » possédé (+5 % PV, § 16.2) — hors z. */
  premiumHp?: boolean;
  /** Équipement porté (passifs § 15 canal 2) — résolu par le pont (gear.ts). */
  gear?: GearSelection;
  /** QUIRKS du compte (nœud d'éveil → niveau) — réglage hors z, comme Codex. */
  quirks?: Record<string, number>;
  /** Héros transformé : le kit de sa forme remplace le sien. */
  transformed?: boolean;
  /** Personal Gift, prismes et Chaos Module portés (chaos-growth.ts). */
  chaos?: ChaosGrowthInput;
  /** Conditions d'ÉTAT DE COMBAT déclarées REMPLIES (z `cs`, buffIds) —
   *  mécaniques perso (STATE_CONDITIONS, gear.ts) : active les entrées
   *  `stateful` (ex. `2000022_3_3` = 5 Kaizer Energy au S3 de Noa). */
  metConditions?: string[];
  /** Nb de BUFFS positifs portés en jeu (compteur § 9.1 BT_DMG_OWNER_BUFF) —
   *  déclaré, jamais dérivé des chips (elles ne couvrent pas tout). */
  buffCount?: number;
  /** Nb de DÉBUFFS subis en jeu (§ 9.1 BT_DMG_OWNER_DEBUFF). */
  debuffCount?: number;
  /** Σ des buffs positifs de l'ÉQUIPE (§ 9.1 BT_DMG_OWNER_TEAM_BUFF). */
  teamBuffCount?: number;
  /** Alliés tombés (0..3) — `BT_DMG_MY_TEAM_DECREASE` (Demiurge Luna). */
  fallenAllies?: number;
  /** Tours finis par une victime — `BT_DMG_KILL_COUNT_STACK` (Demiurge Astei). */
  killCount?: number;
  /** ALLIÉS déclarés (z `al`) — leurs passifs d'équipe `MY_TEAM*` et leurs
   *  auras `ENEMY*` atteignent le scénario (resolveAllyPassives). */
  allies?: AllyBuildInput[];
  /** Stacks DÉCLARÉS des buffs DYNAMIQUES qui atteignent l'attaquant —
   *  procs de son PROPRE kit/EE/quirks comme de ses ALLIÉS (z `ab` :
   *  buffId → stacks posés en jeu). Le moteur ne simule jamais un proc, le
   *  scénario le déclare ; plafonné au `StackCount` de la ligne, valeur
   *  effective = value × stacks (§ 14.1). PROUVÉ 23/08/2026 : 1 S2 d'Eris
   *  = 1 stack de 2000117_2_5 (+200 ‰ § 9.1), S1 de Francesca exact. */
  buffStacks?: Record<string, number>;
}

/** Un allié déclaré — ses passifs de kit (gatés par la transcendance pour le
 *  passif unique) et son ÉQUIPEMENT d'équipe : EE, main stat de talisman,
 *  arme et accessoire. Correctif 24/08/2026 : le sondage du 23/08 (« la main
 *  stat de talisman d'un allié n'a aucun consommateur ») était mal cadré —
 *  cette main est un buff d'ÉQUIPE direct (`BT_STAT_PREMIUM` `MY_TEAM`,
 *  cf. GearSelection.talismanMain), et des armes/accessoires portent aussi
 *  des lignes `MY_TEAM*` (ex. `BID_ITEM_UO_ACC_25` : +10 % vs boss aux
 *  alliés ; `BID_ITEM_UO_WEAPON_22` : dégâts d'équipe basés sur la DEF du
 *  porteur). Les stats du PORTEUR allié restent non capturées : les lignes
 *  qui en dépendent (`BT_DMG_CASTER_STAT`, `BT_DMG_CASTER_LOST_HP_RATE` —
 *  le client lit le POSEUR, `buff.Caster`) sortent signalées, contribution 0
 *  (gear.ts, mode allié). */
export interface AllyBuildInput {
  id: string;
  /** INDEX du palier de transcendance — absent = palier MAX (défaut UI). */
  transcendIndex?: number;
  /** EE possédé — `enchant` 10 si « +10 » déclaré, 0 sinon ; absent = pas
   *  d'EE déclaré (les lignes d'équipe des EE vivent au Lv1 comme au Lv10). */
  ee?: { enchant: number };
  /** Main stat du talisman porté (buff d'équipe — résolue par le pont). */
  talisman?: { buffId: string; enchant: number };
  /** Arme / accessoire portés (groupes des tables + breakthrough 0..4) —
   *  seules les lignes qui ATTEIGNENT l'attaquant comptent (mode allié). */
  weapon?: { groups: string[]; tier: number };
  amulet?: { groups: string[]; tier: number };
}

/** Clés des stats de la cible du scénario. */
export type TargetStatKey = 'hp' | 'def' | 'dmgRed' | 'cdmgRed' | 'res' | TargetOwnStatKey;

/** Canal de buff PERMANENT d'une stat de la cible : plats et taux ‰ sommés. */
export type TargetStatChannel = Partial<Record<TargetStatKey, { flat?: number; rate?: number }>>;

export interface TargetBuildInput {
  /** Élément (`CET_*` ou slug UI). */
  element: string;
  /** Stats de la cible : de FICHE pour un preset (son passif de fiche est
   *  dans `premium`, versé par le moteur), effectives pour une saisie
   *  manuelle. RES (`res`) : celle du jet de pose des débuffs (§ 5). */
  stats: Partial<Record<TargetStatKey, number>>;
  /** Passif de FICHE du monstre preset (`Monster.statPremium`), par clé —
   *  versé au canal de stat de la cible avec ses autres buffs (§ 16.3). */
  premium?: TargetStatChannel;
  /** Le jeu applique les quirks « boss » du compte à cette cible (monstre
   *  preset de type ≥ `CT_BOSS_MONSTER`, `CheckNodeApply`) — leurs taux
   *  entrent au même canal (`bossQuirkRates`). */
  quirkBoss?: boolean;
  /** Cible boss (presets : toujours vrai). */
  boss?: boolean;
  /** Cible en BREAK (jauge détruite) — contexte § 9.1 (BT_DMG_TARGET_BREAK :
   *  Rogue's Charm +10, set Pulverization, EE…) et buffs de break de la cible
   *  (`breakBuffIds` : dégâts subis, RES). */
  broken?: boolean;
  /** PV actuels en % (défaut 100). */
  hpPct?: number;
  /** Chips de scénario actifs côté cible. */
  fx?: string[];
  /** Mode d'encounters du PRESET (slug) — décide les buffs MAX_HP § 16.2. */
  mode?: string;
  /** ID de MONSTRE du preset — active ses passifs de boss (passives.ts). */
  monsterId?: string;
  /** Buffs que le CONTENU pose sur le boss (ids de buffs.json) : options de
   *  rang de la Dimensional Singularity (singularity.ts), Regional Resonance du
   *  Very Hard, tier et effets tirés du Chaos Rift (content-rules.ts). */
  rankOptions?: string[];
  /** EX Buff actif (id de buffs.json) — Dimensional Singularity. */
  exBuff?: string;
  /** Geas choisis (boss principal de Guild Raid), cf. passives.ts. */
  geas?: GeasBuffs[];
  /** Coche MANUELLE « buff de guilde actif » (cible sans mode connu). */
  guildBuffOn?: boolean;
  /** Coche MANUELLE « buff de titre actif » (cible sans mode connu). */
  titleBuffOn?: boolean;
  /** Boss ENRAGÉ (coche, z `en`) : active les buffs de son skill d'enrage et
   *  les passifs conditionnés `OWNER_RAGE` (passives.ts) — jamais deviné. */
  enraged?: boolean;
  /** Punishments portés par la cible qui réduisent ce coup : 300 ‰ chacun.
   *  `FindBuffDamageReduce` ne garde que ceux que `CBuff.CheckAvailable`
   *  accepte pour le skill EN COURS du porteur ; quand on le frappe, il n'en a
   *  plus (`OnReturnFinishAll` le remet à SKT_NONE avant toute contre-attaque).
   *  Seuls ceux dont le skill d'origine est SKT_ALL comptent donc : chez
   *  Demiurge Saeran, celui de 2 tours posé au début de son tour (`2000130_2_4`).
   *  Vérifié sur neuf contre-attaques contre Urd (20/12/2026). */
  punishments?: number;
  /** Nb de BUFFS positifs de la cible en jeu (§ 9.1 BT_DMG_TARGET_BUFF). */
  buffCount?: number;
  /** Nb de DÉBUFFS de la cible en jeu (§ 9.1 BT_DMG_TARGET_DEBUFF — ex. Eris
   *  2000117_2_4 : +20 % par débuff sur S2/S3). */
  debuffCount?: number;
}

export interface BuildReportOptions extends SkillReportOptions {
  /** Cibles touchées (z `n`, défaut 1) — décompte § 7 :
   *  `decreaseTargetCount = 4 − n` (BT_DMG_ENEMY_TEAM_DECREASE). */
  targetsHit?: number;
  /** Force la branche MISS (sans esquive, le miss n'existe qu'avec un buff de
   *  « miss chance ») — comparaison d'un coup manqué observé en jeu. */
  includeMissBranch?: boolean;
}

/** Un DoT posé par le skill (BT_DOT_* des `buffIds` du niveau servi) —
 *  dégâts PAR TICK § 11 + proba de pose § 5. Le tick périodique lui-même
 *  (ordre, cumul sur tours) n'est pas désassemblé (§ 12.8) : la ligne montre
 *  le tick et la durée, jamais une somme inventée. */
/** DoT d'un passif du kit : la ligne, son déclencheur et le slot source. */
export interface PassiveDotLine extends SlotDotLine {
  /** `ON_SPAWN` (début du combat), `ON_TURN`, `ON_TURN_END_DEFENDER` (frappé). */
  trigger: string;
  slot?: ReportSlot;
}

export interface SlotDotLine {
  buffId: string;
  /** `BT_DOT_*` (BLEED, BURN, POISON…). */
  type: string;
  /** Jointure glossaire des effets (icône + nom UI) — `ToolTipID` du templet. */
  tooltipId?: number;
  /** Le POPUP du tick tel que le jeu l'affiche : tick UNITAIRE (jump table
   *  § 11 par type, stats GLOBALES au tick, × enhance de la cible). Les
   *  poses multiples d'un même skill ne le multiplient PAS (mesure
   *  discriminante EE on/off du 24/08/2026 — Eternal Bleeding). */
  damagePerTick: number;
  /** P(pose) = P‰(CreateRate) × (1 − P(résist § 5)), RES de la cible
   *  comprise — résistance sautée si `isIgnoreResist` (ex. le Bleed de
   *  Francesca, `DEBUFF_IGNORE_RESIST` ; `DEBUFF_IGNORE_ALL`). */
  applyProbability: number;
  /** Tours de présence (`TurnDuration`). */
  turnDuration?: number;
  /** Stacks posés d'un coup (`StackCount` > 1). */
  stackCount?: number;
  /** Poses de cet effet par UN lancer (> 1 seulement), chacune avec son jet :
   *  `applyProbability` est déjà la chance qu'au moins une tienne (Bell S1
   *  niveau 5 ×2, Bursts 2 et 3 ×3 ; Vlada contre Earth ×2). Affichage seul. */
  poses?: number;
}

/** Perte de PV posée par un skill (reverse heal § 14.5) : un montant brut,
 *  hors défense, élément, crit et réduction de dégâts. */
export interface SlotHpLossLine {
  buffId: string;
  /** `BT_REVERSE_HEAL_BASED_CASTER` / `_TARGET` (`_ABLE_KILL` compris). */
  type: string;
  /** PV retirés à la pose (stat de la source × taux ‰, ou plat). */
  amount: number;
  /** P(pose) = P‰(CreateRate) × (1 − P(résist § 5)) ; NEUTRAL2 : sans jet de
   *  résistance, mais l'immunité de la cible l'arrête. */
  applyProbability: number;
  /** Plafond `BT_REVERSE_HEAL_CAP` de la cible appliqué. */
  capped?: true;
  /** Source hors du skill : l'option de module Chaos. */
  source?: 'module';
}

/** Détonation d'un DoT du kit (§ 14.6, `BT_IMMEDIATELY_<TYPE>`) : chaque DoT
 *  du type sur la cible inflige d'un coup ses tours restants, au taux du DoT
 *  relevé par la valeur du détonateur, puis disparaît. Calcul lu dans le
 *  code, confirmé en jeu sur les Bleed de Francesca (21/12/2026) : une pile
 *  à 1 tour vaut un tic, deux piles à 2 tours et une à 1 tour valent 5 tics. */
export interface SlotDetonationLine {
  /** Ligne du détonateur. */
  buffId: string;
  /** DoT consommé (`BT_DOT_*`). */
  dotType: string;
  /** Tooltip du DoT consommé (icône + nom UI). */
  tooltipId?: number;
  /** Dégâts par tour restant du DoT (tick au taux relevé, enhance compris). */
  perTurn: number;
  /** Durée du DoT posé : la détonation qui suit sa pose en vide tous les tours. */
  turns?: number;
  /** Instances du DoT qu'un même lancer du kit pose (> 1 seulement) : la
   *  détonation les vide toutes (Vlada S3, Francesca S1 contre un boss). */
  instances?: number;
  /** Somme sur les instances de `perTurn × tours de l'instance`, chacune
   *  sous les plafonds IMMEDIATELY de la cible. */
  total?: number;
  /** Plafond `BT_IMMEDIATELY_*_CAP` de la cible appliqué au total. */
  capped?: true;
}

/** Clé de dédup d'un DoT : effet + tick + proba (la durée ne compte pas). */
export function dotKey(d: SlotDotLine): string {
  return `${d.tooltipId ?? d.buffId}|${d.damagePerTick}|${d.applyProbability}`;
}

/**
 * DoT DISTINCTS d'un rapport — dédup par EFFET + tick + proba, pas par slot
 * ni par buffId : les poses jumelles (les Bleeds du S1/S2 de Francesca)
 * fusionnent, deux ticks différents d'un même effet gardent chacun leur
 * ligne. MÊME liste pour le pied de la table Résultat et pour
 * `flattenReport` (capture/rejeu — clé `dot:<buffId>` du premier
 * représentant, ordre des slots donc déterministe).
 */
export function distinctDots(slots: SlotReport[]): SlotDotLine[] {
  const seen = new Set<string>();
  const out: SlotDotLine[] = [];
  for (const s of slots) {
    for (const d of s.dots ?? []) {
      const key = dotKey(d);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
  }
  return out;
}

/** Une ligne de rapport par source de skill (S2 et ses bursts séparés). */
export interface SlotReport {
  slot: ReportSlot;
  skillId: string;
  /** État burst (1..3) — sous-ligne du S2, décision report-inputs § 5.4. */
  burst?: number;
  /** Niveau de skill réellement appliqué (clampé au max du skill). */
  skillLevel: number;
  /** Chaînes de hits irrésolues (§ 12.4) — la ligne n'a pas de dégâts. */
  hitsUnresolved?: boolean;
  report: SkillReport;
  /** DoT posés par ce skill (dégâts par tick § 11) — absents si aucun. */
  dots?: SlotDotLine[];
  /** Pertes de PV posées par ce skill (§ 14.5) — absentes si aucune. */
  hpLosses?: SlotHpLossLine[];
  /** Détonations des DoT du kit par ce skill (§ 14.6) — absentes si aucune. */
  detonations?: SlotDetonationLine[];
}

/** Ce que devient une chip cochée face à un passif du boss (`bossChips`). */
export type BossChipState = 'same' | 'refused' | 'replaces';

export interface DamageReportResult {
  /** Stats de COMBAT reconstruites (par slug UI saisi) — § 16.1, buff de
   *  guilde § 16.2 déjà appliqué au HP quand actif. */
  combatStats: Record<string, number>;
  /** Stats de la CIBLE que le moteur consomme (canal § 16.1 : passif de
   *  fiche, quirks « boss », chips, enrage, passifs du porteur) — hors
   *  débuffs au lancement d'un skill (par ligne). */
  targetStats: TargetBuildInput['stats'];
  slots: SlotReport[];
  /** Chips actifs SANS magnitude standard — contribution 0, à afficher. */
  unresolvedFx: string[];
  /** Somme des buffs MAX_HP § 16.2 — présente dès qu'un réglage de compte
   *  (guilde, titre) est actif. */
  maxHpBuff?: MaxHpBuffInfo;
  /** Passifs de boss du preset (entrées évaluées + non-résolus signalés) —
   *  présent dès que la cible porte un `monsterId`. */
  bossPassives?: BossPassivesInfo;
  /** Chips cochées que le boss rend sans effet, par clé : `same` = il porte ou
   *  pose déjà le même effet, compté une fois ; `refused` = son passif d'une
   *  autre valeur garde la place ; `replaces` = la chip prend la sienne
   *  (`chipVersusPassive`). Absent si aucune. */
  bossChips?: Record<string, BossChipState>;
  /** Stats de l'attaquant qui pèsent un MONTANT dans ce scénario (base +
   *  lectures des buffs actifs : § 9.1, § 10.1, § 14) — filtre des chips de
   *  passifs de boss (`passiveAffectsDamageAmount`). */
  attackerAmountStats: string[];
  /** Stats `ST_*` de la CIBLE que lit un buff actif (`BT_DMG_TARGET_STAT`). */
  targetStatsRead: string[];
  /** Anomalies de DONNÉES rencontrées à la construction (jamais tues) — ex.
   *  bursts présents sans marqueur `burstAP` : lignes burst omises. */
  dataIssues?: string[];
  /** Passifs d'équipement § 15 (appliqués + procs signalés + non-résolus) —
   *  présent dès que l'attaquant porte du `gear`. */
  gearPassives?: GearPassivesInfo;
  /** Passifs du KIT de l'attaquant (skills `*_PASSIVE`, § 16.3 côté joueur) —
   *  toujours présent (le kit vient avec le perso). */
  kitPassives?: GearPassivesInfo;
  /** QUIRKS du compte (nœuds d'éveil à buff) — présent dès qu'un niveau > 0
   *  est fourni. */
  quirkPassives?: GearPassivesInfo;
  /** Personal Gift, prismes et Chaos Module — présent dès qu'un est saisi. */
  chaosPassives?: GearPassivesInfo;
  /** Passifs d'ALLIÉS (kit + EE des membres déclarés, cibles `MY_TEAM*` qui
   *  atteignent l'attaquant + auras `ENEMY*`) — présent dès qu'un allié est
   *  déclaré ; chaque entrée porte son `ally` (id du personnage). */
  allyPassives?: GearPassivesInfo;
  /** Buffs sans icône de l'attaquant que le jeu compte après une action que
   *  le scénario ne connaît pas : la consigne des compteurs les nomme. */
  hiddenBuffHints?: HiddenBuffHint[];
  /** DoT des skills posés sous une condition d'état de combat que le moteur
   *  ne voit pas (« la cible porte … », « le lanceur porte … ») : une case à
   *  cocher chacun (z `cs`), comme les mécaniques `stateful` du kit. Jamais
   *  des buffs du hit : seulement la ligne de DoT. */
  dotConditions?: GearPassiveApplied[];
  /** DoT posés par les passifs du kit hors de ses skills (§ 11). */
  passiveDots?: PassiveDotLine[];
  /** DoT que le kit pose mais dont le tick lit une stat vide (efficacité de
   *  l'attaquant pour BT_DOT_2000092, PV max de la cible pour le Curse) : la
   *  ligne n'a pas de dégâts, l'écran demande la saisie. Un par effet. */
  dotMissingStats?: DotMissingStat[];
}

/** Un DoT sans tick faute de sa stat (`dotMissingStats`). */
export interface DotMissingStat {
  buffId: string;
  tooltipId?: number;
  /** Côté de la stat manquante et son enum `ST_*`. */
  side: 'attacker' | 'target';
  stat: string;
}

// ── Construction ─────────────────────────────────────────────────────────────

const SLOT_TYPES: { slot: ReportSlot; type: string }[] = [
  { slot: 'S1', type: 'SKT_FIRST' },
  { slot: 'S2', type: 'SKT_SECOND' },
  { slot: 'S3', type: 'SKT_ULTIMATE' },
];
const BURST_TYPES = ['SKT_BURST_1', 'SKT_BURST_2', 'SKT_BURST_3'];

/**
 * Canal de STAT du DÉFENSEUR : les `BT_STAT` posés sur la cible (chips de
 * cible, enrage du boss, débuffs permanents d'équipement, débuffs au
 * LANCEMENT d'un skill — ex. Rhona 2000008_3_3 : DEF -50 % au début du S3) et
 * son canal PERMANENT (passif de fiche du preset et quirks « boss » du compte,
 * `permanent`) s'appliquent aux stats par l'identité § 16.1 avec A = 0 (un
 * monstre n'a pas de terme d'archive) : `stat' = max(0, trunc((stat + plats)
 * × (1000 + Σ taux) / 1000))`, tous les taux d'une stat SOMMÉS avant l'unique
 * troncature (`CFormula.CalcFinalStat`). Les stacks ne sont pas simulés
 * (lignes damage-pertinentes mono-stack en donnée). `holder` = tous les buffs
 * de la cible : ses ENHANCE renforcent ses BT_STAT visibles (§ 14.1,
 * `applyStatEnhance`) — jamais le canal permanent, qui n'est pas un buff.
 */
function applyTargetStatChannel(
  base: TargetBuildInput['stats'],
  buffs: ActiveBuff[],
  holder: ActiveBuff[],
  permanent?: TargetStatChannel,
): TargetBuildInput['stats'] {
  const acc: Partial<Record<TargetStatKey, { add: number; rate: number }>> = {};
  for (const [key, p] of Object.entries(permanent ?? {}) as [
    TargetStatKey,
    { flat?: number; rate?: number },
  ][]) {
    const slot = (acc[key] ??= { add: 0, rate: 0 });
    slot.add += p.flat ?? 0;
    slot.rate += p.rate ?? 0;
  }
  for (const b of applyStatEnhance(buffs, holder)) {
    if (b.type !== 'BT_STAT') continue;
    const key = b.stat !== undefined ? TARGET_STAT_MAP[b.stat] : undefined;
    if (key === undefined) continue;
    const slot = (acc[key] ??= { add: 0, rate: 0 });
    if (b.applyingType === 'OAT_RATE') slot.rate += effectiveValue(b);
    else slot.add += effectiveValue(b);
  }
  const out = { ...base };
  for (const [key, agg] of Object.entries(acc) as [
    TargetStatKey,
    { add: number; rate: number },
  ][]) {
    if (!agg.add && !agg.rate) continue;
    const value = out[key] ?? 0;
    out[key] = Math.max(0, Math.trunc(((value + agg.add) * (1000 + agg.rate)) / 1000));
  }
  return out;
}

/**
 * Le jet de résistance de la pose est-il SAUTÉ ? `CBuffTemplet.IsIgnoreResist`
 * (lu par `CBuff`, § 5) : vrai pour `NEUTRAL`, `NEUTRAL2`, `BUFF`,
 * `DEBUFF_IGNORE_RESIST` et `DEBUFF_IGNORE_ALL` — seuls `DEBUFF` et
 * `DEBUFF_IGNORE_IMMUNE` passent `CFormula.CheckResist`.
 */
export function isIgnoreResist(buffDebuffType: string | undefined): boolean {
  return (
    buffDebuffType === 'NEUTRAL' ||
    buffDebuffType === 'NEUTRAL2' ||
    buffDebuffType === 'BUFF' ||
    buffDebuffType === 'DEBUFF_IGNORE_RESIST' ||
    buffDebuffType === 'DEBUFF_IGNORE_ALL'
  );
}

/**
 * Stats de combat § 16.1 pour toute la fiche saisie. Les canaux de buffs par
 * stat viennent de `collectStatChannels` (affinité + chips BT_STAT).
 */
export function buildCombatStats(
  attacker: AttackerBuildInput,
  char: DataCharacter,
  growth: DamageGrowthData,
  activeBuffs: ActiveBuff[],
  /** PV du porteur (§ 14 BT 33/34 — stats « PV perdus ») ; absent : ces
   *  familles contribuent 0. */
  owner?: { maxHP: number; hp: number },
  /** Taux premium par ST_* (‰), DÉJÀ dans la fiche saisie — collectés par les
   *  résolveurs kit/équipement/quirks (gear.ts) ; absent = 0 partout. */
  premiumRates?: Record<string, number>,
): Record<string, number> {
  const ctx = owner ? { owner } : undefined;
  const channels = collectStatChannels(activeBuffs, ctx);
  // Taux critique (§ 16, `SetFinalValue`) : les buffs passifs entrent dans la
  // stat, bornée à 1000 ‰ ; les actifs s'appliquent après, puis elle est
  // bornée de nouveau.
  const critOf = (passive: boolean) =>
    collectStatChannels(activeBuffs, ctx, (b) => (b.passive === true) === passive)
      .ST_CRITICAL_RATE ?? { value: 0, rate: 0 };
  const modifier = modifierAfter100For(char, attacker.level, growth);
  const combat: Record<string, number> = {};
  // Toutes les stats SAISIES, plus celles qu'un buff vise SANS saisie (bug
  // Sevih 24/08/2026 : talisman DMG d'équipe sur un champ laissé vide — une
  // stat non renseignée vaut 0, elle n'est pas « hors calcul »).
  const slugs = new Set(Object.keys(attacker.sheet));
  for (const [st, ch] of Object.entries(channels)) {
    if (ch.value === 0 && ch.rate === 0) continue;
    const slug = sheetSlugOfStat(st);
    if (slug) slugs.add(slug);
  }
  for (const slug of slugs) {
    const sheetValue = attacker.sheet[slug] ?? 0;
    const map = SHEET_STAT_MAP[slug];
    if (!map) continue;
    const pair = map.base ? char.baseStats[map.base] : undefined;
    const archiveRate = archiveRateFor(slug, attacker.codexLevel, growth);
    const isCrit = map.st === 'ST_CRITICAL_RATE';
    const channel = isCrit ? critOf(true) : channels[map.st];
    combat[slug] = sheetToCombatStat({
      sheetValue,
      // La base ne sert qu'au terme Codex (§ 16.1) — 0 quand la stat n'en a pas.
      baseValue:
        pair && archiveRate !== 0 ? calcBaseStat(pair.min, pair.max, attacker.level, modifier) : 0,
      archiveRatePermille: archiveRate,
      buffValue: channel?.value ?? 0,
      buffValueRate: channel?.rate ?? 0,
      premiumRatePermille: premiumRates?.[map.st] ?? 0,
    });
    if (isCrit) {
      const cap = (v: number) => Math.min(Math.max(v, 0), 1000);
      const active = critOf(false);
      combat[slug] = cap(applyRate(cap(combat[slug]) + active.value, active.rate));
    }
  }
  return combat;
}

/**
 * Cases partagées des mécaniques du kit (R-279) : buffId → groupe. Deux lignes
 * partagent une case quand elles déclarent le même fait (`stateGroupKey` :
 * même porteur, même buff) pour au moins un lanceur commun (`CallerSkillType`,
 * `SKT_ALL` ou absent = tous) — le fait vaut au moment d'un lancer : la cible
 * saignée au S3 de Francesca ne l'est pas à son S2 (fixture du 1.4.14).
 * Composantes connexes : une ligne `SKT_ALL` relie les lignes de chaque skill.
 * Seules les lignes qui sont elles-mêmes des cases relient (R-280, R-281,
 * `givesStateCase` de gear.ts) : ni une jauge d'action, un silence ou une
 * recharge, ni une ligne `BT_GROUP` — ses enfants (`groupChildren`, condition
 * et lanceurs du groupe) comptent à sa place ; le marqueur sans stat du S2 de
 * Kuro n'en a pas et ne relie donc pas son S1 à ses bursts. Les bursts ne comptent
 * pas comme lanceur commun entre deux skills (Fenrir : S2 et S3, mêmes bursts,
 * deux cases) ; une ligne réservée aux bursts se compare par ses bursts.
 */
export function kitStateGroups(
  skills: readonly { id: string }[],
  data: DamageData,
): Map<string, string> {
  const rows: { id: string; fact: string; callers: string[] | undefined }[] = [];
  const seen = new Set<string>();
  for (const { id } of skills)
    for (const l of data.characters.skills[id]?.levels ?? [])
      for (const b of l.buffIds ?? []) {
        if (seen.has(b)) continue;
        seen.add(b);
        const r = data.buffs.buffs[b]?.[0];
        if (!r) continue;
        const cases = r.type.startsWith('BT_GROUP')
          ? (groupChildren(r, data.buffs, r.level) ?? []).map((c) => ({ id: c.id, row: c.row }))
          : [{ id: b, row: r }];
        for (const { id: caseId, row } of cases) {
          const fact = stateGroupKey(row.conditionType, row.conditionValue, row.targetType);
          if (!fact || !givesStateCase(row) || rows.some((o) => o.id === caseId)) continue;
          const csv = row.callerSkillType?.split(',');
          const own = csv?.filter((c) => !c.startsWith('SKT_BURST'));
          rows.push({
            id: caseId,
            fact,
            callers: !csv || csv.includes('SKT_ALL') ? undefined : own?.length ? own : csv,
          });
        }
      }
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.fact !== b.fact) continue;
      const overlap =
        a.callers === undefined ||
        b.callers === undefined ||
        a.callers.some((c) => b.callers!.includes(c));
      if (overlap) parent[find(j)] = find(i);
    }
  const out = new Map<string, string>();
  rows.forEach((r, i) => {
    const root = rows[find(i)];
    out.set(r.id, `${root.fact}#${root.id}`);
  });
  return out;
}

/**
 * L'ENTRÉE du moteur (contrat harnais § 1) : fabrique les stats de combat,
 * le scénario et les lignes par skill (S1/S2/S3 + sous-lignes burst du S2),
 * et appelle `buildSkillReport` pour chacune.
 */
export function buildDamageReport(
  attacker: AttackerBuildInput,
  target: TargetBuildInput,
  data: DamageData,
  options?: BuildReportOptions,
): DamageReportResult {
  const base = data.characters.characters[attacker.id];
  if (!base) throw new Error(`buildDamageReport: personnage inconnu ${attacker.id}`);
  // La forme garde stats, équipement (EE compris) et transcendance du héros.
  const form = attacker.transformed
    ? Object.values(data.characters.forms ?? {}).find((f) => f.baseId === attacker.id)
    : undefined;
  const char = form ?? base;

  const attackerElement = elementOf(char.element);
  const defenderElement = elementOf(target.element);
  if (attackerElement === undefined || defenderElement === undefined) {
    throw new Error(`buildDamageReport: élément inconnu (${char.element} / ${target.element})`);
  }

  // Conditions d'ÉTAT déclarées remplies (z `cs`) — consommées par les
  // entrées `stateful` des collecteurs (mécaniques perso, gear.ts) et des
  // passifs de boss.
  // Une case par fait de jeu (R-279) : un buffId déclaré déclare aussi les
  // lignes du kit au même fait (`kitStateGroups`) — l'interface les coche
  // ensemble, un ancien lien qui n'en porte qu'une les retrouve toutes.
  const stateGroups = kitStateGroups(char.skills, data);
  const metConditions = attacker.metConditions?.length
    ? (() => {
        const declared = new Set(attacker.metConditions);
        const groups = new Set(
          [...declared].map((id) => stateGroups.get(id)).filter((g) => g !== undefined),
        );
        for (const [id, g] of stateGroups) if (groups.has(g)) declared.add(id);
        return declared;
      })()
    : undefined;
  const targetClass =
    target.monsterId !== undefined ? data.targets?.targets[target.monsterId]?.class : undefined;
  // Portée de chaque skill, bascule déclarée comprise (`BT_SKILL_RANGE_*`, case
  // « Skill mechanics », z `cs`) : elle décide du compte de cibles (§ 7, § 9.1)
  // et des buffs réservés à une portée.
  const skillRanges: Record<string, string> = {};
  for (const { id } of char.skills) {
    const sk = data.characters.skills[id];
    if (sk) skillRanges[sk.type] = sk.rangeType;
  }
  const baseSkillRanges = { ...skillRanges };
  for (const { id } of char.skills)
    for (const buffId of data.characters.skills[id]?.levels[0]?.buffIds ?? [])
      for (const row of data.buffs.buffs[buffId] ?? []) {
        const to = SKILL_RANGE_SWITCHES[row.type];
        if (to === undefined || !metConditions?.has(buffId)) continue;
        for (const type of row.callerSkillType?.split(',') ?? [])
          if (skillRanges[type] !== undefined) skillRanges[type] = to;
      }
  const resources: Record<number, { stacks: number; max: number }> = {};
  for (const { id } of char.skills)
    for (const buffId of data.characters.skills[id]?.levels[0]?.buffIds ?? [])
      for (const row of data.buffs.buffs[buffId] ?? []) {
        if (row.type !== RESOURCE_TYPE || row.tooltipId === undefined) continue;
        const max = row.stackCount ?? 1;
        const stacks = Math.min(attacker.buffStacks?.[buffId] ?? 0, max);
        resources[row.tooltipId] = { stacks, max };
      }
  const fight: FightFacts = {
    resources,
    skillRanges,
    baseSkillRanges,
    isBoss: target.boss === true,
    ...(targetClass !== undefined ? { class: targetClass } : {}),
    tower: target.mode?.startsWith('tower') === true,
    broken: target.broken === true,
    ...(target.mode !== undefined
      ? { singularity: PRISM_CONTENT[target.mode] === 'SINGULARITY' }
      : {}),
    targetHpPct: target.hpPct ?? 100,
  };
  // Une chip porte aussi les groupes « un buff » (9996, 9998) ou « un débuff »
  // (9997, 9999) que testent les conditions (`IsCheckHasBuff`).
  const fxTooltips = (keys: string[] | undefined): Set<number> =>
    new Set(
      resolveFx(keys ?? []).buffs.flatMap((b) =>
        b.tooltipId ? [b.tooltipId, ...(b.debuff ? [9997, 9999] : [9996, 9998])] : [],
      ),
    );

  // Passifs de BOSS du preset (passives.ts) : « un débuff comme un autre »
  // (Sevih 05/08) — ils traversent les MÊMES canaux que les chips, jamais les
  // stats saisies. Conditions évaluées ici (la supériorité forcée de
  // l'attaquant plus bas, une fois ses buffs connus) ou déclarées ; le reste
  // est signalé.
  const bossCtx: BossPassiveContext = {
    attackerElement,
    defenderElement,
    ...(char.class !== undefined ? { attackerClass: char.class } : {}),
    enraged: target.enraged === true,
    broken: target.broken === true,
    team: [
      { element: attackerElement, class: char.class },
      ...(attacker.allies ?? []).flatMap((al) => {
        const ally = data.characters.characters[al.id];
        const element = ally ? elementOf(ally.element) : undefined;
        return element !== undefined ? [{ element, class: ally.class }] : [];
      }),
    ],
    attackerHpPct: attacker.hpPct,
    defenderHpPct: target.hpPct,
    metConditions,
    buffStacks: attacker.buffStacks,
    attackerTooltips: fxTooltips(attacker.fx),
    defenderTooltips: fxTooltips(target.fx),
    ...(data.buffs.tooltipGroups ? { tooltipGroups: data.buffs.tooltipGroups } : {}),
    skillRanges,
    killCount: attacker.killCount ?? 0,
  };
  const added: BossAddedBuffs = {
    ...(target.rankOptions ? { rankOptions: target.rankOptions } : {}),
    ...(target.exBuff !== undefined ? { exBuff: target.exBuff } : {}),
    ...(target.geas ? { geas: target.geas } : {}),
  };
  let bossPassives: BossPassivesInfo | undefined;
  if (target.monsterId !== undefined) {
    bossPassives = data.targets
      ? resolveBossPassives(target.monsterId, data.targets, data.buffs, bossCtx, added)
      : undefined;
    bossPassives ??= {
      entries: [],
      unresolved: [
        {
          buffId: target.monsterId,
          reason: data.targets
            ? 'monstre absent des tables targets'
            : 'tables targets non chargées',
        },
      ],
    };
  }
  // Cible MANUELLE en break : son kit est inconnu, les buffs communs jouent.
  if (target.monsterId === undefined && target.broken === true)
    bossPassives = evaluateBossPassives(
      addedBossPassives(COMMON_BREAK_BUFFS, undefined, data.buffs),
      bossCtx,
    );
  const passiveBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    (bossPassives?.entries ?? [])
      // Les BT_STAT défenseur (enrage) ne passent PAS en buff de scénario :
      // ils s'appliquent aux STATS de la cible (canal § 16.1, ci-dessous).
      .filter(
        (e) =>
          e.side === side &&
          e.active &&
          e.replacedBy === undefined &&
          !e.callers &&
          !(side === 'defender' && e.buff.type === 'BT_STAT'),
      )
      .map((e) => e.buff);

  // Passifs d'ÉQUIPEMENT § 15 (gear.ts) : mêmes canaux que les chips — le
  // porteur reçoit les entrées actives côté attaquant, les débuffs permanents
  // posés par l'équipement partent côté défenseur. Procs/conditions non
  // évaluables : signalés, jamais tus.
  let gearPassives: GearPassivesInfo | undefined;
  if (attacker.gear !== undefined) {
    gearPassives = data.equipment
      ? resolveGearPassives(
          attacker.id,
          attacker.gear,
          data.equipment,
          data.buffs,
          attackerElement,
          defenderElement,
          metConditions,
          fight,
          undefined,
          char.class,
        )
      : {
          entries: [],
          dynamic: [],
          premium: [],
          unresolved: [
            {
              source: 'weapon',
              sourceId: attacker.id,
              buffId: attacker.id,
              reason: 'tables equipment non chargées',
            },
          ],
        };
  }
  // Les BT_STAT DÉFENSEUR sans callers ne passent pas en buff de scénario :
  // ils vont au canal § 16.1 des stats de la cible (tgtStats, ci-dessous).
  const scenarioSide = (e: { side: string; buff: ActiveBuff }, side: string): boolean =>
    e.side === side && !(side === 'defender' && e.buff.type === 'BT_STAT');
  const gearBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    (gearPassives?.entries ?? [])
      .filter((e) => scenarioSide(e, side) && e.active && !e.callers)
      .map((e) => e.buff);

  // Passifs du KIT (§ 16.3 côté joueur) : skills `*_PASSIVE` du perso — le
  // passif UNIQUE suit la TRANSCENDANCE (growth.transcend.skillLevel).
  // Étoile de transcendance EFFECTIVE (index absent = palier MAX, défaut UI)
  // — même règle pour l'attaquant et les alliés déclarés.
  const transStarOf = (c: DataCharacter, transcendIndex: number | undefined): number => {
    const max = data.growth.transcend.reduce(
      (m, r) => (r.basicStar === c.basicStar && r.transStar > m ? r.transStar : m),
      c.basicStar,
    );
    return transcendIndex !== undefined ? Math.min(c.basicStar + transcendIndex, max) : max;
  };
  const transStar = transStarOf(char, attacker.transcendIndex);
  const kitPassives = resolveKitPassives(
    char,
    transStar,
    data.characters.skills,
    data.growth.transcend,
    data.buffs,
    attackerElement,
    defenderElement,
    attacker.skillLevels,
    metConditions,
    fight,
  );
  // Compteur de victimes : le seul buff qui naît à 0 stack (`CBuff.Initialize`),
  // il en gagne un à la fin de chaque tour où l'équipe a fait une victime.
  for (const e of kitPassives.entries)
    if (e.buff.type === 'BT_DMG_KILL_COUNT_STACK')
      e.buff = { ...e.buff, stacks: attacker.killCount ?? 0 };
  // Suites additionnelles (`BT_ADDITIVE_ATTACK_ON_EVENT`, gear.ts) : comptées
  // dans la ligne quand leur buff est déclaré rempli (z `cs`) ou évalué
  // actif par le scénario (condition statique — cible boss pour Poolside
  // Regina) ; le lanceur (`callers`) est déjà encodé dans les variantes.
  const additiveActive = new Set(
    kitPassives.entries
      .filter((e) => e.buff.type === ADDITIVE_ATTACK_TYPE && e.active)
      .map((e) => e.buffId),
  );
  const additiveMet = (buffIds: string[]): boolean =>
    buffIds.some((id) => metConditions?.has(id) === true || additiveActive.has(id));
  // Variantes choisies par un buff (`TRIGGER_GATE_TYPES`, gear.ts) : la
  // variante passe en tête quand son buff est actif POUR CE LANCER (lanceurs de
  // l'entrée) ou déclaré (z `cs`). Le S1 d'Ame lit le buff d'un S3 précédent :
  // l'entrée n'a que le S3 pour lanceur, son S1 garde la base (même clip).
  const gateMet =
    (skillType: string) =>
    (buffIds: string[]): boolean =>
      buffIds.some(
        (id) =>
          metConditions?.has(id) === true ||
          kitPassives.entries.some(
            (e) =>
              e.buffId === id &&
              TRIGGER_GATE_TYPES.has(e.buff.type) &&
              e.active &&
              (e.callers === undefined || e.callers.includes(skillType)),
          ),
      );
  const kitBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    kitPassives.entries
      .filter((e) => scenarioSide(e, side) && e.active && !e.callers)
      .map((e) => e.buff);

  // QUIRKS du compte (nœuds d'éveil à buff) — portée élément/classe évaluée
  // dans gear.ts ; les nœuds de stats sont déjà dans la fiche (§ 17.4).
  let quirkPassives: GearPassivesInfo | undefined;
  if (attacker.quirks && Object.keys(attacker.quirks).length) {
    quirkPassives = resolveQuirkPassives(
      attacker.quirks,
      data.growth.awakening,
      { element: attackerElement, class: char.class, subClass: char.subClass },
      data.buffs,
      defenderElement,
      metConditions,
      fight,
    );
  }
  const quirkBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    (quirkPassives?.entries ?? [])
      .filter((e) => scenarioSide(e, side) && e.active && !e.callers)
      .map((e) => e.buff);

  // Croissance Chaos du porteur : hors de la fiche affichée (chaos-growth.ts).
  const chaosPassives = attacker.chaos
    ? resolveChaosGrowth(
        attacker.chaos,
        data.growth.personalGift ?? [],
        data.buffs,
        {
          element: attackerElement,
          class: char.class,
          dailyGiftBuffId: char.dailyGiftBuffId,
        },
        defenderElement,
        target.mode,
        metConditions,
        fight,
      )
    : undefined;
  if (chaosPassives && attacker.chaos?.infusion && char.dailyGiftBuffId !== undefined)
    addInfusedTeamBonuses(
      chaosPassives,
      [gearPassives, kitPassives, quirkPassives],
      form && (form.changeType ?? ''),
    );
  const chaosBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    (chaosPassives?.entries ?? [])
      .filter((e) => scenarioSide(e, side) && e.active && !e.callers)
      .map((e) => e.buff);

  // Passifs d'ALLIÉS (lot « buffs d'alliés ») : pour chaque membre déclaré,
  // son kit (niveaux de skill au MAX — pas de saisie UI) et son EE passent
  // par les MÊMES résolveurs en mode allié — seules les cibles `MY_TEAM*`
  // qui atteignent l'attaquant (classe évaluée) et les auras `ENEMY*`
  // ressortent ; dynamiques signalés, jamais simulés. Chaque entrée est
  // étiquetée de son `ally` pour l'affichage.
  let allyPassives: GearPassivesInfo | undefined;
  if (attacker.allies?.length) {
    allyPassives = { entries: [], dynamic: [], premium: [], unresolved: [] };
    const receiver = { class: char.class };
    // Une forme prise EN MOURANT (Demiurge Saeran) est un personnage neuf : le
    // client efface les buffs de l'ancien, puis chaque allié vivant lui repose
    // ses seuls passifs visant toute l'équipe (`CreateBuffListToTarget`). Ceux
    // des autres alliés (« sauf moi », par classe) et du spawn sont perdus, ex.
    // Absolute Music (neuf contre-attaques contre Urd, 20/12/2026). Une forme
    // prise par un skill garde ses buffs.
    const reborn = form?.changeType === 'ON_DIE';
    const lost = (buffId: string): boolean => {
      const row = data.buffs.buffs[buffId]?.[0];
      if (!reborn || !row?.targetType?.startsWith('MY_TEAM')) return false;
      if (row.createType?.startsWith('ON_SPAWN')) return true;
      return row.createType?.startsWith('PASSIVE') === true && row.targetType !== 'MY_TEAM';
    };
    for (const al of attacker.allies) {
      const ac = data.characters.characters[al.id];
      if (!ac) {
        allyPassives.unresolved.push({
          source: 'kit',
          sourceId: al.id,
          buffId: al.id,
          reason: 'allié absent des tables characters',
          ally: al.id,
        });
        continue;
      }
      const infos = [
        resolveKitPassives(
          ac,
          transStarOf(ac, al.transcendIndex),
          data.characters.skills,
          data.growth.transcend,
          data.buffs,
          attackerElement,
          defenderElement,
          {},
          metConditions,
          fight,
          receiver,
        ),
      ];
      // Équipement de l'allié (EE, main de talisman, arme, accessoire) : le
      // MÊME résolveur qu'au porteur, en mode allié — seules les lignes qui
      // atteignent l'attaquant ressortent (24/08/2026).
      const alGear: GearSelection = {
        ...(al.ee ? { ee: al.ee } : {}),
        ...(al.talisman ? { talismanMain: al.talisman } : {}),
        ...(al.weapon ? { weapon: al.weapon } : {}),
        ...(al.amulet ? { amulet: al.amulet } : {}),
      };
      if (Object.keys(alGear).length && data.equipment) {
        infos.push(
          resolveGearPassives(
            al.id,
            alGear,
            data.equipment,
            data.buffs,
            attackerElement,
            defenderElement,
            metConditions,
            fight,
            receiver,
          ),
        );
      }
      for (const i of infos) {
        allyPassives.entries.push(
          ...i.entries.map((e) => ({
            ...e,
            ally: al.id,
            ...(lost(e.buffId) ? { active: false } : {}),
          })),
        );
        allyPassives.dynamic.push(...i.dynamic.map((e) => ({ ...e, ally: al.id })));
        allyPassives.unresolved.push(...i.unresolved.map((e) => ({ ...e, ally: al.id })));
        const hidden = i.hiddenBuffs?.filter((id) => !lost(id));
        if (hidden?.length) (allyPassives.hiddenBuffs ??= []).push(...hidden);
      }
    }
    // NON-CUMUL des mains de talisman (MESURÉ, Sevih 24/08/2026) : par stat,
    // la PLUS FORTE l'emporte dans toute l'équipe — celle du porteur est déjà
    // dans sa fiche (« Aer porte tal DCC : sa fiche montre le total ; le tal
    // ATK d'Eris n'apparaît pas sur la fiche d'Aer »). Par stat : le porteur
    // pose sa valeur (fiche saisie) ; une main d'allié ne verse que
    // l'EXCÉDENT sur le meilleur déjà retenu (delta additif — § 16.4, les
    // premiums sont une part additive de buffVal/buffRate), les autres sont
    // désactivées. Ne concerne QUE les mains (source 'talisman' à buff
    // OOPARTS) — les autres premiums d'équipe (EE, skill_8) se cumulent.
    const bestMainBy = new Map<string, number>();
    const tm = attacker.gear?.talismanMain;
    if (tm) {
      const rows = data.buffs.buffs[tm.buffId];
      const row = rows?.length ? pickBuffRow(rows, tm.enchant + 1) : undefined;
      if (row?.stat !== undefined) bestMainBy.set(row.stat, row.value ?? 0);
    }
    const allyMains = allyPassives.entries
      .filter((e) => e.source === 'talisman' && e.side === 'attacker' && e.buff.stat !== undefined)
      .sort((a, b) => (b.buff.value ?? 0) - (a.buff.value ?? 0));
    for (const e of allyMains) {
      const stat = e.buff.stat as string;
      const v = e.buff.value ?? 0;
      const prev = bestMainBy.get(stat);
      if (prev === undefined) {
        bestMainBy.set(stat, v);
        continue;
      }
      if (v <= prev) {
        e.active = false; // remplacé par une main plus forte (ou égale)
        continue;
      }
      e.buff = { ...e.buff, value: v - prev };
      bestMainBy.set(stat, v);
    }
    // UN SEUL exemplaire d'un même buff sans `IsIDOverlap` (`CBuff`, création :
    // `FindBuff(BuffID)` retrouve le premier et le remplace) — ex. Absolute
    // Music porté par deux alliées : +20 % une fois (lu dans le client). Le porteur passe d'abord, puis les alliés dans l'ordre ;
    // deux paliers différents : on garde le premier, non mesuré.
    const posed = new Set<string>();
    for (const i of [gearPassives, kitPassives, quirkPassives, chaosPassives])
      for (const e of i?.entries ?? []) if (e.active) posed.add(e.buffId);
    for (const e of allyPassives.entries) {
      if (!e.active || e.source === 'talisman') continue;
      const rows = data.buffs.buffs[e.buffId] ?? [];
      if (rows.some((r) => r.isIdOverlap === true || (r.stackCount ?? 1) > 1)) continue;
      const key = `${e.ally}|${e.buffId}`;
      if (posed.has(e.buffId) && !posed.has(key)) e.active = false;
      else posed.add(e.buffId).add(key);
    }
  }
  const allyBuffs = (side: 'attacker' | 'defender'): ActiveBuff[] =>
    (allyPassives?.entries ?? [])
      .filter((e) => scenarioSide(e, side) && e.active && !e.callers)
      .map((e) => e.buff);
  // Procs DÉCLARÉS (stacks > 0, côté attaquant seulement) — kit/EE/quirks
  // du porteur comme des alliés : valeur effective = value × stacks
  // (§ 14.1), stacks plafonnés au StackCount de la ligne. Dédup par buffId
  // (un même buff référencé par plusieurs sources = UNE instance en jeu).
  // NB : cette collecte lit gearPassives/kitPassives/quirkPassives déclarés
  // PLUS HAUT — allyPassives ferme la liste.
  const declaredDynamicBuffs: ActiveBuff[] = [];
  const declaredTargetDebuffs: ActiveBuff[] = [];
  // Provenance de chaque proc déclaré — le conflit d'ENHANCE (plus bas) le
  // renvoie dans les non-résolus de SA source.
  const declaredFrom = new Map<ActiveBuff, { info: GearPassivesInfo; d: GearDynamicEntry }>();
  if (attacker.buffStacks) {
    const served = new Set<string>();
    for (const i of [kitPassives, gearPassives, quirkPassives, chaosPassives, allyPassives]) {
      for (const d of i?.dynamic ?? []) {
        if (d.buff.type === RESOURCE_TYPE) continue; // compteur : lu par `resources`
        const onTarget = isDeclarableTargetDebuff(d);
        if ((d.side !== 'attacker' && !onTarget) || served.has(d.buffId)) continue;
        const n = attacker.buffStacks[d.buffId] ?? 0;
        if (n < 1) continue;
        served.add(d.buffId);
        const b = { ...d.buff, stacks: Math.min(n, d.maxStacks ?? 1) };
        if (onTarget) {
          declaredTargetDebuffs.push(b);
          continue;
        }
        declaredDynamicBuffs.push(b);
        declaredFrom.set(b, { info: i!, d });
      }
    }
  }

  // Buffs restreints par slot (`CallerSkillType`, gear.ts) : versés SEULEMENT
  // au slot dont le skill lanceur matche — jamais aux stats de combat (les
  // familles à canal de stat gatées sont signalées, pas des entrées).
  const gatedInfos = () => [gearPassives, kitPassives, quirkPassives, chaosPassives, allyPassives];
  // Immunités de la cible (`CBuff.CheckResist` : un débuff de stat se juge sur
  // la stat, les autres sur leur type) — un effet qu'elle refuse ne compte pas.
  const tgtKit = target.monsterId ? data.targets?.targets[target.monsterId] : undefined;
  // Le client juge sur la stat toute la famille `IsBuffStat`, et l'immunité
  // vise les débuffs ET les NEUTRAL2 (`IsDebuff || IsNeutral2`, R-270).
  const isImmuneTo = (row: { type: string; stat?: string }): boolean =>
    STAT_BUFF_TYPES.has(row.type)
      ? row.stat !== undefined && tgtKit?.statBuffImmune?.includes(row.stat) === true
      : tgtKit?.buffImmune?.includes(row.type) === true;
  for (const info of gatedInfos())
    for (const e of [...(info?.entries ?? [])]) {
      if (e.side !== 'defender' || !isImmuneTo(e.buff)) continue;
      if (!immunityApplies(data.buffs.buffs[e.buffId]?.[0]?.buffDebuffType)) continue;
      info!.entries.splice(info!.entries.indexOf(e), 1);
      info!.unresolved.push({
        source: e.source,
        sourceId: e.sourceId,
        buffId: e.buffId,
        reason: 'cible immunisée — contribution 0',
        ...(e.ally !== undefined ? { ally: e.ally } : {}),
      });
    }
  // Un buff standard que le skill pose AU LANCEMENT (ATK, DEF −50 %…) et que le
  // joueur a déjà coché n'est qu'UN buff en jeu (`IsTypeOverlap` à faux : le
  // nouveau remplace l'ancien) — mesuré sur le burst 2 de Demiurge Saeran.
  const gatedBuffs = (side: 'attacker' | 'defender', skillType: string): ActiveBuff[] => {
    const ticked = new Set(
      (side === 'attacker' ? atkFx : tgtFx).buffs.map((b) => b.tooltipId).filter(Boolean),
    );
    const bossEntries = (bossPassives?.entries ?? []).filter((e) => e.replacedBy === undefined);
    return [...gatedInfos(), { entries: bossEntries }].flatMap((i) =>
      (i?.entries ?? [])
        .filter((e) => e.side === side && e.active && e.callers?.includes(skillType))
        .filter((e) => e.buff.type !== 'BT_STAT' || !ticked.has(e.buff.tooltipId))
        .map((e) => e.buff),
    );
  };

  const launchSelfBuffCount = (skillType: string, removed: Set<ActiveBuff>): number =>
    countLaunchSelfBuffs(
      gatedInfos().flatMap((info) => info?.entries ?? []),
      data.buffs,
      skillType,
      new Set(atkFx.buffs.map((b) => b.tooltipId).filter((t): t is number => t !== undefined)),
      removed,
    );

  // Renfort ENHANCE (§ 14.1) : le client prend le PREMIER
  // STAT_BUFF/DEBUFF_ENHANCE trouvé chez le porteur. Deux de même polarité
  // sur un même porteur (ex. le T8 de Bell Cranel et le S3 déclaré de
  // Demiurge Saeran alliée) : l'ordre de pose n'est pas connu — les lignes
  // partent en non-résolu, contribution 0, jamais un choix silencieux. Les
  // entrées de boss restent à leur index (les chips de l'UI s'y joignent),
  // éteintes.
  const ENHANCE_CONFLICT =
    'deux ENHANCE de même polarité sur le même porteur — ordre de pose inconnu, contribution 0';
  for (const side of ['attacker', 'defender'] as const) {
    for (const type of STAT_ENHANCE_TYPES) {
      const isIt = (e: { side: string; active: boolean; buff: ActiveBuff; callers?: string[] }) =>
        e.side === side && e.active && !e.callers && e.buff.type === type;
      const boss = (bossPassives?.entries ?? []).filter(isIt);
      const owned = gatedInfos().flatMap((i) =>
        i ? i.entries.filter(isIt).map((e) => ({ info: i, e })) : [],
      );
      const declared =
        side === 'attacker' ? declaredDynamicBuffs.filter((b) => b.type === type) : [];
      if (boss.length + owned.length + declared.length < 2) continue;
      for (const e of boss) {
        e.active = false;
        bossPassives!.unresolved.push({ buffId: e.buffId, reason: ENHANCE_CONFLICT });
      }
      for (const { info, e } of owned) {
        info.entries.splice(info.entries.indexOf(e), 1);
        info.unresolved.push({
          source: e.source,
          sourceId: e.sourceId,
          buffId: e.buffId,
          reason: ENHANCE_CONFLICT,
          ...(e.ally !== undefined ? { ally: e.ally } : {}),
        });
      }
      for (const b of declared) {
        declaredDynamicBuffs.splice(declaredDynamicBuffs.indexOf(b), 1);
        const { info, d } = declaredFrom.get(b)!;
        info.unresolved.push({
          source: d.source,
          sourceId: d.sourceId,
          buffId: d.buffId,
          reason: ENHANCE_CONFLICT,
          ...(d.ally !== undefined ? { ally: d.ally } : {}),
        });
      }
    }
  }

  // Buffs actifs des deux côtés : affinité (donnée) + chips (catalogue) +
  // passifs de boss et d'équipement (donnée, évalués ci-dessus).
  const atkFx = resolveFx(attacker.fx ?? []);
  // Débuff coché à la main sur une cible qui y est immunisée (R-270) : il ne
  // tient pas en jeu, contribution 0, signalé.
  const tgtImmune = (target.fx ?? []).filter((key) => {
    const b = FX_CATALOG[key];
    return b?.debuff === true && isImmuneTo(b);
  });
  const tgtFx = resolveFx((target.fx ?? []).filter((key) => !tgtImmune.includes(key)));
  tgtFx.unresolved.push(...tgtImmune.map((key) => `${key} — cible immunisée`));
  const buildAttackerBuffs = (): ActiveBuff[] => [
    ...trustBuffs(attacker.affinityLevel, char, data.buffs, target.mode),
    ...atkFx.buffs.filter((b) => !chipRefusedBy.has(b)),
    ...passiveBuffs('attacker'),
    ...gearBuffs('attacker'),
    ...kitBuffs('attacker'),
    ...quirkBuffs('attacker'),
    ...chaosBuffs('attacker'),
    ...allyBuffs('attacker'),
    ...declaredDynamicBuffs,
  ];
  // Deux passifs du boss actifs ensemble dont le jeu ne garde qu'un (les deux
  // enrages d'Amadeus) : l'autre reste affiché et déclaré, contribution 0. Même
  // sort entre un passif du boss et la chip cochée sur le même porteur :
  // `chipVersusPassive` dit lequel reste (`chipRefusedBy` : chip refusée →
  // buffId du passif qui l'en empêche).
  const chipRefusedBy = new Map<ActiveBuff, string>();
  const chipReplacing = (e: BossPassivesInfo['entries'][number]): string | undefined => {
    if (!e.active || e.callers || e.buff.type !== 'BT_STAT') return;
    const row = pickBuffRow(data.buffs.buffs[e.buffId] ?? [], 1);
    if (!row) return;
    const [fx, keys] = e.side === 'attacker' ? [atkFx, attacker.fx] : [tgtFx, target.fx];
    for (const chip of fx.buffs) {
      const kept = chipVersusPassive(chip, row);
      if (kept === 'passive') chipRefusedBy.set(chip, e.buffId);
      if (kept === 'chip') return keys?.find((key) => FX_CATALOG[key] === chip);
    }
    return;
  };
  const markReplaced = (): void => {
    chipRefusedBy.clear();
    const entries = bossPassives?.entries ?? [];
    const replaced = replacedPassives(
      entries.filter((e) => e.active),
      data.buffs,
    );
    for (const e of entries) {
      const by = replaced.get(e)?.buffId ?? chipReplacing(e);
      if (by !== undefined) e.replacedBy = by;
      else delete e.replacedBy;
    }
  };
  markReplaced();
  let attackerBuffs = buildAttackerBuffs();

  // Supériorité élémentaire FORCÉE (`BT_DMG_ELEMENT_SUPERIORITY` sur
  // l'attaquant) : `CheckElementWin` rend « attaquant gagnant » aux conditions
  // `ATTACKER_ELEMENT_*` (spec § 16.3) — passifs de boss comme d'équipement et
  // de kit, que les résolveurs ont évalués SANS le drapeau (il dépend de leurs
  // propres entrées : ex. le passif de fusion 7072, avantage forcé + BT_DMG
  // `ATTACKER_ELEMENT_WIN`). Une entrée qui POSE le drapeau sous condition
  // `ATTACKER_ELEMENT_*` n'existe pas en donnée : elle resterait évaluée sans
  // lui. `forcedFlips` liste les entrées dont l'état change sous le drapeau.
  type ForcedFlip = {
    entry: { active: boolean; callers?: string[] };
    side: string;
    buff: ActiveBuff;
    active: boolean;
    boss?: BossPassivesInfo['entries'][number];
  };
  const forcedFlips = (): ForcedFlip[] => {
    const out: ForcedFlip[] = [];
    for (const e of bossPassives?.entries ?? []) {
      if (!isForcedSensitiveCondition(e.condition)) continue;
      const active = bossPassiveActive(e, { ...bossCtx, forcedSuperiority: true });
      if (active !== e.active) out.push({ entry: e, side: e.side, buff: e.buff, active, boss: e });
    }
    for (const i of gatedInfos())
      for (const e of i?.entries ?? []) {
        if (e.side === 'allies' || e.stateful || !isForcedSensitiveCondition(e.condition)) continue;
        const active =
          elementConditionMet(
            e.condition as string,
            e.conditionValue,
            { attackerElement, defenderElement, forcedSuperiority: true },
            'attacker',
          ) === true;
        if (active !== e.active) out.push({ entry: e, side: e.side, buff: e.buff, active });
      }
    return out;
  };
  const isForcedSuperiority = (b: ActiveBuff): boolean => b.type === 'BT_DMG_ELEMENT_SUPERIORITY';
  // Drapeau GLOBAL (buffs du scénario hors restrictions de lanceur) : les
  // entrées basculent pour toutes les lignes, chips comprises. Un drapeau
  // posé par un buff restreint à certains skills (ex. le S2 et les bursts
  // d'Ame) ne vaut que pour LEURS lignes : pushSlot réévalue alors par coup.
  const forcedGlobal = attackerBuffs.some(isForcedSuperiority);
  if (forcedGlobal) {
    for (const f of forcedFlips()) f.entry.active = f.active;
    markReplaced();
    attackerBuffs = buildAttackerBuffs();
  }
  const defenderBuffs = [
    ...tgtFx.buffs.filter((b) => !chipRefusedBy.has(b)),
    ...passiveBuffs('defender'),
    ...gearBuffs('defender'),
    ...kitBuffs('defender'),
    ...quirkBuffs('defender'),
    ...chaosBuffs('defender'),
    ...allyBuffs('defender'),
    ...declaredTargetDebuffs.filter((b) => b.type !== 'BT_STAT'),
    ...Array.from({ length: target.punishments ?? 0 }, () => ({ type: 'BT_DOT_PUNISH' })),
  ];

  // Stats effectives de la CIBLE (canal § 16.1, A = 0) : chips de cible et
  // BT_STAT actifs posés sur elle par le boss lui-même (enrage) ou par le
  // kit/équipement/quirks du porteur — hors callers (les débuffs AU LANCEMENT
  // d'un skill passent par le canal PAR SLOT de pushSlot, 18/08/2026) — plus
  // son canal PERMANENT : passif de fiche du preset et quirks « boss » du
  // compte (`bossQuirkRates`), mêmes taux sommés.
  const defenderStatBuffs = [
    ...tgtFx.buffs.filter((b) => b.type === 'BT_STAT' && !chipRefusedBy.has(b)),
    ...(bossPassives?.entries ?? [])
      .filter(
        (e) =>
          e.side === 'defender' &&
          e.active &&
          e.replacedBy === undefined &&
          !e.callers &&
          e.buff.type === 'BT_STAT',
      )
      .map((e) => e.buff),
    ...gatedInfos().flatMap((i) =>
      (i?.entries ?? [])
        .filter((e) => e.side === 'defender' && e.active && !e.callers && e.buff.type === 'BT_STAT')
        .map((e) => e.buff),
    ),
    ...declaredTargetDebuffs.filter((b) => b.type === 'BT_STAT'),
  ];
  const tgtPermanent: TargetStatChannel = {};
  for (const [key, p] of Object.entries(target.premium ?? {}) as [
    TargetStatKey,
    { flat?: number; rate?: number },
  ][])
    tgtPermanent[key] = { ...p };
  if (target.quirkBoss && attacker.quirks)
    for (const [st, rate] of Object.entries(
      bossQuirkRates(attacker.quirks, data.growth.awakening, data.buffs),
    )) {
      const key = TARGET_STAT_MAP[st];
      if (key === undefined) continue;
      const slot = (tgtPermanent[key] ??= {});
      slot.rate = (slot.rate ?? 0) + rate;
    }
  const tgtStats = applyTargetStatChannel(
    target.stats,
    defenderStatBuffs,
    defenderBuffs,
    tgtPermanent,
  );

  // Stats de l'attaquant qui pèsent un MONTANT dans CE scénario (filtre des
  // chips de passifs de boss, cf. passives.ts) : la base § 8/§ 7.5/§ 9, plus
  // ce que les buffs ACTIFS lisent — familles `*_STAT` § 9.1 (ex. 2000067_2_6 :
  // +50 % du taux CRIT en dégâts), swap d'attaque § 10.1, contexte PV § 14 et
  // familles PV-perdus. Les entrées gatées par slot (`callers`) lisent aussi.
  const attackerAmountStats = new Set<string>(BASE_AMOUNT_STATS);
  const targetStatsRead = new Set<string>();
  const dotMissingStats: DotMissingStat[] = [];
  {
    const reading = [
      ...attackerBuffs,
      ...gatedInfos().flatMap((i) =>
        (i?.entries ?? [])
          .filter((e) => e.side === 'attacker' && e.active && e.callers)
          .map((e) => e.buff),
      ),
    ];
    for (const b of reading) {
      const readsStat =
        b.type === 'BT_DMG_OWNER_STAT' ||
        b.type === 'BT_DMG_CASTER_STAT' ||
        b.type === 'BT_SWAP_STAT_ATTACK';
      if (readsStat && b.stat !== undefined) attackerAmountStats.add(b.stat);
      if (b.type === 'BT_DMG_TARGET_STAT' && b.stat !== undefined) targetStatsRead.add(b.stat);
      const readsHp =
        b.type === 'BT_DMG_OWNER_LOST_HP_RATE' ||
        b.type === 'BT_DMG_CASTER_LOST_HP_RATE' ||
        b.type.startsWith('BT_STAT_OWNER_LOST_HP_RATE');
      if (readsHp) attackerAmountStats.add('ST_HP');
    }
  }

  // Taux PREMIUM par stat (‰) — `BT_STAT_PREMIUM` passifs inconditionnels du
  // porteur, collectés par les trois résolveurs : DÉJÀ dans la fiche saisie,
  // ils servent à la défactoriser puis multiplient les plats du canal buff
  // (sheet.ts — terme croisé trust × premiums, prouvé 18/08/2026 sur Caren).
  const premiumRates: Record<string, number> = {};
  for (const i of gatedInfos())
    for (const p of i?.premium ?? [])
      premiumRates[p.stat] = (premiumRates[p.stat] ?? 0) + p.valueRate;

  let combatStats = buildCombatStats(
    attacker,
    char,
    data.growth,
    attackerBuffs,
    undefined,
    premiumRates,
  );
  // Familles « PV perdus » § 14 (BT 33/34 — sets Revenge/Patience/Swiftness) :
  // leur contexte est le PV de COMBAT, connu seulement après la première
  // passe — on rejoue alors la construction avec le contexte (le PV lui-même
  // n'est jamais scalé par ces familles : la seconde passe est stable).
  if (attackerBuffs.some((b) => b.type.startsWith('BT_STAT_OWNER_LOST_HP_RATE'))) {
    const maxHP = combatStats.hp ?? 0;
    if (maxHP > 0) {
      combatStats = buildCombatStats(
        attacker,
        char,
        data.growth,
        attackerBuffs,
        {
          maxHP,
          hp: Math.floor((maxHP * (attacker.hpPct ?? 100)) / 100),
        },
        premiumRates,
      );
    }
  }

  // Buffs MAX_HP § 16.2 (guilde + titre) : seul le HP MAX bouge. Chaque part
  // est active dans SES modes (preset) ou sur SA coche (cible manuelle) —
  // jamais supposée ; la SOMME des parts actives fait le taux, comme le
  // manager du jeu. Appliqué AVANT le scénario : le HP servi au contexte PV
  // (§ 8, § 14, familles *_STAT via `GetStatValue` → `MaxHP`) est celui du
  // combat réel. Le swap § 10.1, lui, lit `GetFinalStat(ST_HP)` = la stat
  // AVANT `MaxHPRate` (`hpBefore`) — prouvé par Rhona 1.11.601 le 07/11/2026.
  let maxHpBuff: MaxHpBuffInfo | undefined;
  const guildLevel = attacker.guildLevel ?? 0;
  const premiumHp = attacker.premiumHp === true;
  if (guildLevel > 0 || premiumHp) {
    const dm = target.mode !== undefined ? dungeonModeOf(target.mode) : undefined;
    const modeOk = (modes: string[], ignore?: string[]): boolean =>
      dm !== undefined && modes.includes(dm) && !ignore?.includes(dm);
    const parts: MaxHpBuffPart[] = [];
    if (guildLevel > 0 && data.growth.guildMaxHp.length) {
      const tiers = data.growth.guildMaxHp;
      const tier = tiers.find((t) => t.level === guildLevel) ?? tiers[tiers.length - 1];
      parts.push({
        source: 'guild',
        level: tier.level,
        value: tier.maxHpValue,
        active: target.guildBuffOn === true || modeOk(tier.modes, tier.ignoreModes),
      });
    }
    if (premiumHp) {
      for (const t of data.growth.titleMaxHp) {
        parts.push({
          source: 'title',
          value: t.maxHpValue,
          active: target.titleBuffOn === true || modeOk(t.modes, t.ignoreModes),
        });
      }
    }
    const sum = parts.reduce((s, p) => s + (p.active ? p.value : 0), 0);
    const hpBefore = combatStats.hp ?? 0;
    const rate = eventMaxHpRate(sum);
    const hpAfter = sum > 0 && hpBefore > 0 ? applyMaxHpRate(hpBefore, rate) : hpBefore;
    if (sum > 0 && hpBefore > 0) combatStats.hp = hpAfter;
    maxHpBuff = { parts, sum, rate, hpBefore, hpAfter };
  }

  const statOf = (st: string): number => {
    const slug = sheetSlugOfStat(st);
    return slug !== undefined ? (combatStats[slug] ?? 0) : 0;
  };
  // `GetFinalStat` (§ 10.1, swap d'attaque) : comme `statOf`, sauf ST_HP lu
  // AVANT le buff MAX_HP § 16.2 (`MaxHPRate` n'existe que dans `get_MaxHP`).
  const finalStatOf = (st: string): number =>
    st === 'ST_HP' && maxHpBuff !== undefined ? maxHpBuff.hpBefore : statOf(st);
  // Stats FINALES du défenseur (famille TARGET_STAT § 9.1 — ex. Noa
  // 2000022_2_2 : +3 % des PV max de la CIBLE en taux) : celles que le
  // scénario porte (TARGET_STAT_MAP) ; absente → 0, jamais devinée.
  const defenderStatOf = (st: string): number => {
    const key = TARGET_STAT_MAP[st];
    return key !== undefined ? (tgtStats[key] ?? 0) : 0;
  };

  // Buffs saisis (les icônes que le joueur voit) plus ceux sans icône.
  // Buffs sans icône que la cible porte tout le combat et que le jeu compte
  // (`GetBuffCount`) : `Singularity_check` des boss de Dimensional Singularity.
  const tgtHiddenBuffs = new Set(
    (tgtKit?.skills ?? []).flatMap((ref) => {
      const sk = data.targets?.skills[ref.id];
      if (sk?.subType !== 'PASSIVE') return [];
      return (sk.levels[0]?.buffIds ?? []).filter((id) =>
        (data.buffs.buffs[id] ?? []).some(
          (r) =>
            r.noIcon === true &&
            (r.tooltipId ?? 0) > 0 &&
            r.buffDebuffType === 'BUFF' &&
            r.targetType === 'ME' &&
            // Posé sans tester sa condition (`CBuff` l. 197).
            (r.createType === 'PASSIVE' || r.createType === 'ON_SPAWN'),
        ),
      );
    }),
  ).size;
  // Buff sans icône que la cible pose sur notre équipe à son premier skill et
  // garde tout le combat (Planet Purification Unit, sur nos Defenders) : le
  // scénario ne sait pas si elle a déjà joué, la consigne le nomme.
  const bossHiddenHints: HiddenBuffHint[] = (tgtKit?.skills ?? []).flatMap((ref) =>
    (data.targets?.skills[ref.id]?.levels[0]?.buffIds ?? []).flatMap((buffId) =>
      (data.buffs.buffs[buffId] ?? []).some((r) => {
        const cls = TEAM_CLASS_TARGETS[(r.targetType ?? '').replace('ENEMY_TEAM', 'MY_TEAM')];
        return (
          r.noIcon === true &&
          (r.tooltipId ?? 0) > 0 &&
          r.buffDebuffType === 'BUFF' &&
          r.createType === 'SKILL_START' &&
          r.turnDuration === -1 &&
          (r.targetType === 'ENEMY_TEAM' || (cls !== undefined && cls === char.class))
        );
      })
        ? [{ buffId, when: 'boss_skill' as const }]
        : [],
    ),
  );
  const hiddenBuffHints = [
    ...gatedInfos().flatMap((i) => i?.hiddenBuffHints ?? []),
    ...bossHiddenHints,
  ].filter((h, i, all) => all.findIndex((o) => o.buffId === h.buffId) === i);
  const ownBuffCount =
    (attacker.buffCount ?? 0) + new Set(gatedInfos().flatMap((i) => i?.hiddenBuffs ?? [])).size;
  const attackerMaxHP = combatStats.hp ?? 0;
  const defenderMaxHP = tgtStats.hp ?? 0;
  const scenario: ReportScenario = {
    attacker: {
      attackStat: combatStats.atk ?? 0,
      criticalRate: combatStats.critical_rate ?? 0,
      criticalDmgRate: combatStats.critical_dmg ?? 0,
      dmgBoost: combatStats.damage_boost ?? 0,
      piercePowerRate: combatStats.pierce_power_rate ?? 0,
      piercePower: 0, // pas de ligne de fiche — contribution 0 (jamais devinée)
      element: attackerElement,
    },
    defender: {
      defense: tgtStats.def ?? 0,
      avoid: 0, // pas de saisie d'esquive côté cible — 0
      dmgReduceRate: tgtStats.dmgRed ?? 0,
      enemyCriticalDamageReduce: tgtStats.cdmgRed ?? 0,
      element: defenderElement,
    },
    attackerBuffs,
    defenderBuffs,
    ...(options?.includeMissBranch ? { includeMissBranch: true } : {}),
    // BT_DMG_ENEMY_TEAM_DECREASE (§ 7) : cibles décomptées = taille d'équipe
    // (CCommonDefine.MAX_USER_TEAM_MEMBER) − cibles touchées. Le décompte du
    // code d'attaque n'est pas désassemblé — la référence est PROUVÉE par la
    // fixture Noa vs Rhona (10/08/2026, +450 ‰ = 150 × 3 exacts, 1 ennemi).
    decreaseTargetCount: Math.max(0, MAX_USER_TEAM_MEMBER - (options?.targetsHit ?? 1)),
    additionalContext: {
      attacker:
        attackerMaxHP > 0
          ? {
              maxHP: attackerMaxHP,
              hp: Math.floor((attackerMaxHP * (attacker.hpPct ?? 100)) / 100),
            }
          : undefined,
      defender:
        defenderMaxHP > 0
          ? {
              maxHP: defenderMaxHP,
              hp: Math.floor((defenderMaxHP * (target.hpPct ?? 100)) / 100),
            }
          : undefined,
      attackerStat: statOf,
      attackerFinalStat: finalStatOf,
      defenderStat: defenderStatOf,
      targetIsBoss: target.boss === true,
      ...(target.broken !== undefined ? { targetIsBreak: target.broken } : {}),
      // Compteurs § 9.1 — DÉCLARÉS par le scénario (steppers UI, z), jamais
      // dérivés des chips : absents = 0, la famille contribue 0.
      ...(ownBuffCount > 0 ? { attackerBuffCount: ownBuffCount } : {}),
      ...(attacker.debuffCount !== undefined ? { attackerDebuffCount: attacker.debuffCount } : {}),
      ...(attacker.teamBuffCount !== undefined
        ? { casterTeamBuffCount: attacker.teamBuffCount }
        : {}),
      ...(target.buffCount !== undefined || tgtHiddenBuffs > 0
        ? { defenderBuffCount: (target.buffCount ?? 0) + tgtHiddenBuffs }
        : {}),
      ...(target.debuffCount !== undefined ? { defenderDebuffCount: target.debuffCount } : {}),
      casterAliveAllies: MAX_USER_TEAM_MEMBER - (attacker.fallenAllies ?? 0),
      scene: fight.tower ? 'tower' : 'pve',
    },
  };

  // Kit : S1/S2/S3, puis les bursts rattachés au slot du skill BURSTABLE
  // (`burstAP` — S1 chez Caren/Valentine, S2 chez la plupart), même niveau
  // saisi que lui (vérifié : tous les bursts du roster ont le même nombre de
  // niveaux que leur skill burstable — garde datagen).
  const byType = new Map<string, DataSkill>();
  for (const ref of char.skills) {
    const sk = data.characters.skills[ref.id];
    if (sk && !byType.has(sk.type)) byType.set(sk.type, sk);
  }

  // Heavy Strike (Rhona, Tamamo-no-Mae, Nella) : « This attack cannot deal a
  // critical hit », codé en −100 % de chance de critique au lancement par le KIT.
  // Le même buff posé par un boss reste une simple baisse de la stat.
  const kitForbidsCrit = (skillType: string): boolean =>
    kitPassives.entries.some(
      ({ side, active, callers, buff }) =>
        side === 'attacker' &&
        active &&
        (!callers || callers.includes(skillType)) &&
        buff.type === 'BT_STAT' &&
        buff.stat === 'ST_CRITICAL_RATE' &&
        buff.applyingType === 'OAT_RATE' &&
        (buff.value ?? 0) <= -1000,
    );
  // Familles à canal de STAT (§ 16.1) — par slot, elles recalculent les
  // stats de la ligne au lieu d'entrer en buffs de scénario.
  const isStatChannel = (b: ActiveBuff): boolean =>
    b.type === 'BT_STAT' || b.type.startsWith('BT_STAT_OWNER_LOST_HP_RATE');
  // Stats de combat pour une liste de buffs (2 passes « PV perdus » § 14 +
  // buff MAX_HP § 16.2 réappliqué) — sert le canal PAR SLOT. `finalHp` garde
  // l'HP AVANT `MaxHPRate` (`GetFinalStat(ST_HP)`, lu par le swap § 10.1).
  const combatStatsWith = (
    buffsList: ActiveBuff[],
  ): { stats: Record<string, number>; finalHp: number } => {
    let stats = buildCombatStats(attacker, char, data.growth, buffsList, undefined, premiumRates);
    if (buffsList.some((b) => b.type.startsWith('BT_STAT_OWNER_LOST_HP_RATE'))) {
      const maxHP = stats.hp ?? 0;
      if (maxHP > 0) {
        stats = buildCombatStats(
          attacker,
          char,
          data.growth,
          buffsList,
          {
            maxHP,
            hp: Math.floor((maxHP * (attacker.hpPct ?? 100)) / 100),
          },
          premiumRates,
        );
      }
    }
    const finalHp = stats.hp ?? 0;
    if (maxHpBuff !== undefined && maxHpBuff.sum > 0 && finalHp > 0) {
      stats.hp = applyMaxHpRate(finalHp, maxHpBuff.rate);
    }
    return { stats, finalHp };
  };

  // DoT posés par un skill : les BT_DOT_* de ses `buffIds` au niveau servi.
  // TICK par TYPE (`switch` de `CBattleManager.ProcessDamageOverTime`, listing
  // C# § 11) : la POSE lit les stats de LA ligne (le skill est en cours,
  // procs SKILL_START actifs), le TICK lit les stats GLOBALES (il arrive au
  // début du tour suivant — les procs de lancement ont expiré : PROUVÉ par
  // Eternal Bleeding, 636 fiche et pas 694). Le taux subit ApplyRate(Σ
  // ENHANCE actifs sur la CIBLE) avant la formule. Un type BT_DOT_* hors du
  // `switch` 1.4.15 est SIGNALÉ, jamais calculé par une formule supposée.
  // Tables par type : `dots.ts` (partagées avec `datagen/generators/solver-dots.ts`).
  // `OWNER_ALONE` (2e ligne du S1 de Gnosis Beth — « if only one target
  // survives ») : condition SANS EFFET sur le montant depuis que la fusion
  // des poses multiples ne cumule plus le tick (mesures du 24/08/2026,
  // § 12.17 : un popup = tick unitaire × enhance, quelle que soit la 2e
  // ligne). La row passe le filtre conditionnel ci-dessous et fusionne avec
  // sa jumelle — l'évaluer précisément n'est plus nécessaire.
  // Signalements de DONNÉE (remontés au rapport) — remplis par pushSlot et
  // les gardes burst plus bas.
  const dataIssues: string[] = [];
  // Conditions des DoT. Le porteur (`OWNER`) d'un DoT est la CIBLE : `OWNER_IS_BOSS`
  // = « la cible est un boss » (Bleed du S1 de Francesca), `OWNER_HAS_BUFF` =
  // « la cible porte … ». Évaluées : les conditions statiques (boss, éléments,
  // classe), la portée du skill, `OWNER_ALONE` (cible seule, vraie dans le modèle
  // duel), les buffs que le lanceur garde tout le combat (marqueurs de l'EE de
  // Bell Cranel), ceux des chips et ceux que l'attaque pose elle-même avant le
  // DoT. Le reste se déclare (z `cs`) : la case du DoT, ou celle d'une mécanique
  // du même skill qui attend le même buff (S2 de Notia).
  const casterMarks = new Set<number>([
    ...(kitPassives.marks ?? []),
    ...(gearPassives?.marks ?? []),
    ...(chaosPassives?.marks ?? []),
    ...(bossCtx.attackerTooltips ?? []),
  ]);
  const targetMarks: ReadonlySet<number> = bossCtx.defenderTooltips ?? new Set();
  const dotConditions: GearPassiveApplied[] = [];
  // `ToolTipID` posés seulement par des équipements, en permanence (index
  // construit à la première demande).
  let equipMarks: Map<number, boolean> | undefined;
  const equipOnlyMark = (tooltip: number): boolean => {
    if (!equipMarks) {
      equipMarks = new Map();
      for (const rows of Object.values(data.buffs.buffs))
        for (const r of rows) {
          if (r.tooltipId === undefined) continue;
          const mark = r.isEquip === true && r.createType === 'PASSIVE' && r.turnDuration === -1;
          equipMarks.set(r.tooltipId, (equipMarks.get(r.tooltipId) ?? true) && mark);
        }
    }
    return equipMarks.get(tooltip) === true;
  };
  const sameCondDeclared = (
    buffIds: string[],
    cond: string,
    value: number | undefined,
    level: number,
  ): boolean =>
    buffIds.some((b) => {
      if (metConditions?.has(b) !== true) return false;
      const r = pickBuffRow(data.buffs.buffs[b] ?? [], level);
      return r?.conditionType === cond && r.conditionValue === value;
    });
  const dotConditionMet = (
    id: string,
    row: DataBuffLevel,
    buffIds: string[],
    level: number,
    skType: string,
    skillId: string,
  ): boolean => {
    const cond = row.conditionType;
    if (cond === undefined || cond === 'OWNER_ALONE') return true;
    if (cond.startsWith('CASTER_SKILL_RANGE_')) {
      const range = cond.slice('CASTER_SKILL_RANGE_'.length);
      return (
        skillRanges[skType] === range &&
        (row.createType !== 'SKILL_START' || baseSkillRanges[skType] === range)
      );
    }
    const value = row.conditionValue;
    const members =
      value !== undefined ? (data.buffs.tooltipGroups?.[String(value)] ?? [value]) : [];
    // Buff posé par l'attaque avant ce DoT, à coup sûr : sur le lanceur, ou sur
    // la cible quand il ne peut pas être résisté.
    const at = buffIds.indexOf(id);
    const posedBefore = (onEnemy: boolean): boolean =>
      buffIds.some((b, i) => {
        if (b === id) return false;
        const r = pickBuffRow(data.buffs.buffs[b] ?? [], level);
        if (r?.tooltipId === undefined || !members.includes(r.tooltipId)) return false;
        if (r.conditionType !== undefined || (r.createRate ?? 1000) < 1000) return false;
        const before =
          (r.createType === 'SKILL_START' && row.createType !== 'SKILL_START') ||
          (r.createType === row.createType && i < at);
        if (!before) return false;
        return onEnemy
          ? r.targetType?.startsWith('ENEMY') === true &&
              isIgnoreResist(r.buffDebuffType) &&
              !isImmuneTo(r)
          : r.targetType === 'ME' || r.targetType === 'MY_TEAM';
      });
    let positive: string | undefined;
    let sure = false;
    if (cond === 'CASTER_HAS_BUFF' || cond === 'CASTER_HAS_NOT_BUFF') {
      positive = 'CASTER_HAS_BUFF';
      sure = members.some((m) => casterMarks.has(m)) || posedBefore(false);
    } else if (cond === 'OWNER_HAS_BUFF' || cond === 'OWNER_HAS_NOT_BUFF') {
      positive = 'OWNER_HAS_BUFF';
      sure = members.some((m) => targetMarks.has(m)) || posedBefore(true);
    } else {
      const met = gearConditionMet(
        cond,
        value,
        attackerElement,
        defenderElement,
        fight,
        undefined,
        target.boss === true,
        defenderElement,
      );
      if (met !== undefined) return met;
    }
    // Forme négative : vraie tant que le buff n'est ni certain ni déclaré par
    // la case d'une ligne positive du même skill (Bell Cranel : la Burn qui
    // peut être résistée, puis l'autre une fois le buff obtenu).
    if (positive !== undefined && cond !== positive)
      return !sure && !sameCondDeclared(buffIds, positive, value, level);
    if (sure) return true;
    // Buff que seul un équipement porte (marqueurs de l'EE de Bell Cranel) :
    // l'équipement saisi en décide, rien à déclarer.
    if (positive !== undefined && members.length && members.every(equipOnlyMark)) return false;
    // Condition d'état : la case la déclare remplie, celle du DoT ou celle
    // d'une mécanique du même skill qui attend la même chose.
    const declared = sameCondDeclared(buffIds, cond, value, level);
    // Une mécanique du kit attend déjà ce buff sur ce skill : sa case suffit.
    const covered = [...kitPassives.entries, ...(gearPassives?.entries ?? [])].some(
      (e) =>
        e.stateful === true &&
        e.buffId !== id &&
        buffIds.includes(e.buffId) &&
        e.condition === cond &&
        e.conditionValue === value,
    );
    if (!covered) {
      const shown = dotConditions.find((e) => e.buffId === id);
      if (shown) {
        if (!shown.callers?.includes(skType)) shown.callers = [...(shown.callers ?? []), skType];
      } else
        dotConditions.push({
          source: 'kit',
          sourceId: skillId,
          buffId: id,
          side: 'defender',
          buff: toActiveBuff(row, id),
          // Le porteur est la cible : libellé « la cible porte … ».
          condition: cond.startsWith('OWNER_') ? `TARGET_${cond.slice(6)}` : cond,
          ...(value !== undefined ? { conditionValue: value } : {}),
          callers: [skType],
          stateful: true,
          active: declared,
        });
    }
    return declared;
  };
  // Une ligne de DoT (tick + chance de pose), skill ou passif.
  const dotLineOf = (
    id: string,
    row: DataBuffLevel,
    slotScenario: ReportScenario,
    globalScenario: ReportScenario,
    detonatorValue?: number,
  ): SlotDotLine | undefined => {
    if (row.applyingType !== 'OAT_RATE' || row.value === undefined) return undefined;
    const tick = DOT_TICK[row.type];
    if (!tick) {
      dataIssues.push(`DoT ${row.type} (${id}) hors jump table 1.4.14 — tick non calcule`);
      return undefined;
    }
    // Stat du TICK : lue sur le scénario GLOBAL (jamais les procs de slot).
    const g = globalScenario;
    let statValue = 0;
    // Stat que lit le tick : côté et enum, pour la demander si elle est vide.
    let read: Pick<DotMissingStat, 'side' | 'stat'> | undefined;
    if (tick.stat === 'atk') {
      statValue = g.attacker.attackStat;
      read = { side: 'attacker', stat: 'ST_ATK' };
    }
    // CURSE : `_Defender.CharacterData.GetStatValuePermille(ST_HP, taux)` — les
    // PV max de la CIBLE (le C# l'a tranché le 26/08/2026 ; l'ASM disait le poseur).
    else if (tick.stat === 'maxhp') {
      statValue = g.additionalContext?.defender?.maxHP ?? 0;
      read = { side: 'target', stat: 'ST_HP' };
    } else if (tick.stat === 'buff_chance') {
      statValue = g.additionalContext?.attackerStat?.('ST_BUFF_CHANCE') ?? 0;
      read = { side: 'attacker', stat: 'ST_BUFF_CHANCE' };
    } else if (row.stat !== undefined) {
      statValue =
        row.stat === 'ST_ATK'
          ? g.attacker.attackStat
          : (g.additionalContext?.attackerStat?.(row.stat) ?? 0);
      read = { side: 'attacker', stat: row.stat };
    }
    // Le tick tire son MONTANT de cette stat : la saisie la demande.
    if (read?.side === 'attacker') attackerAmountStats.add(read.stat);
    if (statValue <= 0) {
      const key = row.tooltipId ?? id;
      if (read && !dotMissingStats.some((m) => (m.tooltipId ?? m.buffId) === key))
        dotMissingStats.push({
          buffId: id,
          ...(row.tooltipId !== undefined ? { tooltipId: row.tooltipId } : {}),
          ...read,
        });
      return undefined;
    }
    // ENHANCE et cap CURSE : lus sur les buffs ACTIFS de la CIBLE.
    const enhancePermille = (g.defenderBuffs ?? [])
      .filter((b) => DOT_ENHANCE_OF[row.type].includes(b.type))
      .reduce((s, b) => s + (b.value ?? 0), 0);
    const caps = (g.defenderBuffs ?? [])
      .filter((b) => b.type === 'BT_DOT_CURSE_CAP')
      .map((b) => b.value ?? 0);
    const capValue = row.type === 'BT_DOT_CURSE' && caps.length ? Math.min(...caps) : undefined;
    const line = buildDotLine({
      // Détonation : `ApplyRate(dot.Value, détonateur.Templet.Value)` avant l'enhance.
      attackRate: detonatorValue !== undefined ? applyRate(row.value, detonatorValue) : row.value,
      statValue,
      formula: tick.formula,
      ...(enhancePermille !== 0 ? { enhancePermille } : {}),
      ...(capValue !== undefined ? { capValue } : {}),
      defense: g.defender.defense,
      piercePowerRate: g.attacker.piercePowerRate,
      piercePower: g.attacker.piercePower,
      dmgReduceRate: g.defender.dmgReduceRate,
      createRatePermille:
        immunityApplies(row.buffDebuffType) && isImmuneTo(row) ? 0 : (row.createRate ?? 1000),
      // La POSE, elle, a lieu PENDANT le skill : buff chance de la ligne.
      buffChancePermille: slotScenario.additionalContext?.attackerStat?.('ST_BUFF_CHANCE') ?? 0,
      buffResistPermille: slotScenario.additionalContext?.defenderStat?.('ST_BUFF_RESIST') ?? 0,
      ignoreResist: isIgnoreResist(row.buffDebuffType),
    });
    return {
      buffId: id,
      type: row.type,
      ...(row.tooltipId !== undefined ? { tooltipId: row.tooltipId } : {}),
      damagePerTick: line.damagePerTick,
      applyProbability: line.applyProbability,
      ...(row.turnDuration !== undefined ? { turnDuration: row.turnDuration } : {}),
      ...(row.stackCount !== undefined && row.stackCount > 1 ? { stackCount: row.stackCount } : {}),
    };
  };
  // DoT que le kit pose vraiment (skills et passifs) : ce qu'une détonation consomme.
  const kitDotRows = new Map<string, DataBuffLevel>();
  // Instances d'un même DoT (type + tooltip) posées par UN lancer : le client
  // les garde toutes (IsIDOverlap, CBuff.cs:315) et la détonation les vide
  // toutes (Vlada S3 « applied twice », Francesca S1 contre un boss).
  // On garde le lancer qui en pose le plus : la durée de chaque instance
  // (0 = sans durée), Francesca burst = Bleed 2 tours + Bleed 1 tour.
  const kitDotInstances = new Map<string, number[]>();
  const dotInstanceKey = (id: string, row: DataBuffLevel) => `${row.type}|${row.tooltipId ?? id}`;
  const countDotInstances = (lines: { id: string; row: DataBuffLevel }[]) => {
    const perCast = new Map<string, number[]>();
    for (const { id, row } of lines) {
      const key = dotInstanceKey(id, row);
      const turns = perCast.get(key) ?? [];
      turns.push(row.turnDuration !== undefined && row.turnDuration > 0 ? row.turnDuration : 0);
      perCast.set(key, turns);
    }
    const sum = (t: number[]) => t.reduce((a, b) => a + b, 0);
    for (const [key, turns] of perCast) {
      const best = kitDotInstances.get(key);
      if (
        !best ||
        turns.length > best.length ||
        (turns.length === best.length && sum(turns) > sum(best))
      )
        kitDotInstances.set(key, turns);
    }
  };
  const isEnemyDot = (row: DataBuffLevel | undefined): row is DataBuffLevel =>
    row !== undefined &&
    row.type.startsWith('BT_DOT_') &&
    row.type !== 'BT_DOT_CURSE_CAP' && // plafond, pas un DoT
    row.targetType?.startsWith('ENEMY') === true;
  const collectSlotDots = (
    buffIds: string[],
    buffLevel: number,
    slotScenario: ReportScenario,
    globalScenario: ReportScenario,
    skType: string,
    skillId: string,
  ): SlotDotLine[] => {
    const out: SlotDotLine[] = [];
    const posed: { id: string; row: DataBuffLevel }[] = [];
    for (const id of buffIds) {
      const row = pickBuffRow(data.buffs.buffs[id] ?? [], buffLevel);
      if (!isEnemyDot(row)) continue;
      if (!dotConditionMet(id, row, buffIds, buffLevel, skType, skillId)) continue;
      const line = dotLineOf(id, row, slotScenario, globalScenario);
      if (!line) continue;
      // Une détonation du kit consomme ce que le héros pose à SON tour : le DoT
      // d'un Dual Attack, joué au tour d'un allié, ne grossit pas son total.
      if (skType !== DUAL_ATTACK_SKILL) {
        kitDotRows.set(id, row);
        posed.push({ id, row });
      }
      // Poses MULTIPLES du même effet par le même skill (ex. les 2 lignes
      // d'Eternal Bleeding du S1 de Beth) : le tick observé ne les cumule
      // PAS — un popup = UN tick unitaire × enhance. PROUVÉ le 24/08/2026
      // par la mesure discriminante EE on/off (2898 = 207 × 7 × 2,0 avec
      // EE, 1995 = 190 × 7 × 1,5 sans — jamais × poses ; la lecture
      // « popup = tick × poses » du même jour était l'autre branche d'une
      // ambiguïté numérique, levée par cette mesure). Le mécanisme exact de
      // la fusion (refresh ? 2ᵉ pose écartée ?) n'est pas désassemblé
      // (§ 12.8) : le moteur garde UNE ligne par (type, tooltip) et n'empile
      // jamais le tick.
      const twin = out.find(
        (d) => d.type === row.type && (d.tooltipId ?? d.buffId) === (row.tooltipId ?? id),
      );
      // Deux lignes du même effet, chacune avec son jet (Vlada en avantage
      // élémentaire : deux Burn à 70 %) : l'effet est là si l'une passe.
      if (twin) {
        twin.applyProbability = 1 - (1 - twin.applyProbability) * (1 - line.applyProbability);
        twin.poses = (twin.poses ?? 1) + 1;
        continue;
      }
      out.push(line);
    }
    countDotInstances(posed);
    return out;
  };

  // Pertes de PV des skills (reverse heal § 14.5) : `GetStatValuePermille` sur
  // le lanceur (…_CASTER) ou sur la cible (…_TARGET), plafonnée par le plus
  // petit `BT_REVERSE_HEAL_CAP` de la cible (sauf `_ABLE_KILL`), jamais plus
  // que PV − 1 hors branche létale. La scène n'est pas connue : jamais
  // létale ici. Sources : les buffs du skill et l'option de module Chaos.
  // Un module d'une autre classe (code arrivé par l'URL) ne pose rien.
  const chaosModule = attacker.chaos?.moduleBuffId;
  const moduleBuffId =
    chaosModule !== undefined && moduleFitsClass(chaosModule, char.class) ? chaosModule : undefined;
  const collectSlotHpLosses = (
    buffIds: string[],
    buffLevel: number,
    slotScenario: ReportScenario,
    skType: string,
    skillId: string,
  ): SlotHpLossLine[] => {
    const out: SlotHpLossLine[] = [];
    const defBuffs = slotScenario.defenderBuffs ?? [];
    if (defBuffs.some((b) => b.type === 'BT_INVINCIBLE')) return out;
    const caps = defBuffs
      .filter((b) => b.type === 'BT_REVERSE_HEAL_CAP')
      .map((b) => (b.value ?? 0) * (b.stacks ?? 1));
    const cap = caps.length ? Math.min(...caps) : undefined;
    const sources: { id: string; level: number; module: boolean }[] = [
      ...buffIds.map((id) => ({ id, level: buffLevel, module: false })),
      ...(moduleBuffId !== undefined ? [{ id: moduleBuffId, level: 1, module: true }] : []),
    ];
    for (const src of sources) {
      const row = pickBuffRow(data.buffs.buffs[src.id] ?? [], src.level);
      if (!row?.type.startsWith('BT_REVERSE_HEAL_BASED_')) continue;
      if (!row.targetType?.startsWith('ENEMY')) continue;
      if (row.createType !== 'SKILL_START' && row.createType !== 'SKILL_FINISH') continue;
      if (src.module) {
        const callers = (row.callerSkillType ?? 'SKT_ALL').split(',');
        if (!callers.includes('SKT_ALL') && !callers.includes(skType)) continue;
      } else if (!dotConditionMet(src.id, row, buffIds, buffLevel, skType, skillId)) continue;
      if (row.value === undefined) continue;
      const onCaster = row.type.startsWith('BT_REVERSE_HEAL_BASED_CASTER');
      let sourceStat: number | undefined;
      if (row.stat !== undefined) {
        sourceStat = onCaster
          ? statOf(row.stat)
          : row.stat === 'ST_HP'
            ? defenderMaxHP
            : defenderStatOf(row.stat);
        if (sourceStat <= 0) continue; // stat absente de la saisie : rien de deviné
      }
      const ableKill = row.type.endsWith('_ABLE_KILL');
      const hp = Math.floor((defenderMaxHP * (target.hpPct ?? 100)) / 100);
      const raw = statOrFlatValue(row.value * (row.stackCount ?? 1), sourceStat);
      const amount = calcReverseHealValue({
        value: row.value * (row.stackCount ?? 1),
        ...(sourceStat !== undefined ? { sourceStatValue: sourceStat } : {}),
        ...(cap !== undefined ? { capValue: cap } : {}),
        // PV de la cible inconnus : seule la protection létale est sautée.
        hp: defenderMaxHP > 0 ? hp : Number.MAX_SAFE_INTEGER,
        shieldHP: 0,
        ableKill,
      });
      if (amount <= 0) continue;
      const pCreate =
        immunityApplies(row.buffDebuffType) && isImmuneTo(row)
          ? 0
          : permilleSuccessProbability(row.createRate ?? 1000);
      const pResist = isIgnoreResist(row.buffDebuffType)
        ? 0
        : resistProbability(
            slotScenario.additionalContext?.attackerStat?.('ST_BUFF_CHANCE') ?? 0,
            slotScenario.additionalContext?.defenderStat?.('ST_BUFF_RESIST') ?? 0,
          );
      out.push({
        buffId: src.id,
        type: row.type,
        amount,
        applyProbability: pCreate * (1 - pResist),
        ...(!ableKill && cap !== undefined && cap < raw ? { capped: true as const } : {}),
        ...(src.module ? { source: 'module' as const } : {}),
      });
    }
    return out;
  };

  const slots: SlotReport[] = [];
  // Skills servis, relus après tous les slots pour leurs détonateurs.
  const detonators: { slotIndex: number; buffIds: string[]; level: number; sk: DataSkill }[] = [];
  const pushSlot = (slot: ReportSlot, sk: DataSkill, burst?: number) => {
    const wanted = attacker.skillLevels[slot] ?? sk.levels.length;
    const level = Math.min(Math.max(wanted, 1), sk.levels.length);
    const lv = sk.levels.find((l) => l.level === level) ?? sk.levels[sk.levels.length - 1];
    if (!lv || lv.damageFactor <= 0) return; // skill sans dégâts : pas de ligne
    // Buffs restreints par slot : la ligne reçoit en buffs de scénario les
    // entrées dont les lanceurs matchent son skill (ex. Noa : le +3 % PV
    // cible sur le S2 seul — fixture 10/08/2026) ; ses BT_STAT (procs au
    // LANCEMENT, passifs gated) passent par le canal § 16.1 — les stats de
    // COMBAT de CETTE ligne sont recalculées (le pierce du B2 de Caren n'est
    // pas celui du B1 : captures 18/08/2026, ratio exact).
    let gatedAtk = gatedBuffs('attacker', sk.type);
    let gatedDef = gatedBuffs('defender', sk.type);
    // Supériorité forcée propre à CE skill (buff restreint par lanceur) : les
    // conditions `ATTACKER_ELEMENT_*` se réévaluent pour sa ligne — la
    // condition voit le MÊME drapeau que le taux élémentaire du coup. Les
    // entrées qui s'éteignent sortent des listes du slot, celles qui
    // s'allument y entrent ; l'état par skill est remonté aux chips (`bySkill`).
    const removed = new Set<ActiveBuff>();
    if (!forcedGlobal && gatedAtk.some(isForcedSuperiority)) {
      const added: Record<string, ActiveBuff[]> = { attacker: [], defender: [] };
      for (const f of forcedFlips()) {
        if (f.entry.callers && !f.entry.callers.includes(sk.type)) continue;
        if (f.boss) f.boss.bySkill = { ...f.boss.bySkill, [sk.type]: f.active };
        if (f.active) added[f.side]?.push(f.buff);
        else removed.add(f.buff);
      }
      gatedAtk = [...gatedAtk.filter((b) => !removed.has(b)), ...added.attacker];
      gatedDef = [...gatedDef.filter((b) => !removed.has(b)), ...added.defender];
    }
    const cannotCrit = kitForbidsCrit(sk.type);
    let slotScenario: ReportScenario = cannotCrit ? { ...scenario, cannotCrit } : scenario;
    if (gatedAtk.length || gatedDef.length || removed.size) {
      const statAtk = gatedAtk.filter(isStatChannel);
      const buffAtk = gatedAtk.filter((b) => !isStatChannel(b));
      const statDef = gatedDef.filter((b) => b.type === 'BT_STAT');
      const buffDef = gatedDef.filter((b) => b.type !== 'BT_STAT');
      const baseAtk = attackerBuffs.filter((b) => !removed.has(b));
      const baseDef = defenderBuffs.filter((b) => !removed.has(b));
      const defStatRemoved = defenderStatBuffs.some((b) => removed.has(b));
      let slotAttacker = scenario.attacker;
      let slotStatOf = statOf;
      let slotFinalStatOf = finalStatOf;
      let slotAtkHp = scenario.additionalContext?.attacker;
      if (statAtk.length || attackerBuffs.some((b) => removed.has(b) && isStatChannel(b))) {
        const { stats: sc, finalHp } = combatStatsWith([...baseAtk, ...statAtk]);
        slotAttacker = {
          ...scenario.attacker,
          attackStat: sc.atk ?? 0,
          criticalRate: sc.critical_rate ?? 0,
          criticalDmgRate: sc.critical_dmg ?? 0,
          dmgBoost: sc.damage_boost ?? 0,
          piercePowerRate: sc.pierce_power_rate ?? 0,
        };
        slotStatOf = (st: string): number => {
          const slug = sheetSlugOfStat(st);
          return slug !== undefined ? (sc[slug] ?? 0) : 0;
        };
        slotFinalStatOf = (st: string): number => {
          const slug = sheetSlugOfStat(st);
          return st === 'ST_HP' ? finalHp : slug !== undefined ? (sc[slug] ?? 0) : 0;
        };
        const hp = sc.hp ?? 0;
        slotAtkHp =
          hp > 0 ? { maxHP: hp, hp: Math.floor((hp * (attacker.hpPct ?? 100)) / 100) } : undefined;
      }
      let slotDefender = scenario.defender;
      let slotDefStat = defenderStatOf;
      let slotDefHp = scenario.additionalContext?.defender;
      if (statDef.length || defStatRemoved) {
        // Les stats posées au lancement (DEF, RES…) s'ADDITIONNENT aux autres
        // de la cible, plats et taux, avant l'unique troncature (§ 3). Les
        // ENHANCE se résolvent avant la réunion des deux listes : un ENHANCE
        // propre au skill ne renforce pas un buff déjà posé (§ 14.1).
        const standing = defenderStatBuffs.filter((b) => !removed.has(b));
        const ts = applyTargetStatChannel(
          target.stats,
          [
            ...applyStatEnhance(standing, baseDef),
            ...applyStatEnhance(statDef, [...baseDef, ...gatedDef]),
          ],
          [],
          tgtPermanent,
        );
        slotDefender = {
          ...scenario.defender,
          defense: ts.def ?? 0,
          dmgReduceRate: ts.dmgRed ?? 0,
          enemyCriticalDamageReduce: ts.cdmgRed ?? 0,
        };
        slotDefStat = (st: string): number => {
          const key = TARGET_STAT_MAP[st];
          return key !== undefined ? (ts[key] ?? 0) : 0;
        };
        const hp = ts.hp ?? 0;
        slotDefHp =
          hp > 0 ? { maxHP: hp, hp: Math.floor((hp * (target.hpPct ?? 100)) / 100) } : undefined;
      }
      slotScenario = {
        ...slotScenario,
        attacker: slotAttacker,
        defender: slotDefender,
        attackerBuffs: [...baseAtk, ...buffAtk],
        defenderBuffs: [...baseDef, ...buffDef],
        additionalContext: {
          ...scenario.additionalContext,
          attacker: slotAtkHp,
          defender: slotDefHp,
          attackerStat: slotStatOf,
          attackerFinalStat: slotFinalStatOf,
          defenderStat: slotDefStat,
        },
      };
    }
    // Débuffs cumulables que l'attaque pose AVANT de frapper (Punishment de
    // Demiurge Saeran) : ils comptent dès ce coup, en plus de ceux que le joueur
    // a comptés. Seulement ceux qui ne peuvent pas rater, sur une cible qui n'y
    // est pas immunisée. En Contre-attaque aussi (Demiurge Saeran seule contre
    // Urd, 22/12/2026, au point près).
    const ownDebuffs = lv.buffIds.filter((id) => {
      const row = pickBuffRow(data.buffs.buffs[id] ?? [], lv.level);
      return (
        row?.createType === 'SKILL_START' &&
        row.targetType?.startsWith('ENEMY') === true &&
        row.isIdOverlap === true &&
        row.isTypeOverlap === true &&
        row.tooltipId !== undefined &&
        (row.createRate ?? 1000) >= 1000 &&
        isDebuffType(row.buffDebuffType) &&
        isIgnoreResist(row.buffDebuffType) &&
        !isImmuneTo(row) &&
        (row.callerSkillType ?? 'SKT_ALL')
          .split(',')
          .some((c) => c === 'SKT_ALL' || c === sk.type) &&
        (row.conditionType === undefined ||
          (row.conditionType === 'OWNER_IS_BOSS' &&
            (row.conditionValue === 1) === (target.boss === true)))
      );
    }).length;
    if (ownDebuffs > 0)
      slotScenario = {
        ...slotScenario,
        additionalContext: {
          ...slotScenario.additionalContext,
          defenderDebuffCount: (target.debuffCount ?? 0) + ownDebuffs,
        },
      };
    const launchBuffs = launchSelfBuffCount(sk.type, removed);
    if (launchBuffs > 0)
      slotScenario = {
        ...slotScenario,
        additionalContext: {
          ...slotScenario.additionalContext,
          casterTeamBuffCount: (attacker.teamBuffCount ?? 0) + launchBuffs,
        },
      };
    const report = buildSkillReport(
      {
        skillFactor: lv.damageFactor,
        wgReduce: lv.wgReduce,
        isFirstSkill: slot === 'S1',
        monoTarget: skillRanges[sk.type] === 'SINGLE',
        // BT_DMG_ENEMY_TEAM_DECREASE ne vaut que pour la portée ALL (§ 7).
        rangeAll: skillRanges[sk.type] === 'ALL',
        // Un état par VARIANTE quand l'affectation est résolue (suite
        // additionnelle comptée si prouvée ou déclarée), repli § 12.4 sinon.
        states: buildReportStates(
          sk.hits,
          sk.variants,
          sk.clipsUnresolvedChains,
          additiveMet,
          gateMet(sk.type),
        ),
      },
      slotScenario,
      options,
    );
    const dots = collectSlotDots(lv.buffIds, lv.level, slotScenario, scenario, sk.type, sk.id);
    const hpLosses = collectSlotHpLosses(lv.buffIds, lv.level, slotScenario, sk.type, sk.id);
    detonators.push({ slotIndex: slots.length, buffIds: lv.buffIds, level: lv.level, sk });
    slots.push({
      slot,
      skillId: sk.id,
      ...(burst !== undefined ? { burst } : {}),
      skillLevel: lv.level,
      ...(sk.hitsUnresolved ? { hitsUnresolved: true } : {}),
      report,
      ...(dots.length ? { dots } : {}),
      ...(hpLosses.length ? { hpLosses } : {}),
    });
  };

  for (const { slot, type } of SLOT_TYPES) {
    const sk = byType.get(type);
    if (sk) pushSlot(slot, sk);
  }
  // Slot du burstable — SANS marqueur (artefact antérieur à `burstAP`,
  // RequireAP inattendu), les lignes burst sont OMISES et signalées : un slot
  // supposé rejouerait le bug « toujours S2 » avec le niveau du S2, en
  // silence (revue 18/08/2026).
  const burstSlot = burstableSlotOf(SLOT_TYPES.map(({ type }) => byType.get(type)));
  if (burstSlot === undefined && BURST_TYPES.some((t) => byType.has(t))) {
    dataIssues.push(
      'bursts sans marqueur burstAP (damage/characters.json anterieur ?) — lignes burst omises',
    );
  }
  if (burstSlot !== undefined) {
    BURST_TYPES.forEach((type, i) => {
      const sk = byType.get(type);
      if (sk) pushSlot(burstSlot, sk, i + 1);
    });
  }
  // Dual Attack : un coup du héros au tour d'un allié, par la formule commune.
  const dualAttack = byType.get(DUAL_ATTACK_SKILL);
  if (dualAttack) pushSlot('DA', dualAttack);

  // DoT des passifs du kit (début du combat, chaque tour, quand le porteur
  // est frappé) : même tick que ceux des skills. Le déclencheur porte la
  // condition « frappé » (`CASTER_DAMAGED…`) ; une autre condition doit être
  // statique et remplie.
  const passiveDots: PassiveDotLine[] = [];
  const passivePosed = new Map<string, { id: string; row: DataBuffLevel }[]>();
  for (const ref of kitPassives.passiveDots ?? []) {
    const row = pickBuffRow(data.buffs.buffs[ref.buffId] ?? [], ref.level);
    if (!isEnemyDot(row)) continue;
    const cond = row.conditionType;
    // Marqueur que le porteur garde tout le combat (Gnosis Beth, 2000092).
    const marked =
      cond === 'CASTER_HAS_BUFF' &&
      (
        data.buffs.tooltipGroups?.[String(row.conditionValue ?? 0)] ?? [row.conditionValue ?? 0]
      ).some((m) => casterMarks.has(m));
    if (cond !== undefined && !cond.startsWith('CASTER_DAMAGED') && !marked) {
      const met = gearConditionMet(
        cond,
        row.conditionValue,
        attackerElement,
        defenderElement,
        fight,
        undefined,
        target.boss === true,
        defenderElement,
      );
      if (met !== true) continue;
    }
    const line = dotLineOf(ref.buffId, row, scenario, scenario);
    if (!line) continue;
    kitDotRows.set(ref.buffId, row);
    const trigger = ref.trigger === 'ON_SPAWN2' ? 'ON_SPAWN' : ref.trigger;
    const sameTrigger = passivePosed.get(trigger) ?? [];
    sameTrigger.push({ id: ref.buffId, row });
    passivePosed.set(trigger, sameTrigger);
    const twin = passiveDots.find(
      (d) =>
        d.trigger === trigger &&
        d.type === line.type &&
        (d.tooltipId ?? d.buffId) === (line.tooltipId ?? line.buffId),
    );
    if (twin) {
      twin.applyProbability = 1 - (1 - twin.applyProbability) * (1 - line.applyProbability);
      twin.poses = (twin.poses ?? 1) + 1;
      continue;
    }
    passiveDots.push({ ...line, trigger, ...(ref.slot !== undefined ? { slot: ref.slot } : {}) });
  }
  for (const lines of passivePosed.values()) countDotInstances(lines);

  // Détonations (§ 14.6) : un détonateur du skill consomme les DoT de son
  // type que le kit pose. Un DoT posé par un allié n'est pas compté.
  for (const d of detonators) {
    const out: SlotDetonationLine[] = [];
    const seen = new Set<string>();
    // Le premier détonateur d'un type vide les DoT : un second n'a plus rien.
    const spent = new Set<string>();
    for (const id of d.buffIds) {
      const det = pickBuffRow(data.buffs.buffs[id] ?? [], d.level);
      if (!det?.type.startsWith('BT_IMMEDIATELY_') || det.type.endsWith('_CAP')) continue;
      if (det.targetType?.startsWith('ENEMY') !== true) continue;
      if (!dotConditionMet(id, det, d.buffIds, d.level, d.sk.type, d.sk.id)) continue;
      const dotType = `BT_DOT_${det.type.slice('BT_IMMEDIATELY_'.length)}`;
      if (spent.has(dotType)) continue;
      spent.add(dotType);
      const capType = `${det.type}_CAP`;
      const caps = (scenario.defenderBuffs ?? [])
        .filter((b) => b.type === capType || b.type === 'BT_IMMEDIATELY_ALL_CAP')
        .map((b) => b.value ?? 0);
      for (const [dotId, row] of kitDotRows) {
        if (row.type !== dotType) continue;
        const line = dotLineOf(dotId, row, scenario, scenario, det.value ?? 0);
        if (!line || line.damagePerTick <= 0) continue;
        const turns =
          row.turnDuration !== undefined && row.turnDuration > 0 ? row.turnDuration : undefined;
        const key = `${row.tooltipId ?? dotId}|${line.damagePerTick}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Chaque instance détone ses tours restants ; plafond appliqué à
        // chacune (le client les détone une à une), non mesuré.
        const cap = caps.length ? Math.min(...caps) : undefined;
        const posed = kitDotInstances.get(dotInstanceKey(dotId, row)) ?? [turns ?? 0];
        const instances = posed.length;
        const raws = posed.map((t) => line.damagePerTick * t);
        const eaches = raws.map((r) => (cap !== undefined ? Math.min(r, cap) : r));
        const capped = eaches.some((e, i) => e < raws[i]);
        const total = posed.every((t) => t > 0) ? eaches.reduce((a, b) => a + b, 0) : undefined;
        out.push({
          buffId: id,
          dotType,
          ...(row.tooltipId !== undefined ? { tooltipId: row.tooltipId } : {}),
          perTurn: line.damagePerTick,
          ...(turns !== undefined ? { turns } : {}),
          ...(instances > 1 ? { instances } : {}),
          ...(total !== undefined ? { total } : {}),
          ...(capped ? { capped: true as const } : {}),
        });
      }
    }
    if (out.length) slots[d.slotIndex].detonations = out;
  }

  // Case partagée de chaque mécanique du kit (R-279), pour l'interface.
  for (const e of [...kitPassives.entries, ...dotConditions]) {
    const g = e.stateful ? stateGroups.get(e.buffId) : undefined;
    if (g !== undefined) e.stateGroup = g;
  }

  const bossChips: Record<string, BossChipState> = {};
  const activeKeys = [...(attacker.fx ?? []), ...(target.fx ?? [])];
  for (const key of activeKeys) {
    const chip = FX_CATALOG[key];
    const gone = (bossPassives?.entries ?? []).filter((e) => e.replacedBy === key);
    if (chip && chipRefusedBy.has(chip)) bossChips[key] = 'refused';
    else if (gone.length)
      bossChips[key] = gone.every(
        (e) => e.buff.value === chip?.value && e.buff.applyingType === chip?.applyingType,
      )
        ? 'same'
        : 'replaces';
  }
  return {
    combatStats,
    targetStats: tgtStats,
    slots,
    unresolvedFx: [
      ...atkFx.unresolved,
      ...tgtFx.unresolved,
      ...[...(attacker.fx ?? []), ...(target.fx ?? [])].flatMap((key) => {
        const by = chipRefusedBy.get(FX_CATALOG[key] as ActiveBuff);
        return by !== undefined ? [`${key} — remplacée par ${by}`] : [];
      }),
    ],
    ...(maxHpBuff ? { maxHpBuff } : {}),
    ...(bossPassives ? { bossPassives } : {}),
    ...(Object.keys(bossChips).length ? { bossChips } : {}),
    attackerAmountStats: [...attackerAmountStats],
    targetStatsRead: [...targetStatsRead],
    ...(dataIssues.length ? { dataIssues } : {}),
    ...(gearPassives ? { gearPassives } : {}),
    kitPassives,
    ...(quirkPassives ? { quirkPassives } : {}),
    ...(chaosPassives ? { chaosPassives } : {}),
    ...(allyPassives ? { allyPassives } : {}),
    ...(hiddenBuffHints.length ? { hiddenBuffHints } : {}),
    ...(dotConditions.length ? { dotConditions } : {}),
    ...(passiveDots.length ? { passiveDots } : {}),
    ...(dotMissingStats.length ? { dotMissingStats } : {}),
  };
}
