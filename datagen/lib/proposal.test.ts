import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pruneProposal, staleProposal } from './proposal';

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

describe('staleProposal', () => {
  const at = (path: string, day: number): void => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, '{}');
    utimesSync(path, new Date(2026, 11, day), new Date(2026, 11, day));
  };
  let root: string;
  beforeEach(() => {
    root = join(dir, 'gamedata');
    dir = join(dir, 'proposition');
    at(join(root, 'parsed/ItemTemplet.json'), 22);
    at(join(root, 'files/bundles/manifest.dat'), 21);
    at(join(dir, 'items.json'), 23);
    at(join(dir, 'solver/items.json'), 23);
  });
  afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true }));

  it('à jour quand tout le build suit le jeu extrait, ou sans gamedata', () => {
    expect(staleProposal(dir, root)).toBeNull();
    expect(staleProposal(dir, join(root, 'absent'))).toBeNull();
    // Une copie d'essai ancienne n'est pas la proposition.
    at(join(dir, 'promote-essai/items.json'), 1);
    expect(staleProposal(dir, root)).toBeNull();
  });

  it('périmée dès qu’une table ou le manifeste est plus récent', () => {
    at(join(root, 'parsed/BuffTemplet.json'), 24);
    expect(staleProposal(dir, root)).toMatch(/parsed\/BuffTemplet\.json/);
    rmSync(join(root, 'parsed'), { recursive: true });
    at(join(root, 'files/bundles/manifest.dat'), 25);
    expect(staleProposal(dir, root)).toMatch(/manifest\.dat/);
  });

  it('périmée quand le build vient d’une autre version du jeu, même plus récent en date', () => {
    const manifest = join(root, 'files/bundles/manifest.dat');
    writeFileSync(manifest, '{"bundles":[],"version":"1.11.903"}');
    utimesSync(manifest, new Date(2026, 11, 21), new Date(2026, 11, 21));
    const built = (resVersion: string): void => {
      writeFileSync(join(dir, 'game-version.json'), JSON.stringify({ resVersion }));
      utimesSync(join(dir, 'game-version.json'), new Date(2026, 11, 23), new Date(2026, 11, 23));
    };
    built('1.11.902');
    expect(staleProposal(dir, root)).toMatch(/1\.11\.902.*1\.11\.903/);
    built('1.11.903');
    expect(staleProposal(dir, root)).toBeNull();
  });

  it('un solver/ rafraîchi par sync-derived ne rajeunit pas un vieux build', () => {
    at(join(dir, 'items.json'), 20);
    expect(staleProposal(dir, root)).toMatch(/items\.json/);
  });
});
