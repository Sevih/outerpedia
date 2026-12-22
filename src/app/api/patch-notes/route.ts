import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { getPatchPostsFor, patchPostsLang } from '@/lib/data/patch-posts';

const CACHE = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' };

// Un refus ne se garde nulle part : Cloudflare met un 404 en cache par défaut.
const NO_STORE = { 'Cache-Control': 'no-store' };

// Toute une langue pèse 3 à 4 Mo et Cloudflare ne garde pas cette route
// (`cf-cache-status: DYNAMIC`, 22/12/2026) : le navigateur ne la demande qu'une
// fois par page, six fois par minute suffisent.
const wholeLimited = createRateLimiter({ max: 6 });
const postLimited = createRateLimiter({ max: 120 });

/**
 * Texte (HTML) des posts Major9, hors de la page `/patch-history` qui n'envoie
 * plus que titres, dates, types et slugs (diagnostic perf du 17/12, point 5 :
 * 4,6 Mo de HTML).
 * - `?lang=jp&id=123` : `{ content }` d'un post, à son ouverture ;
 * - `?lang=jp` : `{ contents: { [id]: html } }` de toute la langue, pour la
 *   recherche dans le texte (première frappe).
 * Une langue sans posts propres (fr, es, zh) retombe sur l'anglais, comme la page.
 * Données du dépôt, changées au déploiement seulement.
 */
export function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if ((id === null ? wholeLimited : postLimited)(clientIp(req)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: NO_STORE });
  const lang = patchPostsLang(req.nextUrl.searchParams.get('lang') ?? '');
  const posts = getPatchPostsFor(lang);
  if (id === null)
    return NextResponse.json(
      { contents: Object.fromEntries(posts.map((p) => [p.id, p.content])) },
      { headers: CACHE },
    );
  const post = posts.find((p) => String(p.id) === id);
  if (!post)
    return NextResponse.json({ error: 'post inconnu' }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ content: post.content }, { headers: CACHE });
}
