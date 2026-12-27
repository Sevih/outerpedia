/**
 * GARDE DES COLONNES — les colonnes que nos générateurs lisent dans les tables.
 *
 * Une colonne que le jeu renomme ne lève rien : `r.X` devient `undefined`, `num()`
 * rend 0 (skins des Core Fusion perdus du 08/09 au 27/12/2026, `FusionModelNameID`
 * devenue `ShareModelNameID`). `convert` compare donc les EN-TÊTES des tables à
 * `datagen/templates/read-columns.json`, le relevé de ce que lisent vraiment
 * `datagen:build` et `damage:build` (`pnpm datagen:columns`, à relancer quand un
 * générateur lit une colonne ou une table de plus).
 */
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ParsedTable, Row } from './tables';

export const READ_COLUMNS = resolve('datagen/templates/read-columns.json');

export interface ReadColumns {
  /** Table → colonnes lues ET déclarées par l'en-tête, triées. */
  columns: Record<string, string[]>;
  /** Table → noms lus que l'en-tête ne déclare pas (colonnes retirées, boucles
   *  `Skill_<n>` trop longues) : connus, donc jamais une erreur. */
  absent: Record<string, string[]>;
  /** Table dont on lit un champ SANS en-tête (`_unknown_<n>`) → nombre maximal de
   *  ces champs par ligne. Ils sont numérotés dans l'ordre : un de plus les décale. */
  headerless: Record<string, number>;
}

const HEADERLESS = /^_unknown_\d+$/;

/** Nombre maximal de champs sans en-tête sur une ligne. */
export function headerlessCount(rows: Row[]): number {
  let max = 0;
  for (const r of rows) {
    let n = 0;
    while (`_unknown_${n}` in r) n++;
    if (n > max) max = n;
  }
  return max;
}

/** Relève les colonnes lues sur les lignes que rend `loadTable` (`spyTableReads`). */
export class ColumnRecorder {
  private readonly read = new Map<string, { table: ParsedTable; names: Set<string> }>();
  private readonly wrapped = new WeakMap<ParsedTable, Row[]>();

  readonly spy = (name: string, table: ParsedTable): Row[] => {
    let entry = this.read.get(name);
    if (!entry) this.read.set(name, (entry = { table, names: new Set() }));
    const { names } = entry;
    let rows = this.wrapped.get(table);
    if (!rows) {
      const note = (key: string | symbol): void => {
        if (typeof key === 'string' && key !== 'toJSON') names.add(key);
      };
      rows = table.rows.map(
        (row) =>
          new Proxy(row, {
            get: (t, key) => (note(key), Reflect.get(t, key)),
            has: (t, key) => (note(key), Reflect.has(t, key)),
          }),
      );
      this.wrapped.set(table, rows);
    }
    return rows;
  };

  result(): ReadColumns {
    const out: ReadColumns = { columns: {}, absent: {}, headerless: {} };
    for (const [name, { table, names }] of [...this.read].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const declared = new Set(table.columns);
      const sorted = [...names].sort();
      out.columns[name] = sorted.filter((c) => declared.has(c));
      const absent = sorted.filter((c) => !declared.has(c) && !HEADERLESS.test(c));
      if (absent.length) out.absent[name] = absent;
      if (sorted.some((c) => HEADERLESS.test(c)))
        out.headerless[name] = headerlessCount(table.rows);
    }
    return out;
  }
}

/** Ce qui manque à une table convertie. Vide = rien à dire. */
export function columnIssues(list: ReadColumns, name: string, table: ParsedTable): string[] {
  const declared = new Set(table.columns);
  const read = list.columns[name] ?? [];
  const gone = read.filter((c) => !declared.has(c));
  // Le nouveau nom est parmi les colonnes que nous ne lisons pas : les nommer ici, car à
  // la relance l'ancien en-tête n'est plus sur disque (R-524).
  const unread = table.columns.filter((c) => !read.includes(c));
  const issues = gone.length
    ? [
        `colonne(s) lue(s) disparue(s) : ${gone.join(', ')} ; ` +
          `colonnes présentes que nous ne lisons pas : ${unread.join(', ') || 'aucune'}`,
      ]
    : [];
  const known = list.headerless[name];
  if (known !== undefined) {
    const now = headerlessCount(table.rows);
    if (now > known)
      issues.push(
        `${now} champ(s) sans en-tête par ligne au lieu de ${known} : _unknown_<n> décalés`,
      );
  }
  return issues;
}

/** Colonnes d'une table parsée, sans lire ses lignes ; `undefined` si illisible. */
export function headerOf(path: string): string[] | undefined {
  let fd: number;
  try {
    fd = openSync(path, 'r');
  } catch {
    return undefined;
  }
  try {
    const buf = Buffer.alloc(65536);
    const text = buf.toString('utf8', 0, readSync(fd, buf, 0, buf.length, 0));
    const end = text.search(/,\s*"rows":/);
    return end < 0 ? undefined : (JSON.parse(`${text.slice(0, end)}}`) as ParsedTable).columns;
  } catch {
    return undefined;
  } finally {
    closeSync(fd);
  }
}

export function loadReadColumns(path = READ_COLUMNS): ReadColumns {
  return JSON.parse(readFileSync(path, 'utf8')) as ReadColumns;
}
