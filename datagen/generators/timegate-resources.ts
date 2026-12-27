/**
 * Générateur — RESSOURCES TIMEGATÉES (`timegate-resources.json`).
 *
 * Sert le guide « Weekly & Monthly Reference Tables » : pour un panel curé de
 * ressources (manuels, transistones, poussière/mémoire, glunite, engrenage de
 * singularité, limit break), combien on en récolte par semaine / par mois et
 * DEPUIS OÙ.
 *
 * Chaque source est classée selon SA DÉRIVABILITÉ (règle Sevih : dérivable →
 * on dérive, sinon → on cure) :
 *
 *  • SHOPS (dérivés de `ProductTemplet`) — tout shop permanent « à monnaie »
 *    qui vend l'item avec un reset RÉCURRENT (daily/weekly/monthly) et dont le
 *    produit est COURANT (même ancre `asOf` déterministe que `shop-priorities`,
 *    réutilisée telle quelle). La quantité = `MaxBuyCount` × `ProductGoodsValue`
 *    × période : elle se corrige toute seule quand le jeu rebrasse un shop (le
 *    Guild Shop l'a fait le 2024-12-03). La dérivation trouve MÊME des shops que
 *    la hand-list avait ratés (Tower Coin, Real-Time Arena, Remains).
 *
 *  • SINGULARITÉ (dérivées des tables de récompense, `singularitySources`) —
 *    rang (somme des 34 paliers E → EX+++ de la saison la plus récente),
 *    récompense quotidienne × jours de saison, classement quotidien (plage
 *    min–max des tranches × jours de saison), missions hebdomadaires
 *    (`MCT_SINGULARITY_WEEKLY*`). Elles suivent seules un ajout de rang ou un
 *    rebrassage des récompenses (patch 1.4.22 : EX à EX+++).
 *
 *  • RÉCOMPENSES RÉGULIÈRES (dérivées, `regularSources`) — échange de points
 *    d'Extermination, jeu hebdo en arène, missions hebdo, atelier de Kate
 *    (recette × limite de sa catégorie).
 *
 *  • CURÉ (`data/curated/timegate-resources.json`) — la seule source dont la
 *    quantité N'EST PAS dans la donnée, car c'est une estimation joueur bâtie
 *    sur un taux de drop : les drops d'Infiltration Floor 3.
 *
 * Le panel d'items ET leur regroupement en onglets sont eux aussi curés (choix
 * éditorial « quelles ressources comptent »). Le générateur ne fait que : (1)
 * dériver les lignes de shop par item, (2) fusionner les lignes non-shop curées,
 * (3) dériver les lignes de Singularité et du check-in normal, (4) calculer les totaux (mensuel
 * global = mensuel + hebdo sur 30 jours, `grandMonthlyOf`).
 */
import type { LangDict } from '../lib/lang';
import { isMain } from '../lib/is-main';
import { groupBy, indexBy, loadTable, num, splitCsv, type Row } from '../lib/tables';
import { readCuratedJson } from '../lib/json';
import { readRewardRow } from './encounters';
import { buildItemCatalog, type CatalogEntry } from './item-catalog';
import {
  computeAsOf,
  isCurrent,
  PERIOD,
  buildGearIcons,
  type Gear,
  type ShopPeriod,
} from './shop-priorities';

/**
 * Shops retenus comme sources timegatées régulières. UN SHOP = UN ONGLET
 * d'échange RÉEL du jeu (`ProductCategory` → `ShopTabType` de
 * `ProductShopTabGroupTemplet`), PAS une monnaie : un même onglet peut mélanger
 * plusieurs `ProductBuyType`. Cas décisif : l'onglet **Arena** (`PC_PVP`) vend à
 * la fois en points d'arène (`PBT_PVP`, hebdo) ET en points d'arène temps réel
 * (`PBT_PVP_REAL`, mensuel) — grouper par monnaie le scindait en deux faux shops.
 *
 * On EXCLUT sciemment les catégories SANS onglet d'échange (`PC_TOWER`/Automaton
 * Coin, `PC_REMAINS`) : ce ne sont pas des shops d'échange listables, et on
 * curée à la main ne les listait pas (décision Sevih 19/07). Le Guild Shop est
 * gardé bien qu'il ait son propre écran (hall de guilde) — vrai shop, listé par
 * plus. Ordre = ordre d'affichage. Résultat = les 7 shops canoniques.
 */
