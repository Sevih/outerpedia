/**
 * Registre des VALEURS DU JEU citables dans un texte par le tag `{V/<clé>}`
 * (cf. `docs/audit/tag-valeur-V.md`). Une clé par fait, mappée vers sa table de
 * `data/generated` et son calcul : le test parcourt toutes les clés, un rouge
 * dit qu'une table a changé de forme. Tables lisibles (liste fermée) :
 * `transcend.json`, `hero-growth.json`.
 */
import type { Lang } from '@/lib/i18n/config';
import { LANGUAGES } from '@/lib/i18n/config';
import { getTranscend } from '@/lib/data/transcend';
import { getHeroGrowth } from '@/lib/data/hero-growth';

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

export const GAME_VALUES: Record<string, GameValue> = {
  // Pièces pour débloquer un héros 3★ sans le recruter (premier palier).
  'transcend-3star-unlock-pieces': { get: () => star3()?.[0]?.materials, format: 'number' },
  // Pièces des paliers suivants (4★ à 6★), le déblocage exclu.
  'transcend-3star-steps-pieces': {
    get: () => {
      const steps = star3();
      if (!steps || steps.length < 2) return undefined;
      return steps.slice(1).reduce((sum, s) => sum + s.materials, 0);
    },
    format: 'number',
  },
  'limit-break-from-level': { get: () => limitBreak()?.[0]?.fromLevel, format: 'number' },
  'limit-break-max-level': { get: () => limitBreak()?.at(-1)?.toLevel, format: 'number' },
};

const PERCENT_SPACE: Record<Lang, string> = {
  en: '',
  fr: ' ',
  es: ' ',
  jp: '',
  kr: '',
  zh: '',
};

/**
 * Valeur du jeu en texte, dans la langue de la page (séparateur de milliers de
 * la langue). `undefined` : clé inconnue ou table changée de forme.
 */
export function gameValueText(key: string, lang: Lang): string | undefined {
  const entry = GAME_VALUES[key.trim()];
  const value = entry?.get();
  if (entry === undefined || typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const n = value.toLocaleString(LANGUAGES[lang].htmlLang);
  return entry.format === 'percent' ? `${n}${PERCENT_SPACE[lang]}%` : n;
}
