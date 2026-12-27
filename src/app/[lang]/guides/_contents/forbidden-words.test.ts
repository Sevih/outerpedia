/**
 * Mots interdits dans les textes publics : le site ne dit pas d'où viennent ses
 * chiffres, même pour le nier (« not datamined » est resté en ligne dans le
 * guide Stats, six langues, jusqu'au 27/12/2026), et ne cite pas Gear Solver.
 *
 * Portée : tout bloc traduit des guides (JSON et modules de textes) et de
 * `data/curated`. Les commentaires et les champs de travail (`_doc`, `note`) ne
 * sont pas des blocs traduits, ils ne comptent pas. Les locales de l'interface
 * et le texte écrit en dur dans un `.tsx` ne sont PAS lus ici.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FORBIDDEN =
  /data[- ]?min(?:e|ing)|templet|game (?:data )?tables?|gear[- ]?solver|データマイ|装備ソルバー|데이터 ?마이닝|장비 솔버|数据挖掘|数据解包|extra[ií]d[oa]s? de (?:los )?datos|miner[ií]a de datos/i;

const JSON_ROOTS = ['src/app/[lang]/guides/_contents', 'data/curated'];

const modules = import.meta.glob<Record<string, unknown>>(['./**/*.ts', '!./**/*.test.ts'], {
  eager: true,
});

interface Text {
  id: string;
  text: string;
}

/** Un bloc traduit = un objet qui porte `en` en chaîne ; toutes ses chaînes sont lues. */
function collect(node: unknown, id: string, out: Text[], seen: Set<unknown>): void {
  if (node === null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  const localized = typeof (node as Record<string, unknown>).en === 'string';
  for (const [key, value] of Object.entries(node)) {
    if (typeof value === 'string') {
      if (localized) out.push({ id: `${id}.${key}`, text: value });
    } else collect(value, `${id}.${key}`, out, seen);
  }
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
    collect(JSON.parse(readFileSync(full, 'utf8')), file, texts, seen);
  }
}

describe('mots interdits dans les textes publics', () => {
  it('le scan lit les modules de textes et les JSON', () => {
    expect(fromModules).toBeGreaterThan(0);
    expect(texts.length).toBeGreaterThan(fromModules);
  });

  it('aucun texte des guides ni des curations n’en porte', () => {
    const bad = texts.flatMap(({ id, text }) => {
      const hit = FORBIDDEN.exec(text);
      return hit ? [`${id} : « ${hit[0]} »`] : [];
    });
    expect(bad).toEqual([]);
  });
});
