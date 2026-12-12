# Sources des faits du jeu écrits en dur (datagen, 12/12)

Suite de [faits-du-jeu-en-dur.md](faits-du-jeu-en-dur.md), colonne « nouvelle table datagen ». Recherche en lecture
seule dans `.gamedata/parsed` (804) et l'instantané 802 (`outerpedia-gamedata/parsed`), sans code ni build. Pour
chaque famille : table et colonnes, vérification sur un ou deux exemples, sortie `data/generated` qui pourrait
l'accueillir, forme minimale pour le registre `{V/…}` du site ([tag-valeur-V.md](tag-valeur-V.md)).

Écrit au fil de l'eau (quota court) : une famille sans section n'a pas encore été traitée.

## Constat transversal : `GameConfigTemplet` a 200 clés, pas 18

L'inventaire du site en voyait 18 (sans doute un parseur de colonnes). La table parsée en porte environ 200 (`ID`,
`ValueString`), dont beaucoup de faits des guides : `MAX_CHARACTER_LEVEL` 120, `MAX_USER_LEVEL` 70,
`AETHER_BASIC_TIME` 720 (min), `EXPLORATION_REQUIRE_STAMINA` 30, `TOWER_SWEEP_STAMINA_COST` 500,
`MAX_PLAY_COUNT_ELEMENTAL_TOWER` 10, `ADVENTURE_DUNGEON_ENTER_COUNT` 3, `NEED_STAMINA_LUCKY_BOX` 100,
`CHARACTER_PIECE_3` 150, `REALTIME_ARENA_UNLOCK_ACCOUNT_LEVEL` 50, `PRESET_MAX_COUNT` 30, `GEM_REMOVE_COST_1..6`,
`CHAOS_EQUIP_MAX_DURABILITY` 6, etc.

Une sortie existe déjà : `data/generated/damage/config.json` (`{ resVersion, config: { CLÉ: nombre | nombre[] } }`),
par `datagen/damage/config.ts`, avec une liste blanche de 15 clés qui LÈVE si une clé disparaît. C'est la bonne forme
pour le registre `{V/…}` : **élargir la liste blanche** (ou un fichier frère `game-config.json` de même forme si on ne
veut pas mélanger avec le moteur de dégâts) aux clés que les guides citent. Une clé ajoutée = une ligne ; une clé
retirée par le jeu = build rouge, pas un nombre faux sur le site. Recommandation : fichier frère
`data/generated/game-config.json`, même forme, liste blanche à part, unités notées dans le registre du site (‰, min).

## 1. Plafonds et valeurs de base des stats

| Fait du guide (`stats/labels.ts`)           | Source                                                                                                                     | Vérifié                                   | Nature                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------- |
| « base Crit Damage of 150% »                | `CharacterTemplet.CriticalDMGRate_Min/Max` (‰)                                                                             | 1500/1500 sur les 125 héros `2000*` (804) | table, par héros                      |
| « low base Crit Chance »                    | `CharacterTemplet.CriticalRate_Min/Max` (‰)                                                                                | 50/50 sur les 125 : 5 %                   | table, par héros                      |
| « Crit Chance is capped at 100% »           | `CheckProbabilityPermille(CriticalRate)` : au-delà de 1000 ‰, toujours                                                     | spec damage-formula § 5                   | **code client**, pas de table         |
| « Penetration is capped at 100% »           | `ppRate = min(1000, PiercePowerRate)`                                                                                      | spec damage-formula l. 461, 720           | **code client**, pas de table         |
| « floored at −70% (rate floor 0.30) »       | `if rate ≤ 299: rate = 300`                                                                                                | spec damage-formula l. 313                | **code client**                       |
| « hidden random variation of 0-5% » (jauge) | non trouvé dans les tables ; le 50 ‰ de `MAX_ACTION_POINT` (3000) cité par la spec est celui du DoT 2000092, pas le départ | non                                       | à lire dans le code (départ de jauge) |
| Bonus de Burst « +25 Action Points »        | voir `progression.json` (famille facile du site)                                                                           | —                                         | —                                     |

Sortie : les deux valeurs de table sont **déjà dans** `data/generated/damage/characters.json` (stats min/max par
héros, lu par le calculateur). Le registre peut dire « la valeur commune à tous les héros » et rendre `undefined` (donc
rouge) si un héros diverge : `{V/base-crit-damage}` = 150 (‰ / 10). Pas de nouveau fichier.

