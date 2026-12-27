/**
 * Générateur — DOMAINE RECRUTEMENT (`recruit.json`).
 *
 * Sert les guides de la catégorie general-guides (« Free Heroes & Starter
 * Banners », « How Banners & Mileage Work ») : tout ce qui était tenu à la
 * main (banner.json, taux/coûts hardcodés) se lit ici dans les tables du jeu.
 *
 *   customPool  — persos recrutables au Custom Recruit :
 *                 RecruitGroupTemplet (CUSTOM) → RecruitGradeRecipeTemplet
 *                 (CHARACTER) → RecruitRecipeTemplet.CharacterID.
 *   kinds       — pour chaque TYPE de bannière documenté (custom/pickup/
 *                 premium/limited/equipment), le groupe le plus récent fait
 *                 référence :
 *                 taux par palier (RecruitGradeRecipeTemplet — des POIDS, la
 *                 somme fait 100/1000/10000 selon le groupe → normalisés en %,
 *                 libellés TextSystem ; les paliers « sac de butin » portent
 *                 en plus leur CONTENU, RecruitItemRecipeTemplet), prix éther
 *                 (Price_1/Price_10), tickets
 *                 (RTT_ITEM → id d'item ; RTT_ASSET → clé SYS_ASSET_* via la
 *                 même convention AT_↔SYS_ASSET que buildAssetTypes), pulls
 *                 gratuits, et coût mileage (ProductTemplet PC_MILEAGE — mode
 *                 des PriceValue sur les persos du type).
 *                 Les bannières de persos portent en plus leur POOL HORS
 *                 FOCUS (`pool`) : qui peut sortir à chaque rareté, par le
 *                 même chemin que customPool (palier CHARACTER →
 *                 RecruitRecipeTemplet.CharacterID), palier vedette exclu.
 *                 La colonne `Rate` (poids du perso DANS son palier) n'est
 *                 émise que là où elle départage : au Demiurge, les premium
 *                 pèsent 1 contre 2 pour les autres ; partout ailleurs elle
 *                 vaut 1 pour tous, donc tirage uniforme.
 *                 Le palier VEDETTE est celui de `Grade` 4 (`RG_GRADE_4`) —
 *                 pas un titre : le Custom l'affiche « 3★ » (`_TITLE_03`), les
 *                 autres « pickup » (`_TITLE_05`). Sa ligne de taux porte
 *                 `featured`, et le Custom émet ses persos (`selectable`) :
 *                 ce sont les héros que le joueur choisit, 3 par 3.
 *                 La GARANTIE (pity : un 3★ vedette tous les N tirages, au
 *                 plus M fois) se lit dans RecruitGroupTemplet (`UsePity`,
 *                 `MaxPityRecruitCount`, `MaxPityCount`, comme
 *                 CUIRecruitPityInfo du client).
 *   banners     — TOUTES les apparitions bannière à pickup de perso
 *                 (SEASONAL/OUTER_FES + leurs SELECTION) : release/rerun des
 *                 limited se DÉRIVENT (data/banner.json était maintenu à la
 *                 main). Le tri éditorial (qui est « limited ») reste à la vue,
 *                 via les tags des persos. Les tables ne sont PAS un historique
 *                 fiable : VAGames purge les vieilles lignes →
 *                 data/curated/recruit-banners.json archive les bannières
 *                 disparues, et toute disparition non archivée/assumée casse
 *                 la génération (cf. mergeArchivedBanners).
 *
 * Un PickupID de bannière inconnu de CharacterTemplet casse la génération,
 * comme un CharacterID de pool (custom ou hors focus).
 */
import type { LangDict } from '../lib/lang';
import { DUMP_PATH, assetTypeKeys } from '../lib/dump';
import { isMain } from '../lib/is-main';
import { readCuratedJson } from '../lib/json';
import { loadTextIndex, resolveText } from '../lib/text';
import { fileStamp, loadTable, num, singleValue, splitCsv, type Row } from '../lib/tables';

/**
 * Un LOT d'un palier (Dimensional Supply) : ce que le palier peut rendre,
 * avec son taux ABSOLU (part du palier, pas part du lot dans le palier).
 */
