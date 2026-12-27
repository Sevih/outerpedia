/**
 * Aucun texte d'interface ne doit sortir avec une `{variable}` non remplacée
 * (« Updated {monthYear}. » affiché tel quel sur /characters et /equipment,
 * jusqu'au 26/12/2026).
 *
 * Un `t('clé')` sans variables est LÉGITIME quand le gabarit part brut vers un
 * composant qui le remplit (`starAria`, `byLabel`…). On ne refuse donc que les
 * endroits où le texte sort tel quel :
 *   1. enfant JSX, attribut d'une balise HTML, champ de métadonnées ou de JSON-LD ;
 *   2. `t('clé', { … })` auquel il manque une variable de la clé ;
 *   3. en filet, les métadonnées réellement produites par les pages.
 * Limite : les clés dynamiques (`t(\`tools.${slug}\`)`) échappent à 1 et 2.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import en from './en';
import es from './es';
import fr from './fr';
import jp from './jp';
import kr from './kr';
import zh from './zh';

const LOCALES = [en, es, fr, jp, kr, zh] as Array<Record<string, string>>;
const SRC = resolve(__dirname, '../..');

/** Variables d'un texte : `{x}` et `{x, plural, …}`. */
const varsOf = (text: string): string[] => [...text.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]);

/** Variables d'une clé, toutes langues réunies. */
function keyVars(key: string): string[] {
  return [...new Set(LOCALES.flatMap((l) => varsOf(l[key] ?? '')))];
}

/** Champs dont la valeur est publiée telle quelle (Metadata, OpenGraph, JSON-LD). */
const PUBLISHED_FIELDS = new Set(['title', 'description', 'headline', 'name', 'alt']);

/** Objet donné à un composant (`<Card labels={{ title: … }} />`), qui peut remplir ses gabarits. */
function isComponentProp(object: ts.Node): boolean {
  let node = object.parent;
  while (
    ts.isPropertyAssignment(node) ||
    ts.isObjectLiteralExpression(node) ||
    ts.isArrayLiteralExpression(node)
  ) {
    node = node.parent;
  }
  return (
    ts.isJsxExpression(node) &&
    ts.isJsxAttribute(node.parent) &&
    /^[A-Z]/.test(node.parent.parent.parent.tagName.getText()) &&
    node.parent.parent.parent.tagName.getText() !== 'JsonLd'
  );
}

/** Le texte produit par ce nœud sort-il tel quel ? Remonte à travers `? :`, `??`, `${…}`. */
function isOutput(node: ts.Node): boolean {
  let child = node;
  let parent = node.parent;
  while (
    ts.isParenthesizedExpression(parent) ||
    ts.isBinaryExpression(parent) ||
    ts.isTemplateSpan(parent) ||
    ts.isTemplateExpression(parent) ||
    (ts.isConditionalExpression(parent) && parent.condition !== child)
  ) {
    child = parent;
    parent = parent.parent;
  }
  if (ts.isPropertyAssignment(parent)) {
    return PUBLISHED_FIELDS.has(parent.name.getText()) && !isComponentProp(parent.parent);
  }
  if (!ts.isJsxExpression(parent)) return false;
  if (!ts.isJsxAttribute(parent.parent)) return true;
  // Attribut : une balise HTML l'affiche, un composant peut le remplir.
  return /^[a-z]/.test(parent.parent.parent.parent.tagName.getText());
}

/** Appels `t(…)` d'un fichier dont une variable sortirait non remplacée. */
function unfilledCalls(code: string, file: string, vars = keyVars): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : callee.getText();
    if (name !== 't' || !node.arguments[0] || !ts.isStringLiteralLike(node.arguments[0])) return;
    const key = node.arguments[0].text;
    let missing = vars(key);
    const given = node.arguments[1];
    if (given) {
      // Variables calculées ailleurs (`vars`, `...rest`) : invisibles ici.
      if (!ts.isObjectLiteralExpression(given) || given.properties.some(ts.isSpreadAssignment)) {
        return;
      }
      const names = given.properties.map((p) => p.name?.getText());
      missing = missing.filter((v) => !names.includes(v));
    } else if (!isOutput(node)) return;
    if (!missing.length) return;
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    found.push(`${file}:${line} ${key} {${missing.join(', ')}}`);
  };
  visit(source);
  return found;
}

describe('variables des textes d’interface', () => {
  it('le détecteur voit les sorties directes et laisse passer les gabarits', () => {
    const scan = (code: string) => unfilledCalls(code, 'x.tsx', () => ['n']).length;
    expect(scan(`<p>{t('k')}</p>`)).toBe(1);
    expect(scan(`<p>{a ? t('k') : null}</p>`)).toBe(1);
    expect(scan(`<a title={t('k')} />`)).toBe(1);
    expect(scan(`meta({ description: t('k') })`)).toBe(1);
    expect(scan(`f(t('k', { other: 1 }))`)).toBe(1);
    expect(scan(`<p>{t('k', { n: 1 })}</p>`)).toBe(0);
    expect(scan(`<p>{t('k').replace('{n}', x)}</p>`)).toBe(0);
    expect(scan(`<Video byLabel={t('k')} />`)).toBe(0);
    expect(scan(`({ count: t('k') })`)).toBe(0);
    expect(scan(`<Card labels={{ title: t('k') }} />`)).toBe(0);
    expect(scan(`<JsonLd data={{ name: t('k') }} />`)).toBe(1);
    expect(scan(`<a style={{ title: t('k') }} />`)).toBe(1);
  });

  it('aucun appel du site ne laisse sortir une variable', { timeout: 30_000 }, () => {
    const found: string[] = [];
    for (const e of readdirSync(SRC, { recursive: true, withFileTypes: true })) {
      if (!e.isFile() || !/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name)) continue;
      const path = join(e.parentPath, e.name);
      const code = readFileSync(path, 'utf8');
      if (/\bt\(/.test(code)) found.push(...unfilledCalls(code, relative(SRC, path)));
    }
    expect(found).toEqual([]);
  });

  const pages = import.meta.glob<{
    generateMetadata?: (props: { params: Promise<{ lang: string }> }) => Promise<unknown>;
  }>('/src/app/[[]lang[]]/{*/,}page.tsx');

  it(
    'aucune page fixe ne publie une variable dans ses métadonnées',
    { timeout: 60_000 },
    async () => {
      const found: string[] = [];
      let checked = 0;
      for (const [path, load] of Object.entries(pages)) {
        if (path.includes('[slug]')) continue;
        const { generateMetadata } = await load();
        if (!generateMetadata) continue;
        for (const lang of LANGS) {
          const meta = JSON.stringify(
            await generateMetadata({ params: Promise.resolve({ lang }) }),
          );
          for (const m of meta.matchAll(/\{\w+\}/g)) found.push(`${path} ${lang} ${m[0]}`);
          checked++;
        }
      }
      expect(checked).toBeGreaterThanOrEqual(8 * LANGS.length);
      expect(found).toEqual([]);
    },
  );
});
