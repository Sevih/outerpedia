/**
 * HTML EN CACHE CHEZ CLOUDFLARE — la liste des pages que la règle de cache de
 * la zone rend « éligibles », et leur purge depuis le process de prod.
 *
 * La règle vit dans le dashboard Cloudflare (Caching › Cache Rules, « HTML
 * phase 1 ») : hôtes de langue derrière Cloudflare, chemins ci-dessous, requêtes
 * `_rsc` et en-tête `RSC` exclus, query ignorée dans la clé (un seul HTML par
 * page, les filtres se lisent dans le navigateur). Durée : le `s-maxage` de
 * Next. Elle et cette liste vont ENSEMBLE : un chemin ajouté à l'une s'ajoute à
 * l'autre (diagnostic perf du 17/12, point 1, sevih-tool/docs/perf-web-vitals).
 *
 * Purge au DÉPLOIEMENT : par hôte, dans `scripts/deploy.sh` (sevih-tool). Ici,
 * la purge des pages qui changent SANS déploiement : bascule de 00:05 UTC
 * (`/api/revalidate`) et coupons du bot (`/api/internal/coupons`).
 */
import { request } from 'node:http';
import { LANGS, type Lang } from '@/lib/i18n/config';
import { buildUrl, LANG_ROUTING } from '@/lib/site';

/** Chemins éligibles au cache de Cloudflare (même liste que la règle). */
export const CDN_HTML_PATHS = [
  '/',
  '/characters',
  '/tierlist',
  '/tierlistpve',
  '/tierlistpvp',
  '/patch-history',
] as const;

export type CdnHtmlPath = (typeof CDN_HTML_PATHS)[number];

/** Langues dont l'hôte ne passe PAS par Cloudflare (DNS sans proxy) : rien à purger. */
const OFF_CDN_LANGS: ReadonlySet<Lang> = new Set<Lang>(['zh']);

/**
 * Hôtes servis derrière Cloudflare, en routage par sous-domaine seulement :
 * en dev et en staging (routage par chemin) il n'y a pas de cache à purger, et
 * un `next start` local qui porte les vraies clés ne purge pas la prod.
 */
export function cdnHtmlHosts(): string[] {
  if (LANG_ROUTING !== 'subdomain') return [];
  return LANGS.filter((l) => !OFF_CDN_LANGS.has(l)).map((l) => new URL(buildUrl(l)).host);
}

/** URL exactes des copies en cache (`/` final compris : c'est la clé de Cloudflare). */
export function cdnHtmlUrls(paths: readonly CdnHtmlPath[], hosts = cdnHtmlHosts()): string[] {
  return hosts.flatMap((h) => paths.map((p) => `https://${h}${p}`));
}

/**
 * Demande la page au process lui-même, sous l'hôte public, jusqu'à ce que Next
 * ne la serve plus périmée. Sans ça, après `revalidatePath`, la première visite
 * qui suit la purge pourrait recevoir l'ancienne version (servie pendant la
 * régénération) et Cloudflare la garderait pour tout son `s-maxage`.
 * Exportée pour les tests (port, délais).
 */
export async function warm(
  host: string,
  path: string,
  { port = Number(process.env.PORT ?? 3000), timeoutMs = 15_000, pauseMs = 1500 } = {},
): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const state = await cacheState(host, path, port, timeoutMs);
    if (state !== 'STALE') return;
    await new Promise((r) => setTimeout(r, pauseMs));
  }
}

/**
 * Un GET local, résolu dans TOUS les cas (R-288) : réponse lue jusqu'au bout,
 * coupée en plein corps, corps qui cale (le délai détruit la requête), refus
 * de connexion. Une fois les en-têtes reçus, Node ne signale plus une coupure
 * que par « error » / « close » de la RÉPONSE : écouter « end » seul laissait
 * la promesse en attente, et `/api/revalidate` avec.
 */
function cacheState(
  host: string,
  path: string,
  port: number,
  timeoutMs: number,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    let done = false;
    const settle = (v: string | undefined) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const req = request(
      { host: '127.0.0.1', port, path, method: 'GET', headers: { host }, timeout: timeoutMs },
      (res) => {
        const state = String(res.headers['x-nextjs-cache'] ?? '');
        res.on('end', () => settle(state));
        res.on('error', () => settle(undefined));
        res.on('close', () => settle(res.complete ? state : undefined));
        res.resume();
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => settle(undefined));
    req.on('close', () => settle(undefined));
    req.end();
  });
}

/**
 * Régénère puis purge `paths` sur chaque hôte derrière Cloudflare. À appeler
 * APRÈS `revalidatePath`. Ne jette jamais : l'échec revient en clair, et le
 * `s-maxage` de la page borne le retard.
 */
export async function refreshCdnHtml(
  paths: readonly CdnHtmlPath[],
): Promise<{ purged: boolean; error?: string }> {
  const hosts = cdnHtmlHosts();
  // Dev, staging : pas de cache Cloudflare, rien à dire.
  if (!hosts.length || !paths.length) return { purged: false };
  const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID } = process.env;
  if (!CLOUDFLARE_API_TOKEN || !CLOUDFLARE_ZONE_ID)
    return { purged: false, error: 'purge HTML sautée (CLOUDFLARE_* absents).' };
  await Promise.all(hosts.flatMap((h) => paths.map((p) => warm(h, p))));
  try {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${CLOUDFLARE_ZONE_ID}/purge_cache`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ files: cdnHtmlUrls(paths, hosts) }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!r.ok) return { purged: false, error: `purge HTML en échec (HTTP ${r.status}).` };
  } catch (e) {
    return { purged: false, error: `purge HTML en échec : ${(e as Error).message}` };
  }
  return { purged: true };
}
