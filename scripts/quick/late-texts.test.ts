import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitPaths } from './actions/git';
import { LATE_PATH, confirmTranslations, lateTexts, textPairs } from './actions/late-texts';
import { lateIn } from './ui/late.mjs';

const EVENTS = 'data/curated/events.json';
const VERSIONS = 'src/app/[lang]/guides/_contents/world-boss/x/versions';

describe('les textes à retraduire, gardés dans le dépôt', () => {
  let root = '';
  const sh = (...args: string[]): string => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} : ${r.stderr}`);
    return r.stdout.trim();
  };
  const write = (path: string, data: unknown): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  };
  const save = (path: string, data: unknown) => {
    write(path, data);
    expect(commitPaths([path], 'chore: essai', undefined, root).ok).toBe(true);
    expect(sh('status', '--porcelain')).toBe('');
  };
  const list = (): string => readFileSync(join(root, LATE_PATH), 'utf8');

  beforeEach(() => {
    for (const key of Object.keys(process.env))
      if (key.startsWith('GIT_')) vi.stubEnv(key, undefined);
    root = mkdtempSync(join(tmpdir(), 'quick-late-'));
    sh('init', '-q', '-b', 'main');
    sh('config', 'user.name', 'quick test');
    sh('config', 'user.email', 'quick@test.invalid');
    sh('config', 'commit.gpgsign', 'false');
    mkdirSync(join(root, dirname(LATE_PATH)), { recursive: true });
    write('data.json', {});
    sh('add', '-A');
    sh('commit', '-q', '-m', 'depart');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it('un anglais changé seul entre dans la liste, sans aucun texte, et y reste', () => {
    save(EVENTS, [{ title: { en: 'One a', fr: 'Un a', es: 'Uno a' } }]);
    expect(lateTexts(root)).toEqual([]);
    save(EVENTS, [{ title: { en: 'Two a', fr: 'Un a', es: 'Dos a' } }]);
    expect(lateTexts(root)).toEqual([['Two a', 'fr', 'Un a']]);
    expect(list()).not.toMatch(/Two|Un a/);
    // Un autre texte ajouté devant : le retard suit le texte, pas son rang.
    save(EVENTS, [{ title: { en: 'New' } }, { title: { en: 'Two a', fr: 'Un a', es: 'Dos a' } }]);
    expect(lateTexts(root)).toEqual([['Two a', 'fr', 'Un a']]);
  });

  it('se vide : traduction refaite, anglais remis après deux retouches, texte retiré', () => {
    const at = (en: string, fr: string) => save(EVENTS, [{ title: { en, fr } }]);
    at('One b', 'Un b');
    at('Two b', 'Un b');
    at('Two b', 'Deux b');
    expect(lateTexts(root)).toEqual([]);
    expect(list()).toBe('{}\n');
    at('Three b', 'Deux b');
    at('Four b', 'Deux b');
    expect(lateTexts(root)).toHaveLength(1);
    at('Two b', 'Deux b');
    expect(lateTexts(root)).toEqual([]);
    at('Five b', 'Deux b');
    save(EVENTS, []);
    expect(list()).toBe('{}\n');
  });

  it('une traduction rendue à l’identique est à jour : avant comme après l’enregistrement', () => {
    save(EVENTS, [{ title: { en: 'Teh c', fr: 'Le c' } }]);
    save(EVENTS, [{ title: { en: 'The c', fr: 'Le c' } }]);
    expect(lateTexts(root)).toHaveLength(1);
    expect(confirmTranslations(['The c'], [{ fr: 'Autre' }], root)).toEqual([]);
    expect(confirmTranslations(['The c'], [{ fr: 'Le c' }], root)).toEqual([LATE_PATH]);
    expect(lateTexts(root)).toEqual([]);
    expect(commitPaths([LATE_PATH], 'chore: liste', undefined, root).ok).toBe(true);

    confirmTranslations(['The c!'], [{ fr: 'Le c' }], root);
    save(EVENTS, [{ title: { en: 'The c!', fr: 'Le c' } }]);
    expect(lateTexts(root)).toEqual([]);
  });

  it('une version de guide copiée puis retouchée se compare à ses sœurs', () => {
    save(`${VERSIONS}/2026-10/tips.json`, { tip: { en: 'One d', fr: 'Un d' } });
    save(`${VERSIONS}/2026-11/tips.json`, { tip: { en: 'Two d', fr: 'Un d' } });
    expect(lateTexts(root)).toEqual([['Two d', 'fr', 'Un d']]);
  });

  it('les puces vont une à une ; un fichier hors des sections n’est pas suivi', () => {
    const lines = { en: ['a e', 'b e'], fr: ['A e', 'B e'] };
    expect(textPairs({ content: lines })).toEqual([
      ['a e', 'fr', 'A e'],
      ['b e', 'fr', 'B e'],
    ]);
    save('data/curated/changelog.json', [{ content: lines }]);
    save('data/curated/changelog.json', [{ content: { ...lines, en: ['a e', 'c e'] } }]);
    expect(lateTexts(root)).toEqual([['c e', 'fr', 'B e']]);
    save('data.json', { t: { en: 'One f', fr: 'Un f' } });
    save('data.json', { t: { en: 'Two f', fr: 'Un f' } });
    expect(lateTexts(root)).toHaveLength(1);
  });

  it('côté page, `lateIn` reconnaît un texte et une liste de puces', () => {
    const late = lateIn([['c', 'fr', 'B']]);
    expect(late({ en: 'c ', fr: 'B' }, 'en')).toBe(true);
    expect(late({ en: 'c', fr: 'C' }, 'en')).toBe(false);
    expect(late({ en: ['a', 'c'], fr: ['A', 'B'] }, 'en')).toBe(true);
    expect(lateIn(undefined)({ en: 'c', fr: 'B' }, 'en')).toBe(false);
  });
});
