/**
 * Progress tracker — LOGIQUE PURE (portée de l'ancien `progressTracker.ts`). Aucune
 * lecture d'horloge ni de storage ici : chaque fonction reçoit `now` et rend
 * une nouvelle valeur — le composant client branche le tout sur
 * `useStoredState` et un tick de 60 s.
 *
 * Modèle courant : `count` est LA source de vérité d'une tâche (« complétée » =
 * count ≥ max, le max étant TOUJOURS dérivé des réglages — l'ancien site stockait
 * `completed`/`maxCount` en doublon et les resynchronisait sans cesse).
 * Resets calés sur le serveur du jeu : quotidien 00:00 UTC, hebdo lundi
 * 00:00 UTC, mensuel le 1er 00:00 UTC.
 */

import type { StoreSpec } from '@/lib/client-storage';
import { isSingularityBattleDay, singularityStateAt } from '@/lib/data/singularity';
import type { TrackerBossCard, TrackerExBuff, TrackerGuideLink } from './contracts';
import {
  LATE_TASK_IDS,
  MOVED_TASKS,
  TASK_DEFINITIONS,
  TASK_TYPES,
  SWEEPABLE_TASK_IDS,
  defaultCategoryTaskIds,
  isSeasonalTask,
  permanentTaskIds,
  type TaskType,
} from './tasks';

export interface TaskProgress {
  count: number;
  /**
   * Timestamp de la dernière action. Écrit à chaque incrément, lu par personne
   * depuis le retrait des tâches récurrentes (22/07) — conservé pour ne pas
   * casser les données persistées ; un futur « dernière activité » l'a sous
   * la main.
   */
  lastUpdated: number;
}

export interface UserProgress {
  daily: Record<string, TaskProgress>;
  weekly: Record<string, TaskProgress>;
  monthly: Record<string, TaskProgress>;
  /** Fabrication précise (30 j glissants) : timestamp, null = disponible. */
  preciseCraft: { completedAt: number | null };
  lastDailyReset: number;
  lastWeeklyReset: number;
  lastMonthlyReset: number;
}

export interface UserSettings {
  enabledTasks: Record<TaskType, string[]>;
  /** Entrées de `LATE_TASK_IDS` déjà activées une fois : absentes de la liste, elles ont été retirées. */
  offeredTasks: string[];
  /** Terminus Isle : 1 → 2 entrées/jour. */
  hasTerminusSupportPack: boolean;
  /** Chaos Rift : l'entrée supplémentaire achetée chaque jour, 1 → 2. */
  buysChaosRiftExtraEntry: boolean;
  /**
   * Hypnotic Frog Hall + Ark Raid : 3 → 4 entrées/jour ; le pack réclame
   * aussi la stamina des pubs AUTOMATIQUEMENT → tâche ad-stamina masquée.
   */
  hasVeronicaPremiumPack: boolean;
  /** Tour élémentaire finie une fois pour toutes → tâche masquée. */
  hasCompletedElementalTower: boolean;
  /** Tous les héros réguliers en 6★ → tâche doppelganger masquée. */
  hasAllRegularHeroesSixStar: boolean;
  /**
   * Contenus saisonniers (JC / guild raid / world boss) pilotés par le
   * CALENDRIER du jeu plutôt qu'à la main. Activé par défaut.
   */
  autoSeasonalTasks: boolean;
  /** Section Precise Craft (minuteur de 30 jours) affichée ; masquable (sevih, 11/12). */
  showPreciseCraft: boolean;
  displayMode: 'tabs' | 'single-page';
}

const DAY_MS = 86_400_000;
/** Fenêtre de la fabrication précise : 30 jours glissants. */
export const PRECISE_CRAFT_COOLDOWN_MS = 30 * DAY_MS;

/* ------------------------------------------------------------------------ */
/* Réglages                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Normalise des réglages de provenance quelconque (stockés courants, clé héritée
 * absorbée, import) vers le schéma courant : ids obsolètes écartés,
 * permanents ré-ajoutés, listes remises dans l'ordre des définitions,
 * champs manquants défaultés. Idempotente.
 */
