/**
 * MODÈLE de la page détail équipement : tout est pré-résolu côté serveur
 * (textes localisés, bases de stats, paliers) — le client ne fait que la
 * MATHS live (enhance × breakthrough × ascension, formules extraites du jeu
 * dans `equipment/enhance.json`).
 */
import type {
  EffectShape,
  EnhanceRules,
  GearItem,
  LangDict,
  Option,
  Passive,
  PassiveRef,
  SpecialItem,
} from '@contracts';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { STAT_ABBR, statOptionView } from '@/lib/stats';
import { statName } from '@/lib/data/stat-glossary';
import { PERCENT_STAT_SLUGS, formatStatValue, statSlug } from '@/../datagen/lib/stats';
import {
  getAmuletFamilies,
  getEEViews,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  fillPlaceholders,
  loadEquipmentEditorial,
  passiveTextAtLevel,
  resolvePassives,
  slugifyEquipment,
  topMainSlots,
  withClassSuffix,
  type EEView,
  type GearFamily,
  type ResolvedPassive,
  type ResolvedSource,
} from '@/lib/data/equipment';
import { loadGearReco, loadGearPresets } from '@/lib/data/gear-reco';
import { GRADE_RANK, PIECE_ORDER } from '@/lib/data/gear-order';
import {
  characterDisplayName,
  characterNamePrefix,
  getCharacter,
  slugForId,
} from '@/lib/data/characters';
import { getMonster, monsterThumb } from '@/lib/data/monsters';
import { getGlossaries } from '@/lib/data/glossaries';
import {
  getAstralPrisms,
  getChaosModuleFile,
  getChaosModules,
  getChaosReactorFile,
  getChaosReactors,
  moduleEffects,
  moduleEffectValue,
  optionGradeText,
  type ChaosModuleView,
  type ChaosReactorView,
} from '@/lib/data/equipment-chaos';
import type { MonsterThumb } from '@/components/ui/Thumbnail';
import type { GearRow, GemTableView, PrismView } from '@/components/equipment/cards';
import { getCatalogEntry } from '@/lib/data/items';
import { getGems } from '@/lib/data/gems';
import { CLASS_ORDER, ELEMENT_ORDER, img } from '@/lib/images';
import { loadCuratedCharacters } from '@/lib/data/curated';
import { loadShortNames } from '@/lib/data/short-names';
import { effectForTooltip, getMergedEffect, mergeStatusEffects } from '@/lib/data/effects';
import {
  isDebuffEffect,
  type ClientEffect,
  type StatusMap,
} from '@/components/character/EffectChips';
import weaponData from '@data/generated/equipment/weapon.json';
import accessoryData from '@data/generated/equipment/accessory.json';
import talismanData from '@data/generated/equipment/talisman.json';
import eeItemsData from '@data/generated/equipment/ee.json';
import helmetData from '@data/generated/equipment/helmet.json';
import armorData from '@data/generated/equipment/armor.json';
import glovesData from '@data/generated/equipment/gloves.json';
import shoesData from '@data/generated/equipment/shoes.json';
import poolsData from '@data/generated/equipment/pools.json';
import passivesData from '@data/generated/equipment/passives.json';
import enhanceData from '@data/generated/equipment/enhance.json';

const WEAPONS = weaponData as unknown as Record<string, GearItem>;
const AMULETS = accessoryData as unknown as Record<string, GearItem>;
const TALISMANS = talismanData as unknown as Record<string, SpecialItem>;
const EE_ITEMS = eeItemsData as unknown as Record<string, SpecialItem>;
const POOLS = poolsData as unknown as Record<string, Option[]>;
const PASSIVES = passivesData as unknown as Record<string, Passive>;
const ENHANCE = enhanceData as unknown as EnhanceRules;
const ARMOR_TABLES = {
  helmet: helmetData,
  armor: armorData,
  gloves: glovesData,
  shoes: shoesData,
} as unknown as Record<
  string,
  Record<
    string,
    {
      name: never;
      star: number;
      grade: string;
      icon: string;
      main: string[];
      sub: string | null;
      set: string | null;
    }
  >
>;

// --- briques du modèle ---------------------------------------------------------

/** Une option de stat prête au calcul live. */
export interface StatOption {
  /** Abréviation affichée (« ATK% », « EFF »…). */
  key: string;
  /** Nom complet du jeu quand il n'existe pas d'abréviation propre (hit_bp…). */
  label?: string;
  /** Valeur affichée en % (suffixe + arrondi 0.1). */
  percent: boolean;
  /** Valeur de base au +0 (déjà à l'échelle d'affichage : rate/per-mille ÷10). */
  base: number;
  /** Valeur BRUTE du jeu (`OptionValue`, per-mille pour les %) : la main stat
   * se calcule dessus, en float32 comme le client (`mainOptionAt`). */
  raw: number;
  /** Talisman/EE : valeur par NIVEAU (déjà à l'échelle) — remplace la formule. */
  levels?: number[];
}

/** Un slot de main stat : fixe ou au choix. */
export interface StatSlot {
  type: 'fixed' | 'choice';
  options: StatOption[];
}

export interface SubstatPool {
  /** Nombre max de procs par stat (max / factor). */
  maxSegments: number;
  pool: { key: string; percent: boolean; step: number; max: number }[];
}

/** Un palier de passif prêt à rendre : textes remplis PAR INDEX de valeurs. */
export interface PassiveTier {
  name: string;
  icon: string;
  unlockLevel: number;
  isAdd: boolean;
  /** Textes remplis pour chaque palier de valeurs (breakthrough OU niveau). */
  texts: string[];
  /** Effets structurés des buffs (chips buff/debuff, comme les skills). */
  effects?: EffectShape[];
  /** Variante de CLASSE (familles à passif par classe — Briareos/Gorgon) :
   * le palier ne vaut que pour cette classe, rendu avec son icône. */
  classLimit?: string;
}

export interface DetailPiece {
  slot: string;
  label: string;
  icon: string;
  mains: StatSlot[];
  sub?: SubstatPool;
}

export interface RecommendedChar {
  id: string;
  slug: string;
  name: string;
  prefix?: string | null;
  element: string;
  classType: string;
  rarity: number;
  tags: string[];
}

