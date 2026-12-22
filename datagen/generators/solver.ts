/**
 * Générateur SOLVER — les tables dérivées finies que l'app desktop gear-solver
 * télécharge telles quelles (`data/generated/solver/*.json`). Port FIDÈLE de
 * l'ancien `gear-solver/data/build.mjs`, aujourd'hui supprimé : CE fichier est
 * désormais la source de vérité du contrat (ne rien « corriger »
 * silencieusement). Côté consommateur, le schéma est décrit dans
 * `gear-solver/docs/data-schema.md` et typé dans `packages/core/src/gamedata.ts`.
 *
 * Différences assumées avec l'original (spec de portage, 2026-08-12) :
 *   - source = `.gamedata/parsed` via `loadTable` (mêmes colonnes que l'ancien
 *     dump json2 de l'ancien dépôt, archivé) ;
 *   - `effect_icon` curated SUPPRIMÉ — `ItemSpecialOptionTemplet.IconName`
 *     couvre 100 % des cas (le curated n'était qu'un fallback) ;
 *   - `set_icon` + prose des sets ← la génération equipment du MÊME build
 *     (paramètre `setsView`), plus l'ancien checkout ;
 *   - `sub-ticks` recomposé depuis `ItemOptionTemplet` (pools de subs des
 *     gears 5★/6★) — `item-stats-detail.json` n'existe plus ;
 *   - `dmgStat`/`dmgSec`/`noCrit` re-dérivés des tables brutes
 *     (`BT_SWAP_STAT_ATTACK` / `BT_DMG_OWNER_STAT` / crit −100 permanent) ;
 *   - `bestSkill` (ajout 2026-09-05) : facteur total ‰ du skill le plus
 *     puissant (S1/S2/S3 + bursts, niveau max) — calculé par l'extracteur
 *     damage du MÊME build (`buildDamageCharacters`) et la règle du moteur
 *     (`stateTotalFactor`), cf. solver-best-skill.ts. Absent = pas de donnée
 *     (gear-solver replie sur 1000 ‰ et le signale) ;
 *   - `rotation` (ajout C28, 22/10/2026, `schema` inchangé) : facteur moyen
 *     par tour quand le perso lance à chaque tour le skill prêt le plus fort
 *     (S3 > S2 > S1, cooldowns du jeu, ni burst ni AP ni DoT) — même kit que
 *     `bestSkill`, cf. solver-rotation.ts. Absent dans les mêmes cas. `factors`
 *     (ajout 20/12/2026) = ‰ d'un lancer par slot, 0 si la rotation ne le joue pas ;
 *
 * ⚠ CONTRAT app externe : enums moteur BRUTS (`ST_*`, `OAT_*`, `CCT_*`, slots
 * `weapon…boots/exclusive/ooparts`), textes EN en string simple. Aucun slug wiki.
 * L'app tire ces fichiers de la branche `main` sur GitHub : c'est le PUSH qui
 * livre le contrat à toutes les installations, pas le déploiement du site.
 * `version.json` = `{schema, resVersion, hash, builtAt}` : `schema` = forme du
 * contrat (`SOLVER_SCHEMA`), `resVersion` = version des tables du jeu, `hash` =
 * clé d'invalidation (les 21 tables seules), `builtAt` = dernier vrai changement.
 * `stat-keys.json` (ajout C26) = la table `ST_*` / `OAT_*` → clé du vocabulaire
 * du contrat (`atk`, `atkPct`, `chc`, `res`, `resRate`…), nature « % » et
 * abréviation du wiki (`datagen/lib/stat-keys.ts`) ; le build jette sur toute
 * paire émise qui n'y a pas sa ligne.
 * Ajouts A89 (`schema` inchangé) : `equipment.json` › `enchantCostRate` (‰ du
 * coût d'XP d'amélioration, omis quand 0, `enchantCostRateOf`) ; `options.json`
 * › les lignes `IOT_BUFF` qui portent une stat (mains d'EE, `ST_HIT_AP` /
 * `ST_KILL_AP`) gagnent `st`, `ap`, `f` (`OptionFactor`) et `max`
 * (`OptionMaxValue`) à côté de `buffId` : la ligne Hit AP / Kill AP de l'EE
 * dès +1 vaut min(niveau × `f`, `max`), hors fiche et hors CP.
 * `chaos-module-options.json` (ajout 1.4.23, 08/12/2026, `schema` inchangé) = les
 * options des Chaos Modules par `ID` de ligne d'`ItemSpecialOptionTemplet` (la
 * valeur de `WSItemData.SpecialOptionID`), cf. `chaosModuleOptionsOf`.
 * `chaos-equipment.json` (ajout 11/12/2026, `schema` inchangé) = la liaison d'une
 * pièce Chaos aux lignes servies par id : `reactors` (grade, `slots` = un groupe
 * d'`ItemOptionTemplet` par emplacement), `reactorGroups` (id, `grade` =
 * `OptionGrade` 1 = la plus forte, `weight` ; aussi les anciens groupes que portent
 * les pièces déjà possédées, hors de tout `slots`), `modules` (grade, `classLimit`,
 * `group` de `chaos-module-options.json`), `prisms` (sous-option d'Astral Prism →
 * objet, élément `CET_*`, buff), cf. `chaosEquipmentOf`. Même ajout dans
 * `buffs.json` : les bonus d'élément du Reactor (`BID_CHAOS_REACTOR_ELEMENT_*`)
 * et les buffs des prismes (`BID_ASTRAL_PRISM_*`, 3 niveaux), et sur toute
 * entrée les champs de contexte bruts `type` (hors `BT_STAT_PREMIUM`), `trigger`
 * (`BuffCreateType` hors `PASSIVE`), `target` (hors `ME`), `targetElement` /
 * `ownerElement` (`CET_*` lu de `BuffConditionValue`, jamais du buffId).
 * `personal-gift.json` (ajout 12/12/2026, `schema` inchangé) = `{ byNode }` : les
 * nœuds d'éveil Personal Gift (`AwakeningType = PERSONAL`, 1.4.23), communs à tous
 * les persos, même forme que `geasByNode` de `characters.json` (`source`,
 * `levels` cumulés 1…5) ; nœuds sans stat de fiche omis. Hors PvP et RTA (client).
 * `items.json` (ajout A83, `schema` inchangé) = tout objet d'`ItemTemplet` absent
 * d'`equipment.json` (matériaux, consommables, boîtes…) : nom EN, icône, type,
 * sous-type et grade bruts, vente (`solverItems`) — de quoi nommer un gain.
 * Vente et désassemblage d'un équipement (G73, ajout, `schema` inchangé :
 * `equipmentScrap`) — ce que l'écran « Item clear » calcule AVANT la demande
 * (`CUIItemClear.CalcutateSell` / `CalculateDisassembly`) :
 *   - `canSell` = `ItemTemplet.CanSell`, `sellPrice` = `SellPrice` (0 si
 *     `canSell` est faux), sommé tel quel par l'écran (`CItem.SellPrice`) ;
 *   - `canDissolve` = `ItemTemplet.CanDissolve` (le client le force à vrai sur
 *     un talisman, déjà vrai dans la table) ;
 *   - le client y ajoute des conditions d'INSTANCE que le contrat ne porte pas :
 *     vente = `CanSell && EnchantExp == 0 && CharacterUID <= 0 && !IsLock &&
 *     !IsPVPEquip` ; désassemblage = `CanDissolve && CharacterUID <= 0 && !IsLock
 *     && !IsPVPEquip`, et pas un talisman qui porte une gemme. Une pièce
 *     améliorée (`EnchantExp > 0`) rend EN PLUS `CItem.GetMaterialReduction()`
 *     (remboursement des matériaux d'amélioration, calculé, hors table et hors
 *     contrat) ;
 *   - `dissolve` = null quand `canDissolve` est faux, `DissolveRewardID` vaut 0
 *     ou ne résout aucun `RewardTemplet` (un avertissement par id au build) ;
 *     sinon `CUtilUI.GetDisplayItemListFromRewardID(id, _bIncludeRandom: false,
 *     _bIsGroupItemCount: true)` lu ainsi (`dissolveOf`) :
 *     · `assets` : `CreditMin > 0` → `AT_GOLD` de `CreditMin` à `CreditMax`,
 *       puis chaque colonne simple > 0 (`Crystal`, `FriendPoint`… dans l'ordre
 *       du client) en `min = max`, nommée par l'enum `ASSET_TYPE`
 *       (`REWARD_ASSET_COLUMNS`, inverse de `ConvertToUIAssetType`) ;
 *     · `items`, si `GroupItemID` > 0 : CET objet seul (les `StaticGroupID`
 *       sont alors ignorés par le client), compté `RandomGroupID.length` fois —
 *       c'est ce que change `_bIsGroupItemCount` (sinon 1) — les tirages random
 *       eux-mêmes exclus (5001104 : 3 × l'objet 10001001) ;
 *     · sinon les lignes de `RewardGroupTemplet` de chaque `StaticGroupID`, dans
 *       l'ordre : `id` = `TypeID`, `min` / `max` = `MinCount` / `MaxCount` ; les
 *       `RandomGroupID` exclus (`_bIncludeRandom: false`) ;
 *     · l'écran, lui, somme par objet le `MaxCount` (`m_nCount`) et écarte les
 *       assets (`m_nTempletID` 0 → « TempletID = 0 ») : aucun désassemblage
 *       d'équipement ne porte d'asset au patch de G73 (29/10/2026).
 *   Jette sur un asset sans `ASSET_TYPE` (Stamina, GuildMedal, PVPLeaguePoint)
 *   et sur une ligne de groupe hors `RIT_ITEM` : le contrat ne sait pas les dire.
 * `team-bosses.json` (ajout 16/12/2026, `schema` inchangé) = les boss des quatre
 * modes de l'écran Teams (World Boss, Guild Raid, Chaos Rift, Dimensional
 * Singularity), id stable par mode, image et fenêtres d'ouverture, cf.
 * `solver-team-bosses.ts` ; `lineups` (ajout 20/12/2026) = le boss d'une équipe
 * enregistrée en jeu, par numéro du jeu.
 * `boss-targets.json` (ajout 20/12/2026, `schema` inchangé) = les boss de Dimensional
 * Singularity comme cibles de dégâts : DEF et réduction par rang, EX Buff, passifs et
 * leurs conditions, aux règles du calculateur du site, cf. `solver-boss-targets.ts` ;
 * World Boss et Guild Raid depuis le 22/12/2026.
 * `chaos-rift.json` (ajout 22/12/2026, `schema` inchangé) = tirages du Chaos Rift, part
 * fixe des récompenses, éléments exigés et règles d'entrée, cf. `solver-chaos-rift.ts`.
 * `gear-effects.json` (ajout 20/12/2026, `schema` inchangé) = ce que l'effet unique
 * d'une arme ou d'un accessoire change à un coup, par id d'effet (`setId` des pièces
 * d'`equipment.json`), cf. `solver-gear-effects.ts`.
 * Suivi de progression des héros (ajout 17/12/2026, `schema` inchangé) :
 *   - `hero-growth.json` = coûts de limit break, de skill, d'EE, de transcendance
 *     et de Core Fusion, plats d'XP et cadeaux d'affinité, par ids, cf.
 *     `solver-hero-growth.ts` ; `personalGift` (ajout 18/12/2026) = coût par
 *     niveau des nœuds du Personal Gift, borne du principal comprise ;
 *   - `characters.json` › `gift` = cadeau préféré (`present_01`…), à comparer au
 *     `presentType` des `gifts` d'`hero-growth.json` ;
 *   - `chests.json` = contenu des coffres qui mènent à un objet de progression ou
 *     à de l'or, cf. `solver-chests.ts`.
 * Stats du porteur converties en dégâts, `characters.json` (20/12/2026, `schema`
 * inchangé). UNE entrée par buff, à ne jamais sommer avant le plafond : le client
 * borne CHAQUE buff à 1000 ‰.
 *   - `kitDmgSec` = le kit, cf. `lib/kit-scaling.ts` ; `minStars` = clé de
 *     `transcendByStar` à partir de laquelle le buff agit (absent = toujours).
 *     `dmgSec`, l'ancien champ, reste tel quel (plus haut ratio par stat, sans
 *     `skills`) : les versions installées somment ses entrées, trois pour Snow y
 *     tripleraient le bonus. Le retirer = étape (c) de la règle ci-dessous ;
 *   - `eeDmgSec` = l'EE porté, cf. `lib/ee-scaling.ts` ; `levelThreshold` = niveau
 *     d'EE requis comme `ee-passives.json` (1 = dès +0) ;
 *   - `skills`, des deux côtés = compétences servies (absent = toutes ; S1 à S3 =
 *     le skill de base seul ; `burst` = les trois états burst).
 * Passifs donnés à l'équipe, `characters.json` › `teamPassives` (20/12/2026, `schema`
 * inchangé ; absent = aucun), cf. `lib/team-passives.ts`. Tous permanents.
 *   - Provenance et palier : `transcend` + `minStars` (clé de `transcendByStar`),
 *     `skill` + `skill` + `level` (niveau de FUSION pour `fusion` ; `class` n'en a
 *     pas), `ee` + `eeLevel` (0 ou 10). `minStars` / `level` absents = toujours ;
 *   - REMPLACEMENT : deux lignes du même héros de mêmes `from`, `skill`, `effect`,
 *     `ap`, `to`, `class`, `element`, `when` et `dualOnly` se remplacent, le plus
 *     haut palier atteint l'emporte ; toutes les autres s'ajoutent, d'un héros à
 *     l'autre aussi (le build jette si une table sort de cette règle) ;
 *   - `value` = `Value` brute, en ‰, sauf `spd`, `eff`, `res` en `ap: add` (points) ;
 *     `ap: rate` multiplie la stat (`m_nBuffValueRate`), `add` s'y ajoute ;
 *   - `dmg_taken` : valeur POSITIVE = MOINS de dégâts subis (`BT_DMG_REDUCE`) ;
 *     `dmg_red` = la stat de réduction (`ST_DMG_REDUCE_RATE`), positive de même ;
 *   - `to` : `team` = porteur compris, `others` = sauf lui ; `class` / `element` =
 *     receveurs servis, aux valeurs de `cls` / `element` ;
 *   - `inSheet` = déjà compté dans la fiche du porteur, jamais dans celle des
 *     autres ; n'accompagne jamais `to: others` ;
 *   - `when`, liste fermée : `target_burned`, `target_bleeding`, `target_poisoned`
 *     (la cible porte l'état), `owner_barrier`, `owner_def_up` (le receveur le
 *     porte), `hit_by_aoe`, `hit_by_counter` (coup subi), `bearer_stacks` (stacks
 *     du porteur) ;
 *   - `dualOnly` = Dual Attacks seulement ; `endsOnDeath` = perdu à la mort du
 *     porteur (absent = reste).
 *   Écartés : PV perdus du porteur (Mero), débuffs de la cible (Ember), compteur de
 *   Kuro, dégâts de break.
 * Pénétration posée au lancement d'une attaque, `characters.json` › `kitPen` et
 * `eePen` (20/12/2026, `schema` inchangé ; absent = aucune) : ‰ à ajouter à la PEN de
 * la fiche pour les attaques servies, cf. `solver-launch-pen.ts`.
 * Bonus de dégâts que le héros se donne, `characters.json` › `kitDmg` et `eeDmg`
 * (20/12/2026, `schema` inchangé ; absent = aucun) : ‰ à ajouter au taux de dégâts,
 * même forme que `kitPen` / `eePen`, cf. `solver-launch-dmg.ts`.
 *   `per` par compte de buffs ou de débuffs et `cap` (plafond) : cf. `solver-launch-dmg.ts`.
 * Débuffs posés avant le coup, `characters.json` › `ownDebuffs` (20/12/2026, `schema`
 * inchangé ; absent = aucun, aussi dans `form`) : par attaque (`S1`…`B3`), les types des
 * débuffs que l'attaque pose elle-même et qui comptent dès ce coup dans un
 * `per: target_debuffs`, contre un boss, sauf ceux de son `immune` (`ownDebuffsOf`).
 * Avantage d'élément forcé, `characters.json` › `advantage` (20/12/2026, `schema`
 * inchangé ; absent = aucun) : même forme que `kitPen`, sans `value`.
 * Portée des attaques, `characters.json` › `attackRange` (20/12/2026, `schema`
 * inchangé) : par attaque qui fait des dégâts (S1 à S3, B1 à B3), `ALL`, `SINGLE`,
 * `DOUBLE` (deux cibles) ou `DOUBLE_SPEED` (deux cibles, la seconde étant l'ennemi le
 * plus rapide). À deux cibles, une attaque n'est ni `ALL` ni `SINGLE` pour un Chaos
 * Module. Portée de base : quelques attaques en changent sous un buff du héros.
 * Dégâts sur la durée, `characters.json` › `dots` et `dotBoost` (22/12/2026, `schema`
 * inchangé ; absent = aucun, aussi dans `form`) : les DoT que pose chaque attaque et ce
 * qui les renforce sur la cible, cf. `solver-dots.ts`.
 * Forme de combat, `characters.json` › `form` (20/12/2026, `schema` inchangé ; absent =
 * aucune) : `id` et le kit de la transformation, aux mêmes champs que le héros. Elle
 * remplace ceux de la base, un champ absent = rien. Le reste (stats, élément, classe,
 * affinité, EE, passifs d'équipe) est celui du héros.
 * Affinité, `characters.json` › `trust` (20/12/2026, `schema` inchangé ; absent =
 * aucune) : `stat` (clé du contrat), `steps` = [niveau d'affinité requis, plat ajouté
 * EN COMBAT], les paliers atteints s'ajoutent. Hors fiche, multiplié par les taux de
 * combat ; rien en PvP ni en Monad Gate.
 * Gift Infusion, `characters.json` › `giftInfusion` (20/12/2026, `schema` inchangé ;
 * absent = le héros n'en a pas) : ‰ de DMG Increase, hors fiche, pour le SEUL héros
 * choisi du jour ; rien en PvP.
 * `damage-nodes.json` (ajout 20/12/2026, `schema` inchangé) = les nœuds geas et
 * Personal Gift qui s'ajoutent au taux de dégâts, cf. `solver-damage-nodes.ts`.
 * Règles que gear-solver recopiait à la main, émises depuis B62 (ajouts, `schema`
 * inchangé ; le build jette quand la table ne porte plus ce qu'elles supposent) :
 *   - `enhance.json` › `gemSlots` = emplacements de gemme d'un talisman ou d'un
 *     EE : `baseByGrade[grade]` + Σ `slots` des `unlocks[slot]` dont
 *     `enhanceLevel` ≤ niveau d'enchantement (`gemSlotRules`) ;
 *   - `enhance.json` › `reforge.maxTicksPerSub` = paliers d'une sous-stat, ligne
 *     de base comprise (`reforgeMaxTicks`) ;
 *   - `enhance.json` › `reforge.countByStar` / `ascendedBonus` = reforges d'une
 *     pièce par étoile de base, + `ascendedBonus` pour un 6★ en Singularité
 *     (`reforgeBudgets`) ;
 *   - `progression.json` › `evoUnlockLevel` = niveau du perso qui débloque chaque
 *     palier d'évolution (`evoUnlockLevels`) ;
 *   - `buffs.json` › `combatOnly` = `!isStatSheetBuff` de la ligne elle-même
 *     (règle de la fiche du client, comme `singularity-options` et `ee-passives`).
 * Niveau d'un set porté (`sets.json`, outerpedia est la source, gear-solver
 * recopie cette règle ; client : `CStatValue.SetSetItemValue`,
 * `CCharacterData.CalcSetItem` / `CreateBuffSetItem`, `CItem.SetOptionLevel`) :
 *   - niveau d'une pièce = `level` de l'entrée de `levels[]` dont
 *     `breakLimitCounts` contient son breakthrough (aujourd'hui niveau 1 : 0-3,
 *     niveau 2 : 4) ;
 *   - à N pièces du set : le 2P (N ≥ 2) prend la ligne du niveau MINIMUM des
 *     2 meilleures pièces, le 4P (N ≥ 4) celle du minimum des 4 meilleures —
 *     deux lignes qui peuvent différer ;
 *   - le 2P n'est PAS versé si la ligne 4P retenue a `ignoreLowSet` et la même
 *     stat (`SetSetItemValue` compare stat par stat) ; côté buffs, il ne l'est
 *     pas si la ligne 4P retenue a un buff et `ignoreLowSet` (`CreateBuffSetItem`).
 *     Ex. Speed [2,2,1,1] → 2P niveau 2 écarté par le 4P niveau 1 : 25 %, pas 38 %.
 * `p2` / `p4` ne portent que des stats de fiche (`IOT_STAT`) : un effet
 * `IOT_BUFF` de set n'entre jamais dans la fiche ni la CP (cf. `resolveSetEffectEntry`).
 * `combatEffects.p2` / `.p4` (ajout B53) décrivent ces effets `IOT_BUFF`, pour
 * l'AFFICHAGE seulement : à ne jamais compter dans la fiche ni la CP (le client
 * les verse dans `m_ItemSetBuffTempletList`, hors fiche). `null` quand le palier
 * n'a pas de buff ; un palier ne porte jamais à la fois une stat et un buff.
 * Mêmes lignes de niveau que les stats ci-dessus, et même règle `ignoreLowSet`
 * côté buffs : le 2P ne s'applique pas quand le 4P retenu a un buff et
 * `ignoreLowSet`. Enums bruts, `v` = `Value` brut et signé (Weakness : −350 sur
 * `ENEMY_TEAM`), un `BT_GROUP` déplié en ses enfants.
 * Règle d'évolution de `schema` :
 *   - il ne monte que pour un changement qu'une ancienne version de gear-solver
 *     lirait mal : champ ou fichier retiré ou renommé, sens d'un champ changé
 *     (exemple réel : T16, base des entrées `27xxxxx`). Un ajout ne le change pas ;
 *   - ordre d'un changement de forme : (a) outerpedia ajoute le nouveau champ à
 *     côté de l'ancien, `schema` inchangé ; (b) une version de gear-solver qui
 *     lit le nouveau champ et accepte `schema` + 1 est publiée ; (c) ensuite
 *     seulement, outerpedia retire l'ancien champ et monte `schema` — les
 *     versions qui ne savent pas le lire refusent alors la mise à jour et gardent
 *     leur cache. Les versions publiées avant la lecture de `schema` (1.8.1 et
 *     avant) ne sont tenues que par (a) ;
 *   - un push sur `main` part tel quel chez toutes les installations : jamais
 *     (c) avant que (b) soit publié.
 * Historique : `schema` 2 (22/10/2026, B67) = (c) du noyau des Core Fusion —
 * `ingredients.corePassive` (vitesse pré-cuite en plat) retiré, ajouté à côté
 * en (a) par `corePassiveByFusion` (B56, 16/10), lu par gear-solver depuis sa
 * 1.11.0 (b) ; `corePassiveByFusion` est désormais le seul encodage du noyau.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buffRowAtLevel,
  findBuff,
  formatRowValue,
  isStatSheetBuff,
  loadBuffGroups,
  loadBuffIndex,
  setBuffId,
  setBuffLevel,
} from '../lib/buff';
import { fillValuePlaceholders, type BuffValues } from '../lib/placeholders';
import { bool, loadTable, singleValue, splitCsv, type Row } from '../lib/tables';
import { cetOfValue } from '../lib/enums';
import { assetTypeNames } from '../lib/dump';
import { loadTextIndex, resolveText } from '../lib/text';
import { eeScalings } from '../lib/ee-scaling';
import { teamPassiveReader } from '../lib/team-passives';
import {
  kitScaling,
  loadKitScalingTables,
  type KitBonus,
  type ScalingSkill,
} from '../lib/kit-scaling';
import { missingStatKeys, STAT_KEYS, statKeysFile } from '../lib/stat-keys';
import {
  buildDamageCharacters,
  type DamageCharacter,
  type DamageTrustLine,
} from '../damage/characters';
import { buildDamageGrowth } from '../damage/growth';
import { bestSkillOf, skillMaxFactor } from './solver-best-skill';
import { buildDamageNodes } from './solver-damage-nodes';
import { buildGearEffects } from './solver-gear-effects';
import { rotationOf } from './solver-rotation';
import { buildBossTargets } from './solver-boss-targets';
import { buildEffectGlossary } from '../lib/effects';
import { DOT_BOOST, dotsOf, eeDotBoosts, eeMarksByHero, kitDotBoosts } from './solver-dots';
import { ADVANTAGE, advantageOf, LAUNCH_DMG, ownDebuffsOf } from './solver-launch-dmg';
import {
  eePens,
  kitPenOf,
  SLOT_OF,
  type KitTiers,
  type LaunchHero,
  type LaunchSkill,
} from './solver-launch-pen';
import { buildTeamBosses } from './solver-team-bosses';
import {
  guaranteedAssets,
  idList,
  rewardTables,
  type RewardAsset,
  type RewardTables,
} from './solver-rewards';
import { buildSolverHeroGrowth, presentTypeOf } from './solver-hero-growth';
import { buildChests, progressionItemIds } from './solver-chests';
import { buildHeroGrowth } from './hero-growth';
import { buildTranscend } from '../extractor/transcend';
import type { CatalogEntry } from './item-catalog';
import { buildSingularity } from './singularity';
import { moduleOptionGradeOf } from './chaos-equipment';
import { buildChaosRift } from './chaos-rift';
import { buildSolverChaosRift } from './solver-chaos-rift';
import { conditionalLabel } from './equipment';
import {
  computeCharacterIngredients,
  type CharacterIngredients,
  type CodexLevel,
} from './solver-ingredients';

const lang = 'English';

/** Forme du contrat — ne monte que pour un changement mal lu par une ancienne app (cf. en-tête, (a)→(b)→(c)). */
export const SOLVER_SCHEMA = 2;

