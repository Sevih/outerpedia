/**
 * Lecture de la couche curée des items (`data/curated/items.json`). Module
 * public : l'écriture vit dans `lib/admin/item-curated-store.ts`.
 */
import type { ItemCurated } from '@datagen/curated/items';
import { loadCuratedJson } from './disk';

export type { ItemCurated };

export function loadItemCurated(): Record<string, ItemCurated> {
  return loadCuratedJson<Record<string, ItemCurated>>('curated/items.json', {});
}