const SHOPS: { key: string; buyTypes: string[] }[] = [
  { key: 'general', buyTypes: ['PBT_GOLD'] },
  { key: 'guild', buyTypes: ['PBT_GUILD_COIN'] },
  { key: 'arena', buyTypes: ['PBT_PVP', 'PBT_PVP_REAL'] },
  { key: 'stars', buyTypes: ['PBT_MEMORY_STAR'] },
  { key: 'survey', buyTypes: ['PBT_RESEARCH'] },
  { key: 'worldboss', buyTypes: ['PBT_WORLD_BOSS_COIN'] },
  { key: 'joint', buyTypes: ['PBT_EVENT_BOSS_COIN'] },
];

/** Type de source dérivée d'un shop → badge du guide. */
const shopBadge = (key: string): SourceType => (key === 'guild' ? 'guild' : 'shop');

/**
 * Type de badge des sources NON-SHOP (curées et Singularité dérivée), par clé
 * de source. `craft` = atelier de Kate ; tout le reste (drops, missions,
 * singularité, points) = `mission`. Une clé curée absente ici jette au build
 * (source curée non déclarée).
 */
const NON_SHOP_BADGE: Record<string, SourceType> = {
  'irregular-infiltration-floor-3': 'mission',
  'irregular-extermination-points': 'mission',
  'arena-weekly-play': 'mission',
  'weekly-mission': 'mission',
  'singularity-rank': 'mission',
  'singularity-weekly-mission': 'mission',
  'singularity-daily-run': 'mission',
  'singularity-daily-ranking': 'mission',
  'kates-workshop': 'craft',
  checkin: 'mission',
};

/** Le check-in normal, DÉRIVÉ (`checkinSources`) : même interdit dans le curé. */
const CHECKIN_KEY = 'checkin';

/** L'atelier de Kate, dérivé des recettes (`regularSources`). */
const KATE_KEY = 'kates-workshop';

/** Sources dérivées par `regularSources` : interdites dans le curé, comptées deux fois sinon. */
const REGULAR_KEYS = [
  'irregular-extermination-points',
  'arena-weekly-play',
  'weekly-mission',
  KATE_KEY,
];

/** Un mois vaut 30 jours PARTOUT (décision de sevih, 15/10/2026). */
const MONTH_DAYS = 30;

/**
 * Sources de Singularité DÉRIVÉES des tables (`singularitySources`), dans
 * l'ordre d'affichage. Une de ces clés dans le curé jette au build : elle y
 * serait comptée deux fois.
 */
const SINGULARITY_KEYS = [
  'singularity-rank',
  'singularity-weekly-mission',
  'singularity-daily-run',
  'singularity-daily-ranking',
] as const;
type SingularityKey = (typeof SINGULARITY_KEYS)[number];

/** Catégories de `MissionTaskTemplet` des missions hebdomadaires de Singularité. */
const SINGULARITY_WEEKLY_MISSIONS = new Set([
  'MCT_SINGULARITY_WEEKLY',
  'MCT_SINGULARITY_WEEKLY_COMPLETE',
]);

/** Ordre d'affichage des types de source (mission → guild → shop → craft). */
const SOURCE_TYPE_ORDER: Record<SourceType, number> = {
  mission: 0,
  guild: 1,
  shop: 2,
  craft: 3,
};

export type SourceType = 'mission' | 'guild' | 'shop' | 'craft';

/** Une source d'un item, dérivée (shop) ou curée (non-shop). */
export interface TimegateSource {
  /** Clé de source : clé de shop (`guild`…) ou clé curée (`kates-workshop`…). */
  sourceKey: string;
  /**
   * Origine (shop dérivé, tables de récompense de Singularité et du check-in, éditorial curé)
   * — utile au diagnostic ; le badge, lui, vient de `type`.
   */
  origin: 'shop' | 'reward' | 'cured';
  /** Type de badge (ordre + couleur). */
  type: SourceType;
  /** Quantité hebdomadaire (absente si mensuelle ou plage). */
  weekly?: number;
  /** Quantité mensuelle (absente si hebdomadaire ou plage). */
  monthly?: number;
  /** Plage hebdomadaire estimée (ex. ranking : 20–240) — hors totaux, inchangé. */
  weeklyRange?: [number, number];
  /** Item de coût (craft : ex. 30 Blue Stardust → 1 Purple). */
  costItem?: { id: string; name: LangDict; icon: string; grade: string };
  /** Quantité de l'item de coût. */
  costAmount?: number;
}

