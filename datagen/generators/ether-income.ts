/**
 * `ether-income.json` — les revenus d'Ether que le guide « Ether Income »
 * (`general-guides/ether-income/data.ts`) tapait à la main, lus dans les
 * tables pour suivre les patchs (décision de sevih, 13/12 00:27).
 *
 * Une entrée par `id` de source de `data.ts`. Valeurs PAR UNITÉ DE LA TABLE
 * (par palier de mission, par achat de pack, par cycle de présence, par heure
 * de générateur) : aucun « par jour » ni « par mois » calculé ici, le site le
 * fait s'il en a besoin.
 *
 * L'Ether d'une récompense : colonne `RewardTemplet.Crystal` + les `RIT_ASSET`
 * 1 (`AT_CRYSTAL`) et 2 (`AT_CRYSTAL_FREE`) de son groupe statique. Une source
 * introuvable, ambiguë ou qui ne donne plus d'Ether LÈVE : build rouge plutôt
 * qu'un 0 publié.
 *
 * Recherche des chaînes : docs/audit/sources-faits-du-jeu.md, famille 4.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { groupBy, indexBy, loadTable, num, numf, singleValue, type Row } from '../lib/tables';

/**
 * Fichier PROMU (`data/generated`, jamais la proposition `data/extracted`),
 * d'où l'on reprend la dernière valeur connue d'une source facultative.
 * Chemin verrouillé par un test (R-105).
 */
export const PROMOTED_ETHER_INCOME = resolve('data/generated/ether-income.json');

/** `ASSET_TYPE` du client : 1 = AT_CRYSTAL, 2 = AT_CRYSTAL_FREE (Free Ether). */
const ETHER_ASSETS = new Set(['1', '2']);

/** Packs gratuits : `ProductTemplet.ID` → id de source. */
export const FREE_PACKS = {
  'daily.freePack': { productId: '100001', reset: 'PRT_DAILY' },
  'weekly.freePack': { productId: '100191', reset: 'PRT_WEEKLY' },
  'monthly.freePack': { productId: '100192', reset: 'PRT_MONTHLY' },
} as const;

/** Boutique du Survey Hub : l'Ether acheté un par un (`ProductTemplet.ID`). */
export const SURVEY_HUB_PRODUCT = '5101';

/** Présences en boucle : `AttendanceScheduleTemplet.AttendanceType` → id de source. */
export const CHECKINS = {
  'weekly.guildCheckin': 'ATT_GUILD',
  'monthly.checkin': 'ATT_NORMAL',
} as const;

/** Missions : `MissionTemplet.MissionCategoryType` → id de source (Ether des 5 paliers). */
export const MISSIONS = {
  'daily.missions': 'MCT_DAILY',
  'weekly.missions': 'MCT_WEEKLY',
  'daily.missionEvent': 'MCT_EVENT_DAILY',
} as const;

/**
 * Sources FACULTATIVES : une mission d'événement peut manquer d'un patch à
 * l'autre. Absente → pas d'échec ; le build reprend la DERNIÈRE VALEUR CONNUE
 * (celle du fichier promu) avec un avertissement, et `missionEventSince` dit
 * de quelle version elle vient (sevih, 13/12 09:57). `null` seulement si
 * aucune valeur n'a jamais été promue. R-086 révisé.
 */
export const OPTIONAL_SOURCES: ReadonlySet<string> = new Set(['daily.missionEvent']);

export interface CheckinCycle {
  /** Longueur du cycle (`MaxDays`), en jours. */
  cycleDays: number;
  /** Ether sur un cycle complet. */
  ether: number;
}

export interface AntiparticleRate {
  /** Niveau de compte lu (`GameConfig.MAX_USER_LEVEL`). */
  accountLevel: number;
  /** Ether par heure sans amélioration (`AetherTemplet.BasicReward_0`). */
  basePerHour: number;
  /** Ether par heure ajouté par chaque palier `FET_AETHER_BASIC_INCREASE`, dans l'ordre. */
  upgradesPerHour: number[];
}

