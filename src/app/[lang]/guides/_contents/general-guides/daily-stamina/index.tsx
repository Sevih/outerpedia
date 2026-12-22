/**
 * Guide « Daily Stamina Burn » — la roadmap quotidienne de dépense de stamina
 * (4 priorités numérotées + suggestions hors endgame + pro tips).
 *
 * Server Component : contenu verbatim (labels.ts) sur les primitives
 * éditoriales ; parse-text STRICT (une référence d'item morte casse le build).
 * Les noms des boss irréguliers DÉRIVENT de monsters.json via les fiches
 * pursuit 512020xx (celles des guides irregular-extermination — noms complets,
 * contrairement aux fiches 40xxxxx dont la Queen a un nom vide).
 */
import type { ReactNode } from 'react';
import type { Lang } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText, type ParseCtx } from '@/lib/parse-text';
import { getMonster, monsterIconSrc } from '@/lib/data/monsters';
import { img } from '@/lib/images';
import { InlineIcon } from '@/components/inline/InlineIcon';
import { Callout, Prose } from '@/components/guides/editorial/blocks';
import { RelatedGuides } from '@/components/guides/editorial/RelatedGuides';
import type { LocalizedText } from '@contracts';
import { LABELS, SWEEP_OPTIONAL, SWEEP_ROWS, type SweepRow } from './labels';

const WHERE = 'daily-stamina';

/** Boss irréguliers cités (les collections d'Irregular gear qu'ils droppent). */
const GEAR_SOURCES: { collection: string; bossIds: string[] }[] = [
  { collection: 'Briareos Collection', bossIds: ['51202001', '51202002'] },
  { collection: 'Gorgon Collection', bossIds: ['51202003', '51202004'] },
];

/** Pastille de coût en stamina (le chip ambré). */
function CostPill({ children }: { children: ReactNode }) {
  return (
    <span className="text-ed-amber border-ed-amber-deep/20 bg-ed-amber-deep/10 w-fit rounded-full border px-2 py-0.5 text-xs">
      {children}
    </span>
  );
}

/** Numéro de priorité (cercle sky). */
function NumBadge({ n, size = 'md' }: { n: number; size?: 'md' | 'sm' }) {
  return (
    <span
      className={
        size === 'md'
          ? 'border-ed-sky-deep/40 bg-ed-sky-deep/15 text-ed-sky flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-sm font-bold'
          : 'border-ed-sky-deep/40 bg-ed-sky-deep/15 text-ed-sky flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold'
      }
      aria-hidden
    >
      {n}
    </span>
  );
}