export function normalizeSettings(raw: unknown): UserSettings {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserSettings> & {
    enabledTasks?: Partial<Record<TaskType, unknown>>;
  };

  const offered: unknown[] = Array.isArray(d.offeredTasks) ? d.offeredTasks : [];
  const late = LATE_TASK_IDS.filter((id) => {
    if (offered.includes(id)) return false;
    // Tâche déplacée, pas nouvelle : masquée sous son ancienne clé, elle le reste.
    const from = MOVED_TASKS[id]?.from;
    const before = from && d.enabledTasks?.[from.type];
    return !from || !Array.isArray(before) || before.includes(from.id);
  });

  const enabledTasks = {} as Record<TaskType, string[]>;
  for (const type of TASK_TYPES) {
    const validIds = Object.keys(TASK_DEFINITIONS[type]);
    const stored = d.enabledTasks?.[type];
    // Liste absente = premier passage : tout ce qui est actif par défaut.
    // Liste présente : on la respecte (boutique/atelier désactivés RESTENT
    // désactivés), on ne force que les permanentes.
    const base = Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : [
          ...permanentTaskIds(type),
          ...defaultCategoryTaskIds(type, 'craft'),
          ...defaultCategoryTaskIds(type, 'shop'),
        ];
    const enabled = new Set(base);
    for (const id of [...permanentTaskIds(type), ...late]) enabled.add(id);
    enabledTasks[type] = validIds.filter((id) => enabled.has(id));
  }

  return {
    enabledTasks,
    offeredTasks: [...LATE_TASK_IDS],
    hasTerminusSupportPack: d.hasTerminusSupportPack === true,
    buysChaosRiftExtraEntry: d.buysChaosRiftExtraEntry === true,
    hasVeronicaPremiumPack: d.hasVeronicaPremiumPack === true,
    hasCompletedElementalTower: d.hasCompletedElementalTower === true,
    hasAllRegularHeroesSixStar: d.hasAllRegularHeroesSixStar === true,
    // Défaut ACTIF, y compris pour un réglage stocké d'avant l'option : sans
    // elle, l'utilisateur devait cocher/décocher trois cases à chaque saison.
    autoSeasonalTasks: d.autoSeasonalTasks !== false,
    // Défaut AFFICHÉ, y compris pour un réglage stocké d'avant l'option.
    showPreciseCraft: d.showPreciseCraft !== false,
    displayMode: d.displayMode === 'single-page' ? 'single-page' : 'tabs',
  };
}

export function createDefaultSettings(): UserSettings {
  return normalizeSettings(undefined);
}

/** Max effectif d'une tâche : base des définitions, modulée par les réglages. */
export function getTaskMaxCount(taskId: string, type: TaskType, settings: UserSettings): number {
  if (taskId === 'terminus-isle') return settings.hasTerminusSupportPack ? 2 : 1;
  if (taskId === 'chaos-rift') return settings.buysChaosRiftExtraEntry ? 2 : 1;
  if (taskId === 'hypnotic-frog-hall' || taskId === 'ark-raid')
    return settings.hasVeronicaPremiumPack ? 4 : 3;
  return TASK_DEFINITIONS[type][taskId]?.maxCount ?? 1;
}

export function isTaskCompleted(task: TaskProgress, maxCount: number): boolean {
  return task.count >= maxCount;
}

/* ------------------------------------------------------------------------ */
/* Disponibilité calendaire                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Singularité dimensionnelle : ouverte les jours de COMBAT de sa rotation,
 * dont le nombre vient des tables du jeu (mer→sam jusqu'au patch du
 * 06/10/2026, mer→dim ensuite) — pas d'une liste de jours écrite ici.
 */
export function isDimensionalSingularityActive(now: number): boolean {
  return isSingularityBattleDay(now);
}