export interface EtherIncomeFile {
  resVersion?: string;
  /**
   * Version des ressources où `daily.missionEvent` a été lue dans les tables :
   * `resVersion` quand le patch a la mission, une version antérieure quand la
   * valeur est reprise du fichier promu, `null` si elle n'a jamais été lue.
   */
  missionEventSince?: string | null;
  sources: Record<
    Exclude<keyof typeof MISSIONS, 'daily.missionEvent'> | keyof typeof FREE_PACKS,
    number
  > &
    Record<keyof typeof CHECKINS, CheckinCycle> & {
      /** Missions hebdomadaires de Singularité, bonus de fin compris. */
      'weekly.singularityMissions': number;
      /** Joint Challenge : missions de participation + récompenses de score personnel. */
      'monthly.jointMission': number;
      /** Arène : les cinq adversaires d'entraînement quotidiens. */
      'daily.arena': number;
      /** Missions quotidiennes de My Room (temps passé dans la pièce). */
      'daily.myRoom': number;
      /** Survey Hub : maximum achetable par mois. */
      'monthly.surveyHub': number;
      /** Dernière valeur connue (voir `missionEventSince`) ; `null` si jamais lue. */
      'daily.missionEvent': number | null;
      'daily.antiparticle': AntiparticleRate;
    };
}

/** Tables lues, injectables pour les tests. */
export type EtherTables = Record<
  | 'RewardTemplet'
  | 'RewardGroupTemplet'
  | 'MissionTemplet'
  | 'MissionTaskTemplet'
  | 'PVPArenaTemplet'
  | 'EventBossRewardTemplet'
  | 'ProductTemplet'
  | 'ProductPackageGroupTemplet'
  | 'AttendanceScheduleTemplet'
  | 'AttendanceRewardTemplet'
  | 'AetherTemplet'
  | 'FacilityTemplet'
  | 'GameConfigTemplet',
  Row[]
>;

const etherOfAssets = (rows: Row[] | undefined, count: (r: Row) => number): number =>
  (rows ?? [])
    .filter((r) => r.Type === 'RIT_ASSET' && ETHER_ASSETS.has(r.TypeID ?? ''))
    .reduce((acc, r) => acc + count(r), 0);

/**
 * Cœur pur : tables → sources. Lève sur une source absente, ambiguë ou sans
 * Ether, sauf une source de `OPTIONAL_SOURCES` absente (null + avertissement).
 */
