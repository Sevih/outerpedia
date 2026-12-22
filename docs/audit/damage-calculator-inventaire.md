# Inventaire — ce que le calculateur de dégâts compte et ne compte pas (2026-12-20)

> Demande de Sevih du 20/12 : faire le tour des passifs d'armes, d'accessoires, de
> sets et des mécaniques de boss avant de reprendre le calculateur. **Aucun
> correctif ici** : un état des lieux, un ordre de travail, et ce qu'on laisse.
>
> Voir aussi [damage-calculator.md](./damage-calculator.md) (constats D1 à D5 du
> 07/08, sur le code) et les specs `docs/specs/damage-*.md`.

## En bref

- **Les objets déjà dans nos données sont bien couverts** : sur 303 entrées (armes,
  accessoires, talismans, sets, EE), 41 ont un effet sur les dégâts que le moteur ne
  compte pas.
- **Le plus gros trou est le contenu, pas les objets.** Les réductions de dégâts
  de Singularity, de Story Very Hard et du Chaos Rift n'arrivent jamais au moteur :
  il affiche **3 à 25 fois trop sur un coup critique** de la fiche de référence
  (230 % de dégâts critiques), et de 1 à 8 fois trop sur un coup non critique.
- **Deux familles d'objets manquent en entier** : le bonus obtenu au +15 (arme et
  accessoire, jusqu'à +40 % de dégâts par pièce) et les pièces Chaos (+16 à +32 %).
- **La case « break » ne fait que la moitié du travail** : elle active nos bonus
  contre une cible en break, pas les dégâts subis en plus par la cible (+8 % en
  général, +40 % et plus chez quelques boss).
- **40 héros sur 132** ont au moins une ligne non comptée, surtout des DoT posés
  par un passif et des pertes de PV en %.

## Méthode

`scripts/damage-inventory.ts` appelle les vrais résolveurs du moteur et relève
chaque ligne de buff réellement lue. Une ligne lue qui ne ressort nulle part a été
écartée en silence ; le script la classe par son type. À rejouer après un patch :

```bash
GAMEDATA_ROOT=../outerpedia-gamedata pnpm exec tsx scripts/damage-inventory.ts sortie.json
```

- Données : `data/generated` du 20/12 et instantané 1.11.802.
- **Ordre de grandeur** : la ligne est forcée (toujours active, stacks au maximum)
  et le rapport rejoué ; on lit l'écart sur le coup critique du skill le plus
  touché. Fiche de référence : ATK 4500, DEF 2500, PV 22 000, VIT 220, CDMG 230 %,
  PEN 20 %, dégâts +20 %, niveau 120, contre une DEF de 2000. Pour les effets liés
  aux PV, l'attaquant est à 30 % de ses PV.
- Ce sont des **calculs, pas des mesures**. Toutes nos captures en jeu viennent de
  combats sans ces réductions de contenu : aucune ne couvre Singularity, Very Hard
  ni Chaos Rift.

Rappel de la formule, utile pour lire la suite : les bonus et les réductions de
dégâts s'additionnent avant de multiplier, avec un plancher à 30 %. Un boss à
+300 % de réduction met donc presque tout le monde au plancher, et un bonus de
dégâts ne se voit qu'une fois la réduction rattrapée.

## 1. Équipement

Chaque objet est rangé dans sa case la moins bonne.

| Famille             | Total | Compté seul | Avec un réglage | **Non compté** | Alliés ou hors périmètre | Sans effet sur les dégâts |
| ------------------- | ----: | ----------: | --------------: | -------------: | -----------------------: | ------------------------: |
| Armes               |    59 |           5 |              17 |          **6** |                        3 |                        28 |
| Accessoires         |    55 |           5 |              22 |              0 |                        3 |                        25 |
| Talismans           |    15 |           0 |               1 |              0 |                        0 |                        14 |
| Sets, 2 pièces      |    21 |           0 |               4 |              0 |                        0 |                        17 |
| Sets, 4 pièces      |    21 |           0 |               6 |              0 |                        0 |                        15 |
| EE +10              |   132 |          67 |              34 |         **11** |                        0 |                        20 |
| Bonus +15 offensifs |     8 |           0 |               0 |          **7** |                        0 |    1 (déjà dans la fiche) |
| Réacteurs Chaos     |    10 |           0 |               0 |          **5** |                        0 |                         5 |
| Modules Chaos       |    20 |           0 |               0 |          **7** |                 1 chaîne |                        12 |

