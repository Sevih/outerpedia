# datagen — Atelier de données

Bibliothèque **TypeScript** qui transforme les données brutes du jeu **Outerplane**
en JSON consommé par le site. Tout est généré au **même format / mêmes valeurs**
grâce à des primitives partagées et des contrats typés.

> Objectif : remplacer l'ancien tas de scripts hétérogènes (python + TS) par **une
> seule lib cohérente**. La génération tourne **en local** ; le site (build CI)
> ne consomme que du JSON déjà committé. **Aucun python, aucun datamine dans le build.**

---

## Les 3 zones (qui vit où, et dans Git ou pas)

| Zone                      | Chemin       | Git ?        | Rôle                                           |
| ------------------------- | ------------ | ------------ | ---------------------------------------------- |
| **Code de la lib**        | `datagen/`   | ✅ committé  | L'intelligence de génération (TS)              |
| **Données finales**       | `data/`      | ✅ committé  | Consommées par l'app (le build en a besoin)    |
| **Aire de travail brute** | `.gamedata/` | ❌ gitignoré | Gros fichiers du jeu, **locaux**, régénérables |

`.gamedata/` n'est **jamais** committé (évite le bloat). Il est régénérable depuis
le jeu (cf. « Travailler sur 2 PC » plus bas) ; seules les entrées du build en
sont recopiées, dans le dépôt privé `outerpedia-gamedata` (`datagen:snapshot`).

Sa racine est **pilotable** (`GAMEDATA_ROOT`, cf. `lib/paths.ts`) : deux sources
de jeu coexistent (§ « Récupérer les données du jeu »), chacune dans sa racine
— `.gamedata/` (client Steam, le défaut) et `.gamedata-android/` (LDPlayer, le
secours) — avec **la même arborescence**. Rien en aval ne code `.gamedata` en dur.

---

## Les 5 couches de la lib (`datagen/`)

```
extract/      Couche 0 — wrapper de l'extracteur Unity (AssetStudio).
              Lance l'outil sur les bundles DÉSIGNÉS PAR LE MANIFESTE (257 sur
              6 000 pour les .bytes, ~1 100 pour les images UI — lib/bundle-manifest),
              range la sortie. NON réécrit en TS (extraction d'assets = domaine
              spécialisé), juste piloté proprement.

templates/    Couche 1 — parse les .bytes en TEMPLATES typés du jeu.
              1 schéma TS par template (CharacterTemplet, ItemTemplet, Text*...).
              C'est la fondation : tout le reste lit des objets typés, pas du JSON brut.

lib/          Couche 2 — PRIMITIVES partagées (le cœur de la cohérence) :
              résolution de texte (Text* → string par langue), mapping ID↔nom↔slug,
              normalisation (éléments/classes/rareté → enums), calculs de stats.

generators/   Couche 3 — un générateur par artefact (characters, items, tower...),
              bâti sur les couches 1+2 → chacun produit la MÊME forme de sortie.

contracts/    Couche 4 — schémas TS des données GÉNÉRÉES (le format unique).
              La cohérence est garantie PAR LES TYPES, partagés avec l'app.

build.ts      Couche 5 — orchestration en 3 fichiers :
refresh.ts      build.ts   lance les générateurs → data/extracted/ ;
promote.ts      refresh.ts définition UNIQUE du flux « rafraîchir depuis le
                           jeu » (pull → extract → convert → scripts python →
                           build → promote → damage → [collect]), partagé par
                           `pnpm dev` et `datagen:patch` — les DEUX en dry (le
                           dev ne promeut plus auto ; l'intégration se fait par
                           entité dans quick, section Extraction, ou par promote :
                           Accueil › Patch de quick, ou à la main) ;
                promote.ts diff entité par entité + `--apply` → data/generated/.
```

### Modules à côté des couches

- **`extractor/`** — extracteur **déclaratif** par entité : `specs/`
  (character, monster — la description de QUOI extraire), `integrate.ts` /
  `integrate-equipment.ts` / `integrate-item.ts` (intégration ciblée d'une
  entité dans `data/generated/`, appelée par quick, section Extraction), `version-monster.ts`
  (figer l'état committé d'un monstre).
- **`curated/`** — outillage de la couche curée : les schémas de validation
  (personnages, gear reco, tags, effets…). L'édition se fait dans quick
  (Éditeurs, Données › Rangs).
- **`damage/`** — pipeline des tables du calculateur de dégâts
  (`pnpm damage:build`, joué aussi par `refresh`) → `data/generated/damage/`.
- **`assets/`** — collecte des images vers le staging et publication R2
  (`pnpm images`).
- **Scripts autonomes** : `sync-derived.ts` (re-dérive solver et damage après
  une intégration), `snapshot.ts` (`datagen:snapshot`, cf. plus bas),
  `version-boss.ts` (rattrapage du versionnage de boss), `video-meta.ts`
  (métadonnées YouTube des vidéos, `datagen:video-meta`).

### Exception assumée : l'outillage Python

