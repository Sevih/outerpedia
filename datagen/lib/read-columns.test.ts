/** Garde des colonnes lues : relevé, comparaison, et liste committée à jour. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gamedata } from './paths';
import { ColumnRecorder, columnIssues, headerOf, loadReadColumns } from './read-columns';
import type { ParsedTable } from './tables';

const costumes: ParsedTable = {
  table: 'CostumeTemplet',
  columns: ['ID', 'Model', 'Empty'],
  rows: [
    { ID: '1', Model: '10', _unknown_0: 'a' },
    { ID: '2', _unknown_0: 'b', _unknown_1: 'c' },
  ],
};

describe('ColumnRecorder', () => {
  it('sépare les colonnes déclarées, les absentes et les champs sans en-tête', () => {
    const rec = new ColumnRecorder();
    const rows = rec.spy('CostumeTemplet', costumes);
    expect(rec.spy('CostumeTemplet', costumes)).toBe(rows); // même copie, comme `loadTable`
    void [rows[0].Model, rows[0].Empty, rows[0].Gone, rows[1]._unknown_0];
    expect(rec.result()).toEqual({
      columns: { CostumeTemplet: ['Empty', 'Model'] }, // ID jamais lu
      absent: { CostumeTemplet: ['Gone'] },
      headerless: { CostumeTemplet: 2 },
    });
  });
});

describe('columnIssues', () => {
  const list = { columns: { CostumeTemplet: ['Model'] }, absent: {}, headerless: {} };

  it('colonne lue renommée : signalée ; colonne non lue retirée : rien', () => {
    const renamed = { ...costumes, columns: ['ID', 'ShareModel', 'Empty'] };
    expect(columnIssues(list, 'CostumeTemplet', renamed)[0]).toContain('Model');
    expect(columnIssues(list, 'CostumeTemplet', { ...costumes, columns: ['Model'] })).toEqual([]);
    expect(columnIssues(list, 'AutreTemplet', renamed)).toEqual([]);
  });

  it('un champ sans en-tête de plus décale les autres : signalé', () => {
    const at = (n: number) => ({ ...list, headerless: { CostumeTemplet: n } });
    expect(columnIssues(at(1), 'CostumeTemplet', costumes)).toHaveLength(1);
    expect(columnIssues(at(2), 'CostumeTemplet', costumes)).toEqual([]);
  });
});

describe('read-columns.json', () => {
  const list = loadReadColumns();

  it('connaît chaque table citée par un générateur', () => {
    // Une table de plus dans le code sans relevé (`pnpm datagen:columns`) n'est pas gardée.
    const files = ['generators', 'damage', 'lib', 'extractor/specs'].flatMap((d) =>
      readdirSync(resolve('datagen', d))
        .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .map((f) => join('datagen', d, f)),
    );
    const cited = files.flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/loadTable\('(\w+)'\)/g)].map((m) => m[1]),
    );
    expect(cited.length).toBeGreaterThan(100);
    expect([...new Set(cited)].filter((t) => !list.columns[t])).toEqual([]);
  });

  it.skipIf(!existsSync(gamedata('parsed')))('les tables du jeu ont toutes ces colonnes', () => {
    const gone = Object.entries(list.columns).flatMap(([table, columns]) => {
      const header = headerOf(gamedata('parsed', `${table}.json`));
      return header
        ? columns.filter((c) => !header.includes(c)).map((c) => `${table}.${c}`)
        : [table];
    });
    expect(gone).toEqual([]);
  });
});
