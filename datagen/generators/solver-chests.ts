/**
 * Générateur SOLVER — `chests.json` : contenu des coffres d'inventaire qui mènent à
 * un objet de progression (`progressionItemIds`) ou à de l'or, directement ou par un
 * autre coffre. Ajout du 17/12/2026, `schema` inchangé.
 *
 * Lecture : `ItemTemplet.MaterialValue` → `RewardTemplet` → `StaticGroupID` /
 * `RandomGroupID` → `RewardGroupTemplet`. L'ouverture se joue sur le SERVEUR
 * (`CWebREQ_ItemUseBox`) ; ce qui suit vient de ce que le client affiche et de la
 * description des objets, pas d'un code de tirage.
 *
 * `mode` :
 *   - `choice` (`ITS_BOX_TYPE_CHOICE_*`) : le joueur choisit UNE ligne ;
 *   - `all` (`ITS_BOX_TYPE_RANDOM` à groupes statiques) : toutes les lignes sont
 *     données. Le type s'appelle RANDOM, mais le client affiche ces groupes comme
 *     acquis (`GetDisplayItemListFromRewardID`, tirages exclus par défaut) et les
 *     descriptions le disent (30249 « 3 of each », 30353, 30349) ;
 *   - `random` (un seul groupe aléatoire) : un tirage parmi les lignes (« one out of
 *     various items »). AUCUNE table ne porte de taux, et toutes les lignes ne se
 *     valent pas forcément : ne pas en déduire une espérance.
 *
 * Champs :
 *   - `gold` : or TOUJOURS donné, en plus du reste (colonnes `CreditMin` /
 *     `CreditMax`, lignes d'or d'un groupe statique). Une ligne d'or à choisir ou à
 *     tirer n'y est pas : elle est dans `assets`, avec les autres issues ;
 *   - `items` : les lignes d'objet, coffres compris, laissés tels quels ;
 *   - `assets` : les lignes qui ne sont pas des objets, au vocabulaire de
 *     `dissolve.assets` (`AT_*`), plus `TICKET_STAMINA`. Elles suivent `mode` comme
 *     `items` : données, au choix ou tirées ;
 *   - `draws` : en `all` seulement, les tirages qui s'ajoutent, un par groupe
 *     aléatoire. Un tirage peut ne RIEN donner : les coffres « Skill Ark » annoncent
 *     5 % pour un groupe d'une seule ligne.
 *
 * Un coffre qu'on ne sait pas dire est omis, avec un avertissement : ligne d'un autre
 * type (héros, fragments), ou or que sa description ne cite pas alors qu'il n'a aucun
 * groupe (30527, 510012 à 510024 : « Limit Break Memory x20 » sur une récompense qui
 * n'en porte pas).
 *
 * Un coffre SANS récompense en table (`MaterialValue` vide ou inconnu, récompense
 * vide) est omis aussi : son contenu n'est que dans sa description (30347 « 20 Steak
 * Dish and 200,000 Gold »). On ne peut pas dire s'il mène à un objet de progression,
 * donc un seul avertissement les liste tous, cadres et tickets de tombola compris.
 *
 * Les coffres qui ne donnent que des héros, des pièces ou des décors de lobby sont
 * écartés sans avertissement : rien à suivre ici. Cas limite, 51000 « Limit Break
 * Memory [Resonance Rin] » donne un facteur de limit break à ce seul héros
 * (`RIT_CHARACTER_BREAK_PIECE`, pas un objet) : il n'est pas dans le fichier.
 */
import type { Row } from '../lib/tables';
import { guaranteedAssets, idList, type RewardAsset, type RewardTables } from './solver-rewards';
import type { SolverHeroGrowthFile } from './solver-hero-growth';

export interface ChestItem {
  id: string;
  min: number;
  max: number;
}

export interface ChestLines {
  items: ChestItem[];
  assets?: RewardAsset[];
}

