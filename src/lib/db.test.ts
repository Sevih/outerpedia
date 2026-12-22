import { afterEach, expect, it, vi } from 'vitest';

const createConnection = vi.hoisted(() => vi.fn());
vi.mock('mysql2/promise', () => ({ default: { createConnection } }));

const { getDbConnection, MAX_OPEN, SQL_TIMEOUT_MS } = await import('./db');

const configured = () => {
  vi.stubEnv('DB_HOST', 'mysql');
  vi.stubEnv('DB_USER', 'u');
  vi.stubEnv('DB_NAME', 'n');
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** MySQL en panne : `null`, donc accueil ou 503 chez l'appelant, jamais une 500. */
it('connexion refusée : null et une ligne au journal', async () => {
  configured();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  createConnection.mockRejectedValue(new Error('ECONNREFUSED'));
  expect(await getDbConnection()).toBeNull();
  expect(error).toHaveBeenCalledOnce();
});

it('requête bloquée : rejetée après le délai, connexion coupée', async () => {
  configured();
  vi.useFakeTimers();
  const destroy = vi.fn();
  const end = vi.fn(() => new Promise(() => {}));
  const execute = vi.fn(() => new Promise(() => {}));
  createConnection.mockResolvedValue({ execute, end, destroy });
  const conn = (await getDbConnection())!;
  const failed = expect(conn.execute('SELECT 1')).rejects.toThrow('pas de réponse');
  await vi.advanceTimersByTimeAsync(SQL_TIMEOUT_MS);
  await failed;
  expect(destroy).toHaveBeenCalledOnce();
  // La suite (purge, fermeture) n'attend pas un second délai.
  await expect(conn.execute('DELETE')).rejects.toThrow('déjà coupée');
  await conn.end();
  expect(execute).toHaveBeenCalledOnce();
  expect(end).not.toHaveBeenCalled();
});

it('plafond de connexions : refus au-delà, place rendue à la fermeture', async () => {
  configured();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  createConnection.mockImplementation(async () => ({ end: async () => {}, destroy: () => {} }));
  const conns = await Promise.all(Array.from({ length: MAX_OPEN }, () => getDbConnection()));
  expect(await getDbConnection()).toBeNull();
  expect(error).toHaveBeenCalledOnce();
  await conns[0]!.end();
  await conns[0]!.end(); // une seconde fermeture ne rend pas deux places
  const next = await getDbConnection();
  expect(next).not.toBeNull();
  expect(await getDbConnection()).toBeNull();
  await Promise.all([...conns.slice(1), next].map((c) => c!.end()));
});
