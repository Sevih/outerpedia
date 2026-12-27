/**
 * Générateur — ACHATS DE SHOP PAR PRIORITÉ (`shop-priorities.json`).
 *
 * Sert le guide « Recommended Purchases by Shop ». On codait EN DUR le
 * contenu des shops (noms, coûts, limites) dans un `data.ts` de ~1000 lignes —
 * déjà PÉRIMÉ (le Guild Shop a été rebrassé le 2024-12-03 : prix changés, items
 * ajoutés/retirés). Ici tout le factuel DÉRIVE de `ProductTemplet` ; seul
 * l'éditorial (priorité S/A/B/C + notes) vit dans l'overlay curé
 * `data/curated/shop-priorities.json`, keyé par un slug STABLE (cf. plus bas).
 *
 * Sept shops permanents « à monnaie » sont dérivés (un `ProductBuyType` chacun).
 * L'Adventure License en était un huitième (`PBT_ADVENTURE_LICENSE`) : le mode
 * et sa boutique ont fermé au patch du 06/10/2026, une partie de ses produits
 * est passée au Survey Hub.
 * Les shops variables (Event, Rico, Supply, General/Resource) restent éditoriaux
 * dans le guide — contenu qui change à chaque event ou sélection curée, pas un
 * shop entier à refléter.
 *
 * PRODUIT COURANT — sans horloge (déterministe, « ne bouge que quand la donnée
 * bouge ») : on ancre le « maintenant » sur `asOf`, la StartDate réelle la plus
 * récente de la table. « Réelle » = dans le cluster d'années CONTIGU le plus
 * fourni (on coupe à chaque trou > 1 an : ça élimine les sentinelles « forever »
 * 2034/2224/2999, et une coquille du jeu comme « 2000-12-22 » au patch du
 * 22/12/2026). Un produit est courant si `StartDate ≤ asOf < EndDate`.
 *
 * SLUG STABLE — le `productId` (ID de ligne) ET le `ProductNameID` changent à
 * chaque rotation (vérifié : NAME_04→NAME_14, ID 26xxx→29xxx). Le seul invariant
 * est CE QU'ON ACHÈTE : on key donc l'éditorial par `shop/<goods>/<période>`,
 * insensible au prix — la priorité reste accrochée quand le jeu rebrasse le shop.
 */
import type { LangDict } from '../lib/lang';
import { isMain } from '../lib/is-main';
import { loadTextIndex, resolveText, hasText } from '../lib/text';
import { loadTable, num, type Row } from '../lib/tables';
import { readCuratedJson } from '../lib/json';
import { buildItemCatalog, COSTUME_PREFIX, type CatalogEntry } from './item-catalog';
import { buildEquipment, type EquipmentData } from './equipment';

/** Les 7 shops permanents dérivables : monnaie d'achat → clé de shop + asset monnaie. */
const SHOPS: { key: string; buyType: string; currencyId: string }[] = [
  { key: 'guild', buyType: 'PBT_GUILD_COIN', currencyId: 'SYS_ASSET_GUILD_COIN' },
  { key: 'joint', buyType: 'PBT_EVENT_BOSS_COIN', currencyId: 'SYS_ASSET_EVENT_BOSS_COIN' },
  { key: 'friend', buyType: 'PBT_FRIENDSHIP', currencyId: 'SYS_ASSET_FRIENDSHIP' },
  { key: 'arena', buyType: 'PBT_PVP', currencyId: 'SYS_ASSET_PVP_POINT' },
  { key: 'stars', buyType: 'PBT_MEMORY_STAR', currencyId: 'SYS_ASSET_MEMORY_STAR' },
  { key: 'worldboss', buyType: 'PBT_WORLD_BOSS_COIN', currencyId: 'SYS_ASSET_WORLD_BOSS_COIN' },
  { key: 'survey', buyType: 'PBT_RESEARCH', currencyId: 'SYS_ASSET_RESEARCH' },
];

/** ProductResetType → période d'achat (l'axe « limite »). Partagé (timegate). */
export const PERIOD: Record<string, ShopPeriod> = {
  PRT_DAILY: 'daily',
  PRT_WEEKLY: 'weekly',
  PRT_MONTHLY: 'monthly',
  PRT_NONE: 'one-time',
};

