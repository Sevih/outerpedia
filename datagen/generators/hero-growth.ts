/**
 * Générateur — SYSTÈMES DE CROISSANCE DES HÉROS (`hero-growth.json`).
 *
 * Sert le guide « Growth Systems » (heroes-growth). Le guide est surtout de la
 * PROSE éditoriale (transcendance, gems, gear, bond/chat…) qui reste dans le
 * guide ; ici on ne DÉRIVE que les tables NUMÉRIQUES dont la donnée de jeu porte
 * les chiffres exacts (règle Sevih : dérivable → on dérive, sinon → on cure) :
 *
 *  • `limitBreak` — coûts d'expansion de niveau (100→120) par rareté :
 *    `CharacterMaxLevelTemplet` (facteurs = `CharBreakPieceQuantity`, gold =
 *    `Price`, bonus de stat = `LevelUpStatModifierAfter100`). Pièces/prix sont
 *    indépendants de l'élément → on collapse par (rareté, palier).
 *  • `skillUpgrade` — coût d'amélioration de skill par rareté × niveau (2→5) :
 *    `CharacterSkillEnchantTemplet` (manuels via `ItemID_n`/`ItemCnt_n`, gold =
 *    `UpgradePrice`). Vérifié identique à l'ancien (qui masquait le gold).
 *  • `specialEquip` — enchant EE (`ITS_EQUIP_EXCLUSIVE`) et talisman
 *    (`ITS_EQUIP_OOPARTS`) : `SpecialEquipEnchantTemplet` (matériaux, gold,
 *    déblocage de `GemSlot`). Les « 150 » d'avant = la SOMME des coûts par
 *    palier (10+20+30+40+50) — ici on donne le détail par niveau.
 *  • `xpFood` — items de nourriture d'XP : `ItemTemplet` `ITS_MATERIAL_CHAR_LEVEL`
 *    (XP = `MaterialValue`).
 *  • `xpCurve` / `affinityCurve` — courbes d'XP CUMULÉ par niveau de héros
 *    (1→120) et par niveau d'affinité (1→100) : `ExpCharacterTemplet`
 *    (`TotalExp` / `TrustExp`, tous deux vérifiés monotones = cumulés).
 *  • `gifts` — cadeaux d'affinité et leurs points, lus où le jeu les lit :
 *    `ItemEnchantExpTemplet.ExpValue` par (`ItemSubType`, `ItemGrade`,
 *    `BasicStar` 0) — `CTempletManager.GetEnchantExpAcquire`, 100/200/500/1000
 *    par grade sur les sous-types `ITS_PRESENT_*` (`MaterialValue` est vide sur
 *    les présents). Une ligne manquante pour un cadeau retenu jette.
 *  • `preferredGiftBonus` — bonus du cadeau PRÉFÉRÉ, `GameConfigTemplet.
 *    TRUST_ENCHANT_INCREASE_VALUE` (50, appliqué `× (Value × 0,01 + 1)`) →
 *    0,5 ; absent ou non numérique → jette.
 *  • `fusion` — Core Fusion : couple (base → fusionné), étoile de transcendance
 *    exigée sur la base, et coût de chaque palier en Fusion-Type Core
 *    (`CharacterFusionTemplet` + `CharacterFusionLevelTemplet`). Le déblocage est
 *    le palier 1 ; au-delà, TOUS les skills montent ENSEMBLE d'un cran — la table
 *    le dit colonne par colonne et le générateur le VÉRIFIE (cf. buildFusion).
 *
 * Les quatre derniers servent l'outil de suivi de compte (`hero-tracker`), les
 * quatre premiers le guide « Growth Systems » — même domaine, même fichier :
 * dupliquer la croissance des héros dans un second JSON en ferait diverger un.
 * Le guide garde sa propre copie des cadeaux (`AFFINITY_GIFTS`, `editorial.ts`),
 * que ses tests gardent contre `gifts` et `preferredGiftBonus`.
 *
 * Le reste (paliers de récompense, effets de transcendance…) reste éditorial
 * dans le guide (`editorial.ts`). Un seul champ de plus, `affinityStatLevels` (niveaux à `RewardBuffID` de `TrustRewardTemplet`),
 * n'est lu par AUCUNE page : il sert aux tests qui gardent les paliers d'affinité
 * recopiés à la main (cf. buildAffinityStatLevels).
 */
