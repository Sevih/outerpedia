/**
 * `.gamedata` et `.editorial` passent par Syncthing : une copie en conflit ou une
 * réception en cours n'est ni collectée, ni mise au catalogue, ni envoyée. Un cas
 * par lecteur de dossier (`collect-audio` et `assets-push` ont le leur à côté).
 */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isSyncthingFile, SYNCTHING_GLOBS } from '../../scripts/syncthing-file.mjs';
import { bgmStems } from '../generators/bgm-mapping';
import { scanLang } from '../generators/comics';
import { scanArchived, scanCategory } from '../generators/wallpapers';
import { r2Upload } from '../lib/r2';
import { collectLang } from './collect-comics';
import { copyCategory } from './collect-wallpapers';
import { pushEditorial } from './editorial';
import { guideShots, itemSpriteIcons } from './manifest';

vi.mock('../lib/r2', () => ({ r2Copy: vi.fn(), r2Upload: vi.fn() }));

const CONFLICT = 'sync-conflict-20261225-103449-I44NHGY';
let dir: string;
let png: Buffer;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'syncthing-'));
  png = await sharp({ create: { width: 2, height: 3, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Dépose `<stem>.<ext>`, sa copie en conflit et une réception en cours. */
const drop = (sub: string, stem: string, ext: string): string => {
  const at = join(dir, sub);
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, `${stem}.${ext}`), png);
  writeFileSync(join(at, `${stem}.${CONFLICT}.${ext}`), png);
  writeFileSync(join(at, `~syncthing~${stem}.${ext}.tmp`), png);
  return at;
};

describe('fichiers de Syncthing', () => {
  it('reconnus, sans prendre un nom ordinaire', () => {
    for (const f of [`A.${CONFLICT}.mp3`, `a/b/A@1.${CONFLICT}.png`, `SANS_EXT.${CONFLICT}`])
      expect(isSyncthingFile(f), f).toBe(true);
    for (const f of ['~syncthing~A.mp3.tmp', 'x/.syncthing.A.mp3.tmp'])
      expect(isSyncthingFile(f), f).toBe(true);
    for (const f of ['A.mp3', 'A@1.png', 'sync-conflict.png', 'syncthing.tmp'])
      expect(isSyncthingFile(f), f).toBe(false);
  });

  it('editorial:push : exclus du transfert', async () => {
    drop('pool', 'A', 'png');
    await pushEditorial(join(dir, 'pool'));
    expect(r2Upload).toHaveBeenCalledExactlyOnceWith(
      join(dir, 'pool'),
      'editorial',
      SYNCTHING_GLOBS.flatMap((g) => ['--exclude', g]),
    );
    expect(SYNCTHING_GLOBS).toHaveLength(3);
  });

  it('BD : ni converties, ni au catalogue', async () => {
    const src = drop('comics/EN', 'BD', 'png');
    expect(scanLang(src)).toEqual(['BD']);
    await collectLang('EN', join(dir, 'comics'), join(dir, 'st'));
    expect(readdirSync(join(dir, 'st/EN')).sort()).toEqual(['BD.thumb.webp', 'BD.webp']);
  });

  it('wallpapers : ni copiés, ni au catalogue', async () => {
    const src = drop('wp/Outerpedia', 'Fond', 'png');
    expect(scanCategory(src).map((w) => w.f)).toEqual(['Fond']);
    await copyCategory(
      {
        root: join(dir, 'wp'),
        category: 'Outerpedia',
        detectReplacement: false,
        exts: /\.(webp|png)$/i,
      },
      join(dir, 'st'),
    );
    expect(readdirSync(join(dir, 'st/Outerpedia'))).toEqual(['Fond.png']);
  });

  it('wallpapers archivés : la version seule', async () => {
    drop('wp/Banner', 'Fond@1', 'png');
    const found = await scanArchived('Banner', undefined, join(dir, 'wp'));
    expect(found.map((w) => w.f)).toEqual(['Fond@1']);
  });

  it('sprites d’items, screenshots de guides, pistes de l’OST', () => {
    expect(itemSpriteIcons(drop('items', 'TI_Item', 'png'))).toEqual(['TI_Item']);
    expect(guideShots(drop('guide', 'carte', 'png'))).toEqual(['carte.png']);
    expect(bgmStems(drop('bgm', 'Lobby_01', 'mp3'))).toEqual(['Lobby_01']);
  });
});