export interface RecruitDrop {
  itemId: string;
  /** Quantité rendue (Reload Cartridge x20 → 20). */
  count: number;
  /** Taux absolu en % (4 décimales — les lots descendent sous le centième). */
  percent: number;
}

/** Une ligne de taux d'une bannière (déjà normalisée en pourcents). */
export interface RecruitRate {
  /** Clé TextSystem du palier (`SYS_RECRUIT_RATEINFO_TITLE_05` = pickup…) —
   *  permet à la vue d'overrider un libellé officiel trop vague. */
  titleKey: string;
  /** Libellé du palier (« 3 Star Recruit Chance », « Chance Increase »…). */
  title: LangDict;
  /** Taux au tirage normal (%). */
  percent: number;
  /** Taux sur le slot garanti du x10 (%). */
  confirmPercent: number;
  /**
   * Palier VEDETTE (`Grade` 4) d'une bannière de persos — ce que la garantie
   * force. Absent ailleurs, et de toute recette ITEM.
   */
  featured?: true;
  /**
   * Ce que le palier contient, quand c'est une liste FINIE d'objets (les
   * paliers « sac de butin » de la Dimensional Supply). Absent quand le palier
   * rend une pièce d'ÉQUIPEMENT : ses 154 lignes sont le catalogue entier,
   * les lister n'apprendrait rien.
   */
  drops?: RecruitDrop[];
}

/** Un palier du pool hors focus d'une bannière : qui sort à cette rareté. */
export interface RecruitPoolTier {
  /** Rareté de base des persos du palier (`BasicStar`). */
  rarity: 1 | 2 | 3;
  /** Ids de perso, triés. */
  characterIds: string[];
  /**
   * Poids de tirage DANS le palier (colonne `Rate`), par id de perso. Présent
   * seulement quand ils ne sont pas tous égaux ; absent = tirage uniforme.
   */
  weights?: Record<string, number>;
}

/**
 * Les types de bannière documentés par les guides. `equipment` (Dimensional
 * Supply) tire de l'ÉQUIPEMENT, pas des persos : ses paliers sont des recettes
 * ITEM et sa monnaie de mileage a son propre barème.
 */
export type RecruitKind = 'custom' | 'pickup' | 'premium' | 'limited' | 'equipment';

/** Garantie d'un groupe (pity) : un 3★ vedette forcé tous les `every` tirages. */
export interface RecruitPity {
  /** Tirages au bout desquels la vedette est forcée (`MaxPityRecruitCount`). */
  every: number;
  /** Garanties utilisables (`MaxPityCount`) ; `null` = sans plafond (0 en table). */
  max: number | null;
}

export interface RecruitKindInfo {
  kind: RecruitKind;
  /** Groupe de référence (le plus récent du type) — pour audit. */
  groupId: string;
  rates: RecruitRate[];
  /**
   * Pool hors focus, un palier par rareté (3★ d'abord), vedette exclue. Absent
   * de `equipment`, qui ne tire pas de persos.
   */
  pool?: RecruitPoolTier[];
  /**
   * Custom seulement : les héros du palier vedette, parmi lesquels le joueur
   * en choisit 3 (`CRecruitCustomPickup.MAX_SLOT_COUNT`). Ids triés.
   */
  selectable?: string[];
  /** Garantie du groupe — absente quand `UsePity` est faux. */
  pity?: RecruitPity;
  /** Prix éther d'un tirage / de dix. */
  price1: number;
  price10: number;
  /** Ticket dédié : id du catalogue d'items (RTT_ITEM → id numérique,
   *  RTT_ASSET → clé `SYS_ASSET_*`). Absent si le groupe n'en déclare pas. */
  ticketId?: string;
  /** Ticket d'EVENT (`RecruitTicketID_FREE`) — même résolution que `ticketId`.
   *  C'est la variante qui ne rapporte PAS de mileage. */
  eventTicketId?: string;
  /** Tickets consommés par tirage (10 pour le Premium : Call of the Demiurge). */
  ticketCost: number;
  /** Tirages gratuits par jour. */
  freeCount: number;
  /** Coût mileage de l'échange du perso vedette (`ProductTemplet` PC_MILEAGE ;
   *  toujours présent depuis le 13/12, le build lève sans tarif). Optionnel
   *  dans le type pour les lecteurs d'anciens fichiers. */
  mileageCost?: number;
  /** Sprite du bouton de bannière (BannerImageName — namespace ui/recruit). */
  bannerImage?: string;
}

