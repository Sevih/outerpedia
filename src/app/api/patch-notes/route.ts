import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getPatchPostsFor, patchPostsLang } from '@/lib/data/patch-posts';

const CACHE = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' };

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
  const lang = patchPostsLang(req.nextUrl.searchParams.get('lang') ?? '');
  const posts = getPatchPostsFor(lang);
  const id = req.nextUrl.searchParams.get('id');
  if (id === null)
    return NextResponse.json(
      { contents: Object.fromEntries(posts.map((p) => [p.id, p.content])) },
      { headers: CACHE },
    );
  const post = posts.find((p) => String(p.id) === id);
  if (!post) return NextResponse.json({ error: 'post inconnu' }, { status: 404 });
  return NextResponse.json({ content: post.content }, { headers: CACHE });
}
