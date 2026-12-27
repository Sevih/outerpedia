/**
 * Accès au CHAOS RIFT (`data/generated/chaos-rift.json`) — catégorie de guides
 * chaos-rift : Tiers, effets de boss, et pour chaque boss les vagues où le
 * serveur peut le proposer (mode normal et Depths).
 */
import type { ChaosRiftFile } from '@contracts';
import chaosRiftData from '@data/generated/chaos-rift.json';

const CHAOS_RIFT = chaosRiftData as unknown as ChaosRiftFile;

export function getChaosRift(): ChaosRiftFile {
  return CHAOS_RIFT;
}
