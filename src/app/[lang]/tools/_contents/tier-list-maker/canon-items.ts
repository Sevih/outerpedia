/**
 * Clés des trois pools du Tier List Maker, sans libellés : ce que lit le canon
 * de partage (`buildCanon`). Sert aux tests du canon figé (`canon-order.json`).
 */
import { getEquipmentEe } from '@/lib/data/equipment-ee';
import { buildBossItems } from './boss-items';
import { buildCharacterItems } from './character-items';
import type { CanonItem } from './share-codec';

export function currentCanonItems(): {
  characters: CanonItem[];
  ee: CanonItem[];
  bosses: CanonItem[];
} {
  return {
    characters: buildCharacterItems('en').map(({ key, isFusion }) => ({ key, isFusion })),
    ee: Object.values<{ character: string }>(getEquipmentEe()).map((e) => ({
      key: `e${e.character}`,
    })),
    bosses: buildBossItems('en').map(({ key }) => ({ key })),
  };
}
