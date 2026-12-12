'use client';

import { useState } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { UpdatingBadge } from '@/components/guides/GuideCard';
import { useHashTab } from '@/hooks/useHashTab';

const LICENSE_TABS = ['weekly', 'promotion'] as const;

/** Une carte de licence, préparée côté serveur (URLs complètes, nom localisé). */
export interface LicenseCard {
  slug: string;
  href: Route;
  name: string;
  /** Face de la carte (promotion : la face VERROUILLÉE). */
  src: string;
  /** Face révélée — présent = carte spoiler, à retourner avant de naviguer. */
  openSrc?: string;
  /** Présent = guide « en mise à jour » (`meta.updating`) : le marqueur, déjà localisé. */
  updatingText?: string;
}

/** Largeur de carte : 3 par rangée en mobile, 7 en desktop (inchangé). */
const CARD_W = 'w-[calc((100%-2*1rem)/3)] sm:w-[calc((100%-6*2rem)/7)]';

/**
 * Onglets Weekly / Promotion + galerie de cartes (porté tel quel). L'état client
 * ne porte que l'onglet actif et les cartes déjà révélées — le contenu vient
 * préparé du serveur.
 */
export function LicenseTabs({
  weekly,
  promotion,
  labels,
}: {
  weekly: LicenseCard[];
  promotion: LicenseCard[];
  labels: { weekly: string; promotion: string; reveal: string };
}) {
  // Onglet dans le hash (`#tab=promotion`) : rechargement et lien partagé.
  const [tab, setTab] = useHashTab(LICENSE_TABS, 'tab');
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const reveal = (slug: string) => setRevealed((prev) => new Set(prev).add(slug));

  // Une seule population : pas d'onglet pour une liste vide.
  const tabs = weekly.length && promotion.length;
  const items = tabs ? (tab === 'weekly' ? weekly : promotion) : weekly.length ? weekly : promotion;

  return (
    <div className="space-y-6">
      {tabs ? (
        <div className="flex justify-center gap-2">
          {(['weekly', 'promotion'] as const).map((key) => (
            <button
              type="button"
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                tab === key
                  ? 'border-select/50 bg-select/10 text-select-fg'
                  : 'border-line bg-surface-overlay text-content hover:bg-line'
              }`}
            >
              {labels[key]}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-center gap-4 sm:gap-x-8 sm:gap-y-6">
        {items.map((card) =>
          card.openSrc ? (
            <PromotionCard
              key={card.slug}
              card={card}
              revealed={revealed.has(card.slug)}
              onReveal={() => reveal(card.slug)}
              revealLabel={labels.reveal}
            />
          ) : (
            <WeeklyCard key={card.slug} card={card} />
          ),
        )}
      </div>
    </div>
  );
}

/** Carte hebdo : l'art de la licence, le nom dessous. */
function WeeklyCard({ card }: { card: LicenseCard }) {
  return (
    <Link href={card.href} className={`group flex flex-col items-center gap-1.5 ${CARD_W}`}>
      <div className="group-hover:ring-select/50 relative aspect-150/260 w-full overflow-hidden rounded-lg transition-all group-hover:ring-1">
        <img
          src={card.src}
          alt=""
          aria-hidden
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        {card.updatingText && (
          <UpdatingBadge text={card.updatingText} overlay className="absolute top-1.5 left-1.5" />
        )}
      </div>
      <p className="text-content line-clamp-2 w-full text-center text-xs font-medium">
        {card.name}
      </p>
    </Link>
  );
}

/**
 * Carte promotion (SPOILER) : face verrouillée, un clic la retourne (rotation
 * 3D) sur la face révélée qui mène au guide. Le nom n'apparaît qu'une fois la
 * carte retournée — avant, le bouton « Révéler ».
 */
function PromotionCard({
  card,
  revealed,
  onReveal,
  revealLabel,
}: {
  card: LicenseCard;
  revealed: boolean;
  onReveal: () => void;
  revealLabel: string;
}) {
  // Le marqueur n'a rien d'un spoiler : posé sur les DEUX faces, il tourne avec elles.
  const badge = card.updatingText && (
    <UpdatingBadge text={card.updatingText} overlay className="absolute top-1.5 left-1.5" />
  );
  return (
    <div className={`flex flex-col items-center gap-1.5 ${CARD_W}`}>
      <div className="relative aspect-150/260 w-full perspective-[600px]">
        <div
          className={`relative h-full w-full transition-transform duration-500 transform-3d ${
            revealed ? 'transform-[rotateY(180deg)]' : ''
          }`}
        >
          {/* Face avant — verrouillée (clic = révéler). `backface-hidden` ne
              masque qu'au VISUEL : on sort la face cachée du focus + des
              lecteurs d'écran (sinon les deux faces sont tabulables/annoncées). */}
          <button
            type="button"
            onClick={onReveal}
            aria-label={revealLabel}
            aria-hidden={revealed}
            tabIndex={revealed ? -1 : 0}
            className="absolute inset-0 cursor-pointer overflow-hidden rounded-lg backface-hidden"
          >
            <img
              src={card.src}
              alt=""
              aria-hidden
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
            {badge}
          </button>

          {/* Face arrière — révélée (lien vers le guide). Hors focus/lecteurs
              tant que la carte n'est pas retournée. */}
          <Link
            href={card.href}
            aria-hidden={!revealed}
            tabIndex={revealed ? 0 : -1}
            className="group hover:ring-select/50 absolute inset-0 transform-[rotateY(180deg)] overflow-hidden rounded-lg transition-all backface-hidden hover:ring-1"
          >
            <img
              src={card.openSrc}
              alt={card.name}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            {badge}
          </Link>
        </div>
      </div>

      {revealed ? (
        <p className="text-content line-clamp-2 w-full text-center text-xs font-medium">
          {card.name}
        </p>
      ) : (
        <button
          onClick={onReveal}
          className="text-select-fg hover:text-select-fg-hover w-full cursor-pointer text-center text-xs font-medium transition-colors"
        >
          {revealLabel}
        </button>
      )}
    </div>
  );
}
