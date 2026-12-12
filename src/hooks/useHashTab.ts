'use client';

import { useUrlSlice } from '@/hooks/useUrlSlice';
import { readHashParam, writeHashParam } from '@/lib/url-hash';

/**
 * Onglet d'une page de guides dont le HASH est la source de vérité
 * (`#<urlKey>=<clé>`, cf. `url-hash`) : un lien partagé ou un rechargement
 * rouvre le même onglet. Même politique que `SegmentedTabs` (le `?param` de
 * `useUrlTab` sert les pages hors guides).
 *
 * - Écriture par `history.replaceState` : un clic n'ajoute pas d'entrée
 *   d'historique.
 * - Le premier onglet est le défaut : le choisir retire le paramètre, l'URL
 *   reste propre.
 * - Une clé inconnue (lien ancien, onglet disparu) retombe sur le défaut.
 *
 * Snapshot serveur `null` : le HTML statique rend le défaut, l'onglet du lien
 * s'affiche après hydratation.
 */
export function useHashTab(keys: readonly string[], urlKey: string) {
  const hashValue = useUrlSlice('hashchange', () => readHashParam(urlKey));
  const active = hashValue && keys.includes(hashValue) ? hashValue : keys[0];
  const select = (key: string) => writeHashParam(urlKey, key === keys[0] ? null : key);
  return [active, select] as const;
}