import type { LangDict } from '../lib/lang';
import { isMain } from '../lib/is-main';
import { loadTable, num, singleValue, type Row } from '../lib/tables';
import { buildItemCatalog, type CatalogEntry } from './item-catalog';

/** Réf d'item prête au rendu (tuile à cadre de rareté). */
export interface ItemRef {
  id: string;
  name: LangDict;
  icon: string;
  grade: string;
}

/** Un item + une quantité (matériau d'un coût). */
export interface ItemCost {
  item: ItemRef;
  count: number;
}

export interface LimitBreakStep {
  fromLevel: number;
  toLevel: number;
  /** Facteurs de limit break (Limit Break Factor, par héros). */
  pieces: number;
  gold: number;
  /** Bonus de stat (ATK/DEF/HP) après le palier. */
  statModifier: number;
}

export interface SkillUpgradeRow {
  /** Niveau d'amélioration atteint (2 à 5). */
  level: number;
  manuals: ItemCost[];
  gold: number;
}

export interface EnchantRow {
  level: number;
  materials: ItemCost[];
  gold: number;
  /** Slot de gem débloqué à ce niveau (sinon 0). */
  gemSlot: number;
}

export interface XpFoodItem extends ItemRef {
  xp: number;
}

/** Un cadeau d'affinité. */
export interface GiftItem extends ItemRef {
  /**
   * Points d'affinité accordés (`ItemEnchantExpTemplet.ExpValue`). Bonus
   * « cadeau PRÉFÉRÉ » NON inclus ici : il est à part, `preferredGiftBonus`,
   * que le hero tracker applique de son côté.
   */
  points: number;
  /** Type de présent (`present_01`…), à comparer au `gift` préféré du héros. */
  presentType: string;
}

/**
 * Un palier de Core Fusion. Le palier 1 est le DÉBLOCAGE (la fusion elle-même) ;
 * les suivants montent d'un cran le niveau COMMUN à tous les skills du fusionné —
 * un héros Core Fusion n'a pas de slots à monter séparément, ni de manuels.
 */
export interface FusionLevelStep {
  /** 1 (déblocage) → 5. */
  level: number;
  cost: ItemCost;
}

/** Un couple base → fusionné. On ne possède JAMAIS les deux : la fusion remplace. */
export interface FusionEntry {
  baseId: string;
  fusionId: string;
  /** Étape de transcendance exigée sur la base (`star` interne de `transcend.json`). */
  requiredStar: number;
  levels: FusionLevelStep[];
}

export interface HeroGrowthData {
  limitBreak: Record<string, LimitBreakStep[]>;
  skillUpgrade: Record<string, SkillUpgradeRow[]>;
  specialEquip: { ee: EnchantRow[]; talisman: EnchantRow[] };
  xpFood: XpFoodItem[];
  /** XP CUMULÉ pour atteindre le niveau n : index `n - 1` (niveau 1 = 0). */
  xpCurve: number[];
  /** Points d'affinité CUMULÉS pour le niveau n : index `n - 1` (niveau 1 = 0). */
  affinityCurve: number[];
  gifts: GiftItem[];
  /**
   * Bonus du cadeau préféré, en fraction des points (0,5 = +50 %) :
   * `GameConfigTemplet.TRUST_ENCHANT_INCREASE_VALUE` × 0,01.
   */
  preferredGiftBonus: number;
  fusion: FusionEntry[];
  /**
   * Niveaux d'affinité (distincts, triés) où `TrustRewardTemplet` porte un
   * `RewardBuffID` — 20/40/60/80/100 au 15/10/2026. Aucune page ne le lit : il
   * garde `AFFINITY_REWARDS` (guide heroes-growth) et `AFFINITY_PRESETS` (hero tracker).
   */
  affinityStatLevels: number[];
  /**
   * Niveau d'affinité qui débloque l'EE : `ItemTemplet.TrustLevelLimit`,
   * commun à tous les `ITS_EQUIP_EXCLUSIVE` (10 au 13/12/2026). Cité par le
   * guide heroes-growth.
   */
  eeAffinityLevel: number;
}