/**
 * Total d'un mois, l'hebdo compris (`MONTH_DAYS`), comme dans le guide Ether Income : l'hebdo passe au mois par
 * × 30 / 7, plus par 4 semaines.
 */
export const grandMonthlyOf = (t: { weekly: number; monthly: number }): number =>
  t.monthly + Math.round((t.weekly * MONTH_DAYS) / 7);

export interface TimegateItem {
  id: string;
  name: LangDict;
  icon: string;
  iconKind: 'item' | 'equipment';
  grade: string;
  sources: TimegateSource[];
  totals: { weekly: number; monthly: number; grandMonthly: number };
}

export interface TimegateTab {
  key: string;
  items: TimegateItem[];
}

export interface TimegateResourcesData {
  /** Ancre temporelle déterministe (partagée avec shop-priorities). */
  asOf: string;
  tabs: TimegateTab[];
}

/** Overlay curé : panel d'items par onglet + sources non-shop par item. */
interface TimegateCurated {
  tabs: { key: string; items: string[] }[];
  nonShopSources: Record<string, CuratedSource[]>;
}
interface CuratedSource {
  source: string;
  weekly?: number;
  monthly?: number;
  weeklyRange?: [number, number];
}

const gradeOf = (e: CatalogEntry | undefined): string => e?.grade ?? 'normal';

/** Icône + namespace + grade d'un item cible (catalogue puis équipement). */
function itemIcon(
  id: string,
  catalog: Record<string, CatalogEntry>,
  gearIcons: Map<string, { icon: string; grade: string }>,
): { name: LangDict; icon: string; iconKind: 'item' | 'equipment'; grade: string } {
  const c = catalog[id];
  if (c) return { name: c.name, icon: c.icon, iconKind: 'item', grade: gradeOf(c) };
  const g = gearIcons.get(id);
  if (g) throw new Error(`timegate : item ${id} est un équipement sans nom au catalogue`);
  throw new Error(`timegate : item ${id} introuvable au catalogue`);
}

/**
 * UNE source de shop par shop qui vend l'item (jamais deux lignes du même shop).
 * Un shop peut mêler plusieurs monnaies/périodes : on garde par période le
 * plafond le plus élevé, puis on fond hebdo + mensuel sur UNE ligne (les deux
 * colonnes de la table les portent). Le daily est ramené en hebdo (×7).
 * Les quantités sont des UNITÉS d'item : `MaxBuyCount` achats × `ProductGoodsValue`
 * unités par achat — un pack de 5 compte 5. Valeur vide ou à 0 → 1 : le jeu ne
 * vend pas zéro item (des lignes PGT_ITEM sans valeur existent).
 */
export function shopSourcesFor(
  itemId: string,
  byShop: Map<string, Row[]>,
  asOf: string,
  maxYear: number,
): TimegateSource[] {
  const out: TimegateSource[] = [];
  for (const { key } of SHOPS) {
    const rows = byShop.get(key) ?? [];
    const best = new Map<ShopPeriod, number>();
    for (const r of rows) {
      if (r.ProductGoodsID !== itemId || r.ProductGoodsType !== 'PGT_ITEM') continue;
      if (!isCurrent(r, asOf, maxYear)) continue;
      const period = PERIOD[r.ProductResetType ?? ''];
      if (!period || period === 'one-time') continue; // récurrent seulement
      const c = num(r.MaxBuyCount) * (num(r.ProductGoodsValue) || 1);
      if (c > (best.get(period) ?? 0)) best.set(period, c);
    }
    if (!best.size) continue;
    const weekly = (best.get('weekly') ?? 0) + (best.get('daily') ?? 0) * 7;
    const monthly = best.get('monthly') ?? 0;
    const src: TimegateSource = { sourceKey: key, origin: 'shop', type: shopBadge(key) };
    if (weekly) src.weekly = weekly;
    if (monthly) src.monthly = monthly;
    out.push(src);
  }
  return out;
}

