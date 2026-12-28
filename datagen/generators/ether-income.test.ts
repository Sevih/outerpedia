/**
 * Tests de `ether-income.json` : revenus d'Ether du guide Ether Income lus
 * dans les tables.
 *
 * - Cœur pur (`computeEtherIncome`) sur des tables minimales : tourne sans
 *   `.gamedata` ; chaque source retirée doit faire lever.
 * - Tables du jeu : toutes les sources se résolvent (ignoré sans `GAMEDATA_ROOT`).
 * - Fichier committé : forme et valeurs du 1.11.802 (ignoré avant promote).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { tablesStamp, type Row } from '../lib/tables';
import {
  buildEtherIncome,
  CHECKINS,
  computeEtherIncome,
  FREE_PACKS,
  MISSIONS,
  OPTIONAL_SOURCES,
  PROMOTED_ETHER_INCOME,
  SURVEY_HUB_PRODUCT,
  carriedOverLines,
  withLastKnownMissionEvent,
  type EtherIncomeFile,
  type EtherTables,
} from './ether-income';

const HAS_TABLES = !tablesStamp([
  'MissionTemplet',
  'ProductTemplet',
  'AttendanceScheduleTemplet',
  'AetherTemplet',
]).includes('absent');
const GENERATED = resolve(__dirname, '../../data/generated/ether-income.json');

/** Sources à une seule clé, hors des listes ci-dessus (missions, arène, Survey Hub). */
const TASKS = [
  'weekly.singularityMissions',
  'monthly.jointMission',
  'daily.myRoom',
  'daily.arena',
  'monthly.surveyHub',
];

/** Tables minimales : chaque source donne un Ether connu. */
function fixture(): EtherTables {
  const missions: Row[] = Object.values(MISSIONS).map((cat, i) => ({
    ID: String(i),
    MissionCategoryType: cat,
    RewardID_0: '900',
    RewardID_1: '901',
  }));
  const products: Row[] = Object.values(FREE_PACKS).map((p) => ({
    ID: p.productId,
    ProductResetType: p.reset,
    ProductGoodsID: `pkg${p.productId}`,
  }));
  const packages: Row[] = Object.values(FREE_PACKS).flatMap((p) => [
    { GroupID: `pkg${p.productId}`, Type: 'RIT_ASSET', TypeID: '2', Count: '15' },
    { GroupID: `pkg${p.productId}`, Type: 'RIT_ITEM', TypeID: '2', Count: '999' },
  ]);
  const schedules: Row[] = Object.values(CHECKINS).map((type, i) => ({
    ID: `s${i}`,
    AttendanceType: type,
    MaxDays: '2',
  }));
  const attendance: Row[] = schedules.flatMap((s) => [
    { AttendanceScheduleID: s.ID, RewardID: '900' },
    { AttendanceScheduleID: s.ID, RewardID: '0' },
  ]);
  return {
    // 900 : Crystal 5 ; 901 : groupe statique avec 10 Free Ether et un objet.
    RewardTemplet: [
      { ID: '900', Crystal: '5' },
      { ID: '901', StaticGroupID: 'g901' },
    ],
    RewardGroupTemplet: [
      { GroupID: 'g901', Type: 'RIT_ASSET', TypeID: '2', MinCount: '10' },
      { GroupID: 'g901', Type: 'RIT_ASSET', TypeID: '25', MinCount: '99' },
    ],
    MissionTemplet: missions,
    MissionTaskTemplet: [
      { MissionCategoryType: 'MCT_SINGULARITY_WEEKLY', RewardID: '900' },
      { MissionCategoryType: 'MCT_SINGULARITY_WEEKLY_COMPLETE', RewardID: '901' },
      { MissionCategoryType: 'MCT_MYROOM_DAILY', RewardID: '900' },
      { MissionCategoryType: 'MCT_EVENT_BOSS', GroupID: '9', RewardID: '901' },
      { MissionCategoryType: 'MCT_EVENT_BOSS', GroupID: '10', RewardID: '900' },
    ],
    EventBossRewardTemplet: [
      { Type: 'PERSONAL', RewardID: '901' },
      { Type: 'WORLD', RewardID: '0' },
    ],
    PVPArenaTemplet: [
      { ResetType: 'RET_DAILY', RewardID: '900' },
      { ResetType: 'RET_DAILY', RewardID: '901' },
      { ResetType: 'RET_WEEKLY', RewardID: '901' },
    ],
    ProductTemplet: [
      ...products,
      {
        ID: SURVEY_HUB_PRODUCT,
        ProductResetType: 'PRT_MONTHLY',
        ProductGoodsType: 'PGT_CRYSTAL',
        ProductGoodsValue: '2',
        MaxBuyCount: '30',
      },
    ],
    ProductPackageGroupTemplet: packages,
    AttendanceScheduleTemplet: schedules,
    AttendanceRewardTemplet: attendance,
    AetherTemplet: [
      { AccountLevel: '69', BasicReward_0: '2' },
      { AccountLevel: '70', BasicReward_0: '3' },
    ],
    FacilityTemplet: [
      {
        FacilityEnchantType: 'FET_AETHER_BASIC_INCREASE',
        FacilityEnchantStep: '2',
        FacilityEnchantValue: '2',
      },
      {
        FacilityEnchantType: 'FET_AETHER_BASIC_INCREASE',
        FacilityEnchantStep: '1',
        FacilityEnchantValue: '1',
      },
      {
        FacilityEnchantType: 'FET_AETHER_TIME',
        FacilityEnchantStep: '1',
        FacilityEnchantValue: '60',
      },
    ],
    GameConfigTemplet: [{ ID: 'MAX_USER_LEVEL', ValueString: '70' }],
  };
}

