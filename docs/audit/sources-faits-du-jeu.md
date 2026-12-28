# Sources des faits du jeu écrits en dur (datagen, 12/12)

Suite de [faits-du-jeu-en-dur.md](faits-du-jeu-en-dur.md), colonne « nouvelle table datagen ». Recherche en lecture
seule dans `.gamedata/parsed` (804) et l'instantané 802 (`outerpedia-gamedata/parsed`) ; deux générateurs en sont
sortis ensuite (`game-config.json`, `ether-income.json`, sections marquées « Fait »). Pour
chaque famille : table et colonnes, vérification sur un ou deux exemples, sortie `data/generated` qui pourrait
l'accueillir, forme minimale pour le registre `{V/…}` du site ([tag-valeur-V.md](tag-valeur-V.md)).

Écrit au fil de l'eau (quota court) : une famille sans section n'a pas encore été traitée.

## Constat transversal : `GameConfigTemplet` a 214 clés, pas 18

L'inventaire du site en voyait 18 (sans doute un parseur de colonnes). La table parsée en porte 214 (`ID`,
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

**Fait (commit « feat(datagen): game-config.json, reglages de GameConfigTemplet cites par les guides »)** : `datagen/generators/game-config.ts` écrit `data/generated/game-config.json` (`{ resVersion,
config }`), liste blanche de quatre clés vérifiées dans les guides : `MAX_CHARACTER_LEVEL` (heroes-growth),
`EXPLORATION_REQUIRE_STAMINA` (daily-stamina), `AETHER_BASIC_TIME` en minutes (ether-income),
`CHAOS_EQUIP_MAX_DURABILITY` (gear). Une clé s'ajoute par une ligne avec son guide. Promu ; trois
clés de plus depuis (`CHARACTER_PIECE_1` à `3`, étape 3 ci-dessous).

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
damageRateFloor: 300 }`, ‰) avec le listing C# en référence (`.gamedata/apk/dumped/listings/`), et le contrôle au patch
qui relit déjà les listings (relevé de 108 fichiers au 1.4.23) pour la tenir. Gain faible : à décider par le site ;
laisser en dur est défendable.

## 2. Coûts et revenus en stamina

Il n'y a pas de colonne « StaminaCost » : le coût d'un stage est `DungeonTemplet.RequireTicket = TICKET_STAMINA` +
`RequireValue` (5 252 lignes, mode dans `DungeonMode`). C'est déjà la règle de `very-hard.json` (`stamina` par stage,
`datagen/generators/very-hard.ts:96`).

| Fait du guide (`daily-stamina/labels.ts`)         | Source                                                                                      | Vérifié (804)                                                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Terminus Isle « 30 Stamina/day »                  | `GameConfigTemplet.EXPLORATION_REQUIRE_STAMINA`                                             | 30 ✓                                                                                                                                 |
| Irregular « 20 Stamina/run (Pursuit, Very Hard) » | `IrregularChaseTemplet.OwnerStamina` (liste par `DungeonDifficult`), lignes de difficulté 3 | `0,14,20` : 20 ✓ (le 0 est le premier palier). `JoinStamina` `20,14,10` pour rejoindre                                               |
| Stage 12 « 36 Stamina per 3 bosses »              | `DungeonTemplet` `DM_RAID_1` / `DM_RAID_2`, `RequireValue` des stages 12                    | **écart** : 12 en `DM_RAID_1` (36 pour 3 ✓), 14 en `DM_RAID_2` (42 pour 3) ; le guide parle des boss d'armure, donc de `DM_RAID_1` ✓ |
| Special Request stage 13 « 480 Stamina/day »      | `DM_RAID_1` / `DM_RAID_2` stage 13 (`50101013`, `50201013`…) : 16 par run                   | 16 ✓ ; le 480 est 16 × 30 runs, un choix du joueur, pas une table                                                                    |
| Story Hard « 50 Stamina/chapter »                 | `DM_NORMAL` d'une zone `AGT_HARD` avec `LimitCount` (boss limités)                          | 10 × 5 entrées ✓ en saisons 1 à 3 (8 × 5 en saison 4), sur deux chapitres par saison seulement (R-100)                               |
| Tower « 500+ Stamina/month »                      | `DM_TOWER*` 6 à 8 par étage ; `TOWER_SWEEP_STAMINA_COST` 500 (balayage)                     | estimation du guide, à laisser en dur                                                                                                |
| Total « 510 (990 with Ecology Study) »            | somme 30 + 480 (+ 480)                                                                      | calcul du guide                                                                                                                      |
| Stamina max du compte (si cité)                   | `ExpAccountTemplet.MaxStamina` / `AddStamina` par niveau (Lv 70 : 200, +140)                | —                                                                                                                                    |

Sortie proposée : **nouveau fichier `data/generated/stamina-costs.json`**, petit, par contenu et pas par stage :

```json
{
  "resVersion": "1.11.802",
  "exploration": 30,
  "specialRequest": {
    "DM_RAID_1": { "byStage": { "12": 12, "13": 16 } },
    "DM_RAID_2": { "byStage": { "12": 14, "13": 16 } }
  },
  "irregularChase": { "owner": [0, 14, 20], "join": [20, 14, 10] },
  "storyHardLimitedBoss": { "1": { "stamina": 10, "dailyLimit": 5, "episodes": [5, 10] } },
  "towerSweep": 500
}
```

Coût par mode puis par stage : les deux Special Requests n'ont pas le même barème (`DM_RAID_1` : 8, 8, 10 ×5, 12 ×5,
16 ; `DM_RAID_2` : 8, 10 ×5, 12 ×3, 14 ×3, 16, stages 1 à 13), et le guide ne cite que le premier pour le stage 12. Modes identifiés (R-107) : `DM_RAID_1` est « Special Request:
Ecology Study » (`SYS_RAID_1_TITLE`), avec les boss d'armure (icônes `CLG_Raid_Armor_*`) ; `DM_RAID_2` est « Special
Request: Identification », avec les boss d'arme.
Chaque valeur est une constante sur toutes les lignes du groupe : le générateur LÈVE si deux stages d'un même groupe
divergent (ex. un stage 13 à 18), au lieu de publier une moyenne. Les pursuits de `IrregularChaseTemplet` ont trois
barèmes (`0,10,15` / `0,12,18` / `0,14,20`, par `DungeonDifficult` 1 à 3) : garder la ligne de difficulté 3 ou les
trois, selon ce que le guide cite. Les faits « 480/day », « 510 », « 500+/month » sont des calculs ou des estimations
du guide : `{V/…}` calculé dans le registre (`16 × 30`) ou laissé en dur.

## 3. Recrutement et mileage

La piste `RecruitItemRecipeTemplet` de l'inventaire ne porte pas le seuil du mileage (c'est la recette de Dimensional
Supply, voir plus bas). Les faits sont ailleurs :

| Fait du guide (`banner-mileage/labels.ts`)                 | Source                                                                                                      | Vérifié (804)                                                                                                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « guaranteed within 100 recruits »                         | `RecruitGroupTemplet.MaxPityRecruitCount` (+ `UsePity`)                                                     | 100 sur toutes les bannières à garantie ✓                                                                                                                           |
| « twice at most per banner » (Rate Up, Limited)            | `RecruitGroupTemplet.MaxPityCount`                                                                          | PICKUP, SEASONAL(_SELECTION), OUTER_FES(_SELECTION) : 2 ✓                                                                                                           |
| Premium « once per Demiurge hero »                         | idem                                                                                                        | DEMIURGE : 1 ✓                                                                                                                                                      |
| Custom « repeats every 100 recruits, with no limit »       | idem                                                                                                        | CUSTOM : `MaxPityCount` 0, 100 ✓ (0 = sans limite)                                                                                                                  |
| « Start Dash … has no guarantee » ; Elemental, Normal      | idem                                                                                                        | `UsePity` False ✓                                                                                                                                                   |
| Seuil du mileage (« once you reach the required amount »)  | `ProductTemplet` `ProductCategory = PC_MILEAGE`, `PriceValue` selon `ProductBuyType`                        | 200 (PBT_MILEAGE, CUSTOM_PICKUP, ELEMENTAL, DEMIURGE), **150** (PBT_OUTER_FES_MILEAGE) ; gear `PC_MILEAGE_EQUIP` 150                                                |
| Échange du mileage saisonnier / fes en Star Memory         | `GameConfigTemplet.SEASONAL_MILEAGE_EXCHANGE_TO_STAR_MEMORY`, `OUTER_FES_…`                                 | 5 et 5                                                                                                                                                              |
| Dimensional Supply « 4/3/2/2 and 4/4/3/2 »                 | `RecruitItemRecipeTemplet` `SubOptionLevel_MIN/MAX` (le parseur les nomme `_unknown_0/1`), base 0           | `3,2,1,1` / `3,3,2,1` sur 154 lignes = 4/3/2/2 et 4/4/3/2 en affichage ✓ ; `SubOptionLevel_Mileage` `3,2,1,1` (le guide dit « entre … » pour le mileage : à relire) |
| « 2% Rate-Up Gear »                                        | `RecruitGradeRecipeTemplet` (`NormalRate`, `ConfirmRate`) du groupe équipement                              | non vérifié ; `recruit.json` lit déjà ces taux pour les héros (`kinds[].rates`)                                                                                     |
| « Recruit x 10 guarantees at least one 2★ »                | `ConfirmRate` de `RecruitGradeRecipeTemplet` (taux du 10e tirage)                                           | non vérifié                                                                                                                                                         |
| « every 150 supplies also grant 100 High-Precision Chips » | constaté en jeu, sevih, 28/12/2026 (compteur « Supply Calls x150 ») ; pas trouvé dans GameConfig ni Product | confirmé ✓                                                                                                                                                          |
| Durées « 2 weeks », « 2 to 4 weeks »                       | `RecruitGroupTemplet.StartDate/EndDate`, déjà dans `recruit.json.banners` (`start`, `end`)                  | constat statistique, pas une valeur : à laisser en dur                                                                                                              |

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

Les montants sont dans `general-guides/ether-income/data.ts` (`{ id, amount, ranked?, monthsPerCycle? }`). Les sources
classées lisent déjà `ether-rankings.json`. Dans les tables, l'Ether est `ASSET_TYPE` 1 (`AT_CRYSTAL`) ou 2
(`AT_CRYSTAL_FREE`, « Free Ether », ce que donnent les récompenses gratuites), ou la colonne `RewardTemplet.Crystal`.
Chaînes suivies (804) :

| Source (`data.ts`)           | Tapé | Chaîne                                                                                                                                                                                                                                       | Table                                                  | Verdict                                                                                |
| ---------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `daily.missions`             | 50   | `MissionTemplet` `MCT_DAILY` : `RewardID_0..4` → `RewardTemplet.Crystal` (paliers 5 + 15 + 30)                                                                                                                                               | 50, les 3 barèmes de niveau                            | ✓                                                                                      |
| `weekly.missions`            | 150  | `MissionTemplet` `MCT_WEEKLY`, palier 150 → `Crystal` 150                                                                                                                                                                                    | 150                                                    | ✓                                                                                      |
| `daily.missionEvent`         | 30   | `MissionTemplet` `MCT_EVENT_DAILY`, palier 5 → `Crystal` 20                                                                                                                                                                                  | 20                                                     | **écart** (l'événement en cours peut différer)                                         |
| `daily.freePack`             | 15   | `ProductTemplet` 100001 (`PRT_DAILY`, `PBT_CASH` sans prix) → `ProductPackageGroupTemplet` groupe 100001, `RIT_ASSET` 2                                                                                                                      | 15                                                     | ✓                                                                                      |
| `weekly.freePack`            | 75   | `ProductTemplet` 100191 (`PRT_WEEKLY`) → paquet 100191                                                                                                                                                                                       | 75                                                     | ✓                                                                                      |
| `monthly.freePack`           | 150  | `ProductTemplet` 100192 (`PRT_MONTHLY`) → paquet 100192                                                                                                                                                                                      | 150                                                    | ✓                                                                                      |
| `weekly.guildCheckin`        | 150  | `AttendanceScheduleTemplet` 4 (`ATT_GUILD`, 7 jours, `Loop`) → `AttendanceRewardTemplet.RewardID` → `RewardTemplet`                                                                                                                          | 150 par cycle de 7 jours                               | ✓                                                                                      |
| `monthly.checkin`            | 750  | `AttendanceScheduleTemplet` 3 (`ATT_NORMAL`, 15 jours, `Loop`)                                                                                                                                                                               | 400 par cycle de 15 jours (≈ 800 sur 30 jours)         | **écart** à faire relire                                                               |
| `daily.antiparticle`         | 78   | `AetherTemplet` par niveau de compte : `BasicReward_0` = Ether par heure (3 au niveau 70), + `FacilityTemplet` `FET_AETHER_BASIC_INCREASE` (+1, +1) ; accumulation max `AETHER_BASIC_TIME` 720 min + `FET_AETHER_TIME` (60 + 60 + 120 + 120) | 3 à 5 par heure, soit 72 à 120 par jour relevé à temps | **écart** : 78 ne se retrouve pas (3,25/h). Code : `CFacilityManager.GetRewardPerHour` |
| `monthly.jointMission`       | 880  | `MissionTaskTemplet` `MCT_EVENT_BOSS` du dernier boss + `EventBossRewardTemplet` `PERSONAL`                                                                                                                                                  | 880                                                    | ✓ (suivi le 27/12)                                                                     |
| `weekly.singularityMissions` | 250  | `MissionTaskTemplet` `MCT_SINGULARITY_WEEKLY` et `MCT_SINGULARITY_WEEKLY_COMPLETE`                                                                                                                                                           | 250                                                    | ✓ (suivi le 27/12)                                                                     |
| `monthly.skywardTower`       | 500  | étage 100, donné une seule fois : pas un revenu mensuel                                                                                                                                                                                      | —                                                      | ligne retirée du guide (sevih, 22/12)                                                  |
| `monthly.maintenance`        | 400  | courrier, aucune table                                                                                                                                                                                                                       | —                                                      | reste tapé                                                                             |

Le générateur d'antiparticules ne passe pas par ses `SlotReward_0..5` pour l'Ether (ce sont l'Effectium, l'EXP, les
matériaux, l'or : `GetRewardID`) ; `BasicReward_1` est la production de points (`POINT`).

Sortie proposée : **nouveau fichier `data/generated/ether-income.json`**, une entrée par `id` de `data.ts` que le
générateur sait résoudre, avec sa chaîne :

```json
{
  "resVersion": "1.11.802",
  "sources": {
    "daily.missions": 50,
    "weekly.missions": 150,
    "daily.freePack": 15,
    "weekly.freePack": 75,
    "monthly.freePack": 150,
    "weekly.guildCheckin": 150,
    "checkinCycle": { "days": 15, "ether": 400 },
    "antiparticlePerHour": { "base": 3, "upgrades": 2, "maxHoursBase": 12 }
  }
}
```

Le guide lirait ces valeurs à la place de `amount` (c'est une table de données, pas une phrase : pas de `{V/…}`). Les
produits et calendriers se désignent par leur ID (100001, 100191, 100192, présences 3 et 4) : le générateur lève si
l'un disparaît ou ne donne plus d'Ether, au lieu de publier 0. Avant de coder, à trancher avec sevih : les trois écarts
(Mission Event 30 / 20, présence 750 / 800, antiparticules 78 / 72 à 120).

**Fait (commit « feat(datagen): ether-income.json, revenus d'Ether du guide lus dans les tables », décision de sevih 13/12 00:27 : « on s'aligne sur les tables »)** :
`datagen/generators/ether-income.ts` écrit `data/generated/ether-income.json`, une entrée par source d'Ether, dans
l'unité de la table : `daily.missions` 50, `weekly.missions` 150, `daily.missionEvent` 20 (par palier complet ; si le patch n'a pas de mission d'événement quotidienne, la dernière valeur promue est reprise avec
un avertissement du build et `missionEventSince` dit de quelle version elle vient ; `null` seulement au premier build,
R-086 révisé par sevih le 13/12 09:57),
`daily/weekly/monthly.freePack` 15 / 75 / 150 (par achat), `weekly.guildCheckin` `{ cycleDays: 7, ether: 150 }`,
`monthly.checkin` `{ cycleDays: 15, ether: 400 }`, `daily.antiparticle` `{ accountLevel: 70, basePerHour: 3,
upgradesPerHour: [1, 1] }`. Pas de « par jour » ni « par mois » : le site calcule. Les trois écarts ci-dessus sont
tranchés en faveur des tables. Promu et lu par le guide (`game-values.ts`).

**Ajouté les 27 et 28/12**, dans le même fichier et lu par le guide : `weekly.singularityMissions` 250,
`monthly.jointMission` 880, `daily.arena` 20 (`PVPArenaTemplet` `RET_DAILY`, les cinq duels quotidiens), `daily.myRoom` 10
(`MissionTaskTemplet` `MCT_MYROOM_DAILY`), `monthly.surveyHub` 500 (`ProductTemplet` 5101, `MaxBuyCount` par mois). Hors
récompenses par rang (`ether-rankings.json`), `monthly.maintenance` est le seul revenu régulier encore estimé à la main.

## 5. Plafonds d'équipement restants

| Fait du guide (`gear/labels.ts`)                           | Source                                                                                                                                                                | Vérifié                                                                               | Déjà généré                                            |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| « Upgrade Level: from 0 to +10 (or +15 with Singularity) » | `ItemEnchantTemplet` ; Singularity `SingularityEquipEnchantTemplet`                                                                                                   | `enhance.json` : `maxEnhance` 10, `singularity.addLevels` 5 ✓                         | oui : `equipment/enhance.json`                         |
| « Breakthrough: from T0 to T4 »                            | `ItemBreakLimitTemplet` `Price1..4` / `Factor1..4`                                                                                                                    | 4 paliers par (étoile, grade) ✓                                                       | oui : `equipment/breakLimits.json` (`factors.length`)  |
| « Star Level 1★ to 6★ », « Reforge Level 1★ to 6★ »        | `ItemBreakLimitTemplet.BasicStar` (1 à 6) ; reforge : `singularity.addReforge` 3 en plus                                                                              | étoiles 1 à 6 ✓                                                                       | en partie (`breakLimits`, une clé par étoile et grade) |
| « max 3 yellow segments » (4 pour quelques sources)        | `ItemSubOptionLevelTemplet` (16 lignes, 4 groupes ; `GameConfig.SUB_OPTION_GROUP_ID` = 4) : `Level` 0 à 3 = 1 à 4 segments jaunes, `Rate` (sur 1 000 000), `MaxCount` | voir « Segments jaunes » ci-dessous : 4/3/3/3 au tirage, 4/4/3/3 par récompense fixée | non                                                    |
| Dimensional Supply 4/3/2/2 et 4/4/3/2                      | voir famille 3 (`RecruitItemRecipeTemplet`)                                                                                                                           | ✓                                                                                     | non                                                    |
| Coût d'activation, chips, cartouches                       | `enhance.json.singularity` (`activation`, `steps`, `reroll`)                                                                                                          | —                                                                                     | oui                                                    |

Sortie : **`equipment/enhance.json` et `breakLimits.json` suffisent** pour +10 / +15 / T4 / 6★ : seules des clés du
registre manquent (`{V/gear-max-enhance}` = `maxEnhance`, `{V/gear-max-enhance-singularity}` = `maxEnhance +
singularity.addLevels`, `{V/gear-max-breakthrough}` = `factors.length` commun à toutes les entrées). Ce sont des faits
« faciles » au sens du site, pas une nouvelle table.

Pour les segments jaunes, voir la section suivante (forme proposée en fin de section).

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
- **Expansion 126 (4/4/4/4)** : sevih ne connaît pas ce pack en jeu (13/12 00:27, « le pack 4/4/4/4 ne me dit
  rien ») : probablement une donnée morte (groupe `ProductPackageGroupTemplet` 610020). On l'ignore ; un
  `fixedRewardCap` éventuel l'écarterait explicitement.
- **Bannière d'équipement (Dimensional Supply)** : `RecruitItemRecipeTemplet.SubOptionLevel_MIN/MAX` (famille 3),
  plafond `3,3,2,1` = 4/4/3/2.

Forme proposée pour `equipment/enhance.json` :

```json
"subOptionLevels": { "maxYellow": 4, "maxYellowSubstats": 1, "randomCap": [4, 3, 3, 3] }
```

`randomCap` se calcule (niveau max de `MaxCount` ≥ 4 pour les autres, niveau 3 pour `MaxCount` sous-options) et lève
si les 4 groupes divergent. Le 4/4/3/3 n'est pas une constante du jeu (c'est le contenu de récompenses précises) :
pour le citer, soit le guide le garde en dur, soit le générateur publie `fixedRewardCap` = le plus haut
`SubOptionLevel` trié rencontré dans les expansions (aujourd'hui 4/4/4/4 à cause de l'ID 126, à vérifier avant de
l'afficher).

## Étape 2 de la TODO (13/12, accord de sevih 09:34)

- `stamina-costs.json` (commit « feat(datagen): stamina-costs.json, couts en Stamina cites par le guide Daily Stamina »,
  puis R-100) : Special Request par mode puis par stage, Irregular Pursuit par difficulté et
  par tentative (`owner`, `join` ; l'indice est le nombre de parties déjà jouées sur le boss, d'après
  `CDungeonTemplet.GetRequireValue`), boss limités de Story Hard par saison, `storyHardLimitedBoss` (`AGT_HARD` avec
  limite quotidienne : 10 Stamina et 5 entrées par boss en saisons 1 à 3, 8 en saison 4, et la liste des chapitres
  concernés). R-100 : ce n'est pas un boss par chapitre. En saisons 1 à 3, seuls deux chapitres en ont un
  (épisodes 5 et 10, 5 et 9 en saison 3) ; en saison 4, les quatre. Le « 50 Stamina/chapter » du guide (10 × 5) ne vaut
  donc que pour ces chapitres, et 40 en saison 4 ; le total par jour d'une saison (`stamina × dailyLimit ×
