import type { RowDataPacket } from 'mysql2';
import { getDbConnection, type DbConnection } from '@/lib/db';
import {
  coerceSyncState,
  type SyncState,
} from '@/app/[lang]/tools/_contents/progress-tracker/sync';

/**
 * État de la synchronisation du tracker : UNE ligne, réécrite à chaque envoi
 * (rien à purger). L'app crée la table au premier accès, comme celles de
 * partage. En dev sans base, un fichier local la remplace (`_dev-store.ts`).
 */
let tableReady: Promise<unknown> | null = null;

function ensureTable(conn: DbConnection): Promise<unknown> {
  tableReady ??= conn
    .query(
      `CREATE TABLE IF NOT EXISTS tracker_sync (
         id TINYINT NOT NULL PRIMARY KEY,
         state VARCHAR(16384) NOT NULL,
         updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=ascii`,
    )
    .catch((err: unknown) => {
      tableReady = null;
      throw err;
    });
  return tableReady;
}

const parse = (raw: unknown): SyncState => {
  try {
    return coerceSyncState(JSON.parse(String(raw)));
  } catch {
    return {};
  }
};

/** Le fichier de dev ; hors dev, la branche disparaît du build. */
async function devStore() {
  if (process.env.NODE_ENV !== 'development') return null;
  return import('./_dev-store');
}

/** `null` : stockage indisponible. */
export async function readState(): Promise<SyncState | null> {
  const dev = process.env.DB_HOST ? null : await devStore();
  if (dev) return parse(await dev.readRaw());
  const conn = await getDbConnection();
  if (!conn) return null;
  try {
    await ensureTable(conn);
    const [rows] = await conn.query<RowDataPacket[]>('SELECT state FROM tracker_sync WHERE id = 1');
    return rows.length ? parse(rows[0].state) : {};
  } catch (err) {
    console.error('[tracker-sync] lecture en échec', err);
    return null;
  } finally {
    await conn.end().catch(() => {});
  }
}

/** Applique `merge` à l'état, sous verrou, et rend le nouvel état. `null` : stockage indisponible. */
export async function updateState(
  merge: (state: SyncState) => SyncState,
): Promise<SyncState | null> {
  const dev = process.env.DB_HOST ? null : await devStore();
  if (dev) {
    let next: SyncState = {};
    await dev.updateRaw((raw) => JSON.stringify((next = merge(parse(raw)))));
    return next;
  }
  const conn = await getDbConnection();
  if (!conn) return null;
  try {
    await ensureTable(conn);
    // La ligne existe avant le verrou : deux premiers envois ne se croisent pas.
    await conn.query("INSERT IGNORE INTO tracker_sync (id, state) VALUES (1, '{}')");
    await conn.query('START TRANSACTION');
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT state FROM tracker_sync WHERE id = 1 FOR UPDATE',
    );
    const next = merge(parse(rows[0]?.state));
    await conn.execute('UPDATE tracker_sync SET state = ? WHERE id = 1', [JSON.stringify(next)]);
    await conn.query('COMMIT');
    return next;
  } catch (err) {
    // Fermer la connexion annule la transaction ouverte.
    console.error('[tracker-sync] écriture en échec', err);
    return null;
  } finally {
    await conn.end().catch(() => {});
  }
}
