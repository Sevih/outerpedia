import { img } from '@/lib/images';
import { statAbbr } from '@/lib/stats';
import { InlineTooltip } from '@/components/inline/InlineTooltip';
import { renderGameColors } from '@/components/ui/GameText';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import type { StatusI18n } from '@/lib/data/effects';

/** Effet structuré (forme invariante ; les nombres viennent des `vars` du niveau). */
export interface ClientEffect {
  family: string;
  category: string;
  buff?: string;
  stat?: string;
  mode?: 'up' | 'down';
  tooltip?: string;
  /** Symbole CreateText (effet mécanique sans tooltip). */
  label?: string;
  /** D'où vient la chip quand ce n'est pas le skill lui-même (cartes de la fiche
   *  perso, posé par `cardEffects` / `buildChainView`). Absent = le skill. */
  source?: ChipSource;
}

/**
 * SOURCE d'une chip de carte de skill, hors le skill lui-même : un burst
 * (`level` 1..3), un palier de transcendance (`level` = niveau du passif unique
 * qui l'accorde, ≥ 2) ou l'équipement exclusif (`level` = niveau d'objet du
 * passif, 1 ou 10). `also` : les autres natures qui l'accordent aussi (la
 * moins exigeante est la source principale).
 */
export interface ChipSource {
  kind: 'burst' | 'transcend' | 'ee';
  level: number;
  also?: { kind: ChipSource['kind']; level: number }[];
}

/** Ordre des natures pour choisir la moins exigeante (un burst se joue en
 *  combat, l'EE s'équipe, la transcendance demande des copies). */
const KIND_RANK: Record<ChipSource['kind'], number> = { burst: 0, ee: 1, transcend: 2 };

/**
 * Fusion de deux sources NON-BASE d'une même chip : par nature, le niveau le
 * plus bas ; la nature la moins exigeante devient la source, les autres vont
 * dans `also`. (Une chip que le skill donne lui-même n'a pas de source : la base
 * l'emporte, c'est à l'appelant de ne rien fusionner dans ce cas.)
 */
export function mergeChipSource(a: ChipSource, b: ChipSource): ChipSource {
  const best = new Map<ChipSource['kind'], { kind: ChipSource['kind']; level: number }>();
  for (const s of [a, ...(a.also ?? []), b, ...(b.also ?? [])]) {
    const prev = best.get(s.kind);
    if (!prev || s.level < prev.level) best.set(s.kind, { kind: s.kind, level: s.level });
  }
  const [first, ...rest] = [...best.values()].sort((x, y) => KIND_RANK[x.kind] - KIND_RANK[y.kind]);
  return rest.length ? { ...first, also: rest } : first;
}

/** Verrous d'un palier de transcendance de la fiche (ordre du sélecteur). */
export interface TierGate {
  /** Niveau du passif unique atteint à ce palier. */
  skillLevel: number;
  burst2: boolean;
  burst3: boolean;
}

/** Libellés des sources, par clé `kind:level` (`sourceKey`), déjà traduits. */
export interface ChipSourceView {
  labels: Record<string, { badge: string; tip: string }>;
  /** Paliers de la fiche, alignés sur l'index de `TranscendTierContext`. */
  gates?: TierGate[];
}

export const sourceKey = (s: { kind: string; level: number }): string => `${s.kind}:${s.level}`;

/**
 * La source est-elle VERROUILLÉE au palier choisi ? Transcendance : le passif
 * n'a pas encore ce niveau ; burst 2/3 : le palier ne le débloque pas encore
 * (colonnes `burst2`/`burst3` de la table). Burst 1 et EE : jamais.
 */
function isSourceLocked(s: { kind: ChipSource['kind']; level: number }, gate: TierGate): boolean {
  if (s.kind === 'transcend') return gate.skillLevel < s.level;
  if (s.kind === 'burst') return (s.level === 2 && !gate.burst2) || (s.level === 3 && !gate.burst3);
  return false;
}

/** Chip atténuée : TOUTES ses sources sont verrouillées au palier choisi. */
export function isChipLocked(source: ChipSource, gate?: TierGate): boolean {
  if (!gate) return false;
  return [source, ...(source.also ?? [])].every((s) => isSourceLocked(s, gate));
}

/** Statut nommé pré-localisé (référencé par `tooltip` ou `label`). */
export type StatusMap = Record<
  string,
  {
    name: string;
    isDebuff: boolean;
    icon?: string;
    desc?: string;
    /** Ignoré de la version live (curation `hidden`). */
    hidden?: boolean;
  }
