/**
 * Synchronisation du Progress Tracker — CONTRAT et logique pure, partagés par
 * la route `/api/tracker-sync` et le navigateur. Aucune horloge ni stockage ici.
 *
 * Un envoi est PARTIEL par nature : un cycle ou un id absent veut dire « pas
 * su », jamais zéro. Les valeurs sont absolues et rangées par cycle du jeu
 * (jour, semaine, mois, en UTC) : un cycle passé n'est plus rendu, il n'y a
 * donc rien à remettre à zéro. Les réglages, eux, sont des ÉTATS : ils valent
 * jusqu'au prochain envoi qui les porte.
 */
import type { StoreSpec } from '@/lib/client-storage';
import { TASK_DEFINITIONS, TASK_TYPES, type TaskType } from './tasks';
import {
  cycleStart,
  getTaskMaxCount,
  withTaskCount,
  type UserProgress,
  type UserSettings,
} from './tracker';

export const SYNC_PATH = '/api/tracker-sync';
export const SYNC_VERSION = 1;
/** Corps maximal d'un envoi : un état complet fait moins de 3 Ko. */
export const SYNC_MAX_BYTES = 8192;
/** Avance tolérée de l'horloge de l'expéditeur. */
export const SYNC_MAX_AHEAD_MS = 5 * 60_000;
/** Plus grand `maxCount` des définitions : 500 (Free Ether du Survey Hub). */
const MAX_COUNT = 1000;

type Counts = Record<string, number>;

/** Réglages qui suivent la synchronisation ; les autres restent à la main. */
export const SYNC_SETTINGS = [
  'hasTerminusSupportPack',
  'hasVeronicaPremiumPack',
  'hasCompletedElementalTower',
  'hasAllRegularHeroesSixStar',
] as const satisfies readonly (keyof UserSettings)[];
export type SyncSettings = Partial<Record<(typeof SYNC_SETTINGS)[number], boolean>>;

export interface SyncPayload {
  at: number;
  tasks: Partial<Record<TaskType, Counts>>;
  settings?: SyncSettings;
  /** Ids inconnus du site, ignorés (« cycle/id », « settings/nom ») : l'expéditeur est en avance ou en retard. */
  unknown: string[];
}

/** Dernier état connu d'un cycle : son début, l'heure de lecture, les comptes. */
export interface SyncCycle {
  cycle: number;
  at: number;
  counts: Counts;
}
export type SyncCycles = Partial<Record<TaskType, SyncCycle>>;
export type SyncState = SyncCycles & { settings?: { at: number; values: SyncSettings } };

/** Réponse du GET : les cycles en cours à l'heure `now` du serveur. */
export interface SyncResponse {
  version: number;
  now: number;
  cycles: SyncCycles;
  /** Derniers réglages reçus, sans limite de durée ; absent si aucun envoi n'en a porté. */
  settings?: SyncState['settings'];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_COUNT;
const isTime = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

/** Comptes valides d'un cycle ; `undefined` si une valeur n'est pas un compte. */
function parseCounts(type: TaskType, raw: unknown, unknown: string[]): Counts | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Counts = {};
  for (const [id, n] of Object.entries(raw)) {
    if (!isCount(n)) return undefined;
    if (Object.hasOwn(TASK_DEFINITIONS[type], id)) out[id] = n;
    else unknown.push(`${type}/${id}`.slice(0, 80));
  }
  return out;
}

/** Réglages valides ; `undefined` si une valeur connue n'est pas un booléen. */
function parseSettings(raw: unknown, unknown: string[]): SyncSettings | undefined {
  if (!isRecord(raw)) return undefined;
  const out: SyncSettings = {};
  for (const [name, value] of Object.entries(raw)) {
    const key = SYNC_SETTINGS.find((k) => k === name);
    if (!key) unknown.push(`settings/${name}`.slice(0, 80));
    else if (typeof value === 'boolean') out[key] = value;
    else return undefined;
  }
  return out;
}

/** Lit un envoi. `undefined` : malformé (rien n'en est gardé). */
export function parseSyncPayload(raw: unknown): SyncPayload | undefined {
  if (!isRecord(raw) || raw.version !== SYNC_VERSION || !isTime(raw.at) || !isRecord(raw.tasks))
    return undefined;
  const tasks: SyncPayload['tasks'] = {};
  const unknown: string[] = [];
  for (const type of TASK_TYPES) {
    if (raw.tasks[type] === undefined) continue;
    const counts = parseCounts(type, raw.tasks[type], unknown);
    if (!counts) return undefined;
    tasks[type] = counts;
  }
  if (raw.settings === undefined) return { at: raw.at, tasks, unknown };
  const settings = parseSettings(raw.settings, unknown);
  return settings && { at: raw.at, tasks, settings, unknown };
}

/**
 * Range un envoi dans l'état : un cycle plus récent remplace l'ancien ; dans le
 * même cycle, id par id, la valeur reçue remplace la précédente (une lecture
 * fausse se corrige donc à l'envoi suivant). Un envoi plus ancien est ignoré.
 */