// ---- vue « sets » injectée depuis buildEquipment() (même build, source unique) --
interface SetsViewEffect {
  desc?: { en?: string };
  stat?: string;
  value?: string;
}
export interface SolverSetsView {
  [groupId: string]: {
    icon?: string;
    tiers: ({ '2p'?: SetsViewEffect | null; '4p'?: SetsViewEffect | null } | null)[];
  };
}

// Prose des bonus de set : desc du JEU quand la vue en a une (sets à buff —
// Revenge…), sinon SYNTHÈSE « <Label> +<valeur> » depuis le {stat, value} de
// la vue — le libellé historique exact (contrat de la référence gear-solver).
const SET_STAT_LABEL: Record<string, string> = {
  atk: 'Attack',
  def: 'Defense',
  hp: 'Health',
  critical_rate: 'Crit Chance',
  buff_chance: 'Effectiveness',
  buff_resist: 'Resilience',
  counter_rate: 'Counterattack Chance',
  enemy_critical_dmg_reduce: 'Crit DMG Reduc',
  vampiric: 'Lifesteal',
  pierce_power_rate: 'Penetration',
  critical_dmg: 'Crit DMG',
  speed: 'Speed',
  enter_bp: 'Gains AP at the start of battle',
};
function setProse(e: SetsViewEffect | null | undefined): string | null {
  if (!e) return null;
  if (e.desc?.en) return e.desc.en;
  if (e.stat && e.value != null) {
    const label = SET_STAT_LABEL[e.stat];
    if (label) return `${label} +${e.value}`;
  }
  return null;
}

// ---- helpers fidèles à l'ancien build.mjs ---------------------------------------
const SLOT: Record<string, string> = {
  ITS_EQUIP_WEAPON: 'weapon',
  ITS_EQUIP_HELMET: 'helmet',
  ITS_EQUIP_ARMOR: 'armor',
  ITS_EQUIP_GLOVES: 'gloves',
  ITS_EQUIP_SHOES: 'boots',
  ITS_EQUIP_ACCESSORY: 'accessory',
  ITS_EQUIP_EXCLUSIVE: 'exclusive',
  ITS_EQUIP_OOPARTS: 'ooparts',
};
/** Les six slots d'équipement classiques (hors EE et talisman, sans enchant). */
const GEAR_SUBTYPES = new Set([
  'ITS_EQUIP_WEAPON',
  'ITS_EQUIP_HELMET',
  'ITS_EQUIP_ARMOR',
  'ITS_EQUIP_GLOVES',
  'ITS_EQUIP_SHOES',
  'ITS_EQUIP_ACCESSORY',
]);

const GRADE: Record<string, string> = {
  IG_NORMAL: 'normal',
  IG_MAGIC: 'magic',
  IG_RARE: 'rare',
  IG_UNIQUE: 'unique',
};
// PRIEST → "Healer" : le fichier d'icône du jeu est `CM_Class_Healer.webp`.
const CLASS_NAME: Record<string, string> = {
  CCT_ATTACKER: 'Striker',
  CCT_MAGE: 'Mage',
  CCT_RANGER: 'Ranger',
  CCT_DEFENDER: 'Defender',
  CCT_PRIEST: 'Healer',
};

function textMap(table: string): Map<string, string | null> {
  return new Map(loadTable(table).map((t) => [t.ID, t[lang] ?? null]));
}

/** `_num()` de l'ancien build.mjs : 15.0 → "15", 1.5 → "1.5". */
function jsNum(x: number): string {
  return x === Math.trunc(x) ? String(Math.trunc(x)) : String(x);
}

/** Valeur formatée d'un buff (règle per-mille de `lib/buff.ts`), `?` si le buff manque. */
function fmtValue(buff: Row | undefined): string {
  return buff ? formatRowValue(buff) : '?';
}

function fmtTurn(buff: Row | undefined): string {
  const td = (buff?.TurnDuration ?? '').toString();
  return /^\d+$/.test(td) ? td : '?';
}

// ---- règles lues des tables (B62) : jamais une valeur devinée -------------------
// Emplacements de gemme d'un grade, EN DUR dans le client : `CItem.GetGemSlotCount`
// rend `ItemGrade + 1` (enum `ITEM_GRADE` : NORMAL 0 … UNIQUE 3), puis y ajoute
// `CTempletManager.GetSpecialEquipEnchantGemSlotCount` (cf. `gemSlotRules`).
const GEM_SLOTS_BY_GRADE: Record<string, number> = { normal: 1, magic: 2, rare: 3, unique: 4 };
/** Les deux slots que `SpecialEquipEnchantTemplet` enchante (talisman, EE). */
const GEM_SLOT_SUBTYPES = ['ITS_EQUIP_EXCLUSIVE', 'ITS_EQUIP_OOPARTS'];