/** Asset d'icône par type de gains SANS id d'item propre (résolus par valeur/perso). */
const GOODS_ICON_ASSET: Record<string, string> = {
  PGT_GOLD: 'SYS_ASSET_GOLD',
  PGT_CRYSTAL: 'SYS_ASSET_FREE_CRYSTAL',
  PGT_CHARACTER_PIECE: 'Hero%20Piece',
};

/**
 * PGT_TICKET : le `ProductGoodsID` est un TYPE de ticket (pas un item). Vide =
 * stamina (la valeur = quantité de stamina), `4` = ticket d'arène. Asset du
 * catalogue résolu pour l'icône ; type inconnu → pas d'icône (nom seul).
 */
const TICKET_ASSET: Record<string, string> = {
  '': 'TI_Item_Stamina',
  '4': 'SYS_ASSET_TICKET_PVP',
};

export type ShopPriority = 'S' | 'A' | 'B' | 'C';
export type ShopPeriod = 'daily' | 'weekly' | 'monthly' | 'one-time';

/** Un produit d'un shop, factuel dérivé + éditorial curé fusionné. */
export interface ShopEntry {
  /** Slug STABLE (clé de l'overlay curé) : `shop/<goods>/<période>`. */
  key: string;
  /** ID de ligne ProductTemplet COURANT (indicatif — change à chaque rotation). */
  productId: string;
  /** Nom du produit (game-authored, ProductNameID → TextItem). */
  name: LangDict;
  /** Icône du gain (vide si non résoluble — rendu nom seul). */
  icon: string;
  /** Namespace de l'icône : `item` (images/items) ou `equipment` (images/equipment). */
  iconKind: 'item' | 'equipment';
  /** Grade (cadre de rareté de la tuile : normal/magic/rare/unique). */
  grade: string;
  /** Quantité obtenue par achat (ProductGoodsValue). */
  gives: number;
  /** Coût unitaire dans la monnaie du shop. */
  cost: number;
  /** Plafond d'achat sur la période. */
  limit: { count: number; period: ShopPeriod };
  /** Priorité éditoriale (curé) — absente = à trancher (warn au build). */
  priority?: ShopPriority;
  /** Note éditoriale (curé). */
  notes?: LangDict;
}

export interface ShopSection {
  key: string;
  currency: { id: string; name: LangDict; icon: string };
  entries: ShopEntry[];
}

export interface ShopPrioritiesData {
  /** Ancre temporelle déterministe (StartDate réelle la plus récente). */
  asOf: string;
  shops: ShopSection[];
}

/** Overlay curé : slug stable → éditorial. */
interface ShopCurated {
  priority?: ShopPriority;
  notes?: LangDict;
}

const year = (s: string | undefined): number => {
  const y = Number((s ?? '').slice(0, 4));
  return Number.isFinite(y) ? y : 0;
};
const day = (s: string | undefined): string => (s ?? '').slice(0, 10);

/**
 * Ancre `asOf` = StartDate réelle max, « réelle » = dans le cluster d'années
 * contigu qui compte le plus de lignes (coupe à chaque trou > 1 an → écarte les
 * sentinelles lointaines et les années fautives, avant comme après).
 * Partagé avec `timegate-resources` (même règle « produit courant »).
 */
export function computeAsOf(rows: Row[]): { asOf: string; maxYear: number } {
  const count = new Map<number, number>();
  for (const r of rows) {
    if (r.StartDate) count.set(year(r.StartDate), (count.get(year(r.StartDate)) ?? 0) + 1);
  }
  const years = [...count.keys()].sort((a, b) => a - b);
  if (!years.length) throw new Error('shop-priorities : aucune StartDate dans ProductTemplet');
  let best = { from: 0, to: 0, rows: 0 };
  let run = best;
  for (const y of years) {
    const n = count.get(y) ?? 0;
    run =
      run.rows && y - run.to <= 1
        ? { ...run, to: y, rows: run.rows + n }
        : { from: y, to: y, rows: n };
    if (run.rows > best.rows) best = run;
  }
  const maxYear = best.to;
  let asOf = '';
  for (const r of rows) {
    if (r.StartDate && year(r.StartDate) >= best.from && year(r.StartDate) <= maxYear) {
      const d = day(r.StartDate);
      if (d > asOf) asOf = d;
    }
  }
  return { asOf, maxYear };
}

