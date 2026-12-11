'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { GameText } from '@/components/ui/GameText';
import { HeatSlider } from '@/components/guides/HeatSlider';
import { UpdatingBadge } from '@/components/guides/GuideCard';

/**
 * HUB CHAOS RIFT, partie interactive : les cartes de boss en tête (sans niveau
 * ni tier : sevih, 11/12 09:35 ; grises et sans lien tant que le guide est en
 * rédaction, avec un bandeau : 09:48), puis côte à côte la fenêtre « Set Rift
 * Tier » du jeu et la section posée en `children` (les effets de boss).
 *
 * Tout arrive résolu du serveur (textes localisés, URLs d'images) : ce
 * composant ne lit aucune donnée, il ne fait que suivre la glissière.
 */
export interface ChaosRiftHubCard {
  slug: string;
  href: Route;
  /** Portrait vertical du jeu (`T_Chaos_Lift_*`, 240 × 480). */
  image: string;
  name: string;
  /** Icône d'élément du boss (coin haut droit, comme en jeu). */
  elementIcon?: string;
  elementLabel?: string;
  /**
   * Obligation d'élément du donjon (« 2 héros Lumière » contre Leo), pastille du
   * coin haut gauche comme en jeu. Absente tant que le contrat ne la porte pas.
   */
  requirement?: { count: number; icon: string; label: string };
  /**
   * Guide encore `hidden` (en rédaction) : carte en nuances de gris, sans lien
   * (sevih, 11/12 09:48). Le guide lui-même reste caché.
   */
  pending?: boolean;
  /**
   * Badge « en mise à jour » déjà localisé (`meta.updating`, guide publié mais
   * encore en rédaction) : la carte reste en couleur et cliquable.
   */
  updating?: string;
}

export interface ChaosRiftHubTier {
  tier: number;
  monsterLevel: number;
  /** Multiplicateur de récompense, en % au-dessus de la base (T1 = 0). */
  rewardPct: number;
  /** Lignes d'effets du jeu (rich text Unity). */
  desc: string[];
  /** Bonus de stats du boss sur sa base, déjà formatés (« ATK +2% »). */
  stats: string[];
}

export interface ChaosRiftHubLabels {
  /** « Rift Tier: {0} » (texte du jeu). */
  riftTier: string;
  /** « Monster Level: {0} » (texte du jeu). */
  monsterLevel: string;
  tierRewards: string;
  tierRewardsDesc: string;
  rewardMultiplier: string;
  bossStats: string;
  tier: string;
  prev: string;
  next: string;
  /** Bandeau du haut, tant qu'au moins un guide est en rédaction. */
  pendingBanner: string;
  soon: string;
}