Compté depuis le 20/12 : les PV max sont demandés dès qu'un objet ou un passif les
lit (Revenge, Violent Sledgehammer, Dancer's Necklace, EE de Sterope et de Mero) ;
la portée du skill lancé (Surefire Greatsword, Briareos's Recklessness) ; les auras
par élément ; la classe de la cible (Rey) ; la comparaison de stats (Anarky, à
cocher) ; les stacks de Demiurge Lambda.

### Ce qui manque

| Trou                                                      | Objets                                                                                                                                                                                                | Effet sur un coup                                       | Solution                                                                                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Bonus +15** (arme et accessoire), absent de nos données | 7 des 8 bonus offensifs : dégâts contre un élément (+40 à +100 %), contre un boss de Singularity (+90 à +150 %), S3 contre un boss de Singularity (+100 à +200 %)                                     | jusqu'à **+40 %**, +60 % et +71 % par pièce             | datagen ajoute les lignes, puis deux sélecteurs à l'écran (bonus, valeur). Le moteur sait déjà les calculer |
| **Pièces Chaos**, absentes de nos données                 | 5 réacteurs (+40 % contre un élément), 7 modules                                                                                                                                                      | +16 % par ligne de réacteur, **+18 à +32 %** par module | même travail ; 4 modules demandent en plus la portée du skill ou une comparaison de stats                   |
| DoT posés par une arme ou un EE                           | 6 armes (Heartunder's Blade, Noblewoman's Guile, Bloody Edge, Sacreed Edge, Radiant Spear of Dawn, Film Industry Unfair Contract) ; EE de Marian, Philia, Eliza, Drakhan, Vlada, Maxie, Gnosis Viella | un tick vaut 15 à 25 % d'un coup                        | moteur : ajouter ces DoT aux lignes déjà affichées pour les skills                                          |
| Groupes de buffs                                          | EE de Lisha, Noa, Maxwell, Adelie                                                                                                                                                                     | jusqu'à +30 % de pénétration                            | fait le 21/12 : le moteur lit les membres des groupes ; pénétration du S3 si la cible est seule, à cocher   |

À part : 32 EE baissent la RES de la cible pour un élément donné. Cela ne change
aucun montant, seulement la chance de poser un DoT. Les PV pour Veronica et
la VIT pour Laine et Fatal sont demandés depuis le 20/12 : ces trois EE sont comptés.

## 2. Kits des héros

2642 lignes lues pour 132 héros : 368 comptées seules, 314 avec un réglage,
138 déjà dans la fiche, 16 qui ne servent qu'aux alliés, 132 hors périmètre (chaînes,
duos, ripostes), 1563 sans effet sur les dégâts, et **111 non comptées chez 40 héros**
(142 chez 52 héros avant le 20/12).

Réglages ajoutés le 20/12 : PV max (Ais Wallenstein, Bleu), alliés morts (Demiurge
Luna), tours finis par une victime (Demiurge Astei), stacks propres (Demiurge Lambda,
Santa Sweetheart Luna), débuffs de la cible (Demiurge Saeran), débuffs à valeur propre
(Alice, Mystic Sage Ame, Resonance Eliza, Titia, Resonance Hanbyul Lee), portée changée
en combat (Lisha, Core Fusion Lisha, Ame, Ais Wallenstein). En automatique : la tour
(Sigma, Core Fusion Snow), la classe de la cible (Rey), les buffs d'équipe par élément.
Gnosis Domine compare deux stats en plein combat : case à cocher.

| Trou                                       | Héros | Lesquels                                                                                                                                                                                                                                | Effet                                   | Solution                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DoT posés par un passif, ou sous condition |    22 | Iris, Marian, Francesca, Philia, Parti, Eliza, Guizam, Sigma, Notia, Astei, Vlada, Roxie, Kitsune Tamamo-no-Mae, Gnosis Beth, Ember, Bell Cranel, Fortuna, Gnosis Viella, Eris, Resonance Eliza, Core Fusion Eternal, Core Fusion Notia | médiane 18 % d'un coup par tick         | fait le 21/12 : DoT des skills sous condition (cases) et des passifs du kit                                                                                                                                                                                                                                                                           |
| Perte de PV en %                           |    12 | Beth, Demiurge Drakhan, Kappa, Kuro, Omega Nadja, Summer Knight's Dream Ember, Mystic Sage Ame, Gnosis Domine, Aisla, Demiurge Lambda, Santa Sweetheart Luna, Demiurge Saeran                                                           | dépend des PV du boss et de son plafond | fait le 21/12 : ligne « Perte de PV », plafond du boss (spec formule § 14.5)                                                                                                                                                                                                                                                                          |
| Détonation de DoT                          |     9 | Francesca, Parti, Vlada, Kitsune Tamamo-no-Mae, Gnosis Beth, Gnosis Viella, Eris, Resonance Eliza, Core Fusion Notia                                                                                                                    | les ticks restants d'un coup            | fait le 21/12 : ligne « Détonation », par tour restant et total après la pose ; à mesurer en jeu (§ 14.6)                                                                                                                                                                                                                                             |
| Groupes de buffs, mécaniques propres       |     9 | Edelweiss, Gnosis Beth, Holy Night's Blessing Dianne, Delta, Midnight Rush Skadi, Ame, Ember, Kuro, Omega Nadja                                                                                                                         | non chiffré                             | groupes faits le 21/12 : Edelweiss (cible seule, à cocher), Delta (compté une fois), DoT de Gnosis Beth frappée, Skadi ; tirage de Holy Night's Blessing Dianne signalé (les chips le couvrent). Ame et Ember faits le 21/12 (variante du S3 d'Ame selon les PV de la cible, case du S1 d'Ember) ; Kuro et Omega Nadja sans effet sur le coup calculé |
| Skill sans coups extraits                  |     1 | Hanbyul Lee                                                                                                                                                                                                                             | lignes sans dégâts                      | datagen                                                                                                                                                                                                                                                                                                                                               |

## 3. Boss et contenus

L'écran propose 4999 cibles, soit 2237 monstres différents, dont **494 boss de
contenus de fin de jeu** (World Boss, Guild Raid, raids, Singularity, Chaos Rift,
Irregular, événements, tours difficiles, Origin Very Hard).

### 3.1 Règles du contenu

| Contenu              | Ce que dit le jeu                                                                                                                      | Affiché aujourd'hui, par rapport au calcul avec la règle                                                                                                          | Solution                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Singularity**      | réduction de dégâts de +5 % (rang D) à +200 % (rang SSS et au-delà), et −70 % de dégâts finaux sans l'avantage d'élément dès le rang S | les règles de rang sont **comptées** depuis le 20/12 ; avant, au dernier rang : 3 à 8 fois trop avec l'avantage, 11 à 25 fois trop sans                           | **fait**, à contrôler en jeu ; l'écran le signale                                   |
| Singularity, EX Buff | +200 % de dégâts pour un élément ou une classe                                                                                         | **compté** depuis le 20/12 ; il compense la réduction du dernier rang, pas celle de la fiche du boss (50 %, ou 150 % pour Ksai et Tyrant Toddler), qui s'y ajoute | **fait** : un sélecteur, 8 buffs, dès le rang EX                                    |
| **Story Very Hard**  | « Boss Damage Reduction », valeur par région (`very-hard.json`), rééquilibrée au patch du 22/12                                        | **compté** depuis le 22/12 ; avant, 3 à 11 fois trop                                                                                                              | **fait**, mesuré le 22/12 (10-5)                                                    |
| **Chaos Rift**       | « Boss Damage Reduction » et RES par tier, plus 0 à 2 effets de boss tirés au sort (`chaos-rift.json`)                                 | **compté** depuis le 22/12 ; avant, 8 fois trop                                                                                                                   | **fait** : tier automatique, effets à cocher (2 au plus) ; mesuré le 22/12 (tier 1) |
| **Guild Raid, geas** | 107 geas, 20 par saison, choisis contre le boss principal                                                                              | **comptés** depuis le 20/12 ; avant, +14 à +50 % d'écart par geas                                                                                                 | **fait** : une liste à cocher, les seuls geas qui changent le calcul                |

Les multiples en gras valent pour un coup critique à 230 % de dégâts critiques. Sans
critique, le taux de départ est plus bas et le plancher de 30 % arrive plus vite :
l'écart est donc plus petit, et nul quand le coup est déjà au plancher.

### 3.2 Mécaniques des boss

Nombre de boss de fin de jeu touchés, une ligne par mécanique.

| Mécanique                                                                                                     |     Boss | État                                                                                                                                                                                                                       | Effet                                                                                                  |
| ------------------------------------------------------------------------------------------------------------- | -------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Passifs permanents, selon l'élément ou la classe de boss                                                      |      245 | comptés                                                                                                                                                                                                                    |                                                                                                        |
| Rage                                                                                                          |      270 | comptée, case « enragé »                                                                                                                                                                                                   |                                                                                                        |
| DEF ±50 %, débuffs standards sur l'attaquant                                                                  | 86 et 28 | comptés, boutons                                                                                                                                                                                                           |                                                                                                        |
| **Break** : dégâts subis en plus                                                                              |  **494** | **compté** depuis le 20/12                                                                                                                                                                                                 | +8 % le plus souvent, +40 à +60 % chez les extrêmes                                                    |
| Passif sous condition (classe de l'attaquant, buff présent, boss seul, comparaison de stats, portée du skill) |  **119** | **compté** depuis le 20/12 : classe, équipe, PV, skill et stats en automatique, le reste en cases « Boss mechanics » ; les conditions d'attaque en duo restent signalées                                                   | de −91 % à +50 %, +951 % pour une phase de faiblesse                                                   |
| DEF ou réduction de dégâts changée en combat, phases d'invincibilité                                          |       50 | **effets temporaires du boss sur sa défense** (25, dont Ragnakeus, Harshna, Dek'Ril, Epsilon) : cases « Boss mechanics » depuis le 20/12 ; l'invincibilité reste laissée de côté                                           | de −12 % à −99 %                                                                                       |
| Bonus ou débuff propre au boss, posé sur l'équipe                                                             |       27 | **compté** depuis le 20/12 : Singularity, Ragnakeus et Sentinels (+30 % par élément, +50 % par classe), Venion (avantage élémentaire forcé), bonus par Striker et par Mage de Venion, bonus par élément présent de Drakhan | Venion donne jusqu'à +500 % de dégâts critiques par Striker et +125 % d'ATK par Mage, à toute l'équipe |
| Jauge de faiblesse sous condition                                                                             |      145 | non compté                                                                                                                                                                                                                 | ne change pas les dégâts, seulement la jauge                                                           |
| Plafond de dégâts par tour                                                                                    |        0 | aucun boss proposé n'en a                                                                                                                                                                                                  |                                                                                                        |
| Boucliers                                                                                                     |        — | sans effet sur le montant affiché                                                                                                                                                                                          |                                                                                                        |

Le bonus de Venion par Striker ou Mage est compté dès le premier coup. Dans le jeu, il
n'arrive qu'au premier tour du boss, puis tient 33 tours : un coup porté avant ce tour est
surestimé.

Un effet temporaire du boss (25 lignes) ne compte que déclaré, et vaut alors pour tous les
coups reçus, quel que soit le skill du boss qui l'a posé.

Les passifs sous condition les plus répandus : classe de l'attaquant (27 boss, dont
Chimera, Tyrant Toddler et les sous-boss de Guild Raid), boss qui porte un buff
précis (21, dont les 10 niveaux de Planetary Control Unit Epsilon), boss seul (14
niveaux de Glicys), comparaison de stats (14, dont les 10 niveaux de Gornolf).

