/**
 * PUBLICATION RUNTIME des JSON curés : pousse un fichier de `data/curated/` sur
 * R2 (namespace `data/`) et purge l'edge — appelée par la sauvegarde admin (et
 * l'ancien réimport). C'est ce qui permet aux loaders runtime de `lib/home`
 * (bannières, événements) de servir une édition SANS redéploiement du site.
 *
 * PAS les coupons : depuis le 25/09/2026, leur copie R2 est la SOURCE DE VÉRITÉ
 * (le staff en ajoute depuis Discord) et ne s'écrit que conditionnellement, par
 * `lib/data/live-coupons` — pousser le fichier local l'écraserait.
 *
 * Écriture CONDITIONNELLE, comme les coupons : `etag` est celui de la copie R2
 * lue avant d'enregistrer. Si l'autre PC a publié entre-temps, rien n'est écrasé.
 * `s-maxage` COURT (10 min) : donnée vive, pas un asset quasi-immuable — même si
 * la purge échoue, l'edge se rafraîchit seul.
 * Fraîcheur pire cas SANS purge : 10 min d'edge + 10 min de cache fetch Next.
 *
 * Ne jette jamais : la sauvegarde LOCALE a déjà réussi, l'appelant relaie
 * l'éventuel échec de publication (l'admin le lit et republie).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { purgeEdge, putR2Object, RUNTIME_CACHE_CONTROL } from '@/lib/r2';

/**
 * Fichiers curés publiés en runtime (`data/curated/<name>` → clé `data/<name>`).
 * AUSSI copiés dans le staging par `assets:collect` : le flux `pnpm commit`
 * (→ `pnpm images`) resynchronise R2 même quand une édition a contourné le
 * Save admin.
 */
export const RUNTIME_DATA_FILES = ['banner.json', 'events.json'] as const;

export interface RuntimePublishResult {
  ok: boolean;
  /** Purge edge effectuée (sans elle, l'edge se rafraîchit seul en ≤ 10 min). */
  purged: boolean;
  error?: string;
}

/** Pousse `data/curated/<name>` vers la clé bucket `data/<name>` + purge edge. */
async function publishRuntimeJson(name: string, etag: string): Promise<RuntimePublishResult> {
  const key = `data/${name}`;
  try {
    const put = await putR2Object(
      key,
      readFileSync(resolve(process.cwd(), 'data/curated', name), 'utf8'),
      {
        ifMatch: etag,
        contentType: 'application/json; charset=utf-8',
        cacheControl: RUNTIME_CACHE_CONTROL,
      },
    );
    if (put === 'conflict')
      return { ok: false, purged: false, error: 'l’autre PC vient de publier, rien n’est écrasé.' };
  } catch (e: unknown) {
    return { ok: false, purged: false, error: e instanceof Error ? e.message : String(e) };
  }
  // Purge edge de la seule URL — sans jeton, le s-maxage court borne le retard.
  return { ok: true, ...(await purgeEdge(key)) };
}

export const publishBanners = (etag: string): Promise<RuntimePublishResult> =>
  publishRuntimeJson('banner.json', etag);
export const publishEvents = (etag: string): Promise<RuntimePublishResult> =>
  publishRuntimeJson('events.json', etag);
