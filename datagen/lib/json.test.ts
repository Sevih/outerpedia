/**
 * readCuratedJson — le contrat qui distingue les DEUX cas que les anciens
 * `try { parse } catch { vide }` confondaient : fichier absent (OK, undefined)
 * vs JSON cassé (throw nommant le fichier). Fichiers réels dans un tmpdir —
 * aucune dépendance à `.gamedata` ni à `data/` (CI-safe).
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { format, resolveConfig } from 'prettier';
import { canonicalJson, readCuratedJson, writeJson } from './json';

// Le helper résout relativement au cwd : on repasse les chemins absolus du
// tmpdir en relatif pour exercer le même chemin de code que les vrais appels.
const dir = mkdtempSync(join(tmpdir(), 'curated-json-'));
const rel = (name: string): string => relative(process.cwd(), join(dir, name));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('readCuratedJson', () => {
  it('fichier absent → undefined (pas de curation, cas normal)', () => {
    expect(readCuratedJson(rel('inexistant.json'))).toBeUndefined();
  });

  it('JSON valide → objet parsé', () => {
    writeFileSync(join(dir, 'ok.json'), '{ "a": 1, "_doc": "note" }\n');
    expect(readCuratedJson<{ a: number }>(rel('ok.json'))).toEqual({ a: 1, _doc: 'note' });
  });

  it('JSON cassé → throw nommant le fichier (jamais un vide silencieux)', () => {
    writeFileSync(join(dir, 'casse.json'), '{ "a": 1, }\n'); // virgule traînante
    const path = rel('casse.json');
    expect(() => readCuratedJson(path)).toThrowError(path);
    expect(() => readCuratedJson(path)).toThrowError(/JSON invalide/);
  });

  it('fichier tronqué (sauvegarde interrompue) → throw aussi', () => {
    writeFileSync(join(dir, 'tronque.json'), '{ "a": {');
    expect(() => readCuratedJson(rel('tronque.json'))).toThrowError(/JSON invalide/);
  });

  it('fichier vide → throw (un curé vide légitime est `{}`, pas 0 octet)', () => {
    writeFileSync(join(dir, 'vide.json'), '');
    expect(() => readCuratedJson(rel('vide.json'))).toThrowError(/JSON invalide/);
  });
});

describe('canonicalJson — à l’octet ce que prettier rend', () => {
  it('tout data/generated se réécrit à l’identique (le hook y passe prettier)', () => {
    const root = 'data/generated';
    const bad = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.json'))
      .filter((f) => {
        const raw = readFileSync(join(root, f), 'utf8');
        return canonicalJson(JSON.parse(raw)) !== raw;
      });
    expect(bad).toEqual([]);
  });

  it('1500 valeurs au hasard, comparées à prettier avec la config du projet', async () => {
    const config = await resolveConfig('data/generated/x.json', { editorconfig: true });
    // Tirage à graine fixe : un échec se rejoue.
    let seed = 20261222;
    const r = (n: number): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return Math.floor((seed / 0x80000000) * n);
    };
    const list = <T>(max: number, make: () => T): T[] => Array.from({ length: r(max) }, make);
    const BITS = ['a', 'é', 'スキル', 'x'.repeat(12), '한국', '😀', 'a b', '"', '\\n', '1', '\t'];
    const text = (): string => list(6, () => BITS[r(BITS.length)]).join('');
    // Une clé sur trois finit près de la colonne 100, où une valeur courte ne tient plus.
    const key = (): string =>
      r(3) ? text() : r(2) ? 'k'.repeat(80 + r(25)) : 'スキル'.repeat(13 + r(5)) + text();
    const NUMBERS = [
      () => r(10),
      () => -r(1000),
      () => r(1e6) / 997,
      () => (r(90) + 1) * 1e21,
      () => (r(90) + 1) * 1e-9,
    ];
    const number = (): number => NUMBERS[r(NUMBERS.length)]();
    const value = (depth: number): unknown => {
      const kind = r(depth > 4 ? 5 : 11);
      if (kind < 2) return number();
      if (kind === 2) return text();
      if (kind === 3) return [true, false, null][r(3)];
      if (kind === 4) return r(2) ? [] : {};
      if (kind < 7) return list(6, () => value(depth + 1));
      if (kind === 7) return list(60, number);
      if (kind === 8) return list(12, text);
      return Object.fromEntries(list(5, () => [key(), value(depth + 1)]));
    };
    for (let i = 0; i < 1500; i++) {
      const v = value(0);
      const expected = await format(JSON.stringify(v, null, 2) + '\n', {
        ...config,
        parser: 'json',
      });
      expect(canonicalJson(v)).toBe(expected);
    }
  });

  it('un tableau ou un objet vide reste sur une ligne après une clé très longue (R-349)', () => {
    const k = 'ス'.repeat(47);
    expect(canonicalJson({ [k]: [], z: { [k]: {} } })).toBe(
      `{\n  "${k}": [],\n  "z": {\n    "${k}": {}\n  }\n}\n`,
    );
  });

  it('suit JSON.stringify : undefined omis, NaN et trou de tableau en null', () => {
    expect(canonicalJson({ a: undefined, b: NaN, c: [undefined] })).toBe(
      '{\n  "b": null,\n  "c": [null]\n}\n',
    );
  });
});

describe('writeJson — écriture atomique (F1)', () => {
  it('round-trip : ce qui est écrit se relit à l’identique', async () => {
    const p = rel('write-rt.json');
    await writeJson(p, { b: 2, a: 1, _doc: 'note' });
    expect(readCuratedJson<Record<string, unknown>>(p)).toEqual({ b: 2, a: 1, _doc: 'note' });
  });

  it('ne laisse AUCUN fichier `.tmp` derrière (le temporaire est renommé)', async () => {
    const p = rel('write-clean.json');
    await writeJson(p, { x: 1 });
    expect(existsSync(join(dir, 'write-clean.json.tmp'))).toBe(false);
  });

  it('écrase une cible existante (rename atomique sur cible présente)', async () => {
    const p = rel('write-over.json');
    await writeJson(p, { v: 1 });
    await writeJson(p, { v: 2 });
    expect(readCuratedJson<{ v: number }>(p)).toEqual({ v: 2 });
  });

  it('deux écritures CONCURRENTES du même fichier : ni corruption ni erreur', async () => {
    // ⚠ Ce test ne DÉMONTRE pas l'utilité du nom de temporaire unique : il passe
    // aussi avec un nom fixe (vérifié), parce qu'en intra-processus le couple
    // `writeFileSync`/`renameSync` est synchrone et ne rend jamais la main. Il
    // verrouille l'INVARIANT attendu de l'appelant — deux `writeJson` simultanés
    // se résolvent sans erreur et laissent un fichier cohérent (l'un des deux
    // contenus, jamais un mélange). Le vrai gain du pid est INTER-processus (dev
    // server ↔ CLI datagen), qui demanderait un vrai second processus à tester.
    const p = rel('write-concurrent.json');
    const a = { who: 'a', pad: 'x'.repeat(20_000) };
    const b = { who: 'b', pad: 'y'.repeat(20_000) };
    await expect(Promise.all([writeJson(p, a), writeJson(p, b)])).resolves.toBeDefined();

    const got = readCuratedJson<{ who: string; pad: string }>(p);
    expect(['a', 'b']).toContain(got?.who);
    // Contenu cohérent de bout en bout : pas deux moitiés recollées.
    expect(got?.pad).toBe((got?.who === 'a' ? 'x' : 'y').repeat(20_000));
  });

  it('écritures concurrentes : aucun `.tmp` résiduel', async () => {
    const p = rel('write-concurrent-clean.json');
    await Promise.all([1, 2, 3, 4, 5].map((v) => writeJson(p, { v })));
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('échec d’écriture : le temporaire est nettoyé et l’erreur remonte', async () => {
    // Chemin dont le dossier parent n'existe pas → `writeFileSync` lève.
    const p = rel(join('absent', 'write-fail.json'));
    await expect(writeJson(p, { v: 1 })).rejects.toThrow();
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});