## 4. Ce que le moteur sait calculer et que l'écran ne permettait pas

Réglé le 20/12 : PV max, compteur de débuffs pour Demiurge Saeran, tour, alliés morts.
Les boutons « dégâts subis » de la cible n'avaient pas d'effet : ils sont retirés, et
chaque débuff de ce genre se déclare sous le nom du skill qui le pose.

### À contrôler en jeu

- **Shichifuja, +200 %** : la donnée dit que la condition lit le boss (`TARGET`), le
  texte du jeu parle de la contre-attaque de l'attaquant. Le site suit le texte. La
  case n'est jamais cochée d'office ; à mesurer avec un héros qui contre-attaque.
- **Geas 94** (« par allié Dark, baisse la DEF du boss ») : −25 % dans la donnée et dans
  le texte anglais, −10 % dans le texte japonais. Le site suit la donnée.

Le seuil des stacks de Demiurge Lambda et de Santa Sweetheart Luna se lit dans la donnée
(`conditionValue2`) ; à défaut, le plafond de la ressource. Les lignes de dégâts valent
toutes 10, les seuils de 5 portent sur la jauge d'action et le vol de buff.

### « Un buff », « un débuff »

Les conditions de boss 9996 à 9999 visent de vrais groupes : 9997 et 9999 contiennent
Burned, Poisoned, Stunned et tous les autres débuffs, pas seulement ceux de stats
(`ToolTipGroupTemplet`, 60 et 105 membres). 9996 et 9997 laissent de côté les
variantes qu'on ne peut pas retirer. Les conditions « n'a pas le buff » sont comptées
d'office depuis le 20/12 (vraies au début du combat) ; la case reste modifiable.

