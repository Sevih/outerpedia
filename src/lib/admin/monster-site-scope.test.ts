/**
 * Le périmètre « site » des monstres suit les guides : quick les écrit sans que
 * rien ne recompile, un boss ajouté à un guide doit y entrer au prochain appel.
 */
import { existsSync, statSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { tablePath } from '@datagen/lib/tables';
import type { Guide } from '@/lib/data/guides';

const state = vi.hoisted(() => ({ mtime: 1, boss: undefined as string | undefined }));
vi.mock('@/lib/data/guides', async (original) => ({
  ...(await original<typeof import('@/lib/data/guides')>()),
  listGuides: () => [{ bossId: state.boss }] as Guide[],
}));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  const stat = ((path: string, ...rest: []) =>
    String(path).endsWith('meta.json')
      ? { mtimeMs: state.mtime }
      : fs.statSync(path, ...rest)) as typeof statSync;
  return { ...fs, statSync: stat, default: { ...fs, statSync: stat } };
});

const { siteMonsterIds } = await import('./monster-store');

it.runIf(existsSync(tablePath('TextSystem')))(
  'un meta de guide qui bouge : le boss qu’il nomme entre dans le périmètre',
  () => {
    const before = siteMonsterIds();
    expect(before.has('essai-boss')).toBe(false);
    expect(siteMonsterIds()).toBe(before);
    state.boss = 'essai-boss';
    state.mtime = 2;
    expect(siteMonsterIds().has('essai-boss')).toBe(true);
  },
);