export function mergeSyncState(state: SyncState, payload: SyncPayload): SyncState {
  const next = { ...state };
  for (const type of TASK_TYPES) {
    const counts = payload.tasks[type];
    if (!counts) continue;
    const prev = state[type];
    if (prev && payload.at < prev.at) continue;
    const cycle = cycleStart(type, payload.at);
    next[type] = {
      cycle,
      at: payload.at,
      counts: prev?.cycle === cycle ? { ...prev.counts, ...counts } : counts,
    };
  }
  const { settings } = state;
  if (payload.settings && !(settings && payload.at < settings.at))
    next.settings = { at: payload.at, values: { ...settings?.values, ...payload.settings } };
  return next;
}

/** Les seuls cycles en cours à `now` (sans les réglages). */
export function currentSyncState(state: SyncState, now: number): SyncCycles {
  return Object.fromEntries(
    TASK_TYPES.flatMap((type) => {
      const c = state[type];
      return c && c.cycle === cycleStart(type, now) ? [[type, c]] : [];
    }),
  );
}

/** Relit un état stocké ou reçu ; ce qui n'a pas la forme attendue est écarté. */
export function coerceSyncState(raw: unknown): SyncState {
  const out: SyncState = {};
  if (!isRecord(raw)) return out;
  for (const type of TASK_TYPES) {
    const c = raw[type];
    if (!isRecord(c) || !isTime(c.cycle) || !isTime(c.at)) continue;
    const counts = parseCounts(type, c.counts, []);
    if (counts) out[type] = { cycle: c.cycle, at: c.at, counts };
  }
  if (isRecord(raw.settings) && isTime(raw.settings.at)) {
    const values = parseSettings(raw.settings.values, []);
    if (values) out.settings = { at: raw.settings.at, values };
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Côté navigateur                                                           */
/* ------------------------------------------------------------------------ */

/** Dernières valeurs reçues DÉJÀ appliquées, par cycle, et réglages. */
export type SyncApplied = Partial<Record<TaskType, { cycle: number; counts: Counts }>> & {
  settings?: SyncSettings;
};

export interface SyncClient {
  /** Clé de lecture ; `null` = synchronisation inactive, aucun appel. */
  key: string | null;
  applied: SyncApplied;
}

export const SYNC_SPEC: StoreSpec<SyncClient> = {
  key: 'outerpedia:progress-tracker:sync',
  version: 1,
  fallback: { key: null, applied: {} },
};

/**
 * Commande collée dans la fenêtre d'import : `sync:<clé>` active, `sync:` seul
 * coupe. `undefined` : ce n'est pas une commande ; `invalid` : clé mal formée.
 */
export function parseSyncCommand(text: string): { key: string | null } | 'invalid' | undefined {
  const m = /^sync:(.*)$/s.exec(text.trim());
  if (!m) return undefined;
  const key = m[1].trim();
  if (!key) return { key: null };
  return /^[A-Za-z0-9_-]{32,128}$/.test(key) ? { key } : 'invalid';
}

/**
 * Reporte les réglages reçus, AVANT les comptes : ils en fixent les bornes.
 * N'agit que si la valeur reçue CHANGE depuis la dernière application : un
 * réglage changé à la main tient jusque-là.
 */
export function applySyncSettings(
  settings: UserSettings,
  received: SyncState,
  applied: SyncApplied,
): { settings: UserSettings; applied: SyncApplied; changed: boolean } {
  const values = received.settings?.values ?? {};
  const fresh = SYNC_SETTINGS.filter(
    (k) => values[k] !== undefined && values[k] !== applied.settings?.[k],
  );
  if (!fresh.length) return { settings, applied, changed: false };
  const news = Object.fromEntries(fresh.map((k) => [k, values[k]])) as SyncSettings;
  return {
    settings: { ...settings, ...news },
    applied: { ...applied, settings: { ...applied.settings, ...news } },
    changed: true,
  };
}

/**
 * Reporte l'état reçu sur la progression : `max(local, reçu)`, borné par les
 * réglages. N'agit que si le reçu AUGMENTE depuis la dernière application : une
 * case décochée à la main le reste. Une tâche masquée n'est ni touchée ni
 * notée, elle se rattrape si on la réaffiche.
 */
export function applySyncState(
  view: UserProgress,
  received: SyncState,
  applied: SyncApplied,
  settings: UserSettings,
  now: number,
): { progress: UserProgress; applied: SyncApplied; changed: boolean } {
  let progress = view;
  let changed = false;
  const nextApplied = { ...applied };
  for (const [type, c] of Object.entries(currentSyncState(received, now)) as [
    TaskType,
    SyncCycle,
  ][]) {
    const known = applied[type]?.cycle === c.cycle ? applied[type].counts : {};
    const counts = { ...known };
    for (const [id, n] of Object.entries(c.counts)) {
      const task = progress[type][id];
      if (!task) continue;
      const value = Math.min(n, getTaskMaxCount(id, type, settings));
      if (value <= (known[id] ?? 0)) continue;
      counts[id] = value;
      changed = true;
      if (value > task.count) progress = withTaskCount(progress, type, id, value, settings, now);
    }
    nextApplied[type] = { cycle: c.cycle, counts };
  }
  return { progress, applied: changed ? nextApplied : applied, changed };
}
