/**
 * Sources ÉDITORIALES de revenus d'Ether.
 * Les montants réguliers lus dans les tables (missions, packs gratuits,
 * présences, générateur d'antiparticules) passent par le registre des valeurs
 * du jeu (`game-values.ts`, mêmes clés que le tag `{V/…}`) : une table changée
 * de forme casse le build au lieu d'afficher un montant faux. Les autres
 * (arène, maintenance…) restent des estimations éditoriales.
 * Les récompenses PAR RANG (arène, guild raid, world boss, singularity) ne
 * vivent pas ici : elles dérivent des tables du jeu
 * (data/generated/ether-rankings.json).
 */
import { GAME_VALUES } from '@/lib/data/game-values';

/** Montant d'une clé du registre ; jette si la table a changé de forme. */
function gameAmount(key: string): number {
  const v = GAME_VALUES[key]?.get();
  if (v === undefined) throw new Error(`ether-income : valeur du jeu introuvable — {V/${key}}`);
  return v;
}

/**
 * Mission d'événement quotidienne : `null` dans la table quand le patch n'en a
 * pas (source facultative, R-086) ; la ligne disparaît alors du calculateur.
 */
const missionEvent = GAME_VALUES['ether-daily-mission-event']?.get();

/** Les quatre familles dont le montant vient du palier de rang sélectionné. */
export type RankedFamily = 'arena' | 'guildRaid' | 'worldBoss' | 'singularity';

export interface EtherSource {
  id: string;
  /** Montant éditorial — pour les sources `ranked`, simple valeur de repli
   *  (le calculateur injecte le palier sélectionné). */
  amount: number;
  /** Jours actifs par semaine (sources daily seulement, défaut 7). */
  daysPerWeek?: number;
  /** Cadence en mois (sources monthly, défaut 1) : guild raid et world boss
   *  ALTERNENT, un mois sur deux (décision Sevih 18/07 — on les comptait avant
   *  chaque mois). Les totaux moyennent (montant ÷ cadence). */
  monthsPerCycle?: number;
  ranked?: RankedFamily;
}

export const DAILY_SOURCES: EtherSource[] = [
  { id: 'daily.missions', amount: gameAmount('ether-daily-missions') },
  // Les cinq duels quotidiens de l'arène, 2 + 3 + 4 + 5 + 6 Ether (PVPArenaTemplet, RET_DAILY),
  // relus le 28/12/2026 en 1.11.904. Tapé à la main : pas encore dans ether-income.json.
  { id: 'daily.arena', amount: 20 },
  { id: 'daily.freePack', amount: gameAmount('ether-daily-free-pack') },
  ...(missionEvent !== undefined ? [{ id: 'daily.missionEvent', amount: missionEvent }] : []),
  // Générateur amélioré au maximum (sevih, 13/12 09:42 : « generateur full »).
  { id: 'daily.antiparticle', amount: gameAmount('ether-daily-antiparticle-max') },
  // Mission My Room quotidienne : 300 secondes passées dans la pièce (MissionTaskTemplet 92003),
  // relue le 28/12/2026 en 1.11.904. Tapé à la main : pas encore dans ether-income.json.
  { id: 'daily.myRoom', amount: 10 },
  // Pas de `daysPerWeek` ici : les jours de combat de la Singularity viennent
  // des tables (`singularityBattleDays()`), posés côté serveur par `toRow`
  // (index.tsx).
  { id: 'daily.singularityRanking', amount: 5, ranked: 'singularity' },
];

export const WEEKLY_SOURCES: EtherSource[] = [
  { id: 'weekly.freePack', amount: gameAmount('ether-weekly-free-pack') },
  { id: 'weekly.arena', amount: 400, ranked: 'arena' },
  { id: 'weekly.missions', amount: gameAmount('ether-weekly-missions') },
  { id: 'weekly.guildCheckin', amount: gameAmount('ether-weekly-guild-checkin') },
  { id: 'weekly.singularityMissions', amount: gameAmount('ether-weekly-singularity-missions') },
];

export const MONTHLY_SOURCES: EtherSource[] = [
  { id: 'monthly.freePack', amount: gameAmount('ether-monthly-free-pack') },
  // Pas de ligne pour la Skyward Tower : les 500 Ether de l'étage 100 ne se
  // donnent qu'une fois (sevih, 22/12).
  // Boutique du Survey Hub : 1 Ether pour 10 Survey Points, 500 par mois au plus (ProductTemplet
  // 5101), relue le 28/12/2026 en 1.11.904. Tapé à la main : pas encore dans ether-income.json.
  { id: 'monthly.surveyHub', amount: 500 },
  { id: 'monthly.checkin', amount: gameAmount('ether-monthly-checkin') },
  // Estimation, aucune table : 200 Ether toutes les deux semaines. Compensations publiées dans les
  // notes de maintenance du 16/12/2025 au 24/03/2026 : 150 à 300, 200 le plus souvent (relevé le
  // 28/12/2026).
  { id: 'monthly.maintenance', amount: 400 },
  { id: 'monthly.jointMission', amount: gameAmount('ether-monthly-joint-mission') },
  { id: 'monthly.guildRaid', amount: 200, ranked: 'guildRaid', monthsPerCycle: 2 },
  { id: 'monthly.worldBoss', amount: 60, ranked: 'worldBoss', monthsPerCycle: 2 },
];

export const VARIABLE_SOURCE_IDS = [
  'variable.terminus',
  'variable.updateEvent',
  'variable.sideStories',
  'variable.coupons',
  'variable.seasonalEvents',
] as const;

/**
 * Paliers par défaut (le compte « moyen » d'origine) — désignés
 * STRUCTURELLEMENT, jamais par montant : les montants suivent le jeu.
 */
export const DEFAULTS = {
  /** Nom EN du palier d'arène (jeu) — introuvable = build cassé. */
  arenaNameEn: 'Diamond III',
  /** Palier guild raid contenant ce rang (Top 51–100). */
  guildRaidRank: 51,
  /** Ligue world boss (Level 4 = Extreme) + palier « Top 100% ». */
  worldBossLevel: 4,
  worldBossTier: { kind: 'rate' as const, max: 100 },
  /** Singularity : « Top 100% ». */
  singularityTier: { kind: 'rate' as const, max: 100 },
};
