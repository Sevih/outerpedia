/**
 * `assets-push.mjs` lancé pour de vrai, SANS aucun envoi possible : dossier
 * temporaire, fausses clés, et un module préchargé (`--import`) qui remplace
 * `spawnSync` et `fetch` par des témoins. Rien ne sort du poste, et chaque appel
 * qui serait sorti est noté.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePushArgs } from './assets-push-args.mjs';

const SCRIPT = resolve('scripts/assets-push.mjs');
const STATE = 'datagen/assets/pushed.json';

const WITNESS = `
import cp from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const note = (line) => appendFileSync(process.env.WITNESS_LOG, line + '\\n');
const past = process.env.WITNESS_PAST;
cp.spawnSync = (cmd, args) => {
  if (cmd === 'git') return { status: 0, stdout: !past ? '' : args[0] === 'log' ? 'abc' : past };
  note(cmd + ' ' + args[0]);
  return { status: 0 };
};
syncBuiltinESMExports();
globalThis.fetch = async (url, init) => {
  note('fetch ' + JSON.parse(init.body).files.join(' '));
  return { ok: true, json: async () => ({ success: true }) };
};
`;

let dir: string;
const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assets-push-'));
  write('witness.mjs', WITNESS);
  write('.assets-staging/images/neuve.webp', 'neuve');
  write('.assets-staging/images/changee.webp', 'après');
  write(STATE, JSON.stringify({ 'images/changee.webp': 'ancien-sha1' }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const keys = (): void =>
  write(
    '.env.local',
    [
      'R2_ENDPOINT=https://r2.invalid',
      'R2_BUCKET=essai',
      'R2_ACCESS_KEY_ID=faux',
      'R2_SECRET_ACCESS_KEY=faux',
      'CLOUDFLARE_API_TOKEN=faux',
      'CLOUDFLARE_ZONE_ID=faux',
    ].join('\n'),
  );

function push(...args: string[]) {
  const log = join(dir, 'witness.log');
  const r = spawnSync(
    process.execPath,
    ['--import', pathToFileURL(join(dir, 'witness.mjs')).href, SCRIPT, ...args],
    { cwd: dir, encoding: 'utf8', env: { ...process.env, WITNESS_LOG: log } },
  );
  return {
    status: r.status,
    out: r.stdout,
    err: r.stderr,
    calls: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [],
    state: JSON.parse(readFileSync(join(dir, STATE), 'utf8')) as Record<string, string>,
  };
}

const UNTOUCHED = { 'images/changee.webp': 'ancien-sha1' };

describe('assets-push.mjs', () => {
  it('sans argument : envoie, purge et note l’état (le témoin voit bien les appels)', () => {
    keys();
    const r = push();
    expect(r.err).toBe('');
    expect(r.status).toBe(0);
    expect(r.calls).toEqual([
      'rclone version',
      'rclone copy',
      'fetch https://img.outerpedia.com/images/neuve.webp https://img.outerpedia.com/images/changee.webp',
    ]);
    expect(Object.keys(r.state)).toEqual(['images/changee.webp', 'images/neuve.webp']);
    expect(r.state).not.toMatchObject(UNTOUCHED);
  });

  it.each(['--dryrun', '--prefix', '--prefix=', '--', 'images/'])(
    'argument inconnu %s : arrêt avant tout envoi',
    (arg) => {
      keys();
      const r = push('--full', arg);
      expect(r.status).toBe(1);
      expect(r.err).toContain("rien n'a été envoyé");
      expect(r.err).toContain('sans « -- » devant');
      expect(r.calls).toEqual([]);
      expect(r.state).toEqual(UNTOUCHED);
    },
  );

  it.each([[[]], [['--full']], [['--purge-only']], [['--prefix=images/']]])(
    '--dry-run avec %j : liste, sans rien appeler ni écrire',
    (extra) => {
      keys();
      const r = push('--dry-run', ...extra);
      expect(r.status).toBe(0);
      expect(r.out).toContain('images/neuve.webp');
      expect(r.out).toContain('images/changee.webp');
      expect(r.out).toContain('rien envoyé, rien purgé');
      expect(r.calls).toEqual([]);
      expect(r.state).toEqual(UNTOUCHED);
    },
  );

  it('--dry-run n’a pas besoin des clés, un vrai envoi si', () => {
    expect(push('--dry-run')).toMatchObject({ status: 0, calls: [] });
    expect(push()).toMatchObject({ status: 1, calls: [] });
  });
});

describe('fichiers de Syncthing au staging', () => {
  it.each(['images/neuve.sync-conflict-20261002-161506-I44NHGY.webp'])(
    '%s : ni envoyé, ni purgé, ni noté',
    (key) => {
      keys();
      write(`.assets-staging/${key}`, 'copie');
      const r = push();
      expect(r.status).toBe(0);
      expect(r.calls.join(' ')).not.toContain('sync');
      expect(Object.keys(r.state)).toEqual(['images/changee.webp', 'images/neuve.webp']);
    },
  );
});

describe('un poste en retard n’écrase pas les images récentes', () => {
  const VERSION = 'datagen/assets/pushed-version.json';
  const stage = (resVersion: string): void =>
    write('.assets-staging/.game-version.json', JSON.stringify({ resVersion }));
  const sent = (): unknown => JSON.parse(readFileSync(join(dir, VERSION), 'utf8'));
  beforeEach(() => {
    keys();
    write(VERSION, JSON.stringify({ resVersion: '1.11.903' }));
  });

  it.each([[[]], [['--dry-run']], [['--full']]])(
    'staging plus ancien, %j : rien ne part',
    (extra) => {
      stage('1.11.99');
      const r = push(...extra);
      expect(r.status).toBe(1);
      expect(r.err).toContain('1.11.99, plus ancien que le dernier envoi (1.11.903)');
      expect(r.err).toContain('pnpm assets:push --allow-older');
      expect(r.err).not.toContain('pnpm commit');
      expect(r.calls.join(' ')).not.toMatch(/copy|fetch/);
      expect(r.state).toEqual(UNTOUCHED);
      expect(sent()).toEqual({ resVersion: '1.11.903' });
    },
  );

  it('staging sans version : rien ne part, la collecte est à lancer', () => {
    const r = push();
    expect(r.status).toBe(1);
    expect(r.err).toContain('pnpm assets:collect');
    expect(r.state).toEqual(UNTOUCHED);
  });

  it.each(['images/~syncthing~neuve.webp.tmp', 'images/.syncthing.neuve.webp.tmp'])(
    'réception en cours (%s) : rien ne part',
    (key) => {
      stage('1.11.903');
      write(`.assets-staging/${key}`, 'moitié');
      const r = push();
      expect(r.status).toBe(1);
      expect(r.err).toContain('pas fini de recevoir');
      expect(r.state).toEqual(UNTOUCHED);
    },
  );

  it.each(['1.11.903', '1.11.1000'])('staging en %s : part, et la version est notée', (v) => {
    stage(v);
    const r = push();
    expect(r).toMatchObject({ status: 0, err: '' });
    expect(r.calls).toContain('rclone copy');
    expect(sent()).toEqual({ resVersion: v });
  });

  it.each(['images/patch-notes/', 'images/4-comics/'])(
    '--only=%s : part même d’un staging en retard, seul, sans noter de version',
    (family) => {
      stage('1.11.902');
      write(`.assets-staging/${family}a.webp`, 'a');
      write('.assets-staging/images/~syncthing~neuve.webp.tmp', 'moitié');
      const r = push(`--only=${family}`);
      expect(r).toMatchObject({ status: 0, err: '' });
      expect(r.calls).toEqual([
        'rclone version',
        'rclone copy',
        `fetch https://img.outerpedia.com/${family}a.webp`,
      ]);
      expect(r.state).toEqual({ ...UNTOUCHED, [`${family}a.webp`]: expect.any(String) });
      expect(sent()).toEqual({ resVersion: '1.11.903' });
    },
  );

  it('--only= refuse une famille qui vient du jeu', () => {
    const r = push('--only=images/characters/');
    expect(r.status).toBe(1);
    expect(r.calls).toEqual([]);
  });

  it('--prefix s’ajoute au diff : tout part, la version notée est la bonne', () => {
    stage('1.11.904');
    const r = push('--prefix=audio/');
    expect(r.calls.at(-1)).toContain('images/neuve.webp');
    expect(r.calls.at(-1)).toContain('images/changee.webp');
    expect(sent()).toEqual({ resVersion: '1.11.904' });
  });

  it('même version, image revenue à un envoi passé : rien ne part, sauf --allow-older', () => {
    stage('1.11.903');
    const old = createHash('sha1').update('après').digest('hex');
    process.env.WITNESS_PAST = JSON.stringify({ 'images/changee.webp': old });
    try {
      const r = push();
      expect(r.status).toBe(1);
      expect(r.err).toContain('images/changee.webp');
      expect(r.err).toContain('pnpm commit --allow-older');
      expect(r.calls.join(' ')).not.toMatch(/copy|fetch/);
      expect(r.state).toEqual(UNTOUCHED);
      expect(push('--allow-older').status).toBe(0);
    } finally {
      delete process.env.WITNESS_PAST;
    }
  });

  it('nouvelle version : une ancienne image reprise par le jeu part', () => {
    stage('1.11.904');
    const old = createHash('sha1').update('après').digest('hex');
    process.env.WITNESS_PAST = JSON.stringify({ 'images/changee.webp': old });
    try {
      expect(push().status).toBe(0);
    } finally {
      delete process.env.WITNESS_PAST;
    }
  });

  it.each([STATE, VERSION])('%s illisible (conflit git) : arrêt, fichier laissé tel quel', (f) => {
    stage('1.11.903');
    const broken = '<<<<<<< HEAD\n{}\n';
    write(f, broken);
    const r = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(join(dir, 'witness.mjs')).href, SCRIPT],
      { cwd: dir, encoding: 'utf8', env: { ...process.env, WITNESS_LOG: join(dir, 'w.log') } },
    );
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${f} est illisible`);
    expect(readFileSync(join(dir, f), 'utf8')).toBe(broken);
  });

  it('--allow-older : le retour en arrière voulu part', () => {
    stage('1.11.902');
    expect(push('--allow-older').status).toBe(0);
    expect(sent()).toEqual({ resVersion: '1.11.902' });
  });
});

describe('audio : comparé par sa source', () => {
  const KEY = 'audio/bgm/Lobby_01.mp3';
  beforeEach(() => {
    rmSync(join(dir, '.assets-staging/images'), { recursive: true });
    keys();
    write(`.assets-staging/${KEY}`, 'octets de ce poste');
    write(STATE, JSON.stringify({ [KEY]: 'src:s1' }));
  });
  const staged = (source: string): void =>
    write('.assets-staging/.audio-sources.json', JSON.stringify({ [KEY]: source }));

  it('même source : rien ne part', () => {
    staged('s1');
    const r = push();
    expect(r).toMatchObject({ status: 0, err: '', calls: ['rclone version'] });
    expect(r.state).toEqual({ [KEY]: 'src:s1' });
  });

  it('source nouvelle : la piste part et l’état la note', () => {
    staged('s2');
    const r = push();
    expect(r.calls).toContain('rclone copy');
    expect(r.state).toEqual({ [KEY]: 'src:s2' });
  });

  it.each(['--full', '--prefix=audio/'])('%s force l’envoi malgré la même source', (arg) => {
    staged('s1');
    const r = push(arg);
    expect(r.calls).toContain('rclone copy');
    expect(r.state).toEqual({ [KEY]: 'src:s1' });
  });

  it('staging sans empreinte : rien ne part, et c’est dit', () => {
    const r = push();
    expect(r.calls).toEqual(['rclone version']);
    expect(r.err).toContain('1 piste(s) audio de source inconnue');
    expect(r.state).toEqual({ [KEY]: 'src:s1' });
  });
});

describe('parsePushArgs', () => {
  it('lit les options connues, --prefix répétable', () => {
    expect(parsePushArgs(['--full', '--prefix=a/', '--prefix=b/', '--dry-run'])).toEqual({
      full: true,
      purgeOnly: false,
      dryRun: true,
      allowOlder: false,
      only: null,
      prefixes: ['a/', 'b/'],
    });
  });
});
