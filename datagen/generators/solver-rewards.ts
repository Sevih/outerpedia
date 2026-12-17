/**
 * Lecture de `RewardTemplet` / `RewardGroupTemplet` commune aux sorties SOLVER :
 * désassemblage d'un équipement (`solver.ts` › `dissolveOf`) et contenu des
 * coffres (`solver-chests.ts`).
 */
import type { Row } from '../lib/tables';

/** Une monnaie gagnée, nommée par l'enum `ASSET_TYPE` du client. */
export interface RewardAsset {
  type: string;
  min: number;
  max: number;
}

/**
 * Colonnes d'asset simple de `RewardTemplet`, dans l'ordre où
 * `GetDisplayItemListFromRewardID` les lit (après `CreditMin` / `CreditMax`),
 * avec le nom de l'enum `ASSET_TYPE` — l'inverse de
 * `CExtension.ConvertToUIAssetType`. `null` = colonne affichée sans
 * `ASSET_TYPE` correspondant (STAMINA, GUILD_MEDAL, PVP_LEAGUE_POINT) : le
 * contrat ne sait pas la nommer, `guaranteedAssets` jette. `CharacterEXP`,
 * `AccountEXP` et `WorldBossCoin` ne sont pas lus par le client : ignorés.
 */
export const REWARD_ASSET_COLUMNS: [string, string | null][] = [
  ['Crystal', 'AT_CRYSTAL_FREE'],
  ['Stamina', null],
  ['FriendPoint', 'AT_FRIENDSHIP'],
  ['FacilityPoint', 'AT_FACILITY'],
  ['GuildCoin', 'AT_GUILD_COIN'],
  ['GuildMedal', null],
  ['EventCoin_1', 'AT_EVENT_COIN_1'],
  ['EventCoin_2', 'AT_EVENT_COIN_2'],
  ['EventCoin_3', 'AT_EVENT_COIN_3'],
  ['EventCoin_4', 'AT_EVENT_COIN_4'],
  ['EventCoin_5', 'AT_EVENT_COIN_5'],
  ['EventCoin_6', 'AT_EVENT_COIN_6'],
  ['PvPPoint', 'AT_PVP'],
  ['ResearchCoin', 'AT_RESEARCH'],
  ['PVPLeaguePoint', null],
];

/** Tables d'une récompense, indexées une fois par build. */
export interface RewardTables {
  rewards: Map<string, Row>;
  /** `GroupID` → lignes de `RewardGroupTemplet`, dans l'ordre de la table. */
  groups: Map<string, Row[]>;
  itemIds: Set<string>;
}

export function rewardTables(rewardRows: Row[], groupRows: Row[], itemRows: Row[]): RewardTables {
  const groups = new Map<string, Row[]>();
  for (const g of groupRows) {
    const list = groups.get(g.GroupID ?? '');
    if (list) list.push(g);
    else groups.set(g.GroupID ?? '', [g]);
  }
  return {
    rewards: new Map(rewardRows.map((r) => [r.ID, r])),
    groups,
    itemIds: new Set(itemRows.map((i) => i.ID)),
  };
}

/** Liste d'ids d'une colonne `CSplitter` (`"a,b,c"`), vide si la colonne l'est. */
export function idList(v: string | undefined): string[] {
  return v ? v.split(',').map((s) => s.trim()) : [];
}

/**
 * Monnaies des colonnes simples d'un `RewardTemplet` (toujours données) : l'or de
 * `CreditMin` à `CreditMax`, puis `REWARD_ASSET_COLUMNS` dans l'ordre du client.
 * Jette sur une colonne sans `ASSET_TYPE` ; `where` = ce qu'il faut alors revoir.
 */
export function guaranteedAssets(r: Row, where: string): RewardAsset[] {
  const assets: RewardAsset[] = [];
  const creditMin = Number(r.CreditMin || 0);
  if (creditMin > 0)
    assets.push({ type: 'AT_GOLD', min: creditMin, max: Number(r.CreditMax || 0) });
  for (const [col, type] of REWARD_ASSET_COLUMNS) {
    const v = Number(r[col] || 0);
    if (v <= 0) continue;
    if (!type) {
      throw new Error(
        `solver : RewardTemplet ${r.ID} porte ${col} ${v}, sans ASSET_TYPE côté client — ` +
          `revoir ${where}`,
      );
    }
    assets.push({ type, min: v, max: v });
  }
  return assets;
}