/** Tables lues par `singularitySources` (lignes brutes de `.gamedata/parsed`). */
export interface SingularityTables {
  /** `SingularityTemplet` : une ligne par saison. */
  seasons: Row[];
  /** `SingularityGradeTemplet` : les rangs de chaque saison (`SingularityID`). */
  grades: Row[];
  /** `SingularityRankingTemplet` : les tranches de classement de chaque saison. */
  rankings: Row[];
  /** `MissionTaskTemplet` (seules les catégories `MCT_SINGULARITY_WEEKLY*` comptent). */
  missionTasks: Row[];
  /** `RewardTemplet` indexé par `ID`. */
  rewardById: Map<string, Row>;
  /** `RewardGroupTemplet` groupé par `GroupID`. */
  rewardGroups: Map<string, Row[]>;
}

/**
 * Sources de Singularité par item, dérivées des tables de récompense
 * (`RewardTemplet` → `StaticGroupID` → `RewardGroupTemplet`, lu par
 * `readRewardRow` d'encounters). Saison retenue : la plus récente
 * (`SingularityTemplet.ID` maximal) ; une saison = `SingularityPeriodDate`
 * jours (5, Mer→Dim).
 *
 *  • `singularity-rank` : somme des récompenses de TOUS les rangs de la saison
 *    (E → EX+++), touchées une fois par saison donc par semaine ;
 *  • `singularity-daily-run` : `SingularityDailyRewardID` × jours de saison — la
 *    récompense reste quotidienne (un run par jour) même sans limite d'entrées
 *    (`SingularityDailyEntryCount` ignoré : la limite est levée côté serveur) ;
 *  • `singularity-daily-ranking` : plage [min, max] des tranches de classement
 *    (une tranche sans l'item compte 0) × jours de saison, hors totaux ;
 *  • `singularity-weekly-mission` : somme des missions `MCT_SINGULARITY_WEEKLY*`.
 *
 * Seuls les items comptent : or (`CreditMin`), cristaux et objet-boîte
 * d'affichage (`GroupItemID`, ignoré par le client quand des `StaticGroupID`
 * existent) sont écartés. Jette sur une table vide, un `RewardID` introuvable ou
 * un butin que la table ne sait pas dire (tirage aléatoire, quantité variable).
 */