/**
 * Une ligne du pool d'un Reactor : les options d'une MÊME stat regroupées
 * (rangs du jeu, plage de valeurs) ; une option élémentaire liste ses éléments.
 */
/**
 * Un rang de tirage d'option Chaos : numéro du jeu (`OptionGrade`, 1 = le plus
 * fort), libellé affiché en jeu (« E » … « SSS », balise de couleur comprise) et
 * valeur à ce rang.
 */
export interface OptionRank {
  rank: number;
  grade: string;
  value: string;
}

export interface ReactorPoolRow {
  kind: 'stat' | 'element';
  /** Abréviation affichée (« ATK% », « DMG UP% »). */
  key: string;
  /** Nom complet de la stat (glossaire du jeu). */
  label: string;
  /** Slugs d'élément des options élémentaires (vide pour une stat). */
  elements: string[];
  /** Rangs `OptionGrade` présents : 1 = le plus fort. */
  gradeMin: number;
  gradeMax: number;
  /** Valeur au rang le plus faible (`gradeMax`) et au plus fort (`gradeMin`). */
  low: string;
  high: string;
  /**
   * Valeur à chaque rang de tirage présent dans le pool, du plus faible au plus
   * fort (10 → 1 ; l'Epic 32100 n'a que 10 → 6), comme les effets de Module.
   */
  ranks: OptionRank[];
}

/** Lignes d'un Reactor qui partagent le même pool (numérotées dès 1). */
export interface ReactorLineBlock {
  lines: number[];
  /** Une seule option possible : la ligne est fixe. */
  fixed: boolean;
  rows: ReactorPoolRow[];
}

/**
 * Un effet de Module. Ses `level` du jeu sont des RANGS de tirage (`OptionGrade`,
 * comme les options de Reactor) : 1 = la valeur la plus forte et la plus rare. Un
 * Module ne monte pas d'un rang à l'autre, il tire un effet et un rang.
 */
export interface ModuleEffectView {
  effect: string;
  icon: string;
  /** Texte du jeu, valeur remplacée par la plage « faible → fort ». */
  desc: string;
  /** Du rang le plus faible au plus fort (même sens que le Reactor : 10 → 1). */
  ranks: OptionRank[];
}

/** Bloc propre à l'équipement Chaos (Reactor / Module). */
export interface ChaosDetail {
  /** Libellé officiel du grade (Legendary, Epic). */
  gradeLabel: string;
  reactorLines?: ReactorLineBlock[];
  /** Titre officiel de la liste d'effets (« Module Effects »). */
  effectTitle?: string;
  moduleEffects?: ModuleEffectView[];
}

export interface DetailModel {
  kind: 'weapon' | 'amulet' | 'talisman' | 'set' | 'ee' | 'reactor' | 'module';
  slug: string;
  name: string;
  icon: string;
  /** Set : icône d'enchantement (TI_Icon_Set_*) posée en overlay des tuiles. */
  setIcon?: string;
  /** EE : portrait dédié (img.ee). */
  eeCharacterId?: string;
  grade: string;
  star: number;
  classLimits: string[];
  mode?: 'AP' | 'CP';
  /** Slots de main stats (gear/talisman/EE). */
  slots: StatSlot[];
  sub?: SubstatPool;
  /** Paliers de passif (gear : textes par breakthrough ; talisman/EE : par niveau). */
  passives: PassiveTier[];
  /** Gear : les textes du passif suivent le BREAKTHROUGH (sinon le niveau). */
  passiveByTier: boolean;
  /** Sets : bonus par état (base / enchanté) — le client bascule à T4. */
  setEffects?: { p2?: string; p4?: string; p2e?: string; p4e?: string };
  pieces?: DetailPiece[];
  canAscend: boolean;
  reforgeBase: number;
  rules: EnhanceRules;
  /** Bloc Ascension localisé (activation, pas +11..+15, bonus +15). */
  ascension: AscensionView;
  source?: {
    bosses: { id: string; name: string; thumb?: MonsterThumb; sourceLabel?: string }[];
    /** Slugs de boutique extraits (traduits par la page). */
    shops?: string[];
    label?: string;
  };
  recommended: RecommendedChar[];
  /** EE : buffs/debuffs des passifs (chips comme les skills) + statuts. */
  effectChips?: { effects: ClientEffect[]; statuses: StatusMap };
  /** EE : rangs éditoriaux + porteur (+ pendant core-fusion éventuel). */
  rank?: string;
  rank10?: string;
  owner?: RecommendedChar;
  ownerCompanion?: RecommendedChar;
  trustLevel?: number;
  /** Reactor / Module : lignes et effets (pas d'amélioration modélisée). */
  chaos?: ChaosDetail;
}

// --- helpers ---------------------------------------------------------------------

// Clé + nature % : logique UNIQUE dans statOptionView (src/lib/stats).
const isPercent = (o: Option) => statOptionView(o.stat, o.mode).percent;
const scale = (o: Option, v: number) => (isPercent(o) ? v / 10 : v);

/** Option de stat simple (clé/label/percent/base/niveaux). */
function simpleStatOption(
  statSlug: string,
  percent: boolean,
  raw: number,
  lang: Lang,
  levels?: number[],
  labelOverride?: string,
): StatOption {
  const { key } = statOptionView(statSlug, percent ? 'rate' : 'flat');
  const label = labelOverride ?? (STAT_ABBR[statSlug] ? undefined : statName(statSlug, lang));
  return {
    key,
    // Libellé officiel (buff conditionnel « vs Fire ») ou nom complet du jeu
    // quand il n'existe pas d'abréviation propre (« Gains AP when hit »).
    ...(label ? { label } : {}),
    percent,
    base: percent ? raw / 10 : raw,
    raw,
    ...(levels ? { levels } : {}),
  };
}

/**
 * Options prêtes au calcul d'UNE ligne de pool. Cas général : une option.
 * Option spéciale EE (buff + stat propre) : DEUX options — la stat
 * CONDITIONNELLE portée par le buff (dmg_reduce 200 = 20 %, niveaux du buff)
 * ET la stat SECONDAIRE flat de la ligne (hit_bp). Règle du client pour la
 * secondaire : l'option n'est créée qu'à partir de +1 (`CItem.InitializeOptionData`)
 * et vaut `min(OptionValue + n × OptionFactor, OptionMaxValue)` à +n
 * (`CItemSubOptionData`) ; à +0, `CUISpecialEnchantGrowth` affiche 0.
 */
