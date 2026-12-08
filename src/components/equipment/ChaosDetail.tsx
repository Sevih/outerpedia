import type { ReactNode } from 'react';
import { GRADE_TEXT, img } from '@/lib/images';
import { STAT_ICON } from '@/lib/stats';
import { SkillDescription } from '@/components/character/SkillDescription';
import type { DetailModel, ReactorLineBlock } from '@/lib/data/equipment-detail';
import { EquipmentIcon } from './EquipmentIcon';
import { ElementIcons } from './cards';

/**
 * Fiche d'un Chaos Reactor ou d'un Chaos Module (patch 1.4.23). Composant pur :
 * rien ne s'améliore ici (le site ne modélise pas encore leur progression), la
 * fiche DÉCRIT — lignes et pools d'un Reactor, effets d'un Module, chacun avec
 * ses rangs de tirage du plus faible au plus fort (mêmes chips des deux côtés).
 */
export interface ChaosDetailLabels {
  /** Type localisé (« Chaos Reactor »). */
  kind: string;
  /** Gabarit « Line {n} ». */
  line: string;
  fixed: string;
  random: string;
  /** Libellé des rangs de tirage (« Grade »), Reactor comme Module. */
  grade: string;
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

/**
 * Rangs de tirage d'une option (Reactor) ou d'un effet (Module), du plus faible au
 * plus fort : « Grade 10 2% » … « Grade 1 20% ». Pas de chances : le tirage est
 * fait par le serveur, le client ne dit pas comment les poids s'appliquent.
 */
function RankChips({ ranks, label }: { ranks: { rank: number; value: string }[]; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ranks.map((r) => (
        <span
          key={r.rank}
          className="border-line-subtle bg-surface-base inline-flex items-baseline gap-1 rounded border px-1.5 py-0.5 text-xs"
          data-rank={r.rank}
        >
          <span className="text-content-subtle">
            {label} {r.rank}
          </span>
          <span className="text-content-strong font-mono font-semibold">{r.value}</span>
        </span>
      ))}
    </div>
  );
}

function ReactorBlock({ block, labels }: { block: ReactorLineBlock; labels: ChaosDetailLabels }) {
  const title = `${block.lines.map((n) => labels.line.replace('{n}', String(n))).join(', ')} · ${
    block.fixed ? labels.fixed : labels.random
  }`;
  return (
    <Section title={title}>
      <div className="space-y-3">
        {block.rows.map((r, i) => (
          <div key={i} className="space-y-1.5" data-reactor-option={r.key}>
            <div className="flex items-center gap-2 text-sm">
              <StatLabel statKey={r.key} label={r.label} />
              <ElementIcons elements={r.elements} />
            </div>
            <RankChips ranks={r.ranks} label={labels.grade} />
          </div>
        ))}
      </div>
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

      {chaos.reactorLines && (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {chaos.reactorLines.map((b) => (
            // Bloc tiré : une option par ligne et jusqu'à dix rangs, pleine largeur.
            <div key={b.lines.join('-')} className={b.fixed ? 'grid' : 'grid md:col-span-2'}>
              <ReactorBlock block={b} labels={labels} />
            </div>
          ))}
        </div>
      )}

      {chaos.moduleEffects && (
        <Section title={chaos.effectTitle ?? ''}>
          <div className="space-y-4">
            {chaos.moduleEffects.map((e) => (
              <div key={e.effect} className="space-y-2">
                <div className="flex items-start gap-2">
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
                </div>
                <RankChips ranks={e.ranks} label={labels.grade} />
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
