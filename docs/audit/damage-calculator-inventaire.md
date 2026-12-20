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
- **52 héros sur 132** ont au moins une ligne non comptée, surtout des DoT posés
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
| Armes               |    59 |           3 |              15 |         **10** |                        3 |                        28 |
| Accessoires         |    55 |           5 |              19 |          **3** |                        3 |                        25 |
| Talismans           |    15 |           0 |               1 |              0 |                        0 |                        14 |
| Sets, 2 pièces      |    21 |           0 |               3 |          **1** |                        0 |                        17 |
| Sets, 4 pièces      |    21 |           0 |               3 |          **3** |                        0 |                        15 |
| EE +10              |   132 |          60 |              23 |         **24** |                        1 |                        24 |
| Bonus +15 offensifs |     8 |           0 |               0 |          **7** |                        0 |    1 (déjà dans la fiche) |
| Réacteurs Chaos     |    10 |           0 |               0 |          **5** |                        0 |                         5 |
| Modules Chaos       |    20 |           0 |               0 |          **7** |                 1 chaîne |                        12 |

### Ce qui manque

| Trou                                                        | Objets                                                                                                                                                                                                | Effet sur un coup                                           | Solution                                                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Bonus +15** (arme et accessoire), absent de nos données   | 7 des 8 bonus offensifs : dégâts contre un élément (+40 à +100 %), contre un boss de Singularity (+90 à +150 %), S3 contre un boss de Singularity (+100 à +200 %)                                     | jusqu'à **+40 %**, +60 % et +71 % par pièce                 | datagen ajoute les lignes, puis deux sélecteurs à l'écran (bonus, valeur). Le moteur sait déjà les calculer                 |
| **Pièces Chaos**, absentes de nos données                   | 5 réacteurs (+40 % contre un élément), 7 modules                                                                                                                                                      | +16 % par ligne de réacteur, **+18 à +32 %** par module     | même travail ; 4 modules demandent en plus la portée du skill ou une comparaison de stats                                   |
| **PV max jamais demandés** quand un OBJET lit les PV perdus | Revenge, Violent Sledgehammer, Dancer's Necklace, EE de Sterope et de Mero (les autres objets touchés ne changent que la VIT, la DEF ou l'EFF)                                                        | Revenge 4 pièces **+156 %**, Sterope +55 %, 14 à 17 % sinon | écran : montrer le champ PV dès qu'un passif du rapport lit les PV. Aujourd'hui l'objet est accepté et vaut 0, sans le dire |
| DoT posés par une arme ou un EE                             | 6 armes (Heartunder's Blade, Noblewoman's Guile, Bloody Edge, Sacreed Edge, Radiant Spear of Dawn, Film Industry Unfair Contract) ; EE de Marian, Philia, Eliza, Drakhan, Vlada, Maxie, Gnosis Viella | un tick vaut 15 à 25 % d'un coup                            | moteur : ajouter ces DoT aux lignes déjà affichées pour les skills                                                          |
| Portée du skill (monocible ou zone)                         | Surefire Greatsword, Briareos's Recklessness (mage)                                                                                                                                                   | +40 % et +16 %                                              | moteur : la portée est déjà connue                                                                                          |
| Aura limitée à un élément de l'équipe                       | EE de Tamamo-no-Mae, Summer Knight's Dream Ember, Monad Iota, Kappa                                                                                                                                   | +12 à +20 %                                                 | moteur : l'élément de l'attaquant est connu                                                                                 |
| Conditions propres à un EE                                  | Rey (classe de la cible), Anarky (comparaison de stats), Demiurge Lambda (stacks)                                                                                                                     | +17 %, +43 %, +5 %                                          | Rey : donnée déjà là. Anarky : sens de la comparaison à relire dans le client                                               |
| Groupes de buffs                                            | EE de Lisha, Noa, Maxwell, Adelie                                                                                                                                                                     | non chiffré                                                 | datagen : sortir les membres des groupes                                                                                    |