Les trois plafonds de code ne sont dans aucune table : ils ne bougent qu'avec un changement du client. Proposition :
une entrée `clientConstants` écrite à la main dans datagen (`{ critRateCap: 1000, pierceRateCap: 1000,
damageRateFloor: 300 }`, ‰) avec le listing C# en référence (`docs/specs/damage-formula-cs/`), et le contrôle au patch
qui relit déjà les listings (relevé de 108 fichiers au 1.4.23) pour la tenir. Gain faible : à décider par le site ;
laisser en dur est défendable.

## 2. Coûts et revenus en stamina

Il n'y a pas de colonne « StaminaCost » : le coût d'un stage est `DungeonTemplet.RequireTicket = TICKET_STAMINA` +
`RequireValue` (5 252 lignes, mode dans `DungeonMode`). C'est déjà la règle de `very-hard.json` (`stamina` par stage,
`datagen/generators/very-hard.ts:96`).

| Fait du guide (`daily-stamina/labels.ts`)         | Source                                                                                      | Vérifié (804)                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Terminus Isle « 30 Stamina/day »                  | `GameConfigTemplet.EXPLORATION_REQUIRE_STAMINA`                                             | 30 ✓                                                                                   |
| Irregular « 20 Stamina/run (Pursuit, Very Hard) » | `IrregularChaseTemplet.OwnerStamina` (liste par `DungeonDifficult`), lignes de difficulté 3 | `0,14,20` : 20 ✓ (le 0 est le premier palier). `JoinStamina` `20,14,10` pour rejoindre |
| Stage 12 « 36 Stamina per 3 bosses »              | `DungeonTemplet` `DM_RAID_1`, `RequireValue` des stages 12 (`5010x012`)                     | 12 × 3 = 36 ✓                                                                          |
| Special Request stage 13 « 480 Stamina/day »      | `DM_RAID_1` / `DM_RAID_2` stage 13 (`50101013`, `50201013`…) : 16 par run                   | 16 ✓ ; le 480 est 16 × 30 runs, un choix du joueur, pas une table                      |
| Story Hard « 50 Stamina/chapter »                 | `DM_NORMAL`, `RequireValue` 10 sur les stages de boss Hard                                  | non vérifié stage par stage (10 × 5 plausible)                                         |
| Tower « 500+ Stamina/month »                      | `DM_TOWER*` 6 à 8 par étage ; `TOWER_SWEEP_STAMINA_COST` 500 (balayage)                     | estimation du guide, à laisser en dur                                                  |
| Total « 510 (990 with Ecology Study) »            | somme 30 + 480 (+ 480)                                                                      | calcul du guide                                                                        |
| Stamina max du compte (si cité)                   | `ExpAccountTemplet.MaxStamina` / `AddStamina` par niveau (Lv 70 : 200, +140)                | —                                                                                      |

Sortie proposée : **nouveau fichier `data/generated/stamina-costs.json`**, petit, par contenu et pas par stage :

```json
{
  "resVersion": "1.11.802",
  "exploration": 30,
  "specialRequest": { "byStage": { "12": 12, "13": 16 } },
  "irregularChase": { "owner": [0, 14, 20], "join": [20, 14, 10] },
  "storyHardBoss": 10,
  "towerSweep": 500
}
```

Chaque valeur est une constante sur toutes les lignes du groupe : le générateur LÈVE si deux stages d'un même groupe
divergent (ex. un stage 13 à 18), au lieu de publier une moyenne. Les pursuits de `IrregularChaseTemplet` ont trois
barèmes (`0,10,15` / `0,12,18` / `0,14,20`, par `DungeonDifficult` 1 à 3) : garder la ligne de difficulté 3 ou les
trois, selon ce que le guide cite. Les faits « 480/day », « 510 », « 500+/month » sont des calculs ou des estimations
du guide : `{V/…}` calculé dans le registre (`16 × 30`) ou laissé en dur.

## 3. Recrutement et mileage

La piste `RecruitItemRecipeTemplet` de l'inventaire ne porte pas le seuil du mileage (c'est la recette de Dimensional
Supply, voir plus bas). Les faits sont ailleurs :