/**
 * Emplacements de gemme d'un talisman ou d'un EE. Client :
 * `GetSpecialEquipEnchantGemSlotCount(ItemSubType, EnchantLevel)` somme les
 * `GemSlot` des lignes de son `ItemSubType` dont `EnchantLevel` ≤ niveau ;
 * `unlocks` = ces lignes à `GemSlot > 0`, par slot du contrat, triées. Jette
 * sur un `ItemSubType` hors des deux slots, et sur un slot sans aucune ligne
 * (une table vide donnerait 4 emplacements à vie, en silence).
 */
export function gemSlotRules(rows: Row[]): {
  baseByGrade: Record<string, number>;
  unlocks: Record<string, { enhanceLevel: number; slots: number }[]>;
} {
  const unlocks: Record<string, { enhanceLevel: number; slots: number }[]> = {};
  for (const sub of GEM_SLOT_SUBTYPES) unlocks[SLOT[sub]] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const sub = r.ItemSubType ?? '';
    if (!GEM_SLOT_SUBTYPES.includes(sub)) {
      throw new Error(
        `SpecialEquipEnchantTemplet ${r.ID} : ItemSubType « ${sub} » hors des slots ` +
          `exclusive / ooparts du contrat — revoir enhance.json › gemSlots`,
      );
    }
    seen.add(sub);
    const enhanceLevel = Number(r.EnchantLevel);
    const slots = Number(r.GemSlot);
    if (!Number.isInteger(enhanceLevel) || !Number.isInteger(slots) || slots < 0) {
      throw new Error(
        `SpecialEquipEnchantTemplet ${r.ID} : EnchantLevel « ${r.EnchantLevel} » / ` +
          `GemSlot « ${r.GemSlot} » illisibles`,
      );
    }
    if (slots > 0) unlocks[SLOT[sub]].push({ enhanceLevel, slots });
  }
  for (const sub of GEM_SLOT_SUBTYPES) {
    if (!seen.has(sub)) {
      throw new Error(
        `SpecialEquipEnchantTemplet : aucune ligne ${sub} — les emplacements de gemme ` +
          `de ce slot ne se lisent plus (4 à vie en silence)`,
      );
    }
  }
  for (const list of Object.values(unlocks)) list.sort((a, b) => a.enhanceLevel - b.enhanceLevel);
  return { baseByGrade: { ...GEM_SLOTS_BY_GRADE }, unlocks };
}

/** Entrée d'`items.json` : un objet hors équipement, enums du jeu bruts. */
export interface SolverItem {
  name: string | null;
  icon: string | null;
  itemType: string;
  itemSubType: string;
  grade: string;
  canSell: boolean;
  sellPrice: number;
}

/**
 * `items.json` : chaque ligne d'`ItemTemplet` dont l'`ID` n'est pas une clé de
 * `equipment` (le critère est celui de la boucle equipment, pas recopié), triée
 * par id numérique. `CanSell` « True » → true, `SellPrice` vide → 0.
 */
export function solverItems(
  itemTemplet: Row[],
  equipment: Record<string, unknown>,
  textItem: Map<string, string | null>,
): Record<string, SolverItem> {
  const rows = itemTemplet
    .filter((it) => !(it.ID in equipment))
    .sort((a, b) => Number(a.ID) - Number(b.ID));
  return Object.fromEntries(
    rows.map((it) => [
      it.ID,
      {
        name: textItem.get(it.NameID ?? '') ?? null,
        icon: it.IconName || null,
        itemType: it.ItemType ?? '',
        itemSubType: it.ItemSubType ?? '',
        grade: it.ItemGrade ?? '',
        canSell: bool(it.CanSell),
        sellPrice: Number(it.SellPrice || 0),
      },
    ]),
  );
}

/**
 * `enchantCostRate` d'une entrée d'`equipment.json` (A89) = `ItemTemplet.ItemEnchantCostRate`,
 * en ‰ du coût d'XP d'amélioration : `CItemEnchantTemplet.RequireExp` renvoie
 * `trunc(coût × taux × 0,001)` (float32), le coût brut quand le taux vaut ≤ 0.
 * Convention : OMIS quand 0 (colonne vide de la table, taux neutre du client) ;
 * un 1000 explicite serait émis tel quel (aucun au patch d'A89 : 300 sur les
 * Festival 5★ et les « Settlement » 6★, 500 sur l'arme débutant).
 */
export function enchantCostRateOf(it: Row): { enchantCostRate?: number } {
  const raw = it.ItemEnchantCostRate;
  const rate = Number(raw ?? 0);
  if (!Number.isInteger(rate) || rate < 0) {
    throw new Error(
      `ItemTemplet ${it.ID} : ItemEnchantCostRate « ${raw} » n'est pas un entier ≥ 0 — ` +
        `revoir equipment.json › enchantCostRate (A89)`,
    );
  }
  return rate > 0 ? { enchantCostRate: rate } : {};
}

/** `dissolve` d'une entrée d'`equipment.json` (G73) : assets puis objets, min / max. */
export interface SolverDissolve {
  assets: RewardAsset[];
  items: { id: string; min: number; max: number }[];
}

/** Les quatre champs de vente et de désassemblage d'une entrée d'`equipment.json`. */
export interface SolverScrap {
  canSell: boolean;
  sellPrice: number;
  canDissolve: boolean;
  dissolve: SolverDissolve | null;
}

/**
 * Un `RewardTemplet` résolu comme `CUtilUI.GetDisplayItemListFromRewardID(id,
 * _bIncludeRandom: false, _bIsGroupItemCount: true)` (cf. en-tête). `null` si
 * l'id ne résout aucune ligne. `warn` reçoit une ligne par groupe ou objet
 * manquant (le client les saute en loguant). Jette sur ce que le contrat ne
 * sait pas dire : asset sans `ASSET_TYPE`, ligne de groupe hors `RIT_ITEM`.
 */
export function dissolveOf(
  rewardId: string,
  t: RewardTables,
  warn: (line: string) => void,
): SolverDissolve | null {
  const r = t.rewards.get(rewardId);
  if (!r) return null;
  const assets = guaranteedAssets(r, 'equipment.json › dissolve.assets');
  const items: SolverDissolve['items'] = [];
  const groupItemId = r.GroupItemID && r.GroupItemID !== '0' ? r.GroupItemID : null;
  if (groupItemId) {
    // `_bIsGroupItemCount` : l'objet-groupe compte autant que de tirages random.
    const random = idList(r.RandomGroupID);
    const n = random.length > 0 && random[0] !== '0' ? random.length : 1;
    if (t.itemIds.has(groupItemId)) items.push({ id: groupItemId, min: n, max: n });
    else warn(`GroupItemID ${groupItemId} (RewardTemplet ${rewardId}) absent d'ItemTemplet`);
  } else {
    const statics = idList(r.StaticGroupID);
    if (statics.length > 0 && statics[0] !== '0') {
      for (const gid of statics) {
        const rows = t.groups.get(gid);
        if (!rows) {
          warn(
            `StaticGroupID ${gid} (RewardTemplet ${rewardId}) sans ligne dans RewardGroupTemplet`,
          );
          continue;
        }
        for (const g of rows) {
          if (g.Type !== 'RIT_ITEM') {
            throw new Error(
              `solver : RewardGroupTemplet ${g.ID} (groupe ${gid}, RewardTemplet ${rewardId}) ` +
                `de type ${g.Type} — dissolve.items ne porte que des RIT_ITEM, revoir le contrat`,
            );
          }
          items.push({
            id: String(g.TypeID),
            min: Number(g.MinCount || 0),
            max: Number(g.MaxCount || 0),
          });
        }
      }
    }
  }
  return { assets, items };
}

/**
 * Vente et désassemblage d'un templet d'équipement (G73). `sellPrice` = 0 quand
 * `canSell` est faux ; `dissolve` = null quand `canDissolve` est faux, que
 * `DissolveRewardID` vaut 0 ou qu'il ne résout rien (id ajouté à `unresolved`,
 * une ligne par id au build).
 */
export function equipmentScrap(
  it: Row,
  t: RewardTables,
  unresolved: Set<string>,
  warn: (line: string) => void,
): SolverScrap {
  const canSell = bool(it.CanSell);
  const canDissolve = bool(it.CanDissolve);
  const rewardId = it.DissolveRewardID && it.DissolveRewardID !== '0' ? it.DissolveRewardID : null;
  let dissolve: SolverDissolve | null = null;
  if (canDissolve && rewardId) {
    dissolve = dissolveOf(rewardId, t, warn);
    if (!dissolve) unresolved.add(rewardId);
  }
  return {
    canSell,
    sellPrice: canSell ? Number(it.SellPrice || 0) : 0,
    canDissolve,
    dissolve,
  };
}

/**
 * Paliers d'une sous-stat, ligne de base comprise. Client (`CItemSubOptionData`) :
 * valeur = min(OptionValue + niveau × OptionFactor, OptionMaxValue), d'où
 * 1 + (OptionMaxValue − OptionValue) / OptionFactor paliers. Une sous-stat
 * FIGÉE (`OptionFactor` vide, `OptionMaxValue` = `OptionValue` : les gears à
 * sous-stats imposées, 92xxx / 93xxx) n'a pas de palier à lire et ne compte pas.
 * Jette sur un quotient non entier, sur deux lignes qui divergent (le contrat
 * n'en porte qu'un) et sur une table sans ligne à paliers.
 */
export function reforgeMaxTicks(rows: Row[]): number {
  const ticks: number[] = [];
  for (const o of rows) {
    if (o.OptionType !== 'IOT_STAT') continue;
    const value = Number(o.OptionValue);
    const factor = Number(o.OptionFactor ?? 0);
    const max = Number(o.OptionMaxValue);
    if (factor === 0 && max === value) continue;
    const steps = (max - value) / factor;
    if (!Number.isInteger(steps) || steps < 0) {
      throw new Error(
        `ItemOptionTemplet ${o.ID} (groupe ${o.GroupID}, ${o.StatType} ${o.ApplyingType}) : ` +
          `(OptionMaxValue ${o.OptionMaxValue} − OptionValue ${o.OptionValue}) / OptionFactor ` +
          `${o.OptionFactor} n'est pas un nombre entier de paliers — revoir reforge.maxTicksPerSub`,
      );
    }
    ticks.push(1 + steps);
  }
  return singleValue(
    ticks,
    'ItemOptionTemplet : paliers par sous-stat (1 + (OptionMaxValue − OptionValue) / OptionFactor)',
  );
}

// Reforges d'une pièce par étoile de base, EN DUR dans le client :
// `CUIItemSmelting` prend `BasicStar` sous 6★, et `CCommonDefine.GetMaxSmeltingCount`
// en 6★, soit 6 sans Singularité (+ `AddSmeltingCount`, cf. `reforgeBudgets`).
const REFORGE_COUNT_BY_STAR: Record<string, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
};

/**
 * Budgets de reforge : `countByStar` (en dur, ci-dessus) et `ascendedBonus` =
 * `AddSmeltingCount` des lignes `SET_ENCHANT` de `SingularityEquipEnchantTemplet`
 * (`GetMaxSmeltingCount` lit celle de l'arme ; jette si elles divergent).
 * Garde : la ligne `IG_UNIQUE` de chaque étoile d'`ItemSmeltingTemplet` porte
 * autant de `MaterialCountN` non nuls que de reforges (+ `ascendedBonus` en 6★) ;
 * sinon le build jette en nommant l'étoile.
 */
export function reforgeBudgets(
  smeltingRows: Row[],
  singularityRows: Row[],
): { countByStar: Record<string, number>; ascendedBonus: number } {
  const ascendedBonus = singleValue(
    singularityRows
      .filter((r) => r.EnchantType === 'SET_ENCHANT')
      .map((r) => Number(r.AddSmeltingCount)),
    'SingularityEquipEnchantTemplet.AddSmeltingCount (SET_ENCHANT)',
  );
  const unique = smeltingRows.filter((r) => r.ItemGrade === 'IG_UNIQUE');
  for (const r of unique) {
    if (!(String(Number(r.BasicStar)) in REFORGE_COUNT_BY_STAR)) {
      throw new Error(
        `ItemSmeltingTemplet ${r.ID} : étoile ${r.BasicStar} hors de reforge.countByStar — ` +
          `revoir le nombre de reforges`,
      );
    }
  }
  for (const [star, count] of Object.entries(REFORGE_COUNT_BY_STAR)) {
    const row = unique.find((r) => String(Number(r.BasicStar)) === star);
    const expected = count + (star === '6' ? ascendedBonus : 0);
    const found = row
      ? Object.keys(row).filter((k) => /^MaterialCount\d+$/.test(k) && Number(row[k]) > 0).length
      : null;
    if (found !== expected) {
      throw new Error(
        `ItemSmeltingTemplet ${star}★ IG_UNIQUE : ` +
          `${row ? `${found} MaterialCountN non nuls` : 'ligne absente'}, ${expected} attendus ` +
          `(countByStar ${count}${star === '6' ? ` + ascendedBonus ${ascendedBonus}` : ''}) — ` +
          `le nombre de reforges a changé, revoir enhance.json › reforge`,
      );
    }
  }
  return { countByStar: { ...REFORGE_COUNT_BY_STAR }, ascendedBonus };
}

/** Ligne de `trust-buffs.json`. */
interface TrustBuffRow {
  stat: string;
  apply: string;
  value: number;
}

/** `characters.json` › `trust`. */
interface HeroTrust {
  stat: string;
  steps: [level: number, flat: number][];
}

/**
 * Niveau du perso qui débloque chaque palier d'évolution. Client :
 * `CTempletManager.GetCharacterEvolutionLevelCurrentLevel(Element, BasicStar, Level)`
 * retient, parmi les lignes de `CharacterEvolutionTemplet` de (élément, étoile
 * de base), la plus haute `RequireLevel` ≤ niveau (palier 1 sinon). Le contrat
 * n'en porte qu'une par palier : jette si un élément ou une étoile diverge, ou
 * sur une table vide.
 */
export function evoUnlockLevels(rows: Row[]): Record<string, number> {
  const byLevel = new Map<number, number[]>();
  for (const r of rows) {
    const lv = Number(r.EvolutionLevel);
    if (!Number.isInteger(lv)) {
      throw new Error(
        `CharacterEvolutionTemplet ${r.ID} : EvolutionLevel « ${r.EvolutionLevel} » illisible`,
      );
    }
    const list = byLevel.get(lv) ?? [];
    list.push(Number(r.RequireLevel));
    byLevel.set(lv, list);
  }
  if (!byLevel.size) {
    throw new Error('CharacterEvolutionTemplet vide : progression.json › evoUnlockLevel illisible');
  }
  return Object.fromEntries(
    [...byLevel]
      .sort((a, b) => a[0] - b[0])
      .map(([lv, req]) => [
        String(lv),
        singleValue(
          req,
          `CharacterEvolutionTemplet.RequireLevel (EvolutionLevel ${lv}, tous éléments et étoiles)`,
        ),
      ]),
  );
}