/** Résout une réf d'item depuis le catalogue (jette si absent — SSG strict). */
export function itemRef(id: string, catalog: Record<string, CatalogEntry>): ItemRef {
  const e = catalog[id];
  if (!e) throw new Error(`hero-growth : item ${id} absent du catalogue`);
  return { id, name: e.name, icon: e.icon, grade: e.grade };
}

/** [{ItemID_n, ItemCnt_n}] présents (id ≠ 0, count > 0) → coûts résolus. */
export function costsFrom(
  row: Row,
  pairs: [string, string][],
  catalog: Record<string, CatalogEntry>,
): ItemCost[] {
  const out: ItemCost[] = [];
  for (const [idKey, cntKey] of pairs) {
    const id = String(row[idKey] ?? '0');
    const count = num(row[cntKey]);
    if (id !== '0' && count > 0) out.push({ item: itemRef(id, catalog), count });
  }
  return out;
}

/** Coûts d'expansion 100→120 par rareté (pièces/prix indépendants de l'élément). */
function buildLimitBreak(catalog: Record<string, CatalogEntry>): Record<string, LimitBreakStep[]> {
  void catalog;
  const rows = loadTable('CharacterMaxLevelTemplet');
  const out: Record<string, LimitBreakStep[]> = {};
  for (const r of rows) {
    const star = String(r.BasicStar);
    const step = num(r.Step);
    const list = (out[star] ??= []);
    if (list.some((s) => s.fromLevel === num(r.RequireLevel))) continue; // 1 élément suffit
    list[step - 1] = {
      fromLevel: num(r.RequireLevel),
      toLevel: num(r.MaxLevel),
      pieces: num(r.CharBreakPieceQuantity),
      gold: num(r.Price),
      statModifier: num(r.LevelUpStatModifierAfter100),
    };
  }
  for (const star of Object.keys(out)) out[star] = out[star].filter(Boolean);
  return out;
}

/** Coût d'amélioration de skill par rareté (1/2/3) × niveau (2→5). */
function buildSkillUpgrade(
  catalog: Record<string, CatalogEntry>,
): Record<string, SkillUpgradeRow[]> {
  const rows = loadTable('CharacterSkillEnchantTemplet');
  const out: Record<string, SkillUpgradeRow[]> = {};
  for (const r of rows) {
    const star = String(r.BasicStar);
    (out[star] ??= []).push({
      level: num(r.EnchantLevel),
      manuals: costsFrom(
        r,
        [
          ['ItemID_1', 'ItemCnt_1'],
          ['ItemID_2', 'ItemCnt_2'],
        ],
        catalog,
      ),
      gold: num(r.UpgradePrice),
    });
  }
  for (const star of Object.keys(out)) out[star].sort((a, b) => a.level - b.level);
  return out;
}

/** Enchant EE / talisman (matériaux, gold, déblocage de gem slot) par niveau. */
function buildSpecialEquip(catalog: Record<string, CatalogEntry>): {
  ee: EnchantRow[];
  talisman: EnchantRow[];
} {
  const rows = loadTable('SpecialEquipEnchantTemplet');
  const pick = (subType: string): EnchantRow[] =>
    rows
      .filter((r) => r.ItemSubType === subType)
      .map((r) => ({
        level: num(r.EnchantLevel),
        materials: costsFrom(
          r,
          [
            ['RequireMaterial1', 'MaterialCount1'],
            ['RequireMaterial2', 'MaterialCount2'],
            ['RequireMaterial3', 'MaterialCount3'],
          ],
          catalog,
        ),
        gold: num(r.UpgradePrice),
        gemSlot: num(r.GemSlot),
      }))
      .sort((a, b) => a.level - b.level);
  return { ee: pick('ITS_EQUIP_EXCLUSIVE'), talisman: pick('ITS_EQUIP_OOPARTS') };
}

