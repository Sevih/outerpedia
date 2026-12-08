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
}

/** Arme / amulette / talisman (familles) — pré-localisé. */
export interface GearRow {
  id: string;
  slug: string;
  name: string;
  icon: string;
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

// --- équipement Chaos (patch 1.4.23) ------------------------------------------------

/** Une ligne (ou un groupe de lignes au même pool) d'un Reactor, pour la carte. */
export interface ChaosReactorLine {
  /** Nombre de lignes de l'objet qui tirent dans ce pool. */
  count: number;
  /** Une seule option possible. */
  fixed: boolean;
  /** Abréviations des stats possibles (ordre du jeu, sans doublon). */
  keys: string[];
  /** Éléments des options élémentaires du pool. */
  elements: string[];
  /** Ligne fixe : sa valeur (« 10% »). */
  value?: string;
}

export interface ChaosReactorRow {
  id: string;
  slug: string;
  name: string;
  icon: string;
  grade: string;
  gradeLabel: string;
  lines: ChaosReactorLine[];
}

export interface ChaosModuleRow {
  id: string;
  slug: string;
  name: string;
  icon: string;
  grade: string;
  gradeLabel: string;
  classType: string;
  /** Effets possibles, chacun à son niveau le plus fort. */
  effects: { icon: string; level: number; desc: string }[];
}

/** Tableau des Astral Prisms d'un contenu : élément × stat. */
export interface PrismTableView {
  content: string;
  title: string;
  /** Colonnes, dans l'ordre des éléments du jeu (icône de la série). */
  elements: { element: string; icon: string }[];
  rows: {
    stat: string;
    key: string;
    label: string;
    /** Un prisme par colonne d'élément (`null` si le jeu n'en a pas). */
    cells: ({ id: string; name: string } | null)[];
    /** Valeur à chaque niveau (longueur de chaîne). */
    levels: { level: number; value: string }[];
  }[];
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

/** Tableau des gemmes, dans le style du tableau des prismes. */
export function GemTable({ table, stageLabel }: { table: GemTableView; stageLabel: string }) {
  return (
    <div className="card overflow-x-auto rounded-xl p-4">
      <table className="w-full min-w-2xl border-collapse text-xs">
        <thead>
          <tr className="border-line-subtle border-b">
            <th />
            {table.stages.map((st) => (
              <th key={st} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                {stageLabel.replace('{n}', String(st))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.type} className="border-line-subtle border-b last:border-b-0">
              <th className="py-1.5 pr-2 text-left font-semibold whitespace-nowrap">
                <span className="inline-flex items-center gap-1">
                  {STAT_ICON[r.key] && (
                    <img
                      src={img.statIcon(STAT_ICON[r.key])}
                      alt=""
                      aria-hidden
                      className="h-3.5 w-3.5"
                      width={14}
                      height={14}
                    />
                  )}
                  {r.label}
                </span>
              </th>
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
                      <span className="text-content-strong font-mono font-semibold">{c.value}</span>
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
  );
}

/** Tuile d'un objet Chaos : les icônes vivent sous `images/items/`. */
function ChaosTile({
  row,
  classType,
}: {
  row: { icon: string; grade: string; name: string };
  classType?: string;
}) {
  return (
    <EquipmentIcon
      src={img.item(row.icon)}
      grade={row.grade}
      alt={row.name}
      classType={classType}
    />
  );
}

function ChaosHead({
  row,
  classType,
}: {
  row: { slug: string; icon: string; grade: string; name: string; gradeLabel: string };
  classType?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <ChaosTile row={row} classType={classType} />
      <div className="min-w-0 flex-1 space-y-1">
        <Link
          href={`/equipment/${row.slug}` as Route}
          className={`block font-bold hover:underline ${GRADE_TEXT[row.grade] ?? 'text-content-strong'}`}
        >
          {row.name}
        </Link>
        <span className="text-content-subtle text-xs">{row.gradeLabel}</span>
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

/** Carte Chaos Reactor : lignes fixes (stat + valeur) ou tirées (stats possibles). */
export function ChaosReactorCard({
  row,
  randomLabel,
}: {
  row: ChaosReactorRow;
  randomLabel: string;
}) {
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <ChaosHead row={row} />
      <div className="space-y-1.5">
        {row.lines.map((l, i) =>
          l.fixed ? (
            <div key={i} className="flex flex-wrap items-center gap-2 text-xs">
              <MainStatChips stats={l.keys} />
              <span className="text-content-strong font-semibold">{l.value}</span>
              {l.count > 1 && <span className="text-content-subtle">×{l.count}</span>}
            </div>
          ) : (
            <div key={i} className="space-y-1">
              <span className="text-content-strong text-xs font-semibold">
                {randomLabel} ×{l.count}
              </span>
              <MainStatChips stats={l.keys} />
              <ElementIcons elements={l.elements} />
            </div>
          ),
        )}
      </div>
    </div>
  );
}

/** Carte Chaos Module : effets possibles, chacun à son niveau le plus fort. */
export function ChaosModuleCard({ row, lvLabel }: { row: ChaosModuleRow; lvLabel: string }) {
  return (
    <div className="card flex flex-col gap-2 rounded-xl p-4">
      <ChaosHead row={row} classType={row.classType} />
      <div className="space-y-1">
        {row.effects.map((e, i) => (
          <div key={i} className="flex gap-1.5 text-xs">
            {e.icon && (
              <img
                src={img.equipment(e.icon)}
                alt=""
                aria-hidden
                className="h-4 w-4 shrink-0"
                width={16}
                height={16}
              />
            )}
            <span className="text-content-subtle shrink-0 font-semibold">
              {lvLabel}
              {e.level}
            </span>
            <SkillDescription desc={e.desc} className="text-content-muted min-w-0 text-xs" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tableau des Astral Prisms d'un contenu (lignes = stats, colonnes = éléments). */
export function PrismTable({
  table,
  elementLabels,
  lvLabel,
}: {
  table: PrismTableView;
  elementLabels: Record<string, string>;
  lvLabel: string;
}) {
  const levels = table.rows[0]?.levels.map((l) => l.level) ?? [];
  return (
    <div className="card space-y-2 rounded-xl p-4">
      <h4 className="text-content-strong text-sm font-bold">{table.title}</h4>
      <div className="overflow-x-auto">
        <table className="w-full min-w-3xl border-collapse text-xs">
          <thead>
            <tr className="border-line-subtle border-b">
              <th />
              {table.elements.map((e) => (
                <th key={e.element} className="px-2 py-1.5 text-left font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <img
                      src={img.item(e.icon)}
                      alt=""
                      aria-hidden
                      className="h-6 w-6"
                      width={24}
                      height={24}
                    />
                    <img
                      src={img.element(e.element)}
                      alt=""
                      aria-hidden
                      className="h-4 w-4"
                      width={16}
                      height={16}
                    />
                    {elementLabels[e.element] ?? e.element}
                  </span>
                </th>
              ))}
              {levels.map((lv) => (
                <th key={lv} className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">
                  {lvLabel}
                  {lv}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.stat} className="border-line-subtle border-b last:border-b-0">
                <th className="py-1.5 pr-2 text-left font-semibold whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    {STAT_ICON[r.key] && (
                      <img
                        src={img.statIcon(STAT_ICON[r.key])}
                        alt=""
                        aria-hidden
                        className="h-3.5 w-3.5"
                        width={14}
                        height={14}
                      />
                    )}
                    {r.label}
                  </span>
                </th>
                {r.cells.map((c, i) => (
                  <td
                    key={c?.id ?? i}
                    className="text-content-muted px-2 py-1.5"
                    data-prism={c ? c.id : undefined}
                  >
                    {c?.name ?? '—'}
                  </td>
                ))}
                {r.levels.map((l) => (
                  <td
                    key={l.level}
                    className="text-content-strong px-2 py-1.5 text-right font-mono font-semibold"
                  >
                    {l.value}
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