export interface SolverFiles {
  /** nom de fichier (sans dossier) → contenu, dans l'ORDRE d'émission de l'ancien build.mjs. */
  files: [string, unknown][];
  /** `{schema, resVersion, hash, builtAt}` — `builtAt` idempotent contre le version.json COMMITTÉ. */
  version: { schema: number; resVersion: string; hash: string; builtAt: string };
}

export function buildSolver(inputs: {
  setsView: SolverSetsView;
  /** Version des tables du jeu (`buildGameVersion()`) — pas de version.json sans elle. */
  resVersion: string | undefined;
  /** Catalogue d'items du même build (`hero-growth.json`) ; reconstruit s'il manque. */
  catalog?: Record<string, CatalogEntry>;
}): SolverFiles {
  const { resVersion } = inputs;
  if (!resVersion) {
    throw new Error(
      'buildSolver : resVersion introuvable (manifest.dat sans "version" final) — ' +
        'solver/version.json ne s’écrit pas sans la version des tables du jeu.',
    );
  }
  const files: [string, unknown][] = [];
  const emit = (name: string, data: unknown): void => {
    files.push([name, data]);
  };

  const textItem = textMap('TextItem');
  const textChar = textMap('TextCharacter');
  const textSystem = textMap('TextSystem');
  const textSkill = textMap('TextSkill');

  // ---- flag « show nickname » (Gnosis Dahlia, M.S.Ame, …) ----
  const showNickName = new Set<string>();
  for (const r of loadTable('CharacterExtraTemplet')) {
    if (r.CharacterID && r.ShowNickName === 'True') showNickName.add(String(r.CharacterID));
  }

  // ---- options : IOT_STAT direct, IOT_BUFF → renvoi BuffTemplet ----
  // Ligne IOT_BUFF qui porte AUSSI une stat (A89) : les mains d'EE (groupes
  // 200xx, 201xx, 270xx ; `ST_HIT_AP` / `ST_KILL_AP`). Dès +1, le client ajoute
  // à l'EE `m_ExclusiveStatOption` = min(niveau × OptionFactor, OptionMaxValue)
  // sur cette ligne (`CItem.cs`, lue par `CStatValue.cs`), hors fiche et hors
  // CP : `st` / `ap` / `f` / `max` à côté de `buffId`, qui reste.
  const options: Record<
    string,
    { st?: string; ap?: string; v?: number; f?: number; max?: number; buffId?: string }
  > = {};
  for (const o of loadTable('ItemOptionTemplet')) {
    if (o.OptionType === 'IOT_STAT') {
      options[o.ID] = { st: o.StatType, ap: o.ApplyingType, v: Number(o.OptionValue) };
    } else if (o.OptionType === 'IOT_BUFF' && o.BuffID) {
      if (o.StatType && o.StatType !== 'ST_NONE') {
        const f = Number(o.OptionFactor);
        const max = Number(o.OptionMaxValue);
        if (!o.ApplyingType || !Number.isInteger(f) || f <= 0 || !Number.isInteger(max)) {
          throw new Error(
            `ItemOptionTemplet ${o.ID} : IOT_BUFF ${o.StatType} sans ApplyingType, OptionFactor ` +
              `(« ${o.OptionFactor} ») ou OptionMaxValue (« ${o.OptionMaxValue} ») entiers — ` +
              `revoir options.json › f / max (A89)`,
          );
        }
        options[o.ID] = { st: o.StatType, ap: o.ApplyingType, f, max, buffId: o.BuffID };
      } else {
        options[o.ID] = { buffId: o.BuffID };
      }
    }
  }
  emit('options.json', options);

  // ---- buffs : BID_ITEM_STAT_OOPARTS_* / BID_CEQUIP_MAIN_* par niveau ----
  const buffTemplet = loadTable('BuffTemplet');
  const eeRowByBuffId = new Map<string, Row>();
  for (const b of buffTemplet) {
    const bid = b.BuffID;
    if (!bid || !bid.startsWith('BID_CEQUIP_MAIN_')) continue;
    if (!eeRowByBuffId.has(bid)) eeRowByBuffId.set(bid, b);
  }
  const systemDict = loadTextIndex('TextSystem');
  // Libellé façon jeu d'une main EE. Conditionnée à un élément : celui de
  // `BuffConditionValue`, par la règle de la fiche (`conditionalLabel`) — le
  // suffixe du `BuffID` est l'élément du PORTEUR, pas celui que le jeu affiche.
  // Sans condition d'élément (`_CORE`, sans suffixe) : la clé de stat du jeu
  // (`SYS_STAT_<…>_TARGET_<ELEMENT>`), sinon « <Stat> vs <Élément> ».
  const EE_BUFF_PREFIX_STAT_KEY: Record<string, string> = {
    DMG: 'SYS_STAT_DMG_BOOST',
    DMG_REDUCE: 'SYS_STAT_DMG_REDUCE_RATE',
    BUFF_CHANCE: 'SYS_STAT_BUFF_CHANCE',
    BUFF_CRITICAL_RATE: 'SYS_STAT_CRITICAL_RATE',
    ACCURACY: 'SYS_STAT_ACCURACY',
  };
  const EE_TRAILING_MODIFIERS = ['FIRE', 'WATER', 'EARTH', 'LIGHT', 'DARK', 'CORE'];
  function eeMainLabel(buffId: string): string | null {
    if (!buffId.startsWith('BID_CEQUIP_MAIN_')) return null;
    const row = eeRowByBuffId.get(buffId);
    const cond = row?.BuffConditionType;
    if (cond === 'TARGET_ELEMENT' || cond === 'OWNER_ELEMENT')
      return conditionalLabel(systemDict, row, buffId)?.en || null;
    const rest = buffId.slice('BID_CEQUIP_MAIN_'.length);
    let modifier: string | null = null;
    let statPrefix = rest;
    for (const mod of EE_TRAILING_MODIFIERS) {
      if (rest.endsWith(`_${mod}`)) {
        modifier = mod;
        statPrefix = rest.slice(0, -(mod.length + 1));
        break;
      }
    }
    const statKey = EE_BUFF_PREFIX_STAT_KEY[statPrefix];
    if (!statKey) return null;
    const statLabel = textSystem.get(statKey);
    if (!statLabel) return null;
    if (!modifier || modifier === 'CORE') return statLabel;
    const specific = textSystem.get(`${statKey}_TARGET_${modifier}`);
    if (specific)
      return specific
        .replace(/\\n|\r?\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const elLabel = textSystem.get(`SYS_ELEMENT_${modifier}`);
    return elLabel ? `${statLabel} vs ${elLabel}` : statLabel;
  }

  interface BuffOut {
    st: string;
    ap?: string;
    v: number;
    combatOnly?: true;
    name?: string;
    type?: string;
    trigger?: string;
    target?: string;
    targetElement?: string;
    ownerElement?: string;
  }
  // Familles servies : mains d'EE, stats d'ooparts, et (ajout Chaos, 11/12/2026)
  // les bonus d'élément du Reactor et les buffs des Astral Prisms.
  const BUFF_PREFIXES = [
    'BID_ITEM_STAT_OOPARTS_',
    'BID_CEQUIP_MAIN_',
    'BID_CHAOS_REACTOR_ELEMENT_',
    'BID_ASTRAL_PRISM_',
  ];
  const buffs: Record<string, (BuffOut | undefined)[]> = {};
  for (const b of buffTemplet) {
    const bid = b.BuffID;
    if (!bid) continue;
    if (!BUFF_PREFIXES.some((p) => bid.startsWith(p))) continue;
    if (!b.StatType || b.StatType === 'ST_NONE') continue;
    const lv = Number(b.Level);
    if (!Number.isFinite(lv) || lv < 1) continue;
    // Hors fiche = tout ce que `InitStatPremiumBuff` ne verse pas (cf.
    // `isStatSheetBuff`), lu sur la ligne elle-même : une main conditionnée à un
    // élément, mais aussi un `BT_DMG_REDUCE` sans condition.
    const combatOnly = !isStatSheetBuff(b);
    const entry: BuffOut = {
      st: b.StatType,
      ap: b.ApplyingType,
      v: Number(b.Value),
    };
    if (combatOnly) entry.combatOnly = true;
    if (bid.startsWith('BID_CEQUIP_MAIN_')) {
      const label = eeMainLabel(bid);
      if (label) entry.name = label;
    } else if (bid.startsWith('BID_CHAOS_REACTOR_ELEMENT_')) {
      const label = conditionalLabel(systemDict, b, bid)?.en;
      if (label) entry.name = label;
    }
    // Ajouts Chaos (11/12/2026), omis à leur valeur la plus courante : le
    // contexte de la ligne, en enums bruts. L'élément d'une condition se lit
    // TOUJOURS ici, jamais dans le buffId (Reactor : `…_DARK_…` vise CET_LIGHT).
    if (b.Type && b.Type !== 'BT_STAT_PREMIUM') entry.type = b.Type;
    if (b.BuffCreateType && b.BuffCreateType !== 'PASSIVE') entry.trigger = b.BuffCreateType;
    if (b.TargetType && b.TargetType !== 'ME') entry.target = b.TargetType;
    if (b.BuffConditionType === 'TARGET_ELEMENT')
      entry.targetElement = cetOfValue(b.BuffConditionValue);
    else if (b.BuffConditionType === 'OWNER_ELEMENT')
      entry.ownerElement = cetOfValue(b.BuffConditionValue);
    else if (b.BuffConditionType && b.BuffConditionType !== 'NONE')
      throw new Error(`solver : buff ${bid} sous condition ${b.BuffConditionType} non portée`);
    (buffs[bid] ??= [])[lv - 1] = entry;
  }
  emit('buffs.json', buffs);

  // ---- equipment ----
  // Icône d'effet d'option unique : ItemSpecialOptionTemplet.IconName par
  // GroupID — couvre 100 % (l'ancien fallback curé est supprimé, spec).
  const itemTemplet = loadTable('ItemTemplet');
  const specialOptRows = loadTable('ItemSpecialOptionTemplet');
  const isoIconByGroup = new Map<string, string>();
  for (const s of specialOptRows) {
    const gid = String(s.GroupID ?? '');
    if (gid && s.IconName && !isoIconByGroup.has(gid)) isoIconByGroup.set(gid, s.IconName);
  }
  // set_icon + prose par tier ← la vue equipment du même build (mapping
  // non-linéaire de l'icône — Speed 13 → TI_Icon_Set_Enchant_15 — déjà résolu là).
  const { setsView } = inputs;
  // Vente et désassemblage (G73) : RewardTemplet / RewardGroupTemplet indexés une fois.
  const rewards = rewardTables(
    loadTable('RewardTemplet'),
    loadTable('RewardGroupTemplet'),
    itemTemplet,
  );
  const unresolvedDissolve = new Set<string>();
  const dissolveWarnings = new Set<string>();
  const warnDissolve = (line: string): void => {
    dissolveWarnings.add(line);
  };

  const equipment: Record<string, unknown> = {};
  for (const it of itemTemplet) {
    const slot = SLOT[it.ItemSubType ?? ''];
    if (!slot) continue; // gear uniquement
    const armorSetId = it.SetOptionID && it.SetOptionID !== '0' ? it.SetOptionID : null;
    equipment[it.ID] = {
      slot,
      grade: GRADE[it.ItemGrade ?? ''] ?? null,
      star: Number(it.BasicStar) || null,
      classLimit: it.ClassLimit === 'CCT_NONE' ? null : it.ClassLimit,
      setId: it.UniqueOptionID && it.UniqueOptionID !== '0' ? it.UniqueOptionID : null,
      armorSetId,
      name: textItem.get(it.NameID ?? '') ?? null,
      mainGroup: it.MainOptionGroupID ?? null,
      subGroup: it.SubOptionGroupID ?? null,
      image: it.IconName || null,
      effectIcon: it.UniqueOptionID
        ? (isoIconByGroup.get(String(it.UniqueOptionID).split(',')[0]) ?? null)
        : null,
      armorSetIcon: armorSetId ? (setsView[armorSetId]?.icon ?? null) : null,
      class: CLASS_NAME[it.ClassLimit ?? ''] ?? null,
      ...enchantCostRateOf(it),
      ...equipmentScrap(it, rewards, unresolvedDissolve, warnDissolve),
    };
  }
  // Vente et désassemblage des pièces Chaos (carte « Scrap value » de Gear Solver, qui compte aussi les Reactors et Modules) :
  // mêmes règles qu'`equipment.json`, servies dans `chaos-equipment.json`.
  const chaosScrap = new Map<string, SolverScrap>();
  for (const it of itemTemplet)
    if (it.ItemSubType === 'ITS_EQUIP_CHAOS_REACTOR' || it.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE')
      chaosScrap.set(it.ID, equipmentScrap(it, rewards, unresolvedDissolve, warnDissolve));
  for (const id of [...unresolvedDissolve].sort()) {
    console.warn(`⚠ solver : DissolveRewardID ${id} absent de RewardTemplet — dissolve: null`);
  }
  for (const line of dissolveWarnings) console.warn(`⚠ solver : ${line}`);
  emit('equipment.json', equipment);
  emit('items.json', solverItems(itemTemplet, equipment, textItem));

  // ---- enhance : constantes + courbes d'XP cumulée par (slot, grade, star) ----
  // `enhanceFactor` et `tierFactor` sont LUS des tables, comme le client
  // (CItem.GetEnchantFactor somme UpgradeFactorforOP des niveaux 1..L de son
  // slot ; GetBreakLimitFactor somme FactorArr de son (étoile, grade)). Le
  // contrat n'en porte qu'un scalaire : `singleValue` jette si un patch les
  // fait varier. `maxEnhanceLevel` est EN DUR dans le client
  // (MAIN_DEFINE.MAX_ITEM_ENCHANT_LEVEL = 10, CItem.EnchantEnable) : pas un
  // doublon de table, il reste en dur ici aussi.
  const enchantRows = loadTable('ItemEnchantTemplet');
  const enhanceFactor = singleValue(
    enchantRows
      .filter((r) => GEAR_SUBTYPES.has(r.ItemSubType ?? '') && Number(r.EnchantLevel) > 0)
      .map((r) => Number(r.UpgradeFactorforOP)),
    'ItemEnchantTemplet.UpgradeFactorforOP (gear, niveaux 1+)',
  );
  const maxEnhanceLevel = 10;
  const tierFactor = singleValue(
    loadTable('ItemBreakLimitTemplet').flatMap((r) =>
      [r.Factor1, r.Factor2, r.Factor3, r.Factor4].map(Number),
    ),
    'ItemBreakLimitTemplet.Factor1..4',
  );
  const expCurves: Record<string, number[]> = {};
  for (const r of enchantRows) {
    const slot = SLOT[r.ItemSubType ?? ''];
    if (!slot) continue;
    const lv = Number(r.EnchantLevel);
    if (lv < 0 || lv > maxEnhanceLevel) continue;
    for (const [grade, gradeKey] of [
      ['normal', 'Normal'],
      ['magic', 'Magic'],
      ['rare', 'Rare'],
      ['unique', 'Unique'],
    ] as const) {
      for (let star = 1; star <= 6; star++) {
        const v = r[`${gradeKey}_${star}`];
        if (v === undefined) continue;
        const key = `${slot}|${grade}|${star}`;
        (expCurves[key] ??= Array<number>(maxEnhanceLevel + 1).fill(0))[lv] = Number(v);
      }
    }
  }
  const singActivations = new Set<number>();
  const singStepsBySlot: Record<string, Record<number, number>> = {};
  for (const r of loadTable('SingularityEquipEnchantTemplet')) {
    const slot = SLOT[r.ItemSubType ?? ''];
    if (!slot) continue;
    const factor = Number(r.UpgradeFactorforOP);
    if (r.EnchantType === 'SET_ENCHANT') singActivations.add(factor);
    else if (r.EnchantType === 'SET_EQUIP_ENHANCE') {
      const next = Number(r.NextEnchantLevel);
      (singStepsBySlot[slot] ??= {})[next] = factor;
    }
  }
  const activation = [...singActivations][0] ?? 0;
  const slotSteps = Object.values(singStepsBySlot)[0] ?? {};
  const singularitySteps = Object.keys(slotSteps)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => slotSteps[Number(k)]);
  // Sous-stats de TOUS les groupes référencés par un gear (pas seulement les
  // pools majoritaires de sub-ticks) : un groupe qui divergerait casse ici.
  const gearSubGroups = new Set(
    itemTemplet
      .filter((it) => GEAR_SUBTYPES.has(it.ItemSubType ?? '') && it.SubOptionGroupID)
      .map((it) => it.SubOptionGroupID),
  );
  const itemOptionRows = loadTable('ItemOptionTemplet');
  emit('enhance.json', {
    enhanceFactor,
    tierFactor,
    maxEnhanceLevel,
    singularity: { activation, steps: singularitySteps },
    expCurves,
    gemSlots: gemSlotRules(loadTable('SpecialEquipEnchantTemplet')),
    reforge: {
      maxTicksPerSub: reforgeMaxTicks(itemOptionRows.filter((o) => gearSubGroups.has(o.GroupID))),
      ...reforgeBudgets(
        loadTable('ItemSmeltingTemplet'),
        loadTable('SingularityEquipEnchantTemplet'),
      ),
    },
  });

  // ---- sets + singularity-options + ee-passives (une passe ItemSpecialOption) ----
  const buffByID = new Map<string, Row>();
  for (const b of buffTemplet) {
    const cur = buffByID.get(b.BuffID ?? '');
    if (!cur || Number(b.Level) > Number(cur.Level)) buffByID.set(b.BuffID ?? '', b);
  }
  // `p2` / `p4` = stat de FICHE du palier, `null` quand il n'en a pas. Seul un
  // effet `IOT_STAT` en est une : le client verse les `IOT_BUFF` de set dans
  // `m_ItemSetBuffTempletList` (`CCharacterData.CreateBuffSetItem`), que
  // `GetStatPremiumBuffList` ne lit pas, et `CStatValue.SetSetItemValue` ignore
  // tout ce qui n'est pas `IOT_STAT`. Les effets de combat des sets
  // (Pulverization, Weakness, Augmentation, Immunity, Revenge…) n'ont donc
  // aucun `p2` / `p4` ; ils sont dans `combatEffects`, pour l'affichage
  // seulement. La prose `p2_desc` / `p4_desc` les décrit.
  function resolveSetEffectEntry(
    optionType: string | undefined,
    stat: string | undefined,
    ap: string | undefined,
    value: string | undefined,
  ): { st: string; ap?: string; v: number } | null {
    if (optionType !== 'IOT_STAT' || !stat || stat === 'ST_NONE') return null;
    return { st: stat, ap, v: Number(value) };
  }
  // `combatEffects` : effets `IOT_BUFF` d'un palier, pour l'affichage seulement
  // (cf. en-tête). Ligne du client : niveau = `BuffLevel_xP + 1`, ligne de plus
  // haut `Level` ≤ ce niveau (à égalité, la dernière) ; `BT_GROUP` déplié comme
  // `resolveBuffEffects` (equipment.ts).
  interface CombatEffect {
    buffId: string;
    type: string;
    st?: string;
    ap?: string;
    v?: number;
    target: string;
    cond?: string;
    /** Chaos Modules seulement, cf. `moduleGateOf`. */
    skills?: LaunchSkill[];
    dualOnly?: true;
    condStat?: string;
  }
  const setBuffRows = loadBuffIndex();
  const setBuffGroups = loadBuffGroups();
  function setBuffRowAt(buffId: string, level: number): Row | undefined {
    let best: Row | undefined;
    for (const r of setBuffRows.get(buffId) ?? []) {
      const lv = Number(r.Level);
      if (lv <= level && (!best || lv >= Number(best.Level))) best = r;
    }
    return best;
  }
  function combatEffectsOf(buffId: string, level: number, depth = 0): CombatEffect[] {
    if (depth > 4) throw new Error(`solver : BT_GROUP trop profond sous ${buffId}`);
    const b = setBuffRowAt(buffId, level);
    if (!b) throw new Error(`solver : buff de set ${buffId} sans ligne de niveau ≤ ${level}`);
    if (b.Type === 'BT_GROUP') {
      const grp = setBuffGroups.get(b.Value ?? '');
      if (!grp) throw new Error(`solver : groupe ${b.Value} du buff de set ${buffId} absent`);
      return grp.kids.flatMap((kid) => combatEffectsOf(kid, level, depth + 1));
    }
    return [
      {
        buffId: b.BuffID,
        type: b.Type,
        ...(b.StatType && b.StatType !== 'ST_NONE' ? { st: b.StatType } : {}),
        ...(b.ApplyingType ? { ap: b.ApplyingType } : {}),
        ...(b.Value ? { v: Number(b.Value) } : {}),
        target: b.TargetType,
        ...(b.BuffConditionType && b.BuffConditionType !== 'NONE'
          ? { cond: b.BuffConditionType }
          : {}),
      },
    ];
  }
  function setCombatEffects(s: Row, piece: '2P' | '4P'): CombatEffect[] | null {
    const buffId = setBuffId(s, piece);
    if (s[`OptionType_${piece}`] !== 'IOT_BUFF' || !buffId) return null;
    return combatEffectsOf(buffId.trim(), setBuffLevel(s, piece));
  }
  // GroupIDs des EE : la 1re part de l'UniqueOptionID d'un item EXCLUSIVE.
  const eeGroupIds = new Set<string>();
  for (const it of itemTemplet) {
    if (it.ItemSubType !== 'ITS_EQUIP_EXCLUSIVE') continue;
    for (const g of String(it.UniqueOptionID ?? '').split(',')) if (g) eeGroupIds.add(g);
  }

  interface SetOut {
    name: string | null;
    desc: string | null;
    levels: {
      level: number;
      p2: { st: string; ap?: string; v: number } | null;
      p4: { st: string; ap?: string; v: number } | null;
      p2_desc: string | null;
      p4_desc: string | null;
      breakLimitCounts: number[];
      ignoreLowSet: boolean;
      combatEffects: { p2: CombatEffect[] | null; p4: CombatEffect[] | null };
    }[];
  }
  const sets: Record<string, SetOut> = {};
  const singularityOptions: Record<string, unknown> = {};
  const eePassives: Record<
    string,
    { levelThreshold: number; st?: string; ap?: string; v: number }[]
  > = {};
  // Options de Chaos Module (ajout 1.4.23, `schema` inchangé) : une entrée par
  // LIGNE d'`ItemSpecialOptionTemplet` des groupes portés par un Module
  // (`SpecialOptionGroupID`), clé = `ID` de ligne = `WSItemData.SpecialOptionID`
  // d'un Module en jeu. `level` 1 = le plus fort ; `grade` = `OptionGrade`, le
  // rang affiché (1 = SSS … 10 = E, `SYS_SPECIAL_EQUIP_OPTION_GRADE_n` ; ajout
  // 13/12/2026, `schema` inchangé) : il diffère de `level` pour les Modules
  // Rares (groupes 34000 à 34400 : niveau 1 à 5 = rang 6 à 10), 335001 (1 / 6)
  // et les groupes 33601 à 33605 (2 / 7) ; égal seulement pour les Uniques
  // (33000 à 33400), d'où un champ à part ; `classLimit` = `CCT_*` brut ;
  // `effect` = clé de l'effet commune à ses niveaux (`DescID` sans le niveau) ;
  // `combatOnly` = `!isStatSheetBuff` (aucun au 08/12/2026 : effets de combat) ;
  // `combatEffects` = le buff déplié comme ceux des sets. Le client les ignore
  // en PvP et en RTA (`IsChaosGrowthExcludedContent`).
  // Ajout 20/12/2026 (`schema` inchangé), sur l'entrée de `combatEffects` :
  // `skills` = attaques servies (absent : toutes) ; `dualOnly` = la Dual Attack
  // seulement ; `condStat` = stat comparée par `cond` (`ST_*`, la cible au plus égale
  // au porteur pour `TARGET_UNDER_COMPARE_TO_STAT_CASTER`).
  const COMPARED_STAT_TYPE: Record<number, string> = {
    4: 'ST_ATK',
    15: 'ST_BUFF_CHANCE',
    16: 'ST_BUFF_RESIST',
  };
  function moduleGateOf(b: Row): Pick<CombatEffect, 'skills' | 'dualOnly' | 'condStat'> {
    const callers = splitCsv(b.CallerSkillType).filter((c) => c !== 'SKT_ALL');
    const dual = callers.length > 0 && callers.every((c) => c.startsWith('SKT_BACKUP_'));
    const skills = dual ? [] : callers.map((c) => SLOT_OF[c]);
    if (skills.some((s) => !s))
      throw new Error(`solver : Chaos Module ${b.BuffID}, attaques ${b.CallerSkillType}`);
    const compares = b.BuffConditionType?.endsWith('_COMPARE_TO_STAT_CASTER');
    const condStat = compares ? COMPARED_STAT_TYPE[Number(b.BuffConditionValue)] : undefined;
    if (compares && !condStat)
      throw new Error(`solver : Chaos Module ${b.BuffID}, stat ${b.BuffConditionValue} comparée`);
    return {
      ...(skills.length ? { skills } : {}),
      ...(dual ? { dualOnly: true } : {}),
      ...(condStat ? { condStat } : {}),
    };
  }
  function chaosModuleOptionsOf(items: Row[], rows: Row[]): Record<string, unknown> {
    const classOfGroup = new Map<string, string>();
    for (const it of items)
      if (it.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE' && it.SpecialOptionGroupID)
        classOfGroup.set(it.SpecialOptionGroupID, it.ClassLimit ?? 'CCT_NONE');
    // Une option qu'aucun Module ne tire plus reste servie : les pièces déjà possédées
    // la portent encore (335001, Starter 310005 d'avant le patch du 22/12/2026). Sa
    // classe est celle des options tirées du même effet.
    const effectOf = (s: Row): string => String(s.DescID ?? '').replace(/_\d+$/, '');
    const classOfEffect = new Map<string, string>();
    for (const s of rows) {
      const cls = classOfGroup.get(s.GroupID ?? '');
      if (cls) classOfEffect.set(effectOf(s), cls);
    }
    const out: Record<string, unknown> = {};
    for (const s of rows) {
      let classLimit = classOfGroup.get(s.GroupID ?? '');
      if (!classLimit) {
        if (!s.BuffID?.startsWith('BID_CHAOS_MODULE_')) continue;
        classLimit = classOfEffect.get(effectOf(s));
        if (!classLimit)
          throw new Error(`solver : option de Chaos Module ${s.ID} plus tirée, classe inconnue`);
      }
      const buff = s.BuffID ? buffByID.get(s.BuffID) : undefined;
      if (s.OptionType !== 'IOT_BUFF' || !s.BuffID || !buff)
        throw new Error(`solver : option de Chaos Module ${s.ID} sans buff résolu`);
      const grade = moduleOptionGradeOf(s);
      out[s.ID] = {
        group: s.GroupID,
        classLimit,
        effect: effectOf(s),
        level: Number(s.Level),
        grade,
        weight: Number(s.Rate),
        buffId: s.BuffID,
        name: textSkill.get(s.NameID ?? '') ?? null,
        desc: textSkill.get(s.DescID ?? '') ?? null,
        combatOnly: !isStatSheetBuff(buff),
        combatEffects: combatEffectsOf(s.BuffID, 1).map((e) => {
          const b = setBuffRowAt(e.buffId, 1);
          return b ? { ...e, ...moduleGateOf(b) } : e;
        }),
      };
    }
    return out;
  }
  // Équipement Chaos (ajout 11/12/2026, `schema` inchangé) : ce qui relie une
  // pièce Chaos en jeu aux lignes déjà servies par id. Valeurs : `options.json`
  // (Reactor : ids de `WSItemData.OptionList`, pas de facteur d'amélioration,
  // aucune table d'enchant pour ces sous-types) et `buffs.json` ; effets de
  // Module : `chaos-module-options.json`. Le client ignore tout en PvP et RTA.
  // Ajout 13/12/2026 (carte « Scrap value » de Gear Solver, `schema` inchangé) : `canSell`, `sellPrice`,
  // `canDissolve`, `dissolve` sur chaque Reactor et Module, comme une entrée
  // d'`equipment.json` (`equipmentScrap`, `chaosScrap` plus haut).
  function chaosEquipmentOf(items: Row[], optionRows: Row[]): Record<string, unknown> {
    const reactors: Record<string, { grade: string; slots: string[] } & SolverScrap> = {};
    const modules: Record<
      string,
      { grade: string; classLimit: string; group: string } & SolverScrap
    > = {};
    const scrapOf = (id: string): SolverScrap => {
      const s = chaosScrap.get(id);
      if (!s) throw new Error(`solver : pièce Chaos ${id} sans vente ni désassemblage calculés`);
      return s;
    };
    for (const it of items) {
      if (it.ItemSubType === 'ITS_EQUIP_CHAOS_REACTOR')
        reactors[it.ID] = {
          grade: it.ItemGrade ?? '',
          slots: splitCsv(it.MainOptionGroupID),
          ...scrapOf(it.ID),
        };
      else if (it.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE')
        modules[it.ID] = {
          grade: it.ItemGrade ?? '',
          classLimit: it.ClassLimit ?? 'CCT_NONE',
          group: it.SpecialOptionGroupID ?? '',
          ...scrapOf(it.ID),
        };
    }
    const wanted = new Set(Object.values(reactors).flatMap((r) => r.slots));
    // Servis sans être dans un `slots` : le rang des lignes des pièces déjà possédées.
    // Un groupe qu'un patch retire du tirage reste en table, dans le même millier
    // d'ids que les groupes tirés, que les Reactors sont seuls à occuper (30000,
    // 30100 et 30200 du Starter 300003, retirés le 22/12/2026).
    const blockOf = (g: string | undefined): number => Math.floor(Number(g) / 1000);
    const blocks = new Set([...wanted].map(blockOf));
    for (const o of optionRows) if (blocks.has(blockOf(o.GroupID))) wanted.add(o.GroupID!);
    const reactorGroups: Record<string, { id: string; grade: number; weight: number }[]> = {};
    for (const o of optionRows)
      if (wanted.has(o.GroupID ?? ''))
        (reactorGroups[o.GroupID ?? ''] ??= []).push({
          id: o.ID,
          grade: Number(o.OptionGrade),
          weight: Number(o.Rate),
        });
    for (const g of wanted)
      if (!reactorGroups[g]?.length) throw new Error(`solver : groupe de Reactor ${g} vide`);
    // Astral Prisms : sous-option d'une pièce Chaos (`SubOptionList`, pièces à
    // durabilité seulement) → objet prisme (`GetGemItemTempletBySubOptionID` :
    // l'option est dans un `SubOptionGroupID` du prisme) → élément
    // (`GetAstralPrismElement`). Niveau du buff (`GetPrismBuffLevel`) = nombre de
    // prismes de CET élément sur la pièce, au moins 1.
    const byGroup = new Map<string, Row[]>();
    for (const o of optionRows)
      (byGroup.get(o.GroupID ?? '') ?? byGroup.set(o.GroupID ?? '', []).get(o.GroupID ?? '')!).push(
        o,
      );
    const prisms: Record<string, { item: string; element: string; buffId: string }> = {};
    for (const it of items) {
      const m = /^ITS_ASTRAL_PRISM_([A-Z]+)$/.exec(it.ItemSubType ?? '');
      if (!m) continue;
      for (const g of splitCsv(it.SubOptionGroupID))
        for (const o of byGroup.get(g) ?? []) {
          if (o.OptionType !== 'IOT_BUFF' || !o.BuffID)
            throw new Error(`solver : option ${o.ID} du prisme ${it.ID} sans buff`);
          if (!buffs[o.BuffID])
            throw new Error(`solver : buff de prisme ${o.BuffID} absent de buffs.json`);
          prisms[o.ID] = { item: it.ID, element: `CET_${m[1]}`, buffId: o.BuffID };
        }
    }
    return { reactors, reactorGroups, modules, prisms };
  }
  for (const s of specialOptRows) {
    const initialDesc = textItem.get(s.DescID ?? '') ?? textItem.get(s.SimpleDescID ?? '') ?? null;
    const g = (sets[s.GroupID ?? ''] ??= {
      name: textItem.get(s.NameID ?? '') ?? null,
      desc: initialDesc,
      levels: [],
    });
    g.desc ??= initialDesc;
    const setLevel = Number(s.Level);
    // setLevel 1 = palier 4★ (tiers[0] de la vue equipment), 2 = palier 6★ (tiers[1]).
    const tierView = setsView[s.GroupID ?? '']?.tiers?.[setLevel - 1];
    g.levels.push({
      level: setLevel,
      p2: resolveSetEffectEntry(
        s.OptionType_2P,
        s.StatType_2P,
        s.ApplyingType_2P,
        s.OptionValue_2P,
      ),
      p4: resolveSetEffectEntry(
        s.OptionType_4P,
        s.StatType_4P,
        s.ApplyingType_4P,
        s.OptionValue_4P,
      ),
      p2_desc: setProse(tierView?.['2p']),
      p4_desc: setProse(tierView?.['4p']),
      // Règle d'agrégation par pièce : en-tête du fichier (outerpedia est la source).
      breakLimitCounts: String(s.BreakLimitCount ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map(Number),
      ignoreLowSet: bool(s.IgnoreLowSet),
      combatEffects: { p2: setCombatEffects(s, '2P'), p4: setCombatEffects(s, '4P') },
    });
    // Options Singularité (groupes 30000/31000) — TOUTES émises ; seules les
    // inconditionnelles BT_STAT_PREMIUM comptent hors combat (combatOnly sinon).
    if (
      s.OptionType === 'IOT_BUFF' &&
      s.BuffID &&
      (s.GroupID === '30000' || s.GroupID === '31000')
    ) {
      const buff = buffByID.get(s.BuffID);
      if (buff && buff.StatType && buff.StatType !== 'ST_NONE') {
        const unconditional =
          buff.Type === 'BT_STAT_PREMIUM' &&
          (!buff.BuffConditionType || buff.BuffConditionType === 'NONE');
        singularityOptions[s.ID] = {
          st: buff.StatType,
          ap: buff.ApplyingType,
          v: Number(buff.Value),
          name: textSkill.get(s.NameID ?? '') ?? null,
          desc: textSkill.get(s.DescID ?? '') ?? null,
          combatOnly: !unconditional,
        };
      }
    }
    // Passif EE à palier de niveau — split des BuffID à VIRGULES (bug Eris :
    // le lookup de la chaîne entière perdait aussi le passif SELF ; 7 EE touchés).
    // Filtre = celui du client (`isStatSheetBuff`), pas de condition ni de durée.
    if (s.BuffID && eeGroupIds.has(s.GroupID ?? '')) {
      for (const bid of String(s.BuffID).split(',')) {
        if (!bid) continue;
        const buff = buffByID.get(bid);
        if (buff && isStatSheetBuff(buff)) {
          (eePassives[s.GroupID ?? ''] ??= []).push({
            levelThreshold: Number(s.Level),
            st: buff.StatType,
            ap: buff.ApplyingType,
            v: Number(buff.Value),
          });
        }
      }
    }
    // Option unique `IOT_STAT` d'un EE (seul cas au 15/10 : 2100078, Fatal, CHD
    // +300 à +10) : le client la verse par `CStatValue.SetItemOptionsValue`
    // (branche `ITS_EQUIP_EXCLUSIVE`) dans `m_nItemOptionValue`, pas en buff.
    // gear-solver range toute entrée d'`ee-passives` dans le canal buff ; pour
    // un `OAT_ADD` les deux canaux s'additionnent au même endroit de
    // `CFormula.CalcFinalStat`, pas pour un `OAT_RATE`.
    if (
      eeGroupIds.has(s.GroupID ?? '') &&
      s.OptionType === 'IOT_STAT' &&
      s.StatType &&
      s.StatType !== 'ST_NONE'
    ) {
      if (s.ApplyingType !== 'OAT_ADD') {
        throw new Error(
          `solver : option unique IOT_STAT ${s.ID} de l'EE ${s.GroupID} en ${s.ApplyingType} — ` +
            `une version installée de gear-solver la lirait dans le canal buff, faux hors ` +
            `OAT_ADD : il faut d'abord un champ qui dise le canal (étape (a) de l'en-tête)`,
        );
      }
      (eePassives[s.GroupID ?? ''] ??= []).push({
        levelThreshold: Number(s.Level),
        st: s.StatType,
        ap: s.ApplyingType,
        v: Number(s.OptionValue),
      });
    }
  }
  emit('sets.json', sets);
  emit('singularity-options.json', singularityOptions);
  emit('chaos-module-options.json', chaosModuleOptionsOf(itemTemplet, specialOptRows));
  emit('chaos-equipment.json', chaosEquipmentOf(itemTemplet, itemOptionRows));
  emit('ee-passives.json', eePassives);

  // ---- equipment-passives : texte du passif par palier de breakthrough ----
  const specialOptByID = new Map<string, Row>();
  for (const r of specialOptRows) if (!specialOptByID.has(r.ID)) specialOptByID.set(r.ID, r);
  const buffLevelsByID = new Map<string, Row[]>();
  for (const b of buffTemplet) {
    if (!b.BuffID) continue;
    const arr = buffLevelsByID.get(b.BuffID) ?? [];
    arr.push(b);
    buffLevelsByID.set(b.BuffID, arr);
  }
  for (const arr of buffLevelsByID.values()) arr.sort((a, b) => Number(a.Level) - Number(b.Level));

  function maxBuffLevel(buffIdStr: string): number {
    const first = buffIdStr.split(',')[0].trim();
    const rows = buffLevelsByID.get(first) ?? [];
    return rows.length ? Math.max(...rows.map((b) => Number(b.Level) || 1)) : 1;
  }
  // Valeurs d'un palier pour `fillValuePlaceholders`, le résolveur unique de la
  // famille `[Value]` / `[Rate]` / `[Turn]` : un buff manquant y arrive en
  // « ? » écrit (`fmtValue`, `fmtTurn`), donc coloré comme une valeur.
  function tokenValues(buffIdStr: string, level: number): BuffValues {
    const b0 = findBuff(buffLevelsByID, buffIdStr, level, 0);
    const b2 = findBuff(buffLevelsByID, buffIdStr, level, 1);
    const b4 = findBuff(buffLevelsByID, buffIdStr, level, 3);
    const b5 = findBuff(buffLevelsByID, buffIdStr, level, 4);
    return {
      value: fmtValue(b0),
      rate: b0 && b0.CreateRate ? `${jsNum(Number(b0.CreateRate) / 10)}%` : '?',
      turn: fmtTurn(b0),
      value2: fmtValue(b2),
      turn2: fmtTurn(b2),
      value4: fmtValue(b4),
      value5: fmtValue(b5),
    };
  }
  const substitute = (tpl: string, vals: BuffValues): string =>
    fillValuePlaceholders(tpl, vals, true);

  // Talisman + EE passent par la table multi-tier ci-dessous, pas ici.
  const MULTI_TIER_SUBTYPES = new Set(['ITS_EQUIP_OOPARTS', 'ITS_EQUIP_EXCLUSIVE']);
  type StatEntry = { st: string; ap?: string; v: number };
  const equipmentPassives: Record<
    string,
    { name: string | null; textByTier: string[]; statsByTier?: StatEntry[][] }
  > = {};
  for (const it of itemTemplet) {
    if (!SLOT[it.ItemSubType ?? '']) continue;
    if (MULTI_TIER_SUBTYPES.has(it.ItemSubType ?? '')) continue;
    const uo = it.UniqueOptionID;
    if (!uo || uo === '0') continue;
    const opt = specialOptByID.get(String(uo).split(',')[0].trim());
    if (!opt) continue;
    const buffIdStr = opt.BuffID ?? '';
    if (!buffIdStr) continue;
    const descId = opt.DescID || opt.CustomCraftDescID;
    if (!descId) continue;
    const desc = textSkill.get(descId);
    if (!desc) continue;
    const maxLv = maxBuffLevel(buffIdStr);
    const textByTier: string[] = [];
    for (let lv = 1; lv <= maxLv; lv++)
      textByTier.push(substitute(desc, tokenValues(buffIdStr, lv)));
    equipmentPassives[it.ID] = { name: textSkill.get(opt.NameID ?? '') ?? null, textByTier };
    // Buffs uniques qui touchent la fiche (`isStatSheetBuff`, cachés compris) :
    // le client les prend dans `m_ItemBuffTempletList` au niveau de buff
    // 1 + breakthrough (spec damage-formula § 17.5). Indexé comme `textByTier`,
    // valeurs brutes (OAT_RATE en per-mille, signe gardé).
    const sheetBuffIds = buffIdStr
      .split(',')
      .map((b) => b.trim())
      .filter((b) => (buffLevelsByID.get(b) ?? []).some(isStatSheetBuff));
    if (sheetBuffIds.length) {
      equipmentPassives[it.ID].statsByTier = textByTier.map((_, i) =>
        sheetBuffIds.flatMap((bid) => {
          const b = buffRowAtLevel(buffLevelsByID, bid, i + 1);
          return b && isStatSheetBuff(b)
            ? [{ st: b.StatType ?? '', ap: b.ApplyingType, v: Number(b.Value) }]
            : [];
        }),
      );
    }
  }
  emit('equipment-passives.json', equipmentPassives);

  // ---- multi-tier-passives : talisman/EE (base + palier +10) ----
  const multiTierPassives: Record<
    string,
    { name: string | null; tiers: { unlockLevel: number; isAdd: boolean; desc: string }[] }
  > = {};
  for (const it of itemTemplet) {
    if (!MULTI_TIER_SUBTYPES.has(it.ItemSubType ?? '')) continue;
    const uoIds = String(it.UniqueOptionID ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s !== '0');
    if (uoIds.length === 0) continue;
    const tiers: { unlockLevel: number; isAdd: boolean; desc: string }[] = [];
    let nameForItem: string | null = null;
    for (const uid of uoIds) {
      const opt = specialOptByID.get(uid);
      if (!opt) continue;
      const descId = opt.DescID || opt.CustomCraftDescID;
      const buffIdStr = opt.BuffID ?? '';
      if (!descId || !buffIdStr) continue;
      const descTpl = textSkill.get(descId);
      if (!descTpl) continue;
      nameForItem ??= textSkill.get(opt.NameID ?? '') ?? null;
      // Deux encodages coexistent (BuffID par palier vs BuffID partagé à deux
      // Levels) — le lookup au Level de la ligne, borné au max du buff, couvre
      // les deux (règle reprise de l'ancien build.mjs).
      const buffMaxLv = maxBuffLevel(buffIdStr);
      const lookupLv = Math.min(Number(opt.Level) || 1, buffMaxLv);
      tiers.push({
        unlockLevel: Number(opt.Level) || 1,
        isAdd: opt.IsAdd === 'True',
        desc: substitute(descTpl, tokenValues(buffIdStr, lookupLv)),
      });
    }
    if (tiers.length === 0) continue;
    tiers.sort((a, b) => a.unlockLevel - b.unlockLevel);
    multiTierPassives[it.ID] = { name: nameForItem, tiers };
  }
  emit('multi-tier-passives.json', multiTierPassives);

  // ---- gems : 15001..15054 = 9 stats × 6 niveaux, cross-check contre options ----
  const GEM_STAT_BY_INDEX = [
    { st: 'ST_ATK', ap: 'OAT_RATE', type: 'ATK' },
    { st: 'ST_DEF', ap: 'OAT_RATE', type: 'Def' },
    { st: 'ST_HP', ap: 'OAT_RATE', type: 'Heal' },
    { st: 'ST_CRITICAL_RATE', ap: 'OAT_ADD', type: 'CriRate' },
    { st: 'ST_CRITICAL_DMG_RATE', ap: 'OAT_ADD', type: 'CriDmgRate' },
    { st: 'ST_BUFF_CHANCE', ap: 'OAT_RATE', type: 'BuffChance' },
    { st: 'ST_BUFF_RESIST', ap: 'OAT_RATE', type: 'BuffResist' },
    { st: 'ST_DMG_BOOST', ap: 'OAT_ADD', type: 'DMG_INCREASE' },
    { st: 'ST_DMG_REDUCE_RATE', ap: 'OAT_ADD', type: 'DMG_REDUCE' },
  ];
  // Base des ids et niveau max LUS des gemmes d'ItemTemplet (15001, 6★ en 1.11) ;
  // le client reconnaît une gemme à `ItemType == IT_GEM` et son niveau à `BasicStar`.
  const gemItems = itemTemplet.filter((r) => r.ItemType === 'IT_GEM');
  const GEMS_BASE_ID = Math.min(...gemItems.map((r) => Number(r.ID)));
  const GEM_MAX_LEVEL = Math.max(...gemItems.map((r) => Number(r.BasicStar)));
  const gems: Record<string, unknown> = {};
  for (let lv = 1; lv <= GEM_MAX_LEVEL; lv++) {
    for (let i = 0; i < GEM_STAT_BY_INDEX.length; i++) {
      const id = String(GEMS_BASE_ID + (lv - 1) * GEM_STAT_BY_INDEX.length + i);
      const slot = GEM_STAT_BY_INDEX[i];
      const opt = options[id];
      // Un drift du mapping (réordonnancement du jeu) SKIPPE l'entrée → visible
      // au rebuild suivant plutôt qu'une gemme silencieusement fausse.
      if (!opt || !('st' in opt) || opt.st !== slot.st || opt.ap !== slot.ap) continue;
      gems[id] = { type: slot.type, level: lv, st: opt.st, ap: opt.ap, v: opt.v };
    }
  }
  emit('gems.json', gems);

  // ---- exp-character / trust-character ----
  const expRowsRaw = loadTable('ExpCharacterTemplet').map((r) => ({
    lv: Number(r.Level),
    exp: Number(r.TotalExp),
    trustExp: Number(r.TrustExp),
  }));
  const maxLv = expRowsRaw.reduce((m, r) => Math.max(m, r.lv), 0);
  const expCurveByLevel = Array<number>(maxLv + 1).fill(0);
  for (const r of expRowsRaw) expCurveByLevel[r.lv] = r.exp;
  emit('exp-character.json', expCurveByLevel);

  // Plafond de confiance EN DUR dans le client (MAIN_DEFINE.MAX_TRUST_LEVEL = 100).
  const trustCurveByLevel = Array<number>(101).fill(0);
  for (const r of expRowsRaw) if (r.lv >= 1 && r.lv <= 100) trustCurveByLevel[r.lv] = r.trustExp;
  emit('trust-character.json', trustCurveByLevel);

  // ---- trust-buffs ----
  const trustBuffStats = new Map<string, { stat?: string; apply?: string; value: number }>();
  for (const b of buffTemplet) {
    if (!b.BuffID?.startsWith('trust_level_')) continue;
    trustBuffStats.set(b.BuffID, {
      stat: b.StatType,
      apply: b.ApplyingType,
      value: Number(b.Value),
    });
  }
  const trustBuffs = loadTable('TrustBuffTemplet')
    .map((r) => ({
      tier: Number(r.ID),
      buffId: r.BuffID,
      ...(trustBuffStats.get(r.BuffID ?? '') ?? null),
    }))
    .filter((r) => (r as { stat?: string }).stat);
  emit('trust-buffs.json', trustBuffs);

  // ---- char-level-max (par (BasicStar, Step), 1re ligne d'élément gagne) ----
  const charLevelMax: Record<string, unknown> = {};
  for (const r of loadTable('CharacterMaxLevelTemplet')) {
    const key = `${Number(r.BasicStar)}|${Number(r.Step)}`;
    if (charLevelMax[key]) continue;
    charLevelMax[key] = {
      requireLevel: Number(r.RequireLevel),
      maxLevel: Number(r.MaxLevel),
      statModifierAfter100: Number(r.LevelUpStatModifierAfter100),
    };
  }
  emit('char-level-max.json', charLevelMax);

  // ---- progression : niveau de déblocage des paliers d'évolution ----
  emit('progression.json', {
    evoUnlockLevel: evoUnlockLevels(loadTable('CharacterEvolutionTemplet')),
  });

  // ---- archive-bonus ----
  const archiveBonusCurve = loadTable('ArchiveBonusTemplet')
    .map((r) => ({ requiredCount: Number(r.CompleteCount), level: Number(r.Level) }))
    .sort((a, b) => a.requiredCount - b.requiredCount);
  emit('archive-bonus.json', archiveBonusCurve);

  // ---- ingredients + codex ----
  const characterTemplet = loadTable('CharacterTemplet');
  const skillLevels = loadTable('CharacterSkillLevelTemplet');
  const fusionTemplet = loadTable('CharacterFusionTemplet');
  const ingredientsResult = computeCharacterIngredients({
    characterTemplet,
    evoStats: loadTable('CharacterEvolutionStatTemplet'),
    archiveStats: loadTable('CharacterArchiveStatTemplet'),
    transcendent: loadTable('CharacterTranscendentTemplet'),
    skillLevels,
    buffs: buffTemplet,
    awakLevels: loadTable('CharacterAwakeningLevelTemplet'),
    awakNodes: loadTable('CharacterAwakeningNodeTemplet'),
    fusionTemplet,
    fusionLevelTemplet: loadTable('CharacterFusionLevelTemplet'),
  });
  emit('codex-curve.json', ingredientsResult.codexByLevel satisfies CodexLevel[]);
  emit('personal-gift.json', { byNode: ingredientsResult.personalGiftByNode });

  // ---- team-bosses : boss par mode de l'écran Teams (ajout 16/12/2026) ----
  const singularity = buildSingularity();
  const chaosRift = buildChaosRift();
  emit('team-bosses.json', buildTeamBosses({ singularity, chaosRift }));
  // ---- chaos-rift : tirages, récompenses fixes et règles (ajout 22/12/2026) ----
  emit(
    'chaos-rift.json',
    buildSolverChaosRift(chaosRift, loadTable('ChaosDungeonTemplet'), rewards),
  );
  // ---- boss-targets : boss comme cible de dégâts (ajout 20/12/2026) ----
  emit('boss-targets.json', buildBossTargets(singularity));

  // ---- damage-nodes : nœuds qui s'ajoutent au taux de dégâts (ajout 20/12/2026) ----
  emit('damage-nodes.json', buildDamageNodes(buildDamageGrowth(), loadBuffIndex()));

  // ---- hero-growth + chests : suivi de progression des héros (ajout 17/12/2026) ----
  const heroGrowth = buildSolverHeroGrowth({
    growth: buildHeroGrowth({ catalog: inputs.catalog }),
    transcend: buildTranscend(),
    maxLevel: loadTable('CharacterMaxLevelTemplet'),
    items: itemTemplet,
    enchantExp: loadTable('ItemEnchantExpTemplet'),
    awakening: {
      groups: loadTable('CharacterAwakeningTemplet'),
      nodes: loadTable('CharacterAwakeningNodeTemplet'),
      levels: loadTable('CharacterAwakeningLevelTemplet'),
      nameOf: (id) => resolveText(loadTextIndex('TextSystem'), id).en,
    },
  });
  emit('hero-growth.json', heroGrowth);
  emit(
    'chests.json',
    buildChests({
      items: itemTemplet,
      tables: rewards,
      progressionIds: progressionItemIds(heroGrowth),
      assetTypes: assetTypeNames(),
      desc: (it) => textItem.get(it.DescID ?? '') ?? null,
      warn: (line) => console.warn(`⚠ solver : ${line}`),
    }),
  );

  // ---- characters (+ dmgStat/dmgSec/noCrit re-dérivés des tables BRUTES) ----
  // L'ancien monde lisait `public/damage-calc/buffs/{id}.json` (dérivé,
  // disparu). Équivalences brutes, calibrées sur la référence gear-solver :
  //   - dmgStat : BT_SWAP_STAT_ATTACK (ST_DEF/ST_HP) sur un skill du kit ;
  //   - dmgSec  : BT_DMG_OWNER_STAT, ratio = Value/1000 (> 0), plus haut par stat ;
  //     kitDmgSec = les mêmes buffs, une entrée chacun ;
  //   - noCrit  : ST_CRITICAL_RATE ≤ −1000 sur ME — le jeu l'encode en buff
  //     `_passive` réappliqué à CHAQUE SKILL_START (Turn=1), donc toujours
  //     actif en pratique (Rhona, K.Tamamo, G.Nella).
  const skillRowsBySkillId = new Map<string, Row[]>();
  for (const r of skillLevels) {
    const arr = skillRowsBySkillId.get(r.SkillID ?? '') ?? [];
    arr.push(r);
    skillRowsBySkillId.set(r.SkillID ?? '', arr);
  }
  const SCALING_STAT_TO_KEY: Record<string, string> = {
    ST_ATK: 'atk',
    ST_DEF: 'def',
    ST_HP: 'hp',
    ST_SPEED: 'spd',
    ST_BUFF_CHANCE: 'eff',
    ST_CRITICAL_RATE: 'crc',
  };
  // dmgStat/dmgSec : la règle vit dans lib/kit-scaling.ts, PARTAGÉE avec
  // damage-scaling (kit principal, buffs posés sur soi) ; ici on ne fait que
  // projeter dans les clés du contrat — une stat hors de SCALING_STAT_TO_KEY
  // n'a pas de clé chez gear-solver, elle tombe. kitScaling lit aussi les
  // FORMES de combat (Demiurge Saeran). noCrit, lui, se cherche sur TOUS les
  // Skill_* (le `_passive` de Rhona vit hors S1-S3), de la ligne de base
  // seulement : les formes n'y sont pas lues.
  const kitTables = loadKitScalingTables();
  // eeDmgSec : même projection, pour les stats que l'EE PORTÉ convertit en
  // dégâts. Une stat sans clé jette : la taire cacherait un scaling au solveur.
  const eeScalingOf = eeScalings({
    items: itemTemplet,
    options: specialOptRows,
    buffs: kitTables.buffs,
    groups: kitTables.groups,
  });
  const eeDmgSecOf = (id: string) =>
    eeScalingOf.get(id)?.map(({ stat, ...rest }) => {
      const key = SCALING_STAT_TO_KEY[stat];
      if (!key) throw new Error(`solver : EE de ${id}, stat de dégâts sans clé (${stat})`);
      return { stat: key, ...rest };
    });
  // teamPassives : cf. lib/team-passives.ts. Un passif de Core Fusion suit le
  // niveau de FUSION, dont `Skill_23_Level` donne le niveau du passif.
  const teamPassivesOf = teamPassiveReader({
    levelsBySkill: kitTables.levelsBySkill,
    buffs: kitTables.buffs,
    groups: kitTables.groups,
    items: itemTemplet,
    options: specialOptRows,
  });
  const fusionLevels = loadTable('CharacterFusionLevelTemplet');
  function firstOf(values: number[], what: string): number {
    if (!values.length) throw new Error(`solver : ${what} sans palier connu`);
    return Math.min(...values);
  }
  function kitTiersOf(id: string): KitTiers {
    const group = fusionTemplet.find((r) => r.ChangeCharID === id)?.FusionGroupID;
    return {
      stars: (level) => firstOf(starsOfSkill8(id, level), `${id} Skill_8 niveau ${level}`),
      fusion: (level) =>
        firstOf(
          fusionLevels
            .filter((r) => r.FusionGroupID === group && Number(r.Skill_23_Level) >= level)
            .map((r) => Number(r.FusionLevel)),
          `${id} Skill_23 niveau ${level}`,
        ),
    };
  }
  function teamPassivesField(c: Row, tiers = kitTiersOf(c.ID)) {
    return teamPassivesOf(c, tiers.stars, tiers.fusion);
  }
  const ALL_SKILL_COLS = Array.from({ length: 23 }, (_, i) => `Skill_${i + 1}`);
  // Palier de transcendance (clé de `transcendByStar`) qui débloque un niveau de
  // Skill_8. Un buff conditionné au niveau d'un AUTRE skill jette : le contrat
  // n'a pas de champ pour le dire (aucun cas au 20/12/2026).
  function starsOfSkill8(id: string, level: number): number[] {
    return Object.entries(ingredientsResult.characters[id]?.transcendByStar ?? {})
      .filter(([, t]) => t.skillLevel >= level)
      .map(([star]) => Number(star));
  }
  function minStarsOf(id: string, from: NonNullable<KitBonus['from']>): number {
    const stars = from.col === 'Skill_8' ? starsOfSkill8(id, from.level) : [];
    if (!stars.length)
      throw new Error(
        `solver : kitDmgSec de ${id} actif au niveau ${from.level} de ${from.col}, sans palier connu`,
      );
    return Math.min(...stars);
  }
  /** `heroId` : le héros dont on lit les paliers (celui de base, pour une forme de combat). */
  function deriveDmgScaling(
    c: Row,
    heroId = c.ID,
  ): {
    dmgStat?: string;
    dmgSec?: { stat: string; ratio: number }[];
    kitDmgSec?: { stat: string; ratio: number; skills?: ScalingSkill[]; minStars?: number }[];
    noCrit?: boolean;
  } {
    const scaling = kitScaling(c, kitTables);
    const swapKey = SCALING_STAT_TO_KEY[scaling.attackStat ?? ''];
    const dmgStat = swapKey === 'def' || swapKey === 'hp' ? swapKey : null;
    const kitDmgSec = scaling.bonus.flatMap(({ stat, ratio, skills, from }) => {
      const key = SCALING_STAT_TO_KEY[stat];
      if (!key) return [];
      const minStars = from && minStarsOf(heroId, from);
      return [
        { stat: key, ratio, ...(skills ? { skills } : {}), ...(minStars ? { minStars } : {}) },
      ];
    });
    const topRatio = new Map<string, number>();
    for (const { stat, ratio } of kitDmgSec)
      topRatio.set(stat, Math.max(topRatio.get(stat) ?? 0, ratio));
    const dmgSec = [...topRatio].map(([stat, ratio]) => ({ stat, ratio }));
    let noCrit = false;
    const forEachBuff = (cols: string[], fn: (b: Row) => void): void => {
      for (const col of cols) {
        const sid = c[col];
        if (!sid) continue;
        const seen = new Set<string>();
        for (const row of skillRowsBySkillId.get(String(sid)) ?? []) {
          for (const bid of String(row.BuffID ?? '').split(',')) {
            if (!bid || seen.has(bid)) continue;
            seen.add(bid);
            for (const b of buffLevelsByID.get(bid) ?? []) {
              if (b.TargetType !== 'ME') continue;
              fn(b);
            }
          }
        }
      }
    };
    forEachBuff(ALL_SKILL_COLS, (b) => {
      if (b.StatType === 'ST_CRITICAL_RATE' && Number(b.Value) <= -1000) noCrit = true;
    });
    return {
      ...(dmgStat ? { dmgStat } : {}),
      ...(dmgSec.length ? { dmgSec, kitDmgSec } : {}),
      ...(noCrit ? { noCrit: true } : {}),
    };
  }

  // ---- bestSkill : « meilleur hit » (S1/S2/S3 + bursts, niveau max) ----
  // Kit offensif de l'extracteur damage (mêmes tables, même build — pas de
  // lecture d'un artefact committé potentiellement périmé) ; la sélection
  // vit dans solver-best-skill.ts. Un perso sans donnée est SIGNALÉ, jamais
  // comblé ici : c'est gear-solver qui replie (1000 ‰) et l'affiche.
  const damage = buildDamageCharacters();
  const withoutBestSkill: string[] = [];
  // kitPen / eePen : PEN posée au lancement, cf. solver-launch-pen.ts.
  const effects = buildEffectGlossary();
  const tooltipGroups = new Map(
    loadTable('ToolTipGroupTemplet').map((g) => [g.ID, splitCsv(g.ToolTipMember)]),
  );
  const nameOf = (id: string): string | undefined =>
    (effects.effects.get(id) ?? effects.effects.get(effects.byTooltip.get(id) ?? ''))?.name.en;
  const penTables = {
    buffs: kitTables.buffs,
    groups: kitTables.groups,
    // `id` = `BuffConditionValue`, un GROUPE : son numéro peut être aussi celui d'un
    // effet sans rapport (51 = Fierce Offensive de Notia, pas l'effet 51).
    effectName: (id: string): string => {
      const members = tooltipGroups.get(id);
      if (!members || members.includes(id)) {
        const name = nameOf(id);
        if (name) return name;
      } else {
        const names = new Set(members.map(nameOf));
        const [name] = names;
        if (names.size === 1 && name) return name;
      }
      throw new Error(`solver : effet ${id} sans nom`);
    },
    tooltipGroups,
  };
  // ---- gear-effects : effets uniques d'armes et d'accessoires (ajout 20/12/2026) ----
  emit('gear-effects.json', buildGearEffects(itemTemplet, specialOptRows, penTables));
  // trust : une seule stat par perso, en plat (`trust-buffs.json`).
  const trustBuffById = new Map(trustBuffs.map((b) => [b.buffId, b as TrustBuffRow]));
  const trustOf = (id: string, lines: DamageTrustLine[]): HeroTrust => {
    const rows = lines.map((l) => ({ level: l.level, buff: trustBuffById.get(l.buffId) }));
    const st = rows[0].buff?.stat;
    const stat = STAT_KEYS[st ?? '']?.OAT_ADD;
    const steps = rows.map(({ level, buff }): [number, number] => {
      if (!stat || buff?.stat !== st || buff?.apply !== 'OAT_ADD')
        throw new Error(`solver : affinité de ${id}, palier ${level} non prévu`);
      return [level, buff.value];
    });
    return { stat, steps };
  };
  const giftInfusionOf = (buffId: string): number => {
    const b = buffRowAtLevel(kitTables.buffs, buffId, 1);
    if (b?.StatType !== 'ST_DMG_BOOST' || b.ApplyingType !== 'OAT_ADD' || b.TargetType !== 'ME')
      throw new Error(`solver : Gift Infusion ${buffId} non prévue`);
    return Number(b.Value);
  };
  const eePenOf = eePens(itemTemplet, specialOptRows, (id) => damage.characters[id], penTables);
  // kitDmg / eeDmg : bonus de dégâts propres, même mécanique, cf. solver-launch-dmg.ts.
  const eeDmgOf = eePens(
    itemTemplet,
    specialOptRows,
    (id) => damage.characters[id],
    penTables,
    LAUNCH_DMG,
  );

  if (eePens(itemTemplet, specialOptRows, (id) => damage.characters[id], penTables, ADVANTAGE).size)
    throw new Error('solver : un EE force l’avantage d’élément, champ eeAdvantage à servir');

  // dots / dotBoost : DoT posés par le kit et leurs renforts, cf. solver-dots.ts.
  const eeMarks = eeMarksByHero(itemTemplet, specialOptRows, penTables.buffs);
  const eeBoostOf = eePens(
    itemTemplet,
    specialOptRows,
    (id) => damage.characters[id],
    penTables,
    DOT_BOOST,
  );
  // `kit` : celui du héros ou de sa forme ; l'EE et les paliers restent ceux du héros.
  const dotFields = (id: string, kit: LaunchHero & Pick<DamageCharacter, 'skills'>) => {
    const dots = dotsOf(kit, damage.skills, penTables, eeMarks.get(id));
    const dotBoost = [
      ...kitDotBoosts(kit, damage.skills, kitTiersOf(id), penTables),
      ...eeDotBoosts(eeBoostOf.get(id) ?? [], penTables),
    ];
    return {
      ...(Object.keys(dots).length ? { dots } : {}),
      ...(dotBoost.length ? { dotBoost } : {}),
    };
  };

  // Étoile de base d'un Core Fusion : celle de son ORIGINE — le client y lit
  // transcendance et limit break (`transcendByStar` suit la même règle).
  const templetById = new Map(characterTemplet.map((r) => [r.ID, r]));
  const originOf = new Map(fusionTemplet.map((r) => [r.ChangeCharID, r.CharacterID]));

  // Cadeau préféré : le client lit `TrustTemplet` à l'id du perso, fusionné compris.
  const trustById = new Map(loadTable('TrustTemplet').map((r) => [r.ID, r]));

  // form : le kit d'une transformation en combat. Stats, élément, classe, affinité
  // et EE restent ceux du héros de base, et le jeu ne lui donne pas de nom propre.
  const formOf = (id: string) => {
    const [form, other] = Object.values(damage.forms).filter((f) => f.baseId === id);
    if (!form) return undefined;
    if (other) throw new Error(`solver : ${id} a plusieurs formes de combat`);
    const row = templetById.get(form.id);
    if (!row) throw new Error(`solver : forme ${form.id} sans ligne de table`);
    const tiers = kitTiersOf(id);
    const team = (c: Row) => JSON.stringify(teamPassivesField(c, tiers));
    if (team(row) !== team(templetById.get(id)!))
      throw new Error(`solver : ${form.id}, passifs d'équipe différents de ceux de ${id}`);
    const kitPen = kitPenOf(form, damage.skills, tiers, penTables);
    const kitDmg = kitPenOf(form, damage.skills, tiers, penTables, LAUNCH_DMG);
    const advantage = advantageOf(kitPenOf(form, damage.skills, tiers, penTables, ADVANTAGE));
    const bestSkill = bestSkillOf(form, damage.skills);
    const rotation = rotationOf(form, damage.skills);
    const ownDebuffs = ownDebuffsOf(form, damage.skills, penTables.buffs);
    return {
      id: form.id,
      ...deriveDmgScaling(row, id),
      ...(kitPen.length ? { kitPen } : {}),
      ...(kitDmg.length ? { kitDmg } : {}),
      ...(Object.keys(ownDebuffs).length ? { ownDebuffs } : {}),
      ...(advantage.length ? { advantage } : {}),
      ...(bestSkill ? { bestSkill } : {}),
      ...(rotation ? { rotation } : {}),
      attackRange: attackRangeOf(form),
      ...dotFields(id, form),
    };
  };

  // attackRange : portée de chaque attaque qui fait des dégâts, hors bascule sous condition.
  const attackRangeOf = (char: Pick<DamageCharacter, 'skills'>) =>
    Object.fromEntries(
      char.skills.flatMap(({ id }) => {
        const sk = damage.skills[id];
        const slot = sk && SLOT_OF[sk.type];
        return slot && skillMaxFactor(sk) ? [[slot, sk.rangeType]] : [];
      }),
    );

  const characters: Record<string, unknown> = {};
  const unreleased: string[] = [];
  for (const c of characterTemplet) {
    if (c.Type !== 'CT_PC') continue;
    if (c.NameID !== `${c.ID}_Name`) continue;
    // Un CT_PC sans nom localisable est un perso PAS ENCORE SORTI, présent
    // dans les tables en avance de phase (constat 22/09/2026 : 2400015 dans
    // les tables 1.11.301 sans entrée TextCharacter) : gear-solver ne peut
    // rien afficher d'une ligne sans nom, et elle n'a pas de bestSkill (le
    // roster damage ne connaît que l'intégré). Émis à sa sortie, comme le wiki.
    if (!textChar.has(c.NameID ?? '')) {
      unreleased.push(c.ID);
      continue;
    }
    const ing: CharacterIngredients | undefined = ingredientsResult.characters[c.ID];
    const nickname = showNickName.has(c.ID) ? (textChar.get(c.NickNameID ?? '') ?? null) : null;
    const dmgChar = damage.characters[c.ID];
    const bestSkill = dmgChar ? bestSkillOf(dmgChar, damage.skills) : undefined;
    const rotation = dmgChar ? rotationOf(dmgChar, damage.skills) : undefined;
    if (!bestSkill) withoutBestSkill.push(c.ID);
    const eeDmgSec = eeDmgSecOf(c.ID);
    const teamPassives = teamPassivesField(c);
    const tiers = kitTiersOf(c.ID);
    const kitPen = dmgChar ? kitPenOf(dmgChar, damage.skills, tiers, penTables) : [];
    const kitDmg = dmgChar ? kitPenOf(dmgChar, damage.skills, tiers, penTables, LAUNCH_DMG) : [];
    const eeDmg = eeDmgOf.get(c.ID);
    const ownDebuffs = dmgChar ? ownDebuffsOf(dmgChar, damage.skills, penTables.buffs) : {};
    const advantage = dmgChar
      ? advantageOf(kitPenOf(dmgChar, damage.skills, tiers, penTables, ADVANTAGE))
      : [];
    const eePen = eePenOf.get(c.ID);
    const giftInfusion = dmgChar?.dailyGiftBuffId && giftInfusionOf(dmgChar.dailyGiftBuffId);
    const trust = dmgChar?.trust && trustOf(c.ID, dmgChar.trust);
    const form = formOf(c.ID);
    const liked = trustById.get(c.ID)?.PresentTypeLike;
    characters[c.ID] = {
      name: textChar.get(c.NameID ?? '') ?? null,
      nickname,
      cls: c.Class ?? null,
      element: c.Element ?? null,
      star: Number((templetById.get(originOf.get(c.ID) ?? '') ?? c).BasicStar) || null,
      ingredients: ing ?? null,
      recommendSetId:
        c.RecommandSetOptionID && c.RecommandSetOptionID !== '0' ? c.RecommandSetOptionID : null,
      ...(liked ? { gift: presentTypeOf(liked) } : {}),
      ...deriveDmgScaling(c),
      ...(eeDmgSec ? { eeDmgSec } : {}),
      ...(teamPassives.length ? { teamPassives } : {}),
      ...(kitPen.length ? { kitPen } : {}),
      ...(eePen ? { eePen } : {}),
      ...(kitDmg.length ? { kitDmg } : {}),
      ...(eeDmg ? { eeDmg } : {}),
      ...(Object.keys(ownDebuffs).length ? { ownDebuffs } : {}),
      ...(advantage.length ? { advantage } : {}),
      ...(trust ? { trust } : {}),
      ...(giftInfusion ? { giftInfusion } : {}),
      ...(bestSkill ? { bestSkill } : {}),
      ...(rotation ? { rotation } : {}),
      ...(dmgChar ? { attackRange: attackRangeOf(dmgChar) } : {}),
      ...(dmgChar ? dotFields(c.ID, dmgChar) : {}),
      ...(form ? { form } : {}),
    };
  }
  if (unreleased.length) {
    console.warn(
      `⚠ solver : ${unreleased.length} CT_PC sans nom TextCharacter (pas encore sortis), ` +
        `écartés : ${unreleased.join(', ')}`,
    );
  }
  if (withoutBestSkill.length) {
    console.warn(
      `⚠ solver : ${withoutBestSkill.length} perso(s) sans bestSkill (absents de l'extracteur ` +
        `damage ou kit sans dégâts en S1/S2/S3) : ${withoutBestSkill.join(', ')}`,
    );
  }
  emit('characters.json', characters);

  // ---- sub-ticks : recomposé depuis ItemOptionTemplet (item-stats-detail est mort) --
  // Pool de subs par palier d'étoiles : le SubOptionGroupID MAJORITAIRE des
  // gears unique 5★/6★ (105/106 aujourd'hui — dérivé dynamiquement, robuste au
  // drift). step : flat = OptionValue brut ; % = OptionValue per-mille ÷10.
  const SUB_STAT_KEY: Record<string, { flat: string; pct: string }> = {
    ST_ATK: { flat: 'atk', pct: 'atkPct' },
    ST_DEF: { flat: 'def', pct: 'defPct' },
    ST_HP: { flat: 'hp', pct: 'hpPct' },
  };
  const subGroupByStar = new Map<number, string>();
  for (const star of [5, 6]) {
    const counts = new Map<string, number>();
    for (const it of itemTemplet) {
      const slot = SLOT[it.ItemSubType ?? ''];
      if (!slot || slot === 'exclusive' || slot === 'ooparts') continue;
      if (Number(it.BasicStar) !== star || !it.SubOptionGroupID) continue;
      counts.set(it.SubOptionGroupID, (counts.get(it.SubOptionGroupID) ?? 0) + 1);
    }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (top) subGroupByStar.set(star, top[0]);
  }
  const subTicks: Record<string, Record<string, { step: number; percent: boolean }>> = {};
  for (const [star, groupId] of subGroupByStar) {
    const row: Record<string, { step: number; percent: boolean }> = {};
    for (const o of loadTable('ItemOptionTemplet')) {
      if (o.GroupID !== groupId || o.OptionType !== 'IOT_STAT') continue;
      const keys = SUB_STAT_KEY[o.StatType ?? ''];
      if (!keys) continue;
      const pct = o.ApplyingType === 'OAT_RATE';
      const key = pct ? keys.pct : keys.flat;
      const raw = Number(o.OptionValue);
      // Le client (`CItemSubOptionData`) part d'`OptionValue` et ajoute `OptionFactor`
      // par niveau : prendre `OptionValue` pour le pas d'un tick ne tient que tant
      // que les deux sont égaux (vrai sur 105/106 au 15/10/2026). Un patch qui les
      // sépare doit casser ICI, pas servir des ticks faux en silence.
      if (Number(o.OptionFactor) !== raw) {
        throw new Error(
          `solver : sub-tick ${o.ID} (groupe ${groupId}, ${o.StatType} ${o.ApplyingType}) — ` +
            `OptionFactor ${o.OptionFactor} ≠ OptionValue ${o.OptionValue} : le pas d'un tick ` +
            `n'est plus OptionValue, revoir sub-ticks.json et sa lecture par gear-solver`,
        );
      }
      row[key] = { step: pct ? raw / 10 : raw, percent: pct };
    }
    if (Object.keys(row).length) subTicks[String(star)] = row;
  }
  emit('sub-ticks.json', subTicks);

  // ---- stat-keys : vocabulaire des stats du contrat (L6), garde avant le hash --
  emit('stat-keys.json', statKeysFile());
  const untranslated = missingStatKeys(files);
  if (untranslated.length) {
    throw new Error(
      `solver : paire(s) sans clé du contrat — ` +
        untranslated.map((m) => `${m.st} / ${m.ap ?? '(sans OAT)'} dans ${m.file}`).join(', ') +
        ` : ajouter la ligne dans datagen/lib/stat-keys.ts (un ajout, schema inchangé)`,
    );
  }

  // ---- version.json : hash de contenu + builtAt idempotent contre le COMMITTÉ ----
  // Hash = sha256 cumulé `nom + JSON compact` dans l'ordre d'émission ci-dessus
  // (stable ssi le CONTENU est stable, indépendant du format d'écriture disque).
  const digest = createHash('sha256');
  for (const [name, data] of files) {
    digest.update(name);
    digest.update(JSON.stringify(data));
  }
  const hash = digest.digest('hex').slice(0, 12);
  // `builtAt` = millésime du DERNIER vrai changement : si le hash committé est
  // identique, on reprend son builtAt — un rebuild no-op ne salit pas git.
  const committedPath = resolve('data/generated/solver/version.json');
  let builtAt = new Date().toISOString();
  if (existsSync(committedPath)) {
    try {
      const prior = JSON.parse(readFileSync(committedPath, 'utf8')) as {
        hash?: string;
        builtAt?: string;
      };
      if (prior.hash === hash && prior.builtAt) builtAt = prior.builtAt;
    } catch {
      /* malformé → re-stamp */
    }
  }
  // `schema` et `resVersion` hors du hash : un patch du jeu sans changement des
  // tables ne doit pas faire re-télécharger toutes les installations.
  return { files, version: { schema: SOLVER_SCHEMA, resVersion, hash, builtAt } };
}