function toStatOptions(o: Option, lang: Lang): StatOption[] {
  if (!o.stat || o.stat === 'none') return [];
  const eff = o.buff && o.effects?.length ? o.effects[0] : undefined;
  if (!eff) {
    const percent = isPercent(o);
    const sc = (v: number) => (percent ? v / 10 : v);
    return [simpleStatOption(o.stat, percent, o.value, lang, o.levels?.map(sc))];
  }
  const out: StatOption[] = [];
  const statSlug = eff.stat ?? eff.type;
  // Stat portée par un buff : le client l'affiche par `GetStatBuffValue`, soit
  // la valeur ABSOLUE (« Effectiveness vs Fire 30 », pas « −3 % ») et la
  // nature % de `GetStatValue`.
  const percent = statOptionView(statSlug, eff.mode).percent;
  const sc = (v: number) => (percent ? Math.abs(v) / 10 : Math.abs(v));
  const condLabel = o.label ? lRec(o.label, lang) || o.label.en : undefined;
  out.push(
    simpleStatOption(statSlug, percent, Math.abs(eff.value), lang, o.levels?.map(sc), condLabel),
  );
  if (o.factor && o.max) {
    const levels = Array.from({ length: ENHANCE.maxEnhance + 1 }, (_, n) =>
      n === 0 ? 0 : Math.min(o.max ?? 0, o.value + (o.factor ?? 0) * n),
    );
    out.push(simpleStatOption(o.stat, PERCENT_STAT_SLUGS.has(o.stat), levels[0], lang, levels));
  }
  return out;
}

function toSlots(mainGroups: string[], lang: Lang): StatSlot[] {
  return slotsOf(
    mainGroups.map((g) => POOLS[g] ?? []),
    lang,
  );
}

/** Slots d'affichage depuis les options de chaque slot (une ligne de pool ou
 * l'union de `topMainSlots`) : une option = slot fixe, plusieurs = au choix. */
function slotsOf(slotRows: Option[][], lang: Lang): StatSlot[] {
  const out: StatSlot[] = [];
  for (const rows of slotRows) {
    if (rows.length === 1) {
      // Ligne unique : chaque option dérivée (EE : conditionnelle + flat)
      // devient un slot FIXE distinct.
      for (const o of toStatOptions(rows[0], lang)) out.push({ type: 'fixed', options: [o] });
      continue;
    }
    const options = rows
      .map((o) => toStatOptions(o, lang)[0])
      .filter((o): o is StatOption => Boolean(o));
    if (!options.length) continue;
    out.push({ type: options.length > 1 ? 'choice' : 'fixed', options });
  }
  return out;
}

function toSubPool(sub: string | null): SubstatPool | undefined {
  if (!sub) return undefined;
  const rows = POOLS[sub] ?? [];
  const pool = rows
    .filter((o) => o.stat && o.stat !== 'none')
    .map((o) => ({
      ...statOptionView(o.stat, o.mode),
      // Le client avance un sous-stat d'`OptionFactor` par proc
      // (`CItemSubOptionData`) ; `OptionValue` n'est que la valeur de départ.
      step: scale(o, o.factor ?? o.value),
      max: scale(o, o.max ?? o.value),
    }));
  if (!pool.length) return undefined;
  const first = rows.find((o) => o.factor && o.max);
  const maxSegments = first ? Math.round((first.max ?? 0) / (first.factor ?? 1)) : 1;
  return { maxSegments, pool };
}

/** Paliers de passif → textes remplis par index de valeurs (le client indexe). */
function toPassiveTiers(
  tiers: ResolvedPassive[],
  refsTexts: string[][],
  refs?: PassiveRef[],
): PassiveTier[] {
  return tiers.map((t, i) => {
    const effects = refs ? PASSIVES[refs[i]?.id]?.effects : undefined;
    return {
      name: t.name,
      icon: t.icon,
      unlockLevel: t.level,
      isAdd: t.isAdd,
      texts: refsTexts[i],
      ...(effects?.length ? { effects } : {}),
    };
  });
}

/**
 * Textes remplis des passifs. Gear (`byTier`) : un texte par palier de
 * breakthrough (le client indexe par T0..T4). Talisman/EE : chaque palier
 * affiche UN texte, celui de la valeur à SON niveau de déblocage
 * (`passiveTextAtLevel`, règle partagée avec l'`/item` du bot).
 */
function passiveTexts(refs: PassiveRef[], lang: Lang, byTier = true): string[][] {
  return refs.map((ref) => {
    const p = PASSIVES[ref.id];
    if (!p) return [];
    if (!byTier) return [passiveTextAtLevel(ref, lang)!];
    const desc = lRec(p.desc, lang) || p.desc.en;
    if (!p.values.length) return [desc];
    return p.values.map((v) => fillPlaceholders(desc, v));
  });
}