/**
 * Clés de produits qui changeraient si l'on calculait à `today` au lieu de `asOf` :
 * le jeu annonce parfois l'offre du mois suivant, et l'ancre la montrerait à la
 * place de celle en cours. Sert d'avertissement ; la donnée reste à `asOf`,
 * déterministe. PUR.
 */
export function futureOffers(rows: Row[], asOf: string, maxYear: number, today: string): Row[] {
  if (asOf <= today) return [];
  return rows.filter((r) => isCurrent(r, asOf, maxYear) !== isCurrent(r, today, maxYear));
}

/** Produit courant à la date d'ancrage (déterministe, sans horloge). Partagé. */
export function isCurrent(r: Row, asOf: string, maxYear: number): boolean {
  const s = day(r.StartDate);
  const e = day(r.EndDate);
  if (s && year(r.StartDate) > maxYear) return false; // placeholder futur
  if (s && s > asOf) return false; // pas encore ouvert
  if (e && e <= asOf) return false; // fenêtre close (retiré/superseded)
  return true;
}

/** Partie « goods » du slug stable : ce qu'on achète, indépendant du prix/rotation. */
export function goodsSlug(r: Row): string {
  const type = r.ProductGoodsType ?? '';
  const id = r.ProductGoodsID ?? '';
  const val = r.ProductGoodsValue ?? '';
  if (type === 'PGT_ITEM' || type === 'PGT_CHARACTER_PIECE') return `item-${id}`;
  if (type === 'PGT_COSTUME') return `costume-${id}`;
  if (type === 'PGT_GOLD') return `gold-${val}`;
  if (type === 'PGT_CRYSTAL') return `ether-${val}`;
  // Ticket / titre / exotiques : pas d'id d'item stable → clé de nom du produit.
  return `p-${(r.ProductNameID ?? r.ID).toLowerCase()}`;
}

export type Icon = { icon: string; iconKind: 'item' | 'equipment'; grade: string };
export type Gear = { icon: string; grade: string };
const catIcon = (e: CatalogEntry | undefined): Icon => ({
  icon: e?.icon ?? '',
  iconKind: 'item',
  grade: e?.grade ?? 'normal',
});

/**
 * Icône + namespace + grade du gain (le grade = cadre de rareté de la tuile,
 * comme les chips `{I-I/…}` de parse-text). Le `ProductGoodsID` d'un PGT_ITEM
 * peut être un item du catalogue (`images/items`) OU une pièce d'équipement
 * (`images/equipment`) — d'où le namespace explicite. Non résoluble → vide.
 */
export function iconOf(
  r: Row,
  catalog: Record<string, CatalogEntry>,
  gearIcons: Map<string, Gear>,
): Icon {
  const type = r.ProductGoodsType ?? '';
  const id = r.ProductGoodsID ?? '';
  if (type === 'PGT_ITEM') {
    if (catalog[id]) return catIcon(catalog[id]);
    const gear = gearIcons.get(id); // équipement (weapon/armor/accessory/talisman)
    if (gear) return { icon: gear.icon, iconKind: 'equipment', grade: gear.grade };
    return catIcon(undefined);
  }
  if (type === 'PGT_COSTUME') return catIcon(catalog[COSTUME_PREFIX + id]);
  if (type === 'PGT_TICKET') return catIcon(catalog[TICKET_ASSET[id] ?? '']);
  return catIcon(catalog[GOODS_ICON_ASSET[type] ?? '']);
}

/** Index id d'équipement → icône + grade, tous slots (namespace images/equipment). Partagé.
 * `eq` fourni par `datagen:build` (le MÊME buildEquipment() que le reste du build). */
