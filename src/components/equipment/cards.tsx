import Link from 'next/link';
import type { Route } from 'next';
import { GRADE_TEXT, img } from '@/lib/images';
import { STAT_ICON } from '@/lib/stats';
import { SkillDescription } from '@/components/character/SkillDescription';
import {
  EffectChipsRow,
  type ClientEffect,
  type StatusMap,
} from '@/components/character/EffectChips';
import { EquipmentIcon } from './EquipmentIcon';

/**
 * Cards de la page /equipment — composants PURS alimentés par des lignes
 * pré-localisées (construites côté serveur dans la page).
 */

/** Boss d'une source d'obtention, matérialisé. */
export interface SourceBoss {
  id: string;
  name: string;
  icon: string;
  element: string;
}

export interface RowSource {
  bosses: SourceBoss[];
  /** Boutiques extraites (slug + libellé localisé) — icône via `shopIconSrc`. */
  shops?: { slug: string; label: string }[];
  /** Libellé curé (texte libre, sans icône). */
  label?: string;
}

/** Icône d'une boutique source (slug extrait → sprite du jeu déjà poussé). */
export function shopIconSrc(slug: string): string | undefined {
  if (slug === 'survey') return img.shopIcon('survey');
  if (slug === 'event_shop') return img.navIcon('CM_Shop_Shortcuts_EventShop');
  return undefined;
}

/**
 * Une ligne d'effet de passif, prête à rendre : un palier (« Lv.10 ») et TOUS
 * ses textes (l'effet monté en valeurs + l'effet additionnel éventuel).
 */
export interface EffectLine {
  label?: string;
  texts: string[];
  /** Icônes d'élément posées devant les textes (options élémentaires de Reactor). */
  elements?: string[];
}

/** Arme / amulette / talisman (familles) — pré-localisé. */
export interface GearRow {
  id: string;
  slug: string;
  name: string;
  icon: string;
  /** URL complète de la tuile quand l'icône n'est pas sous `images/equipment/`
   * (équipement Chaos : `images/items/`). */
  iconSrc?: string;
  grade: string;
  stars: number[];
  classLimits: string[];
  mainStats: string[];
  /** Pill du passif (nom + icône d'effet du 1er palier). */
  passive?: { name: string; icon: string };
  /** Lignes d'effet (paliers résolus). */
  effects: EffectLine[];
  source?: RowSource;
  mode?: 'AP' | 'CP';
}

export interface SetRow {
  id: string;
  slug: string;
  name: string;
  /** Icône d'enchantement du set (TI_Icon_Set_*), posée en overlay des pièces. */
  setIcon: string;
  pieceIcons: string[];
  /** Bonus du DERNIER tier connu (enchanté si existant). */
  p2?: string;
  p4?: string;
  source?: RowSource;
}

export interface EERow {
  itemId: string;
  slug: string;
  characterId: string;
  charName: string;
  charSlug: string;
  element: string;
  classType: string;
  name: string;
  grade: string;
  star: number;
  mainStats: string[];
  effects: EffectLine[];
  /** Buffs/debuffs appliqués par les passifs (chips, comme les skills). */
  chips?: { effects: ClientEffect[]; statuses: StatusMap };
  rank?: string;
  rank10?: string;
  trustLevel: number;
}

/** Ligne « Source » : portraits + noms des boss, boutiques (icône + libellé),
 * libellé curé. */
export function SourceLine({ source, title }: { source?: RowSource; title: string }) {
  if (!source || (!source.bosses.length && !source.shops?.length && !source.label)) return null;
  return (
    <div className="border-line-subtle mt-auto flex flex-wrap items-center gap-2 border-t pt-2">
      <span className="text-content-subtle text-xs uppercase">{title}</span>
      {source.bosses.map((b) => (
        <span key={b.id} className="inline-flex items-center gap-1">
          <img
            src={img.boss(`MT_${b.icon}`)}
            alt=""
            aria-hidden
            className="h-6 w-6 rounded object-cover"
            width={24}
            height={24}
          />
          <span className="text-content-muted text-xs">{b.name}</span>
        </span>
      ))}
      {source.shops?.map((s) => {
        const icon = shopIconSrc(s.slug);
        return (
          <span key={s.slug} className="inline-flex items-center gap-1">
            {icon && (
              <img
                src={icon}
                alt=""
                aria-hidden
                className="h-6 w-6 rounded object-contain"
                width={24}
                height={24}
              />
            )}
            <span className="text-content-muted text-xs">{s.label}</span>
          </span>
        );
      })}
      {source.label && <span className="text-content-muted text-xs">{source.label}</span>}
    </div>
  );
}