À part : 32 EE baissent la RES de la cible pour un élément donné. Cela ne change
aucun montant, seulement la chance de poser un DoT. Les PV pour Veronica et
la VIT pour Laine et Fatal sont demandés depuis le 20/12 : ces trois EE sont comptés.

## 2. Kits des héros

2647 lignes lues pour 132 héros : 363 comptées seules, 292 avec un réglage,
138 déjà dans la fiche, 17 qui ne servent qu'aux alliés, 132 hors périmètre (chaînes,
duos, ripostes), 1563 sans effet sur les dégâts, et **142 non comptées chez 52 héros**.

| Trou                                            | Héros | Lesquels                                                                                                                                                                                                                                | Effet                                                                          | Solution                                                                     |
| ----------------------------------------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| DoT posés par un passif, ou sous condition      |    22 | Iris, Marian, Francesca, Philia, Parti, Eliza, Guizam, Sigma, Notia, Astei, Vlada, Roxie, Kitsune Tamamo-no-Mae, Gnosis Beth, Ember, Bell Cranel, Fortuna, Gnosis Viella, Eris, Resonance Eliza, Core Fusion Eternal, Core Fusion Notia | médiane 18 % d'un coup par tick                                                | moteur, avec les DoT d'équipement                                            |
| Perte de PV en %                                |    12 | Beth, Demiurge Drakhan, Kappa, Kuro, Omega Nadja, Summer Knight's Dream Ember, Mystic Sage Ame, Gnosis Domine, Aisla, Demiurge Lambda, Santa Sweetheart Luna, Demiurge Saeran                                                           | dépend des PV du boss et de son plafond                                        | une ligne à part dans le rapport ; la règle est connue (spec formule § 14.5) |
| Détonation de DoT                               |     9 | Francesca, Parti, Vlada, Kitsune Tamamo-no-Mae, Gnosis Beth, Gnosis Viella, Eris, Resonance Eliza, Core Fusion Notia                                                                                                                    | les ticks restants d'un coup                                                   | réglage « DoT présents et tours restants » ; règle connue (§ 14.6)           |
| **Actif en tour seulement**                     |     2 | Core Fusion Snow, Sigma                                                                                                                                                                                                                 | **+63 %**, +60 %                                                               | moteur : la cible choisie dit déjà si c'est une tour                         |
| PV max non demandés                             |     2 | Ais Wallenstein, Bleu                                                                                                                                                                                                                   | +68 %, +19 %                                                                   | écran, avec les objets                                                       |
| Alliés tombés                                   |     1 | Demiurge Luna                                                                                                                                                                                                                           | +60 %                                                                          | réglage « alliés en vie »                                                    |
| Stacks de ressource propre                      |     2 | Demiurge Lambda, Santa Sweetheart Luna                                                                                                                                                                                                  | +40 % et +20 % au palier, +2 à +8 % par les stacks                             | réglage « N stacks » (le point en attente du TODO)                           |
| Compteur de débuffs de la cible, jamais affiché |     1 | Demiurge Saeran (transcendance)                                                                                                                                                                                                         | +33 % à 5 débuffs                                                              | écran : une ligne de plus dans la liste des compteurs                        |
| Aura d'équipe par élément                       |     2 | Fortuna, Monad Iota                                                                                                                                                                                                                     | +30 %                                                                          | moteur, avec les EE                                                          |
| Condition sur la cible                          |     2 | Rey (classe), Gnosis Domine (comparaison de stats)                                                                                                                                                                                      | +30 %, +20 %                                                                   | Rey : donnée déjà là ; Gnosis Domine : client à relire                       |
| Victimes comptées                               |     1 | Demiurge Astei                                                                                                                                                                                                                          | +12 % à 10 victimes                                                            | réglage « N victimes »                                                       |
| Débuff de cible à valeur propre                 |     4 | Mystic Sage Ame, Resonance Eliza, Titia, Resonance Hanbyul Lee                                                                                                                                                                          | +18 %, +14 % ; les deux autres seulement si la cible a une réduction de dégâts | ces débuffs deviennent des cases à cocher                                    |
| Dégâts subis en plus par la cible               |     1 | Alice                                                                                                                                                                                                                                   | +8 %                                                                           | le bouton est affiché mais ne fait rien                                      |
| Portée du skill changée en combat               |     4 | Lisha, Core Fusion Lisha, Ame, Ais Wallenstein                                                                                                                                                                                          | non chiffré                                                                    | case à cocher                                                                |
| Groupes de buffs, mécaniques propres            |     9 | Edelweiss, Gnosis Beth, Holy Night's Blessing Dianne, Delta, Midnight Rush Skadi, Ame, Ember, Kuro, Omega Nadja                                                                                                                         | non chiffré                                                                    | au cas par cas, client à relire                                              |
| Skill sans coups extraits                       |     1 | Hanbyul Lee                                                                                                                                                                                                                             | lignes sans dégâts                                                             | datagen                                                                      |