export interface SolverChest extends ChestLines {
  mode: 'choice' | 'all' | 'random';
  gold?: { min: number; max: number };
  draws?: ChestLines[];
}

/** Objets de progression : tous ceux que cite `hero-growth.json`. */
export function progressionItemIds(g: SolverHeroGrowthFile): Set<string> {
  const ids = new Set<string>();
  for (const steps of Object.values(g.limitBreak)) for (const s of steps) ids.add(s.itemId);
  for (const row of [
    ...Object.values(g.skillUpgrade).flat(),
    ...g.ee,
    ...g.fusion.flatMap((f) => f.levels),
    // Absent d'un hero-growth.json promu avant le 18/12.
    ...(g.personalGift?.nodes ?? []).flatMap((n) => n.levels),
  ])
    for (const c of row.items) ids.add(c.id);
  for (const x of [...g.xpFood, ...g.gifts]) ids.add(x.id);
  return ids;
}

/** Lignes d'un groupe ; `unsupported` reçoit les types que le contrat ne dit pas. */
function linesOf(rows: Row[], assetTypes: Map<string, string>, unsupported: Set<string>) {
  const items: ChestItem[] = [];
  const assets: RewardAsset[] = [];
  for (const r of rows) {
    const min = Number(r.MinCount || 0);
    const max = Number(r.MaxCount || 0);
    const typeId = r.TypeID || '0';
    if (r.Type === 'RIT_ITEM') items.push({ id: typeId, min, max });
    else if (r.Type === 'RIT_ASSET' && assetTypes.has(typeId))
      assets.push({ type: assetTypes.get(typeId)!, min, max });
    // `TypeID` vide = 0 = `TICKET_STAMINA` ; l'aperçu du client ne montre que celui-là.
    else if (r.Type === 'RIT_TICKET' && typeId === '0')
      assets.push({ type: 'TICKET_STAMINA', min, max });
    else unsupported.add(`${r.Type} ${typeId}`);
  }
  return { items, assets };
}

const asLines = (l: { items: ChestItem[]; assets: RewardAsset[] }): ChestLines => ({
  items: l.items,
  ...(l.assets.length ? { assets: l.assets } : {}),
});

/**
 * Un coffre résolu, ou `null` si la table ne lui donne aucune récompense. Un coffre de
 * héros ou de décor en a une, que le contrat ne porte pas : il sort avec `unsupported`.
 */
export function chestOf(
  it: Row,
  t: RewardTables,
  assetTypes: Map<string, string>,
): { chest: SolverChest; unsupported: string[] } | null {
  const reward = t.rewards.get(it.MaterialValue ?? '');
  if (!reward) return null;
  const unsupported = new Set<string>();
  const groupsOf = (col: string | undefined) =>
    idList(col)
      .filter((g) => g !== '0')
      .map((g) => {
        const rows = t.groups.get(g);
        if (!rows) unsupported.add(`groupe ${g} absent`);
        return linesOf(rows ?? [], assetTypes, unsupported);
      });
  const statics = groupsOf(reward.StaticGroupID);
  const randoms = groupsOf(reward.RandomGroupID);
  const sure = guaranteedAssets(reward, 'chests.json');
  const lines = {
    items: statics.flatMap((g) => g.items),
    assets: statics.flatMap((g) => g.assets),
  };
  const hasLines = [reward.StaticGroupID, reward.RandomGroupID].some((col) =>
    idList(col).some((g) => t.groups.get(g)?.length),
  );
  if (!hasLines && !sure.length) return null;

  const withGold = (
    { mode, ...rest }: SolverChest,
    from: RewardAsset[],
  ): { chest: SolverChest; unsupported: string[] } => {
    const gold = from.filter((a) => a.type === 'AT_GOLD');
    const sum = (k: 'min' | 'max') => gold.reduce((n, a) => n + a[k], 0);
    return {
      chest: {
        mode,
        ...(gold.length ? { gold: { min: sum('min'), max: sum('max') } } : {}),
        ...rest,
      },
      unsupported: [...unsupported],
    };
  };
  const others = (list: RewardAsset[]) => list.filter((a) => a.type !== 'AT_GOLD');

  if (it.ItemSubType !== 'ITS_BOX_TYPE_RANDOM') {
    if (randoms.length) unsupported.add('coffre de choix à tirage');
    if (others(sure).length) unsupported.add('coffre de choix à monnaie donnée');
    return withGold({ mode: 'choice', ...asLines(lines) }, sure);
  }
  if (randoms.length === 1 && !statics.length && !others(sure).length)
    return withGold({ mode: 'random', ...asLines(randoms[0]) }, sure);
  const given = [...sure, ...lines.assets];
  return withGold(
    {
      mode: 'all',
      ...asLines({ items: lines.items, assets: others(given) }),
      ...(randoms.length ? { draws: randoms.map(asLines) } : {}),
    },
    given,
  );
}

