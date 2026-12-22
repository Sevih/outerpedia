import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { pruneProposal } from './proposal';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'proposal-'));
  for (const rel of ['a.json', 'solver/old.json', 'promote-essai/a.json', 'notes.txt']) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), '{}');
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('retire le JSON que le build ne produit plus, garde le reste', () => {
  expect(pruneProposal(dir, new Set(['a.json']))).toEqual(['solver/old.json']);
  expect(existsSync(join(dir, 'solver/old.json'))).toBe(false);
  for (const rel of ['a.json', 'promote-essai/a.json', 'notes.txt'])
    expect(existsSync(join(dir, rel))).toBe(true);
  expect(pruneProposal(join(dir, 'absent'), new Set())).toEqual([]);
});