/** Une apparition en bannière d'un perso (pickup). */
export interface RecruitBanner {
  characterId: string;
  /** `selection` : bannière « choisis un ancien limited » (rerun groupé). */
  kind: 'seasonal' | 'fes' | 'seasonal-selection' | 'fes-selection';
  /** Dates ISO `YYYY-MM-DD`. */
  start: string;
  end: string;
}

/** `data/generated/recruit.json` */
export interface RecruitData {
  customPool: string[];
  kinds: RecruitKindInfo[];
  banners: RecruitBanner[];
}

/** RecruitType du jeu → type documenté (les groupes de référence des taux). */
const KIND_OF_TYPE: Record<string, RecruitKind> = {
  CUSTOM: 'custom',
  PICKUP: 'pickup',
  DEMIURGE: 'premium',
  SEASONAL: 'limited',
  OUTER_FES: 'limited',
  EQUIPMENT_SELECTION: 'equipment',
};

/** RecruitType → kind d'apparition bannière (persos limited). */
const BANNER_KIND: Record<string, RecruitBanner['kind']> = {
  SEASONAL: 'seasonal',
  OUTER_FES: 'fes',
  SEASONAL_SELECTION: 'seasonal-selection',
  OUTER_FES_SELECTION: 'fes-selection',
};

/** Types connus qui ne donnent PAS de bannière de héros limité, écartés exprès. */
const NOT_LIMITED_TYPES = new Set([
  'NORMAL',
  'SELECTION',
  'PICKUP',
  'DEMIURGE',
  'CUSTOM',
  'EQUIPMENT_SELECTION',
  'ELEMENTAL',
]);

/** Kind de bannière limitée d'un `RecruitType`, `undefined` s'il est écarté exprès. Lève sur un type neuf. */
export function bannerKindOf(type: string): RecruitBanner['kind'] | undefined {
  const kind = BANNER_KIND[type];
  if (!kind && !NOT_LIMITED_TYPES.has(type))
    throw new Error(
      `recruit : genre de bannière inconnu « ${type} ». Le jeu en a ajouté un, rien n'est publié et ` +
        'les données en ligne ne bougent pas. À faire : demander à la coordination de le faire ranger dans ' +
        'datagen/generators/recruit.ts (BANNER_KIND si ce sont des héros limités, NOT_LIMITED_TYPES sinon).',
    );
  return kind;
}

/** `2026-07-14  00:00:00` → `2026-07-14`. */
export const isoDate = (raw: string): string => (raw ?? '').trim().slice(0, 10);

/** Une fenêtre de recrutement, lue telle que `RecruitGroupTemplet` la porte. */
export interface RecruitWindow {
  characterId: string;
  /** Le `RecruitType` brut, en minuscules (`pickup`, `seasonal`, `outer_fes`…). */
  type: string;
  /** `isoDate` des colonnes du jeu — `0` quand la table ne date pas le groupe. */
  start: string;
  end: string;
  /** Le perso n'est pas dans `knownChars`. */
  unknown?: true;
}

/**
 * TOUTES les fenêtres à vedette de la table, quel que soit leur type — PURE.
 * C'est la lecture de l'onglet « Bannières » de quick, pas celle de
 * `recruit.json#banners` (les seuls limités, par `BANNER_KIND`, archive
 * comprise) : ici un PICKUP sort aussi, et rien n'est recollé d'une archive.
 *
 * Rien n'est levé, c'est un écran et pas le build : un `PickupID` inconnu de
 * `knownChars` est rendu, marqué `unknown`, et une date que la table ne porte
 * pas reste telle qu'`isoDate` la rend (`0` : les DEMIURGE n'en ont aucune, les
 * SEASONAL_SELECTION pas de fin) — à l'appelant d'écarter ce qu'il ne sait pas
 * comparer. Un groupe ELEMENTAL porte ses cinq vedettes dans UNE cellule,
 * séparées par des virgules : une fenêtre par perso.
 *
 * Triées par début, puis par perso.
 */