/**
 * Fenêtres jouables des modes saisonniers, telles que servies par la page
 * (`playableWindowsFrom`). Clés = ids de tâche saisonnière. `guide` = le guide
 * du boss de la saison (`guide-links.ts`), absent si aucun ne le traite ;
 * `boss` = la fiche du boss de la saison, absente si le monstre est inconnu.
 */
export type SeasonWindows = Partial<
  Record<string, { start: string; end: string; guide?: TrackerGuideLink; boss?: TrackerBossCard }[]>
>;

/** Fenêtre ouverte à l'instant `now` (même règle partout, `end` exclu). */
function liveWindow(windows: SeasonWindows, id: string, now: number) {
  return (windows[id] ?? []).find((w) => Date.parse(w.start) <= now && now < Date.parse(w.end));
}

/** Ce mode saisonnier est-il ouvert à l'instant `now` ? */
export function isSeasonLive(windows: SeasonWindows, id: string, now: number): boolean {
  return liveWindow(windows, id, now) !== undefined;
}

/**
 * Lien vers le guide du boss EN COURS pour une tâche, choisi par l'horloge du
 * CLIENT dans des données stables servies par la page : World Boss, Joint
 * Challenge et guild raid → le guide de la fenêtre ouverte ; Singularity → le
 * guide du boss du jour (aucun un jour de récompense) ; tour Very Hard et
 * poursuites → leur guide fixe. Toute autre tâche : `undefined`.
 */
export function taskGuideLink(
  taskId: string,
  now: number,
  windows: SeasonWindows,
  singularityGuides: Record<string, TrackerGuideLink>,
  fixedGuides: Record<string, TrackerGuideLink> = {},
): TrackerGuideLink | undefined {
  if (taskId === 'world-boss' || taskId === 'joint-challenge' || taskId === 'guild-raid')
    return liveWindow(windows, taskId, now)?.guide;
  if (taskId === 'dimensional-singularity') {
    const boss = singularityStateAt(new Date(now)).today?.monsters[0];
    return boss ? singularityGuides[boss] : undefined;
  }
  return fixedGuides[taskId];
}

/**
 * Fiche du boss EN COURS d'une tâche, choisie comme `taskGuideLink` par
 * l'horloge du client : World Boss, Joint Challenge et guild raid → la fiche de
 * la fenêtre ouverte (aucune hors fenêtre, même si un réglage manuel force la
 * tâche) ; Singularity → le boss du jour et l'EX Buff que le jeu lui applique (aucune
 * fiche un jour de récompense, aucun buff si la donnée n'en porte pas).
 */
export function taskBossCard(
  taskId: string,
  now: number,
  windows: SeasonWindows,
  singularityBosses: Record<string, TrackerBossCard> = {},
  singularityExBuffs: Record<string, TrackerExBuff> = {},
): { card: TrackerBossCard; exBuff?: TrackerExBuff } | undefined {
  if (taskId === 'world-boss' || taskId === 'joint-challenge' || taskId === 'guild-raid') {
    const card = liveWindow(windows, taskId, now)?.boss;
    return card ? { card } : undefined;
  }
  if (taskId === 'dimensional-singularity') {
    const today = singularityStateAt(new Date(now)).today;
    const card = today ? singularityBosses[today.monsters[0]] : undefined;
    if (!card) return undefined;
    // L'EX que le jeu applique (celui du donjon), à défaut celui du créneau de la table.
    const exId = today?.effectiveExBuff ?? today?.exBuff;
    const exBuff = exId ? singularityExBuffs[exId] : undefined;
    return exBuff ? { card, exBuff } : { card };
  }
  return undefined;
}

/**
 * Ids activés et RÉELLEMENT disponibles maintenant (filtres calendaires).
 *
 * AUTO-DÉTECTION (`autoSeasonalTasks`, par défaut) : les trois contenus
 * saisonniers — joint challenge, guild raid, world boss — ne suivent plus la
 * case cochée mais le CALENDRIER DU JEU. Ils tournent par fenêtres d'environ
 * une semaine toutes les quelques semaines ; les cocher et décocher à la main à
 * chaque saison était le seul entretien récurrent de l'outil.
 *
 * Le réglage manuel reste possible (bascule coupée) : les tables ne portent que
 * les saisons du patch courant, donc un contenu annoncé mais pas encore livré
 * en donnée n'est détectable par personne.
 */
