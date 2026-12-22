/**
 * `runTarget` : une extraction interrompue se rejoue. AssetStudio est remplacé par
 * un faux `execFileSync`, le manifeste par une liste d'un bundle.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cli = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  execFileSync: cli,
}));
vi.mock('../lib/bundle-manifest', () => ({
  readManifest: () => [{}],
  bundlesFor: () => [{ fileSize: 1 }],
  bundlesSignature: () => 'SIG',
  stageBundles: () => join(process.env.GAMEDATA_ROOT!, 'input'),
}));

let root: string;
const stamp = () => JSON.parse(readFileSync(join(root, 'extracted/.extract-stamp.json'), 'utf8'));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'extract-'));
  vi.stubEnv('GAMEDATA_ROOT', root);
  vi.stubEnv('ASTUDIO_CLI', 'faux-cli');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.resetModules(); // les chemins se figent à l'import
  cli.mockReset();
  mkdirSync(join(root, 'extracted/bytes'), { recursive: true });
  writeFileSync(join(root, 'extracted/bytes/Ancien.bytes'), '');
  writeFileSync(
    join(root, 'extracted/.extract-stamp.json'),
    JSON.stringify({ bytes: 'SIG', images: 'IMG' }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe('runTarget', () => {
  it('empreinte inchangée : sautée', async () => {
    const { runTarget } = await import('./extract');
    runTarget('bytes', false, []);
    expect(cli).not.toHaveBeenCalled();
  });

  it('--force interrompu : la passe suivante rejoue au lieu de croire la sortie complète', async () => {
    const { runTarget } = await import('./extract');
    cli.mockImplementationOnce(() => {
      throw new Error('interrompu');
    });
    expect(() => runTarget('bytes', true, [])).toThrow('interrompu');
    expect(existsSync(join(root, 'extracted/bytes/Ancien.bytes'))).toBe(false);
    expect(stamp()).toEqual({ images: 'IMG' }); // l'autre cible garde la sienne

    runTarget('bytes', false, []);
    expect(cli).toHaveBeenCalledTimes(2);
    expect(stamp()).toEqual({ images: 'IMG', bytes: 'SIG' });
  });
});
