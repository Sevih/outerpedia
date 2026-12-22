/**
 * `tooltipGroupsOf` : groupes d'effets de `ToolTipGroupTemplet` servis dans
 * `damage/buffs.json` (demande du site pour R-269, 20/12/2026).
 */
import { describe, expect, it } from 'vitest';
import { loadTable, tablesStamp } from '../lib/tables';
import { tooltipGroupsOf } from './buffs';

const HAS_TABLES = !tablesStamp(['ToolTipGroupTemplet']).includes('absent');

describe('tooltipGroupsOf', () => {
  it('écarte un groupe réduit à son id, garde les autres dans leur ordre', () => {
    const rows = [
      { ID: '7', ToolTipMember: '7' },
      { ID: '3', ToolTipMember: '3,1003' },
      { ID: '9', ToolTipMember: '12, 4' },
    ];
    expect(tooltipGroupsOf(rows)).toEqual({ '3': [3, 1003], '9': [12, 4] });
  });

  it('jette sur un membre non numérique', () => {
    expect(() => tooltipGroupsOf([{ ID: '1', ToolTipMember: '1,x' }])).toThrow(/non numérique/);
  });
});

describe.skipIf(!HAS_TABLES)('tooltipGroupsOf — tables du jeu', () => {
  it('82 groupes sur 197, témoins de Heatwave Cop Delta et des boss DS', () => {
    const rows = loadTable('ToolTipGroupTemplet');
    const groups = tooltipGroupsOf(rows);
    expect(rows.length).toBe(197);
    expect(Object.keys(groups).length).toBe(82);
    expect(groups['2300121']).toEqual([2100121, 2100097]);
    expect(groups['1']).toEqual([1, 1001]);
    expect(groups['9998']).toContain(2000129);
    expect(groups['2000129']).toBeUndefined();
    expect(groups['4089003']).toBeUndefined();
  });
});
