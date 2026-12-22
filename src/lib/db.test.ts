import { afterEach, expect, it, vi } from 'vitest';

const createConnection = vi.hoisted(() => vi.fn());
vi.mock('mysql2/promise', () => ({ default: { createConnection } }));

const { getDbConnection } = await import('./db');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** MySQL en panne : `null`, donc accueil ou 503 chez l'appelant, jamais une 500. */
it('connexion refusée : null et une ligne au journal', async () => {
  vi.stubEnv('DB_HOST', 'mysql');
  vi.stubEnv('DB_USER', 'u');
  vi.stubEnv('DB_NAME', 'n');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  createConnection.mockRejectedValue(new Error('ECONNREFUSED'));
  expect(await getDbConnection()).toBeNull();
  expect(error).toHaveBeenCalledOnce();
});
