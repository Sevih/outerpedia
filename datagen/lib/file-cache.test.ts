import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedByFile } from './file-cache';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'file-cache-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('cachedByFile', () => {
  it('une seule lecture tant que le fichier ne bouge pas, relu dès qu’il change', () => {
    const path = join(dir, 'a.json');
    writeFileSync(path, '1');
    const read = vi.fn(() => ({}));
    const get = cachedByFile(path, read);
    expect(get()).toBe(get());
    expect(read).toHaveBeenCalledTimes(1);
    writeFileSync(path, '22');
    get();
    expect(read).toHaveBeenCalledTimes(2);
    rmSync(path);
    get();
    expect(read).toHaveBeenCalledTimes(3);
  });
});

describe('integratedIds — quick intègre deux persos de suite', () => {
  it('le second est dans le roster sans relancer le processus', async () => {
    const path = join(dir, 'characters.json');
    const { rosterOf } = await import('../damage/roster');
    writeFileSync(path, JSON.stringify({ 2000001: {} }));
    const roster = rosterOf(path);
    expect([...roster()!]).toEqual(['2000001']);
    writeFileSync(path, JSON.stringify({ 2000001: {}, 2000002: {} }));
    expect([...roster()!]).toEqual(['2000001', '2000002']);
  });

  it('fichier absent : pas de filtre, puis le filtre revient avec lui', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const path = join(dir, 'characters.json');
    const { rosterOf } = await import('../damage/roster');
    const roster = rosterOf(path);
    expect(roster()).toBeNull();
    writeFileSync(path, JSON.stringify({ 2000001: {} }));
    expect(roster()?.size).toBe(1);
  });
});
