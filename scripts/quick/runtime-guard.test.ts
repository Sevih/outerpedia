/** `remoteCopy` sur de vrais dépôts jetables ; R2 est une fonction, rien ne sort du poste. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { remoteCopy } from './actions/runtime-guard';

const PATH = 'data/curated/banner.json';
const A = [{ id: '1', name: 'Rin' }];
const AB = [...A, { id: '2', name: 'Titia' }];
const AC = [...A, { id: '3', name: 'Eva' }];

let dir: string;
const save = (list: unknown): void => writeFileSync(join(dir, PATH), JSON.stringify(list));
const commit = (list: unknown): void => {
  save(list);
  const run = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  run('add', '.');
  run('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--no-verify', '-m', 'x');
};
const r2 = (list: unknown) =>
  vi.fn(async () => ({ body: JSON.stringify(list, null, 2), etag: '"v1"' }));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'runtime-guard-'));
  mkdirSync(join(dir, 'data/curated'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: dir });
  commit(A);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('R2 comme le disque : l’ETag, lu sous la bonne clé', async () => {
  const read = r2([{ name: 'Rin', id: '1' }]);
  expect(await remoteCopy(PATH, read, dir)).toEqual({ etag: '"v1"' });
  expect(read).toHaveBeenCalledWith('data/banner.json');
});

it('l’autre PC a publié une bannière que ce poste n’a pas : refus', async () => {
  commit(AC);
  const out = await remoteCopy(PATH, r2(AB), dir);
  expect(out).toMatchObject({ foreign: expect.stringContaining('git pull --rebase') });
});

it('R2 en retard sur ce poste (publication ratée, puis commit) : passe', async () => {
  commit(AB);
  commit([...AB, ...AC.slice(1)]);
  expect(await remoteCopy(PATH, r2(AB), dir)).toEqual({ etag: '"v1"' });
});

it('écrit et publié mais pas committé : le disque suffit', async () => {
  save(AB);
  expect(await remoteCopy(PATH, r2(AB), dir)).toEqual({ etag: '"v1"' });
});

it('R2 absent, illisible ou en panne : dit, sans refus', async () => {
  expect(await remoteCopy(PATH, async () => null, dir)).toEqual({
    unread: 'data/banner.json absent de R2',
  });
  expect(await remoteCopy(PATH, async () => Promise.reject(new Error('HTTP 500')), dir)).toEqual({
    unread: 'R2 illisible : HTTP 500',
  });
});