| Fait du guide (`banner-mileage/labels.ts`)                 | Source                                                                                             | Vérifié (804)                                                                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « guaranteed within 100 recruits »                         | `RecruitGroupTemplet.MaxPityRecruitCount` (+ `UsePity`)                                            | 100 sur toutes les bannières à garantie ✓                                                                                                                           |
| « twice at most per banner » (Rate Up, Limited)            | `RecruitGroupTemplet.MaxPityCount`                                                                 | PICKUP, SEASONAL(_SELECTION), OUTER_FES(_SELECTION) : 2 ✓                                                                                                           |
| Premium « once per Demiurge hero »                         | idem                                                                                               | DEMIURGE : 1 ✓                                                                                                                                                      |
| Custom « repeats every 100 recruits, with no limit »       | idem                                                                                               | CUSTOM : `MaxPityCount` 0, 100 ✓ (0 = sans limite)                                                                                                                  |
| « Start Dash … has no guarantee » ; Elemental, Normal      | idem                                                                                               | `UsePity` False ✓                                                                                                                                                   |
| Seuil du mileage (« once you reach the required amount »)  | `ProductTemplet` `ProductCategory = PC_MILEAGE`, `PriceValue` selon `ProductBuyType`               | 200 (PBT_MILEAGE, CUSTOM_PICKUP, ELEMENTAL, DEMIURGE), **150** (PBT_OUTER_FES_MILEAGE) ; gear `PC_MILEAGE_EQUIP` 150                                                |
| Échange du mileage saisonnier / fes en Star Memory         | `GameConfigTemplet.SEASONAL_MILEAGE_EXCHANGE_TO_STAR_MEMORY`, `OUTER_FES_…`                        | 5 et 5                                                                                                                                                              |
| Dimensional Supply « 4/3/2/2 and 4/4/3/2 »                 | `RecruitItemRecipeTemplet` `SubOptionLevel_MIN/MAX` (le parseur les nomme `_unknown_0/1`), base 0  | `3,2,1,1` / `3,3,2,1` sur 154 lignes = 4/3/2/2 et 4/4/3/2 en affichage ✓ ; `SubOptionLevel_Mileage` `3,2,1,1` (le guide dit « entre … » pour le mileage : à relire) |
| « 2% Rate-Up Gear »                                        | `RecruitGradeRecipeTemplet` (`NormalRate`, `ConfirmRate`) du groupe équipement                     | non vérifié ; `recruit.json` lit déjà ces taux pour les héros (`kinds[].rates`)                                                                                     |
| « Recruit x 10 guarantees at least one 2★ »                | `ConfirmRate` de `RecruitGradeRecipeTemplet` (taux du 10e tirage)                                  | non vérifié                                                                                                                                                         |
| « every 150 supplies also grant 100 High-Precision Chips » | non trouvé (ni GameConfig ni Product) ; piste : récompense de compteur du recrutement d'équipement | non trouvé                                                                                                                                                          |
| Durées « 2 weeks », « 2 to 4 weeks »                       | `RecruitGroupTemplet.StartDate/EndDate`, déjà dans `recruit.json.banners` (`start`, `end`)         | constat statistique, pas une valeur : à laisser en dur                                                                                                              |

