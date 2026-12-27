'use client';

/**
 * Lecture périodique de la synchronisation. Sans clé enregistrée, ce hook ne
 * fait AUCUN appel : rien ne change pour les visiteurs.
 */
import { useEffect, useRef, useState } from 'react';
import { useStoredState } from '@/lib/client-storage';
import {
  SYNC_PATH,
  SYNC_SPEC,
  SYNC_VERSION,
  coerceSyncState,
  lastGameState,
  markPreferences,
  preferencesStep,
  type SharedSettings,
  type SyncApplied,
  type SyncState,
} from './sync';
import { LATE_TASK_IDS } from './tasks';

const POLL_MS = 10_000;
/** Sous l'intervalle : une lecture sans réponse ne fait pas sauter la suivante. */
const TIMEOUT_MS = 8_000;
/** Des cases changées à la suite partent en un seul dépôt. */
const DEPOSIT_DELAY_MS = 1_000;

/** `gameAt` : dernier état reçu DU JEU, pas l'heure de notre lecture ; `refused` : clé refusée. */
export type SyncStatus =
  { ok: true; gameAt: number | null } | { ok: false; refused: boolean } | null;

export function useTrackerSync(
  ready: boolean,
  /** Reporte l'état reçu ; rend les valeurs appliquées, `null` si rien n'a changé. */
  onReceive: (received: SyncState, applied: SyncApplied) => SyncApplied | null,
  settings: SharedSettings,
  /** Reprend les préférences du serveur (navigateur jamais réglé). */
  onAdopt: (shared: SharedSettings) => void,
) {
  const [client, setClient, clientReady] = useStoredState(SYNC_SPEC);
  const [status, setStatus] = useState<SyncStatus>(null);
  const { key } = client;

  // La lecture en cours s'achève sur l'état du moment, pas sur celui du départ.
  const latest = useRef({ client, onReceive, settings, onAdopt });
  useEffect(() => {
    latest.current = { client, onReceive, settings, onAdopt };
  });
  /** Lecture à la demande ; `null` quand l'onglet est caché ou sans clé. */
  const pullNow = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!ready || !clientReady || !key) return;
    /** Lecture en cours ; l'annuler la rend muette, même si elle aboutit. */
    let current: AbortController | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    const pull = async () => {
      if (current) return;
      let refused = false;
      const own = (current = new AbortController());
      const call = (init?: RequestInit) =>
        fetch(SYNC_PATH, {
          ...init,
          headers: { ...init?.headers, Authorization: `Bearer ${key}` },
          cache: 'no-store',
          signal: AbortSignal.any([own.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
      try {
        const res = await call();
        // Trop de pages ouvertes : la limite se lève seule dans la minute, le
        // dernier état affiché reste.
        if (res.status === 429) return;
        // La route répond 404 à une clé qu'elle ne connaît pas.
        refused = res.status === 404;
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as {
          cycles?: object;
          settings?: unknown;
          preferences?: unknown;
        };
        if (own.signal.aborted) return;
        const received = coerceSyncState({
          ...body.cycles,
          settings: body.settings,
          preferences: body.preferences,
        });
        const { client, settings, onReceive, onAdopt } = latest.current;
        const applied = onReceive(received, client.applied);
        if (applied) setClient((prev) => ({ ...prev, applied }));

        const { prefs } = client;
        const step = preferencesStep(prefs, settings, received.preferences, Date.now());
        if (step?.adopt) {
          onAdopt(step.adopt);
          // Reportées sur la liste du serveur : les cases changées ne le seront pas deux fois.
          if (prefs?.fresh)
            setClient((prev) => ({
              ...prev,
              prefs: prev.prefs && { ...prev.prefs, fresh: false },
            }));
        }
        if (step?.send !== undefined) {
          const { enabledTasks, buysChaosRiftExtraEntry } = step.adopt ?? settings;
          const sent = await call({
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              version: SYNC_VERSION,
              ageMs: step.send,
              enabledTasks,
              buysChaosRiftExtraEntry,
              offeredTasks: LATE_TASK_IDS,
            }),
          });
          if (sent.status !== 429 && !sent.ok) throw new Error(String(sent.status));
          if (own.signal.aborted) return;
          // Un changement fait pendant l'envoi reste à déposer.
          if (sent.ok && prefs)
            setClient((prev) =>
              prev.prefs?.at === prefs.at
                ? { ...prev, prefs: { at: prefs.at, pending: false } }
                : prev,
            );
        }
        setStatus({ ok: true, gameAt: lastGameState(received) });
      } catch {
        if (!own.signal.aborted) setStatus({ ok: false, refused });
      } finally {
        if (current === own) current = null;
      }
    };
    const pause = () => {
      pullNow.current = null;
      clearInterval(timer);
      current?.abort();
      current = null;
    };
    /** Onglet caché : plus aucun appel. Au retour : lecture tout de suite. */
    const follow = () => {
      pause();
      if (document.hidden) return;
      pullNow.current = () => void pull();
      void pull();
      timer = setInterval(() => void pull(), POLL_MS);
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      pause();
      document.removeEventListener('visibilitychange', follow);
    };
  }, [ready, clientReady, key, setClient]);

  const changedAt = client.prefs?.pending ? client.prefs.at : null;
  useEffect(() => {
    if (changedAt === null) return;
    const id = setTimeout(() => pullNow.current?.(), DEPOSIT_DELAY_MS);
    return () => clearTimeout(id);
  }, [changedAt]);

  return {
    /** Préférences changées À LA MAIN depuis `before` : à déposer. Sans clé, rien n'est noté. */
    markChanged: (before: SharedSettings) => {
      if (!key) return;
      const now = Date.now();
      setClient((prev) => ({ ...prev, prefs: markPreferences(prev.prefs, before, now) }));
    },
    syncStatus: key ? status : null,
    /** Progression remplacée d'un coup (import) : le prochain état reçu se reporte en entier. */
    forgetApplied: () =>
      setClient((prev) => (Object.keys(prev.applied).length ? { ...prev, applied: {} } : prev)),
    /** Change ou retire la clé ; les valeurs déjà appliquées repartent de rien. */
    setSyncKey: (next: string | null) => {
      setStatus(null);
      setClient({ key: next, applied: {} });
    },
  };
}
