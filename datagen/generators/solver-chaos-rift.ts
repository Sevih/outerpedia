/**
 * Générateur SOLVER — `chaos-rift.json` : ce qu'il faut pour préparer un parcours du
 * Chaos Rift. Projection de `chaos-rift.json` (`chaos-rift.ts`, qui porte la lecture
 * du client), ajout du 22/12/2026, `schema` inchangé.
 *
 *   - `draws` : par `ChaosDungeonGroupID`, les combats proposés, par vague puis dans
 *     l'ordre de la table. Le joueur en joue UN par vague (2, 2 et 1 au choix en
 *     1.4.24), pas tous. Groupes 1 à 50 = Rift, 51 à 100 = Depths ;
 *   - `boss` : `DungeonID`, l'id du mode `chaos-rift` de `team-bosses.json` ;
 *   - `effects` : nombre d'effets de boss (`BuffSelectCount1`, sens présumé : le
 *     serveur les tire) ;
 *   - `gold`, `items` : la part FIXE de la récompense, au tier 1. Le client affiche
 *     chaque quantité × `tiers[n]` / 1000, arrondie en dessous (`ApplyRewardRatio`) ;
 *   - `dropUp` : le client affiche « taux de butin augmenté » (`ChaosBossDropRateCheck`) ;
 *   - `bosses[id].needs` : héros à aligner au minimum, tous exigés.
 */
import type { Row } from '../lib/tables';
import type { ChaosRiftFile } from './chaos-rift';
import { guaranteedAssets, idList, type RewardTables } from './solver-rewards';

export interface SolverChaosRiftFight {
  wave: number;
  boss: string;
  effects: number;
  gold: number;
  items: { id: string; count: number }[];
  dropUp?: true;
}

export interface SolverChaosRiftFile {
  heroUses: number;
  depthsGauge: number;
  entries: { daily: number; buy: number; price: number };
  tiers: Record<string, number>;
  effects: Record<string, { desc: { en: string }; icon: string }>;
  bosses: Record<string, { needs: { element: string; count: number }[] }>;
  draws: Record<string, SolverChaosRiftFight[]>;
}

/** Part fixe d'une récompense ; jette sur ce que `gold` et `items` ne savent pas dire. */
export function fixedReward(
  id: string,
  tables: RewardTables,
): Pick<SolverChaosRiftFight, 'gold' | 'items'> {
  const row = tables.rewards.get(id);
  if (!row) throw new Error(`solver chaos-rift : récompense ${id} absente`);
  let gold = 0;
  for (const a of guaranteedAssets(row, 'solver-chaos-rift.ts')) {
    if (a.type !== 'AT_GOLD' || a.min !== a.max)
      throw new Error(`solver chaos-rift : récompense ${id}, ${a.type} non prévu`);
    gold = a.min;
  }
  const items = idList(row.StaticGroupID).flatMap((g) => {
    const lines = tables.groups.get(g);
    if (!lines) throw new Error(`solver chaos-rift : groupe ${g} absent (récompense ${id})`);
    return lines.map((l) => {
      const count = Number(l.MinCount || 0);
      if (l.Type !== 'RIT_ITEM' || !l.TypeID || !count || count !== Number(l.MaxCount || 0))
        throw new Error(`solver chaos-rift : ligne ${l.ID} non prévue (récompense ${id})`);
      return { id: l.TypeID, count };
    });
  });
  return { gold, items };
}

export function buildSolverChaosRift(
  rift: ChaosRiftFile,
  /** `ChaosDungeonTemplet`. */
  fights: Row[],
  tables: RewardTables,
): SolverChaosRiftFile {
  const dropUp = new Set(fights.filter((r) => r.ChaosBossDropRateCheck === '1').map((r) => r.ID));
  const draws: SolverChaosRiftFile['draws'] = {};
  for (const [group, { waves }] of Object.entries(rift.groups))
    draws[group] = waves.flatMap(({ wave, choices }) =>
      choices.map((c) => {
        if (!c.reward) throw new Error(`solver chaos-rift : combat ${c.id} sans récompense`);
        return {
          wave,
          boss: c.dungeon,
          effects: c.bossBuffCount,
          ...fixedReward(c.reward, tables),
          ...(dropUp.has(c.id) ? { dropUp: true as const } : {}),
        };
      }),
    );
  const bosses: SolverChaosRiftFile['bosses'] = {};
  for (const [id, { restrictions }] of Object.entries(rift.dungeons))
    bosses[id] = {
      needs: restrictions.map((r) => {
        // `count` négatif = élément interdit : la forme ne le dit pas.
        if (r.type !== 'element' || !r.subType || r.count < 1)
          throw new Error(`solver chaos-rift : restriction ${r.type} ${r.count} (${id})`);
        return { element: `CET_${r.subType.toUpperCase()}`, count: r.count };
      }),
    };
  const { rules } = rift;
  return {
    heroUses: rules.characterUses,
    depthsGauge: rules.depthsGauge,
    entries: { daily: rules.dailyEntries, buy: rules.buyableEntries, price: rules.buyCost },
    tiers: Object.fromEntries(rift.tiers.map((t) => [String(t.tier), t.rewardRatio])),
    effects: Object.fromEntries(
      rift.bossBuffs.map((b) => [
        b.id,
        { desc: { en: (b.desc.en ?? '').replace(/<\/?color[^>]*>/gi, '') }, icon: b.icon },
      ]),
    ),
    bosses,
    draws,
  };
}