export function recruitWindows(groups: Row[], knownChars: ReadonlySet<string>): RecruitWindow[] {
  const windows: RecruitWindow[] = [];
  for (const g of groups) {
    for (const characterId of splitCsv(g.PickupID)) {
      if (characterId === '0') continue;
      windows.push({
        characterId,
        type: (g.RecruitType ?? '').toLowerCase(),
        start: isoDate(g.StartDate),
        end: isoDate(g.EndDate),
        ...(knownChars.has(characterId) ? {} : { unknown: true as const }),
      });
    }
  }
  return windows.sort(
    (a, b) => a.start.localeCompare(b.start) || a.characterId.localeCompare(b.characterId),
  );
}

/** `data/curated/recruit-banners.json` — mémoire des purges de tables. */
interface RecruitBannersCurated {
  /** Bannières disparues des tables, réinjectées dans `banners`. */
  banners?: RecruitBanner[];
  /** Disparitions assumées SANS réinjection (ex. date corrigée en table). */
  dropped?: Array<Pick<RecruitBanner, 'characterId' | 'start'>>;
}

const ARCHIVE_PATH = 'data/curated/recruit-banners.json';
const bannerKey = (b: { characterId: string; start: string }): string =>
  `${b.characterId} @ ${b.start}`;

/**
 * Réinjecte l'archive curée dans `banners` (in place), puis vérifie qu'aucune
 * bannière du `recruit.json` déjà promu n'a disparu du résultat : les tables
 * du jeu sont périodiquement purgées, et une purge non archivée serait une
 * perte d'historique silencieuse (release/rerun des limited). Résolution au
 * choix du réviseur : archiver l'entrée dans `banners` de l'archive, ou
 * l'assumer dans `dropped` (fausse donnée corrigée côté jeu).
 */
function mergeArchivedBanners(banners: RecruitBanner[], knownChars: Set<string>): void {
  const archive = readCuratedJson<RecruitBannersCurated>(ARCHIVE_PATH);
  const validKinds = new Set<string>(Object.values(BANNER_KIND));
  const fromTables = new Set(banners.map(bannerKey));
  for (const b of archive?.banners ?? []) {
    if (!knownChars.has(b.characterId)) {
      throw new Error(`recruit : archive — characterId inconnu « ${b.characterId} »`);
    }
    if (!validKinds.has(b.kind)) {
      throw new Error(`recruit : archive — kind inconnu « ${b.kind} » (${bannerKey(b)})`);
    }
    if (fromTables.has(bannerKey(b))) {
      throw new Error(
        `recruit : archive — ${bannerKey(b)} est revenu dans les tables, retirer l'entrée`,
      );
    }
    banners.push({ characterId: b.characterId, kind: b.kind, start: b.start, end: b.end });
  }

  // Garde anti-purge. Lecture volontairement optionnelle (premier build : pas
  // encore de generated) — readCuratedJson rend exactement ce contrat.
  const previous = readCuratedJson<RecruitData>('data/generated/recruit.json');
  const dropped = new Set((archive?.dropped ?? []).map(bannerKey));
  const current = new Set(banners.map(bannerKey));
  const lost = (previous?.banners ?? []).filter(
    (b) => !current.has(bannerKey(b)) && !dropped.has(bannerKey(b)),
  );
  if (lost.length) {
    throw new Error(
      `recruit : bannières purgées des tables — archiver (ou assumer via dropped) dans ${ARCHIVE_PATH} : ${lost
        .map(bannerKey)
        .join(', ')}`,
    );
  }
}

function buildCustomPool(groups: Row[], gradeRecipes: Row[]): string[] {
  const customGroups = new Set(groups.filter((g) => g.RecruitType === 'CUSTOM').map((g) => g.ID));
  if (customGroups.size === 0) {
    throw new Error('recruit : aucun groupe CUSTOM dans RecruitGroupTemplet');
  }
  const gradeGroups = new Set(
    gradeRecipes
      .filter((r) => customGroups.has(r.GroupID) && r.RecipeType === 'CHARACTER')
      .map((r) => r.ID),
  );
  const pool = new Set(
    loadTable('RecruitRecipeTemplet')
      .filter((r) => gradeGroups.has(r.GradeGroupID))
      .map((r) => r.CharacterID),
  );
  return [...pool].sort((a, b) => a.localeCompare(b));
}

