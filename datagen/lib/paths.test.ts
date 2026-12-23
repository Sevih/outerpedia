import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { editorialRoot, toolsDir } from './paths';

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

it("toolsDir : l'outillage du dossier courant, sinon celui du dépôt de la racine gamedata", () => {
  const main = join(dir, 'outils-principal');
  const worktree = join(dir, 'outils-worktree');
  mkdirSync(join(main, '.gamedata', 'tools'), { recursive: true });
  mkdirSync(worktree);
  const tools = join(main, '.gamedata', 'tools');

  expect(toolsDir(join(main, '.gamedata'), main)).toBe(tools);
  expect(toolsDir(join(main, '.gamedata'), worktree)).toBe(tools);
  // Racine alternative : l'outillage reste sous la racine par défaut.
  expect(toolsDir(join(main, '.gamedata-android'), worktree)).toBe(tools);
  mkdirSync(join(worktree, '.gamedata', 'tools'), { recursive: true });
  expect(toolsDir(join(main, '.gamedata'), worktree)).toBe(join(worktree, '.gamedata', 'tools'));
});