export function buildGearIcons(eq: EquipmentData = buildEquipment()): Map<string, Gear> {
  const slots = [
    eq.weapon,
    eq.accessory,
    eq.helmet,
    eq.armor,
    eq.gloves,
    eq.shoes,
    eq.talisman,
    eq.ee,
  ];
  const out = new Map<string, Gear>();
  for (const slot of slots) {
    for (const [id, it] of Object.entries(slot)) {
      if (it.icon) out.set(id, { icon: it.icon, grade: it.grade });
    }
  }
  return out;
}

/** Entrées optionnelles : `datagen:build` passe son catalogue et ses icônes
 * d'équipement (construits une fois) ; en exécution directe, reconstruits ici. */
export function buildShopPriorities(inputs?: {
  catalog?: Record<string, CatalogEntry>;
  gearIcons?: Map<string, Gear>;
}): ShopPrioritiesData {
  const products = loadTable('ProductTemplet');
  const titems = loadTextIndex('TextItem');
  const catalog = inputs?.catalog ?? buildItemCatalog();
  const gearIcons = inputs?.gearIcons ?? buildGearIcons();
  const curated =
    readCuratedJson<Record<string, ShopCurated>>('data/curated/shop-priorities.json') ?? {};

  const { asOf, maxYear } = computeAsOf(products);
  const listed = new Set(SHOPS.map((s) => s.buyType));
  const early = futureOffers(
    products.filter((r) => listed.has(r.ProductBuyType ?? '')),
    asOf,
    maxYear,
    new Date().toISOString().slice(0, 10),
  );
  if (early.length)
    console.warn(
      `⚠ boutiques calculées au ${asOf}, date à venir : ${early.length} produit(s) ne sont pas ceux en vente aujourd'hui (${early
        .slice(0, 10)
        .map((r) => r.ID)
        .join(', ')}). Relancer datagen:build après cette date, ou attendre avant de promouvoir.`,
    );

  const shops: ShopSection[] = SHOPS.map(({ key, buyType, currencyId }) => {
    const cur = catalog[currencyId];
    if (!cur) throw new Error(`shop-priorities : monnaie « ${currencyId} » absente du catalogue`);

    const seen = new Set<string>();
    const entries: ShopEntry[] = [];
    for (const r of products) {
      if (r.ProductBuyType !== buyType) continue;
      if (!isCurrent(r, asOf, maxYear)) continue;

      const period = PERIOD[r.ProductResetType ?? ''];
      if (!period) {
        throw new Error(
          `shop-priorities : ${key} produit ${r.ID} — reset inconnu « ${r.ProductResetType} »`,
        );
      }
      const name = resolveText(titems, r.ProductNameID);
      if (!hasText(name)) {
        throw new Error(
          `shop-priorities : ${key} produit ${r.ID} — nom introuvable (${r.ProductNameID})`,
        );
      }
      const slug = `${key}/${goodsSlug(r)}/${period}`;
      if (seen.has(slug)) {
        throw new Error(`shop-priorities : slug en collision « ${slug} » (produits ${r.ID})`);
      }
      seen.add(slug);

      const ed = curated[slug];
      const { icon, iconKind, grade } = iconOf(r, catalog, gearIcons);
      entries.push({
        key: slug,
        productId: r.ID,
        name,
        icon,
        iconKind,
        grade,
        gives: num(r.ProductGoodsValue),
        cost: num(r.PriceValue),
        limit: { count: num(r.MaxBuyCount), period },
        ...(ed?.priority ? { priority: ed.priority } : {}),
        ...(ed?.notes && hasText(ed.notes) ? { notes: ed.notes } : {}),
      });
    }
    if (!entries.length)
      throw new Error(`shop-priorities : ${key} (${buyType}) sans produit courant`);
    return {
      key,
      currency: { id: currencyId, name: cur.name, icon: cur.icon },
      entries,
    };
  });

  return { asOf, shops };
}

// Exécution directe : diagnostic (produits par shop, couverture éditoriale).
if (isMain(import.meta.url)) {
  const data = buildShopPriorities();
  console.log(`asOf = ${data.asOf}`);
  for (const s of data.shops) {
    const tagged = s.entries.filter((e) => e.priority).length;
    console.log(`  ${s.key.padEnd(10)} ${s.entries.length} produits — ${tagged} priorisés`);
  }
}
