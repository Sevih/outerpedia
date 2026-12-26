/** Banc de dev sans base : deux écritures qui se croisent ne se perdent pas (R-494). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const disk = vi.hoisted(() => ({ raw: '{}' }));
vi.mock('node:fs/promises', () => {
  const slow = () => new Promise((done) => setTimeout(done, 5));
  return {
    mkdir: slow,
    readFile: async () => (await slow(), disk.raw),
    writeFile: async (_file: string, raw: string) => {
      disk.raw = ''; // un fichier en cours d'écriture se lit tronqué
      await slow();
      disk.raw = raw;
    },
  };
});

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('DB_HOST', '');
});
afterEach(() => vi.unstubAllEnvs());

it('envoi, dépôt et lecture simultanés : les deux écritures restent', async () => {
  const { readState, updateState } = await import('./_store');
  const daily = { cycle: 1, at: 1, counts: { 'chaos-rift': 1 } };
  const settings = { at: 1, values: { hasTerminusSupportPack: true } };
  const [, , read] = await Promise.all([
    updateState((state) => ({ ...state, daily })),
    updateState((state) => ({ ...state, settings })),
    readState(),
  ]);
  expect(read).toEqual({ daily, settings });
  expect(JSON.parse(disk.raw)).toEqual({ daily, settings });
});
