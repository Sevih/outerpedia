/**
 * Tests de `stamina-costs.json` : coûts en Stamina cités par le guide Daily
 * Stamina, lus dans les tables.
 *
 * - Cœur pur (`computeStaminaCosts`) sur des tables minimales : sans `.gamedata`.
 * - Tables du jeu : chaque mode se résout (ignoré sans `GAMEDATA_ROOT`).
 * - Fichier promu : forme seulement (pas de valeurs épinglées, le fichier suit
 *   les patchs, R-087).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tablesStamp, type Row } from '../lib/tables';
import {
  buildStaminaCosts,
  computeStaminaCosts,
  SPECIAL_REQUEST_MODES,
  type StaminaCostsFile,
  type StaminaTables,
} from './stamina-costs';

const HAS_TABLES = !tablesStamp([
  'DungeonTemplet',
  'IrregularChaseTemplet',
  'AreaTemplet',
]).includes('absent');
const GENERATED = resolve(__dirname, '../../data/generated/stamina-costs.json');

const stage = (mode: string, id: string, cost: string): Row => ({
  ID: id,
  DungeonMode: mode,
  RequireTicket: 'TICKET_STAMINA',
  RequireValue: cost,
});

function fixture(): StaminaTables {
  return {
    DungeonTemplet: [
      // DM_RAID_1 : deux boss, stages 12 et 13.
      stage('DM_RAID_1', '50101012', '12'),
      stage('DM_RAID_1', '50102012', '12'),
      // Stage 13 limité par jour (LimitType 1), 6 entrées par boss.
      { ...stage('DM_RAID_1', '50101013', '16'), LimitType: '1', LimitCount: '6' },
      { ...stage('DM_RAID_1', '50102013', '16'), LimitType: '1', LimitCount: '6' },
      // DM_RAID_2 : stage 12 à 14 (R-085).
      stage('DM_RAID_2', '50201012', '14'),
      { ...stage('DM_RAID_2', '50201013', '16'), LimitType: '1', LimitCount: '6' },
      // Ticket autre que Stamina : ignoré.
      {
        ID: '50201099',
        DungeonMode: 'DM_RAID_2',
        RequireTicket: 'TICKET_OTHER',
        RequireValue: '99',
      },
      // Boss limités Story Hard (saisons 1 et 4) ; un stage Hard sans limite et un Very Hard limité sont ignorés.
      { ...stage('DM_NORMAL', '110505', '10'), AreaID: '15', LimitCount: '5' },
      { ...stage('DM_NORMAL', '111004', '10'), AreaID: '20', LimitCount: '5' },
      { ...stage('DM_NORMAL', '141110', '8'), AreaID: '60', LimitCount: '5' },
      { ...stage('DM_NORMAL', '110501', '10'), AreaID: '15' },
      { ...stage('DM_NORMAL', '410105', '20'), AreaID: '1301', LimitCount: '5' },
    ],
    IrregularChaseTemplet: [
      { ID: '1', DungeonDifficult: '1', OwnerStamina: '0,10,15', JoinStamina: '15,10,7' },
      { ID: '3', DungeonDifficult: '3', OwnerStamina: '0,14,20', JoinStamina: '20,14,10' },
      { ID: '6', DungeonDifficult: '3', OwnerStamina: '0,14,20', JoinStamina: '20,14,10' },
    ],
    AreaTemplet: [
      { ID: '15', AreaGroupType: 'AGT_HARD', SeasonID: '1', EpisodeNum: '5' },
      { ID: '20', AreaGroupType: 'AGT_HARD', SeasonID: '1', EpisodeNum: '10' },
      { ID: '60', AreaGroupType: 'AGT_HARD', SeasonID: '4', EpisodeNum: '1' },
      { ID: '1301', AreaGroupType: 'AGT_VERY_HARD', SeasonID: '1', EpisodeNum: '1' },
    ],
  };
}

describe('computeStaminaCosts — cœur pur', () => {
  it('coût par mode puis par stage, par difficulté et tentative, par saison', () => {
    expect(computeStaminaCosts(fixture())).toEqual({
      specialRequest: { DM_RAID_1: { '12': 12, '13': 16 }, DM_RAID_2: { '12': 14, '13': 16 } },
      specialRequestLimit: {
        DM_RAID_1: { '13': { dailyLimit: 6, bosses: 2 } },
        DM_RAID_2: { '13': { dailyLimit: 6, bosses: 1 } },
      },
      irregularChase: {
        '1': { owner: [0, 10, 15], join: [15, 10, 7] },
        '3': { owner: [0, 14, 20], join: [20, 14, 10] },
      },
      storyHardLimitedBoss: {
        '1': { stamina: 10, dailyLimit: 5, episodes: [5, 10] },
        '4': { stamina: 8, dailyLimit: 5, episodes: [1] },
      },
    });
  });

  const run = (mutate: (t: StaminaTables) => void): (() => unknown) => {
    const t = fixture();
    mutate(t);
    return () => computeStaminaCosts(t);
  };

  it('lève si un mode Special Request disparaît', () => {
    expect(
      run((t) => {
        t.DungeonTemplet = t.DungeonTemplet.filter((d) => d.DungeonMode !== 'DM_RAID_2');
      }),
    ).toThrow(/aucun stage DM_RAID_2/);
  });

  it('lève si deux boss d’un même stage n’ont pas le même coût', () => {
    expect(
      run((t) => {
        t.DungeonTemplet.push(stage('DM_RAID_1', '50103012', '13'));
      }),
    ).toThrow(/DM_RAID_1 stage 12.*valeur unique/);
  });

  it('lève si IrregularChaseTemplet est vide ou si une difficulté a deux barèmes', () => {
    expect(
      run((t) => {
        t.IrregularChaseTemplet = [];
      }),
    ).toThrow(/IrregularChaseTemplet vide/);
    expect(
      run((t) => {
        t.IrregularChaseTemplet[2].OwnerStamina = '0,14,21';
      }),
    ).toThrow(/OwnerStamina difficulté 3/);
    expect(
      run((t) => {
        t.IrregularChaseTemplet[0].JoinStamina = '';
      }),
    ).toThrow(/JoinStamina 1 illisible/);
  });

  it('limite des Special Requests : lève sans stage limité, sur un LimitType inconnu ou des limites divergentes', () => {
    const limited = (t: StaminaTables, id: string) => t.DungeonTemplet.find((d) => d.ID === id)!;
    expect(
      run((t) => {
        delete limited(t, '50201013').LimitCount;
      }),
    ).toThrow(/aucun stage DM_RAID_2 limité par jour/);
    expect(
      run((t) => {
        limited(t, '50101013').LimitType = '2';
      }),
    ).toThrow(/50101013, LimitType « 2 »/);
    expect(
      run((t) => {
        limited(t, '50102013').LimitCount = '7';
      }),
    ).toThrow(/DM_RAID_1 stage 13 \(limite\)/);
    expect(
      run((t) => {
        t.DungeonTemplet.push({
          ...stage('DM_RAID_2', '50201014', '0'),
          LimitType: '1',
          LimitCount: '6',
        });
      }),
    ).toThrow(/DM_RAID_2 stage 14 limité mais sans coût/);
  });

  it('lève si deux boss limités tombent dans le même chapitre, ou sans EpisodeNum (R-100)', () => {
    expect(
      run((t) => {
        t.DungeonTemplet.push({
          ...stage('DM_NORMAL', '110506', '10'),
          AreaID: '15',
          LimitCount: '5',
        });
      }),
    ).toThrow(/saison 1, plusieurs boss limités au chapitre 5/);
    expect(
      run((t) => {
        delete t.AreaTemplet[2].EpisodeNum;
      }),
    ).toThrow(/zone 60 .*sans EpisodeNum/);
  });

  it('lève sans boss limité de Story Hard, ou si une saison a deux coûts', () => {
    expect(
      run((t) => {
        t.AreaTemplet = t.AreaTemplet.filter((a) => a.AreaGroupType !== 'AGT_HARD');
      }),
    ).toThrow(/aucun boss limité de Story Hard/);
    expect(
      run((t) => {
        t.AreaTemplet.push({ ID: '19', AreaGroupType: 'AGT_HARD', SeasonID: '1', EpisodeNum: '9' });
        t.DungeonTemplet.push({
          ...stage('DM_NORMAL', '110905', '12'),
          AreaID: '19',
          LimitCount: '5',
        });
      }),
    ).toThrow(/Story Hard saison 1.*valeur unique/);
  });
});

describe.skipIf(!HAS_TABLES)('stamina-costs — rejoint aux tables du jeu', () => {
  it('chaque mode se résout', () => {
    const f = buildStaminaCosts();
    for (const mode of SPECIAL_REQUEST_MODES)
      expect(Object.keys(f.specialRequest[mode]).length).toBeGreaterThan(0);
    expect(Object.keys(f.irregularChase).length).toBeGreaterThan(0);
    expect(Object.keys(f.storyHardLimitedBoss).length).toBeGreaterThan(0);
    for (const mode of SPECIAL_REQUEST_MODES)
      expect(Object.keys(f.specialRequestLimit[mode]).length, mode).toBeGreaterThan(0);
  });
});

describe.skipIf(!existsSync(GENERATED))('stamina-costs.json promu', () => {
  // Lu dans les tests : le corps d'un describe ignoré s'exécute quand même.
  const read = () => JSON.parse(readFileSync(GENERATED, 'utf8')) as StaminaCostsFile;
  const posInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) > 0;
  const natInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0;

  it('forme : chaque section présente, entiers positifs (0 permis par tentative)', () => {
    const f = read();
    for (const mode of SPECIAL_REQUEST_MODES) {
      const stages = Object.values(f.specialRequest[mode] ?? {});
      expect(stages.length, mode).toBeGreaterThan(0);
      expect(stages.every(posInt), mode).toBe(true);
    }
    const chase = Object.values(f.irregularChase);
    expect(chase.length).toBeGreaterThan(0);
    expect(
      chase.every((c) => c.owner.length > 0 && c.owner.every(natInt) && c.join.every(natInt)),
    ).toBe(true);
    const hard = Object.values(f.storyHardLimitedBoss);
    expect(hard.length).toBeGreaterThan(0);
    expect(
      hard.every(
        (h) =>
          posInt(h.stamina) &&
          posInt(h.dailyLimit) &&
          h.episodes.length > 0 &&
          h.episodes.every(posInt),
      ),
    ).toBe(true);
  });

  // Ajout du 13/12 : vérifié dès que le fichier promu le porte.
  it('forme : specialRequestLimit, entiers positifs, sur des stages qui ont un coût', () => {
    const f = read();
    if (!f.specialRequestLimit) return;
    for (const mode of SPECIAL_REQUEST_MODES) {
      const stages = Object.entries(f.specialRequestLimit[mode] ?? {});
      expect(stages.length, mode).toBeGreaterThan(0);
      for (const [stage, l] of stages) {
        expect(posInt(l.dailyLimit) && posInt(l.bosses), `${mode} ${stage}`).toBe(true);
        expect(posInt(f.specialRequest[mode][stage]), `${mode} ${stage} coût`).toBe(true);
      }
    }
  });
});
