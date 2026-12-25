/** Route joignable d'Internet : fermeture sans clé, bornes, et écriture en une ligne. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  state: null as string | null,
  available: true,
  fail: null as RegExp | null,
  opened: 0,
  ended: 0,
  sql: [] as string[],
}));
vi.mock('@/lib/db', () => {
  const run = async (sql: string, params?: unknown[]) => {
    db.sql.push(sql);
    if (db.fail?.test(sql)) throw new Error('BDD');
    if (sql.startsWith('INSERT IGNORE')) db.state ??= '{}';
    if (sql.startsWith('UPDATE')) db.state = String(params![0]);
    return sql.startsWith('SELECT')
      ? [db.state === null ? [] : [{ state: db.state }], []]
      : [[], []];
  };
  return {
    getDbConnection: async () => {
      if (!db.available) return null;
      db.opened += 1;
      return { query: run, execute: run, end: async () => void (db.ended += 1) };
    },
  };
});

const WRITE = 'w'.repeat(43);
const READ = 'r'.repeat(43);
const NOW = Date.UTC(2026, 11, 25, 12);
const ID = 'free-recruit-custom';
const URL_ = 'http://localhost/api/tracker-sync';

let route: typeof import('./route');
beforeEach(async () => {
  vi.resetModules(); // limiteurs et table mémoïsée neufs
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.stubEnv('TRACKER_SYNC_WRITE_KEY', WRITE);
  vi.stubEnv('TRACKER_SYNC_READ_KEY', READ);
  Object.assign(db, { state: null, available: true, fail: null, opened: 0, ended: 0, sql: [] });
  route = await import('./route');
});
afterEach(() => {
  expect(db.ended).toBe(db.opened);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const auth = (key?: string): Record<string, string> =>
  key === undefined ? {} : { Authorization: `Bearer ${key}` };
const post = (body: unknown, key: string | undefined = WRITE) =>
  route.POST(
    new Request(URL_, {
      method: 'POST',
      headers: auth(key),
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
const get = (key: string | undefined = READ) =>
  route.GET(new Request(URL_, { headers: auth(key) }));
const sent = (tasks: object, at = NOW) => ({ version: 1, at, tasks });

describe('sans clé valable : 404 vide, sans ouvrir la base', () => {
  it.each([
    ['aucune', ''],
    ['fausse', 'x'.repeat(43)],
    ['celle de l’autre sens', null],
  ])('%s', async (_, key) => {
    for (const res of [
      await post(sent({ daily: { [ID]: 1 } }), key ?? READ),
      await get(key ?? WRITE),
    ]) {
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(db.opened).toBe(0);
  });

  it('sans en-tête, non configurée, ou clé trop courte', async () => {
    expect((await route.GET(new Request(URL_))).status).toBe(404);
    vi.stubEnv('TRACKER_SYNC_READ_KEY', '');
    expect((await get('')).status).toBe(404);
    vi.stubEnv('TRACKER_SYNC_READ_KEY', 'court');
    expect((await get('court')).status).toBe(404);
  });
});

it('deux clés égales : route fermée dans les deux sens', async () => {
  vi.stubEnv('TRACKER_SYNC_READ_KEY', WRITE);
  expect((await post(sent({}))).status).toBe(404);
  expect((await get(WRITE)).status).toBe(404);
  expect(db.opened).toBe(0);
});

/** Lundi 1er février 2027, 00:00 UTC : jour, semaine et mois changent ensemble. */
describe('horloge de l’expéditeur en avance au changement de cycle', () => {
  const MIDNIGHT = Date.UTC(2027, 1, 1);
  it.each([
    ['daily', ID, Date.UTC(2027, 0, 31)],
    ['weekly', 'arena-battle', Date.UTC(2027, 0, 25)],
    ['monthly', 'skyward-tower-100', Date.UTC(2027, 0, 1)],
  ])('%s', async (type, id, before) => {
    const now = MIDNIGHT - 3 * 60_000;
    vi.setSystemTime(now);
    expect((await post(sent({ [type]: { [id]: 1 } }, MIDNIGHT + 60_000))).status).toBe(200);
    expect((await (await get()).json()).cycles).toEqual({
      [type]: { cycle: before, at: now, counts: { [id]: 1 } },
    });

    // Minuit passé : le compte de la veille n'est plus rendu, l'envoi à l'heure est pris.
    vi.setSystemTime(MIDNIGHT + 30_000);
    expect((await (await get()).json()).cycles).toEqual({});
    await post(sent({ [type]: { [id]: 0 } }, MIDNIGHT + 30_000));
    expect((await (await get()).json()).cycles).toEqual({
      [type]: { cycle: MIDNIGHT, at: MIDNIGHT + 30_000, counts: { [id]: 0 } },
    });
  });
});

