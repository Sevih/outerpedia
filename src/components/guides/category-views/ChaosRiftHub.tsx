'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { GameText } from '@/components/ui/GameText';
import { HeatSlider } from '@/components/guides/HeatSlider';

/**
 * HUB CHAOS RIFT, partie interactive : les cartes de boss en tête, la fenêtre
 * « Set Rift Tier » du jeu dessous. Un seul palier pour les deux : la carte
 * porte, comme en jeu, la pastille du tier et le niveau du boss à ce tier.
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
  /** Guide encore `hidden` : carte montrée par l'aperçu de dev seulement. */
  preview?: boolean;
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
  level: string;
  tier: string;
  prev: string;
  next: string;
  preview: string;
  soon: string;
}

const fill = (s: string, v: number | string) => s.replace('{0}', String(v));
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}%`;

export default function ChaosRiftHub({
  cards,
  tiers,
  labels,
}: {
  cards: ChaosRiftHubCard[];
  tiers: ChaosRiftHubTier[];
  labels: ChaosRiftHubLabels;
}) {
  // Premier tier par défaut : c'est celui qu'on débloque d'abord.
  const [selected, setSelected] = useState(0);
  const cur = tiers[selected]!;
  const last = tiers.length - 1;

  return (
    <div className="space-y-6">
      {cards.length > 0 ? (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {cards.map((c) => (
            <li key={c.slug}>
              <BossCard card={c} tier={cur} labels={labels} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-content-muted text-center text-sm">{labels.soon}</p>
      )}

      <section className="border-line-subtle bg-surface-raised text-content space-y-3 rounded-xl border p-4 text-sm sm:p-5">
        <h2 className="text-content-strong text-base font-bold">
          {fill(labels.riftTier, cur.tier)}
        </h2>
        <div className="mx-auto max-w-xl">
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
              <span className="text-content-strong font-mono text-sm font-bold">{cur.tier}</span>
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

        <ul className="mx-auto max-w-xl space-y-1.5">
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
 * Carte de boss au format du jeu : portrait vertical, pastille du tier en haut
 * à gauche, élément en haut à droite, « Lv. 204 Leo » en bas.
 */
function BossCard({
  card,
  tier,
  labels,
}: {
  card: ChaosRiftHubCard;
  tier: ChaosRiftHubTier;
  labels: ChaosRiftHubLabels;
}) {
  return (
    <Link
      href={card.href}
      className="group border-line-subtle hover:border-accent focus-visible:ring-ring relative block aspect-[1/2] overflow-hidden rounded-lg border transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <img
        src={card.image}
        alt=""
        aria-hidden
        loading="lazy"
        width={240}
        height={480}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
      />
      <span
        className="bg-surface-sunken/80 text-content-strong ring-accent/50 absolute top-1.5 left-1.5 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ring-1"
        title={fill(labels.riftTier, tier.tier)}
      >
        T{tier.tier}
      </span>
      {card.elementIcon && (
        <img
          src={card.elementIcon}
          alt={card.elementLabel ?? ''}
          title={card.elementLabel}
          width={24}
          height={24}
          className="absolute top-1.5 right-1.5 h-6 w-6 object-contain drop-shadow"
        />
      )}
      {card.preview && (
        <span className="text-2xs bg-select text-accent-fg absolute top-9 left-1.5 rounded px-1 font-bold">
          {labels.preview}
        </span>
      )}
      <span className="from-scrim/90 via-scrim/60 text-on-vivid absolute inset-x-0 bottom-0 bg-gradient-to-t to-transparent px-2 pt-8 pb-2 text-center text-xs font-semibold sm:text-sm">
        {labels.level} {tier.monsterLevel} {card.name}
      </span>
    </Link>
  );
}