export function activeTaskIds(
  type: TaskType,
  settings: UserSettings,
  now: number,
  windows: SeasonWindows = {},
): string[] {
  const auto = settings.autoSeasonalTasks;
  const enabled = settings.enabledTasks[type];
  // En auto, une saisonnière entre par le calendrier même si sa case est
  // décochée — on repart donc de l'ordre des DÉFINITIONS, pas de la liste
  // stockée (qui ne contient que les cochées).
  const candidates = auto ? Object.keys(TASK_DEFINITIONS[type]) : enabled;

  return candidates.filter((id) => {
    if (isSeasonalTask(id)) {
      if (auto) return isSeasonLive(windows, id, now);
      return enabled.includes(id);
    }
    if (auto && !enabled.includes(id)) return false;
    if (id === 'elemental-tower' && settings.hasCompletedElementalTower) return false;
    // Le pack Veronica réclame la stamina des pubs tout seul : plus rien à cocher.
    if (id === 'ad-stamina' && settings.hasVeronicaPremiumPack) return false;
    // Le doppelganger ne sert qu'à monter les héros réguliers en 6★.
    if (id === 'defeat-doppelganger' && settings.hasAllRegularHeroesSixStar) return false;
    if (id === 'dimensional-singularity' && !isDimensionalSingularityActive(now)) return false;
    return true;
  });
}

/* ------------------------------------------------------------------------ */
/* Synchro réglages ⇄ progression, resets                                    */
/* ------------------------------------------------------------------------ */

/**
 * Achats notés sous l'ancienne clé d'une tâche déplacée (`MOVED_TASKS`), s'ils
 * datent du cycle en cours de la nouvelle, comptés dans la nouvelle unité.
 */
function movedProgress(progress: UserProgress, id: string, now: number): TaskProgress | undefined {
  const moved = MOVED_TASKS[id];
  const prev = moved && progress[moved.from.type][moved.from.id];
  if (!prev || prev.lastUpdated < cycleStart(moved.type, now)) return undefined;
  return { ...prev, count: prev.count * (moved.per ?? 1) };
}

/**
 * Reconstruit chaque liste à partir des ids actifs (ordre des définitions) :
 * tâches désactivées écartées, nouvelles ajoutées à zéro, counts re-bornés au
 * max effectif (un pack désactivé fait retomber le surplus).
 */
export function syncProgressWithSettings(
  progress: UserProgress,
  settings: UserSettings,
  now: number,
  windows: SeasonWindows = {},
): UserProgress {
  const next = { ...progress };
  for (const type of TASK_TYPES) {
    const list: Record<string, TaskProgress> = {};
    for (const id of activeTaskIds(type, settings, now, windows)) {
      const prev = progress[type][id] ?? movedProgress(progress, id, now);
      const max = getTaskMaxCount(id, type, settings);
      list[id] = prev
        ? { count: Math.min(prev.count, max), lastUpdated: prev.lastUpdated }
        : { count: 0, lastUpdated: now };
    }
    next[type] = list;
  }
  return next;
}

/** 00:00 UTC du jour du timestamp (l'époque Unix tombe à 00:00 UTC). */
function startOfUtcDay(ts: number): number {
  return ts - (ts % DAY_MS);
}

/** Lundi 00:00 UTC de la semaine du timestamp. */
function startOfUtcWeek(ts: number): number {
  const day = new Date(ts).getUTCDay();
  return startOfUtcDay(ts) - ((day - 1 + 7) % 7) * DAY_MS;
}

