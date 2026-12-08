import type { ReactNode } from 'react';
import { GRADE_TEXT, img } from '@/lib/images';
import { STAT_ICON } from '@/lib/stats';
import { SkillDescription } from '@/components/character/SkillDescription';
import type { DetailModel, OptionRank, ReactorLineBlock } from '@/lib/data/equipment-detail';
import { renderGameColors } from '@/components/ui/GameText';
import { EquipmentIcon } from './EquipmentIcon';
import { ElementIcons } from './cards';

/**
 * Fiche d'un Chaos Reactor ou d'un Chaos Module (patch 1.4.23). Composant pur :
 * rien ne s'améliore ici (le site ne modélise pas encore leur progression), la
 * fiche DÉCRIT — lignes et pools d'un Reactor, effets d'un Module, chacun avec
 * ses rangs de tirage en tableau à double entrée (même composant des deux côtés).
 */
export interface ChaosDetailLabels {
  /** Type localisé (« Chaos Reactor »). */
  kind: string;
  /** Titre des lignes fixes (« Fixed »). */
  fixed: string;
  /** Gabarit des lignes tirées, « {n} at random ». */
  atRandom: string;
}

/** Cadre de section, mêmes codes que les modules de la fiche équipement. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-line-subtle bg-surface-raised/80 flex min-w-0 flex-col overflow-hidden rounded-lg border">
      <div className="border-line-subtle bg-surface-base/60 border-b px-3.5 py-2.5">
        <span className="text-content-strong text-xs font-bold tracking-wider uppercase">
          {title}
        </span>
      </div>
      <div className="flex-1 overflow-x-auto p-4">{children}</div>
    </section>
  );
}

function StatLabel({ statKey, label }: { statKey: string; label: string }) {
  return (
    <span className="text-content-strong inline-flex items-center gap-1.5 font-semibold">
      {STAT_ICON[statKey] && (
        <img
          src={img.statIcon(STAT_ICON[statKey])}
          alt=""
          aria-hidden
          className="h-4 w-4 shrink-0"
          width={16}
          height={16}
        />
      )}
      {label}
    </span>
  );
}

/** Une ligne d'un tableau de rangs : option de Reactor ou effet de Module. */
interface RankRow {
  id: string;
  head: ReactNode;
  ranks: OptionRank[];
}

const TH = 'text-content-subtle px-2 py-1.5 text-xs font-semibold whitespace-nowrap uppercase';

/**
 * Rangs de tirage en tableau à double entrée : lignes = options ou effets,
 * colonnes = lettres du jeu présentes, du plus faible au plus fort (E … SSS),
 * cellule = valeur (vide si la ligne n'a pas ce rang). Colonne de tête collante
 * pour le défilement horizontal sur mobile (fond opaque sous md, inutile au-delà).
 * Un seul rang par ligne (lignes fixes, effet fixe) : pas de tableau, la lettre et
 * la valeur à côté de la tête. Pas de chances : le tirage est fait par le serveur, le
 * client ne dit pas comment les poids s'appliquent.
 */
