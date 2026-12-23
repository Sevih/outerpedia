'use client';

/**
 * Briques de l'outil public « Premium & Limited » (export d'UN perso pour
 * Shiraen) : le formulaire d'une REVIEW et le téléchargement JSON, ce dernier
 * partagé avec l'outil éditorial.
 *
 * Les notes se saisissent en ÉTOILES (impact 1-5 ; cibles reco = plage 3-6 +
 * Any + note libre) pour éviter les coquilles de saisie.
 *
 * Composants CONTRÔLÉS (état chez le parent). Types du store en `import type`
 * uniquement (le store touche `node:fs`, interdit côté client).
 *
 * ⚠ CE MODULE SHIPPE EN PROD (audit F2 ; il a vécu parmi les composants du
 * panneau admin jusqu'au 13/10, lot C14) : il part dans le bundle client des pages
 * `/contribute`. RÈGLE — rien ici ne doit importer un module qui porte un
 * secret ou dont la sûreté repose sur `IS_DEV`. C'est pour ça que
 * `translateReviews` en a été sortie (elle tirait `translate-actions` et ses
 * deux clés API ; elle est partie avec le panneau admin, lot C15). Le
 * garde-fou eslint applique la règle sur TOUT `components/contribute/` —
 * l'ajout d'un import de secret ici est BLOQUANT, pas seulement déconseillé.
 */
import type { InlineRefs } from '@/lib/admin/inline-refs';
import type { ReviewEntryData } from '@/lib/admin/general-guide-store';
import { InlineTextField } from '@/components/contribute/InlineTextField';
import { CharacterPicker, type CharOption } from '@/components/contribute/CharacterPicker';
import { LANGS } from '@/lib/i18n/config';
import { input } from '../_ui';
// Forme des reviews : module PUR, seule dédup possible avec le store serveur
// (qui tire `node:fs` et ne peut donc pas être importé depuis cette brique).
import { STARS, emptyReview } from '@/lib/admin/review-shape';
export { emptyReview };

/** Langues du SITE (5) — dérivées de la source de vérité i18n. */
export { LANGS };
export type L = (typeof LANGS)[number];
export type LText = { en?: string } & Record<string, string | undefined>;

/** Bucket d'une review (l'unité d'échange import/export est `ReviewContributionPayload`). */
export type Bucket = 'premium' | 'limited';

export const editLText = (cur: LText | undefined, val: string, lang: L): LText => {
  const next: LText = { ...(cur ?? { en: '' }) };
  if (val) next[lang] = val;
  else delete next[lang];
  if (next.en === undefined) next.en = '';
  return next;
};

/** Déclenche le téléchargement d'un objet en JSON (nom de fichier donné). */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* --- Widgets étoiles (anti-coquille) --- */

/** Note 1-5 en étoiles (re-cliquer l'étoile courante remet à vide). */
function ImpactStars({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number.parseInt(value, 10) || 0;
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          title={`${i}`}
          className="text-base leading-none"
          onClick={() => onChange(i === n ? '' : String(i))}
        >
          <span className={i <= n ? 'text-amber-400' : 'text-content-subtle'}>
            {i <= n ? '★' : '☆'}
          </span>
        </button>
      ))}
    </span>
  );
}

interface Reco {
  any: boolean;
  min?: number;
  max?: number;
  note: string;
}
/** « 4 to 5 » / « Any » / « 5 (support) 6 (dps) » → modèle éditable. */
function parseReco(s: string): Reco {
  const t = (s ?? '').trim();
  if (!t) return { any: false, note: '' };
  if (/^any$/i.test(t)) return { any: true, note: '' };
  const m = t.match(/^(\d)(?:\s*to\s*(\d))?\s*(.*)$/i);
  if (m) {
    const min = Number(m[1]);
    const max = m[2] ? Number(m[2]) : min;
    return { any: false, min, max, note: m[3].trim() };
  }
  return { any: false, note: t };
}
function formatReco(r: Reco): string {
  if (r.any) return 'Any';
  const base = r.min ? (r.min === r.max ? String(r.min) : `${r.min} to ${r.max}`) : '';
  return [base, r.note].filter(Boolean).join(' ').trim();
}