## 3. Boss et contenus

L'écran propose 4999 cibles, soit 2237 monstres différents, dont **494 boss de
contenus de fin de jeu** (World Boss, Guild Raid, raids, Singularity, Chaos Rift,
Irregular, événements, tours difficiles, Origin Very Hard).

### 3.1 Règles du contenu : comptées en Singularity, pas ailleurs

| Contenu              | Ce que dit le jeu                                                                                                                      | Affiché aujourd'hui, par rapport au calcul avec la règle                                                                                                          | Solution                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Singularity**      | réduction de dégâts de +5 % (rang D) à +200 % (rang SSS et au-delà), et −70 % de dégâts finaux sans l'avantage d'élément dès le rang S | les règles de rang sont **comptées** depuis le 20/12 ; avant, au dernier rang : 3 à 8 fois trop avec l'avantage, 11 à 25 fois trop sans                           | **fait**, à contrôler en jeu ; l'écran le signale                     |
| Singularity, EX Buff | +200 % de dégâts pour un élément ou une classe                                                                                         | **compté** depuis le 20/12 ; il compense la réduction du dernier rang, pas celle de la fiche du boss (50 %, ou 150 % pour Ksai et Tyrant Toddler), qui s'y ajoute | **fait** : un sélecteur, 8 buffs, dès le rang EX                      |
| **Story Very Hard**  | « Boss Damage Reduction +300 % » et plus, 10 épisodes                                                                                  | **3 à 11 fois trop** ; non critique : 1 à 6 fois                                                                                                                  | donnée déjà publiée sur le site (`very-hard.json`)                    |
| **Chaos Rift**       | « Boss Damage Reduction » +300 % (tier 1) à +600 % (tier 10), plus 15 buffs de boss tirés au sort                                      | **8 fois trop** ; non critique : 4 fois                                                                                                                           | tiers : automatique ; buffs tirés au sort : cases à cocher (3 utiles) |
| Guild Raid, geas     | 107 geas, dont 39 changent les dégâts (ex. +35 % de dégâts Light)                                                                      | +14 à +50 % par geas                                                                                                                                              | datagen sort leurs lignes, l'écran propose une liste                  |

Les multiples en gras valent pour un coup critique à 230 % de dégâts critiques. Sans
critique, le taux de départ est plus bas et le plancher de 30 % arrive plus vite :
l'écart est donc plus petit, et nul quand le coup est déjà au plancher.

### 3.2 Mécaniques des boss

Nombre de boss de fin de jeu touchés, une ligne par mécanique.

