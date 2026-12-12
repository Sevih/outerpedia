/**
 * Registre des VALEURS DU JEU citables dans un texte par le tag `{V/<clé>}`
 * (cf. `docs/audit/tag-valeur-V.md`). Une clé par fait, mappée vers sa table de
 * `data/generated` et son calcul : le test parcourt toutes les clés, un rouge
 * dit qu'une table a changé de forme. Tables lisibles (liste fermée) :
 * `transcend.json`, `hero-growth.json`, `equipment/enhance.json`,
 * `equipment/breakLimits.json`. Chaque clé cite le guide (et la ligne au
 * 12/12, guide `en`) qui écrit ce fait en dur.
 */
import type { Lang } from '@/lib/i18n/config';
import { getTranscend } from '@/lib/data/transcend';
import { getHeroGrowth } from '@/lib/data/hero-growth';
import { getEnhanceRules } from '@/lib/data/equipment-enhance';
import { getBreakLimits } from '@/lib/data/equipment-break-limits';

type GameValueFormat = 'number' | 'percent';

interface GameValue {
  /** `undefined` : la table n'a plus la forme attendue (rendu rouge). */
  get: () => number | undefined;
  format: GameValueFormat;
}

/** Paliers de transcendance d'un héros de rareté de base 3. */
const star3 = () => getTranscend().byStar['3'];
/** Expansion de niveau 100 → 120 ; même barème pour les trois raretés. */
const limitBreak = () => getHeroGrowth().limitBreak['1'];

/** Valeur commune à toutes les lignes, `undefined` si elles divergent. */
function common(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.every((v) => v === values[0]) ? values[0] : undefined;
}

/** Paliers de Breakthrough (T1 à T4) : facteurs par palier, communs à toutes les pièces. */
const breakFactors = () => Object.values(getBreakLimits()).map((b) => b.factors);

export const GAME_VALUES: Record<string, GameValue> = {
  // --- Héros : transcendance, Limit Break, affinité ----------------------
  // Pièces pour débloquer un héros 3★ sans le recruter (premier palier) :
  // beginner-faq/content.ts:209 ; terminology/labels.ts:658.
  'transcend-3star-unlock-pieces': { get: () => star3()?.[0]?.materials, format: 'number' },
  // Pièces des paliers suivants (4★ à 6★), le déblocage exclu : beginner-faq/content.ts:217.
  'transcend-3star-steps-pieces': {
    get: () => {
      const steps = star3();
      if (!steps || steps.length < 2) return undefined;
      return steps.slice(1).reduce((sum, s) => sum + s.materials, 0);
    },
    format: 'number',
  },
  // Pièces d'un palier de transcendance après le déblocage (150, communes à tous) :
  // terminology/labels.ts:658.
  'transcend-3star-step-pieces': {
    get: () => common((star3() ?? []).slice(1).map((s) => s.materials)),
    format: 'number',
  },
  // Étoiles max (6★, l'étoile affichée du dernier palier) : terminology/labels.ts:250, :658, :885.
  'transcend-max-star': { get: () => star3()?.at(-1)?.showStar, format: 'number' },
  // Limit Break, niveau de départ et niveau max : heroes-growth/labels.ts:180 ;
  // terminology/labels.ts:250, :666.
  'limit-break-from-level': { get: () => limitBreak()?.[0]?.fromLevel, format: 'number' },
  'limit-break-max-level': { get: () => limitBreak()?.at(-1)?.toLevel, format: 'number' },
  // Niveau d'affinité max (longueur de la courbe, niveau 1 à n) : heroes-growth/labels.ts:281.
  'affinity-max-level': {
    get: () => getHeroGrowth().affinityCurve.length || undefined,
    format: 'number',
  },
  // Points d'affinité cumulés pour le niveau 10 (déblocage de l'EE) : heroes-growth/labels.ts:256.
  'affinity-points-level-10': { get: () => getHeroGrowth().affinityCurve[9], format: 'number' },

  // --- Équipement ---------------------------------------------------------
  // Niveau d'amélioration max : gear/labels.ts:154, :344, :571, :587, :619 ;
  // heroes-growth/labels.ts:503 ; terminology/labels.ts:544.
  'gear-max-enhance': { get: () => getEnhanceRules().maxEnhance, format: 'number' },
  // Max après Singularity Ascension (+10 + niveaux ajoutés) : gear/labels.ts:154,
  // :344, :571, :627, :662, :679 ; heroes-growth/labels.ts:503 ; terminology/labels.ts:544, :885.
  'gear-singularity-max-enhance': {
    get: () => {
      const r = getEnhanceRules();
      const add = r.singularity?.addLevels;
      return typeof add === 'number' ? r.maxEnhance + add : undefined;
    },
    format: 'number',
  },
  // Paliers d'amélioration ajoutés par l'Ascension (« across 5 steps ») : gear/labels.ts:662.
  'gear-singularity-steps': {
    get: () => getEnhanceRules().singularity?.steps.length,
    format: 'number',
  },
  // Tier max de Breakthrough (T4) : gear/labels.ts:162, :476, :500 ;
  // heroes-growth/labels.ts:535 ; terminology/labels.ts:560.
  'gear-max-tier': { get: () => common(breakFactors().map((f) => f.length)), format: 'number' },
  // Stat principale par tier (+5 %) : gear/labels.ts:500 ; heroes-growth/labels.ts:535 ;
  // terminology/labels.ts:560.
  'gear-tier-main-stat-percent': {
    get: () => {
      const f = common(breakFactors().flat());
      return f === undefined ? undefined : Math.round(f * 10000) / 100;
    },
    format: 'percent',
  },
};

/**
 * Séparateur de milliers de chaque langue, aligné sur l'usage majoritaire déjà
 * tapé dans les guides (mesure du 13/12, R-091) pour qu'une page ne mélange pas
 * deux styles : la virgule partout (es : 13 virgules contre 10 points), sauf fr,
 * où les guides espacent. En fr, une espace insécable (U+00A0, déjà tapée 8 fois
 * sur 26) plutôt qu'une espace simple, pour qu'un nombre ne se coupe pas en fin
 * de ligne ; pas l'espace fine (U+202F) de `toLocaleString('fr')`.
 */
const THOUSANDS: Record<Lang, string> = {
  en: ',',
  fr: '\u00a0',
  es: ',',
  jp: ',',
  kr: ',',
  zh: ',',
};

/** Séparateur décimal : la virgule en fr, le point ailleurs (es groupe déjà par virgule). */
const DECIMAL: Record<Lang, string> = { en: '.', fr: ',', es: '.', jp: '.', kr: '.', zh: '.' };

/**
 * Valeur du jeu en texte, dans la langue de la page (séparateurs de `THOUSANDS`
 * et `DECIMAL`). Le pourcentage est collé au nombre dans toutes les langues,
 * comme dans les guides (« 5% »). `get()` est rappelé à chaque tag : les tables
 * sont des imports figés, le calcul est léger. `undefined` : clé inconnue ou
 * table changée de forme.
 */
export function gameValueText(key: string, lang: Lang): string | undefined {
  const entry = GAME_VALUES[key.trim()];
  const value = entry?.get();
  if (entry === undefined || typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const n = value
    .toLocaleString('en-US', { maximumFractionDigits: 2 })
    .replace(/[,.]/g, (c) => (c === ',' ? THOUSANDS[lang] : DECIMAL[lang]));
  return entry.format === 'percent' ? `${n}%` : n;
}
