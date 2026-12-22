/**
 * Guide « Shop Purchase Priorities » — un onglet par shop.
 *
 * Les 7 shops permanents « à monnaie » (guild, joint, friend, arena, stars,
 * worldboss, survey) DÉRIVENT du jeu
 * (data/generated/shop-priorities.json) : noms/coûts/limites toujours à jour
 * (c'était ~1000 lignes codées en dur, déjà périmées). Seule la priorité S/A/B/C
 * et les notes sont éditoriales (overlay curé, fusionné au build). Les shops
 * variables (Event, General/Resource) ou en texte (Supply, Rico) restent
 * éditoriaux — cf. editorial.ts.
 *
 * Server Component ; parse-text STRICT sur les tags {I-I/…} des textes.
 */
import type { ReactNode } from 'react';
import type { Lang } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText, type ParseCtx } from '@/lib/parse-text';
import { img } from '@/lib/images';
import { ItemInline, type InlineItem } from '@/components/inline/ItemInline';
import { SegmentedTabs, type TabItem } from '@/components/guides/SegmentedTabs';
import { Prose, Callout } from '@/components/guides/editorial/blocks';
import { RelatedGuides } from '@/components/guides/editorial/RelatedGuides';
import { itemChipByName } from '@/components/guides/editorial/banner/items';
import type { LocalizedText, ShopEntry, ShopPeriod } from '@contracts';
import { getShopPriorities } from '@/lib/data/shop-priorities';
import { LABELS, SHOP_TABS } from './labels';
import {
  SHOP_NOTES,
  TEXT_SHOPS,
  EVENT_ITEMS,
  RESOURCE_ITEMS,
  type EditorialItem,
} from './editorial';

const shopData = getShopPriorities();
const WHERE = 'shop-purchase-priorities';

type Priority = 'S' | 'A' | 'B' | 'C';
const PRIORITY_RANK: Record<Priority, number> = { S: 0, A: 1, B: 2, C: 3 };
const PRIORITY_BADGE: Record<Priority, string> = {
  S: 'bg-ed-emerald-deep/15 text-ed-emerald-fg ring-ed-emerald-deep/40',
  A: 'bg-ed-sky-deep/15 text-ed-sky-fg ring-ed-sky-deep/40',
  B: 'bg-ed-amber-deep/15 text-ed-amber-fg ring-ed-amber-deep/40',
  C: 'bg-surface-sunken text-content-subtle ring-line-subtle',
};
const PERIOD_ABBR: Record<ShopPeriod, keyof typeof LABELS> = {
  daily: 'periodAbbrD',
  weekly: 'periodAbbrW',
  monthly: 'periodAbbrM',
  'one-time': 'periodAbbrO',
};

/** Ordre de la légende : [abréviation, nom] par période. */
const PERIODS = [
  ['periodAbbrD', 'periodD'],
  ['periodAbbrW', 'periodW'],
  ['periodAbbrM', 'periodM'],
  ['periodAbbrO', 'periodO'],
] as const;

/** Une ligne de table, forme commune au dérivé et à l'éditorial. */
interface Row {
  priority?: Priority;
  item: ReactNode;
  cost: ReactNode;
  limit: ReactNode;
  notes: ReactNode;
}

