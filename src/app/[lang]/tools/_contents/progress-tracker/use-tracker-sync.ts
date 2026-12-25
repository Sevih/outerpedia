'use client';

/**
 * Lecture périodique de la synchronisation. Sans clé enregistrée, ce hook ne
 * fait AUCUN appel : rien ne change pour les visiteurs.
 */
import { useEffect, useRef, useState } from 'react';
import { useStoredState } from '@/lib/client-storage';
import { SYNC_PATH, SYNC_SPEC, coerceSyncState, type SyncApplied, type SyncState } from './sync';

const POLL_MS = 60_000;
const TIMEOUT_MS = 10_000;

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
    const stop = new AbortController();
    let busy = false;
    const pull = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const res = await fetch(SYNC_PATH, {
          headers: { Authorization: `Bearer ${key}` },
          cache: 'no-store',
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { cycles?: object; settings?: unknown };
        if (stop.signal.aborted) return;
        const applied = latest.current.onReceive(
          coerceSyncState({ ...body.cycles, settings: body.settings }),
          latest.current.applied,
        );
        if (applied) setClient((prev) => ({ ...prev, applied }));
        setStatus({ ok: true, at: Date.now() });
      } catch {
        if (!stop.signal.aborted) setStatus({ ok: false });
      } finally {
        busy = false;
      }
    };
    void pull();
    const id = setInterval(() => void pull(), POLL_MS);
    const onVisible = () => void pull();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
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
