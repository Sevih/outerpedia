import { InlineTooltip } from './InlineTooltip';

/**
 * Chip de stat partagé (port de l'ancien StatInline) : icône du jeu + nom COMPLET
 * officiel, tooltip avec la description officielle quand le jeu en fournit
 * une (`SYS_STAT_DESC_*`). Pré-localisé par l'appelant (statName/statDesc).
 */
export function StatInline({
  name,
  iconSrc,
  desc,
  color = 'text-stat',
  size = 18,
}: {
  name: string;
  iconSrc?: string;
  desc?: string;
  color?: string;
  size?: number;
}) {
  const body = (
    <span className={`inline-flex items-center gap-1 align-middle ${color}`}>
      {iconSrc && (
        <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
          <img
            src={iconSrc}
            alt=""
            aria-hidden
            width={size}
            height={size}
            className="absolute inset-0 h-full w-full object-contain"
          />
        </span>
      )}
      {name}
    </span>
  );
  if (!desc) return body;
  return (
    <InlineTooltip
      content={
        <div className="flex max-w-64 flex-col gap-1">
          {/* Tooltip sur surface sombre (thème unique) : tokens contenu. */}
          <span className="text-content-strong text-sm font-bold">{name}</span>
          <p className="text-content text-xs whitespace-pre-line">{desc}</p>
        </div>
      }
    >
      <button type="button" className="cursor-default text-left">
        {body}
      </button>
    </InlineTooltip>
  );
}
