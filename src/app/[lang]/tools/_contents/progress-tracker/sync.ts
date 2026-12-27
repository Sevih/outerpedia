/**
 * Synchronisation du Progress Tracker — CONTRAT et logique pure, partagés par
 * la route `/api/tracker-sync` et le navigateur. Aucune horloge ni stockage ici.
 *
 * Un envoi est PARTIEL par nature : un cycle ou un id absent veut dire « pas
 * su », jamais zéro. Les valeurs sont absolues et rangées par cycle du jeu
 * (jour, semaine, mois, en UTC) : un cycle passé n'est plus rendu, il n'y a
 * donc rien à remettre à zéro. Les réglages, eux, sont des ÉTATS : ils valent
 * jusqu'au prochain envoi qui les porte.
 *
 * Dans l'autre sens, le navigateur ne dépose QU'UNE chose : ses préférences
 * (tâches activées, entrée achetée du Chaos Rift), rendues à l'expéditeur.
 */
import type { StoreSpec } from '@/lib/client-storage';
import { LATE_TASK_IDS, MOVED_TASKS, TASK_DEFINITIONS, TASK_TYPES, type TaskType } from './tasks';
import {
  createDefaultSettings,
  cycleStart,
  getTaskMaxCount,
  normalizeSettings,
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

/** Les seuls réglages que le navigateur dépose. */
export type SharedSettings = Pick<UserSettings, 'enabledTasks' | 'buysChaosRiftExtraEntry'>;
/** Préférences rendues à l'expéditeur ; `at` = heure (serveur) du dernier changement, 1 pour une liste sans date. */
export type SyncPreferences = SharedSettings & { at: number };
/** Dépôt d'un navigateur (PUT). */
export interface PreferencesDeposit extends SharedSettings {
  /**
   * Temps écoulé depuis le changement fait À LA MAIN : un âge, pas une heure,
   * pour que l'horloge du navigateur ne compte pas. `null` : liste d'avant, sans
   * date, prise seulement si le serveur n'en a aucune.
   */
  ageMs: number | null;
  /**
   * Tâches ajoutées après coup que la PAGE connaît : une page ouverte avant une
   * mise à jour ne masque pas ce qu'elle n'a jamais proposé. Absent : page d'avant ce champ.
   */
  offeredTasks?: string[];
  unknown: string[];
}

export type SyncState = SyncCycles & {
  settings?: { at: number; values: SyncSettings };
  /** `offeredTasks` (tâches connues au dépôt) reste au serveur, voir `currentPreferences`. */
  preferences?: SyncPreferences & Pick<UserSettings, 'offeredTasks'>;
};

/** Réponse du GET : les cycles en cours à l'heure `now` du serveur. */
export interface SyncResponse {
  version: number;
  now: number;
  cycles: SyncCycles;
  /** Derniers réglages reçus, sans limite de durée ; absent si aucun envoi n'en a porté. */
  settings?: SyncState['settings'];
  /** Absent si aucun navigateur n'a rien déposé. */
  preferences?: SyncPreferences;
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

const DEPOSIT_FIELDS = [
  'version',
  'ageMs',
  'enabledTasks',
  'buysChaosRiftExtraEntry',
  'offeredTasks',
];
/** Borne d'une liste d'ids : la plus longue en compte 33. */
const MAX_IDS = 200;

/**
 * Les trois listes d'ids, toutes présentes ; ids inconnus écartés et signalés.
 * Une tâche déplacée depuis (`MOVED_TASKS`) est lue sous sa nouvelle clé.
 */
function parseEnabledTasks(
  raw: unknown,
  unknown: string[],
): UserSettings['enabledTasks'] | undefined {
  if (!isRecord(raw) || Object.keys(raw).length !== TASK_TYPES.length) return undefined;
  const out: UserSettings['enabledTasks'] = { daily: [], weekly: [], monthly: [] };
  for (const type of TASK_TYPES) {
    const ids = raw[type];
    if (!Array.isArray(ids) || ids.length > MAX_IDS) return undefined;
    for (const id of new Set<unknown>(ids)) {
      if (typeof id !== 'string') return undefined;
      const moved = Object.entries(MOVED_TASKS).find(
        ([, { from }]) => from.type === type && from.id === id,
      );
      if (moved) out[moved[1].type].push(moved[0]);
      else if (Object.hasOwn(TASK_DEFINITIONS[type], id)) out[type].push(id);
      else unknown.push(`${type}/${id}`.slice(0, 80));
    }
  }
  for (const type of TASK_TYPES) out[type] = [...new Set(out[type])];
  return out;
}

/**
 * Lit un dépôt. STRICT : la clé du navigateur n'a que ce droit, un champ de plus
 * (compte, réglage) refuse tout.
 */
export function parseDeposit(raw: unknown): PreferencesDeposit | undefined {
  if (!isRecord(raw) || raw.version !== SYNC_VERSION) return undefined;
  if (Object.keys(raw).some((k) => !DEPOSIT_FIELDS.includes(k))) return undefined;
  const { ageMs, buysChaosRiftExtraEntry, offeredTasks } = raw;
  if (ageMs !== null && !(ageMs === 0 || isTime(ageMs))) return undefined;
  if (typeof buysChaosRiftExtraEntry !== 'boolean') return undefined;
  if (offeredTasks !== undefined && (!Array.isArray(offeredTasks) || offeredTasks.length > MAX_IDS))
    return undefined;
  const unknown: string[] = [];
  const enabledTasks = parseEnabledTasks(raw.enabledTasks, unknown);
  return (
    enabledTasks && {
      ageMs,
      enabledTasks,
      buysChaosRiftExtraEntry,
      ...(offeredTasks && {
        offeredTasks: LATE_TASK_IDS.filter((id) => offeredTasks.includes(id)),
      }),
      unknown,
    }
  );
}

/** Range un dépôt : le dernier changement fait à la main l'emporte, liste entière. */
export function mergeDeposit(
  state: SyncState,
  deposit: PreferencesDeposit,
  now: number,
): SyncState {
  const { ageMs, enabledTasks, buysChaosRiftExtraEntry } = deposit;
  const prev = state.preferences;
  // Une liste sans date est la plus ancienne de toutes : à l'heure de son dépôt,
  // elle ferait refuser un changement à la main fait avant et déposé après.
  const at = ageMs === null ? 1 : Math.max(1, now - ageMs);
  if (prev && (ageMs === null || at < prev.at)) return state;
  const offeredTasks = deposit.offeredTasks ?? [...LATE_TASK_IDS];
  return { ...state, preferences: { at, enabledTasks, buysChaosRiftExtraEntry, offeredTasks } };
}

/**
 * Préférences à rendre, passées par la même normalisation que la page : une
 * tâche ajoutée au site depuis le dépôt y est active, comme à l'écran.
 */
export function currentPreferences({ preferences }: SyncState): SyncPreferences | undefined {
  if (!preferences) return undefined;
  const { enabledTasks, buysChaosRiftExtraEntry } = normalizeSettings(preferences);
  return { at: preferences.at, enabledTasks, buysChaosRiftExtraEntry };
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

/** Heure du dernier envoi du jeu dans l'état reçu ; `null` : aucun. */
export function lastGameState(state: SyncState): number | null {
  const times = [...TASK_TYPES.map((type) => state[type]), state.settings].flatMap((c) =>
    c ? [c.at] : [],
  );
  return times.length ? Math.max(...times) : null;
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
  if (isRecord(raw.preferences) && isTime(raw.preferences.at)) {
    const { at, buysChaosRiftExtraEntry, offeredTasks } = raw.preferences;
    const enabledTasks = parseEnabledTasks(raw.preferences.enabledTasks, []);
    if (enabledTasks)
      out.preferences = {
        at,
        enabledTasks,
        buysChaosRiftExtraEntry: buysChaosRiftExtraEntry === true,
        offeredTasks: Array.isArray(offeredTasks)
          ? offeredTasks.filter((id) => typeof id === 'string')
          : [],
      };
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
  /**
   * Dernier changement de préférences fait à la main ici ; absent : aucun.
   * `fresh` : parti des réglages par défaut, il ne vaut que pour les cases changées.
   */
  prefs?: { at: number; pending: boolean; fresh?: boolean };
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

export const sameShared = (a: SharedSettings, b: SharedSettings): boolean =>
  a.buysChaosRiftExtraEntry === b.buysChaosRiftExtraEntry &&
  TASK_TYPES.every((type) => {
    const ids = new Set(b.enabledTasks[type]);
    return (
      a.enabledTasks[type].length === ids.size && a.enabledTasks[type].every((x) => ids.has(x))
    );
  });

/** Note un changement fait à la main, depuis les préférences `before`. */
export function markPreferences(
  prefs: SyncClient['prefs'],
  before: SharedSettings,
  now: number,
): NonNullable<SyncClient['prefs']> {
  const fresh = prefs ? prefs.fresh : sameShared(before, createDefaultSettings());
  return { at: now, pending: true, ...(fresh && { fresh }) };
}

/** La liste du serveur, avec les seules cases que `settings` a changées depuis les défauts. */
function rebaseShared(settings: SharedSettings, received: SharedSettings): SharedSettings {
  const base = createDefaultSettings();
  const enabledTasks = { ...received.enabledTasks };
  for (const type of TASK_TYPES)
    enabledTasks[type] = Object.keys(TASK_DEFINITIONS[type]).filter((id) => {
      const mine = settings.enabledTasks[type].includes(id);
      const changed = mine !== base.enabledTasks[type].includes(id);
      return changed ? mine : received.enabledTasks[type].includes(id);
    });
  const { buysChaosRiftExtraEntry: mine } = settings;
  const changed = mine !== base.buysChaosRiftExtraEntry;
  return {
    enabledTasks,
    buysChaosRiftExtraEntry: changed ? mine : received.buysChaosRiftExtraEntry,
  };
}

/**
 * Que faire des préférences après une lecture ? Un changement à la main part
 * avec son âge. Un navigateur aux réglages par défaut ne dépose rien et REPREND
 * ceux du serveur ; s'il a été changé avant d'avoir pu le faire (lecture en
 * panne), il les reprend puis y reporte ses cases : sinon, elles écraseraient la
 * bonne liste. Un navigateur réglé avant cette version comble un serveur vide.
 */
export function preferencesStep(
  prefs: SyncClient['prefs'],
  settings: SharedSettings,
  received: SyncPreferences | undefined,
  now: number,
): { send?: number | null; adopt?: SharedSettings } | null {
  if (prefs?.pending) {
    const send = Math.max(0, now - prefs.at);
    return prefs.fresh && received ? { send, adopt: rebaseShared(settings, received) } : { send };
  }
  const untouched = !prefs && sameShared(settings, createDefaultSettings());
  if (!received) return untouched ? null : { send: null };
  if (!untouched || sameShared(settings, received)) return null;
  const { enabledTasks, buysChaosRiftExtraEntry } = received;
  return { adopt: { enabledTasks, buysChaosRiftExtraEntry } };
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
 * notée, et sa note d'avant s'efface : elle se rattrape si on la réaffiche.
 * `changed` ne parle que de la progression ; `applied` est un nouvel objet dès
 * que les notes bougent.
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
  let forgot = false;
  const nextApplied = { ...applied };
  for (const [type, c] of Object.entries(currentSyncState(received, now)) as [
    TaskType,
    SyncCycle,
  ][]) {
    const known = applied[type]?.cycle === c.cycle ? applied[type].counts : {};
    const counts = { ...known };
    for (const id of Object.keys(known))
      if (!progress[type][id]) {
        delete counts[id];
        forgot = true;
      }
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
  return { progress, applied: changed || forgot ? nextApplied : applied, changed };
}