const fill = (s: string, v: number | string) => s.replace('{0}', String(v));
/** Largeur d'une rangée de `k` cartes w-28 séparées par gap-2. */
const rowWidth = (k: number) => `${k * 7 + (k - 1) * 0.5}rem`;
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}%`;

export default function ChaosRiftHub({
  cards,
  tiers,
  labels,
  children,
}: {
  cards: ChaosRiftHubCard[];
  tiers: ChaosRiftHubTier[];
  labels: ChaosRiftHubLabels;
  /** Section posée à côté de la fenêtre des tiers (les effets de boss, rendus par le serveur). */
  children?: ReactNode;
}) {
  // Premier tier par défaut : c'est celui qu'on débloque d'abord.
  const [selected, setSelected] = useState(0);
  // Sans tiers (contrat vide ou cassé), la fenêtre ne s'affiche pas : les cartes restent.
  const cur = tiers[selected];
  const last = tiers.length - 1;

  return (
    <div className="space-y-6">
      {cards.some((c) => c.pending) && (
        <p role="note" className="panel-warning text-content px-4 py-3 text-center text-sm">
          {labels.pendingBanner}
        </p>
      )}
      {cards.length > 0 ? (
        // Rangées ÉQUILIBRÉES, centrées (sevih, 11/12 09:51 : jamais 10 + 1).
        // Mobile : 3 cartes par rangée, en TIERS de la largeur (un 360 px ne laisse
        // que 328 px, trop court pour 3 cartes fixes : R-025). Dès `sm` : largeur
        // fixe w-28 (+20 % sur la grille de 11 du 09:35), liste bornée à 4 cartes
        // en tablette et, en large, à la moitié des cartes (11 → 6 + 5). Largeur
        // de k cartes : k × 7rem + (k − 1) × 0.5rem (gap-2).
        <ul
          className="mx-auto flex flex-wrap justify-center gap-2 sm:max-w-[29.5rem] lg:max-w-(--hub-row)"
          style={{ '--hub-row': rowWidth(Math.ceil(cards.length / 2)) } as CSSProperties}
        >
          {cards.map((c) => (
            <li key={c.slug} className="w-[calc((100%-1rem)/3)] sm:w-28">
              <BossCard card={c} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-content-muted text-center text-sm">{labels.soon}</p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {cur && (
          <section className="border-line-subtle bg-surface-raised text-content space-y-3 rounded-xl border p-4 text-sm sm:p-5">
            <h2 className="text-content-strong text-base font-bold">
              {fill(labels.riftTier, cur.tier)}
            </h2>
            <div>
              <HeatSlider
                count={tiers.length}
                selected={selected}
                onSelect={setSelected}
                ariaLabel={labels.tier}
                valueText={`${fill(labels.riftTier, cur.tier)} — ${fill(labels.monsterLevel, cur.monsterLevel)}`}
                prevLabel={labels.prev}
                nextLabel={labels.next}
                railClass="h-9"
                padClass="px-4"
                thumbClass="h-8 w-8 rounded-lg"
                marks={tiers.map((t, i) => (
                  <span
                    key={t.tier}
                    aria-hidden
                    className="bg-surface-sunken absolute top-1/2 h-2 w-px -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40"
                    style={{ left: `${(last > 0 ? i / last : 0) * 100}%` }}
                  />
                ))}
                thumb={
                  <span className="text-content-strong font-mono text-sm font-bold">
                    {cur.tier}
                  </span>
                }
                labels={tiers.map((t, i) => (
                  <span
                    key={t.tier}
                    className={`text-2xs absolute -translate-x-1/2 font-mono font-bold transition-colors ${
                      i === selected ? 'text-accent' : 'text-content-muted'
                    }`}
                    style={{ left: `${(last > 0 ? i / last : 0) * 100}%` }}
                  >
                    T{t.tier}
                  </span>
                ))}
              />
            </div>

            <ul className="space-y-1.5">
              <Row>{fill(labels.monsterLevel, cur.monsterLevel)}</Row>
              {cur.desc.map((d, i) => (
                <Row key={i}>
                  <GameText text={d} />
                </Row>
              ))}
              {cur.stats.length > 0 && (
                <Row muted>
                  {labels.bossStats} {cur.stats.join(' · ')}
                </Row>
              )}
            </ul>

            <div className="border-line bg-surface-base mx-auto flex max-w-xl items-center gap-4 rounded-lg border-l-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-content-strong border-line border-b pb-1 font-semibold">
                  {labels.tierRewards}
                </p>
                <p className="text-content-muted pt-1 text-xs">{labels.tierRewardsDesc}</p>
              </div>
              <div className="shrink-0 text-center">
                <p className="text-content-muted text-2xs">{labels.rewardMultiplier}</p>
                <p className="text-content-strong text-2xl font-bold tabular-nums">
                  {signed(cur.rewardPct)}
                </p>
              </div>
            </div>
          </section>
        )}
        {children}
      </div>
    </div>
  );
}

function Row({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <li
      className={`bg-surface-sunken/60 border-line-strong rounded border-l-2 px-3 py-1.5 ${
        muted ? 'text-content-muted text-xs' : ''
      }`}
    >
      {children}
    </li>
  );
}

/**
 * Carte de boss au format du jeu : portrait vertical, obligation d'élément en
 * haut à gauche (nombre sur banderole), élément du boss en haut à droite, nom
 * en bas. Un guide en rédaction donne une carte grise, sans lien.
 */
function BossCard({ card }: { card: ChaosRiftHubCard }) {
  const req = card.requirement;
  const body = (
    <>
      <img
        src={card.image}
        alt=""
        aria-hidden
        loading="lazy"
        width={240}
        height={480}
        className={`absolute inset-0 h-full w-full object-cover transition-transform duration-200 ${
          card.pending ? '' : 'group-hover:scale-[1.03]'
        }`}
      />
      {req && (
        <span
          title={req.label}
          className="bg-accent text-accent-fg absolute top-1 left-0 flex items-center gap-0.5 rounded-r-full py-0.5 pr-1.5 pl-0.5 text-xs font-bold shadow"
        >
          <img src={req.icon} alt="" aria-hidden width={16} height={16} className="h-4 w-4" />
          {req.count}
          <span className="sr-only">{req.label}</span>
        </span>
      )}
      {card.elementIcon && (
        <img
          src={card.elementIcon}
          alt={card.elementLabel ?? ''}
          title={card.elementLabel}
          width={20}
          height={20}
          className="absolute top-1 right-1 h-5 w-5 object-contain drop-shadow"
        />
      )}
      {card.updating && (
        <span className="absolute inset-x-1 top-7 flex justify-center">
          <UpdatingBadge text={card.updating} overlay />
        </span>
      )}
      <span className="from-scrim/90 via-scrim/60 text-on-vivid absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent px-1 pt-6 pb-1.5 text-center text-xs leading-tight font-semibold break-words">
        {card.name}
      </span>
    </>
  );
  const frame = 'relative block aspect-[1/2] overflow-hidden rounded-md border';
  if (card.pending) {
    return (
      <div
        data-pending
        title={card.name}
        className={`${frame} border-line-subtle cursor-default opacity-60 grayscale`}
      >
        {body}
      </div>
    );
  }
  return (
    <Link
      href={card.href}
      title={card.name}
      className={`${frame} group border-line-subtle hover:border-accent focus-visible:ring-ring transition-colors focus-visible:ring-2 focus-visible:outline-none`}
    >
      {body}
    </Link>
  );
}
