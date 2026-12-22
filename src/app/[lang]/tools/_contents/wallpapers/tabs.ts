/**
 * Onglets DÉRIVÉS de la galerie, qui ne sont pas des catégories du catalogue.
 * Module SANS directive : partagé entre le wrapper serveur (qui les construit) et
 * la galerie cliente. Une constante exportée d'un module `'use client'` n'est,
 * côté serveur, qu'une référence client — Next refuse de la lire.
 */
import { majorPatch } from '@datagen/lib/version';
import type { Wallpaper, WallpapersData } from '@datagen/generators/wallpapers';

/** « Archivés » : retirés du jeu, toujours servis (rétention de `promote`). */
export const ARCHIVED = 'Archived';
/** « New » : apparus avec le dernier patch majeur, en PLUS de leur catégorie. */
export const NEW = 'New';

/** Entrée d'un onglet dérivé : garde sa catégorie d'origine (dossier de service). */
export type TabWallpaper = Wallpaper & { cat?: string };

/**
 * Répartit le catalogue en onglets, dans l'ordre d'affichage. Une entrée
 * `retired` QUITTE sa catégorie pour « Archivés » ; une nouveauté du patch majeur
 * de `gameVersion` (hotfix compris) est COPIÉE dans « New ». Au patch majeur
 * suivant l'onglet se vide de lui-même ; vide, un onglet n'est pas rendu.
 */
export function wallpaperTabs(
  source: WallpapersData,
  order: readonly string[],
  gameVersion: string,
): Array<{ key: string; items: TabWallpaper[] }> {
  const patch = majorPatch(gameVersion);
  const fresh: TabWallpaper[] = [];
  const archived: TabWallpaper[] = [];
  const tabs = order.map((cat) => {
    const items: TabWallpaper[] = [];
    for (const w of source[cat] ?? []) {
      if (w.retired) {
        archived.push({ ...w, cat });
        continue;
      }
      items.push(w);
      if (patch && majorPatch(w.since) === patch) fresh.push({ ...w, cat });
    }
    return { key: cat, items };
  });
  return [{ key: NEW, items: fresh }, ...tabs, { key: ARCHIVED, items: archived }].filter(
    (t) => t.items.length > 0,
  );
}
