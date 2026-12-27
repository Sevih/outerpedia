'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { cn } from '@/lib/cn';

/**
 * Vignette cliquable → image plein écran (portée telle quelle, tokens actuels).
 * La brique des screenshots éditoriaux de guides (roadmap, schémas…) :
 * la miniature reste compacte dans l'article, le plein écran rend le
 * texte des captures lisible. Échap ou clic hors image pour fermer.
 */
export function ImageLightbox({
  src,
  alt,
  caption,
  className,
  thumbnailClassName,
  strings,
}: {
  src: string;
  alt: string;
  caption?: string;
  /** Classes du conteneur figure. */
  className?: string;
  /** Classes de la miniature (défaut : max-h-48 w-auto). */
  thumbnailClassName?: string;
  /** Libellés a11y localisés — `zoom` : gabarit `{alt}`. Défauts EN. */
  strings?: { zoom?: string; close?: string };
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Focus qui entre (bouton Fermer), boucle, et revient à la vignette ; Échap.
  useDialogFocus(dialogRef, { active: open, onEscape: close });

  // Verrou du scroll de fond tant que la lightbox est ouverte.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <figure className={cn('flex flex-col items-center gap-2', className)}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="focus-visible:outline-ring cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
          aria-label={(strings?.zoom ?? 'Zoom: {alt}').replace('{alt}', alt)}
        >
          <img
            src={src}
            alt={alt}
            className={cn(
              'rounded-lg transition-opacity hover:opacity-80',
              thumbnailClassName ?? 'max-h-48 w-auto',
            )}
            loading="lazy"
          />
        </button>
        {caption && (
          <figcaption className="text-content-muted text-center text-xs">{caption}</figcaption>
        )}
      </figure>

      {open && (
        <div
          ref={dialogRef}
          className="bg-surface-sunken/80 fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label={alt}
        >
          <div className="relative max-h-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={close}
              className="bg-surface-overlay text-content-strong hover:bg-surface-raised absolute -top-3 -right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full transition"
              aria-label={strings?.close ?? 'Close'}
            >
              ✕
            </button>
            <img
              src={src}
              alt={alt}
              className="max-h-[90vh] max-w-full rounded-lg object-contain"
            />
            {caption && <p className="text-content mt-2 text-center text-sm">{caption}</p>}
          </div>
        </div>
      )}
    </>
  );
}
