/**
 * Accès à `data/generated/ether-income.json` : revenus d'Ether réguliers lus dans
 * les tables (missions, packs gratuits, présences, générateur d'antiparticules).
 * Lecture tolérante : une source absente, ou `daily.missionEvent` à `null` (patch
 * sans mission d'événement quotidienne), rend `undefined` (tag `{V/…}` en rouge,
 * pas d'exception hors du mode strict).
 */
import etherData from '@data/generated/ether-income.json';

export interface EtherCheckin {
  cycleDays: number;
  ether: number;
}

export interface EtherAntiparticle {
  accountLevel: number;
  basePerHour: number;
  upgradesPerHour: number[];
}

const SOURCES = ((etherData as { sources?: Record<string, unknown> }).sources ?? {}) as Record<
  string,
  unknown
>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Montant fixe d'une source (missions, packs), `undefined` si absent ou `null`. */
export function etherAmount(id: string): number | undefined {
  const v = SOURCES[id];
  return isNum(v) ? v : undefined;
}

/** Cycle de présence (`ether` sur `cycleDays` jours). */
export function etherCheckin(id: string): EtherCheckin | undefined {
  const v = SOURCES[id] as Partial<EtherCheckin> | null | undefined;
  return v && isNum(v.cycleDays) && v.cycleDays > 0 && isNum(v.ether)
    ? { cycleDays: v.cycleDays, ether: v.ether }
    : undefined;
}

/** Générateur d'antiparticules : Ether par heure, de base et par amélioration. */
export function etherAntiparticle(): EtherAntiparticle | undefined {
  const v = SOURCES['daily.antiparticle'] as Partial<EtherAntiparticle> | null | undefined;
  if (!v || !isNum(v.basePerHour) || !Array.isArray(v.upgradesPerHour)) return undefined;
  if (!v.upgradesPerHour.every(isNum)) return undefined;
  return {
    accountLevel: isNum(v.accountLevel) ? v.accountLevel : 0,
    basePerHour: v.basePerHour,
    upgradesPerHour: v.upgradesPerHour,
  };
}