/** Items de nourriture d'XP (`ITS_MATERIAL_CHAR_LEVEL`), triés par XP. */
function buildXpFood(catalog: Record<string, CatalogEntry>): XpFoodItem[] {
  const rows = loadTable('ItemTemplet');
  return rows
    .filter((r) => r.ItemSubType === 'ITS_MATERIAL_CHAR_LEVEL' && num(r.MaterialValue) > 0)
    .map((r) => ({ ...itemRef(String(r.ID), catalog), xp: num(r.MaterialValue) }))
    .sort((a, b) => a.xp - b.xp);
}

/**
 * Courbe cumulée d'une colonne d'`ExpCharacterTemplet`, indexée par niveau − 1.
 * Les lignes à 0 au-delà du dernier palier (TrustExp s'arrête au niveau 100
 * alors que la table va à 120) TERMINENT la courbe : les garder donnerait un
 * coût qui retombe à zéro, donc « rien à farmer » au niveau max.
 */
export function cumulativeCurve(rows: Row[], column: 'TotalExp' | 'TrustExp'): number[] {
  const byLevel = [...rows].sort((a, b) => num(a.Level) - num(b.Level));
  const out: number[] = [];
  for (const r of byLevel) {
    const v = num(r[column]);
    if (out.length && v === 0) break;
    if (out.length && v < out[out.length - 1]) {
      throw new Error(`hero-growth : ${column} non monotone au niveau ${r.Level} (${v})`);
    }
    out.push(v);
  }
  if (out.length < 2 || out[0] !== 0) {
    throw new Error(
      `hero-growth : ${column} inexploitable (${out.length} paliers, début ${out[0]})`,
    );
  }
  return out;
}

/**
 * Cadeaux d'affinité génériques (`present_01`…`present_05`), points lus comme le
 * client (`GetEnchantExpAcquire`) : `ItemEnchantExpTemplet.ExpValue` de la ligne
 * (`ItemSubType`, `ItemGrade`, `BasicStar` 0) de l'item — sous-type et grade BRUTS
 * d'`ItemTemplet`, pas ceux du catalogue (que la curation peut retoucher). Les
 * `present_max` (item unique « à tel niveau d'affinité d'un coup ») et les
 * présents réservés à UN héros sont écartés : ce ne sont pas des monnaies de
 * farm, ils fausseraient un barème par grade.
 */
export function buildGifts(
  catalog: Record<string, CatalogEntry>,
  tables: { items: Row[]; enchantExp: Row[] },
): GiftItem[] {
  const itemById = new Map(tables.items.map((r) => [r.ID, r]));
  const expByKey = new Map<string, number>();
  for (const r of tables.enchantExp) {
    if (num(r.BasicStar) !== 0) continue;
    expByKey.set(`${r.ItemSubType}|${r.ItemGrade}`, num(r.ExpValue));
  }
  const out: GiftItem[] = [];
  for (const [id, e] of Object.entries(catalog)) {
    if (!/^present_0\d$/.test(e.subType ?? '') || e.characterLimit) continue;
    const item = itemById.get(id);
    const points = item ? expByKey.get(`${item.ItemSubType}|${item.ItemGrade}`) : undefined;
    if (!points) {
      throw new Error(
        `hero-growth : cadeau ${id} (${e.name.en}) — aucune ligne ItemEnchantExpTemplet pour ` +
          `(${item?.ItemSubType ?? '?'}, ${item?.ItemGrade ?? '?'}, BasicStar 0)`,
      );
    }
    out.push({
      ...itemRef(id, catalog),
      points,
      presentType: e.subType as string,
    });
  }
  if (!out.length) throw new Error('hero-growth : aucun cadeau d’affinité trouvé');
  return out.sort((a, b) => a.points - b.points || a.id.localeCompare(b.id));
}

/**
 * Bonus du cadeau préféré : `TRUST_ENCHANT_INCREASE_VALUE` de `GameConfigTemplet`
 * (50), que le client applique `× (Value × 0,01 + 1)` → 0,5. Absent ou non
 * numérique → jette : un bonus muet fausserait tout le compte d'affinité.
 */