## 5. Ordre de travail proposé

Séries courtes, chacune utilisable seule. Les trois premières règlent l'essentiel.

| Série | Contenu                                                                                                                                                                                     | Qui                | Avant de commencer                                                                                        |
| ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| **1** | **Règles du contenu** : rangs de Singularity, EX Buff, bonus que les boss de Singularity donnent à l'équipe, Very Hard, tiers du Chaos Rift, et l'effet complet du break                    | site               | **Sevih : 3 captures**, un premier coup en Singularity au dernier rang, un en Very Hard, un en Chaos Rift |
| **2** | **Réglages manquants** : PV max, débuffs pour Saeran, tour, alliés en vie, victimes, stacks (Lambda, Luna), portée du skill, classe de la cible, auras par élément, bouton « dégâts subis » | site               | rien                                                                                                      |
| **3** | **Bonus +15 et pièces Chaos**                                                                                                                                                               | datagen, puis site | datagen libre ; Sevih : une capture avec un bonus +15 contre le bon élément                               |
| **4** | **DoT et pertes de PV** : DoT de passifs et d'équipement, puis détonation, puis pertes de PV en %                                                                                           | site               | une capture de détonation                                                                                 |
| **5** | **Boss sous condition**, Guild Raid et World Boss d'abord : classe de l'attaquant en automatique, le reste en cases « le boss a … »                                                         | site               | relire dans le client les comparaisons de stats                                                           |
| **6** | **Geas du Guild Raid**                                                                                                                                                                      | datagen, puis site | après la série 5                                                                                          |

