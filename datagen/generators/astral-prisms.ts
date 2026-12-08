/**
 * Générateur — ASTRAL PRISMS (patch 1.4.23). Sortie : `astral-prisms.json`.
 *
 * Un prisme est une gemme (`IT_GEM`, `ITS_ASTRAL_PRISM_<ÉLÉMENT>`, 6★) dont
 * l'unique option (`SubOptionGroupID` = son id → `ItemOptionTemplet`, une
 * ligne `IOT_BUFF`) pointe un buff `BID_ASTRAL_PRISM_<CONTENU>_<STAT>`. Le type
 * de ce buff borne le contenu où il vaut (`BT_STAT_SINGULARITY`,
 * `BT_STAT_CHAOS_LIFT` — orthographe du jeu, le contenu s'appelle Chaos Rift ;
 * `IsStatContentAvailable` côté client). Ses niveaux 1 à 3 suivent la longueur
 * de la chaîne de prismes (`GetPrismChainCount` / `GetPrismBuffLevel`).
 *
 * Des buffs `BID_ASTRAL_PRISM_WORLD_BOSS_*` existent dans la table sans aucun
 * prisme qui les porte : on n'émet que les buffs RÉFÉRENCÉS par un prisme.
 *
 * `change` (`ItemPrismChangeTemplet`) et `merge` (`ItemPrismMergeTemplet`) sont
 * livrés BRUTS : `rewardId` est un id de récompense non résolu, et une partie
 * des `itemId` / `materialItemId` ne sont pas (encore) des objets du jeu.
 */
import { loadTable, num, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import { formatStatValue, statSlug } from '../lib/stats';
import type { LangDict } from '../lib/lang';

/** Type de buff du jeu → clé lisible du contenu. */
const CONTENT: Record<string, string> = {
  BT_STAT_SINGULARITY: 'singularity',
  BT_STAT_CHAOS_LIFT: 'chaosRift',
  BT_STAT_WORLD_BOSS: 'worldBoss',
};

export interface AstralPrism {
  id: string;
  /** Slug d'élément (`fire`…), du sous-type `ITS_ASTRAL_PRISM_<ÉLÉMENT>`. */
  element: string;
  /** Clé lisible du contenu (`singularity`, `chaosRift`). */
  content: string;
  /** Type de buff brut du jeu (`BT_STAT_CHAOS_LIFT`…). */
  buffType: string;
  stat: string;
  buffId: string;
  star: number;
  icon: string;
  name: LangDict;
}

export interface AstralPrismBuffLevel {
  /** Niveau du buff = longueur de chaîne atteinte (1 à 3). */
  level: number;
  stat: string;
  applying: string;
  value: number;
  display: string;
}

export interface AstralPrismsFile {
  /** Description commune des prismes (`ITEM_PRISM_DESC`). */
  desc: LangDict;
  prisms: AstralPrism[];
  buffs: Record<string, AstralPrismBuffLevel[]>;
  change: { id: string; itemId: string; changeCount: number; price: number; rewardId: string }[];
  merge: {
    id: string;
    gemStar: number;
    gemCount: number;
    materialItemId: string;
    materialCount: number;
    price: number;
    rewardId: string;
  }[];
}

export function buildAstralPrisms(): AstralPrismsFile {
  const textItem = loadTextIndex('TextItem');
  const optionByGroup = new Map<string, Row[]>();
  for (const o of loadTable('ItemOptionTemplet'))
    (
      optionByGroup.get(o.GroupID ?? '') ??
      optionByGroup.set(o.GroupID ?? '', []).get(o.GroupID ?? '')!
    ).push(o);
  const buffRows = new Map<string, Row[]>();
  for (const b of loadTable('BuffTemplet'))
    if (b.BuffID?.startsWith('BID_ASTRAL_PRISM_'))
      (buffRows.get(b.BuffID) ?? buffRows.set(b.BuffID, []).get(b.BuffID)!).push(b);

  let descKey: string | undefined;
  const prisms: AstralPrism[] = [];
  for (const r of loadTable('ItemTemplet')) {
    const m = /^ITS_ASTRAL_PRISM_([A-Z]+)$/.exec(r.ItemSubType ?? '');
    if (!m) continue;
    const opts = optionByGroup.get(r.SubOptionGroupID ?? '') ?? [];
    if (opts.length !== 1 || opts[0].OptionType !== 'IOT_BUFF' || !opts[0].BuffID)
      throw new Error(`astral-prisms : prisme ${r.ID} sans option buff unique`);
    const buffId = opts[0].BuffID;
    const lv1 = (buffRows.get(buffId) ?? []).find((b) => num(b.Level) === 1);
    const content = CONTENT[lv1?.Type ?? ''];
    const stat = statSlug(lv1?.StatType);
    if (!lv1 || !content || !stat)
      throw new Error(`astral-prisms : buff ${buffId} du prisme ${r.ID} hors contenu connu`);
    descKey ??= r.DescID;
    prisms.push({
      id: r.ID,
      element: m[1].toLowerCase(),
      content,
      buffType: lv1.Type,
      stat,
      buffId,
      star: num(r.BasicStar),
      icon: r.IconName ?? '',
      name: resolveText(textItem, r.NameID),
    });
  }
  prisms.sort((a, b) => num(a.id) - num(b.id));

  const buffs: Record<string, AstralPrismBuffLevel[]> = {};
  for (const id of [...new Set(prisms.map((p) => p.buffId))].sort()) {
    buffs[id] = (buffRows.get(id) ?? [])
      .map((b) => {
        const stat = statSlug(b.StatType) ?? '';
        const applying = b.ApplyingType ?? '';
        const value = num(b.Value);
        return {
          level: num(b.Level),
          stat,
          applying,
          value,
          display: formatStatValue(applying, value, stat),
        };
      })
      .sort((a, b) => a.level - b.level);
  }

  const change = loadTable('ItemPrismChangeTemplet')
    .map((c) => ({
      id: c.ID,
      itemId: c.ItemID ?? '',
      changeCount: num(c.ChangeCount),
      price: num(c.ChangePrice),
      rewardId: c.ChangeRewardID ?? '',
    }))
    .sort((a, b) => num(a.id) - num(b.id));
  const merge = loadTable('ItemPrismMergeTemplet')
    .map((c) => ({
      id: c.ID,
      gemStar: num(c.GemStar),
      gemCount: num(c.GemCount),
      materialItemId: c.MaterialItemID ?? '',
      materialCount: num(c.MaterialCount),
      price: num(c.MergePrice),
      rewardId: c.MergeRewardID ?? '',
    }))
    .sort((a, b) => num(a.id) - num(b.id));

  return { desc: resolveText(textItem, descKey), prisms, buffs, change, merge };
}
