/**
 * Un service qui ne répond pas ne doit pas suspendre un geste de quick : chaque
 * appel réseau de ces modules porte un délai. Lu dans le code, pour qu'un appel
 * ajouté demain y soit tenu aussi.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FILES = [
  'src/lib/admin/translate-actions.ts',
  'src/lib/admin/youtube.ts',
  'scripts/quick/discord.ts',
  'src/lib/r2.ts',
  'datagen/video-meta.ts',
];

/** Le texte de chaque appel `fetch(…)` d'un fichier, parenthèses équilibrées. */
function fetchCalls(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/\bfetch\((?=[\w`'"$\n])/g)) {
    let depth = 0;
    let i = m.index + 'fetch'.length;
    do {
      if (code[i] === '(') depth++;
      else if (code[i] === ')') depth--;
      i++;
    } while (depth && i < code.length);
    out.push(code.slice(m.index, i));
  }
  return out;
}

describe('un délai sur chaque appel réseau', () => {
  it.each(FILES)('%s', (file) => {
    const calls = fetchCalls(readFileSync(resolve(file), 'utf8'));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain('AbortSignal.timeout(');
  });
});
