/**
 * Provisioning R2 des outils : rien ne s'installe sans l'empreinte épinglée, et
 * un écart laisse en place ce qui l'était. Aucun réseau : la copie est injectée.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { damagedFiles, FFMPEG, FFPROBE, IL2CPPDUMPER, installFromR2, type Tool } from './tools';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const TOOL: Tool = {
  name: 'outil',
  exe: 'outil.exe',
  r2: { 'outil.exe': sha('exe'), 'lib.dll': sha('dll') },
};

const TOOL_NUGET = { id: 'outil', version: '1', sha256: 'x' };

let root: string;
let dir: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tools-'));
  dir = join(root, 'outil');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Un faux R2 : dépose ces fichiers dans le dossier demandé. */
const serving =
  (files: Record<string, string>) =>
  (_src: string, dest: string): void => {
    mkdirSync(dest, { recursive: true });
    for (const [name, body] of Object.entries(files)) writeFileSync(join(dest, name), body);
  };

describe('installFromR2', () => {
  it('installe quand tout correspond, sans laisser de dossier de travail', () => {
    installFromR2(TOOL, dir, serving({ 'outil.exe': 'exe', 'lib.dll': 'dll' }));
    expect(readdirSync(dir).sort()).toEqual(['lib.dll', 'outil.exe']);
    expect(readdirSync(root)).toEqual(['outil']);
  });

  it('ne demande que les fichiers épinglés, et n’installe pas un intrus', () => {
    let asked: string[] = [];
    installFromR2(TOOL, dir, (src, dest, extra = []) => {
      asked = [src, ...extra];
      serving({ 'outil.exe': 'exe', 'lib.dll': 'dll', 'intrus.dll': 'x' })(src, dest);
    });
    expect(asked).toEqual(['tools/outil', '--include', '/outil.exe', '--include', '/lib.dll']);
    expect(existsSync(join(dir, 'intrus.dll'))).toBe(false);
  });

  it.each([
    ['une dll modifiée', { 'outil.exe': 'exe', 'lib.dll': 'piégée' }, /lib\.dll/],
    ['un exécutable modifié', { 'outil.exe': 'piégé', 'lib.dll': 'dll' }, /outil\.exe/],
    ['un fichier manquant', { 'outil.exe': 'exe' }, /lib\.dll \(absent\)/],
  ])('%s : refus, l’existant reste intact', (_label, files, message) => {
    mkdirSync(dir);
    writeFileSync(join(dir, 'lib.dll'), 'ancienne');
    expect(() => installFromR2(TOOL, dir, serving(files as Record<string, string>))).toThrow(
      message,
    );
    expect(readdirSync(dir)).toEqual(['lib.dll']);
    expect(readFileSync(join(dir, 'lib.dll'), 'utf8')).toBe('ancienne');
    expect(readdirSync(root)).toEqual(['outil']);
  });

  it('une copie qui échoue ne laisse rien', () => {
    expect(() =>
      installFromR2(TOOL, dir, (src, dest) => {
        serving({ 'lib.dll': 'dll' })(src, dest);
        throw new Error('réseau coupé');
      }),
    ).toThrow('réseau coupé');
    expect(readdirSync(root)).toEqual([]);
  });

  it('efface d’abord le reste d’une installation tuée en route', () => {
    let work = '';
    installFromR2(TOOL, dir, (src, dest) => {
      work = dest;
      serving({ 'outil.exe': 'exe', 'lib.dll': 'dll' })(src, dest);
    });
    // Le processus tué : son dossier de travail est resté, à moitié rempli.
    rmSync(dir, { recursive: true });
    serving({ 'lib.dll': 'dll', 'reste.part': 'x' })('', work);

    // Le téléchargement suivant est incomplet : l'ancienne dll ne doit pas le compléter.
    expect(() =>
      installFromR2(TOOL, dir, (src, dest) => {
        expect(dest).toBe(work);
        expect(existsSync(dest)).toBe(false);
        serving({ 'outil.exe': 'exe' })(src, dest);
      }),
    ).toThrow(/lib\.dll \(absent\)/);
    expect(readdirSync(root)).toEqual([]);
  });

  it('un outil sans empreinte est refusé', () => {
    expect(() => installFromR2({ name: 'nu', exe: 'nu.exe' }, dir, serving({}))).toThrow(/nu/);
  });
});

it.each([FFMPEG, FFPROBE, IL2CPPDUMPER])('$exe a son empreinte épinglée', (tool) => {
  expect(tool.r2?.[tool.exe]).toMatch(/^[0-9a-f]{64}$/);
});

describe('damagedFiles — outil installé puis abîmé', () => {
  it('R2 : nomme le fichier changé ou manquant', () => {
    installFromR2(TOOL, dir, serving({ 'outil.exe': 'exe', 'lib.dll': 'dll' }));
    expect(damagedFiles(TOOL, dir)).toEqual([]);
    writeFileSync(join(dir, 'lib.dll'), 'abîmé');
    expect(damagedFiles(TOOL, dir)).toEqual(['lib.dll']);
  });

  it('NuGet et release : l’empreinte de l’exe est notée au premier contrôle, puis exigée', () => {
    const pinned: Tool = { name: 'outil', exe: 'outil.exe', nuget: TOOL_NUGET };
    mkdirSync(dir, { recursive: true });
    expect(damagedFiles(pinned, dir)).toEqual(['outil.exe']);
    writeFileSync(join(dir, 'outil.exe'), 'exe');
    expect(damagedFiles(pinned, dir)).toEqual([]);
    writeFileSync(join(dir, 'outil.exe'), 'tronqué');
    expect(damagedFiles(pinned, dir)).toEqual(['outil.exe']);
  });
});
