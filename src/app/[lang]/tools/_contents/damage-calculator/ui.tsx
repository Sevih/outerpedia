'use client';

/**
 * Briques d'affichage du Damage Calculator — composants de présentation
 * PARTAGÉS entre le composant principal et les pickers (cartes, steppers,
 * modales, portraits, pickers de perso). Extrait de
 * `DamageCalculatorBrowser.tsx` le 25/08/2026 (découpage
 * mécanique, contenu inchangé).
 */
import { useState, type ReactNode } from 'react';
import { img, CLASS_ORDER, ELEMENT_ORDER, transcendStarRow } from '@/lib/images';
import { EffectIconTile } from '@/components/character/EffectChips';
import {
  ClassIconPill,
  ElementIconPill,
  SearchField,
} from '@/components/character/filters/FilterAtoms';
import { Modal } from '@/components/ui/Modal';
import { Thumbnail } from '@/components/ui/Thumbnail';
import type { DcChar, DcEffectRef, DcLabels, DcTarget, DcTranscendTier } from './contracts';
import type { BossChipState } from '@/lib/damage/inputs';

export const vars = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`));

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-content-subtle text-2xs font-bold tracking-[0.14em] uppercase">
      {children}
    </span>
  );
}

/** Tag INLINE d'un effet du glossaire : icône + nom, desc officielle en
 *  tooltip — le même rendu pour les conditions (« Target has <tag> ») et les
 *  lignes DoT du Résultat (Sevih 22/08/2026). */
export function EffectRefTag({ r }: { r: DcEffectRef }) {
  return (
    <span
      title={r.desc || r.name}
      className="border-line-subtle bg-surface-sunken/70 text-content inline-flex cursor-help items-center gap-1 rounded border px-1 py-0.5"
    >
      {r.icon && <EffectIconTile icon={r.icon} isDebuff={r.debuff} className="h-3.5 w-3.5" />}
      <span>{r.name}</span>
    </span>
  );
}

export function Card({
  title,
  right,
  children,
}: {
  title: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-line-subtle bg-surface-raised/60 space-y-3 rounded-xl border p-3.5">
      <div className="flex items-center gap-2">
        <Eyebrow>{title}</Eyebrow>
        <span className="flex-1" />
        {right}
      </div>
      {children}
    </section>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  format,
  className,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  /** Classes de POSITION dans le conteneur (ml-auto, shrink-0…). */
  className?: string;
}) {
  const btn =
    'text-content-muted hover:text-accent h-6 w-5 cursor-pointer text-sm leading-none transition';
  return (
    <span
      className={`border-line-subtle bg-surface-sunken/70 inline-flex items-center overflow-hidden rounded-md border ${className ?? ''}`}
    >
      <button
        type="button"
        className={`${btn} border-line-subtle border-r`}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className="text-content min-w-9 px-1 text-center font-mono text-xs font-bold tabular-nums">
        {format ? format(value) : value}
      </span>
      <button
        type="button"
        className={`${btn} border-line-subtle border-l`}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </span>
  );
}

/** Dropdown générique : bouton d'ancrage + recherche + liste déroulante. */
/**
 * Popup de sélection (façon pool du tier-list-maker, mais en modale) : la
 * barre de titre, la croix et le corps défilant, posés DANS la brique `Modal`
 * — qui tient le voile, la boîte nommée, le focus, Échap et le clic hors
 * panneau. Le contenu (recherche, filtres, grille de tuiles) vient de
 * l'appelant.
 */
export function PickerModal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <Modal
      label={title}
      onClose={onClose}
      className="border-line-subtle bg-surface-raised flex max-h-[85dvh] w-full max-w-2xl flex-col rounded-xl border shadow-2xl"
    >
      {/* Le flou du fond est propre à ces popups, le voile de la brique n'en a
          pas : une couche plein écran glissée SOUS le panneau (`-z-10`) le
          porte. Elle laisse passer la souris — un clic à côté du panneau
          atteint le voile, qui ferme. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 backdrop-blur-sm" />
      <div className="border-line-subtle flex items-center gap-2 border-b px-3.5 py-2.5">
        <Eyebrow>{title}</Eyebrow>
        <span className="flex-1" />
        <button
          type="button"
          className="text-content-subtle hover:text-danger cursor-pointer text-sm"
          onClick={onClose}
          aria-label="✕"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">{children}</div>
    </Modal>
  );
}

/**
 * Case carrée de slot (façon jeu) : contenu quand c'est équipé, « ? » sinon —
 * cliquer ouvre la modale de choix, ✕ en coin pour vider (demande Sevih
 * 27/07/2026, en remplacement des ancres en forme de select).
 */
export function SlotTile({
  children,
  onClick,
  onClear,
  clearTitle,
  title,
  large,
}: {
  /** Contenu équipé (icône) — absent = case vide « ? ». */
  children?: React.ReactNode;
  onClick: () => void;
  onClear?: () => void;
  clearTitle?: string;
  title?: string;
  /** 64px (portraits perso/cible — demande Sevih 27/07/2026) vs 48px (gear). */
  large?: boolean;
}) {
  return (
    <span className="relative inline-block shrink-0">
      <button
        type="button"
        title={title}
        onClick={onClick}
        // PAS d'`overflow-hidden` : les portraits posés ici sont des vignettes
        // du jeu, dont l'icône d'élément sort volontairement du cadre (le prefab
        // l'ancre en dehors). Rogner la recadrait en biais.
        className={`border-line-subtle bg-surface-sunken/70 hover:border-accent grid cursor-pointer place-items-center rounded-lg border transition ${
          large ? 'h-16 w-16' : 'h-12 w-12'
        }`}
      >
        {children ?? <span className="text-content-subtle text-lg font-bold">?</span>}
      </button>
      {children && onClear && (
        <button
          type="button"
          className="border-line-subtle bg-surface-overlay text-content-subtle hover:text-danger text-2xs absolute -top-1.5 -right-1.5 grid h-4.5 w-4.5 cursor-pointer place-items-center rounded-full border leading-none"
          onClick={onClear}
          title={clearTitle}
        >
          ✕
        </button>
      )}
    </span>
  );
}

/**
 * Portrait de MONSTRE — LE MÊME rendu partout (cible sélectionnée, listes du
 * picker, vagues du browser story — demande Sevih 06/08/2026).
 *
 * Ce n'est plus qu'un adaptateur : la vignette vient de `Thumbnail`, transcrite
 * du prefab `uimonsterthumbnail`. Ce qu'il portait avant à l'œil est parti avec
 * lui — un fond déduit de la RARETÉ (le jeu le déduit du TYPE, cf. `DcTarget`),
 * une vignette à 92 % du fond au lieu de 122/128, un élément et une classe à
 * 34 % l'un sous l'autre, et un niveau en pastille alors que le jeu l'écrit à nu.
 */
export function MonsterPortrait({
  tg,
  level,
  className,
}: {
  tg: Pick<DcTarget, 'icon' | 'element' | 'cls' | 'type' | 'rarity' | 'name' | 'story'>;
  level?: number;
  className: string;
}) {
  return (
    <Thumbnail
      kind="monster"
      icon={tg.icon}
      type={tg.type}
      stars={tg.rarity}
      element={tg.element}
      cls={tg.cls}
      level={level}
      name={tg.name}
      // Hors histoire les presets sont tous des boss ; en story le rôle vient
      // de la donnée (les renforts n'ont pas la bannière boss).
      boss={!tg.story || tg.story.role === 'boss'}
      className={className}
    />
  );
}

/** Note d'une cible d'infiltration dont l'adv monte tant que des nœuds liés
 *  restent à nettoyer (cf. `DcTarget.advLinked`) — rien pour une autre cible. */
export function AdvLinkedNote({
  target,
  label,
}: {
  target: Pick<DcTarget, 'advLinked'>;
  label: string;
}) {
  return target.advLinked ? <p className="text-content-subtle text-xs">{label}</p> : null;
}

/**
 * Contenus dont les règles propres (réduction de dégâts du boss par rang, par
 * épisode ou par tier) n'arrivent pas encore au moteur : les dégâts y sortent
 * trop haut (docs/audit/damage-calculator-inventaire.md § 3.1). Retirer un mode
 * d'ici le jour où son calcul les compte.
 */
export const UNCOUNTED_RULES_MODES: ReadonlySet<string> = new Set<string>([]);

/**
 * Contenus dont les règles sont comptées mais pas encore contrôlées par un
 * combat en jeu. Retirer un mode d'ici quand une mesure confirme son calcul.
 * Dimensional Singularity (`monad_battle_2`) en est sortie le 21/12, mesurée de
 * E à EX+ (sevih, 21/12 19:06) ; Story Very Hard et Chaos Rift le 22/12
 * (VH 10-5 et Rift tier 1, plancher du taux compris). Un mode qui sort
 * d'`UNCOUNTED_RULES_MODES` avant d'être mesuré passe ici.
 */
export const UNCHECKED_RULES_MODES: ReadonlySet<string> = new Set<string>([]);

/** Avertissement au-dessus des résultats pour une cible de ces contenus. */
export function ContentRulesNote({
  target,
  label,
  uncheckedLabel,
}: {
  target: Pick<DcTarget, 'mode' | 'modeSlug'> | null | undefined;
  label: string;
  uncheckedLabel: string;
}) {
  if (!target) return null;
  const text = UNCOUNTED_RULES_MODES.has(target.modeSlug)
    ? label
    : UNCHECKED_RULES_MODES.has(target.modeSlug)
      ? uncheckedLabel
      : undefined;
  return text !== undefined ? (
    <p
      role="note"
      className="border-warn/30 bg-warn/10 text-warn rounded-lg border px-4 py-2.5 text-sm"
    >
      {vars(text, { mode: target.mode })}
    </p>
  ) : null;
}

/** Nombre de stacks déclaré, borné à `max`. */
export function StackField({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <span className="border-line-subtle bg-surface-sunken/70 focus-within:border-accent flex h-7 w-16 shrink-0 items-center rounded-lg border px-2">
      <input
        type="text"
        inputMode="numeric"
        value={String(value)}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : 0);
        }}
        className="text-content w-full min-w-0 bg-transparent text-right font-mono text-sm font-bold tabular-nums outline-none"
      />
    </span>
  );
}

/** RES de la cible dans `ApplyChancePair` : saisie en manuel, valeur de combat
 *  du spawn en preset (la fiche, quand elle diffère, en infobulle). */
export type ApplyChanceRes =
  | { mode: 'input'; value: string; set: (v: string) => void }
  | { mode: 'value'; text: string; title?: string };

// Libellé de la stat, puis le camp qui la porte (attaquant / cible) dessous.
function ApplyLabel({ stat, side }: { stat: string; side: string }) {
  return (
    <span className="block min-w-0">
      <span className="text-content-subtle text-2xs block truncate font-mono tracking-wide uppercase">
        {stat}
      </span>
      <span className="text-content-subtle/70 text-2xs block truncate">{side}</span>
    </span>
  );
}
const APPLY_INPUT_WRAP =
  'border-line-subtle bg-surface-sunken/70 focus-within:border-accent flex h-8 w-full min-w-0 items-center gap-1 rounded-lg border px-2';
const APPLY_INPUT =
  'text-content w-full min-w-0 flex-1 bg-transparent font-mono text-sm font-bold tabular-nums outline-none';

/**
 * Pose des débuffs : l'EFF de l'attaquant et la RES de la cible côte à côte,
 * dans la carte cible, toujours visibles (décision Sevih 19/10/2026). Seules
 * les lignes DOT lisent la proba de pose aujourd'hui (la note le dit). L'EFF
 * est `disabled` et vide sans attaquant.
 */
export function ApplyChancePair({
  title,
  note,
  attackerLabel,
  targetLabel,
  effLabel,
  resLabel,
  eff,
  res,
}: {
  title: string;
  note: string;
  attackerLabel: string;
  targetLabel: string;
  effLabel: string;
  resLabel: string;
  eff: { value: string; set: (v: string) => void; disabled: boolean };
  res: ApplyChanceRes;
}) {
  return (
    <div className="border-line-subtle bg-surface-sunken/70 space-y-1.5 rounded-lg border p-2">
      <span className="text-content-subtle text-2xs block font-mono tracking-wide uppercase">
        {title}
      </span>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 space-y-1">
          <ApplyLabel stat={effLabel} side={attackerLabel} />
          <span className={APPLY_INPUT_WRAP}>
            <input
              type="text"
              inputMode="decimal"
              disabled={eff.disabled}
              value={eff.disabled ? '' : eff.value}
              onChange={(e) => eff.set(e.target.value)}
              className={`${APPLY_INPUT} disabled:opacity-40`}
            />
          </span>
        </label>
        {res.mode === 'input' ? (
          <label className="min-w-0 space-y-1">
            <ApplyLabel stat={resLabel} side={targetLabel} />
            <span className={APPLY_INPUT_WRAP}>
              <input
                type="text"
                inputMode="decimal"
                value={res.value}
                onChange={(e) => res.set(e.target.value)}
                className={APPLY_INPUT}
              />
            </span>
          </label>
        ) : (
          <div title={res.title} className="min-w-0 space-y-1">
            <ApplyLabel stat={resLabel} side={targetLabel} />
            <span className="text-content flex h-8 items-center px-2 font-mono text-sm font-bold tabular-nums">
              {res.text}
            </span>
            {res.title && <span className="sr-only">{res.title}</span>}
          </div>
        )}
      </div>
      <p className="text-content-subtle text-2xs">{note}</p>
    </div>
  );
}

export const ROW_CLASS =
  'hover:bg-surface-raised/80 flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition';
/** Puits d'une case de saisie. */
export const wellClass = 'border-line-subtle bg-surface-sunken/70 rounded-lg border';

export const SELECT_CLASS =
  'border-line-subtle bg-surface-sunken/70 text-content focus:border-accent h-8 w-full cursor-pointer rounded-lg border px-2 text-xs focus:outline-none';

export function NoMatches({ label }: { label: string }) {
  return <p className="text-content-subtle px-2 py-3 text-center text-xs">{label}</p>;
}

/**
 * Portrait de PERSO du calculateur — l'autre habillage de la même vignette.
 * Adaptateur symétrique de `MonsterPortrait` : `DcChar` porte déjà tout ce que
 * le prefab demande.
 */
export function CharPortrait({ c, className }: { c: DcChar; className: string }) {
  return (
    <Thumbnail
      kind="character"
      id={c.id}
      rarity={c.rarity}
      element={c.element}
      cls={c.cls}
      name={c.label}
      className={className}
    />
  );
}

/**
 * Picker de personnage (attaquant, allié, cible perso) : ancre compacte →
 * MODALE à grille de faces (recherche + filtres élément/classe), comme le pool
 * du tier-list-maker (demande Sevih 27/07/2026 — plus de select).
 */
export function CharPicker({
  chars,
  value,
  onPick,
  onClear,
  placeholder,
  labels,
  aside,
}: {
  chars: DcChar[];
  value: string | null;
  onPick: (id: string) => void;
  onClear?: () => void;
  placeholder: string;
  labels: DcLabels;
  /** Rendu à droite du portrait, sous le nom (slider de transcendance). */
  aside?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [elements, setElements] = useState<string[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const current = value ? chars.find((c) => c.id === value) : undefined;
  const q = search.trim().toLowerCase();
  const filtered = chars.filter(
    (c) =>
      (!q || c.label.toLowerCase().includes(q)) &&
      (!elements.length || elements.includes(c.element)) &&
      (!classes.length || classes.includes(c.cls)),
  );
  const toggle = (set: (fn: (prev: string[]) => string[]) => void, v: string) =>
    set((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  const close = () => {
    setOpen(false);
    setSearch('');
  };
  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <SlotTile
          large
          onClick={() => setOpen(true)}
          onClear={onClear}
          clearTitle={labels.clear}
          title={current?.label ?? placeholder}
        >
          {current ? <CharPortrait c={current} className="h-full w-full" /> : null}
        </SlotTile>
        {current ? (
          <div className="min-w-0 flex-1 space-y-0.5">
            <span className="text-content block text-sm font-semibold wrap-break-word">
              {current.label}
            </span>
            {aside}
          </div>
        ) : (
          <span className="text-content-subtle min-w-0 text-sm wrap-break-word">{placeholder}</span>
        )}
      </div>
      <PickerModal open={open} onClose={close} title={placeholder}>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder={labels.search}
          clearLabel={labels.clearSearch}
        />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1.5">
            {ELEMENT_ORDER.map((el) => (
              <ElementIconPill
                key={el}
                element={el}
                active={elements.includes(el)}
                onClick={() => toggle(setElements, el)}
                size="sm"
              />
            ))}
          </div>
          <div className="flex gap-1.5">
            {CLASS_ORDER.map((cl) => (
              <ClassIconPill
                key={cl}
                classType={cl}
                active={classes.includes(cl)}
                onClick={() => toggle(setClasses, cl)}
                size="sm"
              />
            ))}
          </div>
        </div>
        {filtered.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-1.5">
            {filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                className="group flex cursor-pointer flex-col items-center gap-1"
                title={c.label}
                onClick={() => {
                  onPick(c.id);
                  close();
                }}
              >
                {/* L'anneau de sélection sur un CONTENEUR, pas sur la vignette :
                    elle n'est plus une image carrée qu'on peut border — son
                    icône d'élément déborde volontairement du cadre. */}
                <span
                  className={`rounded-lg ring-2 transition ${
                    c.id === value ? 'ring-accent' : 'group-hover:ring-accent/50 ring-transparent'
                  }`}
                >
                  <CharPortrait c={c} className="h-16 w-16" />
                </span>
                <span className="text-content-muted group-hover:text-content text-2xs w-full text-center leading-tight wrap-break-word">
                  {c.label}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <NoMatches label={labels.noMatches} />
        )}
      </PickerModal>
    </>
  );
}

/**
 * Slider de transcendance — même motif que la fiche perso
 * (`TranscendSlider` d'EeTranscendSection, demande Sevih 27/07/2026), version
 * COMPACTE : les étoiles (légèrement chevauchées) disent tout, pas de libellé
 * ni de texte ; piste fine pilotée au clavier, boutons −/+ souris hors arbre
 * a11y. Tokens du thème, sans les bonus de palier (les stats sont SAISIES ici).
 */
export function TranscendSlider({
  tiers,
  idx,
  onIdx,
}: {
  tiers: DcTranscendTier[];
  idx: number;
  onIdx: (v: number) => void;
}) {
  const i = Math.max(0, Math.min(idx, tiers.length - 1));
  const tier = tiers[i];
  if (!tier) return null;
  const pct = (i / Math.max(1, tiers.length - 1)) * 100;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="flex shrink-0 items-center">
        {transcendStarRow(tier.star, tier.color).map((sprite, j) => (
          <img
            key={j}
            src={img.transcendStar(sprite)}
            alt=""
            aria-hidden
            className="h-4 w-4 drop-shadow-md"
            width={16}
            height={16}
            style={{ marginLeft: j ? -4 : 0 }}
          />
        ))}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <button
          type="button"
          onClick={() => onIdx(Math.max(0, i - 1))}
          className="border-line-subtle text-content-muted hover:bg-surface-raised/80 text-2xs h-4 w-4 cursor-pointer rounded border leading-none"
          aria-hidden
          tabIndex={-1}
        >
          –
        </button>
        <div className="relative flex h-3 flex-1 items-center">
          <div className="bg-surface-sunken absolute inset-x-0 h-0.5 rounded-full" />
          <div className="bg-accent absolute h-0.5 rounded-full" style={{ width: `${pct}%` }} />
          <input
            type="range"
            min={0}
            max={tiers.length - 1}
            step={1}
            value={i}
            onChange={(e) => onIdx(Number(e.target.value))}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            aria-valuetext={tier.label}
          />
          <div
            className="bg-accent absolute h-2 w-2 -translate-x-1/2 rounded-full"
            style={{ left: `${pct}%` }}
          />
        </div>
        <button
          type="button"
          onClick={() => onIdx(Math.min(tiers.length - 1, i + 1))}
          className="border-line-subtle text-content-muted hover:bg-surface-raised/80 text-2xs h-4 w-4 cursor-pointer rounded border leading-none"
          aria-hidden
          tabIndex={-1}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Tag DMG / Support d'un skill (flag `offensive` de la donnée). */
export function SkillTag({ offensive, labels }: { offensive: boolean; labels: DcLabels }) {
  return (
    <span
      className={`text-2xs rounded border px-1.5 py-0.5 font-mono font-bold tracking-wide uppercase ${
        offensive
          ? 'border-danger/40 bg-danger/10 text-danger'
          : 'border-line-subtle bg-surface-sunken/60 text-content-subtle'
      }`}
    >
      {offensive ? labels.skills.dmg : labels.skills.support}
    </span>
  );
}

/** Libellé d'un slot, seul ou suivi de son burst (« S1 · Burst ») : `DA` se lit
 *  « Dual Attack », les autres tels quels. */
export function slotLabel(slot: string, labels: { skills: { dualAttack: string } }): string {
  return slot.replace(/^DA(?![a-z])/i, labels.skills.dualAttack);
}

/** Ce qu'une chip cochée devient quand le boss a un effet sur la même stat :
 *  comptée une fois, ignorée, ou à la place du sien. En clair sous les chips, pas
 *  en infobulle : au téléphone, elle ne s'ouvre pas. */
export function BossChipNotes({
  chips,
  states,
  labels,
}: {
  chips: readonly { key: string; name: string }[];
  states: Readonly<Record<string, BossChipState>> | undefined;
  labels: Readonly<Record<BossChipState, string>>;
}) {
  return chips.map((c) => {
    const state = states?.[c.key];
    if (!state) return null;
    return (
      <p key={c.key} className="text-content-subtle text-2xs">
        {labels[state].replace('{buff}', c.name)}
      </p>
    );
  });
}
