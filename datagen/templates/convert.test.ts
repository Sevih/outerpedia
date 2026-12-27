/** `convert` refuse une extraction trouée avant de purger, et une colonne lue disparue. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../lib/read-columns', async (original) => ({
  ...(await original<typeof import('../lib/read-columns')>()),
  loadReadColumns: () => ({ columns: { A: ['Model'] }, absent: {}, headerless: {} }),
}));

/** Table `.bytes` sans ligne (chaînes de moins de 128 octets). */
const bytes = (table: string, columns: string[]): Buffer => {
  const str = (s: string) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)]);
  const u32 = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  };
  return Buffer.concat([str(table), u32(0), u32(columns.length), ...columns.map(str)]);
};

let root: string;
const run = async (): Promise<number | undefined> => {
  (await import('./convert')).convert();
  const code = process.exitCode;
  process.exitCode = undefined;
  return code as number | undefined;
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'convert-'));
  vi.stubEnv('GAMEDATA_ROOT', root);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.resetModules(); // les chemins se figent à l'import
  mkdirSync(join(root, 'extracted/bytes'), { recursive: true });
  mkdirSync(join(root, 'parsed'));
  writeFileSync(join(root, 'parsed/A.json'), 'ancienne');
  writeFileSync(join(root, 'parsed/Fantome.json'), '{}');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

it('extraction vide : échec, et les tables en place ne sont pas purgées', async () => {
  expect(await run()).toBe(1);
  expect(readFileSync(join(root, 'parsed/A.json'), 'utf8')).toBe('ancienne');
  expect(existsSync(join(root, 'parsed/Fantome.json'))).toBe(true);
});

it('tables complètes : converties, fantôme purgé', async () => {
  writeFileSync(join(root, 'extracted/bytes/A.bytes'), bytes('A', ['ID', 'Model']));
  expect(await run()).toBeUndefined();
  expect(JSON.parse(readFileSync(join(root, 'parsed/A.json'), 'utf8')).columns).toEqual([
    'ID',
    'Model',
  ]);
  expect(existsSync(join(root, 'parsed/Fantome.json'))).toBe(false);
});

it('colonne lue renommée : échec, et la relance nomme encore la nouvelle colonne', async () => {
  writeFileSync(join(root, 'extracted/bytes/A.bytes'), bytes('A', ['ID', 'ShareModel']));
  for (let i = 0; i < 2; i++) {
    vi.mocked(console.log).mockClear();
    expect(await run()).toBe(1);
    const issue = vi
      .mocked(console.log)
      .mock.calls.flat()
      .find((l) => /disparue/.test(String(l)));
    expect(issue).toMatch(/ : Model ; .*ShareModel/);
  }
});
