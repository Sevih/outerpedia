'use client';

/**
 * Cibles du calculateur (`/api/damage-targets/:lang`, 3,4 Mo), demandées à la
 * première ouverture du sélecteur, ou dès qu'un scénario (lien `?z=`, harnais)
 * en désigne une. Un échec ne se mémorise pas : `loadTargets` réessaie.
 */
import { useCallback, useRef, useState } from 'react';
import type { Lang } from '@/lib/i18n/config';
import type { DcTargetTables } from './contracts';

const EMPTY: DcTargetTables = {
  targets: [],
  rankOptions: [],
  exBuffLabels: {},
  geas: {},
  drawnBuffs: [],
};

export function useTargetTables(lang: Lang) {
  const [tables, setTables] = useState<DcTargetTables | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const loadTargets = useCallback(() => {
    if (pending.current) return;
    pending.current = true;
    const v = process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev';
    void fetch(`/api/damage-targets/${lang}?v=${v}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<DcTargetTables>;
      })
      // Chargées : `pending` reste vrai, plus aucune requête.
      .then(setTables, () => {
        pending.current = false;
        setFailed(true);
      });
  }, [lang]);
  const retryTargets = useCallback(() => {
    setFailed(false);
    loadTargets();
  }, [loadTargets]);
  return {
    ...(tables ?? EMPTY),
    targetsReady: tables !== null,
    targetsFailed: failed,
    loadTargets,
    retryTargets,
  };
}
