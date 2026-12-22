/**
 * Lecture mémoïsée d'un fichier, RELUE dès qu'il change (mtime + taille).
 *
 * quick importe les modules de datagen dans un processus qui vit des heures et
 * réécrit ces fichiers en route (intégration d'un perso, extraction d'un patch) :
 * un cache sans échéance y servait l'état du premier appel jusqu'au redémarrage.
 */
import { statSync } from 'node:fs';

/** `read` n'est rappelé que si le fichier a changé, apparu ou disparu depuis. */
export function cachedByFile<T>(path: string, read: (path: string) => T): () => T {
  let cache: { stamp: string; data: T } | undefined;
  return () => {
    const st = statSync(path, { throwIfNoEntry: false });
    const stamp = st ? `${st.mtimeMs}:${st.size}` : 'absent';
    if (cache?.stamp !== stamp) cache = { stamp, data: read(path) };
    return cache.data;
  };
}