export function singularitySources(t: SingularityTables): Map<string, TimegateSource[]> {
  if (!t.seasons.length) throw new Error('timegate : SingularityTemplet vide');
  const season = t.seasons.reduce((a, b) => (num(b.ID) > num(a.ID) ? b : a));
  const sid = season.ID;
  const days = num(season.SingularityPeriodDate);
  if (days <= 0)
    throw new Error(`timegate : saison de Singularité ${sid} sans SingularityPeriodDate`);

  /** Items d'un `RewardID` → quantité (garantie, fixe). */
  const itemsOf = (rewardId: string | undefined, what: string): Map<string, number> => {
    const row = rewardId ? t.rewardById.get(rewardId) : undefined;
    if (!row) throw new Error(`timegate : RewardID ${rewardId ?? '(vide)'} introuvable (${what})`);
    const out = new Map<string, number>();
    for (const e of readRewardRow(row, t.rewardGroups).table.entries ?? []) {
      if (e.kind !== 'item') continue;
      if (e.random || e.min !== e.max)
        throw new Error(
          `timegate : RewardID ${rewardId} (${what}) donne ${e.id} en tirage ou en quantité variable`,
        );
      out.set(e.id, (out.get(e.id) ?? 0) + e.max);
    }
    return out;
  };
  const addInto = (into: Map<string, number>, from: Map<string, number>, factor = 1) => {
    for (const [id, n] of from) into.set(id, (into.get(id) ?? 0) + n * factor);
  };

  // Rang : somme des récompenses de tous les paliers de la saison.
  const grades = t.grades.filter((r) => r.SingularityID === sid);
  if (!grades.length) throw new Error(`timegate : SingularityGradeTemplet vide (saison ${sid})`);
  const rank = new Map<string, number>();
  for (const g of grades) addInto(rank, itemsOf(g.RewardID, `rang ${g.RankName ?? g.Rank}`));

  // Run quotidien : récompense du jour × jours de saison.
  const daily = new Map<string, number>();
  addInto(daily, itemsOf(season.SingularityDailyRewardID, `récompense quotidienne`), days);

  // Classement quotidien : plage min–max des tranches, × jours de saison.
  const rankings = t.rankings.filter((r) => r.SingularityID === sid);
  if (!rankings.length)
    throw new Error(`timegate : SingularityRankingTemplet vide (saison ${sid})`);
  const tiers = rankings.map((r) => itemsOf(r.RewardID, `classement ${r.MyRankText ?? r.ID}`));
  const ranking = new Map<string, [number, number]>();
  for (const id of new Set(tiers.flatMap((m) => [...m.keys()]))) {
    const amounts = tiers.map((m) => m.get(id) ?? 0);
    ranking.set(id, [Math.min(...amounts) * days, Math.max(...amounts) * days]);
  }

  // Missions hebdomadaires.
  const missions = t.missionTasks.filter((r) =>
    SINGULARITY_WEEKLY_MISSIONS.has(r.MissionCategoryType ?? ''),
  );
  if (!missions.length)
    throw new Error('timegate : aucune mission MCT_SINGULARITY_WEEKLY dans MissionTaskTemplet');
  const weeklyMission = new Map<string, number>();
  for (const m of missions) addInto(weeklyMission, itemsOf(m.RewardID, `mission ${m.ID}`));

  const weekly: Record<
    Exclude<SingularityKey, 'singularity-daily-ranking'>,
    Map<string, number>
  > = {
    'singularity-rank': rank,
    'singularity-weekly-mission': weeklyMission,
    'singularity-daily-run': daily,
  };
  const out = new Map<string, TimegateSource[]>();
  const push = (id: string, src: TimegateSource) => {
    const list = out.get(id);
    if (list) list.push(src);
    else out.set(id, [src]);
  };
  for (const key of SINGULARITY_KEYS) {
    const base = { sourceKey: key, origin: 'reward' as const, type: NON_SHOP_BADGE[key] };
    if (key === 'singularity-daily-ranking') {
      for (const [id, range] of ranking)
        if (range[1] > 0) push(id, { ...base, weeklyRange: range });
    } else {
      for (const [id, n] of weekly[key]) if (n > 0) push(id, { ...base, weekly: n });
    }
  }
  return out;
}

/** Tables lues par `regularSources` (lignes brutes de `.gamedata/parsed`). */
export interface RegularTables {
  chaseExchange: Row[];
  craftConsume: Row[];
  craftCategories: Row[];
  missions: Row[];
  missionTasks: Row[];
  /** `RewardTemplet` indexé par `ID`. */
  rewardById: Map<string, Row>;
  /** `RewardGroupTemplet` groupé par `GroupID`. */
  rewardGroups: Map<string, Row[]>;
}

/**
 * Récompenses RÉGULIÈRES des items du guide (`panel`), lues dans les tables :
 * échange des points d'Extermination (tous les paliers des quatre monstres, par
 * mois), jeu hebdomadaire en arène, missions hebdomadaires, atelier de Kate
 * (recette × limite de la catégorie). Seules les récompenses garanties comptent :
 * un item du guide en tirage ou en quantité variable jette. Une table vidée jette
 * aussi, plutôt que de faire disparaître la ligne du guide.
 */
