'use client';

import { useState, type ReactNode } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { useHashTab } from '@/hooks/useHashTab';
import { Thumbnail, type MonsterThumb } from '@/components/ui/Thumbnail';
import { UpdatingBadge } from '@/components/guides/GuideCard';
import { PendingBanner } from './PendingBanner';
import { ResonanceIcon, type StageResonance } from './ResonanceIcon';

/** Un stage guidé, préparé côté serveur (URLs complètes, textes localisés). */
export interface StageCard {
  slug: string;
  href: Route;
  /** Épisode du stage, abrégé et localisé (« Ep. 8 ») — en tête de carte. */
  episode: string;
  /** Zone du stage (`area` du donjon le plus dur) — le titre de la carte. */
  area: string;
  /** Art de la zone (l'icône du meta). */
  src: string;
  /** Le boss du guide — caché tant que le lecteur n'a pas accepté le spoiler. */
  boss: { name: string; thumb: MonsterThumb };
  /** Présent = guide « en mise à jour » (`meta.updating`) : le marqueur, déjà localisé. */
  updatingText?: string;
  /**
   * Stage Very Hard : la Regional Resonance de sa région, derrière l'icône du
   * coin haut gauche (survol, focus clavier, tap).
   */
  resonance?: StageResonance;
  /**
   * Guide encore `hidden` (en rédaction) : carte grise, sans lien, comme au hub
   * Chaos Rift (sevih, 11/12 14:16 : « meme disposition que CR »).
   */
  pending?: boolean;
}

/** Une saison de l'histoire : sa section dans la page. */
export interface SeasonSection {
  season: number;
  label: string;
  stages: StageCard[];
}

/**
 * Un onglet de la page Adventure (Normal / Hard, Very Hard) : ses saisons, puis
 * un pied optionnel rendu côté serveur (le mode Very Hard et sa Regional
 * Resonance : les cartes d'abord, le texte en bas, comme au hub Chaos Rift).
 * Sans carte, l'onglet affiche `emptyText` ; `pendingBanner` s'affiche dès
 * qu'une carte est grise.
 */
export interface AdventureTab {
  key: string;
  label: string;
  footer?: ReactNode;
  sections: SeasonSection[];
  emptyText?: string;
  pendingBanner?: string;
}

/**
 * Les stages guidés, par onglet puis par saison — avec l'interrupteur à SPOILERS.
 * Un seul onglet : pas de barre d'onglets (la page reste celle d'avant).
 *
 * Le nom d'un boss d'histoire est un spoiler d'intrigue : les cartes s'ouvrent
 * donc sur la zone seule, et le lecteur DEMANDE les boss. On avait le même
 * interrupteur, mais son libellé annonçait l'état au lieu de l'action (cartes
 * masquées → bouton « Spoiler-free ») : ici le bouton dit toujours ce qu'un clic
 * FERA. L'état ne vit que le temps de la visite — rien à retenir d'une page à
 * l'autre pour une préférence qui se reprend d'un clic.
 */