Six scripts échappent au « tout-TS », pour la **même** raison : lire un format
binaire spécialisé — typetrees Unity pour cinq d'entre eux, tables OpenType
pour `extract-font-metrics.py` — au même titre que l'extracteur .NET de la
couche 0, donc **délibérément non réécrits en TS**.

| Script                                           | Module      | Sortie committée                                 | Ce qu'il évite                                                       |
| ------------------------------------------------ | ----------- | ------------------------------------------------ | -------------------------------------------------------------------- |
| `extract-face-layout.py`                         | `UnityPy`   | `datagen/assets/face-icon-layout.json`           | Des `FI_` absents pour les persos/skins récents                      |
| `extract-sprite-rect.py` _(2026-08-07)_          | `UnityPy`   | `datagen/assets/sprite-rect.json`                | Des sprites servis à leur taille ROGNÉE, donc décalés à l'affichage  |
| `extract-portrait-fx.py` _(câblé le 2026-08-21)_ | `UnityPy`   | `datagen/assets/portrait-fx.json` + textures PNG | 38 « sprite introuvable » à la collecte, donc un portrait sans effet |
| `extract-font-metrics.py` _(2026-08-08)_         | `fontTools` | `datagen/assets/portrait-font-metrics.json`      | Un `m_BestFit` faux, donc un nom qui déborde de sa boîte             |
| `extract-anim-events.py` _(2026-08-22)_          | `UnityPy`   | `datagen/damage/anim-events.json`                | Un facteur de skill § 8.1 faux (le binaire somme les events du CLIP) |
| `extract/bundle-version.py`                      | `UnityPy`   | aucune (une version sur stdout)                  | Une empreinte de dump sans version applicative du client Steam       |

`extract-anim-events.py` vit dans `datagen/damage/` (pipeline damage, pas
assets). Il n'est pas une étape de `refresh` à lui seul : c'est
`datagen/damage/build.ts` qui le lance en tête (depuis le 2026-08-25), et
l'étape `damage` de `refresh` joue ce build. Sans UnityPy, il est SAUTÉ avec
un avertissement et `anim-events.json` committé est pris tel quel ; il se
relance seul par `python datagen/damage/extract-anim-events.py`. Même logique
de revue que le reste du pipeline damage (le diff git de `anim-events.json` et
`characters.json` fait foi).

`bundle-version.py` n'écrit rien de committé : `datagen:dump` (Steam)
l'appelle pour lire `PlayerSettings.bundleVersion` dans `globalgamemanagers`
et graver la version du jeu dans l'empreinte du dump (« inconnue » s'il échoue,
jamais devinée).

`extract-sprite-rect.py` mérite un mot : le packer d'atlas coupe les bords transparents, et
AssetStudio n'exporte que ce qui reste. Un fichier de 111×128 pour un sprite de
128×128 — et le rognage est rarement symétrique (`MT_4031033` perd 30 px à gauche
et 0 à droite). Tout consommateur qui l'étire à la taille attendue le déforme ET
le déplace : c'est ce qui décalait le portrait dans son fond sur **232 des 515**
vignettes de monstres. Le staging repose les marges (`sprite-rect.ts`), donc
l'asset servi a la taille que le jeu lui donne et **aucun composant n'a à le
savoir**. La table est bornée à `at_thumbnailmonsterruntime` et
`at_thumbnailcharacterruntime` : le défaut est général (83 % de
`at_dungeonruntime`, 97 % de `at_thumbnailcostumeruntime`), mais élargir la liste
re-découpe tous les icônes déjà servis par cet atlas — un atlas à la fois, et
délibérément.

