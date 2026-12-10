/**
 * Accès au CHAOS RIFT (`data/generated/chaos-rift.json`) — catégorie de guides
 * chaos-rift : Tiers, effets de boss, et pour chaque boss les vagues où le
 * serveur peut le proposer (mode normal et Depths).
 */
import type { ChaosRiftChoice, ChaosRiftFile } from '@contracts';
import chaosRiftData from '@data/generated/chaos-rift.json';

const CHAOS_RIFT = chaosRiftData as unknown as ChaosRiftFile;

export function getChaosRift(): ChaosRiftFile {
  return CHAOS_RIFT;
}

export type ChaosRiftModeKey = keyof ChaosRiftFile['modes'];

/** Où un donjon du Rift peut sortir : vagues par mode, nombre d'effets de boss. */
export interface ChaosRiftAppearance {
  dungeon: string;
  waves: Record<ChaosRiftModeKey, number[]>;
  /** Nombres d'effets de boss tirés pour ce donjon (0, 1 ou 2), toutes vagues confondues. */
  bossBuffCounts: number[];
  /** Vignette du jeu (`T_Chaos_Lift_*`), la première rencontrée. */
  image?: string;
}

/** Les donjons du Rift, triés par id, avec leurs apparitions dans les pools. */
export function chaosRiftAppearances(): ChaosRiftAppearance[] {
  const byDungeon = new Map<string, ChaosRiftAppearance>();
  const add = (mode: ChaosRiftModeKey, wave: number, choice: ChaosRiftChoice) => {
    let a = byDungeon.get(choice.dungeon);
    if (!a) {
      a = { dungeon: choice.dungeon, waves: { normal: [], depths: [] }, bossBuffCounts: [] };
      byDungeon.set(choice.dungeon, a);
    }
    if (!a.waves[mode].includes(wave)) a.waves[mode].push(wave);
    if (!a.bossBuffCounts.includes(choice.bossBuffCount))
      a.bossBuffCounts.push(choice.bossBuffCount);
    if (!a.image && choice.image) a.image = choice.image;
  };
  for (const mode of Object.keys(CHAOS_RIFT.modes) as ChaosRiftModeKey[]) {
    for (const { group } of CHAOS_RIFT.modes[mode].pool) {
      const g = CHAOS_RIFT.groups[group];
      if (!g) throw new Error(`chaos-rift : groupe « ${group} » du pool ${mode} absent de groups.`);
      for (const w of g.waves) for (const c of w.choices) add(mode, w.wave, c);
    }
  }
  const out = [...byDungeon.values()];
  for (const a of out) {
    a.waves.normal.sort((x, y) => x - y);
    a.waves.depths.sort((x, y) => x - y);
    a.bossBuffCounts.sort((x, y) => x - y);
  }
  return out.sort((a, b) => a.dungeon.localeCompare(b.dungeon));
}
