/**
 * Générateur — ÉQUIPEMENT CHAOS (patch 1.4.23) : Chaos Reactor et Chaos Module.
 * Sorties : `equipment/chaos-reactor.json`, `equipment/chaos-module.json`.
 *
 * Hors du catalogue d'équipement du wiki (`equipment.ts`) et hors du moteur
 * damage (`damage/equipment.ts` les exclut, `isUnmodeledEquipSubType`) : le
 * client les applique hors PvP et RTA seulement (`IsChaosGrowthExcludedContent`),
 * ce que le calculateur ne sait pas encore dire. Ces deux fichiers les DÉCRIVENT.
 *
 * Jointures constatées sur les tables (08/12/2026, ressources 1.11.801) :
 *   - Reactor (`ITS_EQUIP_CHAOS_REACTOR`, sans classe) : `MainOptionGroupID` =
 *     CSV d'un groupe d'`ItemOptionTemplet` PAR EMPLACEMENT (unique : 3 × 32000,
 *     rare : 2 × 32100 ; tutoriel/récompense : groupes à une ligne fixe). Un
 *     groupe mêle des stats (`IOT_STAT`) et des bonus par élément (`IOT_BUFF`
 *     → `BID_CHAOS_REACTOR_ELEMENT_<ÉLÉMENT>_DMG_{BOOST,REDUCE}_<grade>`,
 *     `BT_STAT` sous condition `TARGET_ELEMENT` ; l'élément est celui de la
 *     condition, le nom ment pour LIGHT et DARK, inversés). `OptionGrade` 1 = la plus
 *     forte et la plus rare (`Rate` = poids de tirage).
 *   - Module (`ITS_EQUIP_CHAOS_MODULE`, `ClassLimit` = la classe) :
 *     `SpecialOptionGroupID` → `ItemSpecialOptionTemplet` par `GroupID` ; une
 *     ligne = un effet à un niveau (`Level` 1 = le plus fort DU GROUPE), son rang
 *     affiché est `OptionGrade` (1 = SSS … 10 = E) : égal à `Level` pour les
 *     Legendary seulement (Epic 34x00 : niveau 1 à 5 = rang 6 à 10),
 *     `BuffID` = un vrai buff de combat (`BID_CHAOS_MODULE_*`), texte
 *     `DescID` dans TextSkill. L'`ID` de ligne est ce que porte un objet en jeu
 *     (`WSItemData.SpecialOptionID`).
 */