## 6. Ce qu'on laisse de côté

| Laissé                                                        | Raison                                                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Chaînes et attaques en duo                                    | hors périmètre, décision du 26/07                                                   |
| PvP                                                           | hors périmètre                                                                      |
| Ripostes et attaques supplémentaires (56 héros)               | le calculateur donne un coup, pas un tour ni une rotation                           |
| Jauge de faiblesse sous condition                             | ne change pas les dégâts                                                            |
| Boucliers, invincibilité                                      | l'état se voit en jeu ; un calcul à 0 n'apprend rien                                |
| Exécution sous un seuil de PV                                 | ce n'est pas un montant                                                             |
| Buffs d'équipe dont le jeu choisit la cible (10 héros)        | impossible à savoir d'avance ; les boutons de buff les couvrent à la main           |
| Baisse de RES des 32 EE                                       | ne joue que sur la chance de poser un DoT                                           |
| Tirage de Holy Night's Blessing Dianne                        | aléatoire ; les chips le couvrent                                                   |
| Conversion des buffs de la cible (Kuro), marque d'Omega Nadja | posées après la frappe (`SKILL_FINISH`) ou défensives ; les chips couvrent la suite |
| Boss d'histoire et d'Origin normal, passifs rares             | personne n'y calibre une équipe                                                     |