Sortie : **`data/generated/recruit.json` peut l'accueillir** (le site le lit déjà ; ajout de champs optionnels, rien
à prévenir). Forme minimale, une entrée par `RecruitType`, constante vérifiée sur toutes les bannières du type (le
générateur lève si deux bannières d'un même type divergent) :

```json
"pity": {
  "PICKUP": { "recruits": 100, "maxPerBanner": 2 },
  "DEMIURGE": { "recruits": 100, "maxPerBanner": 1 },
  "CUSTOM": { "recruits": 100, "maxPerBanner": 0 }
},
"mileage": { "PICKUP": 200, "CUSTOM_PICKUP": 200, "DEMIURGE": 200, "ELEMENTAL": 200, "OUTER_FES": 150, "EQUIP": 150 },
"supplySubLevels": { "min": [4, 3, 2, 2], "max": [4, 4, 3, 2] }
```

`supplySubLevels` en niveaux affichés (base 1) pour que le registre n'ait pas de `+1` à faire.

## 4. Revenus d'Ether

Les montants ne sont pas dans les `labels.ts` mais dans `general-guides/ether-income/data.ts` (une ligne par source :
`{ id, amount, ranked?, monthsPerCycle? }`). Les sources classées (`ranked` : arena, guildRaid, worldBoss,
singularity) lisent déjà `ether-rankings.json`. Le reste est tapé.

| Source (`data.ts`)                                                                                                    | Montant tapé | Piste                                                                                                                                                                                                                         | Vérifié                                            |
| --------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Antiparticle generator (2×12h)                                                                                        | 78/j         | `GameConfigTemplet.AETHER_BASIC_TIME` 720 min (le « 12h » ✓) ; `AetherTemplet` par niveau de compte (`BasicReward_0/1`, `SlotReward_0..5` → `RewardTemplet.StaticGroupID`, l'Ether est la colonne `Crystal` d'une récompense) | 12 h ✓ ; 78 non vérifié (groupe statique à suivre) |
| Daily / Weekly Missions                                                                                               | 50 / 150     | `MissionTemplet` + `MissionTaskTemplet` (récompense → `RewardTemplet.Crystal`)                                                                                                                                                | non                                                |
| Check-in mensuel                                                                                                      | 750          | `AttendanceRewardTemplet` / `AttendanceScheduleTemplet`                                                                                                                                                                       | non                                                |
| Free Packs (daily 15, weekly 75, monthly 150)                                                                         | —            | `ProductTemplet` (`PriceValue` 0, `ProductResetType` jour/semaine/mois, `ProductGoodsType/ID/Value`)                                                                                                                          | non                                                |
| Skyward Tower 500, Joint Mission 880, maintenance 400, Mission Event 30, Guild check-in 150, Singularity missions 250 | —            | tables de chaque contenu (Tower, mission d'événement, guilde) ; la maintenance n'est dans aucune table (courrier)                                                                                                             | non                                                |
| « Held once every 2 months »                                                                                          | —            | `content-schedule.json` (guild raid, world boss) a déjà les cycles                                                                                                                                                            | —                                                  |

Faute de quota, cette famille est la moins avancée : une seule valeur confirmée (12 h). La plupart des montants
passent par `RewardTemplet` (colonne `Crystal` ou groupe statique), que `reward-tables.json` sait déjà résoudre :
c'est le bon socle.

Sortie proposée : **nouveau fichier `data/generated/ether-income.json`**, une entrée par `id` de `data.ts`, que le
guide lirait à la place de `amount` (pas besoin de `{V/…}` : c'est une table de données, pas une phrase) :

```json
{
  "resVersion": "1.11.802",
  "sources": { "daily.antiparticle": 78, "daily.missions": 50, "weekly.missions": 150 }
}
```

Une source qu'aucune table ne porte (maintenance, coupons, événements) reste tapée dans `data.ts` ; le générateur ne
publie que ce qu'il résout et lève si une source connue disparaît. Avant de coder : suivre une à une les chaînes
récompense → `Crystal`, en commençant par Antiparticle et les missions.

## 5. Plafonds d'équipement restants

| Fait du guide (`gear/labels.ts`)                           | Source                                                                                                                                                                | Vérifié                                                                               | Déjà généré                                           |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| « Upgrade Level: from 0 to +10 (or +15 with Singularity) » | `ItemEnchantTemplet` ; Singularity `SingularityEquipEnchantTemplet`                                                                                                   | `enhance.json` : `maxEnhance` 10, `singularity.addLevels` 5 ✓                         | oui : `equipment/enhance.json`                        |
| « Breakthrough: from T0 to T4 »                            | `ItemBreakLimitTemplet` `Price1..4` / `Factor1..4`                                                                                                                    | 4 paliers par (étoile, grade) ✓                                                       | oui : `equipment/breakLimits.json` (`factors.length`) |
| « Star Level 1★ to 6★ », « Reforge Level 1★ to 6★ »        | `ItemBreakLimitTemplet.BasicStar` (1 à 6) ; reforge : `singularity.addReforge` 3 en plus                                                                              | étoiles 1 à 6 ✓                                                                       | en partie (`breakLimits` clés `étoile                 | grade`) |
| « max 3 yellow segments » (4 pour quelques sources)        | `ItemSubOptionLevelTemplet` (16 lignes, 4 groupes ; `GameConfig.SUB_OPTION_GROUP_ID` = 4) : `Level` 0 à 3 = 1 à 4 segments jaunes, `Rate` (sur 1 000 000), `MaxCount` | voir « Segments jaunes » ci-dessous : 4/3/3/3 au tirage, 4/4/3/3 par récompense fixée | non                                                   |
| Dimensional Supply 4/3/2/2 et 4/4/3/2                      | voir famille 3 (`RecruitItemRecipeTemplet`)                                                                                                                           | ✓                                                                                     | non                                                   |
| Coût d'activation, chips, cartouches                       | `enhance.json.singularity` (`activation`, `steps`, `reroll`)                                                                                                          | —                                                                                     | oui                                                   |

Sortie : **`equipment/enhance.json` et `breakLimits.json` suffisent** pour +10 / +15 / T4 / 6★ : seules des clés du
registre manquent (`{V/gear-max-enhance}` = `maxEnhance`, `{V/gear-max-enhance-singularity}` = `maxEnhance +
singularity.addLevels`, `{V/gear-max-breakthrough}` = `factors.length` commun à toutes les entrées). Ce sont des faits
« faciles » au sens du site, pas une nouvelle table.

Pour les segments jaunes, ajout optionnel dans `enhance.json` une fois la divergence tranchée :

```json
"subOptionLevels": { "maxYellow": 4, "maxYellowCount": 1, "rates": [31.67, 31.67, 31.67, 5] }
```

### Segments jaunes : règle de sevih et sources (12/12 23:25)

sevih (23:21, relayé par coord) : 4 jaunes au maximum ; hors cas particuliers le plafond est **4/3/3/3**, certaines
pièces (événement, bannière d'équipement, cash shop) vont à **4/4/3/3**. Les tables le disent ainsi :

- **Tirage aléatoire (4/3/3/3)** : `ItemSubOptionLevelTemplet` se lit par sous-option. `Level` 0, 1, 2 (= 1, 2, 3
  jaunes) ont `MaxCount` 4 : toutes les sous-options peuvent y être. `Level` 3 (= 4 jaunes) a `MaxCount` 1 : une seule
  sous-option par objet, tirée à 5 % (`Rate` 50000 sur 1 000 000). D'où 4/3/3/3. La « divergence » plus haut n'en est
  pas une : c'était une lecture fausse de `MaxCount`. Les 4 groupes (`GroupID` 1 à 4) sont identiques ; les objets ou
  récompenses désignent leur groupe par `ItemTemplet.SubOptionGroupID`, `RewardGroupTemplet.RewardEquipSubOptionGroupID`
  (1, 2, 3), `ItemCraftRewardTemplet` / `ItemOptionChangeTemplet` (4, = `GameConfig.SUB_OPTION_GROUP_ID`).
- **Niveaux fixés par récompense (4/4/3/3 et plus)** : `RewardGroupExpansionTemplet` (`MainOptionID`, `SubOptionID`,
  `SubOptionLevel`, base 0). 128 lignes en `3,3,2,2` (= 4/4/3/3), une en `3,3,3,3` (ID 126 = **4/4/4/4**, pack
  `ProductPackageGroupTemplet` groupe 610020, à regarder). Elles sont désignées par la colonne `RewardGroupExpansionID`
  de :
  - `ProductTemplet` (cash shop) : 4 produits vers des 4/4/3/3, ex. 1200424 à 1200427, `PC_LIMITCRYSTAL`, 1500
    cristaux ;
  - `ProductPackageGroupTemplet` (packs) : 5 lignes, groupe 100405 (expansions 131 à 134) et 610020 (126) ;
  - `RewardGroupTemplet` (récompenses d'événement, de courrier, de boutique d'événement) : 179 lignes, ex. groupe 30522.
- **Bannière d'équipement (Dimensional Supply)** : `RecruitItemRecipeTemplet.SubOptionLevel_MIN/MAX` (famille 3),
  plafond `3,3,2,1` = 4/4/3/2.

Forme proposée pour `equipment/enhance.json` (remplace l'esquisse ci-dessus) :

```json
"subOptionLevels": { "maxYellow": 4, "maxYellowSubstats": 1, "randomCap": [4, 3, 3, 3] }
```

`randomCap` se calcule (niveau max de `MaxCount` ≥ 4 pour les autres, niveau 3 pour `MaxCount` sous-options) et lève
si les 4 groupes divergent. Le 4/4/3/3 n'est pas une constante du jeu (c'est le contenu de récompenses précises) :
pour le citer, soit le guide le garde en dur, soit le générateur publie `fixedRewardCap` = le plus haut
`SubOptionLevel` trié rencontré dans les expansions (aujourd'hui 4/4/4/4 à cause de l'ID 126, à vérifier avant de
l'afficher).

## Bilan

| Famille                        | Source trouvée                                                     | Sortie                                                                  |
| ------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 1. Plafonds et bases des stats | bases : `CharacterTemplet` ; plafonds : code client (constantes)   | `damage/characters.json` (bases) ; plafonds en dur ou `clientConstants` |
| 2. Stamina                     | `DungeonTemplet.RequireValue`, `IrregularChaseTemplet`, GameConfig | nouveau `stamina-costs.json`                                            |
| 3. Recrutement et mileage      | `RecruitGroupTemplet` (pity), `ProductTemplet` (mileage)           | champs ajoutés à `recruit.json`                                         |
| 4. Ether                       | pistes seulement (12 h confirmé)                                   | nouveau `ether-income.json`, après les chaînes de récompense            |
| 5. Équipement                  | `enhance.json`, `breakLimits.json` ; segments : divergence         | rien de nouveau, des clés de registre                                   |
| Transversal                    | `GameConfigTemplet` (200 clés)                                     | `game-config.json` à liste blanche, forme de `damage/config.json`       |

Manque : « 150 supplies → 100 High-Precision Chips », « 0-5 % de jauge de départ », la plupart des montants d'Ether,
et le pack 4/4/4/4 (expansion 126) à vérifier.
