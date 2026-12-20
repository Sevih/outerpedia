/**
 * Geas du Guild Raid : les modificateurs choisis contre le boss principal
 * (lib geas.ts). Une case par geas ; celui dont l'effet dépend d'un état du
 * combat (cible empoisonnée, Précision comparée) montre une seconde case, que
 * le joueur coche quand la condition est remplie (z `cs`).
 */
import { TintedIcon } from '@/components/character/EffectChips';
import type { BossPassiveApplied } from '@/lib/damage/passives';
import { img } from '@/lib/images';
import type { DcGeas } from './contracts';

/** Ajustement du score en clair : ‰ → « −25% ». */
const scoreOf = (points: number): string => `${points > 0 ? '+' : ''}${points / 10}%`;

export function GeasPicker({
  geas,
  picks,
  onToggle,
  entries,
  declared,
  onDeclare,
  title,
  note,
}: {
  geas: readonly DcGeas[];
  picks: readonly string[];
  onToggle: (id: string) => void;
  /** Entrées de boss du rapport : elles disent quelle condition est ouverte. */
  entries: readonly BossPassiveApplied[];
  declared: readonly string[];
  onDeclare: (buffId: string) => void;
  title: string;
  note: string;
}) {
  if (!geas.length) return null;
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-content-subtle font-mono text-[9px] tracking-wide uppercase">
        {title}
      </legend>
      <p className="text-content-subtle text-2xs">{note}</p>
      {geas.map((g) => {
        const on = picks.includes(g.id);
        const open = on
          ? entries.filter((e) => e.added === 'geas' && e.declarable && g.conds?.[e.buffId])
          : [];
        return (
          <div key={g.id} className="space-y-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(g.id)}
                className="accent-accent shrink-0"
              />
              {g.icon && (
                <TintedIcon
                  src={img.geas(g.icon)}
                  isDebuff={g.positive !== true}
                  className="h-5 w-5"
                />
              )}
              <span className={`min-w-0 flex-1 ${on ? 'text-content' : 'text-content-muted'}`}>
                {g.desc}
              </span>
              <span
                className={`shrink-0 font-mono tabular-nums ${g.points >= 0 ? 'text-success' : 'text-danger'}`}
              >
                {scoreOf(g.points)}
              </span>
            </label>
            {open.map((e) => (
              <label
                key={e.buffId}
                className="text-2xs flex cursor-pointer items-center gap-2 pl-5"
              >
                <input
                  type="checkbox"
                  checked={e.active}
                  // Rempli par une chip (poison posé…) : rien à déclarer.
                  disabled={e.active && !declared.includes(e.buffId)}
                  onChange={() => onDeclare(e.buffId)}
                  className="accent-accent shrink-0"
                />
                <span className={e.active ? 'text-content' : 'text-content-subtle'}>
                  {g.conds![e.buffId]}
                </span>
              </label>
            ))}
          </div>
        );
      })}
    </fieldset>
  );
}
