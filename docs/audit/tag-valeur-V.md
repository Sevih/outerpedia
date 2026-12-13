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

`transcend.json`, `hero-growth.json`, `equipment/enhance.json` (dont `subOptionLevels`), `equipment/breakLimits.json`,
`game-config.json`, `ether-income.json`, `stamina-costs.json`, `recruit.json`, `equipment/sets.json` (52 clés au 13/12, chacune avec le guide et
la ligne qui citent le fait). Les autres de la colonne « facile » (`reward-tables.json`,
`progression.json`) entreront avec un premier fait réel. `unlock-content.json` a déjà son tag `{U/…}`.

Ajouts de la série guides 1312a (43 → 50 clés) : `transcend-3star-dupe-pieces` (`CHARACTER_PIECE_3`),
`ee-affinity-level` (`hero-growth.eeAffinityLevel`), `gear-singularity-first-level` et
`gear-singularity-last-step-from` (`singularity.steps`), `special-request-stage-13-daily-stamina`
(`stamina-costs.specialRequestLimit`, lu par import direct du JSON : `stamina-costs.ts` n'a pas d'accesseur pour ce
champ), les totaux `daily-stamina-baseline` et `daily-stamina-baseline-with-ecology` (sommes calculées à partir d'autres
clés et constantes, appelées au rendu), et le sweep Origin Hard `story-hard-sweep-bosses`, `-entries`, `-stamina` et
`-daily-stamina`. `affinity-points-level-10` est renommée `affinity-points-ee-unlock` (courbe lue au niveau de l'EE) ;
les quatre `story-hard-boss-*` sont retirées, plus rien ne les lisait.

Puis (13/12, 50 → 52) : `equipment/sets.json` entre dans la liste avec `speed-set-2p-upgraded-percent` (bonus 2 pièces
du Speed Set au palier amélioré) et `speed-set-4p-percent` (bonus 4 pièces de base), cités par le guide Stats.

## Registre et rendu

`src/lib/data/game-values.ts` : `GAME_VALUES: Record<clé, { get: () => number | undefined; format: 'number' |
'percent' }>`.

- `number` : séparateurs alignés sur l'usage majoritaire déjà tapé dans les guides de chaque langue (mesure du 13/12,
  R-091), pour qu'une page ne mélange pas deux styles : 170,000 en en, es, jp, kr et zh (es : 13 virgules contre
  10 points), 170 000 en fr avec une espace insécable (U+00A0) ; décimale en virgule en fr, en point ailleurs.
- `percent` : la valeur est déjà en points de pourcentage, collée au signe dans toutes les langues (5%), comme les
  guides (fr : 401 collés contre 189 espacés). Choix provisoire de la coordination, que sevih peut reprendre.

## Erreurs

Comme les autres tags : clé inconnue, ou `get()` qui rend `undefined` (table changée de forme) → rouge, exception en
mode strict, `checkTag` en erreur dans l'aperçu admin. `plainInlineText(…, lang)` rend le nombre formaté (JSON-LD), la
clé sans langue.

## Coût dans le bundle

Résolution là où `{U/…}` se résout, dans `parse-text` : les tables sont des imports statiques figés au build, déjà
importées par d'autres accesseurs (`transcend.json` pèse peu ; `hero-growth.json` est déjà lu par la page Heroes
Growth). `get()` est rappelé à chaque tag rendu : le calcul est léger (un accès ou une petite somme).

## Trois exemples réels (aucun texte remplacé à ce stade)

| Guide                         | Avant                                                                                            | Après                                                                                                                                                                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beginner-faq/content.ts:209` | « Unlocking a 3-star hero without recruiting them takes 250 hero pieces »                        | « … takes {V/transcend-3star-unlock-pieces} hero pieces » (`byStar.3[0].materials`)                                                                                                                                                                     |
| `beginner-faq/content.ts:217` | « Transcend Steps being 4*, 4+, 5*, 5+, 5++, 6* for 900 total pieces required. »                 | « … for {V/transcend-3star-steps-pieces} total pieces required. » (somme de `byStar.3`, premier palier exclu)                                                                                                                                           |
| `heroes-growth/labels.ts:180` | « Once a hero reaches Lv. 100, you can extend the level cap up to Lv. 120 through Limit Break. » | « Once a hero reaches Lv. {V/limit-break-from-level}, you can extend the level cap up to Lv. {V/character-max-level} … » (`hero-growth.limitBreak.1`, premier `fromLevel` ; `MAX_CHARACTER_LEVEL` de game-config, seule clé du niveau max depuis R-099) |