export function regularSources(
  t: RegularTables,
  panel: ReadonlySet<string>,
): Map<string, TimegateSource[]> {
  const gains = (rows: { rewardId?: string; times: number }[], what: string) => {
    if (!rows.length) throw new Error(`timegate : plus aucune ligne pour « ${what} »`);
    const out = new Map<string, number>();
    for (const { rewardId, times } of rows) {
      const row = rewardId ? t.rewardById.get(rewardId) : undefined;
      if (!row)
        throw new Error(`timegate : RewardID ${rewardId ?? '(vide)'} introuvable (${what})`);
      for (const e of readRewardRow(row, t.rewardGroups).table.entries ?? []) {
        if (e.kind !== 'item' || !panel.has(e.id)) continue;
        if (e.random || e.min !== e.max)
          throw new Error(
            `timegate : ${what} donne ${e.id} en tirage ou en quantité variable (${rewardId})`,
          );
        out.set(e.id, (out.get(e.id) ?? 0) + e.max * times);
      }
    }
    return out;
  };
  const out = new Map<string, TimegateSource[]>();
  const push = (id: string, key: string, rest: Partial<TimegateSource>) =>
    out.set(id, [
      ...(out.get(id) ?? []),
      { sourceKey: key, origin: 'reward', type: NON_SHOP_BADGE[key], ...rest },
    ]);

  const chase = t.chaseExchange.map((r) => ({ rewardId: r.RewardID, times: 1 }));
  for (const [id, monthly] of gains(chase, "points d'Extermination"))
    push(id, 'irregular-extermination-points', { monthly });

  const arena = t.missionTasks
    .filter((r) => r.MissionCategoryType === 'MCT_PVP_WEEKLY_PLAY')
    .map((r) => ({ rewardId: r.RewardID, times: 1 }));
  for (const [id, weekly] of gains(arena, "jeu hebdomadaire d'arène"))
    push(id, 'arena-weekly-play', { weekly });

  const weeklies = t.missions.filter((r) => r.MissionCategoryType === 'MCT_WEEKLY');
  if (weeklies.length > 1)
    throw new Error(`timegate : ${weeklies.length} lignes MCT_WEEKLY, une seule attendue`);
  const steps = weeklies.flatMap((r) =>
    [0, 1, 2, 3, 4].map((i) => ({ rewardId: r[`RewardID_${i}`], times: 1 })),
  );
  for (const [id, weekly] of gains(steps, 'missions hebdomadaires'))
    push(id, 'weekly-mission', { weekly });

  const categories = indexBy(t.craftCategories);
  if (!t.craftConsume.length) throw new Error('timegate : ItemCraftConsumeTemplet vide');
  for (const recipe of t.craftConsume) {
    const category = categories.get(recipe.CategoryID ?? '');
    const times = num(category?.LimitCount);
    const made = gains([{ rewardId: recipe.RewardID, times }], `recette ${recipe.ID} de Kate`);
    for (const [id, amount] of made) {
      const reset = category?.ResetType;
      if (!times || (reset !== 'RET_WEEKLY' && reset !== 'RET_MONTHLY'))
        throw new Error(
          `timegate : recette ${recipe.ID} de Kate (item ${id}) sans limite par semaine ou par mois (${reset ?? 'catégorie absente'})`,
        );
      // Le coût n'est montré que s'il puise dans une autre ressource du guide.
      const materials = splitCsv(recipe.MaterialIDs ?? '');
      const cost = materials.length === 1 && panel.has(materials[0]) ? materials[0] : undefined;
      push(id, KATE_KEY, {
        ...(reset === 'RET_WEEKLY' ? { weekly: amount } : { monthly: amount }),
        ...(cost
          ? {
              costItem: { id: cost } as TimegateSource['costItem'],
              costAmount: num(recipe.MaterialValues),
            }
          : {}),
      });
    }
  }
  return out;
}

/** Tables lues par `checkinSources` (lignes brutes de `.gamedata/parsed`). */
export interface CheckinTables {
  schedules: Row[];
  rewards: Row[];
  /** `RewardTemplet` indexé par `ID`. */
  rewardById: Map<string, Row>;
  /** `RewardGroupTemplet` groupé par `GroupID`. */
  rewardGroups: Map<string, Row[]>;
}

/**
 * Le check-in normal (`ATT_NORMAL`, en boucle de `MaxDays` jours, sans dates) : ce
 * que chaque item du guide (`panel`) y gagne, ramené au mois. Le client prend LA
 * ligne de ce type (`GetAttendanceScheduleTemplet`) : zéro ou plusieurs lignes, une
 * ligne qui ne boucle plus ou un jour sans récompense jettent. Jette aussi si un
 * item du guide y arrive en tirage ou en quantité variable ; le reste est ignoré
 * (jour 8 : un cadeau tiré au sort).
 */
