/** Collecte audio : copie du pool et suivi des empreintes de source. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { collectAudio, type AudioPaths } from './collect-audio';

let root: string;
let paths: AudioPaths;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'audio-'));
  paths = { pool: join(root, 'pool'), sources: join(root, 'src.json'), staging: join(root, 'st') };
  mkdirSync(paths.pool);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const pool = (body: string, source?: string): void => {
  writeFileSync(join(paths.pool, 'A.mp3'), body);
  writeFileSync(paths.sources, JSON.stringify(source ? { 'A.mp3': source } : {}));
};
const staged = () => ({
  body: readFileSync(join(paths.staging, 'audio/bgm/A.mp3'), 'utf8'),
  sources: JSON.parse(readFileSync(join(paths.staging, '.audio-sources.json'), 'utf8')) as unknown,
});

it('copie la piste et note sa source, puis ne recopie plus', () => {
  pool('son1', 's1');
  expect(collectAudio(paths)).toEqual({ copied: 1, skipped: 0 });
  expect(staged()).toEqual({ body: 'son1', sources: { 'audio/bgm/A.mp3': 's1' } });
  expect(collectAudio(paths)).toEqual({ copied: 0, skipped: 1 });
});

it('source nouvelle, même taille : recopiée quand même', () => {
  pool('son1', 's1');
  collectAudio(paths);
  pool('son2', 's2');
  expect(collectAudio(paths).copied).toBe(1);
  expect(staged()).toEqual({ body: 'son2', sources: { 'audio/bgm/A.mp3': 's2' } });
});

it('piste sans empreinte dans le pool : l’ancienne ne reste pas au staging', () => {
  pool('son1', 's1');
  collectAudio(paths);
  pool('son1');
  collectAudio(paths);
  expect(staged().sources).toEqual({});
});

it('copie en conflit de Syncthing : jamais collectée', () => {
  pool('son1', 's1');
  writeFileSync(join(paths.pool, 'A.sync-conflict-20261225-103500-I44NHGY.mp3'), 'son1');
  expect(collectAudio(paths)).toEqual({ copied: 1, skipped: 0 });
  expect(readdirSync(join(paths.staging, 'audio/bgm'))).toEqual(['A.mp3']);
});