export function computeEtherIncome(t: EtherTables): EtherIncomeFile['sources'] {
  const rewards = indexBy(t.RewardTemplet);
  const rewardGroups = groupBy(t.RewardGroupTemplet, 'GroupID');
  const etherOfReward = (id: string | undefined): number => {
    if (!id || id === '0') return 0;
    const r = rewards.get(id);
    if (!r) throw new Error(`ether-income : RewardTemplet ${id} absent.`);
    return (
      num(r.Crystal) +
      etherOfAssets(rewardGroups.get(r.StaticGroupID ?? ''), (x) => num(x.MinCount))
    );
  };
  const positive = (id: string, v: number): number => {
    if (!(v > 0)) throw new Error(`ether-income : « ${id} » ne donne plus d'Ether (${v}).`);
    return v;
  };

  const out = {} as EtherIncomeFile['sources'];

  // Missions : somme des 5 paliers ; plusieurs lignes d'une catégorie (barèmes
  // par niveau) doivent donner le même total.
  for (const [id, cat] of Object.entries(MISSIONS) as [keyof typeof MISSIONS, string][]) {
    const rows = t.MissionTemplet.filter((r) => r.MissionCategoryType === cat);
    if (!rows.length) {
      if (OPTIONAL_SOURCES.has(id)) {
        // La reprise de la dernière valeur connue se fait dans `withLastKnownMissionEvent`.
        (out as Record<string, unknown>)[id] = null;
        continue;
      }
      throw new Error(`ether-income : aucune mission ${cat} (« ${id} »).`);
    }
    const totals = rows.map((r) =>
      [0, 1, 2, 3, 4].reduce((acc, i) => acc + etherOfReward(r[`RewardID_${i}`]), 0),
    );
    out[id] = positive(id, singleValue(totals, `ether-income « ${id} » (${cat})`));
  }

  // Missions hebdomadaires de Singularité, puis Joint Challenge du dernier boss
  // (ses missions + les paliers de score personnel, communs à tous les boss).
  const tasks = (test: (r: Row) => boolean, id: string): number => {
    const rows = t.MissionTaskTemplet.filter(test);
    if (!rows.length) throw new Error(`ether-income : aucune mission pour « ${id} ».`);
    return rows.reduce((acc, r) => acc + etherOfReward(r.RewardID), 0);
  };
  out['weekly.singularityMissions'] = positive(
    'weekly.singularityMissions',
    tasks(
      (r) => /^MCT_SINGULARITY_WEEKLY(_COMPLETE)?$/.test(r.MissionCategoryType ?? ''),
      'weekly.singularityMissions',
    ),
  );
  out['daily.myRoom'] = positive(
    'daily.myRoom',
    tasks((r) => r.MissionCategoryType === 'MCT_MYROOM_DAILY', 'daily.myRoom'),
  );
  out['daily.arena'] = positive(
    'daily.arena',
    t.PVPArenaTemplet.filter((r) => r.ResetType === 'RET_DAILY').reduce(
      (acc, r) => acc + etherOfReward(r.RewardID),
      0,
    ),
  );
  const isJoint = (r: Row): boolean => r.MissionCategoryType === 'MCT_EVENT_BOSS';
  const lastJoint = Math.max(...t.MissionTaskTemplet.filter(isJoint).map((r) => num(r.GroupID)));
  out['monthly.jointMission'] = positive(
    'monthly.jointMission',
    tasks((r) => isJoint(r) && num(r.GroupID) === lastJoint, 'monthly.jointMission') +
      positive(
        'monthly.jointMission, score personnel',
        t.EventBossRewardTemplet.filter((r) => r.Type === 'PERSONAL').reduce(
          (acc, r) => acc + etherOfReward(r.RewardID),
          0,
        ),
      ),
  );

  // Packs gratuits : contenu du paquet (`ProductGoodsID` → `ProductPackageGroupTemplet.GroupID`).
  const products = indexBy(t.ProductTemplet);
  const packages = groupBy(t.ProductPackageGroupTemplet, 'GroupID');
  for (const [id, spec] of Object.entries(FREE_PACKS) as [
    keyof typeof FREE_PACKS,
    (typeof FREE_PACKS)[keyof typeof FREE_PACKS],
  ][]) {
    const p = products.get(spec.productId);
    if (!p) throw new Error(`ether-income : produit ${spec.productId} absent (« ${id} »).`);
    if (p.ProductResetType !== spec.reset)
      throw new Error(
        `ether-income : produit ${spec.productId} en ${p.ProductResetType}, ${spec.reset} attendu (« ${id} »).`,
      );
    out[id] = positive(
      id,
      etherOfAssets(packages.get(p.ProductGoodsID ?? ''), (x) => num(x.Count)),
    );
  }

  // Survey Hub : le produit EST de l'Ether (`PGT_CRYSTAL`), acheté à l'unité.
  const survey = products.get(SURVEY_HUB_PRODUCT);
  if (survey?.ProductGoodsType !== 'PGT_CRYSTAL' || survey.ProductResetType !== 'PRT_MONTHLY')
    throw new Error(
      `ether-income : produit ${SURVEY_HUB_PRODUCT} absent, ou plus de l'Ether mensuel (« monthly.surveyHub »).`,
    );
  out['monthly.surveyHub'] = positive(
    'monthly.surveyHub',
    num(survey.MaxBuyCount) * num(survey.ProductGoodsValue),
  );

  // Présences en boucle : une seule planification du type, Ether sur le cycle.
  const attendanceRewards = groupBy(t.AttendanceRewardTemplet, 'AttendanceScheduleID');
  for (const [id, type] of Object.entries(CHECKINS) as [keyof typeof CHECKINS, string][]) {
    const schedules = t.AttendanceScheduleTemplet.filter((r) => r.AttendanceType === type);
    if (schedules.length !== 1)
      throw new Error(
        `ether-income : ${schedules.length} présence(s) ${type}, une seule attendue (« ${id} »).`,
      );
    const s = schedules[0];
    const days = attendanceRewards.get(s.ID ?? '') ?? [];
    const cycleDays = num(s.MaxDays);
    if (!cycleDays || days.length !== cycleDays)
      throw new Error(
        `ether-income : présence ${type} de ${cycleDays} jours, ${days.length} récompenses (« ${id} »).`,
      );
    out[id] = {
      cycleDays,
      ether: positive(
        id,
        days.reduce((acc, d) => acc + etherOfReward(d.RewardID), 0),
      ),
    };
  }

  // Générateur d'antiparticules : Ether par heure au niveau de compte max
  // (`CFacilityManager.GetRewardPerHour` : BasicReward_0 + améliorations).
  const maxLevelRow = indexBy(t.GameConfigTemplet).get('MAX_USER_LEVEL');
  const accountLevel = num(maxLevelRow?.ValueString);
  if (!accountLevel) throw new Error('ether-income : GameConfigTemplet MAX_USER_LEVEL absent.');
  const aether = t.AetherTemplet.find((r) => num(r.AccountLevel) === accountLevel);
  if (!aether) throw new Error(`ether-income : AetherTemplet sans niveau ${accountLevel}.`);
  const upgradesPerHour = t.FacilityTemplet.filter(
    (r) => r.FacilityEnchantType === 'FET_AETHER_BASIC_INCREASE',
  )
    .sort((a, b) => num(a.FacilityEnchantStep) - num(b.FacilityEnchantStep))
    .map((r) => num(r.FacilityEnchantValue));
  out['daily.antiparticle'] = {
    accountLevel,
    basePerHour: positive('daily.antiparticle', numf(aether.BasicReward_0)),
    upgradesPerHour,
  };

  return out;
}