/** 1er du mois, 00:00 UTC. */
function startOfUtcMonth(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

/** Début du cycle (jour, semaine, mois) qui contient `ts`. */
export function cycleStart(type: TaskType, ts: number): number {
  if (type === 'daily') return startOfUtcDay(ts);
  return type === 'weekly' ? startOfUtcWeek(ts) : startOfUtcMonth(ts);
}

/** Applique les resets dus depuis la dernière visite (quotidien/hebdo/mensuel). */
export function checkAndResetProgress(progress: UserProgress, now: number): UserProgress {
  let next = progress;

  if (progress.lastDailyReset < startOfUtcDay(now)) {
    const daily = Object.fromEntries(
      Object.entries(next.daily).map(([id, task]) => [id, { ...task, count: 0 }]),
    );
    next = { ...next, daily, lastDailyReset: now };
  }

  if (progress.lastWeeklyReset < startOfUtcWeek(now)) {
    const weekly = Object.fromEntries(
      Object.entries(next.weekly).map(([id, task]) => [id, { ...task, count: 0 }]),
    );
    next = { ...next, weekly, lastWeeklyReset: now };
  }

  if (progress.lastMonthlyReset < startOfUtcMonth(now)) {
    const monthly = Object.fromEntries(
      Object.entries(next.monthly).map(([id, task]) => [id, { ...task, count: 0 }]),
    );
    next = { ...next, monthly, lastMonthlyReset: now };
  }

  return next;
}

/**
 * Vue à jour de la progression : synchro avec les réglages puis resets dus.
 * Idempotente à `now` figé — le client compare au stocké pour ré-écrire.
 */
export function reconcileProgress(
  progress: UserProgress,
  settings: UserSettings,
  now: number,
  windows: SeasonWindows = {},
): UserProgress {
  return checkAndResetProgress(syncProgressWithSettings(progress, settings, now, windows), now);
}

export function getNextReset(type: TaskType, now: number): number {
  if (type === 'daily') return startOfUtcDay(now) + DAY_MS;
  if (type === 'weekly') return startOfUtcWeek(now) + 7 * DAY_MS;
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/* ------------------------------------------------------------------------ */
/* Tour céleste very hard : déblocage progressif                             */
/* ------------------------------------------------------------------------ */

export const VHT_PHASE_LABELS = ['1-5', '6-10', '11-15', '16-20'];

/**
 * Jours du mois où s'ouvre chaque phase (`DungeonPVEGroupTemplet.OpenDayOfMonth`,
 * recopié à la main ; `tracker.test.ts` le garde contre `towers.json`).
 */
export const VHT_UNLOCK_DAYS = [1, 8, 15, 22];

/** Phases débloquées selon le jour du mois : 1er/8/15/22 → 1/2/3/4. */
export function getVHTUnlockedPhase(now: number): number {
  const dayOfMonth = new Date(now).getUTCDate();
  return Math.max(1, VHT_UNLOCK_DAYS.filter((day) => dayOfMonth >= day).length);
}

export function getNextVHTUnlockTime(now: number): number | null {
  const phase = getVHTUnlockedPhase(now);
  if (phase >= VHT_UNLOCK_DAYS.length) return null;
  const unlockDay = VHT_UNLOCK_DAYS[phase];
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), unlockDay);
}

/* ------------------------------------------------------------------------ */
/* Fabrication précise (30 jours glissants)                                  */
/* ------------------------------------------------------------------------ */

export function isPreciseCraftAvailable(progress: UserProgress, now: number): boolean {
  const { completedAt } = progress.preciseCraft;
  return completedAt === null || now >= completedAt + PRECISE_CRAFT_COOLDOWN_MS;
}

export function getNextPreciseCraftTime(progress: UserProgress, now: number): number | null {
  const { completedAt } = progress.preciseCraft;
  if (completedAt === null) return null;
  const nextAvailable = completedAt + PRECISE_CRAFT_COOLDOWN_MS;
  return now >= nextAvailable ? null : nextAvailable;
}

export function withPreciseCraftToggled(progress: UserProgress, now: number): UserProgress {
  return {
    ...progress,
    // Selon la DISPONIBILITÉ : passé le délai, la date reste enregistrée et le
    // premier clic l'effaçait au lieu de lancer un nouveau délai.
    preciseCraft: { completedAt: isPreciseCraftAvailable(progress, now) ? now : null },
  };
}

