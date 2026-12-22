/**
 * Emplacements et liens des textes de guides : ce qu'une langue porte, toutes le
 * portent. Un texte coupé sur `{link}`, ou rempli par `{n}`, casse sans bruit
 * dans la langue où l'emplacement manque (Heroes Growth en espagnol : le lien se
 * collait en fin de phrase). Même règle pour la cible d'un `{L/libellé|cible}`.
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';

const modules = import.meta.glob<Record<string, unknown>>('./**/{labels,content}.ts', {
  eager: true,
});

interface Text {
  id: string;
  langs: Record<string, string>;
}

function collect(node: unknown, id: string, out: Text[], seen: Set<unknown>): void {
  if (node === null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  const rec = node as Record<string, unknown>;
  if (typeof rec.en === 'string') {
    out.push({ id, langs: rec as Record<string, string> });
    return;
  }
  for (const [key, value] of Object.entries(rec)) collect(value, `${id}.${key}`, out, seen);
}

/** Emplacements `{link}`, `{0}` et cibles de `{L/…|cible}`, triés. */
const slots = (text: string): string =>
  [...text.matchAll(/\{([a-z][A-Za-z0-9]*|\d+)\}|\{L\/[^}|]*\|([^}]*)\}/g)]
    .map((m) => m[1] ?? m[2])
    .sort()
    .join(' ');

const texts: Text[] = [];
for (const [file, mod] of Object.entries(modules)) collect(mod, file, texts, new Set());

describe('emplacements et liens des textes de guides', () => {
  it('le scan trouve des textes à emplacement', () => {
    expect(texts.filter((t) => slots(t.langs.en) !== '').length).toBeGreaterThan(5);
  });

  it('chaque langue porte ceux de l’anglais', () => {
    const bad = texts.flatMap(({ id, langs }) =>
      LANGS.filter((l) => langs[l] && slots(langs[l]) !== slots(langs.en)).map(
        (l) => `${id} ${l} : « ${slots(langs[l])} » au lieu de « ${slots(langs.en)} »`,
      ),
    );
    expect(bad).toEqual([]);
  });
});