import { loadTable, num, splitCsv, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import { formatStatValue, statSlug } from '../lib/stats';
import { cetOfValue, slugEnum } from '../lib/enums';
import { resolveClass } from '../lib/class';
import type { LangDict } from '../lib/lang';

/** Un objet Chaos (identité commune Reactor / Module). */
export interface ChaosItem {
  id: string;
  /** Slug de grade (`unique`, `rare`). */
  grade: string;
  icon: string;
  name: LangDict;
  desc: LangDict;
}

/** Une option tirable d'un Reactor (une ligne d'`ItemOptionTemplet`). */
export interface ChaosReactorOption {
  id: string;
  /** `OptionGrade` : 1 = la plus forte (et la plus rare). */
  grade: number;
  /** Poids de tirage dans le groupe (`Rate`). */
  weight: number;
  kind: 'stat' | 'element';
  /** Slug de stat (`atk`, `damage_boost`…). */
  stat: string;
  /** Type d'application brut (`OAT_ADD` / `OAT_RATE`). */
  applying: string;
  value: number;
  /** Valeur affichable (`20%`, `+2`…), règle de `formatStatValue`. */
  display: string;
  /** `kind: 'element'` : le buff du jeu et l'élément ciblé (slug). */
  buffId?: string;
  element?: string;
}

export interface ChaosReactorItem extends ChaosItem {
  /** Un groupe d'options PAR EMPLACEMENT, dans l'ordre du jeu. */
  optionGroups: string[];
}

export interface ChaosReactorFile {
  items: ChaosReactorItem[];
  pools: Record<string, ChaosReactorOption[]>;
}

/** Un effet de Module à un niveau (une ligne d'`ItemSpecialOptionTemplet`). */
export interface ChaosModuleOption {
  /** `ID` de ligne — la valeur de `SpecialOptionID` d'un Module en jeu. */
  id: string;
  /** Clé de l'effet (`DescID` sans le niveau), commune à ses niveaux. */
  effect: string;
  /** `Level` : 1 = le plus fort de son groupe (pas le rang affiché). */
  level: number;
  /** `OptionGrade` : le rang affiché par le jeu, 1 (SSS) à 10 (E). */
  grade: number;
  weight: number;
  buffId: string;
  icon: string;
  desc: LangDict;
}

export interface ChaosModuleItem extends ChaosItem {
  /** Slug de classe canonique (`striker`, `healer`…). */
  class: string;
  optionGroup: string;
}

export interface ChaosModuleFile {
  /** Titre du bloc d'effet (« Module Effects »). */
  effectTitle: LangDict;
  items: ChaosModuleItem[];
  groups: Record<string, ChaosModuleOption[]>;
}

const isReactor = (r: Row): boolean => r.ItemSubType === 'ITS_EQUIP_CHAOS_REACTOR';
const isModule = (r: Row): boolean => r.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE';
const byNumId = (a: { id: string }, b: { id: string }): number => num(a.id) - num(b.id);

function chaosItem(r: Row, textItem: Map<string, LangDict>): ChaosItem {
  return {
    id: r.ID,
    grade: slugEnum(r.ItemGrade),
    icon: r.IconName ?? '',
    name: resolveText(textItem, r.NameID),
    desc: resolveText(textItem, r.DescID),
  };
}

/**
 * Élément d'un bonus de Reactor : la cible de sa condition `TARGET_ELEMENT`
 * (`BuffConditionValue`), JAMAIS le nom du buff — `…_DARK_…` vise la Lumière et
 * `…_LIGHT_…` les Ténèbres (1.4.23), et le jeu affiche et applique la condition.
 */
function reactorElement(b: Row): string {
  if (b.BuffConditionType !== 'TARGET_ELEMENT')
    throw new Error(`chaos-reactor : buff ${b.BuffID} sans condition TARGET_ELEMENT`);
  return slugEnum(cetOfValue(b.BuffConditionValue));
}

export function buildChaosReactor(): ChaosReactorFile {
  const textItem = loadTextIndex('TextItem');
  const buffLv1 = new Map<string, Row>();
  for (const b of loadTable('BuffTemplet'))
    if (b.BuffID && (!buffLv1.has(b.BuffID) || num(b.Level) === 1)) buffLv1.set(b.BuffID, b);

  const items: ChaosReactorItem[] = loadTable('ItemTemplet')
    .filter(isReactor)
    .map((r) => ({ ...chaosItem(r, textItem), optionGroups: splitCsv(r.MainOptionGroupID) }))
    .sort(byNumId);
  const wanted = new Set(items.flatMap((i) => i.optionGroups));

  const pools: Record<string, ChaosReactorOption[]> = {};
  for (const o of loadTable('ItemOptionTemplet')) {
    if (!wanted.has(o.GroupID ?? '')) continue;
    const base = { id: o.ID, grade: num(o.OptionGrade), weight: num(o.Rate) };
    let option: ChaosReactorOption;
    if (o.OptionType === 'IOT_STAT') {
      const stat = statSlug(o.StatType);
      if (!stat) throw new Error(`chaos-reactor : option ${o.ID} IOT_STAT sans stat`);
      const applying = o.ApplyingType ?? '';
      const value = num(o.OptionValue);
      option = {
        ...base,
        kind: 'stat',
        stat,
        applying,
        value,
        display: formatStatValue(applying, value, stat),
      };
    } else if (o.OptionType === 'IOT_BUFF' && o.BuffID) {
      const b = buffLv1.get(o.BuffID);
      const stat = statSlug(b?.StatType);
      if (!b || !stat)
        throw new Error(`chaos-reactor : buff ${o.BuffID} (option ${o.ID}) sans ligne à stat`);
      const applying = b.ApplyingType ?? '';
      const value = num(b.Value);
      option = {
        ...base,
        kind: 'element',
        stat,
        applying,
        value,
        display: formatStatValue(applying, value, stat),
        buffId: o.BuffID,
        element: reactorElement(b),
      };
    } else {
      throw new Error(`chaos-reactor : option ${o.ID} de type ${o.OptionType} non prévu`);
    }
    (pools[o.GroupID ?? ''] ??= []).push(option);
  }
  for (const g of wanted) if (!pools[g]) throw new Error(`chaos-reactor : groupe ${g} absent`);
  for (const p of Object.values(pools)) p.sort(byNumId);
  return { items, pools };
}

/**
 * Rang affiché d'une option de Chaos Module : `OptionGrade` (1 = SSS … 10 = E),
 * jamais `Level` (les deux diffèrent pour les Modules Rares, R-113). Lève hors
 * d'un entier de 1 à 10.
 */
export function moduleOptionGradeOf(row: Row): number {
  const grade = Number(row.OptionGrade);
  if (!row.OptionGrade || !Number.isInteger(grade) || grade < 1 || grade > 10)
    throw new Error(
      `chaos-module : option ${row.ID}, OptionGrade « ${row.OptionGrade} » hors 1 à 10`,
    );
  return grade;
}

export function buildChaosModule(): ChaosModuleFile {
  const textItem = loadTextIndex('TextItem');
  const textSkill = loadTextIndex('TextSkill');
  const tsys = loadTextIndex('TextSystem');

  const items: ChaosModuleItem[] = loadTable('ItemTemplet')
    .filter(isModule)
    .map((r) => ({
      ...chaosItem(r, textItem),
      class: resolveClass(slugEnum(r.ClassLimit), tsys).slug,
      optionGroup: r.SpecialOptionGroupID ?? '',
    }))
    .sort(byNumId);
  const wanted = new Set(items.map((i) => i.optionGroup));

  let effectTitleKey: string | undefined;
  const groups: Record<string, ChaosModuleOption[]> = {};
  for (const s of loadTable('ItemSpecialOptionTemplet')) {
    if (!wanted.has(s.GroupID ?? '')) continue;
    if (s.OptionType !== 'IOT_BUFF' || !s.BuffID)
      throw new Error(`chaos-module : ligne ${s.ID} sans buff (type ${s.OptionType})`);
    effectTitleKey ??= s.NameID;
    (groups[s.GroupID ?? ''] ??= []).push({
      id: s.ID,
      effect: (s.DescID ?? '').replace(/_\d+$/, ''),
      level: num(s.Level),
      grade: moduleOptionGradeOf(s),
      weight: num(s.Rate),
      buffId: s.BuffID,
      icon: s.IconName ?? '',
      desc: resolveText(textSkill, s.DescID),
    });
  }
  for (const g of wanted) if (!groups[g]) throw new Error(`chaos-module : groupe ${g} absent`);
  for (const g of Object.values(groups)) g.sort(byNumId);
  return { effectTitle: resolveText(textSkill, effectTitleKey), items, groups };
}