export function checkinSources(
  t: CheckinTables,
  panel: ReadonlySet<string>,
): Map<string, TimegateSource> {
  const schedules = t.schedules.filter((r) => r.AttendanceType === 'ATT_NORMAL');
  const [s] = schedules;
  if (schedules.length !== 1 || s.Loop !== '1')
    throw new Error(
      `timegate : check-in ATT_NORMAL en boucle attendu, ${schedules.length} ligne(s)`,
    );
  const cycle = num(s.MaxDays);
  const days = t.rewards.filter((r) => r.AttendanceScheduleID === s.ID);
  if (!cycle || days.length !== cycle)
    throw new Error(`timegate : check-in de ${cycle} jours, ${days.length} récompense(s)`);
  const perCycle = new Map<string, number>();
  for (const d of days) {
    const row = t.rewardById.get(d.RewardID ?? '');
    if (!row) throw new Error(`timegate : RewardID ${d.RewardID} introuvable (check-in ${d.Day})`);
    for (const e of readRewardRow(row, t.rewardGroups).table.entries ?? []) {
      if (e.kind !== 'item' || !panel.has(e.id)) continue;
      if (e.random || e.min !== e.max)
        throw new Error(
          `timegate : check-in ${d.Day} donne ${e.id} en tirage ou quantité variable`,
        );
      perCycle.set(e.id, (perCycle.get(e.id) ?? 0) + e.max);
    }
  }
  return new Map(
    [...perCycle].map(([id, n]) => [
      id,
      {
        sourceKey: CHECKIN_KEY,
        origin: 'reward',
        type: NON_SHOP_BADGE[CHECKIN_KEY],
        monthly: Math.round((n * MONTH_DAYS) / cycle),
      },
    ]),
  );
}

/** Lit les tables de Singularité sur disque (cf. `singularitySources`). */
function loadSingularityTables(): SingularityTables {
  return {
    seasons: loadTable('SingularityTemplet'),
    grades: loadTable('SingularityGradeTemplet'),
    rankings: loadTable('SingularityRankingTemplet'),
    missionTasks: loadTable('MissionTaskTemplet'),
    rewardById: indexBy(loadTable('RewardTemplet')),
    rewardGroups: groupBy(loadTable('RewardGroupTemplet'), 'GroupID'),
  };
}