/**
 * Palier VEDETTE d'une bannière : le `Grade` 4 (`RG_GRADE_4`) — il n'est pas
 * du pool hors focus. Le titre ne le dit pas : `_TITLE_05` (« pickup ») sur
 * les bannières à vedette imposée, `_TITLE_03` sur le Custom, dont les 3
 * vedettes sont choisies par le joueur.
 */
const FEATURED_GRADE = 4;
/** Titre du palier pickup — vedette quand il est porté, cf. `featuredTierOf`. */
const PICKUP_TITLE = 'SYS_RECRUIT_RATEINFO_TITLE_05';

const isFeatured = (grade: Row): boolean =>
  grade.RecipeType === 'CHARACTER' && num(grade.Grade) === FEATURED_GRADE;

/**
 * Le palier vedette d'un groupe de RÉFÉRENCE de persos — exactement un, au
 * `Grade` 4, et aucune ligne pickup ailleurs : sans quoi la garantie et le
 * pool hors focus se liraient de travers, on jette. Les vieux pickups (palier
 * `_TITLE_05` au `Grade` 0) ne sont jamais des groupes de référence.
 */
export function featuredTierOf(gradeRecipes: Row[], groupId: string): Row {
  const rows = gradeRecipes.filter((r) => r.GroupID === groupId && r.RecipeType === 'CHARACTER');
  const featured = rows.filter(isFeatured);
  if (featured.length !== 1) {
    throw new Error(
      `recruit : groupe ${groupId} — ${featured.length || 'aucun'} palier(s) vedette au Grade ${FEATURED_GRADE}, il en faut un`,
    );
  }
  const stray = rows.find((r) => r.Title === PICKUP_TITLE && !isFeatured(r));
  if (stray) {
    throw new Error(
      `recruit : groupe ${groupId} — palier pickup ${stray.ID} au Grade ${stray.Grade}, pas au Grade ${FEATURED_GRADE}`,
    );
  }
  return featured[0];
}

/** Persos d'un palier (`RecruitRecipeTemplet`), triés. */
export function tierCharacters(recipes: Row[], tier: Row): string[] {
  return recipes
    .filter((r) => r.GradeGroupID === tier.ID)
    .map((r) => r.CharacterID)
    .sort((a, b) => a.localeCompare(b));
}

/** Garantie d'un groupe (`UsePity`) — `undefined` quand il n'en a pas. */
export function pityOf(group: Row): RecruitPity | undefined {
  if (group.UsePity !== 'True') return undefined;
  const every = num(group.MaxPityRecruitCount);
  // Garantie active sans compteur : table cassée, pas « garantie à 0 tirage ».
  if (!(every > 0))
    throw new Error(
      `recruit : groupe ${group.ID} — UsePity sans MaxPityRecruitCount (${group.MaxPityRecruitCount}).`,
    );
  const max = num(group.MaxPityCount);
  return { every, max: max > 0 ? max : null };
}

/**
 * Pool hors focus d'un groupe : ses paliers CHARACTER sauf la vedette, chacun
 * avec ses persos (`RecruitRecipeTemplet`). La rareté d'un palier est le
 * `BasicStar` de ses lignes — un palier qui en mélange deux, ou deux paliers
 * de même rareté, ne se lisent plus « un pool par rareté » : on jette.
 */
export function poolOf(gradeRecipes: Row[], recipes: Row[], groupId: string): RecruitPoolTier[] {
  const tiers: RecruitPoolTier[] = [];
  for (const grade of gradeRecipes) {
    if (grade.GroupID !== groupId || grade.RecipeType !== 'CHARACTER') continue;
    if (isFeatured(grade)) continue;
    const rows = recipes
      .filter((r) => r.GradeGroupID === grade.ID)
      .sort((a, b) => a.CharacterID.localeCompare(b.CharacterID));
    const stars = [...new Set(rows.map((r) => num(r.BasicStar)))];
    const rarity = stars[0];
    if (stars.length !== 1 || (rarity !== 1 && rarity !== 2 && rarity !== 3)) {
      throw new Error(
        `recruit : palier ${grade.ID} (groupe ${groupId}) — rareté illisible (BasicStar : ${stars.join(', ') || 'aucune ligne'})`,
      );
    }
    if (tiers.some((t) => t.rarity === rarity)) {
      throw new Error(`recruit : groupe ${groupId} — deux paliers hors focus de rareté ${rarity}`);
    }
    const characterIds = rows.map((r) => r.CharacterID);
    if (new Set(characterIds).size !== characterIds.length) {
      throw new Error(`recruit : palier ${grade.ID} (groupe ${groupId}) — perso en double`);
    }
    const uniform = new Set(rows.map((r) => num(r.Rate))).size === 1;
    tiers.push({
      rarity,
      characterIds,
      ...(uniform
        ? {}
        : { weights: Object.fromEntries(rows.map((r) => [r.CharacterID, num(r.Rate)])) }),
    });
  }
  return tiers.sort((a, b) => b.rarity - a.rarity);
}

