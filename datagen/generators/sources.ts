/**
 * Générateur — SOURCES D'OBTENTION des équipements, extraites du client.
 *
 * Passe 1 : `DungeonPVEGroupTemplet.ExpectReward` (la liste « récompenses
 * possibles » affichée en jeu) → items ; boss via `DungeonID` →
 * `DungeonTemplet` (SpawnID_Pos0..2, réf par GROUPE de spawn) →
 * `DungeonSpawnTemplet.ID0..ID3` (helpers partagés d'encounters) →
 * `MonsterTemplet`.
 *
 * Passe 2 — IRREGULAR CHASE : pas d'ExpectReward, mais chaque combat
 * (`IrregularChaseTemplet`) porte un `Reward_Win` par difficulté ; seule la
 * VERY HARD (difficulté 3) a un `RandomGroupID`, qui contient les équipements
 * droppés. Boss via le spawn du donjon (mêmes variantes nommées qu'en passe 1).
 *
 * Sortie : item id → ids de boss (dédup par NOM de monstre : chaque difficulté
 * spawne une variante du même boss, on garde l'id le plus élevé).
 *
 * Passe 3 — BOUTIQUES : `ProductTemplet` vend des équipements (`PGT_ITEM`) ;
 * la monnaie (`ProductBuyType`) identifie la boutique : Survey Hub
 * (`PBT_RESEARCH`, permanente) et pièces d'événement
 * (`PBT_[ALWAYS_]EVENT_COIN_*`). L'Adventure License n'en est plus une : la
 * boutique a fermé au patch du 06/10/2026 et ses équipements sont passés au
 * Survey Hub, mais `ProductTemplet` garde ses anciens produits
 * (`PBT_ADVENTURE_LICENSE`) — ignorés ici. Le Survey Hub est une boutique
 * PERMANENTE : seuls ses produits COURANTS comptent (règle et ancre `asOf` de
 * `shop-priorities`), la table gardant aussi sa première génération, close le
 * 30/12/2025. Les boutiques d'événement, elles, restent une source une fois
 * l'événement fini — pas de filtre de date.
 *
 * LIMITE : les achats aux monnaies génériques (cristaux…) ne nomment pas une
 * « source » utile → non extraits, complétés par la couche curée.
 *
 * HORS CATALOGUE (1.4.23, 08/12/2026) : l'équipement Chaos (`ITS_EQUIP_CHAOS_*`,
 * Reactor et Module) n'est pas dans le catalogue d'équipement du wiki — il vit
 * dans `equipment/chaos-*.json`. Il n'a donc pas d'entrée ici (`isSourceEquip`),
 * même règle que le moteur damage (`isUnmodeledEquipSubType`) : le Chaos
 * Reactor 301001 de la boutique d'événement sortait en orphelin.
 */
import { groupBy, loadTable, splitCsv, type Row } from '../lib/tables';
import { dungeonSpawnedMonsters, modeTitleKey } from './encounters';
import { computeAsOf, isCurrent } from './shop-priorities';
import { isUnmodeledEquipSubType } from '../damage/equipment';

/** Un objet dont on extrait les sources : un équipement du catalogue wiki (pas Chaos). */
export const isSourceEquip = (r: Row): boolean =>
  r.ItemType === 'IT_EQUIP' && !isUnmodeledEquipSubType(r.ItemSubType ?? '');

export type ItemSources = Record<string, { bosses: string[]; shops?: string[] }>;

export interface ItemSourcesResult {
  items: ItemSources;
  /** Boss id → clé `TextSystem` du titre du contenu où il apparaît. */
  bossTitleKeys: Map<string, string>;
}

/**
 * Titre du contenu Irregular Chase (« Irregular Extermination Project »).
 *
 * EN DUR ET ASSUMÉ (décision Sevih 2026-07-21) : contrairement à la passe 1,
 * qui résout le titre par mode (`modeTitleKey`), la poursuite est nommée à DEUX
 * niveaux dans le jeu — le MODE s'appelle « Pursuit Operation » (ce que rendrait
 * le résolveur, cf. `glossaries.modes.irregular_chase`) mais le CONTENU qui
 * l'englobe, celui qu'on veut sous le portrait du boss sur `/equipment/<slug>`,
 * s'appelle « Irregular Extermination Project ». Les deux titres sont justes et
 * doivent RESTER distincts : curer celui-ci dans `mode-titles.json` renommerait
 * aussi le mode partout ailleurs (fiches de monstres). D'où la constante — pas
 * un oubli de curation.
 */
const CHASE_TITLE_KEY = 'SYS_IRREGULAR_EXTERMINATION';

/** ProductBuyType → slug de boutique (clé i18n `equip.source.<slug>`). */
export function shopSlug(buyType: string | undefined): string | null {
  if (!buyType) return null;
  if (buyType === 'PBT_RESEARCH') return 'survey';
  if (/^PBT_(ALWAYS_)?EVENT_COIN/.test(buyType)) return 'event_shop';
  return null;
}

