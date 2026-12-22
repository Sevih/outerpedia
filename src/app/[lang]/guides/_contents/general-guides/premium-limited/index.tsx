/**
 * Guide « Premium & Limited » — deux onglets : priorités de pull + review par
 * héros. Les reviews, priorités et notes d'impact sont ÉDITORIALES (transplant
 * verbatim) ; l'identité des persos (élément/classe/tag), et les sweetspots de
 * transcendance DÉRIVENT des données du jeu (tout était auparavant rechargé
 * côté client, textes de transcendance compris).
 */
import type { ReactNode } from 'react';
import type { Lang } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { img } from '@/lib/images';
import { parseText, type ParseCtx } from '@/lib/parse-text';
import { findCharacterByName, resolveGuideCharacter } from '@/lib/data/characters';
import { SegmentedTabs } from '@/components/guides/SegmentedTabs';
import { Prose } from '@/components/guides/editorial/blocks';
import { HeroJumpBar } from '@/components/guides/editorial/HeroJumpBar';
import { RelatedGuides } from '@/components/guides/editorial/RelatedGuides';
import { HeroReviewCard } from '@/components/guides/editorial/reviews/HeroReviewCard';
import {
  PriorityTiers,
  type PriorityTier,
} from '@/components/guides/editorial/reviews/PriorityTiers';
import {
  ImpactTable,
  RecoTargets,
  TranscendSweetspots,
} from '@/components/guides/editorial/reviews/premium';
import { LABELS } from './labels';
import { premiumOrder, limitedOrder, type PriorityOrder } from './priorities';
import { premiumReviews, limitedReviews, type HeroReviewEntry } from './reviews';

const WHERE = 'premium-limited';

export default async function PremiumLimitedGuide({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const ctx: ParseCtx = { lang, t, strict: true };
  const L = (m: (typeof LABELS)[keyof typeof LABELS]): string => lRec(m, lang);

  // Les collab portent un BADGE dans PriorityTiers (l'atténuation a été
  // abandonnée) : la légende ne s'affiche que sur l'onglet qui en contient
  // (aucun côté Premium).
  const hasCollab = (order: PriorityOrder): boolean =>
    [order.first, order.second, order.third].some((tier) =>
      tier.some((pick) => (findCharacterByName(pick.name)?.tags ?? []).includes('collab')),
    );

  const priorityPanel = (order: PriorityOrder): ReactNode => {
    const tiers: PriorityTier[] = [
      { title: L(LABELS.priority1st), entries: order.first },
      { title: L(LABELS.priority2nd), entries: order.second },
      { title: L(LABELS.priority3rd), entries: order.third },
    ];
    return (
      <section className="border-line bg-surface-raised/60 space-y-6 rounded-2xl border p-6">
        <h2 className="text-content-strong m-0 text-center text-xl font-semibold">
          {L(LABELS.recommendedChoices)}
        </h2>
        <PriorityTiers tiers={tiers} lang={lang} where={WHERE} />
        {hasCollab(order) && (
          // Le badge OUVRE la note : le lecteur relie le sprite vu sur les
          // portraits à l'explication sans avoir à le deviner. Décoratif — le
          // mot « Collab » est dans la phrase juste à côté.
          <p className="text-content-subtle m-0 text-center text-xs">
            <img
              src={img.recruitTag('collab')}
              alt=""
              aria-hidden
              className="mr-1.5 inline-block h-4 w-auto align-text-bottom"
            />
            {L(LABELS.collabNote)}
          </p>
        )}
        <div className="border-line-subtle border-t pt-5">
          <div className="text-content-strong mb-3 text-center text-sm font-semibold">
            {L(LABELS.transcendPriority)}
          </div>
          <PriorityTiers tiers={[{ entries: order.transcend }]} lang={lang} where={WHERE} />
          <p className="text-content-subtle mt-3 text-center text-xs">
            {L(LABELS.transcendFocusNote)}
          </p>
        </div>
      </section>
    );
  };

  /** Fiches affichées, dans l'ordre de la page. */
  const shownReviews = (entries: HeroReviewEntry[]): HeroReviewEntry[] =>
    [...entries]
      .sort((a, b) => a.name.localeCompare(b.name))
      // Perso « unreleased » pas encore dans la data → on saute (il apparaîtra
      // à sa sortie). Un nom inconnu NON marqué unreleased reste une erreur de
      // build (garde-fou anti-typo), via `resolveGuideCharacter`.
      .filter((entry) => !(entry.unreleased && !findCharacterByName(entry.name)));

  const jumpBar = (entries: HeroReviewEntry[]): ReactNode => (
    <HeroJumpBar
      ariaLabel={t('page.character.toc.on_this_page')}
      heroes={shownReviews(entries).map((entry) => {
        const { character, name } = resolveGuideCharacter(entry.name, lang, WHERE);
        return { id: character.id, name, iconSrc: img.atb(character.id) };
      })}
    />
  );

  const reviewCards = (entries: HeroReviewEntry[]): ReactNode =>
    shownReviews(entries).map((entry) => {
      const g = resolveGuideCharacter(entry.name, lang, WHERE);
      return (
        <HeroReviewCard key={entry.name} character={g.character} lang={lang}>
          <p className="text-content text-sm whitespace-pre-line">
            {parseText(lRec(entry.review, lang), ctx)}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="border-line-subtle rounded-md border p-3">
              <div className="text-content-strong mb-2 text-center text-sm font-semibold">
                {L(LABELS.recommendedTargets)}
              </div>
              <RecoTargets
                pve={entry.recommendedPve}
                pvp={entry.recommendedPvp}
                lang={lang}
                t={t}
              />
            </div>
            <div className="border-line-subtle rounded-md border p-3">
              <div className="text-content-strong mb-2 text-center text-sm font-semibold">
                {L(LABELS.transcendImpact)}
              </div>
              <ImpactTable impact={entry.impact} starLabel={L(LABELS.colStar)} t={t} />
            </div>
          </div>
          <TranscendSweetspots character={g.character} lang={lang} />
        </HeroReviewCard>
      );
    });

  const tabContent = (order: PriorityOrder, entries: HeroReviewEntry[]): ReactNode => (
    <div className="space-y-6">
      {jumpBar(entries)}
      {priorityPanel(order)}
      {reviewCards(entries)}
    </div>
  );

  return (
    <>
      <Prose>{L(LABELS.intro)}</Prose>
      <SegmentedTabs
        urlKey="tab"
        variant="game"
        ariaLabel={`${t('tools.hero-tracker.piecesPremium')} / ${t('tools.hero-tracker.piecesLimited')}`}
        tabs={[
          {
            key: 'premium',
            label: t('tools.hero-tracker.piecesPremium'),
            content: tabContent(premiumOrder, premiumReviews),
          },
          {
            key: 'limited',
            label: t('tools.hero-tracker.piecesLimited'),
            content: tabContent(limitedOrder, limitedReviews),
          },
        ]}
      />
      <div className="mt-12">
        <RelatedGuides
          lang={lang}
          items={[
            { category: 'general-guides', slug: 'banner-mileage', accent: 'sky' },
            { category: 'general-guides', slug: 'free-heroes-start-banner', accent: 'violet' },
            { category: 'general-guides', slug: 'core-fusion', accent: 'amber' },
          ]}
        />
      </div>
    </>
  );
}