/** Options de `ratesOf` — au-delà de deux, les positionnels deviennent illisibles. */
export interface RatesOptions {
  /**
   * Quelles lignes du groupe forment les paliers — un groupe en porte d'autres
   * (ASSET…) qui ne sont pas des taux et fausseraient la somme. Les bannières
   * de persos tirent des recettes CHARACTER, la Dimensional Supply des ITEM.
   */
  recipeType?: 'CHARACTER' | 'ITEM';
  /** `RecruitItemRecipeTemplet` — sans elle, aucun détail de lot n'est produit. */
  itemRecipes?: Row[];
  /** L'item est-il une pièce d'ÉQUIPEMENT (`IT_EQUIP`) ? */
  isEquip?: (itemId: string) => boolean;
}

/**
 * Détail des lots d'un palier — `undefined` dès qu'une ligne est de
 * l'ÉQUIPEMENT : le palier rend alors « une pièce », pas un lot nommé, et ses
 * 154 lignes sont le catalogue d'équipement au complet.
 *
 * Le taux d'un lot est sa part du palier : `Rate / ΣRate × percent`. Vérifié
 * contre les taux publiés par l'éditeur (Reload Cartridge x10 : 3/26 × 8 % =
 * 0,9231 %).
 */
function dropsOf(
  gradeId: string,
  percent: number,
  { itemRecipes, isEquip }: RatesOptions,
): RecruitDrop[] | undefined {
  if (!itemRecipes || !isEquip) return undefined;
  const rows = itemRecipes.filter((r) => r.GradeGroupID === gradeId);
  if (!rows.length || rows.some((r) => isEquip(r.ItemID))) return undefined;
  const total = rows.reduce((s, r) => s + num(r.Rate), 0);
  if (!total) return undefined;
  return rows.map((r) => ({
    itemId: r.ItemID,
    count: num(r.Count) || 1,
    percent: Math.round((num(r.Rate) / total) * percent * 10000) / 10000,
  }));
}

/** Taux d'un groupe : poids normalisés en % (2 décimales). */
export function ratesOf(
  gradeRecipes: Row[],
  groupId: string,
  tsys: Map<string, LangDict>,
  opts: RatesOptions = {},
): RecruitRate[] {
  const recipeType = opts.recipeType ?? 'CHARACTER';
  const rows = gradeRecipes.filter((r) => r.GroupID === groupId && r.RecipeType === recipeType);
  const totalNormal = rows.reduce((s, r) => s + num(r.NormalRate), 0);
  const totalConfirm = rows.reduce((s, r) => s + num(r.ConfirmRate), 0);
  if (!rows.length || !totalNormal) {
    throw new Error(`recruit : groupe ${groupId} sans recette ${recipeType} exploitable`);
  }
  const pct = (v: number, total: number) => (total ? Math.round((v / total) * 10000) / 100 : 0);
  return rows.map((r) => {
    const percent = pct(num(r.NormalRate), totalNormal);
    const drops = dropsOf(r.ID, percent, opts);
    return {
      titleKey: r.Title,
      title: resolveText(tsys, r.Title),
      percent,
      confirmPercent: pct(num(r.ConfirmRate), totalConfirm),
      ...(isFeatured(r) ? { featured: true as const } : {}),
      ...(drops ? { drops } : {}),
    };
  });
}

