/**
 * Collecte des images : renommage réessayé quand la cible est tenue, images
 * déposées au nom accentué, choix stable entre deux sprites du même nom.
 */
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { droppedRasters } from './collect';
import { buildImageIndex } from './source';
import { renameRetrying } from './stage';

const held = (code: string): Error => Object.assign(new Error(code), { code });

describe('renameRetrying', () => {
  it('réessaie une cible tenue, puis réussit', async () => {
    let calls = 0;
    await renameRetrying(
      'a',
      'b',
      () => {
        if (++calls < 3) throw held('EPERM');
      },
      0,
    );
    expect(calls).toBe(3);
  });

  it('renonce au troisième essai ; une autre erreur lève tout de suite', async () => {
    let calls = 0;
    const failing = (code: string) => () => {
      calls++;
      throw held(code);
    };
    await expect(renameRetrying('a', 'b', failing('EBUSY'), 0)).rejects.toThrow('EBUSY');
    expect(calls).toBe(3);
    await expect(renameRetrying('a', 'b', failing('ENOENT'), 0)).rejects.toThrow('ENOENT');
    expect(calls).toBe(4);
  });
});

describe('droppedRasters', () => {
  it('garde les images, accents et espaces compris', () => {
    expect(droppedRasters('data/editorial/été 1.png\0data/x.json\0data/b.JPG\0')).toEqual([
      'data/editorial/été 1.png',
      'data/b.JPG',
    ]);
  });
});

describe('buildImageIndex — sprites homonymes d’un même dossier', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'index-'));
    mkdirSync(join(dir, 'atlas'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const path = (name: string): string => join(dir, 'atlas', name);
  const chosen = (): string => readFileSync(buildImageIndex(dir).get('x')!, 'utf8');

  it.each([
    ['le plus gros', 'petit', 'bien plus gros', 'bien plus gros'],
    ['à taille égale, la même empreinte', 'aaaa', 'bbbb', undefined],
  ])('%s, quel que soit celui qui porte le nom nu', (_, one, two, expected) => {
    writeFileSync(path('X.png'), one);
    writeFileSync(path('X_#12.png'), two);
    const first = chosen();
    renameSync(path('X.png'), path('tmp'));
    renameSync(path('X_#12.png'), path('X.png'));
    renameSync(path('tmp'), path('X_#98.png'));
    expect(chosen()).toBe(first);
    if (expected) expect(first).toBe(expected);
  });
});