export function buildItemSources(): ItemSourcesResult {
  const bossTitleKeys = new Map<string, string>();
  const dungeons = new Map(loadTable('DungeonTemplet').map((r) => [r.ID, r]));
  // Les donjons référencent un GROUPE de spawn (plusieurs lignes possibles) —
  // traversée via les helpers d'encounters (positions CSV, colonnes ID0..ID3).
  const spawnsByGroup = groupBy(loadTable('DungeonSpawnTemplet'), 'GroupID');
  const monsters = new Map(loadTable('MonsterTemplet').map((r) => [r.ID, r]));

  /** Boss d'un donjon : NameID → id de monstre (variante la plus élevée).
   * Traversée donjon → spawn partagée (cf. encounters) ; le filtre boss reste ici. */
  const bossesOfDungeon = (dungeonId: string): Map<string, string> => {
    const bosses = new Map<string, string>();
    for (const mid of dungeonSpawnedMonsters(dungeons.get(dungeonId), spawnsByGroup)) {
      const m = monsters.get(mid);
      if (m?.Type !== 'CT_AREA_BOSS_MONSTER' || !m.NameID) continue;
      const prev = bosses.get(m.NameID);
      if (!prev || Number(mid) > Number(prev)) bosses.set(m.NameID, mid);
    }
    return bosses;
  };

  const items = loadTable('ItemTemplet');
  // Hors catalogue (cf. en-tête) : jamais crédités, même par un ExpectReward.
  const chaosIds = new Set(
    items.filter((r) => isUnmodeledEquipSubType(r.ItemSubType ?? '')).map((r) => r.ID),
  );
  const byItem = new Map<string, Map<string, string>>();
  const credit = (itemId: string, bosses: Map<string, string>) => {
    if (chaosIds.has(itemId)) return;
    const entry = byItem.get(itemId) ?? new Map<string, string>();
    for (const [nameId, mid] of bosses) {
      const prev = entry.get(nameId);
      if (!prev || Number(mid) > Number(prev)) entry.set(nameId, mid);
    }
    byItem.set(itemId, entry);
  };

  // Passe 1 : drops déclarés des donjons (raids, requêtes…). Le titre du
  // contenu est RÉSOLU par mode (règle partagée d'encounters : curation puis
  // résolveur structurel — DM_RAID_1 → SYS_RAID_1_TITLE, plus de mapping en
  // dur ; les modes ignorés par la curation, ex. ivanez, restent sans titre).
  const titleKeyByMode = new Map<string, string | undefined>();
  for (const g of loadTable('DungeonPVEGroupTemplet')) {
    if (!g.ExpectReward) continue;
    const bosses = bossesOfDungeon(g.DungeonID);
    if (!bosses.size) continue;
    if (!titleKeyByMode.has(g.DungeonMode))
      titleKeyByMode.set(g.DungeonMode, modeTitleKey(g.DungeonMode));
    const titleKey = titleKeyByMode.get(g.DungeonMode);
    if (titleKey) for (const mid of bosses.values()) bossTitleKeys.set(mid, titleKey);
    for (const itemId of splitCsv(g.ExpectReward)) credit(itemId, bosses);
  }

  // Passe 2 : Irregular Chase (équipements du RandomGroup du Reward_Win).
  const rewards = new Map(loadTable('RewardTemplet').map((r) => [r.ID, r]));
  const groupItems = new Map<string, string[]>();
  for (const g of loadTable('RewardGroupTemplet')) {
    if (g.Type !== 'RIT_ITEM' || !g.GroupID) continue;
    const list = groupItems.get(g.GroupID) ?? [];
    list.push(g.TypeID);
    groupItems.set(g.GroupID, list);
  }
  const equipIds = new Set(items.filter(isSourceEquip).map((r) => r.ID));
  for (const row of loadTable('IrregularChaseTemplet')) {
    const rw = rewards.get(row.Reward_Win);
    if (!rw?.RandomGroupID) continue;
    const bosses = bossesOfDungeon(row.DungeonID);
    if (!bosses.size) continue;
    for (const mid of bosses.values()) bossTitleKeys.set(mid, CHASE_TITLE_KEY);
    for (const itemId of groupItems.get(rw.RandomGroupID) ?? []) {
      if (equipIds.has(itemId)) credit(itemId, bosses);
    }
  }

  // Passe 3 : boutiques (Survey Hub, boutiques d'événement).
  const shopsByItem = new Map<string, Set<string>>();
  const products = loadTable('ProductTemplet');
  const { asOf, maxYear } = computeAsOf(products);
  for (const p of products) {
    const slug = shopSlug(p.ProductBuyType);
    if (!slug) continue;
    // Survey Hub : produits courants seulement (cf. en-tête) — sans ce filtre,
    // les pièces 5★ retirées le 30/12/2025 redeviendraient « Survey Hub ».
    if (slug === 'survey' && !isCurrent(p, asOf, maxYear)) continue;
    for (const [type, goods] of [
      [p.ProductGoodsType, p.ProductGoodsID],
      [p.ProductGoodsType2, p.ProductGoodsID2],
    ]) {
      if (type !== 'PGT_ITEM' || !goods || !equipIds.has(goods)) continue;
      const set = shopsByItem.get(goods) ?? new Set<string>();
      set.add(slug);
      shopsByItem.set(goods, set);
    }
  }

  const out: ItemSources = {};
  for (const [itemId, bosses] of byItem) {
    out[itemId] = { bosses: [...bosses.values()].sort() };
  }
  for (const [itemId, shops] of shopsByItem) {
    const entry = (out[itemId] ??= { bosses: [] });
    entry.shops = [...shops].sort();
  }
  return { items: out, bossTitleKeys };
}