episodes.length`) est au site. Terminus Isle reste dans `game-config.json`.
- `recruit.json` (commit « feat(datagen): recruit.json, garantie et seuil du mileage leves si la source disparait »,
  puis R-101) : la garantie (`pity`) et le seuil du mileage (`mileageCost`) existaient déjà et le guide
  Banner & Mileage les lit ; le tarif se lit maintenant par type de bannière sur `ProductTemplet.ProductBuyType`
  (`PBT_CUSTOM_PICKUP_MILEAGE`, `PBT_MILEAGE`, `PBT_DEMIURGE_MILEAGE`, `PBT_OUTER_FES_MILEAGE`, `PBT_EQUIP_MILEAGE` ;
  R-101, plus de déduction par la présence du héros en bannière limited), un tarif unique par type, et le build lève
  sans produit ou sur des tarifs divergents. Fichier régénéré identique.
- `equipment/enhance.json` (commit « feat(datagen): enhance.json, segments jaunes des sous-stats au tirage
  (subOptionLevels) ») : `subOptionLevels` `{ maxYellow: 4, maxYellowSubstats: 1, randomCap: [4, 3, 3,
3] }`.

## Étape 3 : derniers chiffres des guides (13/12, sevih 12:23 « Finir d'abord »)

- `game-config.json` : `CHARACTER_PIECE_1`, `CHARACTER_PIECE_2`, `CHARACTER_PIECE_3` (5, 10 et 150 pièces pour un doublon
  1★, 2★, 3★ ; guides banner-mileage et terminology). `CHARACTER_PIECE_PICKUP` (150) n'est pas pris : aucun guide ne
  le cite.
- `hero-growth.json` : `eeAffinityLevel`, le niveau d'affinité qui débloque l'EE (`ItemTemplet.TrustLevelLimit`,
  commun aux 132 `ITS_EQUIP_EXCLUSIVE` : 10). Le build lève si les valeurs divergent.
- `stamina-costs.json` : `specialRequestLimit`, mode → stage → `{ dailyLimit, bosses }` (`DungeonTemplet.LimitCount`
  par boss, `LimitType` 1 = par jour). En 1.11.802, seul le stage 13 est limité : 6 entrées pour chacun des 5 boss, dans
  les deux modes ; avec 16 Stamina, 5 × 6 × 16 = 480 par jour (« 480 Stamina/day » du guide), calcul laissé au site.

## Bilan

| Famille                        | Source trouvée                                                                             | Sortie                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 1. Plafonds et bases des stats | bases : `CharacterTemplet` ; plafonds : code client (constantes)                           | `damage/characters.json` (bases) ; plafonds en dur ou `clientConstants` |
| 2. Stamina                     | `DungeonTemplet.RequireValue`, `IrregularChaseTemplet`, GameConfig                         | nouveau `stamina-costs.json`                                            |
| 3. Recrutement et mileage      | `RecruitGroupTemplet` (pity), `ProductTemplet` (mileage)                                   | champs ajoutés à `recruit.json`                                         |
| 4. Ether                       | missions, packs gratuits, présences, antiparticules ✓ ; écarts tranchés par sevih (tables) | `ether-income.json` (fait)                                              |
| 5. Équipement                  | `enhance.json`, `breakLimits.json` ; segments : voir « Segments jaunes »                   | rien de nouveau, des clés de registre                                   |
| Transversal                    | `GameConfigTemplet` (214 clés)                                                             | `game-config.json` à liste blanche, forme de `damage/config.json`       |

Manque :

- « 150 supplies → 100 High-Precision Chips » (Dimensional Supply) : absent des tables lues, constaté en jeu par sevih le 28/12/2026 ;
- « 0-5 % de jauge de départ » : trouvé dans le code du client (`CCharacterBattle.cs:849`,
  tirage de 0 à 50 pour mille de la vitesse), absent des tables.

Le pack 4/4/4/4 (expansion 126) est ignoré : inconnu en jeu.