/** Cible reco : plage d'étoiles 3-6 + « Any » + note libre. */
function RecoTargetStars({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const r = parseReco(value);
  const set = (p: Partial<Reco>) => onChange(formatReco({ ...r, ...p }));
  const clickStar = (s: number) => {
    if (r.any || r.min === undefined) return set({ any: false, min: s, max: s });
    const min = r.min;
    const max = r.max ?? r.min;
    if (min === max) {
      if (s === min) return set({ min: undefined, max: undefined }); // clic sur l'unique → désélection
      return set({ min: Math.min(min, s), max: Math.max(max, s) }); // étend en plage
    }
    // Plage : clic sur une BORNE la retire (4-5 → clic 4 = 5 seul), clic dehors
    // étend, clic strictement dedans replie sur cette étoile.
    if (s < min) return set({ min: s });
    if (s > max) return set({ max: s });
    if (s === min) return set({ min: min + 1 });
    if (s === max) return set({ max: max - 1 });
    return set({ min: s, max: s });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex gap-0.5">
        {[3, 4, 5, 6].map((s) => {
          const on = !r.any && r.min !== undefined && s >= r.min && s <= (r.max ?? r.min);
          return (
            <button
              key={s}
              type="button"
              title={`${s}★`}
              className="flex flex-col items-center leading-none"
              onClick={() => clickStar(s)}
            >
              <span className={`text-base ${on ? 'text-amber-400' : 'text-content-subtle'}`}>
                {on ? '★' : '☆'}
              </span>
              <span className="text-content-subtle text-[9px]">{s}</span>
            </button>
          );
        })}
      </span>
      <button
        type="button"
        onClick={() => set({ any: !r.any, min: undefined, max: undefined })}
        className={`rounded border px-2 py-0.5 text-xs ${r.any ? 'border-accent text-accent' : 'border-line text-content-muted'}`}
      >
        Any
      </button>
      <input
        className={`${input} w-40`}
        placeholder="note (optional)"
        value={r.note}
        onChange={(e) => set({ note: e.target.value })}
      />
    </div>
  );
}

/* --- Formulaire d'UNE review (contrôlé) --- */

export function ReviewForm({
  entry,
  lang,
  refs,
  charOptions,
  charByName,
  heroMode = 'picker',
  onChange,
  onDelete,
}: {
  entry: ReviewEntryData;
  lang: L;
  refs: InlineRefs;
  charOptions: CharOption[];
  charByName: Map<string, CharOption>;
  /**
   * `picker` (admin) : sélecteur de perso. `auto` (public) : le perso est déjà
   * choisi hors du formulaire → nom en titre ; pour un perso `unreleased`
   * (absent de la data), champ texte libre (on peut corriger le nom saisi).
   */
  heroMode?: 'picker' | 'auto';
  onChange: (r: ReviewEntryData) => void;
  onDelete?: () => void;
}) {
  const c = charByName.get(entry.name);
  const set = (p: Partial<ReviewEntryData>) => onChange({ ...entry, ...p });
  const setImpact = (s: (typeof STARS)[number], side: 'pve' | 'pvp', val: string) =>
    set({ impact: { ...entry.impact, [s]: { ...entry.impact[s], [side]: val } } });

  return (
    <div className="card space-y-4 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-content-subtle mb-1 text-xs uppercase">Hero</p>
          {heroMode === 'picker' ? (
            <CharacterPicker
              options={charOptions}
              id={c?.id ?? ''}
              name={entry.name}
              onSelect={(sel) => set({ name: sel.name })}
            />
          ) : entry.unreleased ? (
            <div className="space-y-1">
              <input
                className={`${input} w-full max-w-xs`}
                value={entry.name}
                placeholder="Unreleased hero name…"
                onChange={(e) => set({ name: e.target.value })}
              />
              <span className="text-warn text-xs">Unreleased — not on the site yet.</span>
            </div>
          ) : (
            <span className="text-content-strong text-base font-semibold">{entry.name}</span>
          )}
        </div>
        {onDelete && (
          <button
            type="button"
            className="text-danger shrink-0 text-sm"
            title="Delete this review"
            onClick={onDelete}
          >
            ✕ delete
          </button>
        )}
      </div>

      <div>
        <p className="text-content-subtle mb-1 text-xs uppercase">Review ({lang})</p>
        <InlineTextField
          value={entry.review[lang] ?? ''}
          refs={refs}
          lang={lang}
          rows={5}
          layout="stacked"
          placeholder={lang === 'en' ? '' : (entry.review.en ?? '')}
          onChange={(val) => set({ review: editLText(entry.review, val, lang) as LText })}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="text-content-subtle mb-1 text-xs uppercase">Reco target PvE</p>
          <RecoTargetStars
            value={entry.recommendedPve}
            onChange={(v) => set({ recommendedPve: v })}
          />
        </div>
        <div>
          <p className="text-content-subtle mb-1 text-xs uppercase">Reco target PvP</p>
          <RecoTargetStars
            value={entry.recommendedPvp}
            onChange={(v) => set({ recommendedPvp: v })}
          />
        </div>
      </div>

      <div>
        <p className="text-content-subtle mb-2 text-xs uppercase">Impact per transcendence (1-5)</p>
        <table className="text-sm">
          <thead>
            <tr className="text-content-subtle text-xs">
              <th className="pr-3 text-left font-medium">★</th>
              <th className="px-3 text-left font-medium">PvE</th>
              <th className="px-3 text-left font-medium">PvP</th>
            </tr>
          </thead>
          <tbody>
            {STARS.map((s) => (
              <tr key={s}>
                <td className="text-content-strong pr-3 font-semibold">{s}★</td>
                <td className="px-3 py-1">
                  <ImpactStars
                    value={entry.impact[s].pve}
                    onChange={(v) => setImpact(s, 'pve', v)}
                  />
                </td>
                <td className="px-3 py-1">
                  <ImpactStars
                    value={entry.impact[s].pvp}
                    onChange={(v) => setImpact(s, 'pvp', v)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
