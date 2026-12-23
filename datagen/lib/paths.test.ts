import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { editorialRoot } from './paths';

const dir = mkdtempSync(join(tmpdir(), 'paths-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('editorialRoot : le pool du dossier courant, sinon celui du dépôt de la racine gamedata', () => {
  const main = join(dir, 'principal');
  const worktree = join(dir, 'worktree');
  mkdirSync(join(main, '.editorial'), { recursive: true });
  mkdirSync(worktree);
  const root = join(main, '.gamedata');

  expect(editorialRoot(root, main)).toBe(join(main, '.editorial'));
  expect(editorialRoot(root, worktree)).toBe(join(main, '.editorial'));
  mkdirSync(join(worktree, '.editorial'));
  expect(editorialRoot(root, worktree)).toBe(join(worktree, '.editorial'));
});
