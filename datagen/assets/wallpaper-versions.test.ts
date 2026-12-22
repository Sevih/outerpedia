/**
 * Versions archivées de wallpapers (`wallpaper-versions.ts`) : le nommage `@n`,
 * la numérotation dans un pool temporaire, et le seuil VISUEL qui distingue un
 * ré-encodage d'un vrai remplacement (images synthétiques via sharp).
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  archiveFullArtBeforeRestage,
  archiveSuperseded,
  isArchivedVersion,
  looksDifferent,
  nextVersion,
  parseVersion,
  visualDistance,
} from './wallpaper-versions';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wp-versions-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('nommage @n', () => {
  it('reconnaît et décompose un stem archivé', () => {
    expect(isArchivedVersion('T_CutIn_2000035@1')).toBe(true);
    expect(isArchivedVersion('T_CutIn_2000035')).toBe(false);
    expect(parseVersion('IMG_2000035@12')).toEqual({ base: 'IMG_2000035', n: 12 });
    expect(parseVersion('IMG_2000035')).toBeNull();
  });

  it('numérote à la suite des versions déjà archivées de la catégorie', () => {
    expect(nextVersion('Cutin', 'T_CutIn_1', root)).toBe(1);
    mkdirSync(join(root, 'Cutin'), { recursive: true });
    writeFileSync(join(root, 'Cutin', 'T_CutIn_1@1.png'), '');
    writeFileSync(join(root, 'Cutin', 'T_CutIn_1@1.webp'), '');
    writeFileSync(join(root, 'Cutin', 'T_CutIn_1@3.png'), '');
    writeFileSync(join(root, 'Cutin', 'T_CutIn_10@7.png'), ''); // autre base
    expect(nextVersion('Cutin', 'T_CutIn_1', root)).toBe(4);
    expect(nextVersion('Cutin', 'T_CutIn_2', root)).toBe(1);
  });

  it('archiveSuperseded copie chaque fichier sous le stem versionné, extension conservée', () => {
    const src = join(root, 'src');
    mkdirSync(src);
    writeFileSync(join(src, 'A.png'), 'png');
    writeFileSync(join(src, 'A.webp'), 'webp');
    const stem = archiveSuperseded('Banner', 'A', [join(src, 'A.png'), join(src, 'A.webp')], root);
    expect(stem).toBe('A@1');
    expect(nextVersion('Banner', 'A', root)).toBe(2);
  });
});

describe('seuil visuel', () => {
  const solid = (p: string, rgb: [number, number, number], w = 96, h = 64) =>
    sharp({
      create: { width: w, height: h, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } },
    })
      .png()
      .toFile(p);

  it('un ré-encodage (même image, autre format/qualité) passe SOUS le seuil', async () => {
    const a = join(root, 'a.png');
    const b = join(root, 'b.webp');
    await solid(a, [120, 80, 200]);
    await sharp(a).webp({ quality: 60 }).toFile(b);
    expect(await visualDistance(a, b)).toBeLessThan(2);
    expect(await looksDifferent(a, b)).toBe(false);
  });

  it('une image franchement différente ou de dimensions différentes est détectée', async () => {
    const a = join(root, 'a.png');
    const b = join(root, 'b.png');
    const c = join(root, 'c.png');
    await solid(a, [120, 80, 200]);
    await solid(b, [20, 220, 40]);
    await solid(c, [120, 80, 200], 97, 64);
    expect(await looksDifferent(a, b)).toBe(true);
    expect(await visualDistance(a, c)).toBe(Infinity);
  });
});

describe('archivage sans perte ni doublon', () => {
  const solid = (p: string, r: number) =>
    sharp({
      create: { width: 64, height: 64, channels: 3, background: { r, g: 90, b: 90 } },
    }).toFile(p);
  const KEY = 'images/characters/full/IMG_2000001.webp';

  it('une collecte rejouée n’archive pas deux fois le même contenu', () => {
    const f = join(root, 'A.webp');
    writeFileSync(f, 'v1');
    expect(archiveSuperseded('Cutin', 'A', [f], root)).toBe('A@1');
    expect(archiveSuperseded('Cutin', 'A', [f], root)).toBeNull();
    writeFileSync(f, 'v2');
    expect(archiveSuperseded('Cutin', 'A', [f], root)).toBe('A@2');
    expect(readdirSync(join(root, 'Cutin')).sort()).toEqual(['A@1.webp', 'A@2.webp']);
  });

  it('un full-art remplacé sous le même nom est archivé avant d’être refait', async () => {
    const dest = join(root, 'IMG_2000001.webp');
    const src = join(root, 'IMG_2000001.png');
    await solid(dest, 10);
    await solid(src, 240);
    expect(await archiveFullArtBeforeRestage(KEY, dest, src, root)).toBe('IMG_2000001@1');
    expect(readFileSync(join(root, 'HeroFullArt', 'IMG_2000001@1.webp'))).toEqual(
      readFileSync(dest),
    );
  });

  it('rien à archiver : même art, première production, autre clé', async () => {
    const dest = join(root, 'd.webp');
    const src = join(root, 's.png');
    await solid(src, 10);
    expect(await archiveFullArtBeforeRestage(KEY, dest, src, root)).toBeNull();
    await solid(dest, 10);
    expect(await archiveFullArtBeforeRestage(KEY, dest, src, root)).toBeNull();
    await solid(dest, 240);
    const portrait = 'images/characters/portrait/CT_2000001.webp';
    expect(await archiveFullArtBeforeRestage(portrait, dest, src, root)).toBeNull();
  });
});
