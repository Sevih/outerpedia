/** `world-boss.json` : cœur pur, puis tables du jeu (sautées sans GAMEDATA_ROOT). */
import { describe, expect, it } from 'vitest';
import { tablesStamp, type Row } from '../lib/tables';
import { buildWorldBoss, computeWorldBoss, supportBonuses } from './world-boss';

const HAS_TABLES = !tablesStamp(['WorldBossTemplet', 'WorldBossLeagueTemplet']).includes('absent');

const league = (over: Row = {}): Row => ({
  ID: '96',
  WorldBossID: '27',
  Level: '1',
  BossID: '4086013',
  DungeonID: '55200101',
  BonusCheckTypePos: 'NONE,CHARACTER_CLASS_TYPE,CHARACTER_ELEMENT_TYPE,CHARACTER_CLASS_TYPE',
  BonusCheckValuePos: 'CET_NONE,CCT_PRIEST,CET_WATER,CCT_ATTACKER',
  BonusRatePos: '0,800,100,100',
  UseSecondDeck: 'False',
  UseSupportorDeck: 'True',
  ...over,
});

describe('supportBonuses', () => {
  it('garde la place d’un emplacement sans bonus et les noms publics des classes', () => {
    expect(supportBonuses(league())).toEqual([
      null,
      { class: 'healer', rate: 800 },
      { element: 'water', rate: 100 },
      { class: 'striker', rate: 100 },
    ]);
  });

  it('un type NONE ne donne rien, même suivi d’une valeur et d’un taux (saison 12)', () => {
    const row = league({
      BonusCheckValuePos: 'CET_FIRE,CCT_PRIEST,CET_WATER,CCT_ATTACKER',
      BonusRatePos: '100,800,100,100',
    });
    expect(supportBonuses(row)[0]).toBeNull();
  });

  it('jette sur un type inconnu ou un emplacement manquant', () => {
    expect(() => supportBonuses(league({ BonusRatePos: '0,800,100' }))).toThrow(/4 emplacements/);
    expect(() =>
      supportBonuses(league({ BonusCheckTypePos: 'NONE,X,CHARACTER_ELEMENT_TYPE,NONE' })),
    ).toThrow(/inconnu/);
  });
});

it('ligues par niveau croissant ; une saison sans ligue jette', () => {
  const file = computeWorldBoss(
    [{ ID: '27', BossID: '4086013' }],
    [league({ ID: '97', Level: '2' }), league()],
  );
  expect(file.seasons['27'].leagues.map((l) => l.level)).toEqual([1, 2]);
  expect(() => computeWorldBoss([{ ID: '28', BossID: '4086013' }], [league()])).toThrow(/28/);
});

describe.skipIf(!HAS_TABLES)('tables du jeu', () => {
  it('saison 27 (Vault Venion) : Healer à 800 ‰ aux emplacements 2 à 4', () => {
    const { leagues } = buildWorldBoss().seasons['27'];
    expect(leagues.map((l) => l.boss)).toEqual(['4086013', '4086014', '4086015', '4086017']);
    const healer = { class: 'healer', rate: 800 };
    for (const l of leagues) expect(l.support).toEqual([null, healer, healer, healer]);
    expect(leagues.map((l) => l.supportTeam)).toEqual([false, false, true, true]);
  });
});
