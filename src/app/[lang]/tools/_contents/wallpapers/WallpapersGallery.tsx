'use client';

import { useState, useMemo, useCallback, useEffect } from 'react';
import { Lightbox } from '@/components/ui/Modal';
import { wallpaperSrc, wallpaperDownload, reusesHeroArt } from '@/lib/wallpapers';
import { ARCHIVED } from './tabs';

/** Une entrée wallpaper (schéma de `data/generated/wallpapers.json`). */
export interface Wallpaper {
  f: string;
  w: number;
  h: number;
  /** Retiré du jeu, toujours servi (rétention de catalogue, cf. `promote`). */
  retired?: boolean;
  /** Catégorie d'ORIGINE d'une entrée d'un onglet dérivé, New ou Archivés (dossier de service). */
  cat?: string;
}
export type WallpapersData = Record<string, Wallpaper[]>;

interface CategoryTab {
  key: string;
  label: string;
  count: number;
}

export interface WallpaperStrings {
  description: string;
  download: string;
  disclaimer1: string;
  disclaimer2: string;
  contactLink: string;
  archivedNote: string;
  /** Libellés accessibles de la lightbox. */
  close: string;
  previous: string;
  next: string;
}

const HELPSHIFT_URL = 'https://outerplane.helpshift.com/hc/en/4-outerplane/';

/** Catégories en orientation PORTRAIT (grille + lightbox plus étroits). */
const PORTRAIT = new Set(['HeroFullArt', 'Cutin']);
/**
 * Catégories CARRÉES et petites (émoticônes de chat, 128×128) : grille plus
 * dense, tuiles carrées, image contenue sur le fond de la carte.
 */
const SQUARE = new Set(['Emotes']);

/**
 * Enregistre `url` sous `filename` via `fetch → blob → object URL` : l'attribut
 * `download` est ignoré en cross-origin, et le full-art perso n'est pas servi en
 * attachment (cf. `reusesHeroArt`). Repli : ouverture simple si le fetch échoue.
 */
async function downloadViaBlob(url: string, filename: string): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const objectUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.click();
    // Révocation différée : une révocation synchrone peut couper l'enregistrement
    // sous certains navigateurs.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    window.location.assign(url);
  }
}

/**
 * Galerie de wallpapers : onglets de catégorie, grille cliquable (badge de
 * résolution) et lightbox (navigation clavier + téléchargement). Porté tel quel
 * réhabillé sur nos tokens (accent ciel conservé, autorisé hors `guides/**`).
 */