/**
 * Cœur pur : complète `daily.missionEvent` absente du patch par la dernière
 * valeur connue du fichier promu (`previous`), avec un avertissement. Sans
 * valeur promue : `null` et un avertissement (premier build seulement).
 */
export function withLastKnownMissionEvent(
  sources: EtherIncomeFile['sources'],
  resVersion: string | undefined,
  previous: EtherIncomeFile | undefined,
): EtherIncomeFile {
  const id = 'daily.missionEvent';
  if (sources[id] !== null) {
    return { resVersion, missionEventSince: resVersion ?? null, sources };
  }
  const last = previous?.sources?.[id];
  if (typeof last === 'number' && last > 0) {
    const since = previous?.missionEventSince ?? previous?.resVersion ?? null;
    console.warn(
      `⚠ ether-income : pas de mission MCT_EVENT_DAILY dans ce patch, « ${id} » reprend ${last} (lu en ${since ?? 'version inconnue'}).`,
    );
    return { resVersion, missionEventSince: since, sources: { ...sources, [id]: last } };
  }
  console.warn(
    `⚠ ether-income : pas de mission MCT_EVENT_DAILY et aucune valeur promue, « ${id} » publié à null.`,
  );
  return { resVersion, missionEventSince: null, sources };
}

/**
 * Lignes du résumé du promote pour les valeurs REPRISES d'un patch antérieur
 * (R-105) : une reprise ne doit pas rester dans le seul avertissement du
 * build, sinon un retrait définitif de la mission passerait inaperçu.
 * Vide quand la valeur vient du patch (`missionEventSince` = `resVersion`).
 */
export function carriedOverLines(file: EtherIncomeFile): string[] {
  const since = file.missionEventSince;
  const value = file.sources?.['daily.missionEvent'];
  if (!since || since === file.resVersion || typeof value !== 'number') return [];
  return [`valeur reprise : ether-income daily.missionEvent = ${value} (lue en ${since})`];
}

/** Le fichier promu, s'il existe et se lit ; sinon `undefined` (premier build). */
function readPromoted(): EtherIncomeFile | undefined {
  if (!existsSync(PROMOTED_ETHER_INCOME)) return undefined;
  return JSON.parse(readFileSync(PROMOTED_ETHER_INCOME, 'utf8')) as EtherIncomeFile;
}

export function buildEtherIncome(resVersion?: string): EtherIncomeFile {
  const names: (keyof EtherTables)[] = [
    'RewardTemplet',
    'RewardGroupTemplet',
    'MissionTemplet',
    'MissionTaskTemplet',
    'PVPArenaTemplet',
    'EventBossRewardTemplet',
    'ProductTemplet',
    'ProductPackageGroupTemplet',
    'AttendanceScheduleTemplet',
    'AttendanceRewardTemplet',
    'AetherTemplet',
    'FacilityTemplet',
    'GameConfigTemplet',
  ];
  const tables = Object.fromEntries(names.map((n) => [n, loadTable(n)])) as EtherTables;
  return withLastKnownMissionEvent(computeEtherIncome(tables), resVersion, readPromoted());
}