/** Cale le timer sur « disponible dans N jours » (saisie manuelle). */
export function withPreciseCraftDays(
  progress: UserProgress,
  daysRemaining: number,
  now: number,
): UserProgress {
  const completedAt =
    daysRemaining <= 0 ? null : now + daysRemaining * DAY_MS - PRECISE_CRAFT_COOLDOWN_MS;
  return { ...progress, preciseCraft: { completedAt } };
}

/* ------------------------------------------------------------------------ */
/* Mutations de progression                                                  */
/* ------------------------------------------------------------------------ */

export function withTaskCount(
  progress: UserProgress,
  type: TaskType,
  taskId: string,
  count: number,
  settings: UserSettings,
  now: number,
): UserProgress {
  if (!progress[type][taskId]) return progress;
  const max = getTaskMaxCount(taskId, type, settings);
  const clamped = Math.max(0, Math.min(count, max));
  return {
    ...progress,
    [type]: { ...progress[type], [taskId]: { count: clamped, lastUpdated: now } },
  };
}

/** Bascule groupée : tout compléter, ou tout remettre à zéro si tout l'est. */
function withIdsToggled(
  progress: UserProgress,
  type: TaskType,
  ids: string[],
  settings: UserSettings,
  now: number,
): UserProgress {
  const present = ids.filter((id) => progress[type][id]);
  if (present.length === 0) return progress;
  const allCompleted = present.every((id) =>
    isTaskCompleted(progress[type][id], getTaskMaxCount(id, type, settings)),
  );
  const list = { ...progress[type] };
  for (const id of present) {
    list[id] = {
      count: allCompleted ? 0 : getTaskMaxCount(id, type, settings),
      lastUpdated: now,
    };
  }
  return { ...progress, [type]: list };
}

/** Contenus sweepables du daily (bouton « tout balayer »). */
export function withSweepToggled(
  progress: UserProgress,
  settings: UserSettings,
  now: number,
): UserProgress {
  return withIdsToggled(progress, 'daily', SWEEPABLE_TASK_IDS, settings, now);
}

/** Toutes les entrées boutique (ou atelier) d'un cycle, d'un coup. */
export function withCategoryToggled(
  progress: UserProgress,
  type: TaskType,
  category: 'shop' | 'craft',
  settings: UserSettings,
  now: number,
): UserProgress {
  const ids = Object.values(TASK_DEFINITIONS[type])
    .filter((def) => def.category === category)
    .map((def) => def.id);
  return withIdsToggled(progress, type, ids, settings, now);
}

/* ------------------------------------------------------------------------ */
/* Statistiques, affichage                                                   */
/* ------------------------------------------------------------------------ */

export interface CycleStats {
  completed: number;
  total: number;
  percent: number;
}