describe('computeEtherIncome — cœur pur', () => {
  it('résout chaque source dans son unité de table', () => {
    const out = computeEtherIncome(fixture());
    expect(out['daily.missions']).toBe(15); // 5 (Crystal) + 10 (groupe statique)
    expect(out['weekly.missions']).toBe(15);
    expect(out['daily.missionEvent']).toBe(15);
    expect(out['daily.freePack']).toBe(15); // l'objet du paquet ne compte pas
    expect(out['monthly.freePack']).toBe(15);
    expect(out['weekly.singularityMissions']).toBe(15); // missions + bonus de fin
    expect(out['monthly.jointMission']).toBe(15); // dernier boss (5) + score personnel (10)
    expect(out['daily.myRoom']).toBe(5);
    expect(out['daily.arena']).toBe(15); // les quotidiens seulement
    expect(out['monthly.surveyHub']).toBe(60); // 30 achats de 2
    expect(out['weekly.guildCheckin']).toEqual({ cycleDays: 2, ether: 5 });
    expect(out['monthly.checkin']).toEqual({ cycleDays: 2, ether: 5 });
    expect(out['daily.antiparticle']).toEqual({
      accountLevel: 70,
      basePerHour: 3,
      upgradesPerHour: [1, 2],
    });
  });

  const without = (mutate: (t: EtherTables) => void): (() => unknown) => {
    const t = fixture();
    mutate(t);
    return () => computeEtherIncome(t);
  };

  it('lève si le Joint Challenge ou la Singularité ne donnent plus rien', () => {
    expect(without((t) => (t.EventBossRewardTemplet = []))).toThrow(/score personnel/);
    expect(without((t) => (t.MissionTaskTemplet = []))).toThrow(/singularityMissions/);
  });

  it('lève si l’arène ou le Survey Hub ne donnent plus d’Ether', () => {
    expect(without((t) => (t.PVPArenaTemplet = []))).toThrow(/daily\.arena/);
    expect(
      without((t) => {
        t.ProductTemplet = t.ProductTemplet.filter((r) => r.ID !== SURVEY_HUB_PRODUCT);
      }),
    ).toThrow(/surveyHub/);
  });

  it('lève si une catégorie de mission obligatoire disparaît', () => {
    expect(
      without((t) => {
        t.MissionTemplet = t.MissionTemplet.filter((r) => r.MissionCategoryType !== 'MCT_DAILY');
      }),
    ).toThrow(/MCT_DAILY/);
  });

  it('mission d’événement absente du patch : null au cœur, pas d’échec (R-086)', () => {
    const out = without((t) => {
      t.MissionTemplet = t.MissionTemplet.filter(
        (r) => r.MissionCategoryType !== 'MCT_EVENT_DAILY',
      );
    })() as ReturnType<typeof computeEtherIncome>;
    expect(out['daily.missionEvent']).toBeNull();
    expect(out['daily.missions']).toBe(15);
  });

  it('lève si deux barèmes d’une même catégorie divergent', () => {
    expect(
      without((t) => {
        t.MissionTemplet.push({ ID: 'x', MissionCategoryType: 'MCT_DAILY', RewardID_0: '900' });
      }),
    ).toThrow(/valeur unique/);
  });

  it('lève si un pack gratuit disparaît, change de réinitialisation ou ne donne plus d’Ether', () => {
    expect(
      without((t) => {
        t.ProductTemplet = t.ProductTemplet.filter((r) => r.ID !== '100191');
      }),
    ).toThrow(/100191/);
    expect(
      without((t) => {
        t.ProductTemplet[0].ProductResetType = 'PRT_WEEKLY';
      }),
    ).toThrow(/PRT_DAILY attendu/);
    expect(
      without((t) => {
        t.ProductPackageGroupTemplet = t.ProductPackageGroupTemplet.filter(
          (r) => r.GroupID !== 'pkg100192' || r.Type !== 'RIT_ASSET',
        );
      }),
    ).toThrow(/monthly.freePack.*plus d'Ether/);
  });

  it('lève si une présence disparaît ou si son cycle est incomplet', () => {
    expect(
      without((t) => {
        t.AttendanceScheduleTemplet = t.AttendanceScheduleTemplet.filter(
          (r) => r.AttendanceType !== 'ATT_GUILD',
        );
      }),
    ).toThrow(/0 présence\(s\) ATT_GUILD/);
    expect(
      without((t) => {
        t.AttendanceRewardTemplet.pop();
      }),
    ).toThrow(/2 jours, 1 récompenses/);
  });

  it('lève si une présence a plus d’une planification de son type (R-088)', () => {
    expect(
      without((t) => {
        t.AttendanceScheduleTemplet.push({ ID: 'dup', AttendanceType: 'ATT_NORMAL', MaxDays: '2' });
      }),
    ).toThrow(/2 présence\(s\) ATT_NORMAL, une seule attendue/);
  });

  it('lève sans le niveau de compte max ou sans sa ligne de générateur', () => {
    expect(
      without((t) => {
        t.GameConfigTemplet = [];
      }),
    ).toThrow(/MAX_USER_LEVEL/);
    expect(
      without((t) => {
        t.AetherTemplet = t.AetherTemplet.filter((r) => r.AccountLevel !== '70');
      }),
    ).toThrow(/niveau 70/);
  });

  it('lève sur une récompense référencée mais absente', () => {
    expect(
      without((t) => {
        t.RewardTemplet = t.RewardTemplet.filter((r) => r.ID !== '901');
      }),
    ).toThrow(/RewardTemplet 901 absent/);
  });
});

describe.skipIf(!HAS_TABLES)('ether-income — rejoint aux tables du jeu', () => {
  it('toutes les sources se résolvent, avec de l’Ether', () => {
    const { sources } = buildEtherIncome();
    const ids = [
      ...Object.keys(MISSIONS),
      ...Object.keys(FREE_PACKS),
      ...Object.keys(CHECKINS),
      'daily.antiparticle',
    ];
    expect(Object.keys(sources).sort()).toEqual([...ids, ...TASKS].sort());
    expect(sources['daily.antiparticle'].basePerHour).toBeGreaterThan(0);
  });
});

describe.skipIf(!existsSync(GENERATED))('ether-income.json committé', () => {
  // Lu dans les tests : le corps d'un describe ignoré s'exécute quand même.
  const read = () => JSON.parse(readFileSync(GENERATED, 'utf8')) as EtherIncomeFile;

  // Pas de valeurs épinglées : le fichier suit les patchs (R-087). L'égalité
  // avec les tables est vérifiée par les tests du cœur et « rejoint aux tables ».
  const posInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) > 0;

  it('chaque source est présente, en entiers positifs (missionEvent : entier ou null)', () => {
    const s = read().sources;
    const ids = [
      ...Object.keys(MISSIONS),
      ...Object.keys(FREE_PACKS),
      ...Object.keys(CHECKINS),
      'daily.antiparticle',
    ];
    // `TASKS` manque au fichier tant qu'il n'a pas été promu avec elles.
    expect(
      Object.keys(s)
        .filter((id) => !TASKS.includes(id))
        .sort(),
    ).toEqual(ids.sort());
    for (const id of [...Object.keys(MISSIONS), ...Object.keys(FREE_PACKS)] as (keyof typeof s)[]) {
      const v = s[id];
      if (v === null && OPTIONAL_SOURCES.has(id)) continue;
      expect(posInt(v), id).toBe(true);
    }
    for (const id of Object.keys(CHECKINS) as (keyof typeof CHECKINS)[]) {
      expect(posInt(s[id].cycleDays) && posInt(s[id].ether), id).toBe(true);
    }
    const a = s['daily.antiparticle'];
    expect(posInt(a.accountLevel) && a.basePerHour > 0, 'daily.antiparticle').toBe(true);
    expect(a.upgradesPerHour.every((v) => v >= 0)).toBe(true);
  });
});