>;

/**
 * Tuile d'icône d'effet : fond noir + recoloration buff/debuff (sauf variantes
 * « Interruption », déjà colorées avec leur cadre). Partagée chips + admin.
 *
 * Recoloration par MASQUE DE LUMINANCE : un aplat de la couleur cible masqué
 * par l'image — teinte 100 % UNIFORME quelle que soit la luminosité de l'art
 * (un filtre CSS teinte chaque pixel selon sa clarté → nuances disparates), et
 * le noir (fond opaque de certains sprites) devient transparent.
 */
/**
 * ICÔNE TEINTÉE en buff/debuff — un aplat de couleur masqué par la LUMINANCE de
 * l'art (le noir devient transparent). Empilé ×3 : l'alpha cumulé (1-(1-a)³)
 * relève les arts gris sans cramer les contours. Le `className` porte la TAILLE ;
 * pour un placement absolu, envelopper dans un conteneur positionné.
 *
 * Réutilisé par les chips d'effet (skills de monstres) ET les geas du guild raid.
 */
export function TintedIcon({
  src,
  isDebuff,
  className = 'h-6 w-6',
}: {
  src: string;
  isDebuff: boolean;
  className?: string;
}) {
  const mask: React.CSSProperties = {
    maskImage: `url(${src})`,
    maskMode: 'luminance',
    maskSize: 'contain',
    maskRepeat: 'no-repeat',
    maskPosition: 'center',
    WebkitMaskImage: `url(${src})`,
    WebkitMaskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
  };
  return (
    <span className={`relative inline-block shrink-0 ${className}`}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`absolute inset-0 ${isDebuff ? 'bg-debuff-tint' : 'bg-buff-tint'}`}
          style={mask}
        />
      ))}
    </span>
  );
}

