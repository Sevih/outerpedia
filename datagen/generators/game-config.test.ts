/**
 * Tests de `game-config.json` : la liste blanche des réglages de
 * `GameConfigTemplet` cités par les guides.
 *
 * - Cœur pur (`pickGameConfig`) : tourne sans `.gamedata`.
 * - Table du jeu : chaque clé de la liste blanche existe encore et reste
 *   entière (ignoré sans `GAMEDATA_ROOT`).
 * - Fichier committé : mêmes clés que la liste blanche, valeurs entières.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadTable, tablesStamp, type Row } from '../lib/tables';
import { GAME_CONFIG_KEYS, pickGameConfig, type GameConfigFile } from './game-config';

const KEYS = Object.keys(GAME_CONFIG_KEYS);
const HAS_TABLES = !tablesStamp(['GameConfigTemplet']).includes('absent');
const GENERATED = resolve(__dirname, '../../data/generated/game-config.json');

const rowsWith = (over: Record<string, string | undefined> = {}): Row[] =>
  KEYS.map((ID) => ({ ID, ValueString: ID in over ? over[ID] : '7' })).filter(
    (r) => r.ValueString !== undefined,
  ) as Row[];

describe('pickGameConfig — liste blanche', () => {
  it('rend chaque clé de la liste blanche, en entier, et rien d’autre', () => {
    const rows = [...rowsWith(), { ID: 'MAX_USER_LEVEL', ValueString: '70' }];
    const out = pickGameConfig(rows);
    expect(Object.keys(out).sort()).toEqual([...KEYS].sort());
    expect(Object.values(out).every((v) => v === 7)).toBe(true);
  });

  it('lève si une clé de la liste blanche disparaît de la table', () => {
    expect(() => pickGameConfig(rowsWith({ AETHER_BASIC_TIME: undefined }))).toThrow(
      /AETHER_BASIC_TIME.*absente/,
    );
  });

  it('lève sur une valeur vide, décimale ou textuelle (pas de 0 par défaut)', () => {
    for (const bad of ['', '12.5', 'abc', '1, 2']) {
      expect(() => pickGameConfig(rowsWith({ MAX_CHARACTER_LEVEL: bad }))).toThrow(/entier/);
    }
  });

  it('chaque clé dit quel guide la cite', () => {
    for (const spec of Object.values(GAME_CONFIG_KEYS)) {
      expect(spec.citedBy).toMatch(/^[a-z-]+\/[a-z0-9-]+\/[a-z-]+\.(ts|tsx|json) « .+ »$/);
    }
  });
});

/**
 * Clés déclarées mais pas encore promues (`datagen:promote --apply`, sur le
 * mot de sevih) ; à vider après le promote. 13/12 : pièces de doublon.
 */
const AWAITING_PROMOTION = new Set<string>([
  'CHARACTER_PIECE_1',
  'CHARACTER_PIECE_2',
  'CHARACTER_PIECE_3',
]);

describe.skipIf(!HAS_TABLES)('game-config — rejoint à GameConfigTemplet', () => {
  it('toutes les clés de la liste blanche existent encore et sont entières', () => {
    const rows = loadTable('GameConfigTemplet');
    const ids = new Set(rows.map((r) => r.ID));
    expect(KEYS.filter((k) => !ids.has(k))).toEqual([]);
    expect(() => pickGameConfig(rows)).not.toThrow();
  });
});

describe.skipIf(!existsSync(GENERATED))('game-config.json committé', () => {
  // Lu dans les tests : le corps d'un describe ignoré s'exécute quand même.
  const read = () => JSON.parse(readFileSync(GENERATED, 'utf8')) as GameConfigFile;

  it('porte exactement les clés de la liste blanche, en entiers', () => {
    const file = read();
    // Une clé ajoutée attend le promote : absente du promu sans casser le test.
    const expected = KEYS.filter((k) => !AWAITING_PROMOTION.has(k) || k in file.config);
    expect(Object.keys(file.config).sort()).toEqual([...expected].sort());
    expect(Object.values(file.config).every(Number.isInteger)).toBe(true);
  });

  // Pas de valeurs épinglées : le fichier suit les patchs (R-087). L'égalité
  // avec la table est vérifiée par le test « rejoint à GameConfigTemplet ».
  it('valeurs entières positives', () => {
    expect(Object.values(read().config).every((v) => Number.isInteger(v) && v > 0)).toBe(true);
  });
});
