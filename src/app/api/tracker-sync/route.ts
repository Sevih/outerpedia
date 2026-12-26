import { NextResponse } from 'next/server';
import { bearerMatches } from '@/lib/internal-auth';
import { clientIp, createRateLimiter } from '@/lib/rate-limit';
import {
  SYNC_MAX_AHEAD_MS,
  SYNC_MAX_BYTES,
  SYNC_VERSION,
  currentPreferences,
  currentSyncState,
  mergeDeposit,
  mergeSyncState,
  parseDeposit,
  parseSyncPayload,
  type SyncResponse,
} from '@/app/[lang]/tools/_contents/progress-tracker/sync';
import { readState, updateState } from './_store';

/**
 * Synchronisation du Progress Tracker (contrat : `progress-tracker/sync.ts`).
 * Route JOIGNABLE D'INTERNET, à deux clés : l'une envoie l'état (POST), l'autre,
 * celle des navigateurs, le lit (GET) et n'écrit QUE les préférences (PUT). Sans clé valable, ou sans configuration, elle répond 404 à vide, AVANT
 * de lire le corps et d'ouvrir la base : un inconnu ne prend aucune des
 * connexions des partages.
 */
export const dynamic = 'force-dynamic';

const WRITE_KEY = 'TRACKER_SYNC_WRITE_KEY';
const READ_KEY = 'TRACKER_SYNC_READ_KEY';

const limited = {
  read: createRateLimiter({ max: 30 }),
  write: createRateLimiter({ max: 30 }),
  deposit: createRateLimiter({ max: 30 }),
};

const NO_STORE = { 'Cache-Control': 'no-store' };
const notFound = () => new Response(null, { status: 404, headers: NO_STORE });
/** Chaque réponse porte l'heure du serveur : l'expéditeur peut s'y recaler. */
const json = (body: object, status = 200) =>
  NextResponse.json({ now: Date.now(), ...body }, { status, headers: NO_STORE });

/**
 * La requête porte-t-elle la clé `envName` ? Deux clés égales ferment la route :
 * celle collée dans un navigateur enverrait aussi des comptes.
 */
const allowed = (request: Request, envName: string) =>
  process.env[WRITE_KEY] !== process.env[READ_KEY] && bearerMatches(request, envName);

/** Corps en texte, `null` au-delà de `max` octets (la lecture s'arrête là). */
async function readBounded(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > max) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString('utf8');
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
}

/** Corps JSON lu par `parse`, ou la réponse de refus. */
async function readBody<T>(
  request: Request,
  parse: (raw: unknown) => T | undefined,
): Promise<T | Response> {
  const text = await readBounded(request, SYNC_MAX_BYTES);
  if (text === null) return json({ error: 'too_large' }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  return parse(raw) ?? json({ error: 'bad_request' }, 400);
}

export async function GET(request: Request) {
  if (!allowed(request, READ_KEY)) return notFound();
  if (limited.read(clientIp(request))) return json({ error: 'rate_limited' }, 429);
  const state = await readState();
  if (!state) return json({ error: 'storage_unavailable' }, 503);
  const now = Date.now();
  return json({
    version: SYNC_VERSION,
    now,
    cycles: currentSyncState(state, now),
    settings: state.settings,
    preferences: currentPreferences(state),
  } satisfies SyncResponse);
}

export async function POST(request: Request) {
  if (!allowed(request, WRITE_KEY)) return notFound();
  if (limited.write(clientIp(request))) return json({ error: 'rate_limited' }, 429);

  const payload = await readBody(request, parseSyncPayload);
  if (payload instanceof Response) return payload;
  const now = Date.now();
  if (payload.at > now + SYNC_MAX_AHEAD_MS) return json({ error: 'at_in_future' }, 400);
  // Horloge de l'expéditeur en avance : ramenée à celle du serveur, sinon un
  // compte de 23 h 57 irait dans le cycle du lendemain et y masquerait les suivants.
  payload.at = Math.min(payload.at, now);

  const state = await updateState((prev) => mergeSyncState(prev, payload));
  if (!state) return json({ error: 'storage_unavailable' }, 503);
  return json({ ok: true, unknown: payload.unknown, preferences: currentPreferences(state) });
}

/** Préférences d'un navigateur : le SEUL droit d'écriture de sa clé. */
export async function PUT(request: Request) {
  if (!allowed(request, READ_KEY)) return notFound();
  if (limited.deposit(clientIp(request))) return json({ error: 'rate_limited' }, 429);
  const deposit = await readBody(request, parseDeposit);
  if (deposit instanceof Response) return deposit;
  if (!(await updateState((prev) => mergeDeposit(prev, deposit, Date.now()))))
    return json({ error: 'storage_unavailable' }, 503);
  return json({ ok: true, unknown: deposit.unknown });
}
