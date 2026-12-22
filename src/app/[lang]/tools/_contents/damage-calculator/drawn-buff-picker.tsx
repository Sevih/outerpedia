/**
 * Effets de boss TIRÉS AU SORT par le serveur (Chaos Rift, lib
 * content-rules.ts) : le joueur coche ceux de son combat, sans dépasser le
 * nombre que le jeu peut en tirer.
 */
import type { DcDrawnBuff } from './contracts';

export function DrawnBuffPicker({
  buffs,
  max,
  picks,
  onToggle,
  title,
  note,
}: {
  buffs: readonly DcDrawnBuff[];
  max: number;
  picks: readonly string[];
  onToggle: (id: string) => void;
  title: string;
  note: string;
}) {
  if (!buffs.length) return null;
  const full = picks.length >= max;
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-content-subtle font-mono text-[9px] tracking-wide uppercase">
        {title}
      </legend>
      <p className="text-content-subtle text-2xs">{note}</p>
      {buffs.map((b) => {
        const on = picks.includes(b.id);
        const locked = full && !on;
        return (
          <label
            key={b.id}
            className={`flex items-center gap-2 text-xs ${locked ? 'opacity-50' : 'cursor-pointer'}`}
          >
            <input
              type="checkbox"
              checked={on}
              disabled={locked}
              onChange={() => onToggle(b.id)}
              className="accent-accent shrink-0"
            />
            <span className={`min-w-0 flex-1 ${on ? 'text-content' : 'text-content-muted'}`}>
              {b.desc}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