/** Entrées optionnelles : mêmes que `buildShopPriorities` (fournies par `datagen:build`). */
export function buildTimegateResources(inputs?: {
  catalog?: Record<string, CatalogEntry>;
  gearIcons?: Map<string, Gear>;
}): TimegateResourcesData {
  const products = loadTable('ProductTemplet');
  const catalog = inputs?.catalog ?? buildItemCatalog();
  const gearIcons = inputs?.gearIcons ?? buildGearIcons();
  const curated = readCuratedJson<TimegateCurated>('data/curated/timegate-resources.json');
  if (!curated) throw new Error('timegate : data/curated/timegate-resources.json absent');

  const { asOf, maxYear } = computeAsOf(products);
  const singularityTables = loadSingularityTables();
  const singularity = singularitySources(singularityTables);
  const panel = new Set(curated.tabs.flatMap((t) => t.items));
  const checkin = checkinSources(
    {
      schedules: loadTable('AttendanceScheduleTemplet'),
      rewards: loadTable('AttendanceRewardTemplet'),
      rewardById: singularityTables.rewardById,
      rewardGroups: singularityTables.rewardGroups,
    },
    panel,
  );
  const regular = regularSources(
    {
      chaseExchange: loadTable('IrregularChaseExchangeTemplet'),
      craftConsume: loadTable('ItemCraftConsumeTemplet'),
      craftCategories: loadTable('ItemCraftCategoryTemplet'),
      missions: loadTable('MissionTemplet'),
      missionTasks: singularityTables.missionTasks,
      rewardById: singularityTables.rewardById,
      rewardGroups: singularityTables.rewardGroups,
    },
    panel,
  );

  // Pré-indexe les produits par shop retenu (une seule passe sur ProductTemplet).
  const byShop = new Map<string, Row[]>(SHOPS.map((s) => [s.key, []]));
  const buyTypeToShop = new Map<string, string>();
  for (const s of SHOPS) for (const bt of s.buyTypes) buyTypeToShop.set(bt, s.key);
  for (const r of products) {
    const key = buyTypeToShop.get(r.ProductBuyType ?? '');
    if (key) byShop.get(key)!.push(r);
  }

  const buildItem = (id: string): TimegateItem => {
    const { name, icon, iconKind, grade } = itemIcon(id, catalog, gearIcons);
    const totals = { weekly: 0, monthly: 0 };
    const sources: TimegateSource[] = [];

    // 1. Sources de shop dérivées (une ligne par shop, hebdo+mensuel fondus).
    for (const src of shopSourcesFor(id, byShop, asOf, maxYear)) {
      if (src.weekly) totals.weekly += src.weekly;
      if (src.monthly) totals.monthly += src.monthly;
      sources.push(src);
    }

    // 2. Sources non-shop curées.
    for (const cs of curated.nonShopSources[id] ?? []) {
      const type = NON_SHOP_BADGE[cs.source];
      if (!type)
        throw new Error(`timegate : source curée « ${cs.source} » (item ${id}) non déclarée`);
      if ([...SINGULARITY_KEYS, ...REGULAR_KEYS, CHECKIN_KEY].includes(cs.source))
        throw new Error(
          `timegate : source « ${cs.source} » (item ${id}) dérivée des tables, à retirer du curé`,
        );
      const src: TimegateSource = { sourceKey: cs.source, origin: 'cured', type };
      if (cs.weeklyRange) {
        src.weeklyRange = cs.weeklyRange; // hors totaux (estimation, inchangé)
      } else if (cs.monthly != null) {
        src.monthly = cs.monthly;
        totals.monthly += cs.monthly;
      } else if (cs.weekly != null) {
        src.weekly = cs.weekly;
        totals.weekly += cs.weekly;
      }
      sources.push(src);
    }

    // 2 bis. Récompenses régulières dérivées (Extermination, arène, missions, Kate).
    for (const src of regular.get(id) ?? []) {
      totals.weekly += src.weekly ?? 0;
      totals.monthly += src.monthly ?? 0;
      const cost = src.costItem?.id;
      const ci = cost ? catalog[cost] : undefined;
      if (cost && !ci) throw new Error(`timegate : item de coût ${cost} introuvable (item ${id})`);
      sources.push(
        cost && ci
          ? { ...src, costItem: { id: cost, name: ci.name, icon: ci.icon, grade: gradeOf(ci) } }
          : src,
      );
    }

    // 3. Sources de Singularité dérivées (le ranking, plage estimée, hors totaux).
    for (const src of singularity.get(id) ?? []) {
      if (src.weekly) totals.weekly += src.weekly;
      sources.push(src);
    }

    // 4. Check-in normal.
    const daily = checkin.get(id);
    if (daily) {
      totals.monthly += daily.monthly ?? 0;
      sources.push(daily);
    }

    if (!sources.length) throw new Error(`timegate : item ${id} (${name.en}) sans aucune source`);

    sources.sort((a, b) => SOURCE_TYPE_ORDER[a.type] - SOURCE_TYPE_ORDER[b.type]);
    return {
      id,
      name,
      icon,
      iconKind,
      grade,
      sources,
      totals: {
        weekly: totals.weekly,
        monthly: totals.monthly,
        grandMonthly: grandMonthlyOf(totals),
      },
    };
  };

  const tabs: TimegateTab[] = curated.tabs.map((t) => ({
    key: t.key,
    items: t.items.map(buildItem),
  }));

  return { asOf, tabs };
}

// Exécution directe : diagnostic (items, sources dérivées vs curées).
if (isMain(import.meta.url)) {
  const data = buildTimegateResources();
  console.log(`asOf = ${data.asOf}`);
  for (const tab of data.tabs) {
    console.log(`\n[${tab.key}]`);
    for (const it of tab.items) {
      const shop = it.sources.filter((s) => s.origin === 'shop').length;
      const reward = it.sources.filter((s) => s.origin === 'reward').length;
      const cured = it.sources.filter((s) => s.origin === 'cured').length;
      console.log(
        `  ${it.name.en.padEnd(26)} ${shop} shop + ${reward} table + ${cured} curé → mensuel global ${it.totals.grandMonthly}`,
      );
    }
  }
}