| Mécanique                                                                                                     |     Boss | État                                                                                                                                                                     | Effet                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------- | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Passifs permanents, selon l'élément ou la classe de boss                                                      |      245 | comptés                                                                                                                                                                  |                                                                                                                                                                                                                          |
| Rage                                                                                                          |      270 | comptée, case « enragé »                                                                                                                                                 |                                                                                                                                                                                                                          |
| DEF ±50 %, débuffs standards sur l'attaquant                                                                  | 86 et 28 | comptés, boutons                                                                                                                                                         |                                                                                                                                                                                                                          |
| **Break** : dégâts subis en plus                                                                              |  **494** | **compté** depuis le 20/12                                                                                                                                               | +8 % le plus souvent, +40 à +60 % chez les extrêmes                                                                                                                                                                      |
| Passif sous condition (classe de l'attaquant, buff présent, boss seul, comparaison de stats, portée du skill) |  **119** | **compté** depuis le 20/12 : classe, équipe, PV, skill et stats en automatique, le reste en cases « Boss mechanics » ; les conditions d'attaque en duo restent signalées | de −91 % à +50 %, +951 % pour une phase de faiblesse                                                                                                                                                                     |
| DEF ou réduction montée en combat, phases d'invincibilité                                                     |       50 | non compté                                                                                                                                                               | de −12 % à −99 %                                                                                                                                                                                                         |
| Bonus ou débuff propre au boss, posé sur l'équipe                                                             |       27 | **compté** pour la Singularity depuis le 20/12 (stacks à déclarer) ; ailleurs, signalé                                                                                   | les 15 boss de Singularity **donnent** un bonus : jusqu'à +80 % de dégâts aux Strikers et aux Mages selon la composition, +25 à +150 % selon les éléments de l'équipe (Ksai, Harshna) ; ailleurs surtout ATK −30 à −50 % |
| Jauge de faiblesse sous condition                                                                             |      145 | non compté                                                                                                                                                               | ne change pas les dégâts, seulement la jauge                                                                                                                                                                             |
| Plafond de dégâts par tour                                                                                    |        0 | aucun boss proposé n'en a                                                                                                                                                |                                                                                                                                                                                                                          |
| Boucliers                                                                                                     |        — | sans effet sur le montant affiché                                                                                                                                        |                                                                                                                                                                                                                          |

Les passifs sous condition les plus répandus : classe de l'attaquant (27 boss, dont
Chimera, Tyrant Toddler et les sous-boss de Guild Raid), boss qui porte un buff
précis (21, dont les 10 niveaux de Planetary Control Unit Epsilon), boss seul (14
niveaux de Glicys), comparaison de stats (14, dont les 10 niveaux de Gornolf).

## 4. Ce que le moteur sait calculer et que l'écran ne permet pas

1. Les PV max, quand un objet ou un passif les lit.
2. Le compteur de débuffs de la cible, pour Demiurge Saeran.
3. Le lieu du combat : le moteur connaît la tour, l'écran ne la lui dit jamais.
4. Le nombre d'alliés en vie.
5. Les boutons « dégâts subis » de la cible : affichés, sans effet.
6. Les règles de rang de Singularity, présentes dans la cible mais jamais lues
   (comptées depuis le 20/12).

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

| Laissé                                                                  | Raison                                                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Chaînes et attaques en duo                                              | hors périmètre, décision du 26/07                                                   |
| PvP                                                                     | hors périmètre                                                                      |
| Ripostes et attaques supplémentaires (56 héros)                         | le calculateur donne un coup, pas un tour ni une rotation                           |
| Jauge de faiblesse sous condition                                       | ne change pas les dégâts                                                            |
| Boucliers, invincibilité                                                | l'état se voit en jeu ; un calcul à 0 n'apprend rien                                |
| Exécution sous un seuil de PV                                           | ce n'est pas un montant                                                             |
| Buffs d'équipe dont le jeu choisit la cible (10 héros)                  | impossible à savoir d'avance ; les boutons de buff les couvrent à la main           |
| Baisse de RES des 32 EE                                                 | ne joue que sur la chance de poser un DoT                                           |
| Mécaniques propres à Ame, Ember, Kuro, Omega Nadja, Dianne (Holy Night) | une relecture du client par héros ; à reprendre un par un, si quelqu'un les demande |
| Boss d'histoire et d'Origin normal, passifs rares                       | personne n'y calibre une équipe                                                     |
