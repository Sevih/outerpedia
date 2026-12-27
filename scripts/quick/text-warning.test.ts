import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commitPaths } from './actions/git';
import { textWarning } from './actions/text-warning';

const GUIDE = 'src/app/[lang]/guides/_contents/special-request/essai/2026-12.json';
let dir: string;
const write = (path: string, data: unknown): string => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), JSON.stringify(data));
  return path;
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'text-warning-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('textWarning', () => {
  it('dit la langue, l’extrait et l’endroit, sur une ligne', () => {
    const tips = [{ en: '{B/BT_CALL_BACKUP} dual attacks', kr: '{C/Mage}를 쓰세요' }];
    const [line, ...rest] = textWarning([write(GUIDE, { tips })], dir);
    expect(rest).toEqual([]);
    expect(line).toContain('ces 2 textes');
    expect(line).toMatch(/en mot répété « .*dual attacks »/);
    expect(line).toContain('kr « 마법형를 » → « 마법형을 » (2026-12 tips 0)');
  });

  it('rien pour un texte juste, le journal du site, un autre dossier, un fichier supprimé', () => {
    const bad = { en: '{B/BT_CALL_BACKUP} dual attacks' };
    const paths = [
      write(GUIDE, { en: 'Bring a {C/Mage}' }),
      write('data/curated/changelog.json', bad),
      write('data/generated/x.json', bad),
      'data/curated/absent.json',
    ];
    expect(textWarning(paths, dir)).toEqual([]);
  });

  it('l’enregistrement est committé quand même, l’avertissement en dernière ligne', () => {
    const git = (...a: string[]) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    git('config', 'user.name', 'essai');
    git('config', 'user.email', 'essai@example.invalid');
    git('commit', '-q', '--allow-empty', '--no-verify', '-m', 'chore: base');
    const path = write('data/curated/items.json', { a: { en: 'x', kr: '영웅은(는) 강하다' } });
    const r = commitPaths([path], 'chore(items): essai', undefined, dir);
    expect(r.ok).toBe(true);
    expect(r.log.at(-1)).toContain('particule au choix « 은(는) » (items a)');
    expect(git('status', '--porcelain').stdout).toBe('');
  });
});
