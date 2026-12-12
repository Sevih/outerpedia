# Tag de valeur `{V/clé}` : conception (12/12)

Suite de [faits-du-jeu-en-dur.md](faits-du-jeu-en-dur.md), colonne « facile » : citer un nombre du jeu que
`data/generated` connaît déjà, pour qu'il suive les tables à chaque patch au lieu d'être tapé.

## Choix : un registre, pas un chemin libre

Un registre (une clé par fait, mappée vers sa table et son calcul) plutôt qu'un chemin du type
`{V/transcend.byStar.3.0.materials}` : un test parcourt toutes les clés et échoue si une table change de forme, au lieu
d'un nombre rouge découvert sur le site. Il permet aussi les faits calculés (une somme, un dernier palier), qu'un chemin
ne sait pas dire.

## Syntaxe

`{V/<clé>}`, clé en kebab-case préfixée par sa table : `{V/transcend-3star-unlock-pieces}`. Pas d'argument : le format
fait partie de l'entrée du registre, pas du texte.

## Tables lisibles au départ (liste fermée)

`transcend.json`, `hero-growth.json`. Les autres de la colonne « facile » (`reward-tables.json`, `progression.json`)
entreront avec un premier fait réel. `unlock-content.json` a déjà son tag `{U/…}`.

## Registre et rendu

`src/lib/data/game-values.ts` : `GAME_VALUES: Record<clé, { get: () => number | undefined; format: 'number' |
'percent' }>`.

- `number` : `toLocaleString` de la langue de la page (`LANGUAGES[lang].htmlLang`, comme `seo.ts`) : 1,150 (en),
  1 150 (fr), 1150 (es, l'espagnol ne groupe pas un nombre à quatre chiffres), 1,150 (jp, kr, zh).
- `percent` : la valeur est déjà en points de pourcentage (25 → 25 %), suffixe selon la langue (25%, 25 %).

## Erreurs

Comme les autres tags : clé inconnue, ou `get()` qui rend `undefined` (table changée de forme) → rouge, exception en
mode strict, `checkTag` en erreur dans l'aperçu admin. `plainInlineText(…, lang)` rend le nombre formaté (JSON-LD), la
clé sans langue.

## Coût dans le bundle

Résolution là où `{U/…}` se résout, dans `parse-text` : les tables sont des imports statiques figés au build, déjà
importées par d'autres accesseurs (`transcend.json` pèse peu ; `hero-growth.json` est déjà lu par la page Heroes
Growth). Les valeurs sont calculées une fois au chargement du module.

## Trois exemples réels (aucun texte remplacé à ce stade)

| Guide                         | Avant                                                                                            | Après                                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beginner-faq/content.ts:209` | « Unlocking a 3-star hero without recruiting them takes 250 hero pieces »                        | « … takes {V/transcend-3star-unlock-pieces} hero pieces » (`byStar.3[0].materials`)                                                                                                             |
| `beginner-faq/content.ts:217` | « Transcend Steps being 4*, 4+, 5*, 5+, 5++, 6* for 900 total pieces required. »                 | « … for {V/transcend-3star-steps-pieces} total pieces required. » (somme de `byStar.3`, premier palier exclu)                                                                                   |
| `heroes-growth/labels.ts:180` | « Once a hero reaches Lv. 100, you can extend the level cap up to Lv. 120 through Limit Break. » | « Once a hero reaches Lv. {V/limit-break-from-level}, you can extend the level cap up to Lv. {V/limit-break-max-level} … » (`hero-growth.limitBreak.1`, premier `fromLevel`, dernier `toLevel`) |
