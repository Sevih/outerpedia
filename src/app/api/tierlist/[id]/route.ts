import { NextResponse } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { getDbConnection } from '@/lib/db';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import { ensureTable, purgeIfDue, touch, ID_RE } from '../_store';

export const dynamic = 'force-dynamic';

// Chaque lecture hors cache ouvre une connexion MySQL, même pour un id inventé.
const rateLimited = createRateLimiter({ max: 60 });

/** GET /api/tierlist/[id] → { z } (la tier-list encodée) ou 404. Porté tel quel. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: 'bad_id' }, { status: 400 });
  if (rateLimited(clientIp(request)))
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const conn = await getDbConnection();
  if (!conn) return NextResponse.json({ error: 'storage_unavailable' }, { status: 503 });
  try {
    await ensureTable(conn);
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT payload FROM tier_lists WHERE id = ? LIMIT 1',
      [id],
    );
    const row = rows[0];
    if (!row) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    await touch(conn, id);
    return NextResponse.json(
      { z: row.payload as string },
      { headers: { 'Cache-Control': 'public, max-age=300' } },
    );
  } catch (err) {
    console.error('[tierlist] lecture en échec', err);
    return NextResponse.json({ error: 'storage_error' }, { status: 500 });
  } finally {
    // La réponse est calculée : la purge du jour passe sur cette connexion
    // avant de la rendre (sans effet si la table n'est pas prête).
    await purgeIfDue(conn);
    await conn.end().catch(() => {});
  }
}