/** Persos recommandant cet équipement (gear-reco par ID — robuste). */
function recommendedFor(
  match: (b: {
    weapons?: { id: string }[];
    amulets?: { id: string }[];
    talismans?: string[];
    sets?: { preset?: string; pieces?: { set: string }[] }[];
  }) => boolean,
  lang: Lang,
): RecommendedChar[] {
  const reco = loadGearReco();
  const curated = loadCuratedCharacters();
  const shortNames = loadShortNames();
  const out: RecommendedChar[] = [];
  for (const [charId, builds] of Object.entries(reco)) {
    if (!builds.some(match)) continue;
    const c = getCharacter(charId);
    if (!c) continue;
    const short = shortNames[charId];
    out.push({
      id: charId,
      slug: slugForId(charId) ?? charId,
      // Nom COURT d'affichage si curé (place limitée sous le portrait), sinon
      // nom complet. Repli hérité : short[lang] → short.en → nom complet.
      name: short?.[lang] ?? short?.en ?? characterDisplayName(c, lang),
      prefix: characterNamePrefix(c, lang),
      element: c.element,
      classType: c.class,
      rarity: c.rarity,
      tags: [...(curated[charId]?.tags ?? []), ...(c.fusion ? ['core-fusion'] : [])],
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Résout les combos de sets d'un build (presets inclus) en ids de sets. */
function buildSetIds(b: { sets?: { preset?: string; pieces?: { set: string }[] }[] }): string[] {
  const presets = loadGearPresets();
  return (b.sets ?? []).flatMap((c) =>
    (c.pieces ?? (c.preset ? (presets.sets[c.preset] ?? []) : [])).map((p) => p.set),
  );
}

function toSourceView(source: ResolvedSource | undefined, lang: Lang) {
  if (!source) return undefined;
  return {
    bosses: source.bosses.map((b) => {
      // `bosses.json` sort de `MonsterTemplet` — la MÊME table que
      // `monsters.json`, aux mêmes ids — mais `buildBosses` n'en retient que le
      // nom, l'icône et l'élément : le type, la rareté et la classe, dont la
      // vignette a besoin, restent en chemin. On les reprend à la source
      // plutôt que d'élargir le générateur pour 14 lignes.
      //
      // `thumb` reste FACULTATIF : la liste des boss peut venir de la couche
      // curée (`entry.source.bosses`), qui nomme des ids à la main. Un id qui
      // ne retombe pas sur un monstre ne doit pas faire tomber la page
      // d'équipement — il perd son portrait, pas son nom.
      const m = getMonster(b.id);
      return {
        id: b.id,
        name: lRec(b.name, lang) || b.name.en,
        ...(m ? { thumb: monsterThumb(m) } : {}),
        // Titre extrait du contenu où on l'affronte (« Special Request: … »).
        ...(b.source ? { sourceLabel: lRec(b.source, lang) || b.source.en } : {}),
      };
    }),
    shops: source.shops.length ? source.shops : undefined,
    label: source.label,
  };
}

const betterPiece = (a: { grade: string; star: number }, b: { grade: string; star: number }) =>
  (GRADE_RANK[a.grade] ?? 0) - (GRADE_RANK[b.grade] ?? 0) || a.star - b.star;

/** Un bonus +15 localisé : effet + répartition par grades (couleurs du jeu). */
export interface AscensionBonusView {
  name: string;
  icon: string;
  chance: number;
  grades: { grade: string; color: string; range: string; rangeAlt?: string; rate: number }[];
  splitLabels?: { primary: string; alt: string };
}

export interface AscensionMaterialView {
  icon: string;
  name: string;
  count: number;
  /** Grade slug (cadre de rareté de la tuile). */
  grade: string;
  /** Description officielle (tooltip). */
  desc?: string;
}

/** Bloc Ascension complet, PRÉ-LOCALISÉ (ledger de la page détail). */
export interface AscensionView {
  activation: { price: number; rate: number; materials: AscensionMaterialView[] };
  steps: { to: number; price: number; rate: number; materials: AscensionMaterialView[] }[];
  /** Reroll du bonus +15 (Reload Cartridge) — coût fixe, 100 %. */
  reroll: { price: number; rate: number; materials: AscensionMaterialView[] };
  bonuses: AscensionBonusView[];
}

/** Vue Ascension localisée du groupe (armes/amulettes vs armure). */
function ascensionView(group: 'weapon' | 'armor', lang: Lang): AscensionView {
  const s = ENHANCE.singularity;
  const mats = (
    list: { icon: string; name: LangDict; count: number; grade: string; desc?: LangDict }[],
  ): AscensionMaterialView[] =>
    list.map((m) => ({
      icon: m.icon,
      name: lRec(m.name, lang) || m.name.en,
      count: m.count,
      grade: m.grade,
      ...(m.desc ? { desc: lRec(m.desc, lang) || m.desc.en } : {}),
    }));
  return {
    activation: {
      price: s.activation.price,
      rate: s.activation.rate,
      materials: mats(s.activation.materials),
    },
    steps: s.steps.map((st) => ({
      to: st.to,
      price: st.price,
      rate: st.rate,
      materials: mats(st.materials),
    })),
    reroll: {
      price: s.reroll.price,
      rate: s.reroll.rate,
      materials: mats(s.reroll.materials),
    },
    bonuses: s.bonuses[group].map((b) => ({
      name: lRec(b.name, lang) || b.name.en,
      icon: b.icon,
      chance: b.chance,
      grades: b.grades,
      ...(b.splitLabels ? { splitLabels: b.splitLabels } : {}),
    })),
  };
}

/**
 * Vue Ascension GÉNÉRIQUE (indépendante d'un item) — même source `enhance.json`
 * que le ledger de la fiche, exposée pour le guide gear (tables d'ascension
 * hors contexte d'une pièce précise).
 */
export function getAscensionView(group: 'weapon' | 'armor', lang: Lang): AscensionView {
  return ascensionView(group, lang);
}

// --- construction du modèle par type ------------------------------------------------

function gearModel(
  f: GearFamily,
  table: Record<string, GearItem>,
  kind: 'weapon' | 'amulet',
  lang: Lang,
  // Variante de classe (Briareos/Gorgon) : la fiche est celle de LA variante —
  // nom suffixé, sa tuile, sa classe, son seul passif, ses seuls porteurs. Le
  // slug de famille (sans suffixe) reste servi en vue d'ensemble (compat).
  variant?: NonNullable<GearFamily['classPassives']>[number],
): DetailModel {
  const top = table[f.ids.reduce((m, id) => (table[id].star > table[m].star ? id : m), f.ids[0])];
  const variantIds = variant
    ? f.ids.filter((id) => table[id].classLimit === variant.classLimit)
    : f.ids;
  const idSet = new Set(variantIds);
  // Les mains sont celles de LA variante, pas de la famille : sur les irregular
  // (Briareos's Ambition, Gorgon's Vanity), les pools de main stat DIFFÈRENT par
  // classe — le top de famille (striker) faisait afficher à la fiche [Ranger]
  // des mains qu'elle ne peut pas avoir en jeu. Union des membres du palier
  // max (`topMainSlots`) ; le sous-stat suit la ligne top de la variante.
  const statRow = variant
    ? table[variantIds.reduce((m, id) => (table[id].star > table[m].star ? id : m), variantIds[0])]
    : top;
  const name = variant ? withClassSuffix(f.name, variant.classLimit) : f.name;
  return {
    kind,
    slug: variant ? variant.slug : f.slug,
    name: lRec(name, lang) || name.en,
    icon: variant ? variant.icon : f.icon,
    grade: f.grade,
    star: top.star,
    classLimits: variant ? [variant.classLimit] : f.classLimits,
    slots: slotsOf(topMainSlots(variantIds, table), lang),
    sub: toSubPool(statRow.sub),
    // Famille à passif PAR CLASSE : un palier par variante, tagué de sa classe
    // (vue d'ensemble) — la fiche d'UNE variante ne porte que le sien.
    passives: (variant
      ? [{ classLimit: undefined, passives: variant.passives }]
      : (f.classPassives ?? [{ classLimit: undefined, passives: f.passives }])
    ).flatMap((v) =>
      toPassiveTiers(
        resolvePassives(v.passives, lang),
        passiveTexts(v.passives, lang),
        v.passives,
      ).map((t) => (v.classLimit ? { ...t, classLimit: v.classLimit } : t)),
    ),
    passiveByTier: true,
    canAscend:
      top.grade === ENHANCE.singularity.minGrade && top.star >= ENHANCE.singularity.minStar,
    reforgeBase: top.sub ? top.star : 0,
    rules: ENHANCE,
    ascension: ascensionView('weapon', lang),
    source: toSourceView(f.source, lang),
    recommended: recommendedFor(
      (b) =>
        (b.weapons ?? []).some((w) => idSet.has(w.id)) ||
        (b.amulets ?? []).some((a) => idSet.has(a.id)),
      lang,
    ),
    ...(f.mode ? { mode: f.mode } : {}),
  };
}

function talismanModel(f: GearFamily, lang: Lang): DetailModel {
  const top =
    TALISMANS[f.ids.reduce((m, id) => (TALISMANS[id].star > TALISMANS[m].star ? id : m), f.ids[0])];
  const idSet = new Set(f.ids);
  return {
    kind: 'talisman',
    slug: f.slug,
    name: lRec(f.name, lang) || f.name.en,
    icon: f.icon,
    grade: f.grade,
    star: top.star,
    classLimits: [],
    mode: f.mode,
    slots: toSlots(top.options, lang),
    passives: toPassiveTiers(
      resolvePassives(f.passives, lang),
      passiveTexts(f.passives, lang, false),
      f.passives,
    ),
    passiveByTier: false,
    canAscend: false,
    reforgeBase: 0,
    rules: ENHANCE,
    ascension: ascensionView('weapon', lang),
    source: toSourceView(f.source, lang),
    recommended: recommendedFor((b) => {
      const presets = loadGearPresets();
      const ids = (b.talismans ?? []).flatMap((t) =>
        t.startsWith('$') ? (presets.talismans[t.slice(1)] ?? []) : [t],
      );
      return ids.some((t) => idSet.has(t));
    }, lang),
  };
}

function setModel(slug: string, lang: Lang): DetailModel | null {
  const view = getSetViews(lang).find((s) => s.slug === slug);
  if (!view) return null;
  const pieces: DetailPiece[] = [];
  let star = 0;
  let canAscend = false;
  for (const slot of PIECE_ORDER) {
    let best: (typeof ARMOR_TABLES)[string][string] | undefined;
    for (const p of Object.values(ARMOR_TABLES[slot])) {
      if (p.set === view.id && (!best || betterPiece(p, best) > 0)) best = p;
    }
    if (!best) continue;
    star = Math.max(star, best.star);
    canAscend ||=
      best.grade === ENHANCE.singularity.minGrade && best.star >= ENHANCE.singularity.minStar;
    pieces.push({
      slot,
      label: slot,
      icon: best.icon,
      mains: toSlots(best.main, lang),
      sub: toSubPool(best.sub),
    });
  }
  const t0 = view.tiers[0];
  const t1 = view.tiers[1];
  return {
    kind: 'set',
    slug,
    name: lRec(view.name, lang) || view.name.en,
    icon: pieces[0]?.icon ?? view.icon,
    setIcon: view.icon,
    grade: 'unique',
    star,
    classLimits: [],
    slots: [],
    passives: [],
    passiveByTier: false,
    setEffects: { p2: t0?.p2, p4: t0?.p4, p2e: t1?.p2, p4e: t1?.p4 },
    pieces,
    canAscend,
    reforgeBase: star,
    rules: ENHANCE,
    ascension: ascensionView('armor', lang),
    source: toSourceView(view.source, lang),
    recommended: recommendedFor((b) => buildSetIds(b).includes(view.id), lang),
  };
}

function eeModel(slug: string, lang: Lang): DetailModel | null {
  const view = getEEViews().find((e) => slugifyEquipment(e.name.en) === slug);
  return view ? eeModelForView(view, lang) : null;
}

/**
 * Effets des passifs d'un EE → chips, curation d'AFFICHAGE appliquée : `chipHide`
 * masque par ref (`tooltip`/`label`), `chipAdd` ajoute une réf résoluble du
 * glossaire (mêmes règles que le `chipAdd` perso/monstre). `cur` = entrée curée
 * de l'EE (`equipment.json` → `ee[charId]`, `{}` pour les positions règles pures).
 */
function eeChipEffects(
  passives: { id: string }[],
  cur: { chipHide?: string[]; chipAdd?: string[] },
): ClientEffect[] {
  const raw = passives.flatMap((ref) => PASSIVES[ref.id]?.effects ?? []);
  const hidden = new Set(cur.chipHide ?? []);
  let effects: ClientEffect[] = hidden.size
    ? raw.filter((e) => !hidden.has(e.tooltip ?? e.label ?? ''))
    : raw;
  for (const ref of cur.chipAdd ?? []) {
    if (!effectForTooltip(ref) && !getMergedEffect(ref)) continue;
    effects = [...effects, { family: 'stat', category: 'buff', tooltip: ref }];
  }
  return effects;
}

/** Une chip AUTO d'un EE, résolue pour l'éditeur admin (méta d'affichage). */
export interface EeChipMeta {
  ref: string;
  name: string;
  icon?: string;
  isDebuff: boolean;
  /** Description du jeu (aide-mémoire de curation). */
  desc?: string;
}

/**
 * Chips AUTO d'un EE (curation IGNORÉE — positions « règles pures »), résolues
 * nom/icône/nature via la statusMap, dédoublonnées par ref. Pour l'éditeur de
 * câblage : liste des chips masquables de la carte EE.
 */
export function eeEditorChips(characterId: string, lang: Lang): EeChipMeta[] {
  const view = getEEViews().find((v) => v.characterId === characterId);
  if (!view) return [];
  const effects = eeChipEffects(view.passives, {});
  const statuses = mergeStatusEffects({}, effects, lang);
  const seen = new Set<string>();
  const out: EeChipMeta[] = [];
  for (const e of effects) {
    const ref = e.tooltip ?? e.label;
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    const st = statuses[ref];
    out.push({
      ref,
      name: st?.name ?? ref,
      ...(st?.icon ? { icon: st.icon } : {}),
      isDebuff: isDebuffEffect(e.category, st?.isDebuff),
      ...(st?.desc ? { desc: st.desc } : {}),
    });
  }
  return out;
}

/**
 * Modèle de page EE à partir d'une vue DÉJÀ résolue — évite le `.find` par slug
 * (et surtout la re-matérialisation de toutes les familles de `getEquipmentDetail`)
 * quand l'appelant tient déjà la vue. Utile quand on itère les ~90 vues EE :
 * construire par vue reste O(n) au lieu de O(n²).
 */
export function eeModelForView(view: EEView, lang: Lang): DetailModel {
  const slug = slugifyEquipment(view.name.en);
  const c = getCharacter(view.characterId);
  const curatedChars = loadCuratedCharacters();
  const eeItem = EE_ITEMS[view.itemId];
  const toRef = (ch: NonNullable<ReturnType<typeof getCharacter>>): RecommendedChar => ({
    id: ch.id,
    slug: slugForId(ch.id) ?? ch.id,
    name: characterDisplayName(ch, lang),
    prefix: characterNamePrefix(ch, lang),
    element: ch.element,
    classType: ch.class,
    rarity: ch.rarity,
    tags: [...(curatedChars[ch.id]?.tags ?? []), ...(ch.fusion ? ['core-fusion'] : [])],
  });
  // Pendant core-fusion : id 20xxxxx → 27xxxxx (convention du jeu, inchangée).
  const companion = c && c.id.startsWith('20') ? getCharacter(`27${c.id.slice(2)}`) : undefined;
  return {
    kind: 'ee',
    slug,
    name: lRec(view.name, lang) || view.name.en,
    icon: '',
    eeCharacterId: view.characterId,
    grade: view.grade,
    star: view.star,
    classLimits: [],
    slots: toSlots(eeItem?.options ?? [], lang),
    passives: toPassiveTiers(
      resolvePassives(view.passives, lang),
      passiveTexts(view.passives, lang, false),
      view.passives,
    ),
    ...(() => {
      // Chips buff/debuff des passifs (comme les skills), curation d'affichage
      // appliquée (chipHide/chipAdd de l'EE), statuts résolus.
      const cur = loadEquipmentEditorial().ee[view.characterId] ?? {};
      const effects = eeChipEffects(view.passives, cur);
      return effects.length
        ? { effectChips: { effects, statuses: mergeStatusEffects({}, effects, lang) } }
        : {};
    })(),
    passiveByTier: false,
    canAscend: false,
    reforgeBase: 0,
    rules: ENHANCE,
    ascension: ascensionView('weapon', lang),
    recommended: [],
    rank: view.rank,
    rank10: view.rank10,
    trustLevel: view.trustLevel,
    owner: c ? toRef(c) : undefined,
    ownerCompanion: companion ? toRef(companion) : undefined,
  };
}

// --- équipement Chaos (Reactor / Module) ---------------------------------------------

const gradeLabel = (grade: string, lang: Lang): string => {
  const g = getGlossaries().grades[grade];
  return g ? lRec(g, lang) || g.en : grade;
};

/** Squelette commun d'une fiche Chaos : rien à améliorer ni à ascender. */
function chaosBase(
  kind: 'reactor' | 'module',
  item: ChaosReactorView | ChaosModuleView,
  lang: Lang,
): DetailModel {
  return {
    kind,
    slug: item.slug,
    name: lRec(item.name, lang) || item.name.en,
    icon: item.icon,
    grade: item.grade,
    star: 0,
    classLimits: 'class' in item ? [item.class] : [],
    slots: [],
    passives: [],
    passiveByTier: false,
    canAscend: false,
    reforgeBase: 0,
    rules: ENHANCE,
    ascension: ascensionView('weapon', lang),
    recommended: [],
  };
}

/**
 * Pool d'une ligne de Reactor → lignes d'affichage : options regroupées par
 * stat (et par élément pour les bonus élémentaires de mêmes valeurs), dans
 * l'ordre du jeu.
 */
function reactorPoolRows(group: string, lang: Lang): ReactorPoolRow[] {
  const pool = getChaosReactorFile().pools[group] ?? [];
  const byStat = new Map<string, typeof pool>();
  for (const o of pool) {
    const k = `${o.kind}|${o.stat}|${o.element ?? ''}`;
    (byStat.get(k) ?? byStat.set(k, []).get(k)!).push(o);
  }
  const rows: ReactorPoolRow[] = [];
  const bySig = new Map<string, ReactorPoolRow>();
  for (const opts of byStat.values()) {
    const sorted = [...opts].sort((a, b) => a.grade - b.grade);
    const strong = sorted[0];
    const weak = sorted[sorted.length - 1];
    // Même stat, mêmes valeurs à chaque rang : une ligne, ses éléments listés.
    const sig = `${strong.kind}|${strong.stat}|${sorted.map((o) => `${o.grade}:${o.display}`).join(',')}`;
    const prev = bySig.get(sig);
    if (prev) {
      if (strong.element) prev.elements.push(strong.element);
      continue;
    }
    const row: ReactorPoolRow = {
      kind: strong.kind,
      key: statOptionView(strong.stat, strong.applying === 'OAT_RATE' ? 'rate' : 'flat').key,
      label: statName(strong.stat, lang),
      elements: strong.element ? [strong.element] : [],
      gradeMin: strong.grade,
      gradeMax: weak.grade,
      low: weak.display,
      high: strong.display,
      ranks: [...sorted]
        .reverse()
        .map((o) => ({ rank: o.grade, grade: optionGradeText(o.grade), value: o.display })),
    };
    bySig.set(sig, row);
    rows.push(row);
  }
  return rows;
}

/** Lignes d'un Reactor : celles qui partagent un pool forment un bloc. */
export function reactorLineBlocks(item: ChaosReactorView, lang: Lang): ReactorLineBlock[] {
  const blocks: (ReactorLineBlock & { group: string })[] = [];
  item.optionGroups.forEach((group, i) => {
    const same = blocks.find((b) => b.group === group);
    if (same) {
      same.lines.push(i + 1);
      return;
    }
    const rows = reactorPoolRows(group, lang);
    const fixed = (getChaosReactorFile().pools[group] ?? []).length === 1;
    blocks.push({ group, lines: [i + 1], fixed, rows });
  });
  return blocks.map(({ lines, fixed, rows }) => ({ lines, fixed, rows }));
}

/** Effets d'un Module, valeur à chaque rang, du plus faible au plus fort. */
export function moduleEffectViews(item: ChaosModuleView, lang: Lang): ModuleEffectView[] {
  return moduleEffects(item.options).map((levels) => {
    const text = (o: (typeof levels)[number]) => lRec(o.desc, lang) || o.desc.en;
    const ranks = [...levels]
      .sort((a, b) => b.level - a.level)
      .map((o) => ({
        rank: o.level,
        grade: optionGradeText(o.level),
        value: moduleEffectValue(text(o)),
      }));
    const strong = text(levels[0]);
    const low = ranks[0].value;
    const high = ranks[ranks.length - 1].value;
    return {
      effect: levels[0].effect,
      icon: levels[0].icon,
      // Comme la liste des effets du jeu (min ~ max dans le texte du rang fort).
      desc:
        low === high
          ? strong
          : strong.replace(/(<color=[^>]*>)[^<]*(<\/color>)/, `$1${low} → ${high}$2`),
      ranks,
    };
  });
}

function reactorModel(item: ChaosReactorView, lang: Lang): DetailModel {
  return {
    ...chaosBase('reactor', item, lang),
    chaos: {
      gradeLabel: gradeLabel(item.grade, lang),
      reactorLines: reactorLineBlocks(item, lang),
    },
  };
}

function moduleModel(item: ChaosModuleView, lang: Lang): DetailModel {
  const title = getChaosModuleFile().effectTitle;
  return {
    ...chaosBase('module', item, lang),
    chaos: {
      gradeLabel: gradeLabel(item.grade, lang),
      effectTitle: lRec(title, lang) || title.en,
      moduleEffects: moduleEffectViews(item, lang),
    },
  };
}

/**
 * Onglet Chaos de `/equipment` : Reactors puis Modules (par classe, ordre du
 * jeu) en `GearRow`, rendus par la `GearCard` des autres onglets — tuile sous
 * `images/items/`, stats possibles en ligne de stats, lignes et effets en
 * lignes d'effet. `labels` : « Random ». Rangs des Modules en lettres du jeu (« E → SSS »).
 */
export function getChaosTabView(lang: Lang, labels: { random: string }): GearRow[] {
  const reactors: GearRow[] = getChaosReactors().map((r) => {
    const blocks = reactorLineBlocks(r, lang);
    return {
      id: r.id,
      slug: r.slug,
      name: lRec(r.name, lang) || r.name.en,
      icon: r.icon,
      iconSrc: img.item(r.icon),
      grade: r.grade,
      stars: [],
      classLimits: [],
      mainStats: [...new Set(blocks.flatMap((b) => b.rows.map((row) => row.key)))],
      // Lignes fixes : stat et valeur. Lignes tirées : « Random ×n », puis chaque
      // option possible avec sa plage (rang le plus faible → le plus fort) et,
      // pour une option élémentaire, ses éléments.
      effects: blocks.flatMap((b) =>
        b.fixed
          ? [{ texts: [`${b.rows[0]?.key} ${b.rows[0]?.high}`] }]
          : [
              { label: `${labels.random} ×${b.lines.length}`, texts: [] },
              ...b.rows.map((row) => ({
                texts: [
                  `${row.key} ${row.low === row.high ? row.high : `${row.low} → ${row.high}`}`,
                ],
                ...(row.elements.length ? { elements: row.elements } : {}),
              })),
            ],
      ),
    };
  });
  const title = getChaosModuleFile().effectTitle;
  const modules: GearRow[] = [...getChaosModules()]
    .sort(
      (a, b) =>
        CLASS_ORDER.indexOf(a.class as (typeof CLASS_ORDER)[number]) -
        CLASS_ORDER.indexOf(b.class as (typeof CLASS_ORDER)[number]),
    )
    .map((m) => ({
      id: m.id,
      slug: m.slug,
      name: lRec(m.name, lang) || m.name.en,
      icon: m.icon,
      iconSrc: img.item(m.icon),
      grade: m.grade,
      stars: [],
      classLimits: [m.class],
      mainStats: [],
      // Pastille sans icône : le titre officiel des effets (l'icône posée sur la
      // tuile serait celle d'UN effet parmi quatre).
      passive: { name: lRec(title, lang) || title.en, icon: '' },
      effects: moduleEffectViews(m, lang).map((e) => {
        // Lettres du jeu, du rang le plus faible au plus fort (« E → SSS »).
        const weak = e.ranks[0].grade;
        const strong = e.ranks[e.ranks.length - 1].grade;
        return {
          label: weak === strong ? weak : `${weak} → ${strong}`,
          texts: [e.desc],
        };
      }),
    }));
  return [...reactors, ...modules];
}

/** Données pré-localisées de l'onglet gemmes de `/equipment`. */
export interface GemsTabView {
  gems: GemTableView;
  prisms: PrismView;
}

/**
 * Tableau des gemmes : une ligne par type (ordre du jeu), une colonne par rang ;
 * nom et icône par le catalogue d'objets, valeur par la règle d'affichage du jeu
 * (`formatStatValue` : `OAT_RATE` ou stat en % → dixièmes).
 */
function gemTable(lang: Lang): GemTableView {
  const entries = Object.entries(getGems());
  const stages = [...new Set(entries.map(([, g]) => g.level))].sort((a, b) => a - b);
  const types = [...new Set(entries.map(([, g]) => g.type))];
  return {
    stages,
    rows: types.map((type) => {
      const first = entries.find(([, g]) => g.type === type)![1];
      const stat = statSlug(first.st) ?? first.type;
      return {
        type,
        key: statOptionView(stat, first.ap === 'OAT_RATE' ? 'rate' : 'flat').key,
        label: statName(stat, lang),
        cells: stages.map((level) => {
          const hit = entries.find(([, g]) => g.type === type && g.level === level);
          if (!hit) return null;
          const [id, g] = hit;
          const item = getCatalogEntry(id);
          return {
            id,
            name: item ? lRec(item.name, lang) || item.name.en : id,
            icon: item?.icon ?? '',
            grade: item?.grade ?? 'normal',
            value: formatStatValue(g.ap, g.v, stat),
          };
        }),
      };
    }),
  };
}

/** « Série : Effet » — séparateur du jeu (« : », « : », « ： »). */
function splitPrismName(name: string): [string, string] {
  const m = /^(.*?)\s*[:：]\s*(.*)$/.exec(name);
  return m ? [m[1], m[2]] : [name, name];
}

/**
 * Onglet gemmes : le tableau des gemmes, puis les Astral Prisms. Les valeurs d'un
 * prisme ne dépendent que de sa stat et de la taille de l'Astral Chain (niveaux 1
 * à 3 de son buff) : même valeur pour les cinq éléments et les deux contenus,
 * d'où UNE ligne par effet. `contentTitle` nomme un contenu (`singularity`,
 * `chaosRift`) — libellé de la page.
 */
export function getGemsTabView(lang: Lang, contentTitle: (content: string) => string): GemsTabView {
  const file = getAstralPrisms();
  const name = (p: (typeof file.prisms)[number]) => lRec(p.name, lang) || p.name.en;
  const stats = [...new Set(file.prisms.map((p) => p.stat))];
  const rows: PrismView['rows'] = stats.map((stat) => {
    const first = file.prisms.find((p) => p.stat === stat)!;
    const levels = [...(file.buffs[first.buffId] ?? [])].sort((a, b) => a.level - b.level);
    return {
      stat,
      key: statOptionView(stat, levels[0]?.applying === 'OAT_RATE' ? 'rate' : 'flat').key,
      label: statName(stat, lang),
      effect: splitPrismName(name(first))[1],
      values: levels.map((l) => l.display),
    };
  });
  const contents = [...new Set(file.prisms.map((p) => p.content))];
  const series: PrismView['series'] = contents.map((content) => {
    const list = file.prisms.filter((p) => p.content === content);
    return {
      content,
      title: contentTitle(content),
      items: ELEMENT_ORDER.flatMap((element) => {
        const p = list.find((x) => x.element === element);
        return p ? [{ element, icon: p.icon, name: splitPrismName(name(p))[0] }] : [];
      }),
    };
  });
  return {
    gems: gemTable(lang),
    prisms: { desc: lRec(file.desc, lang) || file.desc.en, rows, series },
  };
}

// --- résolution par slug -------------------------------------------------------------

/** Toutes les fiches (slug + nom EN) — sitemap, static params, index llms.txt. */
export function allEquipmentEntries(): { slug: string; name: string }[] {
  // Famille multi-classes (Briareos/Gorgon) : les fiches PUBLIÉES sont les 5
  // variantes (slugs suffixés, = URLs déjà publiées) — le slug de famille reste servi
  // (vue d'ensemble, compat) mais n'est pas listé.
  const famEntries = (fams: GearFamily[]) =>
    fams.flatMap((f) =>
      f.classPassives
        ? f.classPassives.map((v) => ({
            slug: v.slug,
            name: withClassSuffix(f.name, v.classLimit).en,
          }))
        : [{ slug: f.slug, name: f.name.en }],
    );
  return [
    ...famEntries(getWeaponFamilies()),
    ...famEntries(getAmuletFamilies()),
    ...famEntries(getTalismanFamilies()),
    ...getSetViews('en').map((s) => ({ slug: s.slug, name: s.name.en })),
    ...getEEViews().map((e) => ({ slug: slugifyEquipment(e.name.en), name: e.name.en })),
    ...getChaosReactors().map((r) => ({ slug: r.slug, name: r.name.en })),
    ...getChaosModules().map((m) => ({ slug: m.slug, name: m.name.en })),
  ];
}

/** Tous les slugs (pour le sitemap / static params). */
export function allEquipmentSlugs(): string[] {
  return allEquipmentEntries().map((e) => e.slug);
}

/**
 * Famille dont le slug (de famille OU d'une variante de classe) matche —
 * la variante matchée est renvoyée avec.
 */
function familyBySlug(
  fams: GearFamily[],
  slug: string,
): { f: GearFamily; v?: NonNullable<GearFamily['classPassives']>[number] } | undefined {
  for (const f of fams) {
    if (f.slug === slug) return { f };
    const v = f.classPassives?.find((x) => x.slug === slug);
    if (v) return { f, v };
  }
  return undefined;
}

/** Modèle complet d'une page détail, ou null (ordre de balayage inchangé). */
export function getEquipmentDetail(slug: string, lang: Lang): DetailModel | null {
  const w = familyBySlug(getWeaponFamilies(), slug);
  if (w) return gearModel(w.f, WEAPONS, 'weapon', lang, w.v);
  const a = familyBySlug(getAmuletFamilies(), slug);
  if (a) return gearModel(a.f, AMULETS, 'amulet', lang, a.v);
  const t = getTalismanFamilies().find((f) => f.slug === slug);
  if (t) return talismanModel(t, lang);
  const model = setModel(slug, lang) ?? eeModel(slug, lang);
  if (model) return model;
  const r = getChaosReactors().find((x) => x.slug === slug);
  if (r) return reactorModel(r, lang);
  const m = getChaosModules().find((x) => x.slug === slug);
  return m ? moduleModel(m, lang) : null;
}
