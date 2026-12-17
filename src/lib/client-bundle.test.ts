/**
 * Les tables de persos ne partent pas au navigateur.
 *
 * `characters.ts` importe `characters.json` et `characters-list.json` : un seul
 * import de VALEUR depuis un composant client embarque les deux dans son chunk.
 * C'est arrivé par `joinDisplayName`, une fonction d'une ligne : 285 Ko
 * compressés sur `/characters`, les tier lists et toutes les pages d'outils
 * (17/12/2026). Elle vit depuis dans `character-name.ts`, sans données.
 *
 * On suit, depuis chaque fichier `'use client'`, les imports et ré-exports de
 * valeur, et les `import()` au chemin écrit en toutes lettres (chunk à part, mais
 * le navigateur le télécharge). Un module `'use server'` arrête la marche : le
 * client n'en reçoit qu'une référence.
 *
 * NON couvert : un `import()` au chemin calculé (`./locales/${lang}.ts`).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const SRC = join(ROOT, 'src');
const FORBIDDEN = new Set(
  ['characters.json', 'characters-list.json'].map((f) => join(ROOT, 'data/generated', f)),
);

/** Une fois par fichier : les composants client partagent presque tout leur graphe. */
function once<T>(fn: (file: string) => T): (file: string) => T {
  const seen = new Map<string, T>();
  return (file) => {
    if (!seen.has(file)) seen.set(file, fn(file));
    return seen.get(file) as T;
  };
}
const read = once((file) => readFileSync(file, 'utf8'));

/** Directive en tête de fichier, une fois passés les commentaires d'avant. */
const directive = once((file): string | undefined => {
  let text = read(file).trimStart();
  for (let end = 0; end >= 0 && /^\/[/*]/.test(text);) {
    end = text.startsWith('//') ? text.indexOf('\n') : text.indexOf('*/') + 1;
    text = text.slice(end + 1).trimStart();
  }
  return /^['"]use (client|server)['"]/.exec(text)?.[1];
});

function resolveImport(spec: string, from: string): string | undefined {
  let base: string;
  if (spec.startsWith('@data/')) base = join(ROOT, 'data', spec.slice(6));
  else if (spec.startsWith('@/')) base = join(SRC, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return undefined;
  return ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
    .map((ext) => base + ext)
    .find((p) => existsSync(p) && statSync(p).isFile());
}

/**
 * Chemins importés par un source, lus par le parseur de TypeScript : une regex
 * s'arrêtait sur l'apostrophe d'un commentaire entre les accolades (R-188).
 * `import type` est effacé au build, donc ignoré.
 */
function importSpecs(text: string, file = 'x.tsx'): string[] {
  const specs: string[] = [];
  const add = (node?: ts.Node) => {
    if (node && ts.isStringLiteralLike(node)) specs.push(node.text);
  };
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) add(node.moduleSpecifier);
    if (ts.isExportDeclaration(node) && !node.isTypeOnly) add(node.moduleSpecifier);
  }
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
      add(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  if (/\bimport\s*[(/]/.test(text)) visit(source);
  return specs;
}

const importsOf = once((file): string[] => {
  if (file.endsWith('.json')) return [];
  return importSpecs(read(file), file)
    .map((spec) => resolveImport(spec, file))
    .filter((p): p is string => p !== undefined);
});

/** Chemin d'imports de `entry` jusqu'à une table interdite, s'il existe. */
function pathToForbidden(entry: string): string[] | undefined {
  const parent = new Map<string, string | undefined>([[entry, undefined]]);
  const queue = [entry];
  for (let file = queue.shift(); file; file = queue.shift()) {
    if (FORBIDDEN.has(file)) {
      const path: string[] = [];
      for (let f: string | undefined = file; f; f = parent.get(f)) path.unshift(relative(ROOT, f));
      return path;
    }
    if (file !== entry && !file.endsWith('.json') && directive(file) === 'server') continue;
    for (const dep of importsOf(file)) {
      if (parent.has(dep)) continue;
      parent.set(dep, file);
      queue.push(dep);
    }
  }
  return undefined;
}

const clientFiles = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !/\.(test|dev)\./.test(f))
  .map((f) => join(SRC, f))
  .filter((f) => directive(f) === 'client');

describe('paquet client — sans les tables de persos', () => {
  it('la marche voit les composants client et suit un import jusqu’aux tables', () => {
    expect(clientFiles.length).toBeGreaterThan(100);
    // Témoin : sans lui, une lecture d'imports cassée rendrait le test suivant vert.
    expect(pathToForbidden(join(SRC, 'lib/data/characters.ts'))).toHaveLength(2);
  });

  it('lit un import malgré ses commentaires, et les `import()` (R-188)', () => {
    expect(
      importSpecs(`
        import { // l'utilitaire ; un commentaire
          joinDisplayName } from '@/a';
        import type { T } from '@/type';
        // import { x } from '@/commentaire';
        export { /* d'ici */ y } from '@/b';
        import '@/c';
        const url = 'https://x/*';
        const Lazy = dynamic(() => import(/* l'autre */ '@/d').then((m) => m.Lazy));
        const calcule = import(\`./locales/\${lang}.ts\`);
      `),
    ).toEqual(['@/a', '@/b', '@/c', '@/d']);
  });

  it('aucun composant client n’atteint characters.json ni characters-list.json', () => {
    expect(clientFiles.map(pathToForbidden).filter(Boolean)).toEqual([]);
  });
});
