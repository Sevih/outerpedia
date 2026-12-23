import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeSolver } from './sync-derived';

let dir: string;
let dirs: { extracted: string; generated: string };
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sync-derived-'));
  dirs = { extracted: join(dir, 'extracted'), generated: join(dir, 'generated') };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const read = (base: string, name: string): unknown =>
  JSON.parse(readFileSync(join(base, 'solver', name), 'utf8'));
const files = (v: number): Array<[string, unknown]> => [
  ['characters.json', { v }],
  ['items.json', { v }],
  ['sets.json', { v: 0 }],
];

describe('writeSolver — solver/ et --only', () => {
  it('sans --only : tout va dans la proposition et dans le validé', async () => {
    expect(await writeSolver(files(1), dirs)).toEqual([]);
    for (const base of [dirs.extracted, dirs.generated])
      expect(read(base, 'items.json')).toEqual({ v: 1 });
  });

  it('avec --only : seuls les fichiers cités changent dans le validé, les autres sont nommés', async () => {
    await writeSolver(files(1), dirs);
    const held = await writeSolver(
      [...files(2), ['neuf.json', {}]],
      dirs,
      new Set(['characters.json', 'solver/characters.json']),
    );
    // `sets.json`, identique, n'est pas signalé.
    expect(held).toEqual(['solver/items.json', 'solver/neuf.json']);
    expect(read(dirs.generated, 'characters.json')).toEqual({ v: 2 });
    expect(read(dirs.generated, 'items.json')).toEqual({ v: 1 });
    expect(existsSync(join(dirs.generated, 'solver/neuf.json'))).toBe(false);
    // La proposition, elle, est entière : le prochain promote à blanc le montre.
    expect(read(dirs.extracted, 'items.json')).toEqual({ v: 2 });
  });
});
