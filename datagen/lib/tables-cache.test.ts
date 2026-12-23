/** Cache des tables : les dialogues du scénario n'y restent pas tous. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

let dir: string;
let loadTable: (name: string) => unknown[];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tables-'));
  for (const table of ['TextScenario', 'TextScenario2', 'TextSystem'])
    writeFileSync(join(dir, `${table}.json`), JSON.stringify({ table, columns: [], rows: [] }));
  vi.stubEnv('DATAGEN_PARSED_DIR', dir);
  vi.resetModules();
  ({ loadTable } = await import('./tables'));
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it('un seul TextScenario reste en mémoire, les autres tables y restent', () => {
  const system = loadTable('TextSystem');
  const first = loadTable('TextScenario');
  expect(loadTable('TextScenario')).toBe(first); // la page suivante : même copie

  const second = loadTable('TextScenario2');
  expect(loadTable('TextScenario2')).toBe(second);
  expect(loadTable('TextSystem')).toBe(system);
  expect(loadTable('TextScenario')).not.toBe(first); // évincé, relu
});
