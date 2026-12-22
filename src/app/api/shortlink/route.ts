import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';
import { createRateLimiter, createWriteQuota, clientIp } from '@/lib/rate-limit';
import { ensureTable, isInternalPath, pathId, purgeIfDue, MAX_PATH } from '@/lib/short-links';

export const dynamic = 'force-dynamic';

/**
 * POST { path } → stocke le chemin INTERNE, répond { id } (à mettre dans
 * `/s/[id]`). Sans BDD configurée (dev) : 503, le client garde son lien long
 * `?z=` autoporté — même dégradation que le partage tier-list.
 */

// Par adresse : 10 par minute, bien sous le quota global (deux adresses
// suffisaient à l'épuiser pour tout le monde), et 200 par jour, pour qu'une
// seule adresse ne remplisse pas la table.
const perMinute = createRateLimiter({ max: 10 });
const perDay = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: 200, maxEntries: 5000 });
// 60 lignes nouvelles par minute au plus, toutes IP confondues : un partage
// est un geste ponctuel (l'ancien site n'avait gardé que quelques dizaines de
// liens en tout), le plafond ne se voit qu'en cas de flot. Refusé, le client
// garde son lien long `?z=`.
const writeQuotaExceeded = createWriteQuota({ max: 60 });

export async function POST(request: Request) {
  const ip = clientIp(request);
  if (perMinute(ip) || perDay(ip)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  let path: unknown;
  try {
    path = ((await request.json()) as { path?: unknown })?.path;
  } catch {
    return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  }
  if (typeof path !== 'string' || path.length > MAX_PATH || !isInternalPath(path)) {
    return NextResponse.json({ error: 'bad_path' }, { status: 400 });
  }

  if (writeQuotaExceeded()) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const conn = await getDbConnection();
  if (!conn) return NextResponse.json({ error: 'storage_unavailable' }, { status: 503 });
  try {
    await ensureTable(conn);
    const id = pathId(path);
    // Même chemin ⇒ même id ; l'upsert rend l'appel idempotent. Re-partager un
    // lien existant, c'est qu'il circule encore : il repart pour 12 mois.
    await conn.execute(
      'INSERT INTO short_links (id, path) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_access = CURRENT_TIMESTAMP',
      [id, path],
    );
    return NextResponse.json({ id });
  } catch (err) {
    console.error('[shortlink] écriture en échec', err);
    return NextResponse.json({ error: 'storage_error' }, { status: 500 });
  } finally {
    // La réponse est calculée : la purge du jour passe sur cette connexion
    // avant de la rendre (sans effet si la table n'est pas prête).
    await purgeIfDue(conn);
    await conn.end().catch(() => {});
  }
}
