# Noms de modes : termes officiels du jeu (22/12/2026)

Décision de sevih (22/12 09:07) : le menu et les libellés suivent les termes officiels du jeu, dans toutes les
langues. L'anglais servait de défaut en français quand le jeu n'avait ni fr ni es. Cela remplace la règle « noms de
modes en anglais en français » de `CONVENTIONS.md` § i18n et de `locales-vs-jeu-2026-11-29.md`.

Source : `TextSystem.json`, tables 1.11.902. Quand le jeu abrège pour la place, on écrit la forme pleine du même
terme. Les slugs et les titres de vidéos ne changent pas.

## Français, avant → après

| Avant                        | Après                                             | Le jeu écrit                                                       |
| ---------------------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| Guild Raid                   | Raid de guilde                                    | « Raid guilde » (titre), « raid de guilde » (phrases)              |
| World Boss                   | Boss mondial                                      | « Boss monde » (titre), « boss mondial » (phrases, noms de saison) |
| Joint Challenge              | Défi commun                                       | « Défi commun » (titre), « défi conjoint » (quelques phrases)      |
| Dimensional Singularity      | Singularité dimensionnelle                        | « Singularité dim. »                                               |
| Skyward Tower                | Tour Skyward                                      | idem                                                               |
| Skyward Tower Hard/Very Hard | Tour Skyward Difficile/Très difficile             | « Nv. diff. », « Très diff. »                                      |
| Elemental Tower              | Tour élémentaire                                  | idem                                                               |
| Monad Gate                   | Porte Monad                                       | idem                                                               |
| Adventure License            | Licence aventure                                  | idem                                                               |
| Weekly Conquest              | Conquête hebdomadaire                             | « Conquête hebdo. »                                                |
| Promotion Challenge          | Défi de promotion                                 | idem                                                               |
| Irregular Extermination      | Projet d'extermination Irregular                  | « Projet extermination Irregular »                                 |
| Pursuit Operation            | Opération de poursuite                            | « Op. poursuite », « op. de pour. »                                |
| Infiltration Operation       | Opération d'infiltration                          | « Op. d'infiltration »                                             |
| Arena                        | Arène                                             | idem                                                               |
| Real-Time Arena              | Arène en direct                                   | idem                                                               |
| Memorial Match               | Match commémoratif                                | « Match commé. »                                                   |
| Terminus Isle                | Île Terminus                                      | « Île terminus »                                                   |
| Terminus Isle … Support Pack | Pack de soutien à l'exploration de l'Île Terminus | idem                                                               |
| Adventure                    | Aventure                                          | idem                                                               |

## Autres langues, avant → après

| Mode                    | jp                                              | kr                                     | zh                                                | es                                                      |
| ----------------------- | ----------------------------------------------- | -------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| Guild Raid              | ギルドレイド → ギルド連合戦                     | 길드 레이드 → 길드 연합전              | 公会突袭, 公会副本, 公会战, 公会Raid → 公会联合战 | Guild Raid, asaltos de gremio → Incursión de Gremio     |
| World Boss              |                                                 |                                        | 世界Boss → 世界首领                               |                                                         |
| Joint Challenge         | 合同チャレンジ, ジョイントチャレンジ → 共同作戦 | 조인트 챌린지 → 합동 챌린지            |                                                   |                                                         |
| Elemental Tower         | 属性の塔, 元素の塔 → エレメンタルタワー         | 속성(의) 탑, 원소의 탑 → 엘레멘탈 타워 | 属性之塔 → 元素之塔                               | Torre Elemental → Elemental Tower (non traduit en jeu)  |
| Skyward Tower           |                                                 |                                        |                                                   | Torres Celestiales → Torres Skyward                     |
| Irregular Extermination | イレギュラー掃討 → イレギュラー殲滅戦           | 이레귤러 소탕 → 이레귤러 섬멸전        | 异形怪 → 异型怪                                   | Exterminio Irregular → Proyecto de Exterminio Irregular |
| Arena                   |                                                 | 아레나 → 결투장                        |                                                   |                                                         |
| Terminus Isle           |                                                 |                                        |                                                   | Isla Terminal → Isla Terminus                           |

jp : le jeu a les deux formes pour Joint Challenge ; 共同作戦 est le titre du mode (`SYS_EVENT_BOSS_TITLE`, celui de
`glossaries.modes`) et la forme de ses phrases.

## Fait par le site : `src/lib/data/guide-categories.ts`