export function buildPreferredGiftBonus(gameConfig: Row[]): number {
  const raw = gameConfig.find((r) => r.ID === 'TRUST_ENCHANT_INCREASE_VALUE')?.ValueString;
  const value = Number(raw);
  if (raw === undefined || raw.trim() === '' || !Number.isFinite(value)) {
    throw new Error(
      `hero-growth : GameConfigTemplet.TRUST_ENCHANT_INCREASE_VALUE inexploitable (« ${raw ?? 'absent'} »)`,
    );
  }
  return value / 100;
}

/** Slots de skill qu'un palier de fusion monte SOLIDAIREMENT (le 23 = passif de fusion). */
const FUSION_SKILL_COLUMNS = ['Skill_1_Level', 'Skill_2_Level', 'Skill_3_Level', 'Skill_4_Level'];

/**
 * Couples de Core Fusion et coût de leurs paliers.
 *
 * L'invariant VÉRIFIÉ ici — chaque colonne de skill vaut le numéro du palier —
 * est ce qui autorise l'outil de suivi à n'offrir qu'UN curseur pour les skills
 * d'un fusionné. Le jour où un Core Fusion monterait ses skills séparément, ce
 * throw le dira au lieu de laisser l'outil sous-compter en silence.
 */
function buildFusion(catalog: Record<string, CatalogEntry>): FusionEntry[] {
  const byGroup = new Map<string, FusionLevelStep[]>();
  for (const r of loadTable('CharacterFusionLevelTemplet')) {
    const group = String(r.FusionGroupID);
    const level = num(r.FusionLevel);
    const id = String(r.RequireItemID ?? '0');
    const count = num(r.RequireItemValue);
    if (id === '0' || count <= 0) {
      throw new Error(`hero-growth : palier de fusion ${group}/${level} sans coût`);
    }
    for (const col of FUSION_SKILL_COLUMNS) {
      if (num(r[col]) !== level) {
        throw new Error(
          `hero-growth : fusion ${group} palier ${level} — ${col}=${r[col]}, les skills ne montent plus ensemble`,
        );
      }
    }
    const list = byGroup.get(group) ?? [];
    list.push({ level, cost: { item: itemRef(id, catalog), count } });
    byGroup.set(group, list);
  }

  const out: FusionEntry[] = [];
  for (const r of loadTable('CharacterFusionTemplet')) {
    const levels = byGroup.get(String(r.FusionGroupID));
    if (!levels?.length) {
      throw new Error(`hero-growth : fusion ${r.ChangeCharID} sans aucun palier`);
    }
    out.push({
      baseId: String(r.CharacterID),
      fusionId: String(r.ChangeCharID),
      requiredStar: num(r.CharacterTransStar),
      levels: [...levels].sort((a, b) => a.level - b.level),
    });
  }
  if (!out.length) throw new Error('hero-growth : aucun couple de Core Fusion trouvé');
  return out.sort((a, b) => a.fusionId.localeCompare(b.fusionId));
}

/**
 * Niveaux d'affinité à bonus de stat : ceux des lignes de `TrustRewardTemplet` dont
 * `RewardBuffID` est renseigné. Le guide et le hero tracker les écrivent à la main
 * pour TOUS les persos ; si les persos qui en ont ne partagent plus le même jeu de
 * niveaux, on avertit (l'union reste émise, et la garde des tests dira quoi revoir)
 * — rien de faux n'est servi par ce champ, que seuls les tests lisent.
 */
export function buildAffinityStatLevels(rows: Row[]): number[] {
  const byChar = new Map<string, Set<number>>();
  for (const r of rows) {
    const buff = String(r.RewardBuffID ?? '').trim();
    if (!buff || buff === '0') continue;
    const levels = byChar.get(r.CharacterID) ?? new Set<number>();
    levels.add(num(r.TrustLevel));
    byChar.set(r.CharacterID, levels);
  }
  if (!byChar.size) throw new Error('hero-growth : aucun RewardBuffID dans TrustRewardTemplet');
  const signatures = new Map<string, string[]>();
  for (const [id, levels] of byChar) {
    const sig = [...levels].sort((a, b) => a - b).join('/');
    signatures.set(sig, [...(signatures.get(sig) ?? []), id]);
  }
  if (signatures.size > 1) {
    console.warn(
      `⚠ hero-growth : niveaux d'affinité à stats divergents entre persos — ` +
        [...signatures].map(([sig, ids]) => `${sig} (${ids.length})`).join(' ; '),
    );
  }
  return [...new Set([...byChar.values()].flatMap((s) => [...s]))].sort((a, b) => a - b);
}

