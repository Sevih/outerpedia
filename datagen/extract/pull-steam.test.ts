/**
 * Cœur PUR de la sync Steam, testé sans jeu : `syncPlan` (copier / supprimer)
 * et la reconnaissance des bundles content-addressed. Le garde anti-purge est
 * celui du pull Android (`massDeleteGuard`, testé là-bas).
 *
 * Et la garde anti-recul (B78) : `pullGuard` en pur, puis `pull` de bout en
 * bout sur des dossiers TEMPORAIRES (faux client, faux `.gamedata` pointé par
 * `GAMEDATA_ROOT`) — jamais sur le `.gamedata` du poste.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isContentAddressed,
  pull,
  pullGuard,
  pullSourcePath,
  syncPlan,
  type PullSource,
} from './pull-steam';
import type { SteamInstall } from './steam';

describe('isContentAddressed', () => {
  it('32 hexa = bundle (signature par taille) ; le reste par md5', () => {
    expect(isContentAddressed('000c4407ac1d6a2d4c6a9c8f59f62414')).toBe(true);
    expect(isContentAddressed('manifest.dat')).toBe(false);
    expect(isContentAddressed('crc.txt')).toBe(false);
    expect(isContentAddressed('Assembly-CSharp.dll')).toBe(false);
  });
});

describe('syncPlan — diff source → miroir', () => {
  const source = new Map([
    ['aaa', '10'],
    ['bbb', '20'],
    ['manifest.dat', 'md5-new'],
  ]);

  it('copie ce qui manque ou diffère, supprime ce qui a disparu', () => {
    const local = new Map([
      ['aaa', '10'],
      ['manifest.dat', 'md5-old'],
      ['zzz', '5'],
    ]);
    expect(syncPlan(source, local)).toEqual({ toCopy: ['bbb', 'manifest.dat'], toDelete: ['zzz'] });
  });

  it('miroir identique → rien à faire', () => {
    expect(syncPlan(source, new Map(source))).toEqual({ toCopy: [], toDelete: [] });
  });

  it('miroir vide (bootstrap) → tout copier, rien à supprimer', () => {
    expect(syncPlan(source, new Map()).toCopy).toEqual([...source.keys()]);
  });
});

describe('pullGuard — jamais de recul de .gamedata', () => {
  const stamp = (buildId: string | null, resVersion: string | null): PullSource => ({
    buildId,
    resVersion,
    appVersion: '1.4.22',
    pulledAt: '2026-11-28T20:00:00.000Z',
    machine: 'Sevih-Fixe',
  });
  const guard = (
    client: { buildId: string | null; resVersion: string | null },
    s: PullSource | null,
    mirrorResVersion: string | null = null,
  ) => pullGuard({ client, stamp: s, mirrorResVersion });

  it('plus récent ou égal sur les deux → pull', () => {
    expect(guard({ buildId: '200', resVersion: '1.11.703' }, stamp('100', '1.11.702')).pull).toBe(
      true,
    );
    expect(guard({ buildId: '100', resVersion: '1.11.703' }, stamp('100', '1.11.702')).pull).toBe(
      true,
    );
  });

  it('égalité stricte → pull (à jour, rien à copier), sans avertissement', () => {
    expect(guard({ buildId: '100', resVersion: '1.11.702' }, stamp('100', '1.11.702'))).toEqual({
      pull: true,
      warnings: [],
    });
  });

  it('plus ancien sur l’un, égal sur l’autre → SAUTÉ, message avec machine et date', () => {
    const g = guard({ buildId: '100', resVersion: '1.11.701' }, stamp('100', '1.11.702'));
    expect(g.pull).toBe(false);
    if (g.pull) return;
    expect(g.reason).toBe('older');
    expect(g.message).toBe(
      'client de ce poste 100/1.11.701 < .gamedata 100/1.11.702 (tiré sur Sevih-Fixe, 2026-11-28T20:00:00.000Z) : pull sauté',
    );
    const b = guard({ buildId: '99', resVersion: '1.11.702' }, stamp('100', '1.11.702'));
    expect(b.pull === false && b.reason).toBe('older');
  });

  it('plus ancien sur les deux → SAUTÉ', () => {
    const g = guard({ buildId: '99', resVersion: '1.11.600' }, stamp('100', '1.11.702'));
    expect(g.pull === false && g.reason).toBe('older');
  });

  it('plus récent sur l’un, plus ancien sur l’autre → SAUTÉ, « lance le jeu sur ce poste »', () => {
    const g = guard({ buildId: '200', resVersion: '1.11.701' }, stamp('100', '1.11.702'));
    expect(g.pull).toBe(false);
    if (g.pull) return;
    expect(g.reason).toBe('mixed');
    expect(g.message).toContain('lance le jeu sur ce poste');
  });

  it('versions à plusieurs segments comparées en nombres (1.11.10 > 1.11.9)', () => {
    expect(guard({ buildId: '100', resVersion: '1.11.10' }, stamp('100', '1.11.9')).pull).toBe(
      true,
    );
    expect(guard({ buildId: '100', resVersion: '1.11.9' }, stamp('100', '1.11.10')).pull).toBe(
      false,
    );
  });

  it('buildId absent hors Steam : signal ignoré (averti), jugé sur la resVersion', () => {
    const older = guard({ buildId: null, resVersion: '1.11.701' }, stamp('100', '1.11.702'));
    expect(older.pull).toBe(false);
    expect(older.warnings).toEqual([
      'buildId illisible (client ?, .gamedata 100) — signal ignoré.',
    ]);
    const newer = guard({ buildId: null, resVersion: '1.11.703' }, stamp('100', '1.11.702'));
    expect(newer.pull).toBe(true);
    expect(newer.warnings).toHaveLength(1);
  });

  it('aucun signal lisible → pull comme avant, avec avertissement', () => {
    const g = guard({ buildId: null, resVersion: null }, stamp('100', '1.11.702'));
    expect(g.pull).toBe(true);
    expect(g.warnings.at(-1)).toBe('aucun signal de version lisible — pull sans garde.');
  });

  it('sans empreinte : repli sur le manifest.dat du miroir', () => {
    const older = guard({ buildId: '100', resVersion: '1.11.701' }, null, '1.11.702');
    expect(older.pull).toBe(false);
    if (!older.pull) expect(older.message).toContain('sans empreinte de source');
    expect(guard({ buildId: '100', resVersion: '1.11.702' }, null, '1.11.702').pull).toBe(true);
    expect(guard({ buildId: '100', resVersion: '1.11.703' }, null, '1.11.702').pull).toBe(true);
  });

  it('sans empreinte ni manifest lisible (premier pull) → pull, avec avertissement', () => {
    const g = guard({ buildId: '100', resVersion: '1.11.702' }, null, null);
    expect(g.pull).toBe(true);
    expect(g.warnings).toHaveLength(1);
  });
});

describe('pull — garde de bout en bout sur des dossiers temporaires', () => {
  let tmp: string;
  let prevRoot: string | undefined;

  const manifest = (res: string): string => `{"bundles":[],"version":"${res}"}`;
  const writeAt = (path: string, content: string): void => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  };
  /** Faux client Steam : un bundle, `manifest.dat`, le DLL. */
  const client = (buildId: string, res: string, bundle: string): SteamInstall => {
    const root = join(tmp, `client-${buildId}`);
    const data = join(root, 'OUTERPLANE_Data');
    const bundlesDir = join(data, 'StreamingAssets', 'bundles');
    writeAt(join(bundlesDir, 'manifest.dat'), manifest(res));
    writeAt(join(bundlesDir, bundle), `contenu ${bundle}`);
    writeAt(join(data, 'Managed', 'Assembly-CSharp.dll'), `dll ${buildId}`);
    return {
      root,
      bundlesDir,
      assemblyDll: join(data, 'Managed', 'Assembly-CSharp.dll'),
      globalGameManagers: join(data, 'globalgamemanagers'),
      buildId,
    };
  };
  const mirror = (rel: string): string => join(tmp, 'gd', 'files', rel);
  const readAppVersion = (): string => '1.4.22';

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'pull-steam-'));
    prevRoot = process.env.GAMEDATA_ROOT;
    process.env.GAMEDATA_ROOT = join(tmp, 'gd');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    // Miroir tiré d'un client 100 / 1.11.702, empreinte comprise.
    const bundle = 'a'.repeat(32);
    writeAt(mirror('bundles/manifest.dat'), manifest('1.11.702'));
    writeAt(mirror(`bundles/${bundle}`), `contenu ${bundle}`);
    writeAt(mirror('managed/Assembly-CSharp.dll'), 'dll 100');
    writeAt(
      pullSourcePath(),
      JSON.stringify({
        buildId: '100',
        resVersion: '1.11.702',
        appVersion: '1.4.22',
        pulledAt: '2026-11-28T20:00:00.000Z',
        machine: 'Sevih-Fixe',
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevRoot === undefined) delete process.env.GAMEDATA_ROOT;
    else process.env.GAMEDATA_ROOT = prevRoot;
    rmSync(tmp, { recursive: true, force: true });
  });

  it('client plus ancien : rien copié ni supprimé, empreinte inchangée, changed false', async () => {
    const stampBefore = readFileSync(pullSourcePath(), 'utf-8');
    const old = client('99', '1.11.600', 'b'.repeat(32));
    const r = await pull(old, { readAppVersion });
    expect(r).toEqual({ changed: false, devicePresent: true });
    expect(existsSync(mirror(`bundles/${'a'.repeat(32)}`))).toBe(true);
    expect(existsSync(mirror(`bundles/${'b'.repeat(32)}`))).toBe(false);
    expect(readFileSync(mirror('bundles/manifest.dat'), 'utf-8')).toBe(manifest('1.11.702'));
    expect(readFileSync(mirror('managed/Assembly-CSharp.dll'), 'utf-8')).toBe('dll 100');
    expect(readFileSync(pullSourcePath(), 'utf-8')).toBe(stampBefore);
  });

  it('client plus récent : copie, suppression, empreinte réécrite', async () => {
    const next = client('200', '1.11.703', 'c'.repeat(32));
    const r = await pull(next, { readAppVersion });
    expect(r).toEqual({ changed: true, devicePresent: true });
    expect(existsSync(mirror(`bundles/${'c'.repeat(32)}`))).toBe(true);
    expect(existsSync(mirror(`bundles/${'a'.repeat(32)}`))).toBe(false);
    expect(readFileSync(mirror('managed/Assembly-CSharp.dll'), 'utf-8')).toBe('dll 200');
    const stamp = JSON.parse(readFileSync(pullSourcePath(), 'utf-8')) as PullSource;
    expect(stamp).toMatchObject({ buildId: '200', resVersion: '1.11.703', appVersion: '1.4.22' });
    expect(stamp.machine).not.toBe('');
    expect(stamp.pulledAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('--allow-older : le recul voulu passe, et l’empreinte suit le client tiré', async () => {
    const old = client('99', '1.11.600', 'b'.repeat(32));
    const r = await pull(old, { allowOlder: true, readAppVersion });
    expect(r.changed).toBe(true);
    expect(existsSync(mirror(`bundles/${'b'.repeat(32)}`))).toBe(true);
    expect(JSON.parse(readFileSync(pullSourcePath(), 'utf-8'))).toMatchObject({
      buildId: '99',
      resVersion: '1.11.600',
    });
  });

  it('miroir sans empreinte (antérieur à la garde) : repli sur son manifest.dat', async () => {
    rmSync(pullSourcePath());
    const old = client('99', '1.11.600', 'b'.repeat(32));
    expect(await pull(old, { readAppVersion })).toEqual({ changed: false, devicePresent: true });
    expect(existsSync(pullSourcePath())).toBe(false);
    const same = client('100', '1.11.702', 'a'.repeat(32));
    await pull(same, { readAppVersion });
    expect(JSON.parse(readFileSync(pullSourcePath(), 'utf-8'))).toMatchObject({
      buildId: '100',
      resVersion: '1.11.702',
    });
  });
});
