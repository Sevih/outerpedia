/**
 * `displayedTextIssues`, et son passage sur tous les blocs traduits des guides
 * (JSON et modules) et de `data/curated`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getT } from '@/i18n';
import { displayedTextIssues } from './displayed-text';
import { LANGS, type Lang } from '@/lib/i18n/config';

const JSON_ROOTS = ['src/app/[lang]/guides/_contents', 'data/curated'];
/** Anciennes entrées du journal : gardées telles qu'elles ont été publiées. */
const SKIPPED = new Set(['data/curated/changelog.json']);

const modules = import.meta.glob<Record<string, unknown>>(
  // `*` pour `[lang]`, que le motif lirait comme une classe de caractères.
  ['../../app/*/guides/_contents/**/*.ts', '!../../app/*/guides/_contents/**/*.test.ts'],
  { eager: true },
);

interface Text {
  id: string;
  lang: Lang;
  text: string;
}

function collect(node: unknown, id: string, out: Text[], seen: Set<unknown>): void {
  if (node === null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  const rec = node as Record<string, unknown>;
  if (typeof rec.en === 'string') {
    for (const lang of LANGS) {
      const text = rec[lang];
      if (typeof text === 'string') out.push({ id: `${id}.${lang}`, lang, text });
    }
  }
  for (const [key, value] of Object.entries(rec)) collect(value, `${id}.${key}`, out, seen);
}

const texts: Text[] = [];
const seen = new Set<unknown>();
for (const [file, mod] of Object.entries(modules)) collect(mod, file, texts, seen);
const fromModules = texts.length;
for (const root of JSON_ROOTS) {
  for (const entry of readdirSync(resolve(root), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const full = join(entry.parentPath, entry.name);
    const file = relative(process.cwd(), full).split('\\').join('/');
    if (!SKIPPED.has(file)) collect(JSON.parse(readFileSync(full, 'utf8')), file, texts, seen);
  }
}

const tOf = new Map(await Promise.all(LANGS.map(async (l) => [l, await getT(l)] as const)));
const issues = (text: string, lang: Lang) => displayedTextIssues(text, lang, tOf.get(lang)!);
const kinds = (text: string, lang: Lang) => issues(text, lang).map((i) => i.kind);

describe('displayedTextIssues', () => {
  it('particule mal accordée au mot affiché, guillemets compris', () => {
    expect(issues('{C/Mage}를 쓰세요', 'kr')).toEqual([
      { kind: 'particle', found: '마법형를', expected: '마법형을' },
    ]);
    expect(kinds('‘{C/Mage}’를 쓰세요', 'kr')).toEqual(['particle']);
    expect(issues('{C/Mage}을 쓰세요', 'kr')).toEqual([]);
  });

  it('particule laissée au choix', () => {
    expect(issues('영웅은(는) 강하다', 'kr')).toEqual([{ kind: 'undecided', found: '은(는)' }]);
  });

  it('mot répété à côté d’une puce', () => {
    expect(kinds('{B/BT_CALL_BACKUP} dual attacks', 'en')).toEqual(['doubled']);
    expect(kinds('{AS/Revenge} set', 'en')).toEqual(['doubled']);
    expect(issues('{B/BT_CALL_BACKUP} and healing', 'en')).toEqual([]);
  });
});

describe('textes des guides et de data/curated', () => {
  it('aucun souci autour des puces', () => {
    expect(fromModules).toBeGreaterThan(0);
    expect(texts.length).toBeGreaterThan(fromModules);
    const bad = texts.flatMap(({ id, lang, text }) =>
      issues(text, lang).map((i) => `${id} — ${i.kind} : ${i.found}`),
    );
    expect(bad).toEqual([]);
  });
});