export function EffectIconTile({
  icon,
  isDebuff,
  className = 'h-6 w-6',
}: {
  icon: string;
  isDebuff: boolean;
  className?: string;
}) {
  const src = img.effect(icon);
  // Exception : les icônes « Interruption » gardent leurs couleurs natives.
  const recolor = !icon.includes('Interruption');
  return (
    <span className={`relative inline-block shrink-0 rounded bg-black align-middle ${className}`}>
      {recolor ? (
        <TintedIcon src={src} isDebuff={isDebuff} className="h-full w-full" />
      ) : (
        <img
          src={src}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
    </span>
  );
}

/**
 * Nature d'un effet, RÈGLE UNIQUE partagée affichage ↔ dédup ↔ pills admin : le
 * statut nommé fait foi (`isDebuff` curé) ; à défaut, tout ce qui n'est pas
 * explicitement `buff` (donc `neutral`, `cc`, `debuff`) est traité en DEBUFF.
 * Les deux usages DOIVENT passer par ici : une dédup qui clive autrement que
 * l'affichage (ex. `category === 'debuff'`) fait fusionner deux chips de
 * couleurs opposées (un `neutral` peint en rouge et un `buff` peint en vert).
 */
export function isDebuffEffect(category: string, statusIsDebuff?: boolean): boolean {
  return statusIsDebuff ?? category !== 'buff';
}

/** Libellé d'un effet : statut/mécanique nommé, sinon stat, sinon famille. */
function effectLabel(e: ClientEffect, statuses: StatusMap): string {
  const key = e.tooltip ?? e.label;
  if (key && statuses[key]) return statuses[key].name;
  if (e.stat) return statAbbr(e.stat);
  return e.family;
}

/** Un effet nommé, prêt à afficher (icône, nom et description déjà localisés). */
export interface NamedEffect {
  name: string;
  icon?: string;
  isDebuff: boolean;
  desc?: string;
}

/**
 * Corps du tooltip d'un effet : icône + nom + description du jeu. Rendu UNIQUE
 * des chips de skill ET des tags inline {B/…}/{D/…} (`parse-text`).
 */
export function EffectTooltipBody({
  name,
  icon,
  isDebuff,
  desc,
  note,
}: NamedEffect & { note?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        {icon && <EffectIconTile icon={icon} isDebuff={isDebuff} />}
        <span className="text-sm font-bold text-white">{name}</span>
      </div>
      {/* Texte du jeu : \n littéraux + balises <color=#hex> interprétés. */}
      {desc && (
        <p className="text-xs whitespace-pre-line text-neutral-200">
          {renderGameColors(desc.replace(/\\n/g, '\n'))}
        </p>
      )}
      {/* Source de la chip (burst, transcendance, EE) — cartes de la fiche. */}
      {note && <p className="text-xs font-semibold text-amber-200">{note}</p>}
    </div>
  );
}

/**
 * Effet en ICÔNE SEULE, son nom au survol (ou au clic, au doigt) — la forme des
 * immunités : elles se lisent d'un coup d'œil, et une rangée de pastilles
 * nommées mangerait la moitié du panneau pour dire ce qu'une grille d'icônes dit
 * mieux. Le nom reste atteignable : `title` pour l'accessibilité, tooltip au
 * pointeur, tap sur mobile (InlineTooltip).
 */
export function EffectIconBadge({
  effect,
  className = 'h-7 w-7',
}: {
  effect: NamedEffect;
  className?: string;
}) {
  if (!effect.icon) {
    return (
      <span className={effect.isDebuff ? 'text-debuff text-xs' : 'text-buff text-xs'}>
        {effect.name}
      </span>
    );
  }
  return (
    <InlineTooltip
      content={<EffectTooltipBody {...effect} />}
      bg={effect.isDebuff ? 'bg-debuff-bg' : 'bg-buff-bg'}
    >
      <button type="button" className="cursor-default" title={effect.name}>
        <span className="sr-only">{effect.name}</span>
        <EffectIconTile icon={effect.icon} isDebuff={effect.isDebuff} className={className} />
      </button>
    </InlineTooltip>
  );
}

/**
 * Rangée d'IMMUNITÉS (carte de boss, fiche perso) : ICÔNES SEULES — une immunité
 * se reconnaît à son symbole ; une rangée de pastilles nommées mangerait la
 * ligne. Le nom vient au survol, au tap, et pour les lecteurs d'écran. Une réf
 * non résolue s'affiche en ROUGE (signal d'erreur de contenu, comme parse-text).
 * Les entrées viennent de `resolveImmunities` (`lib/data/boss-view.ts`).
 */
export function ImmunityBadges({
  immunities,
  lang,
}: {
  immunities: { tid: string; effect?: StatusI18n }[];
  lang: Lang;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {immunities.map(({ tid, effect }) =>
        effect ? (
          <EffectIconBadge
            key={tid}
            // Plus discret que les chips de skill (h-7) : une rangée
            // d'immunités est un rappel, pas le sujet de la carte.
            className="h-5 w-5"
            effect={{
              name: lRec(effect.name, lang) || effect.name.en,
              icon: effect.icon,
              isDebuff: effect.isDebuff,
              desc: effect.desc ? lRec(effect.desc, lang) : undefined,
            }}
          />
        ) : (
          <span key={tid} className="text-danger-strong text-xs">
            {tid}
          </span>
        ),
      )}
    </div>
  );
}

/**
 * Pill NUE d'effet (icône + nom) avec emplacement d'ACTIONS en enfants —
 * même visuel qu'EffectChip, pour les surfaces interactives (éditeur de
 * câblage admin : croix, poignée de drag). Les couleurs restent ici, sous
 * l'exception héritée confinée à ce dossier.
 */
export function EffectPillShell({
  icon,
  name,
  isDebuff,
  children,
}: {
  icon?: string;
  name: string;
  isDebuff: boolean;
  children?: React.ReactNode;
}) {
  return (
    <span
      className={`flex items-center gap-1 rounded-md py-0.5 pr-1 pl-0.5 [&_button]:text-white ${
        isDebuff ? 'bg-debuff-bg' : 'bg-buff-bg'
      }`}
    >
      {icon && <EffectIconTile icon={icon} isDebuff={isDebuff} className="h-5 w-5" />}
      <span className="text-3xs font-semibold text-white">{name}</span>
      {children}
    </span>
  );
}

/**
 * Chip d'effet (porté de l'ancien BuffDebuffDisplay) : pill buff/debuff avec icône du
 * jeu recolorée (sauf variantes « Interruption »), NOM SEUL dans la pill — les
 * montants/durées vivent dans la description du skill, comme avant — et
 * tooltip icône + nom + description au survol.
 */
export function EffectChip({
  effect,
  statuses,
  sources,
  gate,
}: {
  effect: ClientEffect;
  statuses: StatusMap;
  /** Libellés des sources (cartes de la fiche) — sans eux, pas de badge. */
  sources?: ChipSourceView;
  /** Palier de transcendance choisi : atténue une chip encore verrouillée. */
  gate?: TierGate;
}) {
  const key = effect.tooltip ?? effect.label;
  const status = key ? statuses[key] : undefined;
  const label = effectLabel(effect, statuses);
  const isDebuff = isDebuffEffect(effect.category, status?.isDebuff);
  const bg = isDebuff ? 'bg-debuff-bg' : 'bg-buff-bg';
  const icon = status?.icon;
  const src = effect.source;
  const badge = src && sources?.labels[sourceKey(src)];
  // Infobulle : la source principale puis les autres natures qui l'accordent.
  const note = badge
    ? [src, ...(src.also ?? [])]
        .map((s) => sources?.labels[sourceKey(s)]?.tip)
        .filter(Boolean)
        .join(' · ')
    : undefined;
  const dimmed = Boolean(badge && isChipLocked(src, gate));

  const pill = (
    <span
      className={`flex items-center gap-1 rounded-md py-0.5 pr-1.5 pl-0.5 ${bg}${dimmed ? 'opacity-40' : ''}`}
    >
      {icon && <EffectIconTile icon={icon} isDebuff={isDebuff} className="h-5 w-5" />}
      <span className="text-3xs font-semibold text-white">{label}</span>
      {badge && (
        <span className="text-2xs rounded bg-black/40 px-1 font-bold text-amber-200" title={note}>
          {badge.badge}
        </span>
      )}
    </span>
  );

  if (!status?.desc && !note) return pill;
  return (
    <InlineTooltip
      content={
        <EffectTooltipBody
          name={status?.name ?? label}
          icon={icon}
          isDebuff={isDebuff}
          desc={status?.desc}
          note={note}
        />
      }
      bg={bg}
    >
      <button type="button" className="cursor-default">
        {pill}
      </button>
    </InlineTooltip>
  );
}

/**
 * Rangée de chips (équivalent de l'ancien BuffDebuffDisplay). Seuls les effets NOMMÉS
 * (tooltip/label) apparaissent — les effets techniques sans nom (bonus de
 * pénétration passif, dégâts proportionnels à une stat…) sont du câblage
 * interne, pas des statuts côté joueur. Les statuts curés `hidden` sont
 * ignorés de la version live.
 */
export function EffectChipsRow({
  effects,
  statuses,
  sources,
  gate,
}: {
  effects: ClientEffect[];
  statuses: StatusMap;
  sources?: ChipSourceView;
  gate?: TierGate;
}) {
  // Dédup par libellé affiché (un skill peut appliquer 2 buffs du même statut,
  // ex. double « Cooldown Reduction »). La variante irremovable COEXISTE avec
  // sa version de base (icônes différentes, comme avant) mais se dédoublonne
  // AUSSI entre elles : le flag entre dans la clé (les passifs world boss
  // appliquent 5 stacks du même « Courage Against Despair » irremovable —
  // une seule chip). La NATURE entre aussi dans la clé : deux statuts
  // homonymes de natures OPPOSÉES sont des statuts distincts côté joueur —
  // la Chimère du Special Request porte « Starving Devil » en buff (1076,
  // sur elle) ET en debuff (1077, sur l'équipe) : deux chips.
  // La SOURCE suit la dédup : deux réfs distinctes au même libellé ne font
  // qu'une chip, et celle-ci perd son badge si l'une vient du skill lui-même
  // (la base l'emporte) ; sinon les sources se fusionnent (`mergeChipSource`).
  const seen = new Map<string, number>();
  const visible: ClientEffect[] = [];
  for (const e of effects) {
    const key = e.tooltip ?? e.label;
    if (!key) continue;
    const status = statuses[key];
    if (status?.hidden) continue;
    const isIrremovable = Boolean(status?.icon?.includes('Interruption'));
    const nature = isDebuffEffect(e.category, status?.isDebuff) ? 'D' : 'B';
    const displayKey = `${isIrremovable ? 'IR|' : ''}${nature}|${status?.name ?? key}`;
    const at = seen.get(displayKey);
    if (at === undefined) {
      seen.set(displayKey, visible.length);
      visible.push(e);
      continue;
    }
    const kept = visible[at];
    if (!kept.source) continue;
    if (!e.source) {
      const rest = { ...kept };
      delete rest.source;
      visible[at] = rest;
    } else visible[at] = { ...kept, source: mergeChipSource(kept.source, e.source) };
  }
  if (!visible.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {visible.map((e, i) => (
        <EffectChip key={i} effect={e} statuses={statuses} sources={sources} gate={gate} />
      ))}
    </div>
  );
}
