'use client';

/**
 * État du Progress Tracker — extrait du composant principal (découpage du
 * 03/10/2026 — déplacement mécanique, logique inchangée). Le hook possède :
 *   - la progression et les réglages stockés (`useStoredState`), l'horloge
 *     `now` (tic de 60 s) et les deux vues qui en dérivent : `settings`
 *     (normalisés) et `view` (progression réconciliée) ;
 *   - l'état d'interface : onglet de cycle, onglet de réglages, modales
 *     ouvertes, saisie d'import ;
 *   - les gestes : `increment`, `adjust`, `toggle`, `toggleEnabled`, `handleImport`.
 * Le composant principal DESTRUCTURE le retour sous les MÊMES noms que les
 * anciens useState : le JSX n'a pas bougé.
 */
import { useEffect, useMemo, useState } from 'react';
import { useStoredState } from '@/lib/client-storage';
import {
  applySyncSettings,
  applySyncState,
  parseSyncCommand,
  sameShared,
  type SyncApplied,
  type SyncState,
} from './sync';
import { TASK_DEFINITIONS, type TaskType } from './tasks';
import {
  PROGRESS_SPEC,
  SETTINGS_SPEC,
  getTaskMaxCount,
  getVHTUnlockedPhase,
  importState,
  normalizeSettings,
  reconcileProgress,
  type SeasonWindows,
  type UserProgress,
  type UserSettings,
  withTaskCount,
} from './tracker';
import type { SettingsTab } from './contracts';
import { useTrackerSync } from './use-tracker-sync';

/** Anti double-tap (200 ms) — les lignes se cliquent en rafale sur mobile. */
let lastClick = 0;
function debounced(fn: () => void) {
  const t = Date.now();
  if (t - lastClick < 200) return;
  lastClick = t;
  fn();
}

export function useTrackerState(seasonWindows: SeasonWindows, importConfirm: string) {
  const [storedProgress, setProgress, progressReady] = useStoredState(PROGRESS_SPEC);
  const [storedSettings, setSettings, settingsReady] = useStoredState(SETTINGS_SPEC);
  // Valeur inutilisée tant que `ready` est faux → aucun mismatch d'hydratation.
  const [now, setNow] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<TaskType>('daily');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('display');
  const [showSettings, setShowSettings] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [importData, setImportData] = useState('');
  const [importError, setImportError] = useState(false);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, 60_000);
    // Le minuteur dort avec l'onglet : au retour, l'heure se relit tout de suite.
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Les réglages stockés peuvent précéder de nouvelles définitions : on
  // normalise à la lecture (permanents forcés, obsolètes écartés, ordre).
  const settings = useMemo(() => normalizeSettings(storedSettings), [storedSettings]);
  const view = useMemo(
    () => reconcileProgress(storedProgress, settings, now, seasonWindows),
    [storedProgress, settings, now, seasonWindows],
  );

  const ready = progressReady && settingsReady;

  const onReceive = (received: SyncState, applied: SyncApplied): SyncApplied | null => {
    const t = Date.now();
    const prefs = applySyncSettings(settings, received, applied);
    const current = reconcileProgress(storedProgress, prefs.settings, t, seasonWindows);
    const next = applySyncState(current, received, prefs.applied, prefs.settings, t);
    if (!prefs.changed && !next.changed) return next.applied === applied ? null : next.applied;
    if (prefs.changed) setSettings(prefs.settings);
    setNow(t);
    setProgress(next.progress);
    return next.applied;
  };
  const { syncStatus, setSyncKey, markChanged, forgetApplied } = useTrackerSync(
    ready,
    onReceive,
    settings,
    (shared) => setSettings((prev) => ({ ...normalizeSettings(prev), ...shared })),
  );

  /** Réglages changés à la main (fenêtre de réglages), et eux seuls. */
  const changeSettings = (next: UserSettings) => {
    setSettings(next);
    if (!sameShared(settings, normalizeSettings(next))) markChanged(settings);
  };

  /**
   * Écrit la progression à l'heure du GESTE, pas à celle du dernier tic : une
   * coche posée dans la minute qui suit minuit UTC était datée de la veille,
   * puis remise à zéro au tic suivant.
   */
  const applyNow = (mutate: (view: UserProgress, now: number) => UserProgress) =>
    debounced(() => {
      const t = Date.now();
      setNow(t);
      setProgress(mutate(reconcileProgress(storedProgress, settings, t, seasonWindows), t));
    });

  const increment = (taskId: string, type: TaskType) =>
    applyNow((view, now) => {
      const task = view[type][taskId];
      const def = TASK_DEFINITIONS[type][taskId];
      if (!task || !def) return view;
      if (def.hasProgressiveUnlock) {
        const phase = getVHTUnlockedPhase(now);
        const target = task.count >= phase ? 0 : Math.min(task.count + 1, phase);
        return withTaskCount(view, type, taskId, target, settings, now);
      }
      const max = getTaskMaxCount(taskId, type, settings);
      return withTaskCount(
        view,
        type,
        taskId,
        task.count >= max ? 0 : task.count + 1,
        settings,
        now,
      );
    });

  /** Boutons ±10 : le compte bouge de `delta`, borné entre 0 et le maximum. */
  const adjust = (taskId: string, type: TaskType, delta: number) =>
    applyNow((view, now) => {
      const task = view[type][taskId];
      if (!task) return view;
      return withTaskCount(view, type, taskId, task.count + delta, settings, now);
    });

  const toggle = (taskId: string, type: TaskType) =>
    applyNow((view, now) => {
      const task = view[type][taskId];
      const def = TASK_DEFINITIONS[type][taskId];
      if (!task || !def) return view;
      if (def.hasProgressiveUnlock) {
        const phase = getVHTUnlockedPhase(now);
        return withTaskCount(view, type, taskId, task.count >= phase ? 0 : phase, settings, now);
      }
      const max = getTaskMaxCount(taskId, type, settings);
      return withTaskCount(view, type, taskId, task.count >= max ? 0 : max, settings, now);
    });

  const toggleEnabled = (taskId: string, type: TaskType) => {
    const list = settings.enabledTasks[type];
    changeSettings({
      ...settings,
      enabledTasks: {
        ...settings.enabledTasks,
        [type]: list.includes(taskId) ? list.filter((id) => id !== taskId) : [...list, taskId],
      },
    });
  };

  const handleImport = () => {
    const command = parseSyncCommand(importData);
    if (command) {
      if (command === 'invalid') {
        setImportError(true);
        return;
      }
      setSyncKey(command.key);
      setImportData('');
      setImportError(false);
      setShowExport(false);
      return;
    }
    const imported = importState(importData);
    if (!imported) {
      setImportError(true);
      return;
    }
    if (!window.confirm(importConfirm)) return;
    setProgress(imported.progress);
    if (imported.settings) setSettings(imported.settings);
    forgetApplied();
    setImportData('');
    setImportError(false);
    setShowExport(false);
  };

  return {
    setProgress,
    setSettings: changeSettings,
    now,
    activeTab,
    setActiveTab,
    settingsTab,
    setSettingsTab,
    showSettings,
    setShowSettings,
    showExport,
    setShowExport,
    importData,
    setImportData,
    importError,
    setImportError,
    settings,
    view,
    ready,
    applyNow,
    increment,
    adjust,
    toggle,
    toggleEnabled,
    handleImport,
    syncStatus,
  };
}
