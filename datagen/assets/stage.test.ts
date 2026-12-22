/**
 * `stageAssets` dans un dossier temporaire (les chemins du module se figent sur le cwd
 * à l'import) : icône de visage sans portrait `CT_`, et image interrompue.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AssetRequest } from './manifest';

let root: string;
let stage: typeof import('./stage');
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stage-'));
  mkdirSync(join(root, 'datagen/assets'), { recursive: true });
  const variant = {
    frame: { w: 20, h: 20 },
    character: { x: 0, y: 0, w: 20, h: 20, scale: [1, 1] },
  };
  writeFileSync(
    join(root, 'datagen/assets/face-icon-layout.json'),
    JSON.stringify({ '270004301': { Thumbnail: variant } }),
  );
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.resetModules();
  stage = await import('./stage');
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const icon = {
  domain: 'monsters',
  kind: 'face-icon',
  id: '270004301',
  key: 'images/fi.webp',
} as unknown as AssetRequest;
const sprite = async (name: string) => {
  const path = join(root, `${name}.png`);
  await sharp({ create: { width: 20, height: 20, channels: 3, background: '#a03060' } })
    .png()
    .toFile(path);
  return new Map([[name.toLowerCase(), path]]);
};

it('face-icon : sans CT_, la vignette MT_ ; sans aucun des deux, manquante', async () => {
  const none = await stage.stageAssets([icon], new Map());
  expect(none.missing).toEqual([{ key: icon.key, reason: 'portrait CT_270004301 introuvable' }]);
  const res = await stage.stageAssets([icon], await sprite('MT_270004301'));
  expect(res).toMatchObject({ staged: 1, missing: [] });
  expect(existsSync(join(root, '.assets-staging', icon.key))).toBe(true);
});

it('écriture coupée : rien à la destination, aucun temporaire laissé', async () => {
  const dest = join(root, '.assets-staging/images/x.webp');
  await expect(
    stage.produceAtomically(dest, (tmp) => {
      writeFileSync(tmp, 'moitié');
      throw new Error('coupé');
    }),
  ).rejects.toThrow('coupé');
  expect(existsSync(dest)).toBe(false);
  expect(readdirSync(join(root, '.assets-staging'))).toEqual(['images']);
});
