/** `solver/chaos-rift.json` : récompense fixe (cœur pur), puis tables du jeu. */
import { describe, expect, it } from 'vitest';
import { loadTable, tablesStamp, type Row } from '../lib/tables';
import { buildChaosRift } from './chaos-rift';
import { buildSolverChaosRift, fixedReward } from './solver-chaos-rift';
import { rewardTables } from './solver-rewards';

const line = (over: Row = {}): Row => ({
  ID: '1',
  GroupID: '10',
  Type: 'RIT_ITEM',
  TypeID: '51002',
  MinCount: '3',
  MaxCount: '3',
  ...over,
});
const tables = (reward: Row, lines: Row[]) => rewardTables([{ ID: '9', ...reward }], lines, []);

describe('fixedReward', () => {
  it('or et lots statiques, sans les tirages', () => {
    const t = tables(
      { CreditMin: '60000', CreditMax: '60000', StaticGroupID: '10', RandomGroupID: '11' },
      [line(), line({ GroupID: '11', TypeID: '7' })],
    );
    expect(fixedReward('9', t)).toEqual({ gold: 60000, items: [{ id: '51002', count: 3 }] });
  });

  it('jette sur ce que la forme ne sait pas dire', () => {
    expect(() => fixedReward('8', tables({}, []))).toThrow(/8 absente/);
    expect(() => fixedReward('9', tables({ Crystal: '5' }, []))).toThrow(/AT_CRYSTAL_FREE/);
    expect(() => fixedReward('9', tables({ CreditMin: '1', CreditMax: '2' }, []))).toThrow(/GOLD/);
    expect(() => fixedReward('9', tables({ StaticGroupID: '10' }, []))).toThrow(/groupe 10/);
    expect(() =>
      fixedReward('9', tables({ StaticGroupID: '10' }, [line({ MaxCount: '4' })])),
    ).toThrow(/ligne 1/);
  });
});

const HAS_TABLES = !tablesStamp(['ChaosDungeonTemplet', 'RewardTemplet']).includes('absent');

describe.skipIf(!HAS_TABLES)('tables du jeu', () => {
  it('chaque tirage : deux combats, deux combats, un combat, tous connus', () => {
    const file = buildSolverChaosRift(
      buildChaosRift(),
      loadTable('ChaosDungeonTemplet'),
      rewardTables(loadTable('RewardTemplet'), loadTable('RewardGroupTemplet'), []),
    );
    for (const [id, fights] of Object.entries(file.draws)) {
      expect(
        fights.map((f) => f.wave),
        id,
      ).toEqual([1, 1, 2, 2, 3]);
      for (const f of fights) {
        expect(file.bosses[f.boss]?.needs.length, f.boss).toBeGreaterThan(0);
        expect(f.gold, id).toBeGreaterThan(0);
      }
    }
    expect(Object.values(file.draws).flat()).toHaveLength(loadTable('ChaosDungeonTemplet').length);
    for (const e of Object.values(file.effects)) expect(e.desc.en).toMatch(/^[^<>]+$/);
  });
});
