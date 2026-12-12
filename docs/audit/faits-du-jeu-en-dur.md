# Faits du jeu écrits en dur dans les guides (inventaire, 12/12)

Sondage par grep, en lecture seule, sur `src/app/[lang]/guides/_contents/**` (labels.ts, content.ts, index.tsx,
content.json), lignes `en` seulement (les cinq autres locales multiplient par six). Un échantillon : les chiffres sont
des ordres de grandeur.

## Vue d'ensemble

- Les guides citent déjà beaucoup par tag : environ 8 000 tags (`{I-I/…}`, `{D/…}`, `{B/…}`, `{SK/…}`, `{C/…}`) dans
  65 fichiers. Les noms d'objets, d'effets et de skills sont donc déjà lus dans les tables.
- Les guides généraux (`general-guides/`, `other/`) contiennent environ 400 lignes `en` avec un chiffre et sans tag.
  Environ un tiers (120 à 150) sont des faits du jeu, le reste des exemples, des estimations ou des dates.
- Les guides de mode (boss : world-boss, guild-raid, joint-challenge, special-request, adventure-license…) contiennent
  environ 270 chaînes `en` avec des tours, des seuils en % ou des récompenses. Ce sont des mécaniques de boss.

Fichiers les plus chargés : `general-guides/stats/labels.ts` (86 lignes), `gear/labels.ts` (58),
`beginner-faq/content.ts` (32), `banner-mileage/labels.ts` (25), `terminology/labels.ts` (24),
`daily-stamina/labels.ts` (19), `heroes-growth/labels.ts` (18), `ether-income/labels.ts` (10).

## Par type de fait

| Type                                  | Occ. (en, approx.)                                                                                      | Exemples                                                                                           | Source dans le jeu                                              | Déjà généré ?                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Plafonds et valeurs de base des stats | ~40, stats, terminology                                                                                 | « Crit Chance is capped at 100% », « base Crit Damage of 150% », « Penetration is capped at 100% » | à chercher (GameConfigTemplet n'a que 18 lignes, sans ces clés) | non                                                                    |
| Plafonds d'équipement                 | ~25, gear                                                                                               | « +10 (or +15 with Singularity Ascension) », « T0 to T4 », « max 3 yellow segments »               | ItemSubOptionLevelTemplet (MaxCount), ItemBreakLimitTemplet     | en partie (`data/generated/equipment`)                                 |
| Progression du héros                  | ~25, heroes-growth, beginner-faq                                                                        | « 900 total pieces », « +25 Action Points at battle start », nœuds « up to Lv. 5 »                 | CharacterTranscendentTemplet, CharacterEvolutionStatTemplet     | oui : `transcend.json`, `hero-growth.json`, `progression.json`         |
| Recrutement et mileage                | ~25, banner-mileage                                                                                     | « Every 100 recruits », « Recruit x 10 guarantees at least one 2★ »                                | RecruitItemRecipeTemplet (Mileage), RecruitGroupTemplet         | en partie : `recruit.json` (pools, bannières, pas le seuil du mileage) |
| Coûts et revenus en stamina           | ~20, daily-stamina                                                                                      | « 30 Stamina/day », « 20 Stamina/run (Pursuit, Very Hard) », « 500+ Stamina/month »                | à chercher (aucune clé StaminaCost/UseStamina trouvée)          | non                                                                    |
| Revenus d'Ether                       | ~10, ether-income                                                                                       | « Antiparticle generator (2×12h) », « once every 2 months »                                        | à chercher                                                      | en partie : les `{min}`/`{max}` viennent déjà des données              |
| Récompenses                           | ~30, daily-stamina, monad-gate                                                                          | « Pursuit rewards: 50K Gold, Irregular Cell Type IV… »                                             | RewardGroupTemplet                                              | oui : `reward-tables.json`                                             |
| Conditions de déblocage               | ~20, beginner-faq, adventure                                                                            | renvois à un stage S1H-x-y                                                                         | ContentsOpen / unlock                                           | oui : `unlock-content.json`, tag `{U/…}` en place                      |
| Reset et horaires                     | rares en dur (les 286 « reset/daily/weekly » sont surtout du vocabulaire de boss : « resets on break ») | « Daily », « Weekly »                                                                              | AdventureTemplet, ExplorationTemplet (ResetType)                | en partie : `content-schedule.json` (world boss, guild raid, joint)    |
| Mécaniques de boss                    | ~270, guides de mode                                                                                    | « At 30% HP, the boss enrages for 3 turns », « Boss defense +500 each turn »                       | skills et buffs des monstres                                    | en partie : `monster-skills.json` (textes, pas de valeurs isolées)     |
| Noms de modes ou de contenus          | faible                                                                                                  | les titres viennent déjà de `data/curated/mode-titles.json` et des tags                            | TextSystem                                                      | oui                                                                    |

## Estimation

- **Facile (donnée générée, il ne manque qu'un tag)** : progression du héros (pièces de transcendance, bonus de
  Burst), récompenses (`reward-tables.json`), déblocages (`{U/…}` déjà en place), noms de modes. Environ 60 à 80
  faits, surtout dans heroes-growth, beginner-faq et daily-stamina. Il faut un tag de valeur générique (type
  `{V/table|clé}`) plutôt qu'un tag par donnée.
- **Nouvelle table datagen** : plafonds de stats et valeurs de base, coûts en stamina, seuils du mileage, revenus
  d'Ether, plafonds d'équipement restants. Environ 70 à 100 faits ; les sources sont « à chercher » sauf le mileage
  (RecruitItemRecipeTemplet) et les sous-options (ItemSubOptionLevelTemplet).
- **Pas la peine** : les mécaniques de boss des guides de mode (environ 270 chaînes). Ce sont des phrases de stratégie,
  avec des valeurs prises dans des skills déjà affichés par tag ; une seule mention par boss, qui ne bouge qu'à une
  refonte du boss. Les exemples de calcul (« 2000 DEF, 20% PEN → 1600 ») et les estimations (« about 5 days ») sont
  aussi à laisser.
