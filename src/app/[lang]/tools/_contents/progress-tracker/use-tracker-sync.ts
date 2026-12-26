'use client';

/**
 * Lecture périodique de la synchronisation. Sans clé enregistrée, ce hook ne
 * fait AUCUN appel : rien ne change pour les visiteurs.
 */
import { useEffect, useRef, useState } from 'react';
import { useStoredState } from '@/lib/client-storage';
import { SYNC_PATH, SYNC_SPEC, coerceSyncState, type SyncApplied, type SyncState } from './sync';

const POLL_MS = 10_000;
/** Sous l'intervalle : une lecture sans réponse ne fait pas sauter la suivante. */
const TIMEOUT_MS = 8_000;

export type SyncStatus = { ok: true; at: number } | { ok: false } | null;

export function useTrackerSync(
  ready: boolean,
  /** Reporte l'état reçu ; rend les valeurs appliquées, `null` si rien n'a changé. */
  onReceive: (received: SyncState, applied: SyncApplied) => SyncApplied | null,
) {
  const [client, setClient, clientReady] = useStoredState(SYNC_SPEC);
  const [status, setStatus] = useState<SyncStatus>(null);
  const { key } = client;

  // La lecture en cours s'achève sur l'état du moment, pas sur celui du départ.
  const latest = useRef({ applied: client.applied, onReceive });
  useEffect(() => {
    latest.current = { applied: client.applied, onReceive };
  });

  useEffect(() => {
    if (!ready || !clientReady || !key) return;
    /** Lecture en cours ; l'annuler la rend muette, même si elle aboutit. */
    let current: AbortController | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    const pull = async () => {
      if (current) return;
      const own = (current = new AbortController());
      try {
        const res = await fetch(SYNC_PATH, {
          headers: { Authorization: `Bearer ${key}` },
          cache: 'no-store',
          signal: AbortSignal.any([own.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        // Trop de pages ouvertes : la limite se lève seule dans la minute, le
        // dernier état affiché reste.
        if (res.status === 429) return;
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { cycles?: object; settings?: unknown };
        if (own.signal.aborted) return;
        const applied = latest.current.onReceive(
          coerceSyncState({ ...body.cycles, settings: body.settings }),
          latest.current.applied,
        );
        if (applied) setClient((prev) => ({ ...prev, applied }));
        setStatus({ ok: true, at: Date.now() });
      } catch {
        if (!own.signal.aborted) setStatus({ ok: false });
      } finally {
        if (current === own) current = null;
      }
    };
    const pause = () => {
      clearInterval(timer);
      current?.abort();
      current = null;
    };
    /** Onglet caché : plus aucun appel. Au retour : lecture tout de suite. */
    const follow = () => {
      pause();
      if (document.hidden) return;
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

  return {
    syncStatus: key ? status : null,
    /** Change ou retire la clé ; les valeurs déjà appliquées repartent de rien. */
    setSyncKey: (next: string | null) => {
      setStatus(null);
      setClient({ key: next, applied: {} });
    },
  };
}