export default async function ShopPurchasePrioritiesGuide({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const ctx: ParseCtx = { lang, t, strict: true };
  const L = (m: LocalizedText): string => lRec(m, lang) || m.en || '';
  const fmt = (n: number): string => n.toLocaleString('en-US');

  const derivedByKey = new Map(shopData.shops.map((s) => [s.key, s]));

  function PriorityBadge({ p }: { p?: Priority }) {
    if (!p) return <span className="text-content-subtle text-xs">—</span>;
    return (
      <span
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ring-1 ${PRIORITY_BADGE[p]}`}
      >
        {p}
      </span>
    );
  }

  /** « ×N » quand le gain est multiple ET pas déjà écrit dans le nom du produit. */
  const givesSuffix = (name: string, gives: number): string =>
    gives > 1 && !name.includes(fmt(gives)) && !name.includes(String(gives))
      ? ` ×${fmt(gives)}`
      : '';

  const limitNode = (count: number, period: ShopPeriod): ReactNode =>
    count > 0 ? (
      <span className="whitespace-nowrap">
        {count} / {L(LABELS[PERIOD_ABBR[period]])}
      </span>
    ) : (
      <span className="text-content-subtle">—</span>
    );

  /**
   * Cellule « item » : tuile à CADRE DE RARETÉ (ItemInline, comme les chips
   * {I-I/…} de parse-text) quand icône + grade sont connus ; sinon texte seul
   * (génériques event « Cosmetic », titre sans sprite). Suffixe « ×N » si le
   * gain est multiple et pas déjà dans le nom.
   */
  const itemCell = (item: InlineItem, gives: number | undefined): ReactNode => {
    const suffix = gives ? givesSuffix(item.name, gives) : '';
    if (!item.iconSrc) {
      return (
        <span>
          {item.name}
          {suffix && <span className="text-content-subtle">{suffix}</span>}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1">
        <ItemInline item={item} size={22} color="text-content" />
        {suffix && <span className="text-content-subtle">{suffix}</span>}
      </span>
    );
  };

  /** Ligne d'un produit DÉRIVÉ (tuile du jeu, coût dans la monnaie du shop). */
  const derivedRow = (e: ShopEntry, currencyIcon: string): Row => ({
    priority: e.priority,
    item: itemCell(
      {
        name: L(e.name),
        iconSrc: !e.icon
          ? ''
          : e.iconKind === 'equipment'
            ? img.equipment(e.icon)
            : img.item(e.icon),
        grade: e.grade,
      },
      e.gives,
    ),
    cost: (
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        {fmt(e.cost)}
        {currencyIcon && (
          <img
            src={img.item(currencyIcon)}
            alt=""
            aria-hidden
            width={16}
            height={16}
            className="inline-block"
          />
        )}
      </span>
    ),
    limit: limitNode(e.limit.count, e.limit.period),
    notes: e.notes ? (
      <span className="text-content-muted text-xs">{parseText(L(e.notes), ctx)}</span>
    ) : null,
  });

  /** Ligne d'un item ÉDITORIAL (event/resource) : icône résolue par nom, monnaie par ligne. */
  const editorialRow = (it: EditorialItem): Row => {
    // Générique (label) → texte ; sinon l'item du catalogue par nom (inconnu = build cassé).
    return {
      priority: it.priority,
      item: itemCell(
        it.label
          ? { name: L(it.label), iconSrc: '', grade: 'normal' }
          : itemChipByName(it.name, lang),
        it.gives,
      ),
      cost: it.cost ? (
        it.cost.currency.toLowerCase() === 'tbd' ? (
          <span className="text-content-subtle italic">TBD</span>
        ) : (
          <span className="whitespace-nowrap">
            {fmt(it.cost.amount)} {it.cost.currency}
          </span>
        )
      ) : (
        <span className="text-content-subtle">—</span>
      ),
      limit: it.limit ? (
        limitNode(it.limit.count, it.limit.period)
      ) : (
        <span className="text-content-subtle">—</span>
      ),
      notes: it.notes ? (
        <span className="text-content-muted text-xs">{parseText(L(it.notes), ctx)}</span>
      ) : null,
    };
  };

  const sortRows = (rows: Row[]): Row[] =>
    [...rows].sort(
      (a, b) =>
        (a.priority ? PRIORITY_RANK[a.priority] : 9) - (b.priority ? PRIORITY_RANK[b.priority] : 9),
    );

  const ShopTable = ({ rows }: { rows: Row[] }) => {
    const hasNotes = rows.some((r) => r.notes);
    return (
      <div className="border-line bg-surface-overlay mx-auto max-w-4xl overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-surface-sunken text-content-subtle text-xs">
            <tr>
              <th className="px-2.5 py-1.5 text-left font-medium">{t('equip.detail.priority')}</th>
              <th className="px-2.5 py-1.5 text-left font-medium">{L(LABELS.colItem)}</th>
              <th className="px-2.5 py-1.5 text-left font-medium">{L(LABELS.colCost)}</th>
              <th className="px-2.5 py-1.5 text-left font-medium">{L(LABELS.colLimit)}</th>
              {hasNotes && (
                <th className="px-2.5 py-1.5 text-left font-medium">
                  {t('page.character.gear.note')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-line-subtle even:bg-surface-raised/40 border-t">
                <td className="px-2.5 py-1.5">
                  <PriorityBadge p={r.priority} />
                </td>
                <td className="text-content px-2.5 py-1.5">{r.item}</td>
                <td className="text-content px-2.5 py-1.5">{r.cost}</td>
                <td className="text-content px-2.5 py-1.5 text-center">{r.limit}</td>
                {hasNotes && <td className="px-2.5 py-1.5">{r.notes}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const Legend = () => (
    <p className="text-content-subtle mt-3 text-xs">
      <span className="font-semibold">{L(LABELS.legendTitle)}</span> {L(LABELS.legendS)} ·{' '}
      {L(LABELS.legendA)} · {L(LABELS.legendB)} · {L(LABELS.legendC)}
      <br />
      <span className="font-semibold">{L(LABELS.periodsTitle)}</span>{' '}
      {PERIODS.map(([abbr, name]) => `${L(LABELS[abbr])} = ${L(LABELS[name])}`).join(' · ')}
    </p>
  );

  const noteFor = (key: string): ReactNode =>
    SHOP_NOTES[key] ? (
      <p className="text-content-muted mx-auto max-w-3xl text-center text-sm">
        {L(SHOP_NOTES[key])}
      </p>
    ) : null;

  /** Panneau d'un shop DÉRIVÉ. */
  const derivedPanel = (key: string): ReactNode => {
    const shop = derivedByKey.get(key);
    if (!shop) return null;
    const rows = sortRows(shop.entries.map((e) => derivedRow(e, shop.currency.icon)));
    return (
      <div className="space-y-3">
        <div className="text-content-subtle flex items-center justify-center gap-1.5 text-sm">
          <span>{L(LABELS.colCost)}:</span>
          {shop.currency.icon && (
            <img
              src={img.item(shop.currency.icon)}
              alt=""
              aria-hidden
              width={18}
              height={18}
              className="inline-block"
            />
          )}
          <span className="text-content font-medium">{L(shop.currency.name)}</span>
        </div>
        {noteFor(key)}
        <ShopTable rows={rows} />
        <Legend />
      </div>
    );
  };

  /** Panneau d'un shop en TEXTE (supply, rico). */
  const textPanel = (key: string): ReactNode => {
    const shop = TEXT_SHOPS[key];
    if (!shop) return null;
    return (
      <div className="mx-auto max-w-3xl space-y-3 text-sm">
        {shop.paragraphs.map((p, i) => (
          <Prose key={i}>{parseText(L(p), ctx)}</Prose>
        ))}
        {shop.gearNote && (
          <Callout accent="sky">
            {L(shop.gearNote)} {parseText(L(LABELS.seeGearUsageFinder), ctx)}
          </Callout>
        )}
      </div>
    );
  };

  /** Panneau d'un shop ÉDITORIAL en table (event, resource). */
  const editorialPanel = (key: string, items: EditorialItem[]): ReactNode => (
    <div className="space-y-3">
      {noteFor(key)}
      <ShopTable rows={sortRows(items.map(editorialRow))} />
      <Legend />
    </div>
  );

  const panelFor = (key: string): ReactNode => {
    if (derivedByKey.has(key)) return derivedPanel(key);
    if (key === 'supply' || key === 'rico') return textPanel(key);
    if (key === 'event') return editorialPanel(key, EVENT_ITEMS);
    if (key === 'resource') return editorialPanel(key, RESOURCE_ITEMS);
    throw new Error(`${WHERE} : shop « ${key} » sans panneau`);
  };

  const tabs: TabItem[] = SHOP_TABS.map(({ key, label }) => ({
    key,
    label: (
      <span className="inline-flex items-center gap-1.5">
        <img
          src={img.shopIcon(key)}
          alt=""
          aria-hidden
          width={16}
          height={16}
          className="inline-block"
        />
        <span>{L(label)}</span>
      </span>
    ),
    content: panelFor(key),
  }));

  return (
    <>
      <Prose>{L(LABELS.description)}</Prose>
      <SegmentedTabs tabs={tabs} ariaLabel={L(LABELS.colItem)} urlKey="shop" variant="game" />
      <div className="mt-12">
        <RelatedGuides
          lang={lang}
          items={[
            { category: 'general-guides', slug: 'ether-income', accent: 'sky' },
            { category: 'general-guides', slug: 'timegate-resource', accent: 'violet' },
            { category: 'general-guides', slug: 'gear', accent: 'amber' },
          ]}
        />
      </div>
    </>
  );
}
