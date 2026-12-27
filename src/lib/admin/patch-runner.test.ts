/**
 * Contrat du verrou « un seul travail à la fois », du lancement de pnpm sans
 * shell et de l'environnement des commandes. Aucune commande n'est lancée : le
 * lanceur réel tourne sur un `spawn` factice.
 */
import type { SpawnOptions, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquirePatchJob, scriptInvocation, runningPatchJob, spawnLauncher } from './patch-runner';

describe('acquirePatchJob', () => {
  const held: Array<() => void> = [];
  const take = (label: string) => {
    const release = acquirePatchJob(label);
    if (release) held.push(release);
    return release;
  };
  afterEach(() => {
    for (const release of held.splice(0)) release();
  });

  it('refuse un second travail tant que le premier tourne', () => {
    expect(take('promotion')).toBeTypeOf('function');
    expect(runningPatchJob()).toBe('promotion');
    expect(take('publication')).toBeNull();
    expect(runningPatchJob()).toBe('promotion');
  });

  it('se reprend une fois relâché', () => {
    const release = take('promotion');
    release?.();
    expect(runningPatchJob()).toBeUndefined();
    expect(take('publication')).toBeTypeOf('function');
    expect(runningPatchJob()).toBe('publication');
  });

  it('un relâchement rejoué ne libère pas le travail SUIVANT', () => {
    const first = take('promotion');
    first?.();
    take('publication');
    first?.();
    expect(runningPatchJob()).toBe('publication');
    expect(take('revue')).toBeNull();
  });
});

describe('spawnLauncher (spawn factice)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** Note ce que `spawn` reçoit, puis rend un enfant qui écrit `stdout` et sort en 0. */
  const fakeSpawn = (stdout: string) => {
    const spawned: Array<{ command: string; args: readonly string[]; options: SpawnOptions }> = [];
    const spawnFn = ((command: string, args: readonly string[], options: SpawnOptions) => {
      spawned.push({ command, args, options });
      const child = Object.assign(new EventEmitter(), {
        stdout: new PassThrough(),
        stderr: new PassThrough(),
      });
      child.stdout.on('end', () => setImmediate(() => child.emit('close', 0)));
      child.stdout.end(stdout);
      child.stderr.end();
      return child;
    }) as unknown as typeof spawn;
    return { spawned, spawnFn };
  };

  it('toute commande part sans shell, avec l’environnement du serveur et GIT_TERMINAL_PROMPT=0', async () => {
    // Le reste de l'environnement suit ; une valeur héritée du terminal est écrasée.
    vi.stubEnv('PATCH_RUNNER_TEMOIN', 'gardé');
    vi.stubEnv('GIT_TERMINAL_PROMPT', '1');
    const { spawned, spawnFn } = fakeSpawn('abc123\n');
    const said: string[] = [];
    const launch = spawnLauncher((line) => said.push(line), spawnFn);

    expect(await launch('git', ['fetch', 'origin', 'main'])).toEqual({
      code: 0,
      stdout: 'abc123\n',
    });
    // pnpm aussi : `pnpm commit` lance ses propres `git fetch`.
    await launch('pnpm', ['commit', '--no-push']);

    expect(spawned.map((s) => [s.command, ...s.args].join(' '))).toEqual([
      'git fetch origin main',
      'pnpm commit --no-push',
    ]);
    for (const { options } of spawned) {
      expect(options.shell).toBe(false);
      expect(options.env).toMatchObject({
        GIT_TERMINAL_PROMPT: '0',
        PATCH_RUNNER_TEMOIN: 'gardé',
      });
    }
    expect(said).toEqual(['abc123', 'abc123']);
    // L'environnement du serveur, lui, n'est pas touché.
    expect(process.env.GIT_TERMINAL_PROMPT).toBe('1');
  });
});

describe('scriptInvocation', () => {
  it('lance le fichier du script par node et tsx, ses arguments à la suite', () => {
    expect(
      scriptInvocation(
        ['datagen:promote', '--apply'],
        { 'datagen:promote': 'tsx datagen/promote.ts' },
        'C:\\node\\node.exe',
      ),
    ).toEqual({
      command: 'C:\\node\\node.exe',
      args: ['node_modules/tsx/dist/cli.mjs', 'datagen/promote.ts', '--apply'],
    });
  });

  it.each(['datagen:patch', 'datagen:promote', 'commit', 'getNews'])(
    'connaît « %s », que quick lance, dans le vrai package.json',
    (name) => {
      const { args } = scriptInvocation([name]);
      for (const file of args) expect(existsSync(file), file).toBe(true);
    },
  );

  it('refuse un script inconnu, ou qui n’est pas un simple « tsx <fichier> »', () => {
    expect(() => scriptInvocation(['absent'], {})).toThrow('absent');
    expect(() => scriptInvocation(['x'], { x: 'tsx a.ts && tsx b.ts' })).toThrow('tsx <fichier>');
  });
});
