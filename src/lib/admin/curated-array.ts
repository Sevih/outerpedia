import { readCuratedJson } from '@datagen/lib/json';

/**
 * Une LISTE curée (`changelog.json`, `banner.json`…) : fichier absent, liste
 * vide ; JSON cassé ou autre chose qu'une liste, une erreur qui nomme le
 * fichier. La rendre vide ferait réécrire le fichier sans rien de ce qu'il
 * portait, au premier enregistrement.
 */
export function readCuratedArray<T>(path: string): T[] {
  const data = readCuratedJson<unknown>(path);
  if (data === undefined) return [];
  if (!Array.isArray(data)) throw new Error(`${path} : une liste JSON est attendue`);
  return data as T[];
}