describe('withLastKnownMissionEvent — dernière valeur connue (R-086 révisé, sevih 13/12 09:57)', () => {
  const sourcesWith = (v: number | null): EtherIncomeFile['sources'] => ({
    ...computeEtherIncome(fixture()),
    'daily.missionEvent': v,
  });
  const promoted = (v: number | null, since?: string | null): EtherIncomeFile => ({
    resVersion: '1.11.802',
    ...(since !== undefined ? { missionEventSince: since } : {}),
    sources: sourcesWith(v),
  });
  const quiet = <T>(fn: () => T): { out: T; warns: string[] } => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = fn();
      return { out, warns: warn.mock.calls.map((c) => String(c[0])) };
    } finally {
      warn.mockRestore();
    }
  };

  it('mission présente : valeur du patch, since = resVersion, sans avertissement', () => {
    const { out, warns } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(20), '1.11.810', promoted(30, '1.11.802')),
    );
    expect(out.sources['daily.missionEvent']).toBe(20);
    expect(out.missionEventSince).toBe('1.11.810');
    expect(warns).toEqual([]);
  });

  it('patch sans ligne, fichier promu : la valeur est reprise avec sa version, et le build avertit', () => {
    const { out, warns } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(null), '1.11.810', promoted(20, '1.11.802')),
    );
    expect(out.resVersion).toBe('1.11.810');
    expect(out.sources['daily.missionEvent']).toBe(20);
    expect(out.missionEventSince).toBe('1.11.802');
    expect(warns).toEqual([expect.stringMatching(/MCT_EVENT_DAILY.*reprend 20.*1\.11\.802/)]);
  });

  it('fichier promu sans missionEventSince (avant ce champ) : since = son resVersion', () => {
    const { out } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(null), '1.11.810', promoted(20)),
    );
    expect(out.missionEventSince).toBe('1.11.802');
  });

  it('reprise d’une reprise : la version d’origine est conservée', () => {
    const { out } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(null), '1.11.820', promoted(20, '1.11.790')),
    );
    expect(out.missionEventSince).toBe('1.11.790');
  });

  it('patch sans ligne et aucun fichier promu (premier build) : null et un avertissement', () => {
    const { out, warns } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(null), '1.11.810', undefined),
    );
    expect(out.sources['daily.missionEvent']).toBeNull();
    expect(out.missionEventSince).toBeNull();
    expect(warns).toEqual([expect.stringMatching(/aucune valeur promue.*null/)]);
  });

  it('fichier promu dont la valeur est elle-même null : reste null', () => {
    const { out } = quiet(() =>
      withLastKnownMissionEvent(sourcesWith(null), '1.11.810', promoted(null, null)),
    );
    expect(out.sources['daily.missionEvent']).toBeNull();
    expect(out.missionEventSince).toBeNull();
  });
});

describe('dernière valeur connue : source et trace (R-105)', () => {
  it('la reprise lit le fichier PROMU (data/generated), jamais la proposition (data/extracted)', () => {
    expect(PROMOTED_ETHER_INCOME).toBe(resolve('data/generated/ether-income.json'));
  });

  it('carriedOverLines : une ligne seulement quand la valeur vient d’une autre version', () => {
    const file = (since: string | null, v: number | null): EtherIncomeFile => ({
      resVersion: '1.11.810',
      missionEventSince: since,
      sources: { ...computeEtherIncome(fixture()), 'daily.missionEvent': v },
    });
    expect(carriedOverLines(file('1.11.802', 20))).toEqual([
      'valeur reprise : ether-income daily.missionEvent = 20 (lue en 1.11.802)',
    ]);
    expect(carriedOverLines(file('1.11.810', 20))).toEqual([]);
    expect(carriedOverLines(file(null, null))).toEqual([]);
  });
});
