/**
 * Générateur — PERSONAL GIFT (patch 1.4.23). Sortie : `personal-gift.json`.
 *
 * Mêmes tables que les quirks (`CharacterAwakening*Templet`), groupe de type
 * `PERSONAL` (`quirks.ts` ne l'émet pas) : trois arbres (Attaque, Défense,
 * Assistance — `AwakeningSubTypeValue` 0, 1, 2), chacun un nœud principal et
 * quatre secondaires. Les nœuds sont COMMUNS à tous les personnages, mais
 * chaque personnage a SES niveaux (`CCharacterData.m_PersonalGiftNodes`) et sa
 * monnaie propre (`PersonalGiftCurrency`, ses fragments ;
 * `RequirePersonalGiftAssetValue` vaut 0 partout au 08/12/2026).
 *
 * Le nœud principal n'a pas d'effet : son niveau borne celui des secondaires
 * (`GetPersonalGiftSubLevelLimit` = niveau du main requis) — d'où sa `value`
 * = son niveau, qui remplit le `{0}` de « Max level for all Sub Nodes: Lv. {0} ».
 * Le client les ignore en PvP et en RTA (`IsChaosGrowthExcludedContent`) ; le
 * moteur damage ne les émet pas (`UNMODELED_AWAKENING_TYPES`).
 */
import { loadTable, num } from '../lib/tables';
import { makeQuirkNodeBuilder, type QuirkTree } from './quirks';

/** `AwakeningSubTypeValue` du main → clé lisible de l'arbre. */
export const TREE_KEYS = ['attack', 'defense', 'assistance'];

export interface PersonalGiftFile {
  resetPrice: number;
  accountLevel: number;
  /** Donjon à terminer pour débloquer (`ClearDungeonID`, 0 = aucun). */
  clearDungeonId: number;
  trees: QuirkTree[];
}

export function buildPersonalGift(): PersonalGiftFile {
  const group = loadTable('CharacterAwakeningTemplet').find((g) => g.AwakeningType === 'PERSONAL');
  if (!group)
    throw new Error('personal-gift : aucun groupe PERSONAL dans CharacterAwakeningTemplet');
  const nodes = loadTable('CharacterAwakeningNodeTemplet').filter(
    (n) => n.AwakeningGroupID === group.AwakeningGroupID,
  );
  const buildNode = makeQuirkNodeBuilder();

  const trees: QuirkTree[] = nodes
    .filter((n) => n.AwakeningNodeType === 'ANT_MAIN')
    .sort((a, b) => num(a.AwakeningSubTypeValue) - num(b.AwakeningSubTypeValue))
    .map((main) => {
      const key = TREE_KEYS[num(main.AwakeningSubTypeValue)];
      if (!key) throw new Error(`personal-gift : arbre ${main.AwakeningSubTypeValue} inconnu`);
      const subtree = [main, ...nodes.filter((n) => n.RequireMainNodeID === main.ID)];
      return {
        key,
        mainId: num(main.ID),
        nodes: subtree.map((n) => {
          const node = buildNode(n);
          if (node.type !== 'main') return node;
          return { ...node, levels: node.levels.map((l) => ({ ...l, value: String(l.level) })) };
        }),
      };
    });

  return {
    resetPrice: num(group.ResetPrice),
    accountLevel: num(group.AccountLevel),
    clearDungeonId: num(group.ClearDungeonID),
    trees,
  };
}