/**
 * Ticket d'un groupe → id du catalogue (item ou clé SYS_ASSET_*).
 * `column` vaut `RecruitTicketID` (ticket payant) ou `RecruitTicketID_FREE`
 * (variante event, sans mileage) — les deux portent le même RTT.
 */
function ticketIdOf(
  group: Row,
  column: 'RecruitTicketID' | 'RecruitTicketID_FREE',
): string | undefined {
  const id = group[column];
  if (!id || id === '0') return undefined;
  if (group.RecruitTicketType === 'RTT_ASSET') {
    // Même source de vérité que le glossaire `assetTypes` (goods.ts) : l'enum
    // ASSET_TYPE du dump ne vit dans aucune table. On la relit ici.
    return assetKeyOf(id);
  }
  return id;
}

// Empreinte mtime de dump.cs : un re-dump (nouvelle version du jeu, process
// admin long-running) doit invalider l'enum, comme partout (modèle
// `curatedKeyCache`).
let assetEnum: { data: Map<string, string>; stamp: string } | undefined;
/** Id numérique de monnaie → clé `SYS_ASSET_*` (via l'enum dumpée). */
function assetKeyOf(id: string): string {
  const stamp = fileStamp(DUMP_PATH);
  if (!assetEnum || assetEnum.stamp !== stamp) {
    assetEnum = { data: assetTypeKeys(), stamp };
  }
  const key = assetEnum.data.get(id);
  if (!key) throw new Error(`recruit : ASSET_TYPE inconnu dans la dump — id ${id}`);
  return key;
}

/**
 * Type de bannière → `ProductTemplet.ProductBuyType` de ses produits de
 * mileage (R-101 : la famille se lit sur le produit, pas sur la présence du
 * héros dans une bannière limited). `limited` : les Outer Fes, seuls limited à
 * avoir un produit de mileage en 1.11.802.
 */
export const MILEAGE_BUY_TYPE: Record<RecruitKind, string> = {
  custom: 'PBT_CUSTOM_PICKUP_MILEAGE',
  pickup: 'PBT_MILEAGE',
  premium: 'PBT_DEMIURGE_MILEAGE',
  limited: 'PBT_OUTER_FES_MILEAGE',
  equipment: 'PBT_EQUIP_MILEAGE',
};

/**
 * Cœur pur : coût mileage (`PriceValue`) par type de bannière. Chaque type
 * doit avoir au moins un produit et un seul tarif : aucun produit ou tarifs
 * divergents → lève (jamais de 0 ni de mode silencieux).
 */
export function mileageCostsOf(products: Row[]): Record<RecruitKind, number> {
  const out = {} as Record<RecruitKind, number>;
  for (const [kind, buyType] of Object.entries(MILEAGE_BUY_TYPE) as [RecruitKind, string][]) {
    const prices = products
      .filter((r) => r.ProductBuyType === buyType)
      .map((r) => num(r.PriceValue));
    if (!prices.length)
      throw new Error(`recruit : aucun produit de mileage ${buyType} (type « ${kind} »).`);
    const price = singleValue(prices, `recruit : tarif de mileage ${buyType}`);
    if (!(price > 0)) throw new Error(`recruit : tarif de mileage ${buyType} nul.`);
    out[kind] = price;
  }
  return out;
}

