'use client';

import * as HoverCard from '@radix-ui/react-hover-card';
import { useEffect, useId, useRef, useState } from 'react';
import { GameText } from '@/components/ui/GameText';

/** La Regional Resonance d'un stage Very Hard, préparée côté serveur (textes du jeu). */
export interface StageResonance {
  /** Icône du jeu (`CM_Story_Icon_Resonance`). */
  icon: string;
  /** « Regional Resonance ». */
  title: string;
  /** Nom de la région. */
  area: string;
  /** Effets de la région, texte du jeu (balises `<color>` comprises). */
  lines: string[];
}

/**
 * L'icône de Regional Resonance du coin haut gauche d'une carte Very Hard, et sa
 * bulle (sevih, 11/12 14:16 : « regional resonance en hover de l'icone »).
 *
 * Survol et focus clavier : Radix (HoverCard.Trigger ouvre au focus et ferme au
 * blur, R-038). Tap : `touchend` bascule la bulle et s'annule, donc ni focus ni
 * clic synthétisé derrière lui, sauf si le doigt a bougé (défilement, R-043) ;
 * un tap ailleurs la ferme. Le clic (souris,
 * Entrée, Espace) ne fait qu'OUVRIR : un navigateur qui enverrait quand même
 * focus puis clic au même geste laisse la bulle ouverte au lieu de la refermer
 * (R-037). La bulle vit dans un portal : elle n'est pas coupée par le cadre de
 * la carte et Radix la garde dans l'écran.
 */
export function ResonanceIcon({
  resonance,
  className,
}: {
  resonance: StageResonance;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: TouchEvent) => {
      if (!triggerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('touchstart', close);
    return () => document.removeEventListener('touchstart', close);
  }, [open]);

  const label = `${resonance.title} — ${resonance.area}`;
  return (
    <HoverCard.Root openDelay={0} closeDelay={0} open={open} onOpenChange={setOpen}>
      <HoverCard.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-describedby={open ? id : undefined}
          onTouchStart={() => {
            moved.current = false;
          }}
          onTouchMove={() => {
            moved.current = true;
          }}
          onTouchEnd={(e) => {
            // Un défilement parti de l'icône finit aussi ici : pas un tap (R-043).
            if (moved.current) return;
            e.preventDefault();
            setOpen((v) => !v);
          }}
          onClick={() => setOpen(true)}
          className={`focus-visible:ring-ring block h-6 w-6 cursor-pointer rounded focus-visible:ring-2 focus-visible:outline-none sm:h-8 sm:w-8 ${className ?? ''}`}
        >
          <img
            src={resonance.icon}
            alt=""
            aria-hidden
            width={54}
            height={54}
            className="h-full w-full drop-shadow"
          />
        </button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          id={id}
          role="tooltip"
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          onPointerDownOutside={(e) => {
            const target = e.detail.originalEvent.target;
            if (target instanceof Node && triggerRef.current?.contains(target)) e.preventDefault();
          }}
          className="border-line bg-surface-overlay text-content z-80 max-w-70 space-y-1 rounded border px-3 py-2 text-sm shadow-lg"
        >
          <div>
            <p className="text-content-strong font-bold">{resonance.title}</p>
            <p className="text-content-muted text-xs">{resonance.area}</p>
          </div>
          <ul className="space-y-0.5">
            {resonance.lines.map((line, i) => (
              <li key={i}>
                <GameText text={line} className="text-xs" />
              </li>
            ))}
          </ul>
          <HoverCard.Arrow className="fill-surface-overlay" />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}
