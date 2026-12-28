/**
 * Noms des sets d'armure : ceux du jeu, remplacés là où ils sont inutilisables,
 * et leur forme courte (sans le mot « set ») pour nommer un build. PUR.
 */
import { GAME_LANGS, type GameLang, type LangDict } from './lang';

/**
 * Noms du jeu remplacés, par id de groupe de set et par langue. `game` est le nom
 * fautif, tel que `resolveText` le rend (« 0 » = pas traduit, donc vide) : le jour
 * où le jeu le corrige, son nom reprend la main et le build le signale.
 */
const NAME_OVERRIDES: Record<string, Partial<Record<GameLang, { game: string; name: string }>>> = {
  '4': { fr: { game: 'Critique touché Ensemble', name: 'Coup critique' } },
  '12': { fr: { game: '', name: 'Frappe critique' } },
};

/** Le mot « set » de chaque langue, avec sa liaison, en tête ou en fin de nom. */
const SET_WORD: Record<GameLang, RegExp> = {
  en: /\s+set$/i,
  jp: /\s*セット$/,
  kr: /\s*세트$/,
  zh: /\s*套装$/,
  fr: /^(?:ensemble|set)\s+(?:de\s+|d')?|\s+(?:ensemble|set)$/i,
  es: /^(?:conjunto|set)\s+(?:de\s+)?|\s+(?:conjunto|set)$/i,
};

/** Nom servi d'un set : celui du jeu, sauf remplacement encore d'actualité. */
export function setName(id: string, game: LangDict): LangDict {
  const out = { ...game };
  for (const lang of GAME_LANGS) {
    const fix = NAME_OVERRIDES[id]?.[lang];
    if (!fix) continue;
    if (game[lang] === fix.game) out[lang] = fix.name;
    else
      console.warn(
        `⚠ set ${id} : le jeu a changé son nom ${lang} (« ${game[lang]} »), ` +
          'remplacement à retirer de datagen/lib/set-names.ts',
      );
  }
  return out;
}

/** Forme courte d'un nom de set (« Speed Set » → « Speed »), majuscule en tête. */
export function setShortName(name: LangDict): LangDict {
  return Object.fromEntries(
    GAME_LANGS.map((lang) => {
      const short = name[lang].replace(SET_WORD[lang], '');
      return [lang, short.charAt(0).toUpperCase() + short.slice(1)];
    }),
  ) as LangDict;
}
