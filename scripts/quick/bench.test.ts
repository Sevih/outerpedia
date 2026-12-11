/**
 * Contrat de `bench.ts` : sur un quick de banc (`QUICK_BENCH=1`), « Pousser »
 * et « commit des données » sont refusés par le serveur ; sans la variable,
 * le quick de sevih ne change en rien.
 */
import { describe, expect, it } from 'vitest';
import { BENCH_BLOCKED, BENCH_MESSAGE, benchRefusal, isBench, withBench } from './bench';

const BENCH = { QUICK_BENCH: '1' };

describe('bench — quick de banc', () => {
  it('ne s’active que sur QUICK_BENCH=1', () => {
    expect(isBench(BENCH)).toBe(true);
    expect(isBench({ QUICK_BENCH: ' 1 ' })).toBe(true);
    for (const v of [undefined, '', '0', 'true', 'yes']) {
      expect(isBench({ QUICK_BENCH: v }), String(v)).toBe(false);
    }
  });

  it('refuse « Pousser » et « commit des données » sur un banc', () => {
    expect(BENCH_BLOCKED).toEqual(['/api/push', '/api/patch/commit']);
    for (const path of BENCH_BLOCKED) {
      expect(benchRefusal('POST', path, BENCH)).toBe(BENCH_MESSAGE);
      expect(benchRefusal('POST', `${path}/`, BENCH)).toBe(BENCH_MESSAGE);
    }
  });

  it('laisse passer les enregistrements ordinaires et les lectures', () => {
    for (const path of ['/api/guides', '/api/patch/refresh', '/api/patch/promote', '/api/ranks']) {
      expect(benchRefusal('POST', path, BENCH), path).toBeNull();
    }
    expect(benchRefusal('GET', '/api/push', BENCH)).toBeNull();
    expect(benchRefusal(undefined, '/api/push', BENCH)).toBeNull();
  });

  it('sans la variable, rien n’est refusé', () => {
    for (const path of BENCH_BLOCKED) {
      expect(benchRefusal('POST', path, {})).toBeNull();
      expect(benchRefusal('POST', path, { QUICK_BENCH: '0' })).toBeNull();
    }
  });

  it('marque le git de chaque réponse lue par « Pousser », et seulement s’il y en a un', () => {
    expect(withBench({ git: { ahead: 2 }, x: 1 }, BENCH)).toEqual({
      git: { ahead: 2, bench: true },
      x: 1,
      bench: true,
    });
    expect(withBench({ git: null }, BENCH)).toEqual({ git: null, bench: true });
    expect(withBench({ git: { ahead: 0 } }, {})).toEqual({
      git: { ahead: 0, bench: false },
      bench: false,
    });
  });
});