Appliqué le 22/12 (ca097688), chaque libellé et description recontrôlé dans le code le 28/12. Deux écarts avec
la liste ci-dessous : la catégorie `adventure` s'appelle depuis « Origin Story », « Histoire d'origine » en français
(3fe82032, lignes 186 et 194) ; la description de World Boss dit « en Ligue extrême » (ligne 321).

Lignes au commit 8067fa25. Libellés :

| Ligne | Catégorie               | Langue | Avant                   | Après                            |
| ----- | ----------------------- | ------ | ----------------------- | -------------------------------- |
| 186   | adventure               | fr     | Adventure               | Aventure                         |
| 217   | adventure-license       | fr     | Adventure License       | Licence aventure                 |
| 290   | guild-raid              | jp     | ギルドレイド            | ギルド連合戦                     |
| 291   | guild-raid              | kr     | 길드 레이드             | 길드 연합전                      |
| 292   | guild-raid              | zh     | 公会突袭                | 公会联合战                       |
| 293   | guild-raid              | fr     | Guild Raid              | Raid de guilde                   |
| 312   | world-boss              | zh     | 世界Boss                | 世界首领                         |
| 313   | world-boss              | fr     | World Boss              | Boss mondial                     |
| 385   | dimensional-singularity | fr     | Dimensional Singularity | Singularité dimensionnelle       |
| 402   | joint-challenge         | jp     | 合同チャレンジ          | 共同作戦                         |
| 405   | joint-challenge         | fr     | Joint Challenge         | Défi commun                      |
| 466   | irregular-extermination | jp     | イレギュラー掃討        | イレギュラー殲滅戦               |
| 467   | irregular-extermination | kr     | 이레귤러 소탕           | 이레귤러 섬멸전                  |
| 468   | irregular-extermination | zh     | 异形怪歼灭战            | 异型怪歼灭战                     |
| 469   | irregular-extermination | fr     | Irregular Extermination | Projet d'extermination Irregular |
| 470   | irregular-extermination | es     | Exterminio Irregular    | Proyecto de Exterminio Irregular |
| 497   | monad-gate              | fr     | Monad Gate              | Porte Monad                      |
| 525   | skyward-tower           | fr     | Skyward Tower           | Tour Skyward                     |

Descriptions, mêmes remplacements, avec l'article en français :

- 194 (fr) : « les Boss d'Adventure exigeants » → « les Boss d'Aventure exigeants ».
- 225 (fr) : « les combats d'Adventure License, Promotion Fights compris » → « les combats de la Licence aventure, Défis
  de promotion compris ».
- 298 (jp), 299 (kr), 300 (zh) : le nom du mode, comme le libellé.
- 301 (fr) : « pour les Guild Raid » → « pour les Raids de guilde ».
- 321 (fr) : « en World Boss, Extreme League » → « contre les Boss mondiaux, en ligue Extrême ».
- 334 (fr) : « Dimensional Singularity est un mode de fin de jeu accessible depuis Monad Gate en passant en Dimensional
  Singularity Mode. Un Boss Singularity différent » → « La Singularité dimensionnelle est un mode de fin de jeu
  accessible depuis la Porte Monad en passant en mode Singularité dimensionnelle. Un Boss de Singularité différent ».
- 393 (fr) : « Boss de Singularity » → « Boss de Singularité ».
- 413 (fr) : « en Joint Challenge » → « en Défi commun ».
- 476 (zh) : 异形怪歼灭战 → 异型怪歼灭战.
- 477 (fr) : « du mode Irregular Extermination Project » → « du Projet d'extermination Irregular ».
- 505 (fr) : « Guides des stages de Monad Gate » → « Guides des stages de la Porte Monad ».
- 533 (fr) : « pour Skyward Tower et Elemental Towers » → « pour la Tour Skyward et les Tours élémentaires ».

## Hors de ce passage

- `WorldBossInfo.tsx` (site, 99210cca) : en jp, 合同チャレンジ → 共同作戦.
- `CONVENTIONS.md` § i18n : règle remplacée dans la même série.
- `data/curated/characters.json` et `gear-reco.json` (saisie de sevih) : noms de modes alignés sur son accord (22/12
  09:20), rien d'autre.
- `changelog.json` et `events.json` (saisie de sevih) : non touchés.
- Gardés en anglais : « Depth » (Porte Monad), Singularity Ascension dans le texte des guides, noms de boss.