/**
 * Niveau d'affinité exigé par les EE (`TrustLevelLimit` des
 * `ITS_EQUIP_EXCLUSIVE`) : une seule valeur attendue. Aucune EE, valeurs
 * divergentes ou ≤ 0 → lève.
 */
export function eeAffinityLevelOf(items: Row[]): number {
  const ee = items.filter((r) => r.ItemSubType === 'ITS_EQUIP_EXCLUSIVE');
  if (!ee.length) throw new Error('hero-growth : aucun ITS_EQUIP_EXCLUSIVE dans ItemTemplet.');
  const level = singleValue(
    ee.map((r) => num(r.TrustLevelLimit)),
    'hero-growth : TrustLevelLimit des EE',
  );
  if (!(level > 0)) throw new Error('hero-growth : TrustLevelLimit des EE nul.');
  return level;
}

/** `catalog` fourni par `datagen:build` (construit une fois) ; sinon reconstruit ici. */
export function buildHeroGrowth(inputs?: {
  catalog?: Record<string, CatalogEntry>;
}): HeroGrowthData {
  const catalog = inputs?.catalog ?? buildItemCatalog();
  const exp = loadTable('ExpCharacterTemplet');
  return {
    limitBreak: buildLimitBreak(catalog),
    skillUpgrade: buildSkillUpgrade(catalog),
    specialEquip: buildSpecialEquip(catalog),
    xpFood: buildXpFood(catalog),
    xpCurve: cumulativeCurve(exp, 'TotalExp'),
    affinityCurve: cumulativeCurve(exp, 'TrustExp'),
    gifts: buildGifts(catalog, {
      items: loadTable('ItemTemplet'),
      enchantExp: loadTable('ItemEnchantExpTemplet'),
    }),
    preferredGiftBonus: buildPreferredGiftBonus(loadTable('GameConfigTemplet')),
    fusion: buildFusion(catalog),
    affinityStatLevels: buildAffinityStatLevels(loadTable('TrustRewardTemplet')),
    eeAffinityLevel: eeAffinityLevelOf(loadTable('ItemTemplet')),
  };
}

// Exécution directe : diagnostic.
if (isMain(import.meta.url)) {
  const d = buildHeroGrowth();
  for (const star of Object.keys(d.limitBreak))
    console.log(
      `limitBreak ${star}★ :`,
      d.limitBreak[star]
        .map((s) => `${s.fromLevel}→${s.toLevel} ${s.pieces}f/${s.gold}g`)
        .join('  '),
    );
  for (const star of Object.keys(d.skillUpgrade))
    console.log(
      `skill ${star}★ :`,
      d.skillUpgrade[star]
        .map((s) => `L${s.level} ${s.manuals.map((m) => m.item.name.en + '×' + m.count).join('+')}`)
        .join(' | '),
    );
  console.log(
    'EE niveaux :',
    d.specialEquip.ee.length,
    '| talisman :',
    d.specialEquip.talisman.length,
  );
  console.log('xpFood :', d.xpFood.map((f) => `${f.name.en}=${f.xp}`).join(', '));
  console.log(
    `xpCurve : ${d.xpCurve.length} niveaux, max ${d.xpCurve[d.xpCurve.length - 1].toLocaleString('en')} XP`,
  );
  console.log(
    `affinityCurve : ${d.affinityCurve.length} niveaux, max ${d.affinityCurve[d.affinityCurve.length - 1].toLocaleString('en')} pts`,
  );
  console.log('affinityStatLevels :', d.affinityStatLevels.join('/'));
  console.log('gifts :', d.gifts.map((g) => `${g.name.en}=${g.points}`).join(', '));
  for (const f of d.fusion)
    console.log(
      `fusion ${f.baseId}→${f.fusionId} (★${f.requiredStar}) :`,
      f.levels.map((l) => `L${l.level} ${l.cost.item.name.en}×${l.cost.count}`).join(' | '),
    );
}