/** Complétion par cycle — la fabrication précise compte dans le mensuel. */
export function getStats(
  progress: UserProgress,
  settings: UserSettings,
  now: number,
): Record<TaskType, CycleStats> {
  const stats = {} as Record<TaskType, CycleStats>;
  for (const type of TASK_TYPES) {
    let completed = Object.entries(progress[type]).filter(([id, task]) =>
      isTaskCompleted(task, getTaskMaxCount(id, type, settings)),
    ).length;
    let total = Object.keys(progress[type]).length;
    // Precise Craft masqué : hors du compte, comme de l'écran.
    if (type === 'monthly' && settings.showPreciseCraft) {
      completed += isPreciseCraftAvailable(progress, now) ? 0 : 1;
      total += 1;
    }
    stats[type] = {
      completed,
      total,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
  }
  return stats;
}

/* ------------------------------------------------------------------------ */
/* Storage : specs courants + interprétation de l'ancien schéma              */
/* ------------------------------------------------------------------------ */

/**
 * Interprète une progression de provenance quelconque — ancien schéma
 * (`outerplane:progress` : tâches `{completed, count?, maxCount?}`) ou export
 * ou courant — vers le schéma courant. `undefined` si la forme n'est pas plausible.
 */
export function coerceProgress(data: unknown): UserProgress | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as {
    daily?: unknown;
    weekly?: unknown;
    monthly?: unknown;
    preciseCraft?: { completedAt?: unknown };
    lastDailyReset?: unknown;
    lastWeeklyReset?: unknown;
    lastMonthlyReset?: unknown;
  };
  if (!d.daily || typeof d.daily !== 'object' || !d.weekly || typeof d.weekly !== 'object')
    return undefined;

  const tasks = (rec: unknown): Record<string, TaskProgress> => {
    const out: Record<string, TaskProgress> = {};
    if (!rec || typeof rec !== 'object') return out;
    for (const [id, t] of Object.entries(
      rec as Record<
        string,
        { completed?: unknown; count?: unknown; maxCount?: unknown; lastUpdated?: unknown }
      >,
    )) {
      if (!t || typeof t !== 'object') continue;
      const stored = typeof t.count === 'number' ? Math.max(0, t.count) : 0;
      // « case cochée » sans count (vieux schéma) : préserver la complétion.
      const count =
        t.completed === true
          ? Math.max(stored, typeof t.maxCount === 'number' ? t.maxCount : 1)
          : stored;
      out[id] = { count, lastUpdated: typeof t.lastUpdated === 'number' ? t.lastUpdated : 0 };
    }
    return out;
  };
  const ts = (v: unknown): number => (typeof v === 'number' ? v : 0);

  return {
    daily: tasks(d.daily),
    weekly: tasks(d.weekly),
    monthly: tasks(d.monthly),
    preciseCraft: {
      completedAt:
        typeof d.preciseCraft?.completedAt === 'number' ? d.preciseCraft.completedAt : null,
    },
    lastDailyReset: ts(d.lastDailyReset),
    lastWeeklyReset: ts(d.lastWeeklyReset),
    lastMonthlyReset: ts(d.lastMonthlyReset),
  };
}

/** Progression vierge — `reconcileProgress` peuple les listes au premier rendu. */
export const EMPTY_PROGRESS: UserProgress = {
  daily: {},
  weekly: {},
  monthly: {},
  preciseCraft: { completedAt: null },
  lastDailyReset: 0,
  lastWeeklyReset: 0,
  lastMonthlyReset: 0,
};

export const PROGRESS_SPEC: StoreSpec<UserProgress> = {
  key: 'outerpedia:progress-tracker',
  version: 1,
  fallback: EMPTY_PROGRESS,
  legacyKeys: ['outerplane:progress'],
  fromLegacy: coerceProgress,
};

export const SETTINGS_SPEC: StoreSpec<UserSettings> = {
  key: 'outerpedia:progress-tracker:settings',
  version: 1,
  fallback: createDefaultSettings(),
  legacyKeys: ['outerplane:settings'],
  fromLegacy: (data) => (data && typeof data === 'object' ? normalizeSettings(data) : undefined),
};

/* ------------------------------------------------------------------------ */
/* Export / import                                                           */
/* ------------------------------------------------------------------------ */

export function exportState(progress: UserProgress, settings: UserSettings): string {
  return JSON.stringify({ progress, settings }, null, 2);
}

/**
 * Lit un export courant (`{progress, settings}`) ou un export hérité
 * (progression brute). `null` si illisible ; `settings` absent d'un export hérité.
 */
export function importState(
  raw: string,
): { progress: UserProgress; settings: UserSettings | null } | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (data && typeof data === 'object' && 'progress' in data) {
    const d = data as { progress: unknown; settings?: unknown };
    const progress = coerceProgress(d.progress);
    if (!progress) return null;
    return {
      progress,
      settings: d.settings && typeof d.settings === 'object' ? normalizeSettings(d.settings) : null,
    };
  }
  const progress = coerceProgress(data);
  return progress ? { progress, settings: null } : null;
}