`extract-portrait-fx.py` mérite aussi un mot : il vivait **hors pipeline** alors que sa
sortie est committée — `manifest.ts` réclamait ses 38 textures sur toutes les
machines, mais seule celle où on l'avait lancé à la main savait les produire. Il
écrit en outre le `colorSpace` du build, que le rendu exige à `linear` (sinon il
refuse de poser l'effet). Cette valeur ne se lit que dans `globalgamemanagers`,
jadis pris d'une APK déposée à la main : **`datagen:dump` l'extrait désormais du
jeu installé** (même geste adb que la paire metadata/so), et à défaut le script
PRÉSERVE la valeur déjà committée au lieu d'écrire `unknown` — sans ce filet,
câbler l'étape aurait suffi à effacer l'effet du site depuis une machine sans
dump.

Depuis le 2026-10-05 il n'a plus de liste d'effets à tenir : sans argument, il
sort ceux que `CharacterExtraTemplet` NOMME et dont le prefab existe, et garde
les porteurs du JSON committé si la table parsée manque. Un pas TS le suit dans
`refresh`, `portrait-fx-report.ts` : il dit ce que le moteur fait de chaque
effet (servi tel quel, en attente d'une transcription, pas extrait) et tient le
relevé `portrait-fx-served.json`. Ni l'un ni l'autre ne fait échouer un patch
pour un effet qui arrive — un effet que le site ne sait pas poser en entier
reste un portrait statique, et le refresh le redit en dernière ligne.

Les quatre scripts de `datagen/assets/` sont :

- **locaux** : joués automatiquement par le flux `refresh` (`pnpm dev` /
  `datagen:patch`) entre convert et build — les trois lecteurs de typetrees
  uniquement sur la machine de datamine (le refresh ne génère que si `.gamedata`
  existe) ; relançables seuls via `pnpm datagen:face-layout` /
  `pnpm datagen:sprite-rect` / `pnpm datagen:portrait-fx`. Depuis le 2026-07-14 : avant, il fallait les jouer
  à la main puis relancer dev. `extract-font-metrics.py` fait exception à
  l'exception : il lit `src/fonts/` (committé), pas `.gamedata`, donc il ne
  demande PAS de machine de datamine — juste fontTools ;
- **absents du build et de la CI** ;
- **bornés à un JSON committé** : leurs sorties sont versionnées et c'est ce que
  lisent `datagen/assets/face-icon.ts`, `datagen/assets/sprite-rect.ts` et le
  portrait. **Le serveur/build ne touche jamais Python** — d'où « aucun python
  _dans le build_ », qui reste vrai ;
- **optionnels par machine** (depuis le 2026-08-07) : `refresh` sonde l'import
  avant de lancer l'étape, et la SAUTE avec un avertissement si l'outillage
  manque — au lieu de faire échouer tout `pnpm dev`. Avoir `.gamedata`
  n'implique pas avoir l'outillage : un PC secondaire tire les bundles sans être
  outillé. Le JSON committé prend alors le relais ; seul ce qui est arrivé
  depuis manquerait sur cette machine. Pour l'outiller :
  `python -m pip install -r datagen/requirements.txt` puis
  `pnpm datagen:patch` (l'étape sautée est restée due). Un échec d'un script lui-même (bundle absent,
  prefab illisible) lève toujours.

  **Le sondage est PAR ÉTAPE et EN PRÉ-VOL** (depuis le 2026-08-14) : il importe
  le module dont l'étape dépend, pas un module témoin, et il le fait AVANT le
  pull. Sonder UnityPy pour tout le monde laissait passer font-metrics sur une
  machine outillée à moitié — le garde disait « bon » et le script mourait deux
  lignes plus loin, emportant `pnpm dev` avec lui. Même occasion, `refresh` force
  `PYTHONIOENCODING=utf-8` : sous Windows, python encode sa sortie en cp1252 et
  meurt sur le premier « → » de ses propres logs.

Les porter en TS reste possible (AssetStudioModCLI a un mode `-m dump`) mais non
prioritaire : cf. le fork tranché en faveur de l'isolation.

---

### Pré-vol et reprise après échec

Deux gardes distincts protègent la chaîne, tous deux rendus possibles par le fait
qu'elle est **déclarée** (`genSteps`) et non écrite en ligne droite d'appels : on
ne peut annoncer ni reprendre une étape qui n'a pas de nom.

**Pré-vol** — l'outillage python de toutes les étapes déclarées avec un module
python (`py` dans `genSteps`) est sondé avant le pull, et ce qui sera sauté est
annoncé tout de suite. L'étape `damage` fait exception : `damage/build.ts` sonde
UnityPy lui-même, au moment de lancer `extract-anim-events.py`. Sonder au moment de l'étape rendait
la réponse juste mais tardive : un module manquant se découvrait après le pull et
l'extract, soit un quart d'heure pour une information connaissable à la
seconde 0. Le verdict est calculé une fois et réutilisé par la boucle — ce qui
est annoncé est exactement ce qui se passe.

**Reprise** — `.gamedata/.refresh-checkpoint.json` est réécrit **après chaque
étape** et effacé au succès complet. Le stamp, lui, ne dit que « tout a réussi »
et n'est gravé qu'à la fin : une étape de deux secondes qui casse renvoyait à zéro
un extract de 2,2 Go déjà fait. Le checkpoint le complète, ne le remplace pas.

Ce n'est **pas** de l'incrémental, et c'est délibéré : modéliser les entrées de
chaque étape pour décider « celle-ci est à jour » demande de n'en oublier
aucune, et une entrée oubliée sert de la donnée périmée **en silence** — bien
pire que rejouer. Une seule exception, parce que ses entrées sont exactes **par
construction** : `extract` désigne lui-même, via `manifest.dat`, les bundles
qu'AssetStudio ouvre (mêmes regex que ses filtres, dépendances fermées) — rien
d'autre n'entre dans cet appel. Il en note l'empreinte par cible
(`extracted/.extract-stamp.json`) et saute la cible dont aucun bundle n'a
changé : un patch qui ne touche que voix ou scènes (13 Go sur 19) ne relance
plus 1,2 Go d'images. Vérifié le 27/08/2026 : sorties identiques au scan
complet (257/257 `.bytes`, images au md5 près). La promesse est plus étroite et vérifiable : _mêmes entrées,
mêmes sources, on reprend où ça a cassé_. Toute autre situation jette le
checkpoint :

- `--force` = « rejoue tout », l'honorer serait contradictoire ;
- clé différente = le monde a bougé entre l'échec et la reprise.

La clé porte l'empreinte de `.gamedata/files` **et** celle des sources
`datagen/**` en `.ts`/`.py` (plus `extract/listings.json`, que lit
`extract-cs.ts`), des modules du site que les générateurs importent (`src/lib`)
et de `data/curated`. Cette seconde moitié est le garde qui compte : sans
elle, corriger `bytes-parser.ts` après un build cassé puis reprendre sauterait
`convert` et ferait déboguer sur du JSON périmé. Elle est bornée aux SOURCES,
jamais aux JSON du dossier — `face-icon-layout.json` & consorts sont des sorties
d'étapes, les inclure ferait changer la clé au milieu du run, donc invaliderait
le checkpoint qu'on vient d'écrire.

L'auto-réparation par le stamp reste intacte : le checkpoint est purement
additif, l'ignorer (ou l'effacer à la main) ramène au comportement d'avant.

Le stamp note aussi ce que le run réussi n'a PAS fait : l'application et les
collectes si elles n'étaient pas demandées, une étape Python sautée faute d'outil.
Un `--apply` après un passage à blanc, ou l'outil installé depuis, relance donc la
chaîne au lieu de répondre « Donnée à jour ».

---

## Le flux de bout en bout

```
   [ jeu : bundles — Android (LDPlayer) OU client Steam ]
            │  (extract/ — outil Unity, local)
            ▼
   .gamedata/extracted/  (images + .bytes)
            │  (templates/ — parser .bytes → typés, TS)
            ▼
   .gamedata/parsed/  (templates JSON typés)
            │  (generators/ + lib/ — TS, `pnpm datagen:build`)
            ├──────────────► data/extracted/   🚧 PROPOSITION (gitignoré)
            │                       │  (`pnpm datagen:promote --apply` — revue explicite)
            │                       ▼
            │                data/generated/   ✅ VALIDÉ, committé → consommé par l'app
            └──────────────► .assets-staging/  →  upload R2 → CDN
                             (assets/ — `pnpm images`, ou `collect` de `pnpm dev`)
```

- **Données écrites à la main** : `data/curated/` (✅ committé).
- **Données extraites (JSON)** : `data/extracted/` (🚧 gitignoré — la proposition du build).
- **Données validées (JSON)** : `data/generated/` (✅ committé — SEULE source de l'app).
  On n'y écrit que par `pnpm datagen:promote` (diff entité par entité, `--apply`
  pour appliquer) ou par l'intégration ciblée d'une entité depuis quick (section
  Extraction) — un
  pull de patch ne peut pas partir en prod par accident.
- **Sources éditoriales** : `data/editorial/` (✅ committé) — les assets que le
  wiki produit lui-même, absents du jeu (icônes d'effets corrigées, bannières
  de guides, drapeaux…). Ce sont des SOURCES, pas des sorties : la collecte les
  lit pour alimenter le staging, au même titre que le pool extrait du jeu.
- **Images générées** : vont sur **R2/CDN**, **jamais** dans le repo.

---

## Local vs CI

- **Génération** (rare, quand le jeu patche) : **en local**, avec `.gamedata/` rempli.
  Produit `data/extracted/` (proposition), validé via `datagen:promote` vers
  `data/generated/` (committé) + images (→ R2).
- **Build du site** (à chaque push, en CI) : consomme uniquement `data/` committé.
  **Pas de python, pas de datamine, pas d'extracteur.** Déterministe et rapide.

---

## Travailler sur 2 PC

| Tu fais quoi                        | Ce qu'il te faut          | Sur l'autre PC                                   |
| ----------------------------------- | ------------------------- | ------------------------------------------------ |
| Coder / éditer `curated/` / builder | `git` (tout est committé) | `git pull` — c'est tout                          |
| **Régénérer** (jeu a patché)        | l'aire `.gamedata/`       | la reconstituer depuis le jeu (cf. ci-dessous)   |
| **Publier une BD / un wallpaper**   | le pool `.editorial/`     | `pnpm editorial:pull` (puis `:push` après ajout) |

Le quotidien est 100% git. Seule la régénération (rare) a besoin de `.gamedata/`,
qui n'est **pas** synchronisé entre machines : sur l'autre PC, on le reconstitue
par un `pnpm datagen:pull` depuis le client Steam installé (ou
`pnpm datagen:pull-android` depuis LDPlayer, le secours). Pour seulement rejouer
le build, l'instantané `outerpedia-gamedata` suffit (section suivante).

`.editorial/` (BD 4-cut + wallpapers faits main) est le seul contenu ORIGINAL du
projet : absent du jeu ET de git (binaires). Sa source de vérité est R2, préfixe
`editorial/` — `pnpm editorial:pull` / `pnpm editorial:push`, en `copy` jamais en
`sync` (union des machines, aucun transfert ne détruit un pool). **Pull avant de
publier** : `collect-comics` régénère le manifeste depuis le pool LOCAL, donc un
pool partiel amputerait la galerie (un garde-fou retient le manifeste dans ce
cas, cf. `datagen/assets/collect-comics.ts`).

### Rejouer le build sans `.gamedata/` (session cloud)

`datagen:build` ne lit qu'une fraction des 22 Go : les tables, le dump, le
manifeste, les mp3 de l'OST, et des images leur seul nom et leur en-tête PNG.
`pnpm datagen:snapshot <dossier>` recopie cette fraction (~330 Mo) dans le clone
du dépôt privé `outerpedia-gamedata`, à committer et pousser après chaque patch.
Il y joint le client décompilé (`apk/dumped/src`, ~16 Mo) : le build ne le lit
pas, mais c'est la référence pour trancher une formule sans capture en jeu.
La liste exacte et sa raison sont en tête de `datagen/snapshot.ts`.

Sur une machine sans datamine, avec les deux dépôts clonés côte à côte et
`ffprobe` installé :

```bash
cp -r ../outerpedia-gamedata/editorial/wallpapers .editorial/wallpapers   # après mkdir -p .editorial
GAMEDATA_ROOT=../outerpedia-gamedata pnpm datagen:build
```

`data/extracted/` en sort identique à celui de la machine outillée. L'extraction
(bundles → tables) et la collecte d'images n'y tournent pas.

---

## Récupérer les données du jeu

Deux sources, derrière la même interface `Source` de `refresh.ts`
(`--source steam|android`) : le **client Steam** est la source par défaut depuis
la bascule du 26/08/2026 ; l'**Android** (LDPlayer) est le SECOURS, dans sa
propre racine `.gamedata-android/` (`pnpm datagen:patch-android`).

| Source                | Pull                              | Code du client → `dump.cs`                                | « le code a changé »                         | Listings des specs damage                               |
| --------------------- | --------------------------------- | --------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------- |
| **Steam** (défaut)    | `datagen:pull` (copie locale)     | `datagen:dump` — ilspycmd sur le DLL Mono                 | `bundleVersion` + sha256 du DLL tiré         | `extract-cs.ts` → `.gamedata/apk/dumped/listings/` (C#) |
| **Android** (secours) | `datagen:pull-android` (adb, tar) | `datagen:dump-android` — Il2CppDumper sur l'APK installée | `versionName` + md5 de `global-metadata.dat` | aucun (les `.asm` ont été supprimés le 26/08)           |

Les deux écrivent la **même arborescence**, dans des racines distinctes
(`lib/paths.ts`) ; tout ce qui suit le pull (extract, convert, build, scripts
python, quick) tourne tel quel sur l'une ou l'autre. Vérifié le 26/08 : les
`.bytes` extraits du client Steam sont **identiques octet pour octet** à ceux de
l'Android (hashes de bundles différents, contenu identique).

### Client Steam (défaut)

Le client Windows est compilé en **Mono** (pas IL2CPP) : `Assembly-CSharp.dll` se
décompile en C# lisible, non obfusqué — les formules sont du code, plus du
désassemblage. Il se **patche en place** dans `StreamingAssets/bundles` au
lancement : un seul dossier à lire, toujours à jour dès que le jeu a été lancé.

```bash
pnpm datagen:patch           # pull → (dump si le code a changé) → extract → … (cf. refresh.ts)
pnpm datagen:pull            # seul : miroir bundles + Managed/Assembly-CSharp.dll
pnpm datagen:dump            # seul : DLL + globalgamemanagers → dump.cs, src/ décompilé,
                             #        puis listings C# (= pnpm datagen:extract-cs)
pnpm datagen:pull --allow-older   # recul VOULU : tire un client plus ancien que .gamedata
pnpm datagen:pull --allow-incomplete   # tire un client dont le patch en jeu n'est pas fini
```

**Jamais de recul.** `.gamedata` voyage entre les deux PC par Syncthing : un
poste dont le jeu n'a pas été lancé depuis un patch ne doit ni remettre les
anciens bundles ni re-dumper l'ancien code. Chaque pull réussi pose
`.gamedata/.pull-source.json` (`buildId`, `resVersion`, `appVersion`, date,
machine) ; le pull suivant compare le client du poste à cette empreinte
(`pullGuard`) et se SAUTE s'il est plus ancien — `refresh` continue alors sur ce
que `.gamedata` contient. De même, `dumpDecision` ne re-dumpe pas une version
installée plus ancienne que `.dump-stamp.json`. `--force` ne contourne ni l'un ni
l'autre ; `--allow-older` (sur `datagen:pull`, `datagen:patch` et `pnpm dev`) les
deux.

**Jamais un client incomplet** (08/12/2026). Steam ne livre qu'une partie d'un
patch : le reste se télécharge EN JEU, au premier lancement après l'ouverture des
serveurs. Entre les deux, le `manifest.dat` du client est déjà le nouveau mais des
centaines de bundles qu'il déclare manquent (397 le 08/12, dont 80 tables
`templetbinary/*`) ; le tirer vidait le miroir de ces bundles et le convert
purgeait les tables de `parsed/`. Avant toute copie ou suppression, le pull
compare donc le manifeste du client à ses fichiers (`clientGaps`) et S'ARRÊTE
(`datagen:pull`, `datagen:patch` et `pnpm dev` échouent) en le disant,
`.gamedata` intact. Seules absences admises : les polices `tmpfont` JP/CNSC/CNTC,
jamais livrées sur Steam (`ABSENT_BY_DESIGN`). `--allow-incomplete` passe outre ;
`--no-pull` travaille sur le `.gamedata` actuel.

Prérequis : le jeu Steam installé et lancé une fois (localisé via le registre +
`libraryfolders.vdf`, ou `OUTERPLANE_STEAM_DIR`), le **runtime .NET 10** pour
ilspycmd (tiré de NuGet, version et sha256 épinglés dans `extract/tools.ts` — pas
de dépôt R2), python + UnityPy pour la version applicative de l'empreinte (sinon
« inconnue », jamais devinée).

Le manifeste des listings (`extract/listings.json`) : une méthode qu'une spec se
met à citer s'ajoute là (`{file, method}`, nom `Classe$$Membre`), puis
`pnpm datagen:extract-cs`. Les listings sont le code de l'éditeur : ils restent
dans `.gamedata/apk/dumped/listings/`, **jamais dans git** (dépôt public). Le run
nomme ceux dont le code a bougé et garde leur version d'avant dans
`listings-previous/`, à côté.

### Une étape seule

La chaîne (`datagen:patch`, `pnpm images`) enchaîne ces étapes ; seules, elles servent
à rejouer un maillon.

| Commande                                                  | Ce qu'elle fait                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------ |
| `pnpm datagen:tools`                                      | récupère les outils d'extraction manquants                               |
| `pnpm datagen:extract-audio`                              | bundles → mp3 de l'OST (`extracted/audio/bgm`)                           |
| `pnpm datagen:extract-wallpapers`                         | images extraites → pool des wallpapers (`extracted/wallpapers`)          |
| `pnpm datagen:convert`                                    | `.bytes` → tables JSON (`parsed/`)                                       |
| `pnpm datagen:columns`                                    | relève les colonnes lues (`read-columns.json`) ; voir ci-dessous         |
| `pnpm datagen:sync-derived`                               | rejoue damage et solver sur le validé, après une intégration             |
| `pnpm damage:check`                                       | rejoue les relevés en jeu contre les tables du calculateur               |
| `pnpm assets:collect-audio`, `pnpm assets:collect-comics` | OST, BD → staging                                                        |
| `pnpm assets:sync-comics-seed`                            | réaligne le repli `data/generated/comics.json` sur le manifeste en ligne |

### Android (LDPlayer, secours)

Les bundles + il2cpp viennent du dossier `files` du jeu, sur une instance
**LDPlayer** (Android), via `adb`. Pour les rapatrier dans `.gamedata-android/files/` :

```bash
pnpm datagen:pull-android          # bundles + il2cpp
pnpm datagen:pull-android il2cpp   # un sous-dossier précis
```

**Le flux patch, en 4 commandes** (chaque enchaînement s'arrête à la
première erreur) :

```bash
pnpm datagen:patch-android   # pull → extract → convert → build → résumé du diff
pnpm datagen:promote --apply # si le résumé est cohérent : valider
pnpm datagen:regen           # après une correction curée (quick, Effets…) : build + apply
pnpm images                  # collectes (images, wallpapers, audio, BD) + push R2 + auto-commit des états
```

**Incrémental & fiable** : ne tire que les fichiers nouveaux/modifiés, et
supprime en local ceux qui n'existent plus côté jeu. Détection des changements :
les **bundles** par leur nom (= hash de contenu), les **autres dossiers** par
**md5** du contenu → aucun changement raté, même à taille identique. Un 2e
lancement sans MAJ du jeu ne transfère rien.

Prérequis : LDPlayer lancé + Outerplane installé. Source dans l'émulateur :
`/sdcard/Android/data/com.smilegate.outerplane.stove.google/files/`.
Chemin de l'adb surchargeable via `ADB_PATH` (défaut : LDPlayer9).

---

`convert` compare à chaque patch les colonnes des tables à `datagen/templates/read-columns.json`
et s'arrête si l'une de celles que nous lisons a disparu. Relancer `pnpm datagen:columns` quand un
générateur lit une table ou une colonne de plus, ou après avoir remplacé une colonne disparue.

## Versionner un boss (guides vs mises à jour du jeu)

Le jeu peut mettre à jour un boss **en place** (même id, contenu modifié) — un
guide écrit contre l'ancien état deviendrait silencieusement faux. Trois
protections, dont deux automatiques :

- **L'identité est l'ID, jamais le nom** : beaucoup de boss distincts partagent
  un nom (modes/stages/rotations différents) — les guides référencent des ids.
  Les stats EFFECTIVES d'un add dépendent du niveau du spawn (donjon/stage) ;
  l'entité extraite porte les valeurs brutes du templet.
- **Rétention automatique** (`datagen:promote`) : un monstre/skill déjà validé
  n'est JAMAIS supprimé par la promotion, même si le jeu purge ses lignes
  (`monsters.json` / `monster-skills.json` / `encounters.json` sont à rétention
  d'entités — le retrait reste une décision humaine, via git). Même régime, par
  ENTRÉE, pour les **catalogues d'assets** `wallpapers.json` et
  `bgm_mapping.json` (`RETAIN_CATALOGS`) : un wallpaper ou une piste que le jeu
  retire de ses bundles quitte le pool extrait, donc la proposition — mais R2
  le sert toujours (le push ne supprime rien). L'entrée validée est réinjectée
  marquée `retired: true` et le front la range sous l'onglet « Archivés » de
  son outil. Garde-fous : seulement si le fichier est dans `pushed.json`
  (sinon lien mort) et si ce n'est pas l'asset d'un perso non intégré ; une
  liste proposée VIDE (pool jamais scanné localement) laisse le validé intact.
- **Versions archivées** (`assets/wallpaper-versions.ts`) : la rétention ne
  peut rien contre un asset que le jeu REMPLACE sous le même nom (refonte de
  2000035 le 22/09/2026 : même clé R2, ancien art écrasé). `assets:collect-wallpapers`
  compare donc VISUELLEMENT (RGB prémultiplié, seuil calibré au-dessus du bruit
  d'encodage) chaque fichier du pool jeu — et chaque full-art perso — à la copie
  déjà en staging, la version publiée ; si elle diffère, cette copie devient
  `<stem>@<n>` dans `.editorial/wallpapers/<cat>/` (pool durable, miroir R2
  `editorial/`), que la collecte pousse à son tour et que le générateur émet
  `retired`. C'est pour ça que cette collecte passe AVANT `assets:collect`, dans
  `pnpm images` comme dans la chaîne refresh — et qu'un staging à jour (`pnpm assets:pull` sur une machine
  neuve) conditionne la détection.
- **Versionnage au clic** (geste humain, à ton jugement — une maj sans impact
  guide ne se versionne pas) : sur sa fiche dans quick (Données › Extraction ›
  Monstres, `#extractor/monster/<id>`), deux gestes — **« Intégrer »**
  (applique l'extraction fraîche de CE monstre) et, dans le bloc « Versions »,
  **« Figer et ré-épingler »** (montre d'abord son plan, puis fige l'état git
  HEAD dans `data/generated/monster-archive/<id>@<n>.json`, append-only,
  ré-épingle les guides et committe le tout — cf. plus bas).

La **localisation** (où affronte-t-on le monstre : `spawns` = donjon + niveau
réel + barres de vie ; `summonedBy`/`linkedTo` pour les adds jamais spawnés) est
un champ **de l'entité monstre** : déplacer ou re-niveauter un boss apparaît
comme un diff, s'enregistre et se versionne comme le reste. Les donjons
référencés vivent dans `encounters.json` (mode, titre du stage, région — mergés
par « Intégrer » avec le monstre), les titres de modes dans
`glossaries.modes`, et l'archive d'un boss embarque un snapshot des
donjons/modes référencés pour rester lisible seule.

Flux type : le boss `1` change de façon significative → **« 1. Figer l'état
actuel »** (fige l'ancien sous `1@1`) puis **« 2. Intégrer l'extraction »** (le
live prend le nouvel état). La
version A du guide s'épingle sur `1@1`, la nouvelle version B suit le live.

Le geste ré-épingle les guides lui-même (`src/lib/admin/repin-guides.ts`, via
la route `POST /api/extractor/freeze` de quick) — versionner ne demande pas
d'éditer un guide à la main :

- références DIRECTES (`meta.bossId`, `meta.monsters`) encore en live :
  réécrites en `<id>@<n>` dans le `meta.json` du guide ;
- références par un COMBAT dans une version de guide (`config.json` de
  `versions/…`) : la clé d'archive est ajoutée à son `pinned` ;
- références par un combat dans un guide PLAT (`meta.group`, `meta.dungeons`) :
  rapportées, pas épinglées — il n'y a pas de version où poser le pin ;
- une référence déjà épinglée n'est jamais retouchée.

> Le versionnage fige **HEAD** (dernier état committé — celui contre lequel les
> guides ont été écrits) : le disque peut déjà porter le nouvel état (un
> **« Intégrer »** ou un `datagen:promote --apply` passé avant). Si la maj a été
> committée il y a longtemps, rattrapage CLI :
> `pnpm datagen:version-boss <id> --ref <commit>` (retrouver le commit :
> `git log -- data/generated/monsters.json`). La CLI fige l'archive mais ne
> ré-épingle PAS les guides.

---

## Publier (commit + déploiement)

> Le mécanisme est le MÊME pour tout le repo (code, pages, data) : branche →
> commit → push → PR → merge dans `main` = déploiement. Ce qui suit décrit le
> cas « patch de DONNÉES » ; pour du code/des pages, c'est le flux git normal
> (`git add` de ce que tu as changé, mêmes hooks, même CI) — seules les deux
> premières lignes ci-dessous sont spécifiques à la data.

Une fois le patch validé et vérifié dans quick (Données › Extraction) —
Accueil › Patch le publie par « Committer » puis « Pousser » —, à la main :

```bash
pnpm images                              # 1. les images d'abord (la prod lit R2)
git add data/generated data/curated      # 2. le validé + le curé
git commit -m "data: patch <version> — <résumé>"
git push                                 # 3. sur une branche → PR vers main
```

> **Les états d'assets se committent seuls.** `pnpm images` finit par
> `assets:commit` : `datagen/assets/pushed.json` (ce que R2 sert),
> `datagen/assets/pushed-version.json` (la version du jeu de cet envoi :
> `assets:push` refuse un staging plus ancien, sauf `--only` pour les images de
> notes et les 4-comics, qui ne viennent pas du jeu ; à version égale, il refuse aussi
> une image revenue à un envoi passé, signe que Syncthing a livré la version avant les
> images. Limite : si l'autre poste n'a encore rien envoyé de ce patch, rien ne le dit —
> attendre la fin de la synchro avant `pnpm images`) et
> `data/generated/comics.json` (le repli 4-comics) partent dans un commit
> `chore(assets)` à eux, par chemins explicites. Rien à stager pour eux — et
> surtout, plus d'état oublié en local, sur lequel l'AUTRE machine se fonderait
> pour décider ce qu'elle peut publier. `pnpm images --no-commit` les laisse au
> working tree (ce que fait `pnpm commit`, dont le `git add -A` les embarque
> avec le bump de version).

> **Les téléchargeables partent en `Content-Disposition: attachment`.**
> `assets:push` pose cet en-tête sur `images/download/` et `audio/bgm/` : le
> `<a download>` des wallpapers et de l'OST est cross-origin, le navigateur
> l'ignore et ouvrirait le fichier sans lui (`<img>`/`<audio>` n'en sont pas
> gênés). Pas sur `images/characters/full/` (full-arts affichés sur les fiches,
> indexés par Google Images) : les HeroFullArt vivants se téléchargent par
> `fetch → blob` côté client. Un en-tête S3 étant figé à l'upload,
> le changer pour des objets déjà sur R2 passe par un re-push ciblé :
> `pnpm assets:push --prefix=<préfixe>` (répétable, cf. l'en-tête du script)
> plutôt que `--full`.

> Première publication d'une branche : `git push -u origin <branche>`
> (ou une fois pour toutes : `git config --global push.autoSetupRemote true`).
>
> **Ne PAS lancer `pnpm build` en local** : le build de prod est le travail de
> la CI. En local, les types générés du dev (`.next/dev/types`, qui connaissent
> les pages dev-only comme `/dev/*`) entrent en conflit avec ceux du build
> (`.next/types`) → échec garanti, et le `.next/types` orphelin fait ensuite
> échouer le typecheck du pre-push (remède : supprimer `.next/types`).
> Si un build local est vraiment nécessaire : stopper le dev server, puis
> `pnpm clean && pnpm build`.

Ce qui se passe tout seul, dans l'ordre :

1. **Au commit** (lefthook `pre-commit`) : re-datation des guides touchés
   (`stamp:guides`), puis prettier + eslint sur les fichiers indexés.
2. **Au push** (lefthook `pre-push`) : `pnpm typecheck` complet — un type cassé
   ne quitte jamais le poste.
3. **Sur la PR** (CI, job `check`) : format:check + lint + typecheck + test +
   `next build` — la validation finale avant merge.
4. **Au merge dans `main`** (CI) : le même job `check` (sans `next build`),
   puis build de l'**image Docker** → **test de
   démarrage** (l'image est lancée et doit répondre 2xx/3xx sur l'accueil en
   60 s, sinon rien n'est publié) → publication sur **GHCR** →
   **déploiement automatique** sur le VPS en SSH
   (`docker compose pull && up -d`). On ne se connecte jamais au serveur :
   _merger dans `main`, c'est déployer_.

Règles d'or :

- `pnpm images` **avant** le merge — sinon fenêtre d'images cassées en prod
  (le data déployé référence des fichiers pas encore sur R2).
- On ne committe que `data/generated/` (validé via `datagen:promote`) et
  `data/curated/` (saisies humaines). `data/extracted/`, `.gamedata/` et
  `.assets-staging/` sont gitignorés — impossible de publier du non-validé.
- Le domaine est basculé depuis le 22/07/2026
  (`docs/procedure/bascule-domaine.md`) : un merge dans `main` est en ligne sur
  `outerpedia.com` dans la foulée.

## État

✅ **Opérationnel de bout en bout.** Tout ce qui est décrit ci-dessus existe :

- couche 0 (pull client Steam — ou LDPlayer en secours — + extraction AssetStudio) ;
- couche 1 (`templates/`, parser `.bytes → JSON` typé, TS) ;
- couche 2 (`lib/`, primitives partagées) ;
- couche 3 (`generators/` — pas de décompte ici : le chiffre a périmé deux
  fois, `grep -o "from './generators/[a-z-]*'" datagen/build.ts | sort -u`
  donne le vrai ; characters/monsters n'en sont pas, ils vivent dans
  l'extracteur) ;
- couche 4 (`contracts/`) et couche 5 (`build.ts` + `refresh.ts` + `promote.ts`) ;
- extracteur déclaratif (`extractor/`), couche curée (`curated/` + seed),
  pipeline images R2 (`assets/` + `pnpm images`), versionnage de boss.

`data/generated/` est committé et consommé par l'app ; le build CI ne lance
aucune génération.