export function AdventureGrid({
  tabs,
  labels,
}: {
  tabs: AdventureTab[];
  labels: { reveal: string; hide: string };
}) {
  const [spoilers, setSpoilers] = useState(false);
  // Onglet dans le hash (`#tab=very-hard`) : rechargement et lien partagé.
  const [active, setActive] = useHashTab(
    tabs.map((x) => x.key),
    'tab',
  );
  const tab = tabs.find((x) => x.key === active) ?? tabs[0];
  if (!tab) return null;
  const hasStages = tab.sections.some((s) => s.stages.length > 0);
  const hasPending = tab.sections.some((s) => s.stages.some((x) => x.pending));

  return (
    <div className="space-y-8">
      {tabs.length > 1 && (
        <div role="tablist" className="flex justify-center gap-2">
          {tabs.map((x) => (
            <button
              type="button"
              role="tab"
              key={x.key}
              aria-selected={x.key === tab.key}
              onClick={() => setActive(x.key)}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                x.key === tab.key
                  ? 'border-select/50 bg-select/10 text-select-fg'
                  : 'border-line bg-surface-overlay text-content hover:bg-line'
              }`}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}

      {hasPending && tab.pendingBanner && <PendingBanner text={tab.pendingBanner} />}

      {hasStages ? (
        <>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setSpoilers((v) => !v)}
              aria-pressed={spoilers}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                spoilers
                  ? 'border-select/50 bg-select/10 text-select-fg'
                  : 'border-line bg-surface-overlay text-content hover:bg-line'
              }`}
            >
              {spoilers ? labels.hide : labels.reveal}
            </button>
          </div>

          {tab.sections.map(({ season, label, stages }) => (
            <section key={season} className="space-y-3">
              <h2 className="text-content-strong text-lg font-bold">{label}</h2>
              <div className="flex flex-wrap gap-3">
                {stages.map((stage) => (
                  <StageTile key={stage.slug} stage={stage} spoilers={spoilers} />
                ))}
              </div>
            </section>
          ))}
        </>
      ) : (
        tab.emptyText && <p className="text-content-muted text-center text-sm">{tab.emptyText}</p>
      )}

      {tab.footer}
    </div>
  );
}

/**
 * Carte d'un stage : l'art de la zone en fond, l'épisode et la zone
 * en haut, le boss en bas — lui seul dépend du spoiler. La carte garde sa taille
 * dans les deux états : révéler les boss ne doit pas faire sauter la grille sous
 * le curseur.
 *
 * L'icône de Regional Resonance (Very Hard) est un bouton à part, posé SUR la
 * carte mais hors du lien : un bouton dans un lien n'est pas valide, et le tap
 * sur l'icône ne doit pas ouvrir le guide. Un guide en rédaction (`pending`)
 * donne une carte grise sans lien ; son icône reste lisible.
 */
function StageTile({ stage, spoilers }: { stage: StageCard; spoilers: boolean }) {
  const body = (
    <>
      <img
        src={stage.src}
        alt=""
        aria-hidden
        loading="lazy"
        className={`absolute inset-0 h-full w-full object-cover transition-transform duration-300 ${
          stage.pending ? '' : 'group-hover:scale-105'
        }`}
      />
      {/* Les deux dégradés : le haut porte l'épisode et la zone, le bas le boss. */}
      <div className="absolute inset-0 bg-linear-to-b from-black/70 via-transparent to-black/80" />

      <div className="absolute inset-x-0 top-0 space-y-0.5 p-2">
        <p
          className={`text-content-muted text-2xs font-medium drop-shadow-lg ${
            stage.resonance ? 'flex min-h-6 items-center pl-7 sm:min-h-8 sm:pl-9' : ''
          }`}
        >
          {stage.episode}
        </p>
        <p className="text-content-strong line-clamp-3 text-xs font-medium drop-shadow-lg">
          {stage.area}
        </p>
        {stage.updatingText && (
          <UpdatingBadge text={stage.updatingText} overlay className="block w-fit" />
        )}
      </div>

      {spoilers && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 p-2">
          <Thumbnail
            {...stage.boss.thumb}
            kind="monster"
            name={stage.boss.name}
            className="h-10 w-10 sm:h-14 sm:w-14"
          />
          <span className="text-content-strong hidden max-w-full truncate text-xs font-medium drop-shadow-lg sm:block">
            {stage.boss.name}
          </span>
        </div>
      )}
    </>
  );
  const frame =
    'ring-line relative block h-40 w-20 overflow-hidden rounded-lg ring-1 sm:h-64 sm:w-32';
  return (
    <div className="relative">
      {stage.pending ? (
        <div
          data-pending
          title={stage.area}
          className={`${frame} cursor-default opacity-60 grayscale`}
        >
          {body}
        </div>
      ) : (
        <Link href={stage.href} className={`${frame} group hover:ring-select/50 transition-all`}>
          {body}
        </Link>
      )}
      {stage.resonance && (
        <ResonanceIcon
          resonance={stage.resonance}
          className={`absolute top-1.5 left-1.5 z-10 ${stage.pending ? 'opacity-60 grayscale' : ''}`}
        />
      )}
    </div>
  );
}