describe('aller-retour', () => {
  it('un envoi partiel se relit, l’autre id garde sa valeur', async () => {
    const res = await post(sent({ daily: { [ID]: 1, inconnu: 3 } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ now: NOW, ok: true, unknown: ['daily/inconnu'] });
    vi.setSystemTime(NOW + 1000);
    await post(sent({ daily: { 'chaos-rift': 1 } }, NOW + 1000));
    const read = await get();
    expect(read.headers.get('cache-control')).toBe('no-store');
    expect(await read.json()).toEqual({
      version: 1,
      now: NOW + 1000,
      cycles: {
        daily: {
          cycle: Date.UTC(2026, 11, 25),
          at: NOW + 1000,
          counts: { [ID]: 1, 'chaos-rift': 1 },
        },
      },
    });
    expect(db.sql.filter((s) => s.startsWith('CREATE'))).toHaveLength(1);
  });

  it('réglages : rendus encore quand tous les cycles sont passés', async () => {
    const values = { hasTerminusSupportPack: true, hasVeronicaPremiumPack: false };
    const body = { ...sent({ daily: { [ID]: 1 } }), settings: values };
    expect((await post(body)).status).toBe(200);
    vi.setSystemTime(NOW + 40 * 86_400_000);
    const read = await (await get()).json();
    expect(read.cycles).toEqual({});
    expect(read.settings).toEqual({ at: NOW, values });
    expect((await post({ ...sent({}), settings: { hasTerminusSupportPack: 'oui' } })).status).toBe(
      400,
    );
  });

  it('rien d’envoyé : cycles vides', async () => {
    expect((await (await get()).json()).cycles).toEqual({});
  });
});

describe('refus', () => {
  it.each([
    ['JSON illisible', '{', 400],
    ['forme', { version: 9 }, 400],
    ['heure trop en avance', sent({}, NOW + 6 * 60_000), 400],
    ['trop gros', 'x'.repeat(9000), 413],
  ])('%s', async (_, body, status) => {
    expect((await post(body)).status).toBe(status);
    expect(db.opened).toBe(0);
  });

  it('corps en flux sans longueur annoncée : coupé à la limite', async () => {
    const pull = vi.fn((c: ReadableStreamDefaultController) => c.enqueue(new Uint8Array(4096)));
    const res = await route.POST(
      new Request(URL_, {
        method: 'POST',
        headers: auth(WRITE),
        body: new ReadableStream({ pull }),
        duplex: 'half',
      } as RequestInit),
    );
    expect(res.status).toBe(413);
    expect(pull.mock.calls.length).toBeLessThan(6);
  });

  it('au-delà de 30 par minute', async () => {
    for (let i = 0; i < 30; i += 1) expect((await get()).status).toBe(200);
    expect((await get()).status).toBe(429);
    // L'écriture a sa propre limite.
    for (let i = 0; i < 30; i += 1) expect((await post(sent({}))).status).toBe(200);
    expect((await post(sent({}))).status).toBe(429);
  });

  it('base absente ou en échec : 503, l’état d’avant reste', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.available = false;
    expect((await get()).status).toBe(503);
    db.available = true;
    await post(sent({ daily: { [ID]: 1 } }));
    const before = db.state;
    db.fail = /^UPDATE/;
    expect((await post(sent({ daily: { [ID]: 0 } }))).status).toBe(503);
    expect(db.state).toBe(before);
  });
});