function RankTable({ rows }: { rows: RankRow[] }) {
  const cols = [
    ...new Map(rows.flatMap((r) => r.ranks).map((x) => [x.rank, x.grade])).entries(),
  ].sort((a, b) => b[0] - a[0]);
  if (rows.every((r) => r.ranks.length <= 1)) {
    return (
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex items-start gap-2 text-sm" data-rank-row={r.id}>
            <div className="min-w-0 flex-1">{r.head}</div>
            {r.ranks.map((x) => (
              <span
                key={x.rank}
                className="inline-flex shrink-0 items-baseline gap-1.5"
                data-rank={x.rank}
              >
                <span className="text-xs font-bold">{renderGameColors(x.grade)}</span>
                <span className="text-content-strong font-mono font-semibold">{x.value}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    );
  }
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="border-line-subtle border-b">
          <th className="bg-surface-raised sticky left-0 z-10 md:static md:bg-transparent" />
          {cols.map(([rank, grade]) => (
            <th key={rank} className={`${TH} text-right`} data-rank-col={rank}>
              {renderGameColors(grade)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.id}
            className="border-line-subtle border-b last:border-b-0"
            data-rank-row={r.id}
          >
            <th className="bg-surface-raised sticky left-0 z-10 py-1.5 pr-3 text-left font-normal md:static md:bg-transparent">
              {r.head}
            </th>
            {cols.map(([rank]) => {
              const cell = r.ranks.find((x) => x.rank === rank);
              return (
                <td
                  key={rank}
                  className="text-content-strong px-2 py-1.5 text-right font-mono font-semibold whitespace-nowrap"
                  data-rank={cell ? rank : undefined}
                >
                  {cell?.value ?? ''}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReactorBlock({ block, labels }: { block: ReactorLineBlock; labels: ChaosDetailLabels }) {
  const title = block.fixed
    ? labels.fixed
    : labels.atRandom.replace('{n}', String(block.lines.length));
  return (
    <Section title={title}>
      <RankTable
        rows={block.rows.map((r, i) => ({
          id: `${r.key}-${i}`,
          head: (
            // `w-max` : les icônes (max-width: 100 %) comptent dans la largeur de colonne.
            <span className="inline-flex w-max items-center gap-2 whitespace-nowrap">
              <StatLabel statKey={r.key} label={r.label} />
              <ElementIcons elements={r.elements} />
            </span>
          ),
          ranks: r.ranks,
        }))}
      />
    </Section>
  );
}

export function ChaosDetail({ model, labels }: { model: DetailModel; labels: ChaosDetailLabels }) {
  const chaos = model.chaos;
  if (!chaos) return null;
  const classType = model.classLimits.length === 1 ? model.classLimits[0] : undefined;
  const gradeText = GRADE_TEXT[model.grade] ?? 'text-content-strong';
  return (
    <div className="space-y-3.5">
      <div className="bg-surface-raised/60 border-line-subtle flex items-center gap-4 overflow-hidden rounded-xl border p-4 md:p-5">
        <EquipmentIcon
          src={img.item(model.icon)}
          grade={model.grade}
          alt={model.name}
          size={80}
          classType={classType}
        />
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className={`text-2xs font-bold tracking-[0.2em] uppercase ${gradeText}`}>
              {labels.kind}
            </span>
            <span className="text-content-subtle text-xs">{chaos.gradeLabel}</span>
          </div>
          <h1 className={`text-2xl font-bold md:text-3xl ${gradeText}`}>{model.name}</h1>
        </div>
      </div>

      {chaos.reactorLines &&
        // Lignes tirées : un tableau par pool (« 3 at random »). Lignes fixes : une
        // seule section « Fixed », une ligne par option (chacune a son pool d'une
        // option, la liste « Line 1, Line 2 » n'apporte rien).
        [
          ...chaos.reactorLines.filter((b) => !b.fixed),
          ...(chaos.reactorLines.some((b) => b.fixed)
            ? [
                {
                  lines: chaos.reactorLines.filter((b) => b.fixed).flatMap((b) => b.lines),
                  fixed: true,
                  rows: chaos.reactorLines.filter((b) => b.fixed).flatMap((b) => b.rows),
                },
              ]
            : []),
        ].map((b) => <ReactorBlock key={b.lines.join('-')} block={b} labels={labels} />)}

      {chaos.moduleEffects && (
        <Section title={chaos.effectTitle ?? ''}>
          <RankTable
            rows={chaos.moduleEffects.map((e) => ({
              id: e.effect,
              head: (
                <span className="flex max-w-xs min-w-48 items-start gap-2 md:max-w-md">
                  {e.icon && (
                    <img
                      src={img.equipment(e.icon)}
                      alt=""
                      aria-hidden
                      className="h-6 w-6 shrink-0"
                      width={24}
                      height={24}
                    />
                  )}
                  <SkillDescription desc={e.desc} className="text-content-muted text-sm" />
                </span>
              ),
              ranks: e.ranks,
            }))}
          />
        </Section>
      )}
    </div>
  );
}