export default async function DailyStaminaGuide({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const ctx: ParseCtx = { lang, t, strict: true };
  const L = (m: LocalizedText): string => lRec(m, lang) || m.en || '';
  const P = (m: LocalizedText): ReactNode => parseText(L(m), ctx);

  /** Mention inline d'un boss : vignette + nom DÉRIVÉ. Id inconnu ou fiche
   *  sans nom = build cassé (signal qu'une table a bougé). */
  const boss = (id: string): ReactNode => {
    const monster = getMonster(id);
    if (!monster) throw new Error(`${WHERE} : monstre inconnu « ${id} »`);
    const name = lRec(monster.name, lang) || monster.name.en;
    if (!name) throw new Error(`${WHERE} : boss « ${id} » sans nom dans les tables`);
    return <InlineIcon icon={monsterIconSrc(monster)} label={name} size={28} underline={false} />;
  };

  const sweepTile = (row: SweepRow, optional = false): ReactNode => (
    <div
      className={
        optional
          ? 'border-line space-y-1 rounded-lg border border-dashed p-3'
          : 'border-line-subtle bg-surface-overlay/50 space-y-1 rounded-lg border p-3'
      }
    >
      <div className="flex items-center gap-2">
        <span
          className={
            optional
              ? 'text-content-subtle text-sm font-semibold'
              : 'text-content-strong text-sm font-semibold'
          }
        >
          {L(row.name)}
        </span>
        {optional && (
          <span className="text-content-subtle text-xs italic">{L(LABELS.sweep_optional)}</span>
        )}
      </div>
      <CostPill>{P(row.cost)}</CostPill>
      <div className="text-content pt-1 text-xs">{P(row.reason)}</div>
    </div>
  );

  /** Carte de priorité 2..4 (grille) : numéro + titre + coût + corps. */
  const priorityCard = (
    n: number,
    heading: LocalizedText,
    cost: LocalizedText,
    body: ReactNode,
  ) => (
    <div className="border-line bg-surface-raised/60 space-y-2 rounded-xl border p-4">
      <div className="flex items-center gap-2">
        <NumBadge n={n} size="sm" />
        <span className="text-content-strong text-sm font-semibold">{L(heading)}</span>
      </div>
      <CostPill>{P(cost)}</CostPill>
      <div className="text-content pt-1 text-xs">{body}</div>
    </div>
  );

  return (
    <>
      <Prose>{P(LABELS.introPara1)}</Prose>
      <Prose>{P(LABELS.introPara2)}</Prose>

      {/* ── 1. Daily Sweep ── */}
      <section className="border-line bg-surface-raised/60 rounded-xl border p-5">
        <div className="flex gap-4">
          <NumBadge n={1} />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="text-ed-sky-fg text-lg font-semibold">
              {L(LABELS.heading_dailySweep)}
            </div>
            <p className="text-content m-0 text-sm">{L(LABELS.body_dailySweep)}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {SWEEP_ROWS.map((row, i) => (
                <div key={i}>{sweepTile(row)}</div>
              ))}
            </div>
            {sweepTile(SWEEP_OPTIONAL, true)}
          </div>
        </div>
      </section>

      {/* ── 2-4. Autres priorités ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {priorityCard(
          2,
          LABELS.heading_terminusIsle,
          LABELS.cost_terminusIsle,
          <span className="whitespace-pre-line">{P(LABELS.body_terminusIsle)}</span>,
        )}
        {priorityCard(
          3,
          LABELS.heading_irregularBosses,
          LABELS.cost_irregularBosses,
          <div className="space-y-1">
            <p className="m-0">{P(LABELS.body_irregularBossesAttempts)}</p>
            <p className="m-0 whitespace-pre-line">{P(LABELS.body_irregularBossesCost)}</p>
            <ul className="m-0 list-disc space-y-1 pl-4">
              {GEAR_SOURCES.map(({ collection, bossIds }) => (
                <li key={collection}>
                  <span className="text-item-legendary font-semibold">{collection}</span>
                  {L(LABELS.irregularGearFrom)}
                  {bossIds.map((id, i) => (
                    <span key={id}>
                      {i > 0 && ' / '}
                      {boss(id)}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>,
        )}
        {priorityCard(
          4,
          LABELS.heading_towerFloors,
          LABELS.cost_towerFloors,
          P(LABELS.body_towerFloors),
        )}
      </div>

      {/* ── Total de base ── */}
      <Callout accent="sky" label={`Σ ${L(LABELS.heading_totalBaseline)}`}>
        {P(LABELS.body_totalBaseline)}
      </Callout>

      {/* ── Hors endgame ── */}
      <Callout accent="cyan">
        <p className="m-0 mb-2">{L(LABELS.notYetEndgame)}</p>
        <ul className="m-0 list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ed-amber font-semibold underline">
              {L(LABELS.heading_farmStage12)}
            </strong>
            {P(LABELS.body_farmStage12)}
          </li>
          <li>
            <strong className="text-ed-amber font-semibold underline">
              {L(LABELS.heading_hardModeStoryBossesAlt)}
            </strong>
            {L(LABELS.body_hardModeStoryAlt_prefix)}
            <InlineIcon icon={img.item('TI_Present_01_01')} label={L(LABELS.affectionItemsLabel)} />
            {', '}
            <InlineIcon
              icon={img.item('TI_Item_Growth_Earth_02')}
              label={L(LABELS.upgradeStonesLabel)}
            />
            {P(LABELS.body_hardModeStoryAlt_suffix)}
          </li>
        </ul>
      </Callout>

      {/* ── Pro tips ── */}
      <Callout accent="amber">
        {'⚠️ '}
        <strong className="text-ed-amber font-semibold underline">
          {L(LABELS.avoidReceiveAll)}
        </strong>
        {L(LABELS.body_avoidReceiveAll)}
      </Callout>
      <Callout accent="emerald">{P(LABELS.body_noteOtherDailies)}</Callout>
      <div className="mt-12">
        <RelatedGuides
          lang={lang}
          items={[
            { category: 'general-guides', slug: 'gear', accent: 'sky' },
            { category: 'general-guides', slug: 'timegate-resource', accent: 'violet' },
            { category: 'general-guides', slug: 'heroes-growth', accent: 'amber' },
          ]}
        />
      </div>
    </>
  );
}