export function WallpapersGallery({
  data,
  categories,
  strings,
}: {
  data: WallpapersData;
  categories: CategoryTab[];
  strings: WallpaperStrings;
}) {
  const [selected, setSelected] = useState(categories[0]?.key ?? '');
  const [lightbox, setLightbox] = useState<number | null>(null);

  const isPortrait = PORTRAIT.has(selected);
  const isSquare = SQUARE.has(selected);
  // Une entrée d'un onglet dérivé (New, Archivés) garde son dossier de service d'origine (`cat`) : c'est
  // lui qui fait l'URL et l'orientation, pas l'onglet.
  const items = useMemo(
    () =>
      (data[selected] ?? []).map((w) => {
        const cat = w.cat ?? selected;
        return {
          ...w,
          portrait: PORTRAIT.has(cat),
          square: SQUARE.has(cat),
          src: wallpaperSrc(cat, w.f),
          download: wallpaperDownload(cat, w.f),
          blobDownload: reusesHeroArt(cat, w.f),
        };
      }),
    [data, selected],
  );

  const close = useCallback(() => setLightbox(null), []);
  const nav = useCallback(
    (dir: 1 | -1) => setLightbox((i) => (i === null ? i : (i + dir + items.length) % items.length)),
    [items.length],
  );

  // La lightbox (`Lightbox`) tient Échap, le focus et le scroll de fond ; les
  // flèches du clavier restent ici, avec l'index.
  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') nav(-1);
      else if (e.key === 'ArrowRight') nav(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightbox, nav]);

  const current = lightbox !== null ? items[lightbox] : null;
  // Les fichiers n'ont pas de titre : l'onglet et le rang, plutôt que `T_CutIn_…`.
  const category = categories.find((c) => c.key === selected)?.label ?? '';
  const nameOf = (i: number) => `${category} ${i + 1}`;

  return (
    <div className="mx-auto max-w-7xl">
      {/* Disclaimer */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
        <InfoGlyph className="mt-0.5 size-5 shrink-0 text-amber-400" />
        <div className="flex-1 text-center text-sm text-amber-200/90">
          <p>{strings.disclaimer1}</p>
          <p className="mt-1">
            {strings.disclaimer2}{' '}
            <a
              href={HELPSHIFT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-300 underline hover:text-amber-200"
            >
              {strings.contactLink}
            </a>
          </p>
        </div>
      </div>

      <p className="text-content-muted mt-4 text-center text-sm">{strings.description}</p>
      {selected === ARCHIVED && (
        <p className="text-content-subtle mt-2 text-center text-xs">{strings.archivedNote}</p>
      )}

      {/* Onglets de catégorie */}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {categories.map((c) => {
          const active = c.key === selected;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSelected(c.key);
                setLightbox(null);
              }}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm transition ${
                active
                  ? 'border-sky-500/60 bg-sky-500/10 font-medium text-sky-300'
                  : 'border-line-subtle text-content-muted hover:text-content-strong'
              }`}
            >
              {c.label}
              <span
                className={`text-2xs font-mono tracking-wider ${active ? 'text-sky-300/70' : 'text-content-subtle'}`}
              >
                {c.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grille */}
      <div
        className={`mt-6 grid gap-3 sm:gap-4 ${
          isSquare
            ? 'grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10'
            : isPortrait
              ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
        }`}
      >
        {items.map((w, i) => (
          <button
            key={w.f}
            type="button"
            onClick={() => setLightbox(i)}
            className={`group border-line-subtle bg-surface-raised relative overflow-hidden rounded-lg border transition-all hover:scale-[1.02] hover:border-sky-500 ${
              w.square ? 'aspect-square' : w.portrait ? 'aspect-3/4' : 'aspect-video'
            }`}
          >
            <img
              src={w.src}
              alt={nameOf(i)}
              loading="lazy"
              className={`size-full ${w.portrait || w.square ? 'object-contain' : 'object-cover'}`}
            />
            <span className="bg-scrim/70 text-content text-2xs absolute right-1 bottom-1 rounded px-1.5 py-0.5 font-mono">
              {w.w}×{w.h}
            </span>
          </button>
        ))}
      </div>

      {/* Lightbox */}
      {current && (
        <Lightbox
          label={nameOf(lightbox!)}
          onClose={close}
          labels={strings}
          counter={`${lightbox! + 1} / ${items.length}`}
          onNavigate={items.length > 1 ? nav : undefined}
        >
          <img
            src={current.src}
            alt={nameOf(lightbox!)}
            width={current.w}
            height={current.h}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-[92vw] object-contain"
          />

          <div
            className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="bg-scrim/70 text-content-muted rounded-lg px-3 py-2 font-mono text-sm">
              {current.w} × {current.h}
            </span>
            <a
              href={current.download}
              download
              onClick={
                current.blobDownload
                  ? (e) => {
                      e.preventDefault();
                      void downloadViaBlob(current.download, `${current.f}.webp`);
                    }
                  : undefined
              }
              className="text-content inline-flex items-center gap-2 rounded-lg bg-sky-700 px-6 py-3 text-sm font-medium transition-colors hover:bg-sky-800"
            >
              <DownloadGlyph className="size-5" />
              {strings.download}
            </a>
          </div>
        </Lightbox>
      )}
    </div>
  );
}

/* --- Glyphes ---------------------------------------------------------------- */

function InfoGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}
function DownloadGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </svg>
  );
}
