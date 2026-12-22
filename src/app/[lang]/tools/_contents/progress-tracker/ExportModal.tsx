'use client';

/**
 * Modale export / import du Progress Tracker — extraite du composant principal
 * (découpage du 03/10/2026 — JSX déplacé tel quel ; l'état reste au parent,
 * via `useTrackerState`).
 */
import { Modal } from '@/components/ui/Modal';
import { useState } from 'react';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { exportState, type UserProgress, type UserSettings } from './tracker';
import type { TrackerLabels } from './contracts';
import { MODAL_PANEL } from './ui';

export function ExportModal({
  labels,
  view,
  settings,
  importData,
  setImportData,
  importError,
  setImportError,
  setShowExport,
  handleImport,
}: {
  labels: TrackerLabels;
  view: UserProgress;
  settings: UserSettings;
  importData: string;
  setImportData: (next: string) => void;
  importError: boolean;
  setImportError: (next: boolean) => void;
  setShowExport: (next: boolean) => void;
  handleImport: () => void;
}) {
  const { copy, copied } = useCopyToClipboard();
  // Copie refusée : le texte s'affiche, à copier à la main.
  const [manual, setManual] = useState<string | null>(null);
  return (
    <Modal
      label={labels.exportImport}
      className={`${MODAL_PANEL} max-w-md`}
      onClose={() => {
        setShowExport(false);
        setImportData('');
        setImportError(false);
      }}
    >
      <h3 className="mb-4 text-xl font-bold">{labels.exportImport}</h3>
      <div className="space-y-4">
        <div>
          <label className="mb-2 block text-sm font-medium">{labels.export}</label>
          <button
            onClick={() => {
              const text = exportState(view, settings);
              void copy(text).then((ok) => setManual(ok ? null : text));
            }}
            className="w-full rounded bg-blue-600 px-4 py-2 transition hover:bg-blue-700"
          >
            {copied ? labels.copied : labels.copyToClipboard}
          </button>
          <p className="sr-only" role="status">
            {copied ? labels.copied : ''}
          </p>
          <p className="text-content-muted mt-1 text-xs">{labels.exportDesc}</p>
          {manual !== null && (
            <div className="mt-2">
              <p role="alert" className="text-danger mb-1 text-sm">
                {labels.copyFailed}
              </p>
              <textarea
                readOnly
                value={manual}
                aria-label={labels.export}
                onFocus={(e) => e.target.select()}
                className="bg-surface-overlay h-24 w-full rounded px-3 py-2 font-mono text-sm"
              />
            </div>
          )}
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium">{labels.import}</label>
          <textarea
            aria-label={labels.import}
            value={importData}
            onChange={(e) => setImportData(e.target.value)}
            className="bg-surface-overlay h-32 w-full rounded px-3 py-2 font-mono text-sm"
            placeholder={labels.pasteHere}
          />
          {importError && (
            <p role="alert" className="text-danger mt-1 text-sm">
              {labels.importError}
            </p>
          )}
          <button
            onClick={handleImport}
            disabled={!importData.trim()}
            className="disabled:bg-surface-overlay mt-2 w-full rounded bg-green-600 px-4 py-2 transition hover:bg-green-700 disabled:cursor-not-allowed"
          >
            {labels.importButton}
          </button>
        </div>
      </div>
      <button
        onClick={() => {
          setShowExport(false);
          setImportData('');
          setImportError(false);
        }}
        className="bg-surface-overlay hover:bg-surface-overlay/70 mt-4 w-full rounded px-4 py-2 transition"
      >
        {labels.close}
      </button>
    </Modal>
  );
}