/** Pill du passif : icône + nom. */
function PassivePill({ passive }: { passive: NonNullable<GearRow['passive']> }) {
  return (
    <span className="bg-surface-base border-line-subtle inline-flex w-fit items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-1">
      {passive.icon && (
        <img
          src={img.equipment(passive.icon)}
          alt=""
          aria-hidden
          className="h-4 w-4"
          width={16}
          height={16}
        />
      )}
      <span className="text-content-strong text-xs font-semibold">{passive.name}</span>
    </span>
  );
}

/** Lignes d'effet : palier optionnel + textes empilés. */
function EffectLines({ effects }: { effects: EffectLine[] }) {
  if (!effects.length) return null;
  return (
    <div className="space-y-1">
      {effects.map((e, i) => (
        <div key={i} className="flex gap-1.5 text-xs">
          {e.label && <span className="text-content-subtle shrink-0 font-semibold">{e.label}</span>}
          {e.elements && <ElementIcons elements={e.elements} />}
          <div className="min-w-0 space-y-0.5">
            {e.texts.map((t, j) => (
              <SkillDescription key={j} desc={t} className="text-content-muted text-xs" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Main stats possibles : icône de stat du jeu + abréviation. */
function MainStatChips({ stats }: { stats: string[] }) {
  if (!stats.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {stats.map((s) => (
        <span key={s} className="text-content-subtle inline-flex items-center gap-1 text-xs">
          {STAT_ICON[s] && (
            <img
              src={img.statIcon(STAT_ICON[s])}
              alt=""
              aria-hidden
              className="h-3.5 w-3.5"
              width={14}
              height={14}
            />
          )}
          {s}
        </span>
      ))}
    </div>
  );
}

/** Carte arme / amulette : overlays d'effet + classe sur la tuile (comme en jeu). */
export function GearCard({ row, sourceTitle }: { row: GearRow; sourceTitle: string }) {
  const singleClass = row.classLimits.length === 1 ? row.classLimits[0] : undefined;
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <div className="flex items-start gap-3">
        <EquipmentIcon
          icon={row.icon}
          src={row.iconSrc}
          grade={row.grade}
          alt={row.name}
          stars={row.stars.at(-1)}
          overlayIcon={row.passive?.icon}
          classType={singleClass}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            href={`/equipment/${row.slug}` as Route}
            className={`block font-bold hover:underline ${GRADE_TEXT[row.grade] ?? 'text-content-strong'}`}
          >
            {row.name}
          </Link>
          {!singleClass && row.classLimits.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {row.classLimits.map((cl) => (
                <img
                  key={cl}
                  src={img.klass(cl)}
                  alt={cl}
                  title={cl}
                  className="h-5 w-5"
                  width={20}
                  height={20}
                />
              ))}
            </div>
          )}
          <MainStatChips stats={row.mainStats} />
        </div>
      </div>
      {row.passive && <PassivePill passive={row.passive} />}
      <EffectLines effects={row.effects} />
      <SourceLine source={row.source} title={sourceTitle} />
    </div>
  );
}

/** Carte talisman : badge AP/CP + effets par palier (Lv.1 / Lv.10). */
export function TalismanCard({ row, sourceTitle }: { row: GearRow; sourceTitle: string }) {
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <div className="flex items-start gap-3">
        <EquipmentIcon
          icon={row.icon}
          grade={row.grade}
          alt={row.name}
          stars={row.stars.at(-1)}
          overlayIcon={row.passive?.icon}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            href={`/equipment/${row.slug}` as Route}
            className={`block font-bold hover:underline ${GRADE_TEXT[row.grade] ?? 'text-content-strong'}`}
          >
            {row.name}
          </Link>
          {row.mode && (
            <span className="bg-surface-base border-line-subtle text-content-strong rounded border px-1.5 py-0.5 text-xs font-semibold">
              {row.mode}
            </span>
          )}
        </div>
      </div>
      {row.passive && <PassivePill passive={row.passive} />}
      <EffectLines effects={row.effects} />
      <SourceLine source={row.source} title={sourceTitle} />
    </div>
  );
}

/** Carte set d'armure : les 4 pièces + bonus 2P/4P (dernier tier). */
export function SetCard({ row, sourceTitle }: { row: SetRow; sourceTitle: string }) {
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <div className="flex items-start gap-3">
        <div className="grid shrink-0 grid-cols-2 gap-0.5">
          {row.pieceIcons.map((icon, i) => (
            <EquipmentIcon key={i} icon={icon} grade="unique" size={34} overlayIcon={row.setIcon} />
          ))}
        </div>
        <Link
          href={`/equipment/${row.slug}` as Route}
          className="text-item-legendary min-w-0 font-bold hover:underline"
        >
          {row.name}
        </Link>
      </div>
      <div className="space-y-1 text-xs">
        {row.p2 && (
          <div>
            <span className="text-content-strong font-semibold">2P </span>
            <SkillDescription desc={row.p2} className="text-content-muted inline text-xs" />
          </div>
        )}
        {row.p4 && (
          <div>
            <span className="text-content-strong font-semibold">4P </span>
            <SkillDescription desc={row.p4} className="text-content-muted inline text-xs" />
          </div>
        )}
      </div>
      <SourceLine source={row.source} title={sourceTitle} />
    </div>
  );
}

/** Carte équipement exclusif : porteur + rangs + effets Lv.1 / Lv.10. */
export function EECard({
  row,
  labels,
}: {
  row: EERow;
  labels: { unlock: string; upgrade: string };
}) {
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <div className="flex items-start gap-3">
        <EquipmentIcon
          src={img.ee(row.characterId)}
          grade={row.grade}
          alt={row.name}
          stars={row.star}
          classType={row.classType}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <Link
            href={`/equipment/${row.slug}` as Route}
            className={`block font-bold hover:underline ${GRADE_TEXT[row.grade] ?? 'text-content-strong'}`}
          >
            {row.name}
          </Link>
          <Link
            href={`/characters/${row.charSlug}` as Route}
            className="text-content-muted hover:text-accent inline-flex items-center gap-1.5 text-sm"
          >
            <img
              src={img.face(row.characterId)}
              alt=""
              aria-hidden
              className="h-6 w-6 rounded"
              width={24}
              height={24}
            />
            {row.charName}
          </Link>
        </div>
        <div className="flex shrink-0 gap-1.5">
          {(
            [
              [labels.unlock, row.rank],
              [labels.upgrade, row.rank10],
            ] as const
          ).map(
            ([label, rank]) =>
              rank && (
                <div key={label} className="flex flex-col items-center gap-0.5">
                  <img src={img.rank(rank)} alt={rank} className="h-7 w-7" width={28} height={28} />
                  <span className="text-content-subtle text-[9px] uppercase">{label}</span>
                </div>
              ),
          )}
        </div>
      </div>
      <MainStatChips stats={row.mainStats} />
      <EffectLines effects={row.effects} />
      {row.chips && row.chips.effects.length > 0 && (
        <EffectChipsRow effects={row.chips.effects} statuses={row.chips.statuses} />
      )}
    </div>
  );
}

// --- équipement Chaos et gemmes (patch 1.4.23) ---------------------------------------

/**
 * Astral Prisms : une ligne par effet (la valeur ne dépend que de la stat et de la
 * taille de l'Astral Chain, pas de l'élément ni du contenu), puis la légende des
 * séries (couleur = élément, série = contenu).
 */
export interface PrismView {
  /** Description de l'objet (texte du jeu). */
  desc: string;
  rows: {
    stat: string;
    key: string;
    /** Nom de la stat (glossaire). */
    label: string;
    /** Nom de l'effet (« Smite »), partie du nom de prisme après « : ». */
    effect: string;
    /** Valeur seul, en chaîne de 2, en chaîne de 3 (niveaux 1 à 3 du buff). */
    values: string[];
  }[];
  /** Une série par contenu : ses cinq prismes, un par élément. */
  series: {
    content: string;
    title: string;
    items: { element: string; icon: string; name: string }[];
  }[];
}

/** Textes du jeu (localisés) qui expliquent les prismes. */
export interface PrismLabels {
  title: string;
  guide: string;
  durability: string;
  /** « Chain ×{0}: Adjacent Prism effects ×1.25 » (puis ×1.5). */
  chain2: string;
  chain3: string;
  mergeTitle: string;
  merge: string;
  rerollTitle: string;
  reroll: string;
}

/** Tableau des gemmes : lignes = type de stat, colonnes = rang (Stage). */
export interface GemTableView {
  stages: number[];
  rows: {
    type: string;
    key: string;
    label: string;
    /** Une gemme par rang (`null` si le jeu n'en a pas). */
    cells: ({ id: string; name: string; icon: string; grade: string; value: string } | null)[];
  }[];
}

/** En-tête de ligne d'un tableau : icône de stat + nom. */
function StatRowHead({ statKey, label }: { statKey: string; label: string }) {
  return (
    <th className="text-content-strong py-1.5 pr-2 text-left font-semibold whitespace-nowrap">
      <span className="inline-flex items-center gap-1">
        {STAT_ICON[statKey] && (
          <img
            src={img.statIcon(STAT_ICON[statKey])}
            alt=""
            aria-hidden
            className="h-3.5 w-3.5"
            width={14}
            height={14}
          />
        )}
        {label}
      </span>
    </th>
  );
}

/** Titre d'un tableau, dans la couleur des noms de carte. */
function TableTitle({ children }: { children: React.ReactNode }) {
  return <div className="text-content-strong font-bold">{children}</div>;
}

const TH = 'text-content-subtle px-2 py-1.5 font-semibold whitespace-nowrap uppercase';

/** Tableau des gemmes (lignes = type, colonnes = rang), en carte. */
export function GemTable({
  title,
  table,
  stageLabel,
}: {
  title: string;
  table: GemTableView;
  stageLabel: string;
}) {
  return (
    <div className="card space-y-2 rounded-xl p-4">
      <TableTitle>{title}</TableTitle>
      <div className="overflow-x-auto">
        <table className="w-full min-w-2xl border-collapse text-xs">
          <thead>
            <tr className="border-line-subtle border-b">
              <th />
              {table.stages.map((st) => (
                <th key={st} className={`${TH} text-left`}>
                  {stageLabel.replace('{n}', String(st))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.type} className="border-line-subtle border-b last:border-b-0">
                <StatRowHead statKey={r.key} label={r.label} />
                {r.cells.map((c, i) => (
                  <td key={c?.id ?? i} className="px-2 py-1.5" data-gem={c ? c.id : undefined}>
                    {c ? (
                      <span className="inline-flex items-center gap-1.5" title={c.name}>
                        <EquipmentIcon
                          src={img.item(c.icon)}
                          grade={c.grade}
                          alt={c.name}
                          size={32}
                        />
                        <span className="text-content-strong font-semibold">{c.value}</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Icônes d'élément (options élémentaires d'un Reactor). */
export function ElementIcons({ elements }: { elements: string[] }) {
  if (!elements.length) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {elements.map((el) => (
        <img
          key={el}
          src={img.element(el)}
          alt={el}
          title={el}
          className="h-4 w-4"
          width={16}
          height={16}
        />
      ))}
    </span>
  );
}

/** « Chain ×2: Adjacent Prism effects ×1.25 » → en-tête et phrase (séparateur du jeu). */
function chainHead(text: string, size: number): { head: string; note: string } {
  const t = text.replace('{0}', String(size));
  const m = /^(.*?)\s*[:：]\s*(.*)$/.exec(t);
  return m ? { head: m[1], note: m[2] } : { head: t, note: '' };
}

/**
 * Carte des Astral Prisms : les textes du jeu (description, règle des 3 prismes et
 * de la chaîne, durabilité, fusion, reroll), UN tableau effet × taille de chaîne,
 * puis la légende des séries.
 */
export function PrismCard({
  view,
  rows,
  labels,
  elementLabels,
}: {
  view: PrismView;
  /** Lignes affichées (filtre de l'onglet). */
  rows: PrismView['rows'];
  labels: PrismLabels;
  /** Slug d'élément → nom localisé (alt de l'icône). */
  elementLabels: Record<string, string>;
}) {
  const cols = [{ head: '×1', note: '' }, chainHead(labels.chain2, 2), chainHead(labels.chain3, 3)];
  const text = 'text-content-muted text-xs whitespace-pre-line';
  return (
    <div className="card space-y-3 rounded-xl p-4">
      <div className="flex items-center gap-2">
        {view.series[0]?.items[0] && (
          // Tuile représentative : le premier prisme de la première série.
          <img
            src={img.item(view.series[0].items[0].icon)}
            alt=""
            aria-hidden
            className="h-8 w-8"
            width={32}
            height={32}
          />
        )}
        <TableTitle>{labels.title}</TableTitle>
      </div>
      <div className="space-y-1.5">
        <SkillDescription desc={view.desc} className={text} />
        <SkillDescription desc={labels.guide} className={text} />
        <SkillDescription desc={labels.durability} className={text} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {[
          [labels.mergeTitle, labels.merge],
          [labels.rerollTitle, labels.reroll],
        ].map(([title, desc]) => (
          <div key={title} className="border-line-subtle rounded-lg border px-3 py-2">
            <div className="text-content-strong text-xs font-semibold">{title}</div>
            <SkillDescription desc={desc} className={text} />
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-xl border-collapse text-xs">
          <thead>
            <tr className="border-line-subtle border-b">
              <th />
              {cols.map((c) => (
                <th key={c.head} className={`${TH} text-right align-bottom`}>
                  {c.head}
                  {c.note && (
                    <span className="text-content-subtle text-2xs block font-normal normal-case">
                      {c.note}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.stat}
                className="border-line-subtle border-b last:border-b-0"
                data-prism-effect={r.stat}
              >
                <th className="py-1.5 pr-2 text-left font-normal whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    {STAT_ICON[r.key] && (
                      <img
                        src={img.statIcon(STAT_ICON[r.key])}
                        alt=""
                        aria-hidden
                        className="h-4 w-4"
                        width={16}
                        height={16}
                      />
                    )}
                    <span className="text-content-strong font-semibold">{r.effect}</span>
                    <span className="text-content-subtle">{r.label}</span>
                  </span>
                </th>
                {r.values.map((v, i) => (
                  <td
                    key={i}
                    className="text-content-strong px-2 py-1.5 text-right font-mono font-semibold"
                  >
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-line-subtle space-y-1 border-t pt-2 text-xs">
        {view.series.map((s) => (
          <div key={s.content} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-content-subtle font-semibold uppercase">{s.title}</span>
            {s.items.map((it) => (
              <span
                key={it.element}
                className="text-content-muted inline-flex items-center gap-1"
                data-prism-icon={it.icon}
                data-prism-series={`${s.content}-${it.element}`}
              >
                {/* Icône du prisme (une par élément et par série), puis son élément. */}
                <img
                  src={img.item(it.icon)}
                  alt=""
                  aria-hidden
                  className="h-7 w-7"
                  width={28}
                  height={28}
                />
                <img
                  src={img.element(it.element)}
                  alt={elementLabels[it.element] ?? it.element}
                  title={elementLabels[it.element] ?? it.element}
                  className="h-4 w-4"
                  width={16}
                  height={16}
                />
                {it.name}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