export function buildRecruit(): RecruitData {
  const tsys = loadTextIndex('TextSystem');
  const groups = loadTable('RecruitGroupTemplet');
  const gradeRecipes = loadTable('RecruitGradeRecipeTemplet');
  const knownChars = new Set(loadTable('CharacterTemplet').map((c) => c.ID));
  const recipes = loadTable('RecruitRecipeTemplet');
  const itemRecipes = loadTable('RecruitItemRecipeTemplet');
  // `IT_EQUIP` separe la piece d'equipement du lot nomme : c'est la seule chose
  // qui les distingue, ItemTemplet portant les deux.
  const equipIds = new Set(
    loadTable('ItemTemplet')
      .filter((r) => r.ItemType === 'IT_EQUIP')
      .map((r) => r.ID),
  );
  const isEquip = (itemId: string): boolean => equipIds.has(itemId);

  // --- pool custom ------------------------------------------------------------
  const customPool = buildCustomPool(groups, gradeRecipes);
  const unknownPool = customPool.filter((id) => !knownChars.has(id));
  if (unknownPool.length) {
    throw new Error(
      `recruit : CharacterID inconnus dans le pool custom — ${unknownPool.join(', ')}`,
    );
  }

  // --- apparitions bannière (limited) -----------------------------------------
  const banners: RecruitBanner[] = [];
  for (const g of groups) {
    const kind = bannerKindOf(g.RecruitType);
    if (!kind) continue;
    const characterId = g.PickupID;
    if (!characterId || characterId === '0') continue;
    if (!knownChars.has(characterId)) {
      throw new Error(
        `recruit : PickupID inconnu « ${characterId} » (groupe ${g.ID}, ${g.RecruitType})`,
      );
    }
    banners.push({ characterId, kind, start: isoDate(g.StartDate), end: isoDate(g.EndDate) });
  }
  mergeArchivedBanners(banners, knownChars);
  banners.sort(
    (a, b) => a.start.localeCompare(b.start) || a.characterId.localeCompare(b.characterId),
  );

  // --- coût mileage par famille ------------------------------------------------
  const mileageCosts = mileageCostsOf(loadTable('ProductTemplet'));
  const mileageOf = (kind: RecruitKind): number => mileageCosts[kind];

  // --- fiche par type de bannière ----------------------------------------------
  // Le groupe le PLUS RÉCENT (StartDate) du type fait référence — les taux et
  // prix sont identiques d'une édition à l'autre, mais si l'éditeur les change,
  // c'est la dernière édition qui fait foi.
  const kinds: RecruitKindInfo[] = [];
  for (const kind of ['custom', 'pickup', 'premium', 'limited', 'equipment'] as const) {
    const candidates = groups
      .filter((g) => KIND_OF_TYPE[g.RecruitType] === kind)
      .sort((a, b) => (a.StartDate ?? '').localeCompare(b.StartDate ?? ''));
    const ref = candidates[candidates.length - 1];
    if (!ref) throw new Error(`recruit : aucun groupe pour le type « ${kind} »`);
    const featured = kind === 'equipment' ? undefined : featuredTierOf(gradeRecipes, ref.ID);
    const pool = kind === 'equipment' ? undefined : poolOf(gradeRecipes, recipes, ref.ID);
    const selectable =
      kind === 'custom' && featured ? tierCharacters(recipes, featured) : undefined;
    if (selectable && !selectable.length) {
      throw new Error(`recruit : groupe ${ref.ID} — palier vedette du Custom sans perso`);
    }
    const unknownInPool = [
      ...(pool ?? []).flatMap((t) => t.characterIds),
      ...(selectable ?? []),
    ].filter((id) => !knownChars.has(id));
    if (unknownInPool.length) {
      throw new Error(
        `recruit : CharacterID inconnus dans le pool « ${kind} » (groupe ${ref.ID}) — ${unknownInPool.join(', ')}`,
      );
    }
    const pity = pityOf(ref);
    kinds.push({
      kind,
      groupId: ref.ID,
      rates: ratesOf(gradeRecipes, ref.ID, tsys, {
        recipeType: kind === 'equipment' ? 'ITEM' : 'CHARACTER',
        itemRecipes,
        isEquip,
      }),
      ...(pool ? { pool } : {}),
      ...(selectable ? { selectable } : {}),
      ...(pity ? { pity } : {}),
      price1: num(ref.Price_1),
      price10: num(ref.Price_10),
      ...(ticketIdOf(ref, 'RecruitTicketID')
        ? { ticketId: ticketIdOf(ref, 'RecruitTicketID') }
        : {}),
      ...(ticketIdOf(ref, 'RecruitTicketID_FREE')
        ? { eventTicketId: ticketIdOf(ref, 'RecruitTicketID_FREE') }
        : {}),
      ticketCost: num(ref.RecruitTicketValue) || 1,
      freeCount: num(ref.FreeCount),
      ...(ref.BannerImageName && ref.BannerImageName !== '0'
        ? { bannerImage: ref.BannerImageName }
        : {}),
      mileageCost: mileageOf(kind),
    });
  }

  return { customPool, kinds, banners };
}

// Exécution directe.
if (isMain(import.meta.url)) {
  console.log(JSON.stringify(buildRecruit(), null, 2));
}
