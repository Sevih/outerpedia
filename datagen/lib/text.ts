/**
 * Primitive #2 — résolution de texte localisé.
 *
 * Les tables `Text*` (`TextSystem`, `TextCharacter`, `TextSkill`, …) ont la même
 * forme : une colonne clé (`ID`) et une colonne par langue (`English`, …).
 * Ce module transforme ces lignes en « dict wiki » (une clé par `GAME_LANGS`) et
 * fournit l'index clé → dict, réécrit ~6 fois auparavant (cf. audit).
 */
import { GAME_LANGS, LANG_COLUMNS, emptyDict, type GameLang, type LangDict } from './lang';
import { indexBy, loadTable, tablesStamp, withCaseInsensitiveGet, type Row } from './tables';

// `emptyDict` vit dans `lang.ts` (module pur, importable des tests du site sans
// tirer `tables.ts` et `node:fs`) ; ré-exporté ici pour ses consommateurs historiques.
export { emptyDict, uniformDict } from './lang';

/** Normalise un texte de jeu : trim + apostrophes courbes → droites. */
function clean(s: string | undefined): string {
  return (s ?? '').trim().replace(/[‘’]/g, "'");
}

/**
 * Extrait toutes les langues du jeu d'une ligne (colonnes `English`/`Japanese`/…). `null` si ligne absente.
 *
 * Le jeu écrit « 0 » dans une langue pas traduite (« Critical Strike Set » en
 * français) : lu comme un texte absent, pour que le site se replie sur l'anglais.
 * Un « 0 » que l'anglais dit aussi est un vrai texte ; sans anglais, on n'y touche pas.
 */
export function getLangTexts(row: Row | undefined): LangDict | null {
  if (!row) return null;
  const out = emptyDict();
  for (const lang of GAME_LANGS) out[lang] = clean(row[LANG_COLUMNS[lang]]);
  if (out.en && out.en !== '0')
    for (const lang of GAME_LANGS) if (out[lang] === '0') out[lang] = '';
  return out;
}

/** Comme `getLangTexts` mais renvoie toujours un dict (ligne absente → dict vide). */
export function langDict(row: Row | undefined): LangDict {
  return getLangTexts(row) ?? emptyDict();
}

/** Vrai si au moins une langue du dict est non vide (donnée présente). */
export function hasText(d: LangDict): boolean {
  return GAME_LANGS.some((l) => d[l] !== '');
}

/**
 * Textes du jeu manifestement faux, remplacés à la lecture : `game` est le texte
 * fautif de la langue, `en` l'anglais de la ligne (un même texte sert plusieurs
 * clés). `text` vide : repli sur l'anglais, la règle pour un nom français cassé
 * (sevih, 28/12/2026). Le jour où le jeu le corrige, son texte reprend la main et
 * le build le dit.
 */
const TEXT_FIXES: Record<string, { en: string; lang: GameLang; game: string; text: string }[]> = {
  TextItem: [
    { en: 'Prosciutto', lang: 'fr', game: '- Oui. - Oui.', text: 'Prosciutto' },
    { en: 'Juzumaru Tsunetsugu', lang: 'fr', game: 'Je suis désolée.', text: '' },
  ],
  TextSkill: [{ en: 'Juzumaru Tsunetsugu', lang: 'fr', game: 'Je suis désolée.', text: '' }],
};

/** Applique `TEXT_FIXES` aux textes d'une table (modifiés sur place). */
export function fixTexts(tableName: string, texts: Iterable<LangDict>): void {
  const fixes = TEXT_FIXES[tableName];
  if (!fixes) return;
  const all = [...texts];
  for (const { en, lang, game, text } of fixes) {
    const rows = all.filter((d) => d.en === en);
    const wrong = rows.filter((d) => d[lang] === game);
    for (const d of wrong) d[lang] = text;
    if (rows.length && !wrong.length)
      console.warn(
        `⚠ ${tableName} : le jeu a corrigé « ${en} » (${lang}), ` +
          'remplacement à retirer de datagen/lib/text.ts',
      );
  }
}

/**
 * Un NOM français du jeu remplacé par une réplique commence par un tiret que
 * l'anglais n'a pas (« Perforator » → « - Il est mort. ») : lu comme pas traduit,
 * le site affiche l'anglais. Les descriptions gardent leur texte.
 */
export function dropBrokenNames(texts: Iterable<[string, LangDict]>): void {
  const dash = /^[-–—](?!\s*\d)/; // « -50 % ! » est un vrai nom
  for (const [key, d] of texts)
    if (/_NAME/i.test(key) && d.en && dash.test(d.fr) && !dash.test(d.en)) d.fr = '';
}

// Mémoïsé par table (et colonne clé) sur la mtime du fichier parsé : un build
// appelle `loadTextIndex('TextSystem')` depuis une quinzaine de générateurs, et
// chacun ré-indexait la table entière. L'empreinte suit le refresh .gamedata
// dans le process admin long-running (modèle `curatedKeyCache`). Index et dicts
// sont PARTAGÉS entre appelants : en lecture seule (copier avant de modifier).
const textIndexCache = new Map<string, { index: Map<string, LangDict>; stamp: string }>();

/**
 * Construit l'index d'une table de textes :
 *   clé (colonne `keyCol`, défaut `ID`)  →  `LangDict`
 * Lookup insensible à la casse (dérive `_Lv1` / `_LV1` entre fichiers).
 */
export function loadTextIndex(tableName: string, keyCol = 'ID'): Map<string, LangDict> {
  const cacheKey = `${tableName}|${keyCol}`;
  const stamp = tablesStamp([tableName]);
  const hit = textIndexCache.get(cacheKey);
  if (hit && hit.stamp === stamp) return hit.index;
  const byKey = indexBy(loadTable(tableName), keyCol);
  const out = new Map<string, LangDict>();
  for (const [k, row] of byKey) out.set(k, langDict(row));
  fixTexts(tableName, out.values());
  dropBrokenNames(out);
  const index = withCaseInsensitiveGet(out);
  textIndexCache.set(cacheKey, { index, stamp });
  return index;
}

/** Résout une clé de texte vers son dict localisé (clé absente ou vide → dict vide). */
export function resolveText(
  index: Map<string, LangDict>,
  key: string | undefined | null,
): LangDict {
  if (!key) return emptyDict();
  return index.get(key) ?? emptyDict();
}