/** Toutes les lignes d'un coffre, tirages compris. */
function allLines(c: SolverChest): { items: ChestItem[]; assets: RewardAsset[] } {
  const parts = [c, ...(c.draws ?? [])];
  return { items: parts.flatMap((p) => p.items), assets: parts.flatMap((p) => p.assets ?? []) };
}

export function buildChests(inputs: {
  items: Row[];
  tables: RewardTables;
  progressionIds: Set<string>;
  assetTypes: Map<string, string>;
  /** Description EN d'un objet. */
  desc: (it: Row) => string | null;
  warn: (line: string) => void;
}): Record<string, SolverChest> {
  const { progressionIds } = inputs;
  const boxes = new Map<string, { it: Row; chest: SolverChest; unsupported: string[] }>();
  const empty: string[] = [];
  for (const it of inputs.items) {
    if (!it.ItemSubType?.startsWith('ITS_BOX_TYPE_') || progressionIds.has(it.ID)) continue;
    const c = chestOf(it, inputs.tables, inputs.assetTypes);
    if (c) boxes.set(it.ID, { it, ...c });
    else empty.push(it.ID);
  }
  if (empty.length) {
    inputs.warn(
      `${empty.length} coffre(s) sans récompense en table, omis de chests.json : ` +
        empty.sort((a, b) => Number(a) - Number(b)).join(', '),
    );
  }

  // Point fixe : un coffre qui donne un coffre retenu est retenu à son tour.
  const kept = new Set<string>();
  for (let before = -1; before !== kept.size;) {
    before = kept.size;
    for (const [id, { chest }] of boxes) {
      if (kept.has(id)) continue;
      const { items, assets } = allLines(chest);
      if (
        chest.gold ||
        assets.some((a) => a.type === 'AT_GOLD') ||
        items.some((l) => progressionIds.has(l.id) || kept.has(l.id))
      )
        kept.add(id);
    }
  }

  const out: Record<string, SolverChest> = {};
  for (const id of [...kept].sort((a, b) => Number(a) - Number(b))) {
    const { it, chest, unsupported } = boxes.get(id)!;
    const { items } = allLines(chest);
    if (unsupported.length) {
      inputs.warn(`coffre ${id} omis de chests.json : ${unsupported.join(', ')}`);
      continue;
    }
    if (!items.length && chest.gold && !(chest.draws ?? []).length) {
      const digits = (inputs.desc(it) ?? '').replace(/(\d),(?=\d{3})/g, '$1');
      if (!new RegExp(`(?<!\\d)${chest.gold.min}(?!\\d)`).test(digits)) {
        inputs.warn(
          `coffre ${id} omis de chests.json : ${chest.gold.min} d'or (RewardTemplet ` +
            `${it.MaterialValue}) que sa description ne cite pas`,
        );
        continue;
      }
    }
    out[id] = chest;
  }
  return out;
}
