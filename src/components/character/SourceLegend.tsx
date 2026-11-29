import type { ClientEffect } from './EffectChips';

/** Une ligne de légende : le badge tel qu'il s'affiche sur la pastille + son sens. */
export interface SourceLegendItem {
  badge: string;
  text: string;
}

/** Légende pré-localisée, générique (sans numéro) pour chaque sorte de badge. */
export type SourceLegendLabels = Record<'burst' | 'transcend' | 'ee' | 'ee10', SourceLegendItem>;

/**
 * Légende des badges de source des pastilles (`Burst N`, `N★`, `EE`, `EE +10`) :
 * seules les sortes PRÉSENTES sur les effets donnés sont listées ; aucune → rien.
 * Composant serveur, mêmes classes que le badge de `EffectChip`.
 */
export function SourceLegend({
  effects,
  labels,
}: {
  effects: ClientEffect[];
  labels?: SourceLegendLabels;
}) {
  if (!labels) return null;
  const present = new Set<keyof SourceLegendLabels>();
  for (const e of effects) {
    if (!e.source) continue;
    for (const s of [e.source, ...(e.source.also ?? [])]) {
      if (s.kind === 'ee') present.add(s.level === 10 ? 'ee10' : 'ee');
      else present.add(s.kind);
    }
  }
  const items = (['burst', 'transcend', 'ee', 'ee10'] as const).filter((k) => present.has(k));
  if (!items.length) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap items-center justify-center gap-x-4 gap-y-1 p-0 text-xs text-zinc-400">
      {items.map((k) => (
        <li key={k} className="flex items-center gap-1.5">
          <span className="text-2xs rounded bg-black/40 px-1 font-bold text-amber-200">
            {labels[k].badge}
          </span>
          <span>{labels[k].text}</span>
        </li>
      ))}
    </ul>
  );
}
