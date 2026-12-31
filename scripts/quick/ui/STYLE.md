# quick — la charte graphique

> La page de `pnpm quick` porte les couleurs du site (ses jetons, ceux que
> portait le panneau admin, retiré le 13/10) : même sobriété, pas de web font. Ce fichier dit d'où viennent les jetons, ce que
> fait chaque composant de `quick.css` (un exemple de markup chacun), les
> règles de mise en page, et le croquis de chaque onglet tel qu'il est rendu
> (les six de départ sont à la charte depuis le 07/10/2026 ; les écarts aux croquis de
> départ sont dans les entrées DONE des lots B28, B29 et C6). La maquette de
> départ est l'artefact Claude Design de Sevih du 07/10/2026 (sept planches) ;
> ici, c'est ce que le code rend. Une section nouvelle suit ces composants et
> ces croquis.

## Les jetons

Les noms sont ceux du `:root` de `src/app/globals.css`. Les couleurs du jeu
(élément, classe, rareté, rôle, buff, debuff) s'y recopient telles quelles ;
les fonds, le texte et les filets sont à quick depuis la refonte du 31/12/2026
(maquette validée par sevih) : filets discrets, champs bien cernés.

| Jeton                                                                     | Valeur                            | Rôle                                              |
| ------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------- |
| `--surface-base`                                                          | `#0b1120`                         | le fond de la page, des champs                    |
| `--surface-raised`                                                        | `#131c2e`                         | les cartes, l’aide                                |
| `--surface-overlay`                                                       | `#1e293b`                         | la savebar, le journal, les menus flottants       |
| `--surface-sunken`                                                        | `#070b14`                         | le menu, le rendu d’un texte                      |
| `--content` / `--content-strong`                                          | `#e2e8f0` / `#ffffff`             | le texte, les titres                              |
| `--content-muted` / `--content-subtle`                                    | `#a9b8cc`                         | libellés, précisions                              |
| `--line-subtle`                                                           | `#26344a`                         | bords de carte, filets                            |
| `--line`                                                                  | `#4a5a72`                         | bords de champ et de bouton fantôme               |
| `--line-strong`                                                           | `#6b7d97`                         | pastille éteinte                                  |
| `--surface-hover`                                                         | `#19243a`                         | le survol d'une ligne                             |
| `--accent-bg`                                                             | `#12304a`                         | l'écran, la ligne, le choix courants              |
| `--accent` / `--accent-fg` / `--ring`                                     | `#38bdf8` / `#0b1120` / `#38bdf8` | l'action principale, l'onglet actif, le focus     |
| `--success`, `--warn`, `--danger`                                         | `#4ade80`, `#fbbf24`, `#f87171`   | les états                                         |
| `--fire` … `--dark-elem`, `--klass`, `--rarity-*`, `--item-*`, `--role-*` | cf. `globals.css`                 | couleurs d'élément, de classe, de rareté, de rôle |

Propres à quick : `--placeholder` (`#8a99ae`, le texte des placeholders) et
`--mono` (la pile `ui-monospace`). Police : `system-ui`, 15 px / 1,5. Rayons :
10 px une carte, 8 px un champ ou un bouton, 6 px un badge, 999 px une chip, une
pastille.

## La coquille

- **Menu** (`.side`, 224 px, toute la hauteur) : le poste qui sert (`#machine`),
  « Aller à… » (`#find`), les écrans par groupe (`nav#tabs`, l'écran ouvert en
  `aria-current="page"`), et au pied l'état du poste (`#host-say` : retard sur
  origin, services absents, quick de banc) avec son menu (`#host-menu` : R2,
  YouTube, Discord, git, port, « Relancer », « Quitter »).
- **En-tête** (`header.top`) : le titre et la phrase de l'écran, « Aide » qui
  déplie son mode d'emploi (`#page-help`, replié à chaque venue), « Pousser ».
  Titre, phrase et aide viennent de `menu.mjs` : une section n'a ni `h2` ni
  explication à elle, et rien de permanent n'explique un écran.
- **« Aller à… »** (`palette.mjs`, Ctrl K) : écrans, héros (alias compris),
  guides, au clavier. **Ctrl S** clique le bouton allumé de la `.savebar` de
  l'écran montré ; rien si une fenêtre est ouverte.
- **Téléphone** (800 px et moins) : le menu s'ouvre par `#nav-open` par-dessus la
  page (`body.nav-on`), les champs passent à 16 px (Safari zoome en dessous).
- **Le poste qui sert** (`a.brand#machine`) : l'initiale dans le logo et le nom,
  dans la couleur du poste (`data-rank` : 0 `--accent`, 1 `--klass` ; hors de la
  table `QUICK_MACHINES`, nom d'hôte brut et logo gris), repris dans le titre de
  l'onglet (« Fixe · quick »). Le serveur le dit dans l'en-tête
  `x-quick-machine` de chaque réponse (`machine.ts`, `entry.ts`) ; `lib.js`
  enveloppe le `fetch` de la page (`watchMachine`) et le relit à chaque appel,
  d'où qu'il vienne. Un envoi d'une page servie par l'autre poste est refusé par
  le serveur (409, `movedRefusal`) avant toute écriture : le journal dit les deux
  postes et de recharger, la saisie reste.
- **« Relancer »** (`#restart`, `.btn.ghost`, lot B72) : relance quick, qui
  relit ses données au démarrage (après une intégration ou une promotion).
  Confirmation d'abord (`confirm`, qui prévient d'un travail non enregistré),
  puis `busy` et « redémarrage… » au journal ; la page relit `GET /api/ping`
  jusqu'à un autre PID et se recharge seule. Refusée pendant un geste (le
  journal dit lequel) ; sans retour en 45 s, le journal renvoie à la sortie du
  serveur (`relaunch` de `lib.js`, `restart.ts`).
- **« Pousser »** (`#push`, un `.btn.primary` et son `.badge` `#push-count`) :
  le seul geste qui pousse — un enregistrement ne fait que committer. Le badge
  compte les commits en attente (`gitBar(git)` de `lib.js`, d'après
  `/api/state` puis la réponse de chaque `post()`) ; à zéro le bouton est
  `disabled` (`title` « Rien à pousser »), en retard sur l'amont le badge
  passe en ambre (`.warn`, `title` = le `git pull --rebase` à faire), sans
  amont il dit « pas d'amont ». Pendant le push : `busy`, et le journal suit.
- Le hash (`#ranks`) dit l'écran.
- **Pastilles du menu** (lot A39) : une section où il y a à faire porte son
  compte dans un `.badge`, à droite de son libellé — sans avoir à ouvrir
  l'accueil. La teinte est la pire de ce qu'elle
  compte : `.ko` (un écart ou un retrait, un tag mort), `.warn` (du nouveau),
  `.off` (des retouches mineures seules). Le `title` dit d'où vient le compte
  et l'heure de la lecture. Tout vient de `GET /api/badges`
  (`{ sections: { <id> : { count, tone } }, at }`) : l'inbox du Tableau de
  bord — la même lecture, `quickInbox` d'`actions.ts` — comptée par section,
  le premier segment de l'adresse où chaque item renvoie (`extractor/monster`
  compte pour `extractor`, la fiche d'un perso pour `character`) ; un item
  que rien ne situe (`tab` nul) n'a pas de pastille. S'y ajoute, hors inbox, celle
  de « Patch » (`{ count: 1, tone: 'warn' }`) quand le client installé est en
  avance sur le site — le `client: 'ahead'` du bloc `game` du Tableau de bord,
  deux fichiers lus sans réseau ; une version illisible l'ôte, jamais la route
  (A51). Le compte d'une pastille est le
  VOLUME (la somme des `count` : « 3 new » compte trois), celui de la carte
  « À faire » le nombre de LIGNES. `lib.js` la lit au chargement, à chaque
  venue sur le Tableau de bord, et TROIS SECONDES après une écriture — un
  `post()` qui a committé, ou la fin d'un geste de « Patch » qui écrit
  (`quick:changed`) : avant, le diff de l'inbox peut encore être celui
  d'avant (`ENGINE_STAMP_TTL_MS`). « A committé » se lit du compte de
  « Pousser » : celui de la réponse (`git.ahead`) dépasse celui que l'en-tête
  montrait avant le geste — sans amont, la réussite du geste en tient lieu.
  « Pousser » (le compte descend) et le dry-run de « Patch » (rien n'est
  écrit) ne relisent donc pas (A50). Jamais en boucle. Une lecture qui échoue
  laisse le menu tel quel, sans un mot au journal.
- Le menu est posé par `lib.js` d'après `GROUPS` (`menu.mjs`) :
  **ajouter une section** = une entrée `{ id, label, sub, help, wide?, split? }` dans le bon
  groupe, ses trois fichiers `tabs/<id>.{html,css,js}`, son marqueur
  `<!-- @tab id -->`, son `<link>` et son `import` dans `index.html`. Seule
  la première section du premier groupe est sans `hidden` dans son HTML.
  Les sections vivent dans UN document : chacune préfixe ses `id` et ses
  classes d'une lettre à elle (`b-` Bannières, `c-` Codes promo, `mr-` Rapport mensuel, `d-` et
  `e-` Discord, `ev-` Événements, `g-` Gear reco (sous-onglet de Fiche perso), `h-` Tableau de bord, `i-` Items, `j-` Journal du site,
  `k-` 4-comics, `m-` Monstres, `n-` Noms, `p-` Patch, `r-` Rangs, `t-` Tables du jeu, `wv-` Web Vitals, `ex-` Extraction,
  `x-` Effets, `gd-` Guides) — une lettre reprise et `$('c-list')` rend l'élément de l'autre
  onglet, sans erreur. Fiche perso PARTAGE `c-` avec Codes promo (décision du
  lot C11) : aucun id de l'un n'est repris par l'autre, et un test le garde
  (« aucun `id` en double dans la page »). `va-` est à l'ajout d'une vidéo
  (`video-add.js`), monté dans Fiche perso et dans Guides — la section
  « Vidéos » et son préfixe `v-` ont disparu avec B48. `hp-` est au picker de héros, qui
  n'est à aucun onglet.
- Ce qu'une section dit d'elle à `sections.register` : `init()` (une fois, au
  démarrage), `open()` (chaque fois qu'elle vient à l'écran), `dirty()`,
  `canLeave()`. `sections.go('<id>')` ouvre une autre section, comme un clic
  sur son onglet. Un `post()` réussi qui a committé ou poussé émet
  `quick:saved` sur `document`. Une section qui change les fichiers du dépôt
  SANS committer l'annonce de même par `quick:changed` (un `Event` nu sur
  `document`, à la fin du geste, réussi ou non) : « Patch » le fait pour ses
  trois gestes qui écrivent (rafraîchir, promouvoir, committer — pas le
  dry-run), et le menu relit ses pastilles. `post(path, payload, onStep)` : avec
  `onStep`, chaque ligne du flux est remise à la section au lieu d'être
  empilée au journal, qui ne montre alors que la ligne en cours puis le
  résultat — la console de « Patch » s'en sert.
- **`<main>`** : seul à défiler, 20 px de marge, contenu de 1240 px au plus
  aligné à gauche ; `wide: true` lui donne toute la largeur ; `split: true` le
  coupe en une liste et une fiche (`.split-cols` > `.split-list` +
  `.split-sheet`), chacune son défilement — sur téléphone une seule à la fois,
  la fiche quand `.split-cols` porte `.open`.
- **Journal** (`aside.journal`, `surface-overlay`) : une bande DANS LE FLUX,
  entre l'en-tête (et l'aide) et `<main>`. Rien de fixé, et au repos il
  n'occupe rien (`hidden`).
  `log(lines, ok, doing)` garde sa signature et pose seul l'état
  (`data-state`) :
  - `run` (`ok` indéfini) : UNE ligne de 40 px — la pastille qui bat et l'étape
    en cours (`doing`, sinon la dernière ligne). Elle ne se déplie pas.
  - `ok` : UNE ligne, verte — la dernière du journal, l'action faite
    (« committé — 1 commit à pousser… »). Pas de bouton ; un clic sur la ligne
    déplie tout le journal (`aria-expanded`), un second le replie.
  - `ko` : TOUT le journal (`#log`, monospace, 40 % de la fenêtre au plus),
    déplié d'office, la dernière ligne en rouge et les étapes passées neutres,
    et « Copier » (`#journal-copy`, `.btn.ghost.sm`) en tête à droite : le
    journal en texte brut dans le presse-papiers, une ligne par étape. Le
    bouton dit « copié » deux secondes, « impossible » si le navigateur refuse.
    Un simple message (`log(['Code requis.'], false)`) est un `ko` comme un
    autre.

  Déplié, la ligne de tête montre le titre « Journal » à la place de la
  dernière étape (elle est dans `#log`, entière). Chaque `log()` repart de
  zéro ; à la fin d'une opération (`ok` ou `ko`) la page remonte au journal
  s'il n'est plus dans la fenêtre (`scrollIntoView({ block: 'nearest' })`). La
  `.savebar` collante est dans `<main>`, donc toujours sous lui : aucun des
  deux ne recouvre l'autre.

```html
<main>
  <section id="tab-coupons">
    <div class="card pad">…</div>
  </section>
</main>
```

## Les composants

### `.card` — une carte

`.card` seule est un cadre ; `.card.pad` remplit (18 × 20 px) en colonne à
14 px d'écart ; `.card-head` / `.card-foot` sont une rangée bordée (un titre en
`strong`, des badges, un bouton poussé par `margin-left: auto`) ; `.scroll`
fait défiler une table trop large.

```html
<div class="card">
  <div class="card-head"><strong>13 codes</strong><span class="badge active">8 actifs</span></div>
  <div class="scroll">
    <table>
      …
    </table>
  </div>
  <div class="empty" hidden>Aucun code promo.</div>
</div>
```

### `.form` — une grille de champs

Une rangée qui se replie, champs alignés sur leur bas, 12 × 14 px d'écart.
Chaque champ est un `.field` (son `label` au-dessus) et porte sa **largeur
naturelle** par classe ; **un bouton se pose à côté de son champ**, dans la
même `.form`, jamais poussé à l'autre bout. `.grow` prend la place qui reste
(la zone de dépôt).

| Classe      | Largeur | Pour                                 |
| ----------- | ------- | ------------------------------------ |
| `.w-code`   | 14 ch   | un code promo (chasse fixe)          |
| `.w-qty`    | 8 ch    | une quantité (alignée à droite)      |
| `.w-search` | 30 ch   | une recherche, une cible             |
| `.w-url`    | 42 ch   | une adresse                          |
| `.w-text`   | 22 ch   | un libellé court                     |
| `.w-date`   | 150 px  | une date (le `type="date"` l'a déjà) |

```html
<div class="form">
  <div class="field picker">
    <label for="c-reward">Récompense</label>
    <input id="c-reward" class="w-search" autocomplete="off" />
    <div class="results" id="c-results" hidden></div>
  </div>
  <div class="field">
    <label for="c-qty">Quantité</label><input id="c-qty" class="w-qty" value="1" />
  </div>
  <button class="btn ghost" id="c-add-reward">Ajouter</button>
</div>
<div class="actions"><button class="btn primary">Ajouter le code</button></div>
```

Un choix de `.results` est un `<div>` qui se clique. Le clavier (↑ ↓ Entrée Échap) est posé par `lib.js` pour toute
`.picker` : un onglet n'a rien à écrire.

`input`, `select` (chevron dessiné, même hauteur que l'input : 34 px),
`textarea` (84 px, redimensionnable) partagent le fond `surface-base`, le bord
`--line`, le focus `--ring`. `.check` : une case et son libellé sur la ligne
des champs. `.picker` + `.results` : la liste de résultats sous le champ (une
ligne = `<div data-id>` avec son `.ico` et son nom en `span`). `.actions` : la
rangée des boutons d'un formulaire.

### `.btn` — trois niveaux, une taille

```html
<button class="btn primary">Enregistrer</button>
<button class="btn ghost">Annuler</button>
<button class="btn danger">Supprimer le build</button>
<button class="btn ghost sm">+ arme</button>
<button class="btn icon" aria-label="Supprimer GOLD" title="Supprimer">✕</button>
```

`primary` = l'action de l'onglet, une par formulaire ; `ghost` = le reste ;
`warn` = l'action secondaire à distinguer d'un coup d'œil (texte et bord ambre, un seul par
onglet : « Get news » de Patch, demande de Sevih du 19/10) ; `danger` = ce qui détruit (texte rouge, bord rouge au survol). 34 px, `sm` 28 px.
`icon` (30 × 30) = l'action d'une ligne : gris, **rouge au survol seulement**,
toujours avec `aria-label`. États : `disabled` (55 %) et `busy` (sablier qui
bat devant le libellé, curseur « progress » — à poser pendant un `post()`).

### `table`

Un `<table>` nu suffit : en-tête en capitales grises, cellules séparées par
`--line-subtle`, dernière ligne sans filet, 8 × 12 px de marge. `td.dim` grise
une cellule, `.code` passe en chasse fixe. **Une icône et son nom** dans une
cellule : `<span class="rw"><img class="ico" …>Nom</span>`, dans un
`<div class="rws">` (flex) — posés en ligne, Firefox raccourcit la cellule
voisine. L'action de la ligne : un `.btn.icon` dans la dernière colonne.

### `.badge` — un état en un mot

```html
<span class="badge active">actif</span> <span class="badge upcoming">à venir</span>
<span class="badge expired">expiré</span> <span class="badge warn">modifié</span>
<span class="badge refused">refusé</span> <span class="badge error">erreur</span>
```

Fond à 15 %, texte de la couleur. Alias : `ok` = `active` ; `soon`, `edit` =
`upcoming` ; `dirty` = `warn` ; `ko` = `refused` ; `off` = `expired`. Un badge
vide ne s'affiche pas.

### `.chip` — une récompense choisie, une planche

```html
<span class="chip"
  ><img class="ico" src="…/items/CM_TopMenu_Gold.webp" alt="" />Gold ×1000000
  <button class="btn icon" aria-label="Retirer Gold">✕</button></span
>
```

Dans un `.chips` (rangée qui se replie, invisible vide).

### `.drop`, `.empty`

`.drop` : la zone de dépôt (pointillés, icône, une phrase ; `over` pendant le
survol d'un fichier). `.empty` : l'état vide d'une carte, en pointillés —
« Aucun code promo. », « Aucune planche choisie. », « Choisir une note ».

### `.savebar`

La barre d'enregistrement de Rangs, Noms, Fiche perso (la sienne, et celle des builds de son sous-onglet Gear reco), Effets, Monstres, Items, Bannières, Événements et Journal du site : le compte de changements
(le `span`, poussé à gauche), « Annuler », « Enregistrer » (Ctrl S). Au pied de l'écran où
que la section la pose, et cachée tant qu'elle n'a rien à dire : ni bouton allumé, ni badge,
ni avis.

```html
<div class="savebar">
  <span id="r-count">129 / 129 persos · 2 modifications</span>
  <button class="btn ghost" id="r-reset">Annuler</button>
  <button class="btn primary" id="r-save">Enregistrer</button>
</div>
```

Enregistrement refusé parce que le disque a changé (`stale`) : `staleNote(bar, { copy, reload })` de `lib.js` y pose
une ligne `.stale-note` — la saisie reste, « Copier ma saisie » ou « Recharger en l'abandonnant ».

### Icônes

`state.imgBase` (de `/api/state`) est la base des images du site :
`${imgBase}/images/items/<icon>.webp` pour un item ou une monnaie
(`rewardOptions()` expose `icon` ; `itemIcon(icon)` de `lib.js` rend l'`<img
class="ico">` de 24 px, décoratif, `alt=""`). Les icônes d'élément, de classe,
de rareté et les portraits sont sous le même `imgBase` : B28 en fait les
colonnes de Rangs.

### La vignette de perso (B45)

Un perso se montre partout par UNE vignette, celle du site
(`Thumbnail kind="character"`, la transcription du prefab
`uicharacterthumbnail`) :
`heroTile(env, hero, { px = 44, name = false })` de `ui/hero-tile.mjs` rend
son HTML, `ui/hero-tile.css` (classes `.ht*`, lié dans `index.html` avant les
onglets) porte ses proportions. `env` = `{ imgBase }` (`state` convient) ;
`hero` = une ligne de roster, `{ id, name?, rarity?, element?, class? }`.

```
.ht (carré de --ht, posé en style ; décoratif, aria-hidden — un nom le double toujours)
  .ht-bg     le fond de rareté, pleine case : CT_Slot_Magic / Rare / Unique (rareté 1 / 2 / 3) ; sans rareté connue, TI_Slot_Normal (gris)
  .ht-face   le visage FI_<id>, en 122 / 128 centré (un retrait de 3 : l'art ne mord pas sur la bordure du fond)
  .ht-shade  l'ombre du bas (CT_Slot_Bottom en border-image, 28 de bord), 122 × 32 remontée de 3
  .ht-dim    le vignetage (CT_Slot_Dim_2, opacité 0,651)
  .ht-el     l'élément (CT_Element_*), 45 / 128 au coin haut droit — il DÉBORDE de la case (4,8 % à droite, 4,4 % en haut) : rien autour ne doit le rogner
  .ht-cls    la classe (CT_Class_*), 34 / 128, sous l'élément
.ht.none     la case « ? » (pointillé rouge) : un `hero` sans `id`, un nom hors du roster
.ht-card     avec `name` : la vignette et .ht-n, `hero.name` dessous (11 px, centré, deux lignes au plus, `title` = le nom entier) ; large de --ht + 24 px
```

Les tailles : 64 px dans le picker de héros, 56 px en tête d'une fiche (Fiche
perso, Noms), 44 px avec le nom sur une tuile de héros (synergies, Guides),
36 px dans Rangs, 32 px dans une liste (Bannières, Noms), 24 px dans une liste
de suggestions et au Tableau de bord. Un onglet dont l'état ne porte que l'id
(pas la rareté, l'élément ni la classe : Bannières, Journal, Tableau de bord,
Noms) lit le roster par `heroRoster()` de `lib.js` — `/api/character/roster`,
une `Map` id → perso (la ligne entière), lue UNE fois pour la page — et passe
`heroes.get(id) ?? { id }` (A41). C'est la lecture de la Fiche perso, qui la
fait au démarrage pour son picker (`readHeroRoster()`, la même promesse, qui
rejette au lieu de rendre une `Map` vide : la Fiche dit l'échec au journal) :
une seule requête par page, quelle que soit la section ouverte (A50). Un id hors
du roster, ou un roster illisible : le fond neutre et pas d'icône au coin,
sans erreur. Ce que `Thumbnail` fait de plus et que
la vignette ne reproduit pas : les étoiles de transcendance (elles se lisent
dans la table du jeu, que la page n'a pas), le niveau, le skin des réglages du
site. Un onglet ne recompose plus ni visage ni portrait : ni `.face`, ni
`faceicon/FI_` écrit à la main. Les vignettes de MONSTRE (Extraction,
Monstres) et les tuiles d'item (`itemTile`, `gear-view.mjs`) restent à part.

### Le glisser-déposer d'une liste (`ui/sortable.mjs`, F25)

Une rangée dont l'ORDRE est le contenu (les paliers de Premium & Limited,
ceux de Core Fusion depuis C13) se range à la souris par `sortable(root, { onMove, item?,
list? })`. Il ne déplace rien : il dit « l'élément `from` de cette liste va en
`to` de celle-là » (`onMove(from, to, fromList, toList)`, `to` = l'index
d'arrivée, le retrait déjà compté dans la même liste), l'appelant écrit ses
données et redessine — le modèle de toute la page. Par DÉLÉGATION sur `root` :
les rangées se redessinent (`innerHTML`), le branchement tient ; il rend ce qui
le débranche. `item` : ce qui se déplace (`[draggable="true"]` sinon) ; `list`
: l'ancêtre qui fait liste (sans lui, `root`) — un élément peut tomber dans une
AUTRE liste du même `root`.

```
.dragging              sur l'élément saisi, le temps du geste (le fantôme est celui du navigateur ; l'appelant atténue la source)
.drop-before / -after  sur l'élément survolé : le TRAIT d'insertion, du côté où l'on tombera (la moitié survolée ; sans coordonnées, avant)
.drop-end              sur la liste survolée hors de ses éléments (vide, ou après le dernier) : en fin
```

Le CSS de l'appelant dessine ces trois états (Guides : `box-shadow` d'accent
de 5 px sur le côté, bordure en pointillé d'accent sur la rangée). Les boutons
↑ ↓ restent : le clavier, et le banc — happy-dom ne connaît pas `DragEvent`,
les tests tirent des `Event` nus (`dragstart`, `dragover`, `drop`, `dragend`),
sans `dataTransfer` ni `clientX`.

### L'ajout d'une vidéo (`ui/video-add.js`, B48, A48)

Une vidéo s'ajoute là où elle vit — la carte Vidéos d'une fiche de perso, le
sous-onglet Vidéos d'un guide — par LE MÊME formulaire :
`videoAdder({ root, id, label?, has, scope, onAdd })`, branché une fois sur le
panneau de l'onglet (délégation : le panneau se redessine, la saisie et les
candidats survivent), `html()` rend son markup sous l'id `id` (`c-va`,
`gd-va`). `ui/video-add.css` (classes `.va*`, lié dans `index.html` avant les
onglets) porte sa mise en page. Il n'y a plus de section « Vidéos ».

```
.va (une colonne, 12 px)
  .form   [Chercher sur la chaîne officielle 30ch] [Chercher]   → GET /api/youtube?q= (5 candidats, 100 unités de quota) ; Entrée dans le champ = le bouton
          sans YOUTUBE_API_KEY (`hasYoutubeKey` de /api/state) : le champ et le bouton GRISÉS, `title` = pourquoi
  .va-cands  une .card.va-cand par candidat : miniature 120 × 68 (i.ytimg.com, dérivée de l'id) · titre (une ligne, tronqué) · chaîne · date · [choisir] (.btn.ghost.sm)
          « choisir » pose l'id dans le champ URL et replie les candidats ; un candidat déjà dans la liste : badge off « déjà dans la liste », pas de bouton
  .form   [URL (YouTube, Twitch, Bilibili) ou id YouTube 42ch] ([Titre 22ch] — une URL Twitch ou Bilibili seulement) ([Libellé d'onglet (option) 22ch] — un guide seulement) [＋ vidéo] (.btn.ghost : un ajout LOCAL, pas un `primary`)
  .va-err le refus, en rouge sous le formulaire : « URL ou id requis. », « Déjà dans la liste. », « Titre requis pour une vidéo Twitch ou Bilibili. », « Vidéo refusée : pas un id YouTube… », « Recherche refusée : … »
```

Trois plateformes, celles que le site rend (`MultiVideoEmbed`) : YouTube (une
URL ou un id nu, métadonnées lues de l'API), une VOD Twitch
(`twitch.tv/videos/<n>`) et une vidéo Bilibili (`bilibili.com/video/BV…`). Pour
ces deux-là RIEN n'est demandé à la plateforme : le champ « Titre » apparaît
dès que l'URL saisie est la leur (le formulaire se redessine, le curseur rendu
à l'URL), il est obligatoire, et la vidéo n'a ni auteur ni date. Une chaîne, un
live, un clip, un id `av…`, des chiffres nus : refusés par le serveur, dits
sous le formulaire. Dans une liste, `videoBadge(platform)` dit la plateforme
d'une vidéo (`.badge.off` « twitch », « bilibili » — rien pour YouTube, comme
le site) et la miniature (`videoThumb`) n'existe que pour YouTube.

« ＋ vidéo » n'écrit RIEN : `POST /api/character/video-meta` `{ input }` lit les
métadonnées de YouTube (`resolveVideo`, 1 unité de quota — la route est une
lecture, le banc la relaie ; `{ input, title }` pour Twitch et Bilibili, sans
appel réseau) et la vidéo rendue est remise à l'onglet (`onAdd`),
qui la pose en fin de SA liste ; elle part au disque avec « Enregistrer », dans
le commit de la fiche ou du guide, `data/generated/video-meta.json` avec. Le
refus se lit SOUS le formulaire (`.va-err`), comme un refus situé sous son
champ (`.c-err`, `.gd-err`) — pas au journal, qui dit les gestes qui écrivent :
ici rien n'a été tenté sur le disque. `has(id)` dit le doublon (refusé
avant l'appel pour un id nu, après pour une URL) ; `scope()` abandonne une
réponse arrivée après un changement de perso ou de version. À l'écriture, la
plateforme est gardée telle que rendue, et une quatrième est refusée
(`isVideoPlatform`).

### Un texte localisé (`.txt`, `langs.mjs`)

Le rendu est AU-DESSUS du champ, et l'anglais seul se montre. `langBar(langues)`
pose « Voir les traductions » une fois par écran ; la langue ouverte
(`body[data-tr]`, la même partout) se met à côté, une à la fois. Les champs des
cinq langues restent dans la page : la saisie n'y perd rien. « à retraduire » et
« Traduire » vivent dans `.txt-head`, donc près de l'anglais.

```html
<div class="txt">
  <div class="en">
    <div class="render">…</div>
    <div class="txt-head"><label for="a">Anglais</label></div>
    <textarea id="a" data-inline></textarea>
  </div>
  <div class="tr" data-lang="fr">…</div>
</div>
```

### La barre des tags (`tag-bar.mjs`)

Sous tout champ `data-inline` qui a le focus (au-dessus si la place manque) : un
bouton par type, une recherche, et chaque proposition telle que le site la rend
(icône, couleur, nom ; `POST /api/guides/preview`, gardé pour la page). Taper
« { » puis un nom dans le champ cherche dans tous les types à la fois, un héros
suivi de ses skills ; ↑ ↓, Entrée ou Tab, Échap.

### `.seg`, `.row-btn`

`.seg` : un choix parmi quelques-uns, des boutons en `aria-pressed`. `.row-btn` :
une ligne de `.split-list` (image, `.row-txt`, badge), l'ouverte en
`aria-current`.

## Les règles

- **Rien de permanent n'explique** : le mode d'emploi est derrière « Aide »
  (`menu.mjs`), une précision dans un `title`.
- **Largeur maîtrisée** : 1240 px par défaut ; `wide` quand le contenu est une
  table large ou deux colonnes (Rangs, Fiche perso, Discord).
- **Un champ a la largeur de ce qu'il contient**, par classe ; jamais
  `flex: 1` sur un champ court. Un bouton suit son champ.
- **Espacements** : 18 px entre les blocs d'une section, 14 px dans une carte,
  12 × 14 px entre les champs, 10 px entre les boutons d'une rangée.
- **Un seul `primary` par formulaire** ; détruire = `danger` ou `icon` ✕.
- **Le journal est le seul retour** : pas de message dans l'onglet, `log()`.
  Exception : la sortie d'une commande longue (« Patch ») va dans une console
  de la section, le journal n'en gardant que la ligne en cours et l'issue.
- **L'aperçu Discord** (`.dc*`) imite Discord à dessein et garde ses couleurs.

## Les premiers onglets « wide » — croquis

Croquis de départ pour Rangs (fait par B28 le 07/10 : les écarts, et pourquoi,
sont dans son entrée DONE ; le rendu fait foi), croquis du rendu pour Discord.
Le markup de chaque onglet est dans `tabs/<nom>.html`, son style dans
`tabs/<nom>.css`. Gear reco, le troisième, n'est plus une section : son
croquis est sous « Fiche perso », dont il est le dernier sous-onglet (B40).

### Rangs (`wide`, fait — B28)

```
.head  Rangs et rôles — Rien ne s'écrit à la sélection…
.card.pad  .form : [Nom 30ch] [Rang de ▾] [Rang ▾] [Rôle ▾] [Élément : 5 icônes cliquables] [☐ par transcendance] [☐ modifiés]
.savebar   129 / 129 persos · 2 modifications · 1 refus   [Annuler] [Enregistrer 2 changements]
.card > .scroll > table
   ▸ | vignette 36 px + Nom (+ badge « par transcendance ») | icône Élément | icône Classe | icône Sous-classe | ★★★ | Rôle ▾ | PvE ▾ | PvP ▾ | EE base ▾ | EE +10 ▾
   tr.sub (fond surface-sunken) : une ligne par transcendance
   pied de carte : « n lignes montrées sur 129 » · l'échelle des rangs en icônes
```

Un select modifié prend le bord et le fond `accent` à 12 % (`.badge.edit` pour
le compte), un refus le bord `danger`. Les icônes d'élément et de classe :
22 px, depuis `imgBase`, `alt=""` doublées par le nom en texte ou en `title`.

### Discord (`wide`, fait — C6)

Fait, et le croquis est ici celui du rendu (les écarts au croquis de départ
sont dans l'entrée DONE du lot C6) :

```
.head  Message Discord — Posté par le bot…  badge warn « jeton absent… »
deux colonnes (flex, 20 px ; la note 30 % — 380 px au moins —, l'éditeur le reste ; l'une sous l'autre sous 1100 px)
  gauche .card : card-head [▾ replier] « Note officielle » … « ouvrir l'original » ; dessous, le select de la note sur toute la largeur
                 le cadre de la note (iframe), montré une fois la note chargée — avant, un .empty « Choisir une note »
         .card : card-head « Anciens résumés » badge « 14 importés » [importer] ; l'état, puis « voir la liste » (details)
  droite .card.pad : .form sur UNE ligne — [Serveur ▾] [Salon ▾] [Emojis de ▾ : liste de cases déroulante] [☐ sans aperçu des liens] et à droite le segmenté Message | Embed (deux radios)
         .card.pad (mode Embed seulement) : titre, lien, barre ; vignette, image ; texte au-dessus, pied ; boutons de lien
         .card : card-head = barre d'outils GROUPÉE (style · blocs · titres · listes et citation · insertions), boutons 32 × 30 avec `title` ; [convertir les dates] à droite
                 la zone de texte (chasse fixe) — le formulaire de date, le sélecteur d'emojis et l'autocomplétion se posent par-dessus ; la palette dessous, repliable
                 card-foot, deux rangées : [Insérer le gabarit] [Proposer un brouillon] [Copier la demande] exemples [3]
                                           badge « 612 / 2000 caractères » … [Copier le message] [Envoyer dans #salon] ; puis la ligne d'état (badge + texte)
         .card : card-head « Aperçu — tel que Discord le rendra » puis .dc (thème Discord, inchangé)
```

Note repliée (état retenu) : ses deux cartes se rangent en une ligne au-dessus
de l'éditeur, qui prend toute la largeur. Propres à l'onglet, dans
`tabs/discord.css` faute de composant commun : `.d-grp` (boutons d'outil
accolés), `.d-seg` (bouton segmenté), `.d-menu` (liste de cases déroulante).

## Données — croquis

Trois onglets : Rangs, dont le croquis est plus haut avec les premiers onglets
« wide », Tables du jeu, et Extraction (F20). Gear reco, qui était le
troisième, est le dernier sous-onglet de la « Fiche perso » (B40) : son
croquis est avec elle.

### Tables du jeu (`wide`, fait — B38)

Les tables brutes du jeu (`.gamedata/parsed/`), telles que le parser les
produit — l'outil d'exploration qui précède l'écriture d'un générateur.
Lecture seule : ni savebar ni `canLeave`, que des GET. Croquis du rendu :

```
.head  Tables du jeu — Les tables brutes extraites du jeu… Lecture seule… Les tables que le code lit sortent d'abord…
.card.pad  .form : [Table… 30ch, chasse fixe] « 258 tables · 89 lues par 42 fichiers » [Recalculer]
   PAS de liste : le champ et ses suggestions (.picker + .results, 40 au plus puis « … N autres : préciser le nom. »)
     une suggestion = le nom (chasse fixe) · la taille · à droite badge ok « utilisée · N » (N fichiers la lisent), ou « jamais lue » atténué en italique
     dans l'ordre du serveur : les tables lues d'abord, par nombre de lecteurs décroissant puis par nom ; les autres ensuite, par nom
     le champ vide (ou qui porte le nom de la table ouverte) propose tout ; Entrée prend la première ; Échap ou un clic ailleurs referme
   .t-info (la table choisie) :
     nom (chasse fixe, 15 px) · son badge d'usage · « 180 Ko · extraite le 08/10/2026 08:58 » · « CNomInterne · 177 lignes · 32/35 colonnes remplies » (arrive avec la première page ; le nom interne seulement s'il diffère)
     .chips : un .chip.t-reader par fichier qui la lit (« generators/recruit », chasse fixe, texte seul, `title` = le chemin complet)
     p.t-note : la première ligne du docblock de chaque lecteur, une par ligne, les `…` en chasse fixe ; au-delà de six lignes elle défile dans son cadre
     une table que rien ne lit : « Aucun fichier de datagen, de src/lib/data ni de scripts/quick ne lit cette table par son nom. »
   .empty à la place : « Choisir une table : taper son nom — les 89 tables lues par le code sortent d'abord. » · « table inconnue : X » · sans `.gamedata/parsed/`, le message du serveur
.card (absente sans table)  card-head.t-bar : [Chercher dans la table… 30ch] [toutes les colonnes ▾ + les colonnes COMPLÈTES] [☐ exact] [☑ résoudre les textes] [☐ colonnes vides] … « 120 lignes sur 177 » [Précédent] « page 1 / 3 » [Suivant]
   « exact » = égalité stricte sur la colonne choisie, éteinte sans colonne ; la recherche part 200 ms après la dernière frappe et revient à la première page
   .t-cols — le tableau, et à sa droite la ligne brute (380 px ; dessous sous 1000 px)
     .scroll > table : il défile dans son cadre, dans les deux sens, en-tête collant ; en-têtes et cellules en chasse fixe, sans repli
        colonnes jamais remplies masquées (« colonnes vides » les montre), colonnes de langue masquées sauf l'anglais (`HIDDEN_LANG_COLUMNS`, la règle de l'admin, servie par l'état)
        une colonne `*ID` qui mène à une table : ↗ accent dans l'en-tête (`title` = la cible), et dans la cellule un lien PAR id (une liste CSV en porte plusieurs) ; un `0` reste du texte (B60)
        une clé de texte : son anglais dessous, en italique atténué (40 ch au plus) ; une valeur longue est coupée à 60 ch (`title` = la valeur)
        une ligne se clique (ou Entrée) : fond `surface-overlay`, et sa LIGNE BRUTE s'ouvre
     aside.t-raw  card-head : « Ligne brute » · « 32 champs » … [Copier] ✕
        dl.t-kv : une paire par champ de la ligne, clé atténuée | valeur entière — toutes les colonnes, toutes les langues, rien de résolu
        « Copier » : le JSON de la ligne ; le bouton dit « copié » deux secondes, « impossible » si le navigateur refuse — il reprend son libellé dès que le brut change de ligne, se ferme, ou que la section est quittée
   .empty « Aucune ligne ne correspond. »
le hash : `#gamedata/<Table>` ouvre l'onglet sur la table (la page l'écrit au choix : recharger y revient) ; un lien croisé est `#gamedata/<Cible>?col=ID&exact=1&q=<valeur>` — égalité stricte, `ID=101` ne ramène pas `1011` ; `&row=<n>` y montre en plus la ligne brute de la n-ième ligne, à partir de 0 (le banc ne clique pas)
```

Le catalogue vient de `GET /api/gamedata/tables` (`gameTablesState` : nom,
taille, date, `usedBy`, `note`, les comptes, `hiddenColumns`), lu à la
PREMIÈRE venue sur l'onglet, pas au démarrage. L'usage est une passe du
serveur sur les sources (`tableUsage`), faite une fois par processus ;
« Recalculer » la refait (`?recompute=1`) et relit le catalogue. Une page de
lignes vient de `GET /api/gamedata/table` (`queryTable` de l'admin : la
recherche et la pagination restent au serveur, une table monte à 18 Mo) ; seule
la dernière demande se dessine, un refus passe par le journal. Suivre un lien
croisé pose une entrée d'historique : « Précédent » du navigateur revient à la
table quittée. Propres à l'onglet, dans `tabs/gamedata.css` : `.t-info`,
`.t-id`, `.t-reader`, `.t-note`, `.t-bar`, `.t-cols`, `.t-grid`, `.t-v`,
`.t-text`, `.t-raw`, `.t-kv`, `.t-pair`.

### Extraction (`wide`, fait — F20 ; fiches et intégration F21 ; versionnage — F22)

La revue de maintenance de l'admin — l'extraction fraîche des tables du jeu
contre ce que le site committe —, cible par cible, et ses gestes. Croquis du
rendu :

```
.head  Extraction — Le jeu a bougé : ce que l'extraction fraîche… changerait à ce que le site committe… Un geste écrit le fichier et committe ; les images… attendent dans le staging, que « Committer » de la section Patch pousse…
LA VUE D'ENSEMBLE (#ex-overview, `#extractor`)
.card  card-head : « 14 cibles, 1 en lecture » (compté depuis `targets[]` de la réponse : n cibles, k en lecture ; « Cibles » avant la réponse) · badge ok « tables du jeu présentes » (ou badge warn, la raison du serveur) … [Actualiser]
   table : Cible (le libellé ; dessous, en .ex-scope : « périmètre du site » sous Monstres, suivi de « · +3 hors site » (span.ex-quiet, discret, `title` : ce que c'est et où le lire) quand le diff complet en porte — les comptes de la ligne restent ceux du site ; « en lecture — promu avec Monstres » sous Skills de monstres, la onzième ligne, rangée sous Monstres ; A40) | Fichier committé (chasse fixe) | Nouvelles | Écarts | Mineures | Coquilles | Retirées | Committées | « rien à revoir » atténué … [Ouvrir]
     les comptes à droite, en chiffres tabulaires : nouveau en accent, écart et retirée en rouge, mineure et coquille atténuées, un zéro à 55 % ; une cible sans rien à revoir est atténuée (.ex-quiet) ; la ligne entière ouvre la cible
LA CIBLE (#ex-target, `#extractor/<cible>` ; la vue d'ensemble se cache)
.card.pad.ex-head  [← Extraction] Personnages · data/generated/characters.json · badges « 1 new » (edit) « 2 diff » (ko) « 3 minor » « 1 typo » (off) « 1 removed » (ko), ou « rien à revoir » (ok), ou la raison sans tables (warn) ; sur les monstres « +3 hors site » (off) en dernier, sur une cible en lecture « en lecture » (off) en premier … à droite .ex-acts : [Appliquer les retouches mineures (4)] (.btn.ghost, caché à zéro) [Confirmer l'extraction] (.btn.primary, caché sans rien à revoir, et ABSENT de Personnages et Monstres — `whole: false` servi par la cible, le serveur refuse `all` sur elles) — les deux ABSENTS d'une cible en lecture, quels que soient ses comptes
   p.hint : la règle de la cible — les monstres « comptés au périmètre du SITE… le reste part avec « Promouvoir » de la section Patch, qui garde les monstres que le jeu a retirés — pas de « Confirmer l'extraction »… » (et, s'il y en a, « « hors site » : 3 monstres que le diff porte en plus — à lire, sans fiche ni intégration. »), une cible en lecture « À lire seulement… Rien ne se confirme ici — le fichier part avec ses monstres : « Promouvoir » de la section Patch (…le trio à rétention), ou « Intégrer » d'un monstre… », les items « un par un, par sa ligne », Personnages « les vrais écarts s'intègrent entité par entité — « Fiche », puis « Intégrer » — ou partent avec la section Patch. Pas de « Confirmer l'extraction »… », les autres « les retouches mineures s'appliquent d'un geste ; les vrais écarts attendent « Confirmer l'extraction », tout ou rien par fichier »
   .ex-plan (bordé de rouge, caché) — le PLAN de « Confirmer l'extraction », en clair : « Écrire l'extraction fraîche ENTIÈRE dans data/generated/<fichier> : 1 entité nouvelle écrite, 3 entités modifiées (dont 2 mineures et 1 coquille) réécrites, 1 entité retirée SUPPRIMÉE — tout ou rien, puis un commit « chore(extractor): <cible> — extraction confirmee ». » [Écrire et committer] (.btn.danger) [Annuler]
.card.pad.ex-assets (bordé de vert, caché ; après un geste qui a stagé) — « Images mises en place » [✕] · « 2 produites, 1 refaite, 3 déjà là, 1 manquante. » · ul.ex-missing : `clé` — raison · p.hint « Elles attendent dans le staging (.assets-staging/) : « Committer » de la section Patch les pousse sur R2… » [Ouvrir Patch] (data-go)
.card.pad  .form : [Chercher 30ch « Début d'un mot du nom, ou la clé »] Statut [tout 12 | new 1 | diff 2 | minor 3 | typo 1 | removed 1] (.ex-seg, le segmenté de Gear reco recopié, le compte en petit dans chaque bouton)   « 12 entités à revoir » ; dès qu'un filtre ou la recherche joue : « 3 sur 12 entités » ; sur les monstres, un septième bouton [hors site 3] quand le diff en porte (A40) — une BASCULE, pas un statut : elle montre ces entités-là À LA PLACE, tous statuts confondus, les comptes des six autres et les badges restant ceux du site ; dessous « 3 entités hors site » (« 1 sur 3 entités hors site » en cherchant)
.card.ex-list — les entités en LIGNES, repliées, par pages de 100 : card-foot « 100 lignes montrées sur 312 » … [100 de plus]
   une ligne (.ex-line) : .ex-toggle (un bouton, aria-expanded) = badge du statut (58 px, centré : new = edit, diff et removed = ko, minor et typo = off) · nom · clé (chasse fixe, atténuée) … « 3 champs » (rien pour une nouvelle ou une disparue) · chevron ▶ (tourné quand déplié) ; pour un item, à droite [Intégrer] ou [Retirer] (.btn.ghost.sm, éteints pendant un geste) ; sur une cible à fiches (`sheet`), à droite [Fiche] (.btn.ghost.sm) ; une ligne HORS SITE (sous la bascule) n'a aucun geste, et son `title` dit pourquoi (« Hors périmètre du site : aucune page ne sert ce monstre — ni fiche, ni intégration ici… ») — elle se déplie comme les autres
.card.pad#ex-mode (la cible monster seule, F21) — .form : [Intégrer un mode ▾ (select, 30ch)] [Planifier] (.btn.ghost) · « Tous les monstres qui spawnent dans ce mode, et leurs adds… UN commit. » ; puis .ex-plan (rouge) : « Écrire n monstres du mode X dans monsters.json, monster-skills.json et encounters.json (les spawnés, puis leurs adds), re-dériver damage et solver, puis un commit « … ». » · .ex-mode-ids : `id` nom, les adds atténués et suffixés « (add) », quarante puis « … n de plus » · [Écrire et committer] (.btn.danger) [Annuler]
   tri du serveur : diff, new, removed, puis minor et typo ; à statut égal les plus touchées d'abord, puis par clé
   dépliée, .ex-diff (en retrait de 44 px, sous la ligne) : un .ex-group par racine (fond de page, bordé), titré en capitales « SKILLS › Fire Strike · second » (l'élément résolu en texte normal) ; dans le groupe, un .ex-field par feuille : son chemin sous le groupe en chasse fixe (« desc › en », « (entier) » pour l'élément même), puis
     un TEXTE : deux bandes l'une sous l'autre — « existant » (fond rouge à 6 %) et « extrait » (vert) —, les mots retirés surlignés rouge à 25 %, les ajoutés vert, le reste atténué ; la couleur d'une balise `<color=#…>` du jeu posée sur ses mots
     un ARBRE : deux colonnes côte à côte (.ex-trees, l'existant à gauche, l'extrait à droite ; l'une sous l'autre sous 800 px) — une ligne par clé, indentée de 14 px par profondeur (`--d`), la clé en chasse fixe, une branche en gras avec son compte « (2) », « (absent) » en italique pour un côté vide, un id résolu suivi de « — son libellé »
   .empty « Aucune entité ne correspond. » · « Pas de données du jeu : lancer un patch (pull) d'abord. »
LA FICHE (#ex-entity, `#extractor/<cible>/<clé>` sur une cible à fiches — perso, monstre, ee, weapon, amulet, talisman, set ; la cible se cache)
.card.pad.ex-head  [← Personnages] · .ex-face : le portrait du perso (`/api/sprite/CT_<id>`, 56 px arrondi), ou la vignette du monstre sur son fond de slot (`GD_Slot_Bg_*`) avec le badge BOSS, ou la tuile de l'équipement sur son cadre de rareté · .ex-id : le nom en strong (« Slime — The Blob ») · .ex-meta : `id` · badge off du type · icônes d'élément et de classe suivies de leur slug · race · étoiles · « chaîne start » / « IA attack » / « ★ 5/6 · AP · classes : … » / « EE de `id` · confiance 3 » · .ex-badges : « new — pas encore intégré » (edit), « 3 champs divergent » (ko), « absent de l'extraction fraîche » (warn), « à jour — le committé est l'extraction » (ok), ou la raison sans tables (warn) · .ex-links « Voir aussi : fiche perso » / « fiche perso › EE » / « câbler les chips » (data-go) … à droite [Intégrer] / [Ré-intégrer] (.btn.primary ; caché sans frais, et à jour pour un perso ou un monstre ; éteint tant qu'une date de sortie manque)
   p.hint : ce que le geste écrit, selon la cible — et, pour un monstre, « Figer une version et ré-épingler ses guides : le bloc « Versions ». »
   .ex-refuse (bordé de rouge, caché) : « Intégration refusée avant d'écrire — ce perso n'a de date de sortie d'aucune source… » · ul : `id` libellé · « Ajouter la clé à la main dans data/curated/character-release.json ("id": "AAAA-MM-JJ"), puis relire la fiche. »
   .ex-order (bordé d'ambre, caché ; F22) — un monstre qui a CHANGÉ et dont le figeage ré-épinglerait encore des guides : « Ce monstre a changé dans le jeu et des guides le désignent encore en live : figer d'abord l'état committé…, puis intégrer le nouveau. Chaque geste montre son plan et se confirme ; rien ne s'enchaîne tout seul. » [1. Figer l'état actuel] (.btn.primary) [2. Intégrer l'extraction] (.btn.ghost) — ils prennent la place de [Ré-intégrer], caché tant que l'ordre est à l'écran ; le premier ouvre le plan du bloc « Versions », le second le plan d'« Intégrer ». Changé sur le DISQUE et pas dans la revue (« Promouvoir » a écrit, rien n'est committé ; A35) : « Ce monstre a changé sur le disque — une promotion pas encore committée — et des guides le désignent encore en live : figer d'abord l'état committé…, puis committer la promotion dans Patch. Rien ne s'enchaîne tout seul. » [1. Figer l'état actuel] [2. Committer la promotion (Patch)] (.btn.ghost, data-go « patch » : un lien vers la section, pas un geste)
   .ex-plan (rouge, caché) — le PLAN d'« Intégrer » : « Écrire dans data/generated : » · ul.ex-iplan-files : les fichiers (characters.json, skills.json, …, « data/generated/damage/* et data/generated/solver/* (re-dérivés) », « les images…, stagées ») · « puis UN commit « chore(extractor): <cible> <nom> (<clé>) integre » » · [Écrire et committer] (.btn.danger) [Annuler]
.card#ex-entity-diff (caché sans écart) — card-head « Ce qui change » · « 3 champs » ; dessous le diff de la cible (.ex-diff, mêmes groupes, mêmes bandes et arbres)
.card.pad.ex-versions#ex-versions (un monstre seul, F22 ; entre l'écart et la fiche — le geste d'un boss ne se cherche pas sous ses skills) — .ex-ver-head : « VERSIONS » (capitales grises) · badge off du nombre d'archives · .lbl « 2 guides le désignent encore en live » / « aucun guide à ré-épingler » … [Figer et ré-épingler…] (.btn.ghost, caché pour un monstre pas encore committé)
   ul.ex-archives : `<id>@<n>` — date, source sha, jeu 1.4.14 — note · n skills · .ex-pinby « épinglée par joint-challenge/slime · 2026-08, special-request/blob · bossId » (chaque guide un lien data-go vers `guides/<cat>/<slug>/<version>`), ou badge warn « orpheline »
   p.hint : « Aucune version figée : les guides suivent le live. » (sans archive) · « « Figer et ré-épingler » fige l'état COMMITTÉ (HEAD), pas l'extraction fraîche, et montre d'abord son plan. Une archive ne se supprime pas ; dépingler une version se fait dans Guides, onglet Combat. » ; ou la raison sans plan : « Ce monstre n'est pas encore committé : rien à figer — l'intégrer d'abord. »
   .ex-plan (rouge, caché) — le PLAN, AVANT de figer : « Créer `400101@3` : l'état COMMITTÉ de Slime — HEAD `abc1234` du 2026-10-12, jeu 1.4.14 — figé dans `data/generated/monster-archive/400101@3.json`. Les guides touchés : » · .ex-fplan-body : un .ex-fgroup par sort (titre en gras + badge off du compte, puis ul.ex-ul) — « Guides ré-épinglés » (`guide` · `meta.bossId` : `400101` → `400101@3` ; `guide` · version 2026-10 (combat `jc-slime`) : `pinned` + `400101@3` ; vide : « Aucun guide à ré-épingler : l'archive naîtra orpheline. ») · « Laissés en live » (`guide` · version 2026-08 — le motif en français) · « En attente » (`guide` · combat `g` — guide plat, rien d'automatique : [ouvrir dans Guides] data-go) · « Re-datés (meta.updated) » ; un groupe vide ne se dessine pas, sauf le premier
      p.ex-warn (dans le plan, caché ; ambre — un AVERTISSEMENT, pas un refus, A35) : « Le disque diffère de HEAD pour ce monstre (`data/generated/monsters.json`) — l'archive figera l'état committé, `abc1234` du 2026-10-12, pas ce qui est sur le disque. C'est le flux voulu après « Promouvoir » : figer, puis committer la promotion. » — [Figer] reste actif
      .form : [Note de l'archive (facultative) 30ch « avant la refonte 1.11 »] · « Puis UN commit « chore(monsters): Slime (400101) fige en v3, 2 guides re-epingles » : l'archive, les meta.json et les config.json touchés, les meta.json re-datés. » · [Figer] (.btn.danger) [Annuler]
   .ex-freport (bordé de vert, caché ; après un figeage, tant que la fiche reste ouverte) — badge ok « figé » `400101@3` — 6 skills, le fichier · « Dépingler une version : dans Guides, onglet Combat. » · les mêmes .ex-fgroup, tels qu'ÉCRITS (« … · version 2026-10 épinglée »), plus « Non écrits » si le store a refusé un meta.json
#ex-sheet — deux colonnes de .card.pad.ex-sec (titre en capitales grises + badge off du compte ; `.ex-sec-wide` prend les deux ; une seule sous 1000 px) :
   PERSO : « Stats extraites » (.ex-grid de .ex-cell : abréviation au-dessus de la valeur « 100 – 1000 ») · « Tags détectés » (.ex-tag : `slug` · libellé · groupe · détail ; le rappel des règles de détection en hint) · « Skills » (wide : .ex-cols, deux .card.ex-skill par rangée — icône 36 px du sprite du jeu, nom, `id · type`, la description du jeu (`gameText`), les chips d'effets .ex-chip avec leur tuile .ex-fx) · « Statuts référencés » (chips : la tuile, le nom en lien vers `#effects/<id>`, badge off « caché du live » ; en hint « Cacher un statut du live se règle dans Éditeurs › Effets ») · « Costumes » (ul)
   MONSTRE : « Stats à la rencontre » (wide : [Rencontre ▾ « SSS · Lv 120 — Mode · Stage (palier SSS) »] (select, éteint à une seule option, le palier le plus haut d'office) · la grille (HP « × 3 barres ») · .ex-ctx : « Lv 120 · transcendance 2 » / « modificateurs du donjon : ATK +10 % · quirks de compte : RES −10 % » ou « valeurs du templet, interpolées » / « dégâts : 4 250 001 – 5 000 000 · barre du palier : 750 000 · PV du mode : … » / « Passifs du palier : » pastilles) · « Rencontres » (ul : mode · stage (zone) · Lv n · n barres ; « … n de plus » après vingt-cinq ; sinon « Jamais spawné directement — invoqué par : …, lié au kit de : … » ; « Invoque : … » — chaque monstre un lien vers sa fiche) · « Immunités » (chips, et « ⚠ sans entrée au glossaire des effets : 64 “Freeze” » en ambre) · « Skills » (wide, comme le perso ; un rage_enter porte « — à 70 % PV ») — les archives figées ont quitté ces cartes pour le bloc « Versions »
   ÉQUIPEMENT : « Main stats » (.ex-pill) · « Passif » / « Passif (base → +10) » (.ex-passive : icône 24 px, nom, « niv. 1 (s'ajoute) · 2 paliers », le texte au premier palier, « max : » au dernier ; .ex-variant « variante striker » `id` + ses mains + ses passifs ; les effets structurés en pastilles) · « Pièces (6★) » (.ex-piece : icône 40 px + slot) · « Bonus (base → enchanté) » (ul : base · 2P : … · 4P : …) · « Membres de la famille » (.ex-mono : les ids)
   .empty « Lecture… » / « Fiche illisible : … »
le bilan d'images (.ex-assets) vit au niveau de la section : il suit le dernier geste, d'une cible ou d'une fiche
```

Tout ce qui se lit vient du serveur. `GET /api/extractor` (`extractorOverview`)
rend les cibles de `TARGETS` (quatorze au 19/10, dont une en lecture) — l'ordre de l'admin, `EXTRACTOR_ENTITIES` —, chacune
avec les comptes de l'inbox (`bucketsOf`, mémoïsés ; les monstres au
périmètre du site), son fichier et le nombre d'entités committées ; sans
`.gamedata`, `tables: false` et la raison. `GET
/api/extractor/target?id=&status=&q=` (`extractorTarget`) lance la revue
(`reviewTarget`, `actionableDiff`, `reviewEntities`), nomme chaque entité
(le frais, puis le committé — un disparu n'a de nom que là), filtre par
statut et par la règle d'Effets sur le nom et la clé, trie comme la sidebar
de l'admin, et rend par entité son diff en arbre (`diffTree` de
`src/lib/admin/diff-tree.ts`, les ids de skills résolus par `diffLabels`) et
la signature `was` — les tables et le fichier committé.

Le hors-site et la cible en lecture (A40). Les comptes des monstres sont ceux
du site, et ils le restent — ce sont ceux de l'inbox et de la pastille. Le
serveur dit en plus ce que le diff COMPLET porte hors du périmètre
(`offSite`, sur la ligne de la vue d'ensemble comme sur la cible) : le
complément de ce qu'`actionableDiff` garde, sans relire `siteMonsterIds`. La
vue d'ensemble ne lance aucune revue pour cela : son compte sort du mémo de
l'inbox (`offSiteOf` d'`admin-inbox.ts`, la revue même de `bucketsOf`,
retenue sur l'empreinte de ses entrées — A50) ; zéro si l'extraction ne se
lit pas. `status=offsite` (la
bascule) rend ces entités À LA PLACE des autres, chacune marquée `offSite`,
`buckets` et `total` inchangés ; `q` y joue de même. « Skills de monstres »
(`monster-skill`, `monster-skills.json`) est une cible `readOnly` du registre
(`datagen/extractor/targets.ts`) : son `build` est `buildMonsterSkills()`,
le générateur de `build.ts`, mémoïsé sur les tables. Elle n'est pas une
entité de l'inbox — `EXTRACTOR_DEPS.targets` la range sous celle qu'elle suit
dans le registre, et aucune pastille ne la compte. Rien ne l'écrit d'ici :
`acceptTarget` et `acceptMinor` lèvent (`assertWritable` de `review.ts`), et
la porte des gestes de quick la refuse avant eux. Son fichier part avec ses
monstres — le trio à rétention de `promote.ts`, ou « Intégrer » d'un monstre.

La page relit la
cible à chaque filtre et 200 ms après la dernière frappe (seule la dernière
demande se dessine), déplie et replie sans rien redemander, et met la clé
dépliée dans l'adresse. Les gestes : `POST /api/extractor/accept`
(`acceptExtraction`, `mode: 'all' | 'minor'`, `was`) et `POST
/api/extractor/item` (`integrateItemAction`, `key`, `was`) — refusés AVANT
d'écrire sans tables ou si `was` a bougé (`stale`) ; puis `acceptTarget`,
`acceptMinor` ou `integrateItem` de l'admin, le bilan d'images au journal,
UN `commitPaths` du fichier (`chore(extractor): <cible> — extraction
confirmee`, `… — n retouches mineures`, `chore(extractor): item <nom>
(<clé>)`). Après un geste, la cible est relue (le disque fait foi) et le
bilan d'images posé dans sa carte. Un seul geste à la fois : les boutons
sont éteints pendant qu'il tourne. Rien ne se saisit : jamais `dirty`.
`sections.go('extractor/<cible>')` (le Tableau de bord) ouvre la section sur
cette cible, même déjà à l'écran ; `sections.go('extractor/<cible>/<clé>')`
(les liens « extraction » de la Fiche perso et de Monstres) ouvre la fiche.

La fiche (F21) vient de `GET /api/extractor/entity?target=&key=`
(`extractorEntity`) : le statut de revue de l'entité (`entityReview`) et
son diff en arbre, puis selon la cible — le perso frais (`extractedBundle`,
ses cartes par `characterKitCards` sous les règles seules, aux sprites bruts
du jeu, ses statuts référencés par le glossaire des effets, les dates de
sortie qui MANQUERAIENT, `missingReleaseDates` de
`src/lib/admin/release-check.ts`), le monstre (`extractedMonsterBundle`, le
committé en repli pour un disparu ; les stats par rencontre, les rencontres
plafonnées, les relations et l'enrage par `src/lib/admin/monster-sheet.ts` ;
ses cartes par `monsterKitCards` sans curation ; ses immunités ; ses
archives par `monsterArchiveOf`), l'équipement par famille lu du build
frais ENTIER (`gearSheet` de `src/lib/admin/gear-sheet.ts`, qui porte aussi
le pont cible ↔ kind d'intégration) —, le PLAN du geste (les fichiers, le
commit), les liens croisés et `was`. Une cible sans fiche (effet, armure,
item) répond 404 : la page ouvre alors la cible sur l'entité dépliée. Les
sprites : `GET /api/sprite/<nom>` (`spriteFile`, l'index de
`buildImageIndex` refait quand les tables bougent ; 404 sinon) — une
adresse `/api/sprite/…` est celle de quick, une adresse `/images/…` passe
sous `imgBase` (`srcAt`). « Intégrer » : `POST /api/extractor/integrate`
(`integrateEntity`, `target`, `key`, `was`) — la porte de F20, puis le refus
« date de sortie manquante » AVANT d'écrire (`missing`), puis
`integrateCharacter`, `integrateMonster` ou `integrateEquipment` du moteur
(`syncDerived` est DANS le perso et le monstre) et UN `commitPaths` des
fichiers du rapport plus ceux de `data/generated/damage` et `solver` tels
qu'ils sont sur le disque (`derivedFiles`) : `chore(extractor): <cible>
<nom> (<clé>) integre` — la clé de la FAMILLE pour l'équipement, quel que
soit le membre cliqué. Après le geste la fiche est relue, le bilan d'images
posé. « Intégrer un mode » : `GET /api/extractor/mode?mode=` (`planMode` :
les spawnés puis leurs adds, la règle d'`integrateMonsterMode` rejouée,
`was`) puis `POST /api/extractor/mode` (`integrateMode`, `chore(extractor):
mode <mode> — n monstres integres`) ; la liste des modes vient avec la cible
monster (`modes`).

Le versionnage (F22) est le bloc « Versions » de la fiche monstre. La page
lit ENSEMBLE la fiche et `GET /api/extractor/freeze?id=` (`freezePlan`) : la
clé à venir, HEAD (sha, date, version du jeu), le plan de `planRepin` rangé
par ce qui arrive à chaque guide (`edits`, `pins`, `kept` au motif traduit,
`pending`), les guides à re-dater, le message du commit, `dirty` et `was` —
la règle est `src/lib/admin/monster-freeze.ts` ; un monstre absent du
committé répond 404 et le bloc dit pourquoi. Les archives viennent de la
fiche, chacune avec `pinnedBy` (`pinIndex` : les `pinned` des `config.json`
de tous les guides, et les `bossId@n` d'un guide plat). Le plan ne s'ouvre
qu'au clic ; « Figer » poste `POST /api/extractor/freeze` (`freezeMonster`,
`id`, `label`, `was`) : le plan RECALCULÉ, le refus `stale` (`was` a bougé),
rien d'écrit ; sinon `versionMonster(id, { ref: 'HEAD', label })`,
`applyRepin`, le stamp des seuls guides touchés (`guidesToStamp`, la règle
de `guide-stamp.ts`), UN `commitPaths`. Un monstre qui diffère de HEAD
(`plan.dirty` : `monsters.json`, `monster-skills.json` ou `encounters.json`)
n'est PAS refusé (A35) : le plan l'avertit en ambre, le journal le dit avant
l'archive, et c'est HEAD qui est figé — l'état où « Promouvoir » laisse un
boss changé. Après le geste la fiche ET le plan sont relus : un refus laisse
le plan relu à l'écran, un succès le ferme et pose le rapport (`report`).
L'ordre « figer puis intégrer » (`.ex-order`) se décide sur les deux
lectures : `plan.guides > 0` — des guides que le figeage ré-épinglerait, pas
ceux qu'il laisserait — et `review === 'changed'` ou `plan.dirty` non vide
(le second pas est alors « Committer la promotion (Patch) », sauf si la revue
dit aussi « changed ») ; il
disparaît donc de lui-même une fois le monstre figé. Les tables du jeu ne
sont pas lues par le figeage, mais la fiche qui le porte, si.
`#extractor/monster/<id>/freeze` ouvre la fiche sur le plan (le banc de
captures ne clique pas) ; rien n'est posté.

Propres à l'onglet, dans `tabs/extractor.css` :
`.ex-end`, `.ex-badges`, `.ex-n`, `.ex-quiet`, `.ex-tlabel`, `.ex-scope`,
`.ex-head`, `.ex-who`, `.ex-id`, `.ex-meta`, `.ex-acts`, `.ex-plan`,
`.ex-assets`, `.ex-missing`, `.ex-seg`, `.ex-total`, `.ex-list`,
`.ex-rows`, `.ex-row`, `.ex-line`, `.ex-toggle`, `.ex-name`, `.ex-key`,
`.ex-fields`, `.ex-chev`, `.ex-diff`, `.ex-group`, `.ex-gtitle`,
`.ex-glabel`, `.ex-field`, `.ex-fname`, `.ex-side`, `.ex-text`, `.ex-w`,
`.ex-trees`, `.ex-tree`, `.ex-tl`, `.ex-tk`, `.ex-tv`, `.ex-tlabel-id`,
`.ex-tcount` ; et pour le mode et la fiche : `.ex-mode-hint`,
`.ex-mode-ids`, `.ex-mode-id`, `.ex-face`, `.ex-portrait`, `.ex-slot`,
`.ex-slot-icon`, `.ex-slot-gear`, `.ex-slot-badge`, `.ex-trait`,
`.ex-stars`, `.ex-links`, `.ex-link`, `.ex-refuse`, `.ex-iplan-files`,
`.ex-sec`, `.ex-sec-wide`, `.ex-sec-head`, `.ex-grid`, `.ex-cell`,
`.ex-cell-k`, `.ex-cell-v`, `.ex-ctx`, `.ex-pass`, `.ex-mstats`, `.ex-ul`,
`.ex-enc`, `.ex-enc-mode`, `.ex-warn`, `.ex-mono`, `.ex-tags`, `.ex-tag`,
`.ex-pills`, `.ex-pill`, `.ex-passives`, `.ex-passive`, `.ex-passive-head`,
`.ex-pico`, `.ex-variant`, `.ex-variant-head`, `.ex-pieces`, `.ex-piece`,
`.ex-cols`, `.ex-skill`, `.ex-skico`, `.ex-skid`, `.ex-body`, `.ex-desc`,
`.ex-chips`, `.ex-fxlist`, `.ex-chip`, `.ex-chn` — la tuile d'effet d'une
chip est celle de `pv.css` (`effectTile`, `.pv-fx`, 22 px), la feuille n'en
garde rien ; et pour le versionnage : `.ex-order`,
`.ex-versions`, `.ex-ver-head`, `.ex-archives`, `.ex-pinby`,
`.ex-fplan-body`, `.ex-fgroup`, `.ex-fgroup-head`, `.ex-freport`.

## Accueil — croquis

### Tableau de bord (1200 px, fait — B36)

Ce qui demande une action, lu ailleurs : il montre et renvoie, il ne fait
rien. Croquis du rendu :

```
.head  Tableau de bord — Ce qui demande une action. Rien ne se fait d'ici…        « au 2026-10-08 (UTC) » [Actualiser]
.h-grid — des .card sur deux colonnes au-dessus de 900 px, une en dessous ; chaque carte a sa hauteur
  .card « À faire »    card-head : titre · badge du compte (ko s'il y a du rouge, sinon warn) … « extraction, tags, assets »
     une ligne par item de l'inbox, dans SON ordre :  ● Character  1 new … [Ouvrir] (va à la section que l'item adresse, `tab`)
       ● = `.dot` de la teinte de l'item (danger, warn, muted) ; les tags morts d'un seul perso : « fiche du perso ↗ » (nouvel onglet) à la place du bouton ; un item que rien ne situe : pas de geste, son détail nomme les provenances
     .empty « Rien à faire. »
  .card « Dépôt »      card-head : titre · la branche en chasse fixe
     ● 7 commits à pousser  « Pousser », dans l'en-tête      (accent ; « rien à pousser » en vert ; « pas d'amont » atténué)
     ● 3 commits de retard sur origin  `git pull --rebase` d'abord, au terminal      (warn, seulement s'il y en a)
     ● 54135782  le sujet du dernier commit · il y a 31 minutes
     ● 10 fichiers modifiés  ou non suivis — un enregistrement ne committe que ses fichiers      (warn ; « aucun fichier modifié » en vert)
  .card « Jeu »
     ● site 1.11.404 · client 1.11.404  à jour      (ok ; warn « un patch attend : onglet Patch » quand le client est en avance — un bouton quand la section existe ; atténué sans client, ou client en retard)
     ● proposition d'extraction en attente  data/extracted/ : à revoir, puis promouvoir      (warn, seulement s'il y en a une)
  .card « Publication » — deux têtes dans la même carte
     card-head : « Bannières » · badges « 2 actives » · « 1 à venir » … [Ouvrir Bannières]
       ● vignette 24 px · nom … badge ok « 12 j restants » (« dernier jour » à zéro) ; à venir : ● accent … badge upcoming « dans 5 j »
       ● 2 à insérer · 1 à aligner  d'après la table du jeu      (warn)
       « Aucune bannière active ni à venir. » ; sans table du jeu, le message du serveur dessous, atténué
     card-head : « Codes promo » · badge « 8 actifs » … [Ouvrir Codes promo]
       ● OPLIVE09 (chasse fixe) … badge warn « expire dans 3 j » (« dernier jour » à zéro)
       « Aucun code n'expire sous 7 jours. »
un bloc que le serveur n'a pas pu lire : « Illisible : <raison> » en rouge DANS sa carte, les autres servis
```

Tout vient de `GET /api/dashboard` (`dashboardState` : cinq blocs
indépendants, chacun `null` avec sa raison dans `errors` quand sa lecture a
levé). La page le relit à chaque venue à l'écran (`open`), au clic sur
« Actualiser », et sur `quick:saved` si elle est montrée — jamais en boucle :
l'inbox de l'admin coûte deux secondes. Le compte de la carte « Dépôt » est
celui de l'en-tête, qu'elle remet à jour (`gitBar`). Les échéances se
comptent au jour UTC du serveur (`today`). Propres à l'onglet, dans
`tabs/dashboard.css` : `.h-row` (une ligne : pastille, `.h-label`,
`.h-detail`, ce qui la ferme poussé à droite), `.h-row.tint` (le libellé
prend la teinte de la pastille), les teintes `.dot.warn`, `.dot.danger`,
`.dot.info`, et `.h-note` (une phrase à la place des lignes).

### Patch (`wide`, fait — C10)

La chaîne des données à chaque patch du jeu : quatre gestes, chacun une
commande du dépôt lancée par le serveur (`patch.ts`), un seul travail à la
fois, et un cinquième à part, « Get news » (`pnpm getNews`). Croquis du rendu :

```
.head  Patch — La chaîne des données à chaque patch du jeu, étape par étape…
quatre .card empilées, dans l'ordre du flux ; chacune : card-head = « n · titre » · ce que fait le geste (.lbl) … son ÉTAT poussé à droite (.p-state : atténué, ok, warn, ko), puis .p-body = le geste
  .card « 1 · Rafraîchir depuis le jeu »      … « client 1.11.404 · site 1.11.402 — un patch attend » (warn ; sans écart, atténué ; « pas de client Steam · site … », `title` : l'Android reste possible)
     .form : Source [Steam | Android] (.p-seg, deux radios ; défaut = `DATAGEN_SOURCE`, sinon Steam) [☐ forcer] [☐ sans pull] [☑ collecter les images] [☑ notes de patch] [Lancer] [Get news] (.btn.warn, ambre) · « notes de patch seules (pnpm getNews) — committe posts.json / buff-events.json s’ils changent » (.lbl)
     .p-note.warn « une reprise attend (checkpoint du 08/10 14:30) : « Lancer » reprend où la chaîne a cassé, « forcer » repart de zéro. » — seulement s'il y en a un pour la source choisie
  .card « 2 · Revue de la promotion »         … « pas encore de dry-run » · « dry-run en cours… » · « dry-run réussi à 14:32 » (ok) · « dry-run en échec à 14:32 » (ko) · « dry-run à refaire : la proposition a pu changer » (warn)
     [Dry-run]
     .p-rev (absente avant un dry-run réussi ; A38) : la REVUE, lue de la sortie par le serveur (`promoteReview` de `patch.ts`)
        ul.p-files (cadre, une ligne par fichier DIFFÉRENT) : li.p-file = `monsters.json` (.mono.p-name, 26ch) · « +0 · ~3 · −0 » (.p-counts, chasse fixe ; `title` : la ligne de promote.ts, où sont les clés ajoutées et retirées ; en mots, `.said` : « nouveau fichier », « retenu, non promu ») · ce que la ligne dit de plus (.p-why, atténué : « 17 retenue(s), jamais supprimées », « reformatage seul », et pour monsters.json « dont 3 hors périmètre du site — aucune action dans Extraction ») … [voir] (.btn.ghost.sm, data-go « extractor/<cible> », poussé à droite — seulement quand Extraction a une cible pour ce fichier : rien pour encounters.json, damage/* ; monster-skills.json a la sienne depuis A40, en lecture)
           li.p-file.warn : un fichier RETENU, non promu — ses mots et sa raison en ambre (« réf(s) de perso non intégré : 2400015 »)
        p.p-note « 61 fichiers identiques. » (rien de différent : « Rien à promouvoir : la proposition est identique au validé (65 fichiers identiques). »)
        p.p-note.warn « Persos non intégrés, jamais promus — l'intégration se fait par entité, dans Extraction : 2400015 » · p.p-note.warn « Validés sans équivalent extrait, à trancher : old-table.json » — chacune seulement s'il y en a
        p.p-note « Dry-run : rien n'a été écrit. »
        sortie non reconnue (le bilan manque, ou n'annonce pas autant de fichiers qu'il en est lu) : une seule p.p-note.warn « Sortie du dry-run non reconnue : la lire ci-dessous. », la sortie brute dépliée
     details.p-raw (absent avant le premier dry-run) « Sortie brute du dry-run » : pre.p-out (32 vh au plus), la sortie du DERNIER dry-run, qui reste après la fin — dépliée tant qu'il court et quand il n'a pas rendu de revue (échec, sortie non reconnue), REPLIÉE dès que la revue est au-dessus, un clic la rouvre
  .card « 3 · Promouvoir »                    … « après un dry-run réussi » · « prêt : la revue est au-dessus » · « promue à 14:40 — reste à committer » (ok)
     [Promouvoir (--apply)]  « écrira 4 fichiers : game-version.json (~1), monster-skills.json (+2), monsters.json (~3), wallpapers.json (~2) » (.p-plan, à côté du bouton, et son `title`)  Les persos pas encore intégrés (Données › Extraction) ne partent pas, même ici (la garde de promote.ts).
     l'annonce est bâtie de la revue (A38) : les fichiers nouveaux et modifiés, leurs comptes non nuls (« (+1 ~2 −3) », « (nouveau) », « (reformatage seul) ») ; quatre nommés, puis « , … et 4 autres » — le `title` les dit tous ; « — 1 retenu, non promu » ; « n'écrira rien : la proposition est identique au validé ». Absente sans revue qui vaille (aucune, à refaire, promue, sortie non reconnue)
     éteint tant qu'un dry-run n'a pas réussi DANS CETTE PAGE ; pas de boîte de confirmation (le dry-run est la revue, la promotion se défait par git) ; un rafraîchissement lancé, une promotion faite ou ratée : la revue est à refaire (elle reste lisible, l'annonce se tait)
  .card « 4 · Committer les données »         … « 11 fichiers modifiés · 2 commits à pousser — « Pousser », dans l'en-tête » (warn s'il y a des fichiers ; « aucun fichier modifié » ; « dépôt illisible : … » en ko)
     .form : [Message 42ch, prérempli « chore(data): patch du 08/10 », borné à 200] [Version ▾ patch · minor · major] [Committer (pnpm commit)]
     .p-note « Le commit lance format, lint, typecheck et tests : compter dix minutes. Il embarque tout ce qui est modifié dans le dépôt (git add -A)… »
     éteint sans message ou sans fichier modifié (`title` : rien à committer)
.card « Console »  card-head : titre · son état (.lbl) … [Arrêter] (danger, pendant un travail seulement) [Copier] [Effacer]
   état : « au repos » · « en cours : dry-run de la promotion » · « 412 lignes » · « un travail tourne : commit des données — lancé avant, sa sortie n'est pas ici »
   pre.p-out#p-console (chasse fixe 12 px, fond de la page, 40 vh) : toute la sortie, ligne à ligne ; elle défile avec la sortie tant qu'on n'est pas remonté ; au-delà de 5 000 lignes seule la fin reste affichée, « Copier » rend tout
```

Pendant un travail : les cinq boutons et « Pousser » sont éteints (le 409
du serveur reste la vraie garde), celui du geste est `busy`, le journal de
l'en-tête montre la ligne en cours puis l'issue — une ligne quand ça passe,
les quinze dernières lignes de la sortie et le verdict quand ça casse.
« Arrêter » envoie SIGTERM au travail et à ce qu'il a lancé ; sa réponse
s'écrit dans la console (« — arrêt demandé : … »), le geste se clôt seul en
« arrêté ». L'état vient de `GET /api/patch/state` : relu à chaque venue à
l'écran et après chaque geste, et toutes les trois secondes tant qu'un
travail lancé AVANT (page rechargée, « Pousser » en cours) tient le verrou —
sa sortie, elle, n'est pas rejouée. Recharger la page pendant un geste lancé
d'ici demande confirmation (`dirty`). Propres à l'onglet, dans
`tabs/patch.css` : `.p-state`, `.p-body`, `.p-note`, `.p-seg` (le segmenté de
Discord, recopié faute de composant commun), `.p-out` (une sortie de
commande), `.p-rev` / `.p-files` / `.p-file` (la revue du dry-run, une ligne
par fichier ; étroit, la ligne se replie), `.p-raw` (sa sortie brute,
repliable), `.p-plan` (l'annonce de « Promouvoir »).

## Publication — croquis

### Bannières (1200 px, fait — B35)

Les fenêtres de recrutement de la home (`banner.json`), et ce que la table du
jeu en sait de plus. Croquis du rendu :

```
.head  Bannières — Les fenêtres de recrutement que montre la home. Rien ne s'écrit à la saisie…
.savebar   2 changements · 1 refus   [Annuler] [Enregistrer]   (la liste entière part : fichier, R2, commit)
.card « Dans le jeu »  card-head : titre · badge edit « 2 à insérer » · badge warn « 1 à aligner » … [Tout insérer] (absent sans rien d'insérable)
   une ligne par fenêtre (.b-win), les manquantes puis les dérives de fin :
     vignette 32 px · nom EN du roster · badge du type (pickup, seasonal, fes, « seasonal · sélection »…) · « 2026-10-20 → 2026-11-17 » · badge de statut … [Insérer]
     un perso hors du roster du site : son id, badge ko « hors roster », [Insérer] éteint
     vignette · nom · badge du type · « 2026-09-08 → fin curée 2026-10-05, jeu 2026-10-06 » … [Aligner sur le jeu]
   rien à proposer : « Les bannières du jeu sont toutes dans la liste. » ; sans table du jeu : le message du serveur, en texte atténué (pas en rouge)
   insérer et aligner sont des changements EN ATTENTE : la ligne quitte la carte et entre dans la liste, rien ne s'écrit avant « Enregistrer »
.card  card-head : « 52 bannières » · badges « 2 actives » · « 1 à venir » · « 1 brouillon » · « 49 expirées » … [☑ masquer les expirées] [＋ bannière]
   table, récent → ancien :  vignette 32 px + [nom affiché 30ch] | [début, date] | [fin, date] | statut | ✕
     statut : badge ok « active · 12 j restants » (« dernier jour » à zéro) · badge upcoming « à venir · dans 5 j » · badge expired « expirée » (ligne à 50 %) · badge warn « brouillon » (sans dates)
              puis badge edit « nouvelle » ou « modifiée », et badge ko « refusée » (`title` = le refus ; les champs de la ligne bordés de rouge)
     « masquer les expirées » est coché d'office ; une ligne expirée qui porte un changement ou un refus reste à l'écran
     « ＋ bannière » pose une ligne en tête : [Chercher un perso…] et sa liste de suggestions du roster (.picker + .results, à partir de deux lettres, ceux qui commencent par la saisie d'abord ; Entrée prend la première) ; le perso choisi, la ligne montre sa vignette et son nom prérempli, sans dates = brouillon
   .empty « Aucune bannière active ou à venir — 50 expirées masquées. »
```

Le diff vient du serveur (`/api/banners/state` : `missing`, `drift`), la page
n'y retire que ce que la liste en cours porte déjà. Le statut se lit au jour
UTC du serveur (`today`), la règle de la home. Une frappe ne redessine pas la
ligne (le champ garde le curseur) : son statut, le résumé, la carte du jeu et
la savebar suivent. La table ne défile en largeur que sous 760 px — au-dessus,
la liste de suggestions sort de la table au lieu d'y être rognée. La cellule
du ✕ est `td.b-del`, pas `td.actions` : `.actions` est une rangée flex, et une
cellule qui n'en est plus une décale son filet. Quitter l'onglet avec des
changements en attente demande confirmation (`canLeave`).

### Événements (`wide`, fait — F23)

Les événements communautaires du site (`events.json`, les pages `/event` et
`/event/<slug>`) : la liste, puis un événement ouvert dans la coquille des
Guides. Croquis du rendu :

```
.head  Événements — Les événements communautaires du site… Le statut se déduit des dates, en UTC, à l'heure du serveur… « Enregistrer » envoie la liste entière, la publie sur R2 — SANS déploiement — puis committe…
.savebar (commune à la liste et à l'événement ouvert)  badge edit « 1 événement modifié » · badge ko « 1 refus » | « aucune modification »   Aperçu [en|jp|kr|zh|fr|es] (événement ouvert seulement)   [Annuler] [Enregistrer]
LA LISTE (#ev-list) .card  card-head : « 3 événements » · badges « 1 en cours » · « 1 à venir » · « 1 brouillon » · lbl « statut à l'heure du serveur : 2026-10-12 13:00 UTC » … [＋ événement]
   table, l'ordre du FICHIER (pas de réordonnancement, c'est l'admin) :  cover 72×40 (`${imgBase}${cover}`) | titre EN en bouton (.ev-open) + slug en chasse fixe | famille (Tournoi, Concours, Communauté) | statut | « 2026-03-24 00:00 → 2026-05-05 00:00 » | [ouvrir sur le site ↗] ✕
     statut : badge upcoming « à venir » · active « en cours » · expired « terminé » (eventStatus à `now` du serveur) ; puis warn « brouillon » (jamais publié), off « teaser » (à venir sans « dévoiler avant le début »), edit « nouveau » / « modifié », ko « refusé » (`title` = les refus ; filet rouge à gauche)
     ✕ demande confirmation ; l'événement quitte la liste, rien ne s'écrit avant « Enregistrer » (qui retire alors sa page du site)
     « ＋ événement » : le squelette du SERVEUR (communautaire, brouillon, un paragraphe vide, du jour UTC 00:00 → 23:59), ouvert sur Méta, le curseur dans le slug
   .empty « Aucun événement. »
L'ÉVÉNEMENT OUVERT (#ev-event)
.card.pad.ev-head  [← Événements]  titre EN (16 px) / slug (chasse fixe) · badge off famille · ses badges de statut · « 2026-03-24 00:00 → 2026-05-05 00:00 UTC » … [ouvrir sur le site ↗] (s'il est sur le disque) [Supprimer] (danger, sm, confirmation)
.ev-tabs (`.tab` 32 px) : Méta · Jalons · Blocs — un point accent = modifié, rouge = refusé
#ev-panel, Méta : .ev-stack
   .card.pad.ko en tête quand un refus vise Méta (slug invalide ou en double, titre EN, dates)
   .card.pad  .form : [Slug 30ch chasse fixe] [Famille ▾] [☐ brouillon] [☐ dévoiler le contenu avant le début]
              Titre — le TEXTE (ci-dessous) sur une ligne · Résumé — le TEXTE, textarea
   .card.pad  .form : [Organisateur 30ch] [Cover (chemin R2) 42ch chasse fixe] ; dessous l'aperçu de la cover (480 px au plus) ; le hint dit que la source va dans data/editorial/events/ à la main
              .ev-when : « Début » [date] [heure] UTC · « 24/03/2026 01:00 à Paris » (calculée) ; « Fin » pareil
   .ev-foot [Traduire] · badge error (le refus du traducteur) · p.ev-ko (l'aperçu indisponible)
Jalons : .card  card-head « 4 jalons » · lbl (ce qu'est un jalon) … [＋ jalon]
   une bande par jalon (.ev-entry) : badge off « jalon 1 » · .ev-when [date] [heure] UTC · Paris … ↑ ↓ ✕ ; dessous le TEXTE du libellé, une ligne
   .empty « Aucun jalon : « ＋ jalon » pour en poser un. »   puis [Traduire]
Blocs : une .card.ev-block par bloc, dans l'ordre : card-head badge upcoming du genre (Paragraphe, Encart, Liste à puces…) · lbl « bloc 1 » … ↑ ↓ ✕
   .ev-body : le TEXTE du titre (une ligne, TOUJOURS là — sauf cta et image, qui n'en ont pas dans le modèle), puis selon le genre :
     prose, callout : le TEXTE (textarea) · list : une .ev-entry par puce (badge « puce 1 », ↑ ↓ ✕, le TEXTE) puis [＋ puce] · sections : par sous-section le sous-titre (ligne) et le texte, [＋ sous-section]
     timeline : « Rend les jalons de l'onglet Jalons — rien à saisir ici. » · cta : libellé (ligne), .form [URL 42ch], note (ligne) · videos : par vidéo .form [Plateforme ▾] [Identifiant 22ch] [Titre 30ch] [Auteur 22ch] ↑ ↓ ✕, puis « Mise en avant » (ligne), [＋ vidéo] · image : .form [Chemin R2 42ch] + aperçu, alt et légende (lignes)
   .empty « Aucun bloc : au moins un est requis. » · .ev-foot « ＋ bloc » [＋ Paragraphe] [＋ Liste à puces] … [＋ Image] (un bouton par genre du serveur)   puis [Traduire]
le TEXTE (.ev-text, celui des Guides) : lbl du champ · l'anglais (input ou textarea qui grandit) · .ev-pv l'aperçu sur le fond de la page (les segments de `noteHtml` et `pv.css`, ceux de la Fiche perso ; les liens `[x](url)` en lien accent) · p.ev-err le refus situé · details ▸ [Traductions (5)] badge warn « à retraduire » lbl « 1 / 5 » → .ev-trs cinq champs, trois par rangée, placeholder = l'anglais
le hash : `#events` la liste · `#events/<slug>` un événement (les deux formes que la page écrit) · `#events/<slug>/<onglet>` (meta, phases, blocks) l'ouvre sur ce sous-onglet, pour un lien ou le banc
```

Tout vient de `GET /api/events/state` (les événements dans l'ordre du fichier,
le statut de chacun et `now` — l'instant du serveur, jamais l'horloge du
navigateur —, `imgBase`, `siteBase`, les langues, les libellés des familles et
des genres, les genres, les plateformes, les squelettes d'un événement et d'un
bloc par genre). L'anglais porte la structure ; « Traduire » (`POST
/api/translate`) n'envoie que les textes de l'onglet dont l'anglais a bougé
(leurs langues sont alors toutes réécrites) ou à qui il manque une langue
(elle seule est posée) — les traductions à jour restent. L'aperçu rend `POST
/api/events/preview` (`previewInline`) dans la langue du segmenté, UNE requête
pour les textes de l'onglet, 400 ms après la dernière frappe. Une frappe ne
redessine pas le panneau : les badges, l'en-tête, les points, la savebar et
l'heure de Paris suivent. « Enregistrer » (`POST /api/events` : `list`, `was`)
— `stale` relit le disque tel quel ; un refus garde la saisie, situé sous son
champ (`issues` : événement, onglet, bloc, entrée) ; écrit, le disque est relu
et l'événement rouvert par son slug. Quitter l'onglet avec des changements en
attente demande confirmation (`canLeave`). Propres à l'onglet, dans
`tabs/events.css` : `.ev-open`, `.ev-head`, `.ev-tabs`, `.ev-stack`,
`.ev-block`, `.ev-entry`, `.ev-when`, `.ev-text`, `.ev-pv`, `.ev-trs`,
`.ev-seg` (le segmenté des Guides, recopié faute de composant commun).

### Journal du site (1200 px, fait — B37)

Le changelog du site (`changelog.json`, la page `/changelog` et la home) :
une entrée se pose par gabarit, se traduit, et se relit comme la page la
montrera. Croquis du rendu :

```
.head  Journal du site — Ce que la page /changelog et la home annoncent. Rien ne s'écrit à la saisie… Le site le lit au build…
.savebar   2 entrées modifiées · 1 refus   Aperçu [en|fr|es|jp|kr|zh]   [Annuler] [Enregistrer]   (le fichier entier part, puis un commit — pas de R2)
.card.pad « Nouvelle entrée »  [＋ Perso] [＋ Guide] [＋ Mise à jour] [＋ Page / outil] [＋ News] [＋ Correctif] [＋ Manuel]   (.btn.ghost.sm, un par gabarit du serveur)
   un gabarit sans champ (Page / outil, News, Correctif, Manuel) pose son entrée d'un clic
   Perso : .form — [Chercher un perso…] et ses suggestions du roster (.picker + .results, deux lettres, Entrée prend la première) ; le choix POSE l'entrée : titre dans les six langues, puce en anglais, slug en lien
   Guide, Mise à jour : .form — un champ par champ du gabarit, préremplis par le serveur ([Guide 30ch] [Mode ▾] [Mois 22ch « October 2026 »] [Slug du guide 30ch]) puis [Poser l'entrée] (Entrée aussi) ; un second clic sur le gabarit referme
   Guide (13/12) : [Catégorie ▾ « — choisir — », les catégories du site dans l'ordre de la landing] [Guide 30ch, recherche] [Slug du guide 30ch] — aucune catégorie d'office ; le champ Guide propose les guides du site (`catalog`, cachés compris) de la catégorie choisie (tous si aucune) ; vide, catégorie choisie, il ouvre la liste entière de la catégorie au focus ; une suggestion = le nom · le libellé de la catégorie · badge « caché » · le slug ; un choix pose nom, catégorie et slug ; changer de catégorie vide guide et slug et ouvre la liste ; le lien posé = `/guides/<catégorie>/<slug>`, la puce « Dimensional Singularity Strategy Guide vs <Guide>. » pour la Singularité, « New general guide: <Guide>. » pour les guides généraux, « New guide: <Guide>. » pour Other Guides, « New <Catégorie> guide for <Guide>. » sinon ; le chemin reste éditable dans l'entrée posée
   Mise à jour (B60) : le champ Guide est une recherche (.picker + .results) parmi les guides des trois modes que l'état sert (`guides` : Joint Challenge, Guild Raid, World Boss, cachés compris) — par début de mot du nom ou du slug ; une suggestion = le nom · le mode · badge « caché » · le slug (chasse fixe) ; un clic ou Entrée (la première) pose nom, mode et slug, le mois garde sa valeur, puis Entrée pose l'entrée ; une saisie libre reste possible
   l'entrée posée arrive en tête, dépliée, datée du jour ; un champ laissé vide reste ÉCRIT dedans ({guide}, {slug}) et l'enregistrement la refuse tant qu'il y est
.card  card-head : « 150 entrées » · badges « 1 brouillon » · « 2 programmées » … [Filtrer : titre, contenu, slug… 30ch] [Tous les types ▾]
   ul.j-list, récent → ancien — 40 lignes dessinées à la fois ; card-foot : « 40 entrées montrées sur 150 » … [Afficher plus (40)]
   une entrée PLIÉE = une ligne (un bouton, `aria-expanded`) :  ▸ 2026-10-06 (chasse fixe) · badge du type (la teinte de la carte du site) · titre anglais · chip « guide · /guides/… » (tronquée, `title` = la cible)
        puis badge warn « brouillon » ou upcoming « programmée » (date à venir), badge ko « refusée » (`title` = le refus, filet rouge à gauche), et à droite le point accent d'une entrée nouvelle ou modifiée
   DÉPLIÉE, sa fiche (.j-sheet) sous la ligne :
        .form  [Date] [Type ▾] [☐ brouillon] … [Supprimer] (danger, sm)
        Titre (en) [toute la largeur]
        ▸ [Titre — autres langues] « 5 / 5 »   (details, ouvert quand une langue est remplie : fr · es · jp · kr · zh, trois par rangée)
        Puces (en) — une par ligne ; **gras**   (UNE textarea : une ligne = une puce)
        [Traduire] · badge warn « à retraduire » (l'anglais a changé depuis la dernière traduction ; gardé après un rechargement) · badge error (le refus du traducteur)
        ▸ [Puces — autres langues] « 5 / 5 »   (details : cinq textarea)
        .form  [Lien ▾ : aucun · perso · guide · outil · page] [Slug du perso | Chemin, 42ch, chasse fixe — pour un perso, les suggestions du roster] [Image (chemin, facultatif…) 42ch]
        APERÇU  « ce que la page /changelog montrera » — sur le fond de la page : la carte du site (.j-card, 720 px au plus)
             vignette 56 px (l'image explicite, sinon le portrait du perso ou la carte du guide, sinon l'emoji du type) | badge du type · date dans la langue
             titre (16 px, gras) · les puces (pastilles pleines, le gras `**…**` rendu) · « View character → » en accent, puis sa cible en chasse fixe atténuée
   .empty « Aucune entrée ne correspond au filtre. »
le hash (une entrée pour un lien ou le banc ; la page ne l'écrit pas) : `#changelog/<n>` ouvre l'onglet sur la fiche de la n-ième entrée de la liste, à partir de 0 — la plus récente
```

Tout ce qui se lit vient de `GET /api/changelog/state` (les entrées dans
l'ordre du fichier, le jour UTC, le roster, les guides du gabarit « Mise à
jour » — nom sans « <Mode> Guide », mode, slug —, ceux du gabarit « Guide »
(`catalog` : titre anglais, catégorie, slug, caché), les gabarits et leurs champs
préremplis, les libellés des types et des sortes de lien — la page n'en
recopie aucun). Un gabarit se remplit AU SERVEUR (`GET /api/changelog/fill`,
`fillTemplate`) : la page n'a ni les noms du roster dans six langues ni la
règle. « Traduire » envoie le titre et les puces anglaises de l'entrée à
`POST /api/translate` — une puce = un texte, le nombre de puces d'une langue
suit l'anglais — et RÉÉCRIT les cinq langues, remplies ou non. L'aperçu rend
`POST /api/changelog/preview` (`previewChangelogEntry` : les fonctions de la
carte du site) dans la langue du groupe segmenté de la savebar, une pour
toutes les fiches : une requête à l'ouverture d'une fiche, puis UNE par entrée
400 ms après la dernière frappe, et une par fiche ouverte au changement de
langue ; pendant qu'elle court le rendu précédent reste, atténué (`.busy`) ;
un refus s'écrit en rouge dans le bloc. Une frappe ne redessine pas la fiche
(le champ garde le curseur) : sa ligne, ses badges, les comptes « n / 5 », la
savebar et l'aperçu suivent. Le filtre ne masque ni une fiche dépliée ni une
entrée pas encore enregistrée. Une entrée posée et laissée vide ne compte
pas, « Annuler » la retire. « Enregistrer » envoie la liste entière, récent →
ancien — une entrée intacte repart telle que le disque la porte, aucun diff
hors de ce qui a bougé — et l'état est relu. Quitter l'onglet avec des
changements en attente demande confirmation (`canLeave`). Propres à l'onglet,
dans `tabs/changelog.css` : `.j-line`, `.j-sheet`, `.j-more`, `.j-grid`,
`.j-badge` et ses teintes `.j-t-<type>` (les jetons `--cat-*-fg` du site,
recopiés sous les mêmes noms), `.j-chip`, `.j-seg` (le segmenté de Gear reco,
recopié faute de composant commun), `.j-card` (la carte de `/changelog`).

### Rapport mensuel (1200 px, fait — 17/12)

Les nouveautés du site, les guides mis à jour et le trafic, en un mail et un PDF :
quick n'envoie rien.

```
.head  Rapport mensuel — … ouvre le mail dans Thunderbird (ou copie-le), envoie-le, puis « Marquer comme envoyé ».
.card  card-head : Du [date] au [date] · « Dernier envoi : jusqu'au <date> », ou « Aucun envoi connu sur ce poste : choisis le début de la période. »
.card.pad  « Site traffic (last 30 days) » [Lire chez Cloudflare et faire le PDF] (ghost sm) : [Visites] [Pages vues] [Pages les plus vues…] [LCP P75] [☑ robots exclus] ; dessous d'où viennent les chiffres ; un champ vide est omis
   [☑ évolution sur les 30 jours d'avant] (cochée d'office, PDF seulement) [Télécharger le PDF] (ghost, sablier pendant l'impression) · une ligne : où en est le PDF
.card.pad  [Objet] [Copier l'objet] ; [Texte] (textarea, chasse fixe) ; rouge : « À retirer avant de copier : … » ; avis : les caractères hors ASCII
   [Ouvrir dans Thunderbird] (primary, éteint sans chiffres lus) [Copier le texte] (ghost) [Marquer comme envoyé] · badge warn « retouché à la main » [Refaire d'après les entrées]
.card  card-head : Entrées du mail et du PDF … « 6 gardées sur 8 »
   ul.mr-list, récent → ancien, UNE ligne par entrée, colonnes alignées (subgrid) : [☑] · badge de rubrique (New characters, New guides, Updated guides, Updated pages, Tools, News) · date · [texte, coupé par « … », entier en infobulle] · badge off « déjà envoyée » · chemin (un lien), ou « sans lien » ; sous 700 px, la case et le texte seuls
   .empty « Aucune nouveauté sur cette période. », ou « Choisis le début de la période, en haut. »
```

`GET /api/monthly-report/state` rend toutes les entrées publiées (ni brouillon,
ni date à venir) avec leur texte, leur rubrique et leur adresse, le jour UTC
et le dernier envoi ; la page filtre la période et compose le mail
(`ui/monthly-report.mjs`, pur, testé). Écartées d'office : `news`, `fix`, une
entrée déjà partie, une entrée qui porte un mot interdit. La période va du
dernier jour couvert, COMPRIS, à aujourd'hui. Toutes les puces d'une entrée sont
reprises. « Updated guides » : les entrées `update`, `feature` et `fix` qui visent un
guide, et une ligne par guide visible re-daté dans la période (`updated` de son
`meta.json`), titre anglais et lien. Un guide qu'une entrée gardée d'office annonce déjà
(son lien, un lien d'une puce, ou l'onglet Very Hard pour une série : les guides datés au plus tard de l'entrée) n'a pas
sa ligne ; il part avec elle dans « déjà envoyé ». La ponctuation est ramenée à l'ASCII (tirets longs, apostrophes
courbes), à la copie aussi. Un mot écarté des textes publics dans l'objet ou le
texte éteint les deux boutons de copie. Le
texte retouché à la main n'est plus réécrit par les entrées tant que
« Refaire » n'est pas cliqué. « Lire chez Cloudflare »
(`GET /api/monthly-report/traffic`, une lecture réelle, sur ce clic seulement)
remplit les champs, qui restent à retoucher ; éteint, avec les noms de ce qui
manque, sans les trois `CLOUDFLARE_*` de `.env.local`. Robots compris (l'API a
refusé de les exclure), la case se décoche et le mail ne dit plus « bots
excluded ». « Marquer comme envoyé » confirme, puis écrit la
FIN de la période (« au », pas le jour du clic) et les entrées gardées dans
`.quick/monthly-report.json` (local à chaque PC, hors de git) : ni commit, ni
envoi.

Le PDF (`POST /api/monthly-report/pdf`) se fait avec la lecture de Cloudflare et en
reprend les chiffres, jamais les champs retouchés, avec les entrées gardées. Retouché à
la main, le mail peut donc en différer : la page le dit. « Télécharger le PDF » et
« Ouvrir dans Thunderbird » ne servent que le PDF qui dit l'écran : une entrée, la
période ou la case de l'évolution changée depuis, ils le refont d'abord (`freshPdf`),
une impression à la fois, reprise si l'écran change pendant qu'elle tourne. Une
impression ratée laisse la page sans PDF, et la ligne en dit la raison.
Des pages A4 blanches (`report-html.ts`), deux d'ordinaire : bandeau du site,
trois chiffres clés, la courbe des visites par jour, les pages vues par langue,
pays et appareil, les pages les plus vues, les Web Vitals jugés, les nouveautés.
Une seule teinte de données, `#0284c7` (l'accent du site est trop pâle sur du
blanc). Imprimé par le navigateur installé, sans tête, dans
`.quick/reports/<AAAA-MM>.pdf`.

« Ouvrir dans Thunderbird » (`POST /api/monthly-report/mail`) ouvre une fenêtre
de rédaction sur le poste où quick tourne, PDF joint : elle se relit et s'envoie
à la main. Le destinataire vient de `QUICK_REPORT_TO` (`.env.local`).

Une clé `subject` posée à la main dans ce fichier remplace le début de
l'objet.

## Le picker de héros (`ui/hero-picker.mjs`, lot C11)

La modale où l'on choisit un perso — ou plusieurs —, PARTAGÉE : « Fiche
perso » l'ouvre (Gear reco, qui l'ouvrait aussi, y prend son perso depuis
B40), les synergies s'en servent en multi-choix. Et
autre chose qu'un héros, quand ce n'est qu'une question de contenu : le
sous-onglet Skills y choisit un EFFET du glossaire (B39), l'onglet Monstres
un MONSTRE, puis un effet à son tour (C12).
Elle n'est à aucun onglet : `openHeroPicker(opts)` la pose dans `<body>` au
premier appel (classes `hp-`, `ui/hero-picker.css`), aux mesures du picker de
pièces de Gear reco. Une section n'a donc rien à écrire dans son HTML.

```
openHeroPicker({ roster, imgBase, title, onPick, multi?, chosen?, opener?, filters?, tally?, seg?, pills?, match?, hint?, tile?, rows?, placeholder?, none? })
.hp-modal (voile, fixe)  >  .hp-panel (720 px, 720 px de haut au plus)
  .hp-head     titre en capitales · badge « 129 persos » (multi : « 2 choisis sur 129 » ; `tally` le remplace) … ✕
  .hp-top      la recherche (36 px, « Chercher un perso… ») ; dessous .hp-filters :
                 pastilles d'élément puis de classe (.hp-tog 36 px, `aria-pressed` ; celles que le roster porte, dans l'ordre du site ; aucune enfoncée = toutes)
                 `seg` : un groupe segmenté de plus, poussé à droite (« Tous · Buffs · Debuffs » du picker d'effets de Skills, qui passe aussi `tally` et `hint`)
  .hp-body     .hp-tiles — une tuile par perso, dans l'ordre du roster : la vignette de perso en 64 px (`heroTile`, B45) dans son anneau (.hp-ring, accent sur le choix), le nom dessous (.hp-n, 11 px)
                 en multi-choix, ✓ sur une tuile cochée : une pastille en haut à GAUCHE (.hp-cnt — le coin droit est à l'icône d'élément) ; `hint` : le `title` d'une tuile, son nom sinon
               .empty « Aucun perso ne correspond. »
  .hp-foot     en multi-choix seulement : les noms cochés, dans l'ordre des clics (« Aucun perso. ») … [Annuler] [Valider]
autre chose que des héros (le picker d'effets de Skills) :
  `tile(item)`  le contenu d'une tuile, dessiné par l'appelant, dans le bouton du picker — ni vignette ni anneau ; son CSS est à l'appelant, sous `.hp-modal`
  `rows`        .hp-tiles.rows : des tuiles en LIGNES (une icône, le nom à côté, 13 px), 200 px au moins, trois colonnes dans le panneau
  `placeholder` la recherche (« Chercher un effet… », aussi son `aria-label`) ; `none` : le vide (« Aucun effet ne correspond. »)
  un item sans `class` ni `element` : aucune pastille — l'appelant passe SES `filters`, ceux du module pourraient porter une classe enfoncée
  `pills`       des pastilles à LIBELLÉ (.hp-tog.txt, la largeur de leur mot), après celles d'élément et de classe : un groupe `{ label, options: [valeur, texte][], of(item), counted? }`, ou un TABLEAU de groupes montrés dans l'ordre (B47 : le mode de jeu puis le type du picker de Monstres)
                 dans un groupe plusieurs s'enfoncent (l'une OU l'autre), aucune = tout ; entre groupes, un item répond à CHACUN ; `of` rend une valeur, ou plusieurs (les modes d'un monstre) ; gardées par groupe, sous son libellé, dans `filters.pills`
                 `counted` : chaque pastille porte son compte (.hp-num, atténué, après son mot) — les items du roster qui ont sa valeur dans le `seg` courant ; il suit le `seg`, ni la recherche ni les autres pastilles ; un groupe long se replie sur plusieurs lignes
  `match(item, q)` ce qui répond à la recherche, à la place de « le nom contient la saisie » — `q` : la saisie en minuscules, sans blancs autour (le début d'un mot du nom, ou de l'id, pour un monstre)
```

Choix unique : la tuile cliquée part à `onPick(id)` et la modale se ferme —
sauf si `onPick` rend `false` (des changements en attente, l'abandon refusé).
Multi-choix : un clic coche ou décoche, « Valider » rend `onPick(ids)`. La
recherche repart vide à chaque ouverture ; les filtres restent là où
l'appelant les garde (`filters`, cf. `heroFilters()`), sinon dans le module.
Clavier : Entrée dans la recherche prend la première tuile (choix unique) ou
valide (multi-choix, Ctrl + Entrée aussi) ; Entrée ou Espace sur une tuile la
choisit ; Échap, la croix et le voile ferment sans rien poser ; Tab reste dans
le panneau ; à la fermeture le focus revient à `opener()`.

## Éditeurs — croquis

### Fiche perso (`wide`, coquille et sous-onglet Fiche — C11 ; Pros / Cons et Synergies — B42 ; Skills — B39 ; EE — B43 ; Gear reco — B40 ; l'arrivée sur le récap — B46)

Ce que le wiki sait d'UN perso, en sous-onglets comme sur sa fiche du site :
l'éditeur « Character » de l'admin, son onglet « Skills (buff/debuff) », ses
outils Pro / Con et Synergy, l'éditeur de son EE, et ses recos de gear. Croquis
du rendu :

```
.head  Fiche perso — Ce que le wiki sait d'un perso, par sous-onglets. Rien ne s'écrit à la saisie… Les rangs et le rôle se règlent aussi dans la grille Rangs.
.card.pad.c-char  l'en-tête de perso : [← Récap] (.btn.ghost.sm) · sa vignette en 56 px (`heroTile`, B45), nom, élément · classe · sous-classe (son icône) · ★★★ · badge off « chaîne join » ; à droite [Changer de perso] (le picker de héros)
   sans perso : « Aucun perso choisi. », [Choisir un perso] — le picker ne s'ouvre QU'À ce bouton — et, dans `#c-panel`, le récap de la curation (l'arrivée, B46)
   [← Récap] ferme la fiche (`#character`) et relit le récap ; des changements en attente : sur confirmation, celle de [Changer de perso]
#c-panel — l'arrivée, sans perso : .card.c-recap, le récap de la curation
  card-head : « Curation — 129 persos » · .lbl « Par champ : ce qui est fait, puis les persos à qui il manque — un clic en ouvre un là où le champ se règle. »
  .c-cov-row, une par champ (grille : libellé 200 px | compte | manquants ; sous 700 px les manquants passent dessous) :
     le libellé (gras) · le compte en badge « 48 / 129 » (off ; ok — vert — quand rien ne manque : la charte n'a pas de barre de progression)
     .c-cov-miss : les persos à qui le champ manque, par nom — la vignette de perso en 32 px (`heroTile`), chacune un bouton (.c-cov-hero, `title` = le nom) ; « complet » (.lbl) quand il n'y en a pas
        au-delà de 24 : [… et 57 autres] (.btn.ghost.sm) déplie le reste, et le champ reste déplié d'une venue à l'autre
     un clic sur une vignette ouvre le perso LÀ OÙ LE CHAMP SE RÈGLE : sa fiche sur le sous-onglet (`#character/<id>/<sous-onglet>`), ou une autre section (`#names/<id>`, `#extractor/character/<id>`)
  les champs : Pros / Cons (`pros-cons`) · Synergies (`synergies`) · Priorité de skills, Tags, Rang PvE, Rang PvP (`fiche` ; le PvP compté parmi les persos qu'il admet, base 3★ — `title` du libellé « parmi les persos de base 3★ (règle du site : pas de rang PvP pour un 1★ ou 2★ natif) ») · Gear reco (`gear`) · EE (`ee`, compté parmi les persos qui en ont un) · Nom court (Noms) · Date de sortie (Extraction, en lecture ; ne manque qu'au perso sans date d'AUCUNE source, `title` du libellé « curée ou dérivée des notes de MAJ ») · Vidéos (`fiche`)
.savebar   2 changements · 1 refus · 1 erreur · « Priorité de skills · Skill 2 : entre 1 et 3, ou vide »   Aperçu [en|fr|es|jp|kr|zh]   [Annuler] [Enregistrer]   (UNE barre pour tous les sous-onglets, sauf les builds de Gear reco, qui ont la leur ; absente sans perso)
   « Aperçu » (.c-pv-lang, le groupe segmenté .c-seg — celui de Gear reco) : la langue de l'aperçu des textes, `en` d'office, UNE pour toute la fiche ; absent du sous-onglet Fiche, qui n'a pas de texte
.c-tabs (role tablist — la rangée des onglets de builds de Gear reco, `.tab` en 32 px)  [Fiche ●] [Pros / Cons ●] [Synergies] [Skills] [EE] [Gear reco]
   un point accent = des changements pas encore enregistrés DANS ce sous-onglet (pour Gear reco, ses builds en attente), rouge = un refus ou une erreur
   [EE] est ÉTEINT (`disabled`, `title` « pas d'EE ») pour un perso sans équipement exclusif : le clavier le saute, `…/ee` vaut `fiche`
   clavier : ← → (les bouts se rejoignent), Début, Fin ; `tabindex` 0 sur l'actif, -1 ailleurs
   Gear reco n'est pas dessiné dans `#c-panel` : il a son hôte, `#c-gear`, à côté (croquis plus bas) — y revenir retrouve ses builds en attente
#c-panel (le `tabpanel`) — Fiche : .c-cols, deux colonnes de .card (une seule sous 1000 px)
  .card « Rangs »   card-head : titre · badge edit « modifié » · badge ko « refusé »
     .form : [Rang PvE ▾] [Rang PvP ▾] [Rôle ▾] — la cellule de Rangs : l'icône du rang dans le cadre, bord et fond accent quand modifiée, bord danger quand refusée, son refus dessous en rouge
     PAR TRANSCENDANCE  table : [palier ▾] | [rang ▾] | [rôle ▾] | ✕ — une ligne par palier qui porte une valeur ; le menu du palier propose le sien et ceux qui sont libres, en changer emmène rang et rôle
        [＋ palier] (.btn.ghost.sm : le premier palier libre ; éteint quand les quatre sont là) · « Vide = palier non noté : il hérite… » · un palier hérité hors des pleins est DIT, pas édité
        sans palier : « Aucun palier : le rang et le rôle valent à toute transcendance. »
  .card « Kit »     card-head : titre · badges
     PRIORITÉ DE SKILLS  .form : [Skill 1] [Skill 2] [Ultimate] (nombre, 1 à 3) « 1 à 3 ; vide = non renseigné. » — une valeur hors de 1 à 3 : champ rouge, l'erreur dessous, rien n'est envoyé
     TAGS  les tags humains en cases (.check : free) ; dessous « déduits des données » puis les tags du jeu en .badge.off (lecture)
  .card « Vidéos » (pleine largeur ; B48 : éditable)  card-head : titre · badge edit « modifié » · badge ko « refusé » · badge off du compte
     .c-videos, une ligne par vidéo : miniature 120 × 68 (YouTube seul) · titre · badge off de la plateforme (« twitch », « bilibili » — rien pour YouTube) · auteur · date · ✕ (.btn.icon, au bout) ; filet accent à gauche d'une vidéo AJOUTÉE ; « aucune vidéo » ; le refus du serveur dessous, en rouge
     AJOUTER UNE VIDÉO  le formulaire partagé (`video-add.js`, plus haut), sans libellé : la vidéo se pose en fin de liste
     chaque vidéo ajoutée ou retirée compte pour un changement dans la savebar ; la liste part ENTIÈRE, dans l'ordre de la page (`curated.videos`), contrôlée contre `was` comme les autres champs
#c-panel — Pros / Cons (F24) : .c-cols, UNE .card par colonne, côte à côte (une seule sous 1000 px)
  .card « Pros » | .card « Cons »   card-head : titre · badge off (le compte de lignes) · badge edit « modifié » · badge ko « refusé » · .lbl « une ligne par pro ; dans chaque langue, la ligne i traduit le pro i » (le contrat)
     .c-view  LE RENDU DU SITE (`ProsConsSection`), sur le fond de la page : une ligne (.c-vl) par rang = la puce du composant (.c-sign : `+` émeraude pour les pros, `−` rouge pour les cons) puis l'aperçu de la ligne (.c-pv, 13 px, première lettre en capitale) dans la langue de la savebar — les segments que le site rendra (icône + libellé dans la couleur du site, un effet sur sa tuile noire teintée, un item sur son cadre), un tag inconnu en ROUGE ; le texte BRUT tant que l'aperçu n'est pas arrivé ; atténué pendant que la requête court ; filet accent à gauche pour un rang modifié, rouge pour un rang refusé ; « Aucun pro. » / « Aucun con. »
     [textarea EN, une ligne = un pro, qui grandit avec ses lignes — les lignes vides ignorées, pas de numérotation]   (bord danger quand un rang est refusé)
     .c-shift  en ambre, quand l'anglais a bougé : ce que l'enregistrement fera des traductions — « 1 ligne nouvelle sans traduction, 2 traductions orphelines retranchées » (A47) ; vide, rien
     .c-err  les refus de la colonne : ceux de la page (« Cons · fr : 3 lignes, l'anglais en a 2 »), puis ceux du serveur par rang (« Pro 3 : tag inconnu … »)
     <details> [Traductions (5)] · badge warn « à retraduire » (une ligne nouvelle a pris la place d'une ligne traduite) · « 3 / 5 » (les langues traduites à chaque rang)   — replié ; déplié : cinq textarea fr · es · jp · kr · zh, trois par rangée (une seule dans `.c-cols` sous 1300 px), chacune UNE LIGNE PAR RANG, placeholder = l'anglais ligne à ligne ; dessous (.c-tc) ses rangs écrits « 4 / 5 » et, en ambre, « 6 lignes, l'anglais en a 5 » quand elle en a trop
     une traduction qui a MOINS de lignes que l'anglais laisse les rangs manquants vides (« pas traduit », à traduire) ; PLUS de lignes, tapées en trop : une erreur de la page (savebar « 1 erreur », carte cerclée, point rouge), rien ne part tant qu'elle reste
     réordonner, insérer, effacer = le faire dans l'anglais ; les traductions SUIVENT LEUR LIGNE (A47), dans les textarea des langues aussi — une ligne retouchée est nouvelle, sans traduction
  sous les deux cartes : [Traduire] (.btn.ghost, `title` : les lignes périmées ou pas encore traduites, il ÉCRASE leurs traductions) · badge error (son refus) · le refus du champ entier (`stale`, forme)
#c-panel — Synergies : .c-syn, une pile de .card.c-group, une par groupe
  .card   card-head : « Groupe 1 » · badge edit « modifié » · badge ko « refusé » … ✕ à droite (retire le groupe)
     .c-heroes : des tuiles (.c-hero : la vignette de perso en 44 px et le nom dessous — `heroTile` avec `name`, B45 —, ✕ au coin) puis [＋ héros] (.btn.ghost.sm — le picker de héros en `multi`, les héros du groupe cochés, le perso de la fiche exclu)
     la raison : le TEXTE d'une ligne, comme un pro
  sous la pile : [＋ groupe] [Traduire] · badge error · le refus du champ ; « Aucune synergie. »
#c-panel — Skills : .c-cols, une .card.c-skill par carte de skill, deux par rangée (une seule sous 1000 px) — mains, passifs, chaîne, duo
  .card   card-head : icône du skill 36 px (le duo n'en a pas) · nom · id · type (chasse fixe) · badge edit « modifié » · badge ko « refusé »
     .c-desc   la description telle que le jeu l'écrit, en anglais : ses couleurs, ses sauts de ligne (`gameText` de `gear-view.mjs`)
     .c-chips  les chips d'effets, puis [＋ effet] (.btn.ghost.sm)
        une chip = la `.chip` de la charte : tuile de l'effet 22 px (.pv-fx de `pv.css` : fond noir, l'icône en masque teinté buff ou debuff ; cadre vide sans icône) · nom · ✕ (`title` de la chip = sa ref)
        ✕ sur une chip du kit la MASQUE : pointillés, atténuée, nom barré, et [rétablir] à la place de ✕
        un effet AJOUTÉ : badge edit « ajoutée », son ✕ le retire
        bord accent (.dirty) : la chip n'est pas dans l'état que le disque porte
     .c-err    le refus de la carte, en rouge
  [＋ effet] ouvre le picker partagé sur le catalogue des effets : « Ajouter un effet — <skill> », la recherche sur le nom, [Tous | Buffs | Debuffs], des tuiles en lignes (tuile 28 px + nom) ; les homonymes sont départagés (« Barrier (buff) », « Barrier (irremovable, buff) ») ; un effet déjà ajouté à la carte n'est plus proposé
  sous les cartes : le refus du champ entier (cartes illisibles au serveur) ; .empty « Kit illisible : … » / « Aucune carte de skill. »
  puis, EN LECTURE (F31 — aucun bouton, hors savebar) : .card.c-wide « Bursts » (une colonne .c-burst par burst : « Burst n · <coût> AP », .c-desc, ses chips sans ✕) et .card.c-wide « Transcendance » (table : palier · « +x % ATK · +y % DEF · +z % HP » cumulés · lignes du passif) ; absentes sans burst, sans palier ; sur la carte burstable, une chip que seuls ses bursts apportent porte le badge off « via burst 1, 2 »
#c-panel — EE : .c-cols — l'en-tête en pleine largeur, puis Rangs | Passifs côte à côte, puis Chips en pleine largeur (une colonne sous 1000 px)
  .card.pad.c-ee  l'en-tête : la tuile d'item 56 px (`itemTile` de `gear-view.mjs` — cadre de rareté, icône, étoiles) · le nom dans la couleur du grade · « porté aussi par <perso> » en .lbl quand le site montre un second porteur
  .card « Rangs »    card-head : titre · badge edit « modifié » · badge ko « refusé »
     .form : [Au déblocage ▾] [À +10 ▾] — la cellule de Rangs (`eeRank`, `eeRank10`), sur l'échelle des EE (S à D) plus vide ; son refus dessous
     « Les colonnes « EE base » et « EE +10 » de la grille Rangs. » (.lbl)
  .card « Passifs »  card-head : titre · « en lecture »
     par passif : badge off « Déblocage » / « +10 » · son nom · son texte tel que le jeu l'écrit (.c-desc)
  .card « Chips » (pleine largeur)   card-head : titre · badges
     .c-chips  la rangée d'une carte de Skills : les chips que les passifs posent (✕ masque → pointillés, [rétablir]), les effets ajoutés (badge « ajoutée », ✕ retire), [＋ effet] (le picker d'effets de Skills, « Ajouter un effet — <EE> ») ; « aucune chip » quand il n'y en a pas
     .c-err    le refus des chips, en rouge
     .c-memo   l'aide-mémoire : une ligne .lbl par chip VISIBLE et par ajout que le jeu décrit — tuile de l'effet · nom en gras — sa description
.card.ko (une carte qui porte un refus ou une erreur) : bord danger
le hash : `#character/<id>/<sous-onglet>` (`fiche` · `pros-cons` · `synergies` · `skills` · `ee` · `gear` ; `#character/<id>` = `fiche`, un sous-onglet inconnu aussi, et `ee` pour un perso sans EE) — la page l'écrit au choix du perso et du sous-onglet : recharger y revient
   `#character/<id>/skills/picker/<n>` ouvre en plus le picker d'effets de la n-ième carte (à partir de 1) — pour le banc, la page ne l'écrit pas
```

Le récap de l'arrivée vient de `GET /api/character/coverage`
(`characterCoverage` : `{ total, fields: [{ key, label, sub, hint?, done, missing }] }`,
gardé au serveur tant qu'aucun des cinq curés lus ni les dates de sortie
générées n'ont bougé), RELU à chaque venue sans perso — un enregistrement
vient peut-être de bouger les comptes ; le dernier lu reste à l'écran pendant
la lecture.
Le roster vient de `GET /api/character/roster`, lu UNE fois pour la page
(`readHeroRoster()` de `lib.js`, partagé avec les vignettes) ; la fiche d'un
perso de `GET /api/character/state?id=` (`characterSheetState` : sa ligne, sa
chaîne, ses tags dérivés, son entrée curée entière, ses rangs et les listes de
leurs menus, les tags humains, ses vidéos — la page n'en recopie aucun), relue
à chaque venue sur l'onglet quand rien n'est en attente (un rang a pu changer
dans Rangs). Les rangs sont des CELLULES, celles de Rangs : même forme
envoyée, même refus par cellule. « Enregistrer » envoie toute la fiche à
`POST /api/character` (`saveCharacterSheet`) — les cellules modifiées, les
champs hors rangs qui ont bougé (chacun entier), et l'entrée que la page
avait chargée (`was`) — pour UN commit `chore(characters): <perso>`, puis
relit le disque. Une cellule enregistrée ou refusée n'est plus « modifiée » :
la refusée montre la valeur du disque, cerclée, son refus dessous. Un champ
hors rangs refusé garde sa saisie — sauf si c'est le disque qui avait changé
sous lui (`stale`, rien n'est alors écrit) : il montre le disque. Une frappe
ne redessine pas la carte (le champ garde le curseur) : ses badges, le point
du sous-onglet et la savebar suivent ; seule la table des paliers est
redessinée, quand un palier est ajouté, retiré ou déplacé. « Annuler » relit
le disque. Changer de perso ou quitter l'onglet avec des changements en
attente demande confirmation (`canLeave`).

Pros / Cons et Synergies (B42) sont des TEXTES À TAGS INLINE (`{B/…}`,
`{SK/Aer|S3}`…), sur le modèle de la Note de Gear reco : l'anglais se saisit,
« Traduire » génère les autres langues, à relire. Une ligne compte dans la
savebar dès qu'elle diffère du disque — ajoutée (vide, elle ne compte pas et
ne part pas), modifiée, retirée ; chaque liste part ENTIÈRE (`curated.prosCons`
avec ses deux listes, `curated.synergies`), les langues d'un texte dans
l'ordre où le fichier les portait. L'aperçu : UNE requête pour toutes les
lignes du sous-onglet montré (`POST /api/character/preview` →
`renderInlineBatch`, l'aperçu de l'admin), 400 ms après la dernière frappe,
dans la langue de la savebar — une langue qu'une ligne ne porte pas se replie
sur l'anglais, comme au rendu ; les segments sont rendus par `noteHtml` de
`gear-view.mjs`, COMME LE SITE (`InlinePreview.tsx`), famille par famille :
une icône (18 px) et son libellé dans la classe de couleur du site, à 2 px
(`InlineIcon`) ; un effet sur LA TUILE du site (`effectTile`, `.pv-fx` — fond
noir arrondi, l'icône en masque de luminance teinté de sa nature sur trois
couches, `--buff-tint` / `--debuff-tint` ; une icône « Interruption » garde
ses couleurs), son nom souligné ; un item sur le cadre de son grade
(`SLOT_FRAME`, `singularity` compris), une stat avec son icône, à 4 px
(`.pv-seg.wide`). Le tooltip du site passe en `title` — « nom — description »,
sans les balises de couleur du jeu, et rien sans description — et ses liens ne
sont pas posés. Les règles sont dans UNE feuille, `ui/pv.css`, liée par
`index.html` avant les onglets : les jetons du site qui manquent à `quick.css`
(`--buff`, `--debuff`, `--buff-tint`, `--debuff-tint`, `--stat`,
`--highlight`, `--equipment`, recopiés de `globals.css`), ses classes de
couleur (`text-buff`, `text-item-legendary`, `text-earth`…), les segments
(`.pv-*`) et la tuile — pour la fiche, la note d'un build de Gear reco, Guides
et Événements, qui n'en gardent que leur conteneur.
`effectTile(env, icon, isDebuff, px)` est aussi la tuile des chips d'effets
de la fiche (22 px, 28
dans le picker), de Monstres (22 et 28 px), d'Extraction (22 px) et de l'onglet Effets (28 et 48 px) : le module pose le côté
quand ce n'est pas les 18 px d'un texte. « à retraduire » : l'anglais a bougé depuis le chargement (ou
depuis le dernier « Traduire ») et des traductions sont en place ; enregistré
sans traduire, le badge reste après un rechargement (`late` de l'état,
`ui/late.mjs`). « Traduire »
envoie les textes anglais du sous-onglet à `POST /api/translate` et ÉCRASE les
cinq autres langues, l'anglais fait foi ; ce qu'il vient de traduire se
déplie ; un refus (pas de clé, le moteur) va au journal et à côté du bouton,
rien ne bouge. À l'enregistrement le serveur CONTRÔLE avant d'écrire, comme
les notes de Gear reco : chaque tag de chaque langue par la résolution du
site (`checkText`), l'anglais présent, la parité des balises d'un texte écrit
dans toutes les langues, les héros d'une synergie dans le roster, pas de
groupe sans héros. Un écart est un refus SITUÉ (`list`, `index` dans la liste
envoyée) : la ligne garde sa saisie, son message dessous, sa carte cerclée,
le point rouge sur son sous-onglet — y retoucher le lève. `refs` de l'état
(`buildInlineRefs`, les listes de saisie assistée de l'admin) est servi, pas
encore lu par la page : ce n'est PAS le contrôle (à apparence égale elle ne
garde qu'une clé d'effet).

Pros / Cons a changé de forme avec F24 (revue de Sevih du 12/10 : « plutôt
que d'avoir 1 section par pro, 1 section avec tous les pros en texte et le
rendu ») : le MODÈLE et le serveur ne bougent pas — deux listes de textes
localisés, dans l'ordre du fichier —, mais une colonne est UNE carte : le
rendu du site en tête (`ProsConsSection`, la puce `+` émeraude ou `−` rouge
par rang, l'aperçu de la ligne dans la langue de la savebar, le texte brut
tant qu'il n'est pas arrivé, redessiné à chaque frappe de l'anglais), puis UN
texte anglais, une ligne par pro (les lignes vides ignorées, pas de
numérotation), puis les traductions repliées, une textarea par langue, elle
aussi une ligne par rang. LE RANG EST L'IDENTITÉ d'une ligne : la ligne i de
chaque langue traduit le pro i (dit dans l'en-tête de la carte), un pro se
compare au disque par son rang (la savebar compte les rangs qui diffèrent,
un rang que le disque porte et que la page n'a plus compris), un refus du
serveur se pose sur son rang (rouge dans le rendu, « Pro 3 : … » sous le
texte, `pros:<rang>`). Une traduction qui a MOINS de lignes que l'anglais
laisse les rangs manquants vides — « pas traduit », « 4 / 5 » dessous ; PLUS
de lignes, c'est une erreur de la page (« 6 lignes, l'anglais en a 5 » en
ambre sous la textarea et sous la carte, « 1 erreur » dans la savebar, point
rouge) : rien ne part tant qu'elle reste, et la page ne retranche rien
d'elle-même — pendant un réordonnement par couper-coller l'anglais passe
par moins de lignes, retrancher les traductions à ce moment les perdrait.
Les traductions SUIVENT LEUR LIGNE (A47) : chaque rang retient l'anglais que
ses traductions traduisent (celui du disque, ou du dernier « Traduire »), et
une ligne anglaise identique à cet anglais les garde, effacée plus haut,
insérée ou déplacée ; une ligne retouchée est nouvelle, sans traduction. Les
textarea des langues, le rendu et les comptes montrent déjà ce qui s'écrira ;
sous l'anglais, en ambre (`.c-shift`), ce que l'enregistrement fera : « 1
ligne nouvelle sans traduction, 1 traduction orpheline retranchée » — les
orphelines sont celles d'un anglais que plus aucune ligne ne porte, gardées
de côté tant que la fiche n'est pas enregistrée (retaper la ligne les rend).
La colonne part PAR RANG avec `from`, le rang qui porte les traductions de
chaque ligne anglaise : c'est le serveur qui réaligne (`cleanProsCons`) et
retranche. « À retraduire » : une ligne nouvelle a pris la place d'une ligne
traduite. « Traduire » n'envoie
que les lignes périmées ou qu'une langue n'a pas ; une ligne traduite partout
et à jour ne repart pas (le `title` du bouton le dit) ; ce qu'il a traduit
déplie les « Traductions » de sa colonne. L'aperçu reste UNE requête pour les
rangs des deux colonnes (`pros:<rang>`, `cons:<rang>` ; un rang sans anglais
n'y est pas). Synergies garde le TEXTE de B42, une ligne par groupe.

Skills (B39) porte l'éditeur de kit de l'admin (`CharacterKitEditor`) : la
présentation seule, la donnée extraite reste fidèle aux tables. `kit` de
l'état sert tout — les cartes et leurs chips telles que l'admin les calcule
(`characterKitCards` de `src/lib/admin/character-kit.ts`, sur l'extraction du
jeu ; les icônes de skill sont celles du site), ce que
`data/curated/character-skills.json` masque (`chipHide`) et ajoute
(`chipAdd`) sur CES cartes, le catalogue des effets et le dossier de leurs
icônes ; sans tables du jeu sur le poste, `kit.error` le dit et le reste de la
fiche se lit. Un geste sur une chip redessine SA carte seule (le focus reste
sur la chip, ou va à « ＋ effet ») ; la savebar compte chaque chip masquée,
rétablie, ajoutée ou retirée, le point du sous-onglet suit. « Enregistrer »
joint `kit` à l'envoi de la fiche : les seules cartes modifiées, leurs deux
listes ENTIÈRES (une ref héritée du fichier, que la carte ne montre pas, y
reste). Le serveur recalcule les cartes du perso, n'écrit que les listes qui
bougent (`applyCharacterKitCuration`) et refuse, SITUÉ à la carte (`card`),
une ref ajoutée qui n'est pas une chip de la carte ou un effet du catalogue ;
le commit — toujours UN, `chore(characters): <perso>` — porte alors AUSSI
`character-skills.json`. Une carte refusée garde sa saisie, cerclée, son
message dessous ; y retoucher le lève.

EE (B43) porte l'éditeur des EE de l'admin (`EeCuratedEditor`), DANS la fiche
du perso qui le porte. `ee` de l'état sert tout (`null` : pas d'EE, l'onglet
est éteint) — l'item (nom, `icon` sous `images/equipment`, grade, étoiles), le
second porteur que le site montre (`companion`), ce que la section `ee` de
`data/curated/equipment.json` en cure (`rank`, `rank10`, `chipHide`,
`chipAdd`), les chips AUTO (`eeEditorChips`), les passifs, et le catalogue de
Skills avec la description de chaque effet ; `eeTiers` est l'échelle des deux
rangs. Les rangs sont des CELLULES (`eeRank`, `eeRank10`), les mêmes que dans
Rangs : elles partent dans `ranks`, comptent dans CE sous-onglet, se refusent
une à une. Les chips sont UNE carte de Skills (`chipHtml` lit ses listes par
`eeAt`) : un geste redessine la carte « Chips » seule, aide-mémoire compris.
« Enregistrer » joint `ee` à l'envoi quand une chip a bougé — ses deux listes
ENTIÈRES et l'entrée curée que la page avait chargée (`was`). Le serveur
refuse `stale`, sans rien écrire, si le disque en porte une autre (Rangs ou
l'admin a écrit entre-temps), contrôle les refs (`planEe` : masquer vise une
chip de l'EE, ajouter un effet du catalogue ; une ref héritée du fichier
reste) et écrit par UN SEUL `upsertEeCurated`, le rang des cellules et les
chips fusionnés — le store prend les quatre champs d'un coup, deux écritures
s'écraseraient. Le commit, toujours UN, porte alors `equipment.json`.

Propres à l'onglet, dans `tabs/character.css` : `.c-char`, `.c-who` et
consorts (l'en-tête de perso), `.c-tabs`, `.c-cols`, `.c-card`,
`.c-body`, `.c-cell`, `.c-rkico`, `.c-pt` (la cellule de Rangs, recopiée),
`.c-tiers`, `.c-err`, `.c-tags`, `.c-derived`, `.c-videos` ; pour les textes :
`.c-pv-lang`, `.c-seg`, `.c-lines`, `.c-line`, `.c-text`, `.c-pv`, `.c-trs`,
`.c-ko`, `.c-syn`, `.c-group`, `.c-heroes`, `.c-hero` (les segments, leurs
couleurs et la tuile d'effet sont dans `pv.css`, pour la fiche ET pour Gear
reco) ; pour Skills : `.c-skill`,
`.c-skico`, `.c-skid`, `.c-desc`, `.c-chips`, `.c-chip`, `.c-chn` ; pour EE :
`.c-ee`, `.c-een`, `.c-passive`, `.c-memo`, et la tuile d'item `.gv-*` de
Gear reco recopiée sous `.c-ee` (`gear.css` ne la règle que sous `#c-gear`).

### Fiche perso › Gear reco (fait — B29, pickers C7, tuiles C8, aperçu C9, onglets de builds B32 ; sous-onglet de la fiche — B40)

Les builds du perso de la fiche. Ce n'est plus une section mais un MODULE,
`tabs/gear.js`, que `character.js` monte dans son hôte `#c-gear` à la première
venue sur le sous-onglet (`mountGear(host, charRow, { build, picker, onChange })`),
dont il compte les builds en attente (`gearChanges()`) et qu'il vide quand la
fiche change de perso (`gearReset()`). Le module pose lui-même son markup — pas
de `tabs/gear.html` — et sa feuille, `tabs/gear.css`, est chargée par
`character.css` (`@import`) : tout y est sous `#c-gear`. Son UI est celle de
l'ancienne section, moins l'en-tête de perso et « Changer de perso », que la
fiche porte. Deux barres à l'écran, donc : celle de la fiche, qui ne compte ni
n'envoie les builds, et la sienne — `POST /api/gear-reco`, son commit à part
(`chore(gear-reco): <perso>`). `dirty` et `canLeave` de la section, et la
confirmation avant de changer de perso, comptent les deux.

```
#c-gear (le `tabpanel` du sous-onglet ; `#c-panel` est alors caché) — la pile d'une section, 18 px d'écart
p.hint     « Les builds ont leur barre et leur commit à eux : « Enregistrer » de la fiche, au-dessus, ne les envoie pas. … »
.savebar   1 changement · 1 erreur · « Build PvP : stat principale non permise » Aperçu [en|fr|es|jp|kr|zh] [＋ build] [Annuler] [Enregistrer]
.g-tabs (role tablist ; absente sans build)  [Speed] [High Crit ●] [Build 3 ●] — un onglet par build, dans leur ordre : son nom calculé, ou « Build n » ; le `.tab` des sections de la coquille en 32 px (filet accent sous l'actif) ; un point accent = build nouveau ou modifié, pas encore enregistré (ce que compte la savebar), un point rouge = build en erreur (un onglet caché ne cache pas une erreur)
   clavier : ← → (les bouts se rejoignent), Début, Fin — l'onglet est montré aussitôt et prend le focus (`tabindex` 0 sur l'actif, -1 ailleurs)
   « ＋ build » et « Dupliquer » activent le nouveau, « Monter » / « Descendre » emmènent l'onglet, « Supprimer » active le voisin précédent, « Annuler » et « Enregistrer » (ceux de SA barre) gardent l'onglet, un autre perso revient au premier
.card (LE build montré — un seul à la fois, `#g-list` est le `tabpanel`)  card-head : « Build » nom (`strong.g-name`, CALCULÉ depuis les sets et les mentions, jamais saisi ; « sans nom ») badge « modifié » · dupliquer ↑ ↓ ✕ (btn icon)
   .g-tags sous la tête : une bascule par mention ajoutée au nom (.btn.ghost.sm, `aria-pressed` ; la liste fermée du serveur)
   grille 2 colonnes, 18 × 28 px : Armes | Talismans (badge preset $slug, ou « sans preset ») | Amulettes | Sets | Substats (le seul menu de preset, + « régler à la pièce ») | Note (pleine largeur : UNE textarea, l'anglais ; dessous [Traduire] [Tout retraduire] badge error · « 212 caractères » à droite — « Tout retraduire » (B60) envoie toute note anglaise non vide du perso et ÉCRASE ses cinq langues, à jour ou non ; « Traduire » renvoie aussi une note corrigée puis enregistrée sans traduire ; puis « Traductions (5) » replié, badge warn « à retraduire », 5 textarea fr · es · jp · kr · zh, trois par rangée)
   une arme, une amulette = [bouton 240px : tuile d'item 44 px + nom coloré par le grade, un clic ouvre le picker du slot] [ses stats principales en bascules, aria-pressed] ✕ ; « ＋ arme » (.btn.ghost.sm) ouvre le même picker
   talismans = une rangée de tuiles (tuile d'item 44 px + nom + ✕), « ＋ talisman » ouvre le picker
   sets = une rangée par combo : [tuiles helmet + armor du premier set, 32 px] nom « 2p » + [tuiles gloves + shoes du second] nom « 2p » … badge $slug ou « sans preset » ✕ (un set joué à 4 : ses quatre tuiles, « 4p ») ; « Composer un mix… » est la seule façon de les éditer (un principal, des secondaires)
le picker de pièces (UNE modale pour les armes ou les amulettes, les talismans, les sets — `gPkOpen`, lot C7 ; le perso, lui, se choisit dans la fiche) : titre + badge · recherche · rangée de filtres optionnelle (le groupe segmenté des sets) · grille de tuiles (tuile d'item 64 px, nom coloré dessous, badge AP / CP ou « hors classe » ; un set = ses quatre pièces de 34 px en grille 2 × 2 ; anneau accent sur le choix, pastille ✓ en haut à gauche, `disabled` grisé — un set sans bonus 2 pièces parmi les secondaires) · un pied [récapitulatif] [Annuler] [Valider]
   clavier : Entrée dans la recherche = « Valider » (Ctrl + Entrée aussi) ; Entrée ou Espace sur une tuile la coche ou la décoche ; Échap, la croix, le voile ferment sans rien poser ; Tab reste dans le panneau
   en bas de la carte, sur le fond de la page : ▾ APERÇU (un bouton, `aria-expanded` ; ouvert d'office, rien n'est retenu) puis le build COMME LA FICHE PERSO le montrera — rangées à étiquette de 96 px (Weapon | Accessory | Talisman : tuile 44 px, nom au grade, puces de stat principale ; Armor Set : une ligne par combo, tuiles 32 px, puis la légende des bonus ; Substat Priority en barre, comme `SubstatPrioBar` — par stat, icône 14 px et abréviation, puis six segments de 6 px, pleins en jaune `#facc15` jusqu'à son rang, le reste en gris `#3f3f46`, 336 px au plus ; Notes : icône + libellé coloré par balise, une balise que le site ne résout pas en ROUGE, une pièce inconnue aussi) ; rien n'y est cliquable, une description passe en `title`
le hash : `#character/<id>/gear` (écrit par la fiche) ; pour un lien ou le banc, sans que la page l'écrive, `#character/<id>/gear/build/<n>` ouvre sur le n-ième build (à partir de 1, borné) et `…/picker/<slot>` y ouvre en plus un picker (`weapons` / `amulets` / `talismans` / `sets` du build montré) — les deux se combinent : `#character/<id>/gear/build/2/picker/weapons`. Les anciens liens de la section sont REDIRIGÉS par `character.js` : `#gear/<id>…` vaut `#character/<id>/gear…`, `#gear` seul ouvre la fiche sur ce sous-onglet
l'aperçu (`previewHtml` de `ui/gear-view.mjs`, pur et testé ; classes `.pv-*`) rend ce que répond `POST /api/gear-reco/preview` — les builds de la page résolus par le résolveur du site, dans la langue du groupe segmenté de la savebar (une pour toutes les cartes, `en` d'office). UNE requête pour tous les builds du perso à chaque changement (400 ms après la dernière frappe), gardée par build : changer d'onglet redessine depuis elle, sans requête ; pendant qu'elle court le rendu précédent reste, atténué (`.busy`) ; un refus s'écrit en rouge DANS le bloc — la seule exception à « le journal est le seul retour », l'aperçu se relançant à chaque touche. Les couleurs sont les classes du site (`text-buff`, `text-item-legendary`…) traduites en jetons ; ceux qui manquaient à `quick.css` (`--buff`, `--debuff`, `--buff-tint`, `--debuff-tint`, `--stat`, `--highlight`, `--equipment`) sont recopiés de `globals.css` dans `ui/pv.css`, une fois pour toutes les sections, avec les segments de note (`.pv-seg`, `.pv-fx`…) ; `tabs/gear.css` ne garde que la mise en page du build
la tuile d'item (`ui/gear-view.mjs`, pur et testé ; classes `.gv-*` de `tabs/gear.css`) est celle de /equipment (`EquipmentIcon.tsx`) : cadre de rareté `images/ui/bg/TI_Slot_<Grade>.webp`, icône à 6 % de marge, étoiles en bas (18 % de la tuile, chevauchement 30 %), icône d'effet en haut à droite (26 %), icône de classe dessous (24 %) si la pièce n'a qu'une classe ; le nom prend le jeton `--item-*` de son grade (`GRADE_TOKEN`)
.card.ko (un build refusé) : bord danger, badge « stat principale non permise », le message sous la pièce
```

### Effets (`wide`, fait — B41)

Le glossaire des effets : ce que le jeu fournit et l'entrée curée de chacun
(`data/curated/effects.json`), l'éditeur « Effect » de l'admin sans son menu
latéral. Croquis du rendu :

```
.head  Effets — Le glossaire des effets : ce que le jeu fournit… Rien ne s'écrit à la saisie… Lus au rendu…
.savebar   2 effets modifiés · 1 refus   [Annuler] [Enregistrer]   (un lot : tous les effets modifiés, pas seulement celui à l'écran)
.card.pad  .form sur UNE ligne : [Chercher 42ch « Nom (en, fr), id, clé BT_… — ou 日本語, 한국어, 中文 »] [Nature ▾ : Buffs et debuffs · Buffs · Debuffs] [☐ sans description] [☐ curés seulement] [☐ masqués]   …à droite [Nouvel effet 22ch, chasse fixe « ID (ex. UNCOUNTERABLE) »] [＋ effet]
   dessous, le compte : « 212 effets — 188 statuts, 12 mécaniques, 12 créations · 42 curés · 8 sans description · 2 masqués » ; dès qu'un filtre ou une recherche joue : « 4 sur 212 effets »
.x-cols — deux colonnes (le catalogue | la fiche, 560 px ; l'une sous l'autre sous 1000 px)
  gauche .card.x-list : en-têtes BUFF (bleu) | DEBUFF (rouge), puis le catalogue, qui défile dans sa carte
     PAS de menu latéral : le catalogue EST la liste. Une rangée (.x-pair) = une PAIRE miroir côte à côte (Increased Speed | Reduced Speed), dans l'ordre du serveur
     puis .x-sep « Sans miroir (156) » et les orphelins, un buff et un debuff par rangée, la case vide quand une colonne est plus courte
     une ligne (.x-row, un bouton) : tuile 28 px · nom EN (« sans nom » en rouge) · badges · point
        dessous : id (chasse fixe) · origine (statut · mécanique · création) · « curé » (un effet extrait qui porte une entrée) · famille éditoriale
        dessous, en italique atténué : POURQUOI la ligne répond à la recherche — « nom en », « nom fr · Vitesse accrue », « clé BT_STAT|ST_SPEED », « id 15 », « nom jp · スピードUP »
        badges : nature (buff bleu, debuff rouge) · « irremovable » (off) · « masqué » (off) · « sans description » (warn) · « sans icône » (ko) · « nouveau » (edit, une création pas encore enregistrée)
        point : accent = modifié, pas enregistré ; rouge = refusé au dernier enregistrement (`title` = le refus)
     une paire reste ENTIÈRE dès qu'un de ses deux membres passe la recherche et les filtres : le miroir qui ne passe pas est atténué (45 %), sans raison
     « Nature » choisie : UNE colonne (les en-têtes s'effacent) — les effets en paire de cette nature, puis « Sans miroir »
     l'effet ouvert garde sa ligne hors des filtres ; en tête, .x-sep « Nouveaux, pas encore enregistrés (1) » et les créations de « ＋ effet »
     .empty « Aucun effet ne correspond. »
  droite .card.x-sheet (l'effet choisi, `#effects/<id>` ; avant, un .empty « Choisir un effet dans le catalogue. »)
     tuile 48 px · nom (le nom anglais saisi, sinon l'extrait, sinon l'id) · id · origine · « icône du jeu » (ok) / « icône du wiki » (warn) / « sans icône » (ko) · badges (nature effective, « nouveau », « refusé », « modifié »)
     un effet EXTRAIT : cadre « Ce que le jeu fournit » — la description anglaise (balises retirées), les clés de l'index en .chip.x-key (chasse fixe, lecture seule), « Tooltips fusionnés : … »
     une CRÉATION : p.hint « Aucune donnée extraite pour cet id… »
     Nom — six champs, deux par rangée (.x-langs), `placeholder` = le nom extrait ; « Vide = le nom extrait » (création : « L'anglais est requis. »)
     Description — six textarea, `placeholder` = la description extraite, telle que le jeu l'écrit
     .form  [Icône 30ch, chasse fixe, `list` = les icônes déjà portées par un effet] [Nature ▾ : celle de l'extrait (buff) · buff · debuff] [Famille éditoriale (buff) ▾ : par défaut (taxonomie) + les familles du côté EFFECTIF ; une famille de l'autre côté reste proposée, « cc (autre côté) »]
     Clés éditoriales ({B/…} et {D/…}) — une textarea en chasse fixe, virgule ou retour à la ligne
     [☐ Masquer du site (bruit, interne)]   Note interne (textarea)
     p.hint « Tout vider puis « Enregistrer » retire l'entrée curée : l'extrait fait foi. » (création : « Une création garde au moins son nom anglais. »)
```

Tout ce qui se lit vient de `GET /api/effects/state` (`effectsState` : le
catalogue rangé par `pairEffects` de l'admin, et par effet sa ligne, son
extrait SANS la curation, son entrée curée du disque ; les comptes, les
familles et leurs libellés par côté, les libellés d'origine, les langues, le
dossier des icônes et celles déjà portées — la page n'en recopie aucun). La
RECHERCHE est au serveur : `GET /api/effects/search?q=` (`effectsSearch`)
joue la règle de `src/lib/admin/effect-search.ts` et rend, par effet qui
répond, le champ qui a répondu — 200 ms après la dernière frappe, seule la
dernière demande se dessine, un champ vidé rend tout aussitôt. Les filtres,
eux, sont à la page (ils lisent la ligne). La tuile est celle du site
(`EffectIconTile`), bâtie par `effectTile` de `gear-view.mjs` et réglée par
`pv.css` (`.pv-fx`, 28 px dans le catalogue, 48 sur la fiche) : fond noir,
l'icône en masque teinté de sa nature (`--buff-tint`, `--debuff-tint`), sauf
les icônes « Interruption », qui gardent leurs couleurs.
Une frappe ne redessine pas la fiche (le champ garde le curseur) : son titre,
sa tuile, les familles du côté effectif, le point de sa ligne, ses badges et
la savebar suivent ; la LIGNE du catalogue (nom, badges) ne suit qu'après
« Enregistrer », quand l'état est relu. « ＋ effet » demande l'id au serveur
(`GET /api/effects/id?raw=`, la règle de l'admin : capitales, blancs en `_`) :
un id qui existe ouvre sa fiche, un id nouveau pose une fiche vierge — elle ne
compte pas tant que rien n'y est saisi. « Enregistrer » envoie tous les effets
modifiés à `POST /api/effects` (`saveEffects`), chacun avec l'entrée que la
page avait chargée (`was`) et `create` pour une création ; un effet refusé
GARDE sa saisie, marqué d'un point rouge — sauf si le disque avait changé
(`stale`) : sa fiche montre alors le disque. « Annuler » rend le disque et
retire les créations. Quitter l'onglet avec des effets en attente demande
confirmation (`canLeave`). Propres à l'onglet, dans `tabs/effects.css` :
`.x-cols`, `.x-list`, `.x-heads`, `.x-rows`, `.x-pair`, `.x-sep`, `.x-row`,
`.x-dim`, `.x-why`, `.x-nat`, `.x-sheet`, `.x-ext`, `.x-key`,
`.x-langs`.

### Monstres (`wide`, fait — C12)

Le câblage des chips d'effets sur les cartes de skills d'un monstre
(`data/curated/monster-skills.json`), l'éditeur « Monster » de l'admin sans
sa liste latérale : le picker montre d'abord les monstres que les guides
désignent. Croquis du rendu :

```
.head  Monstres — Le câblage des chips d'effets sur les cartes de skills d'un monstre… Le picker montre d'abord les monstres que les guides désignent… Un skill est souvent partagé…
.card.pad.m-char  l'en-tête du monstre : icône 56 px, nom ; dessous badge off du type · id (chasse fixe) · « mode · stage » de ses spawns (`place` : les titres de ses modes, deux au plus puis « +n » ; « Autres » pour un mode qu'aucun groupe ne range, le mot du select de l'Extraction)
   « Guides : » ses guides en liens (le site de dev du poste, `/en/guides/<catégorie>/<slug>`, nouvel onglet) ; sans guide, badge off « aucun guide »
   « Stats, intégration et versions : extraction » en .lbl — le lien (.m-goto, data-go) vers la fiche du monstre dans la section Extraction (F21)
   à droite [Changer de monstre] (le picker) ; sans monstre : « Aucun monstre choisi. », [Choisir un monstre], et le picker OUVERT d'office à chaque venue sur l'onglet
.savebar   2 changements · 1 refus   [Annuler] [Enregistrer]   (absente sans monstre)
le picker (le picker partagé en `rows`, élargi à 1040 px, deux colonnes) : « Choisir un monstre » · badge « 543 des guides · 2451 avec le site »
   la recherche « Chercher un monstre (nom ou id)… » : chaque mot de la saisie COMMENCE un mot du nom (la règle d'Effets), ou la saisie commence l'id
   pastilles de MODE DE JEU (B47 — `pills`, groupe « Mode », `counted`) : les modes que le roster porte, dans l'ordre et sous les titres du damage calc du site, chacune avec son compte dans le périmètre courant, sur trois lignes dans le panneau
      [Story 3] [Origin Story 132] [Skyward Tower 1] [Elemental Tower 0] [Special Request 166] [World Boss 36] [Guild Raid 103] [Weekly Conquest Mission 29] [Promotion Challenge 10] [Pursuit Operation 12] [Infiltration Operation 0] [Dimensional Singularity 15] [Joint Challenge 15] [Autres 0] [sans mode 25]
      « Autres », avant-dernière : un monstre dont un spawn tombe dans un mode qu'aucun groupe ne range (`otherModes` du serveur ; le mot de l'en-tête — au 14/10, 204 monstres du site, tous du seul Monad Gate: Skirmish) ; « sans mode », en fin : un monstre sans aucun spawn (un add invoqué — 136 au 14/10) ; un mode où le roster n'a personne n'a pas de pastille, « Autres » et « sans mode » si aucun monstre du roster n'y tombe
   dessous, pastilles de type (groupe « Type » : boss · area boss · season boss · named · monster — ceux que le roster porte) ; à droite le segmenté [Guides | Site], « Guides » d'office
   une ligne (.m-pk) : icône 36 px · nom, et dessous en atténué « modes · stages » — TOUS ses modes de jeu, sous leurs titres (« Story, Origin Story »), puis ses deux premiers stages ; son id pour un add sans spawn — · badge off du type · badge edit « N guides » ; `title` = nom, id, titres de ses guides
   les monstres des guides d'abord, par nom, puis ceux du site ; .empty « Aucun monstre ne correspond. »
#m-panel — .m-cols, une .card.m-card par skill du kit, deux par rangée (une seule sous 1000 px), dans l'ordre du monstre
  .card   card-head : icône du skill 36 px · nom (« (sans nom) » pour un skill technique) · id · type (chasse fixe) · badge off « partagé par N monstres » (`title` : jusqu'à cinq noms) · badge edit « modifié » · badge ko « refusé »
     .m-desc   la description telle que le jeu l'écrit, en anglais (`gameText` de `gear-view.mjs`)
     .m-chips  les chips d'effets, puis [＋ effet] (.btn.ghost.sm)
        une chip du kit = la `.chip` de la charte : tuile de l'effet 22 px (.pv-fx de `pv.css`) · nom · [badge edit « déplacée »] · son MENU · ✕ (`title` = son buff et le skill qui le porte)
        le menu (.m-move, un `select` à la hauteur de la chip) : « sur la carte… » puis les cartes du kit (« nom · type ») ; il pose la chip sur la carte choisie (`chipOwner`) — elle quitte sa carte et apparaît sur la cible, « déplacée » ; son menu propose alors « par défaut », qui la rend aux règles
        ✕ la MASQUE sur cette carte (`chipHide`) : pointillés, atténuée, nom barré, sans menu, et [rétablir] à la place de ✕
        un masquage resté sur une carte alors que la chip est montrée ailleurs : la chip y paraît masquée, [rétablir] seulement
        un effet AJOUTÉ (`chipAdd`) : badge edit « ajoutée », son ✕ le retire ; [＋ effet] ouvre le picker d'effets de Skills (« Ajouter un effet — <skill> », [Tous | Buffs | Debuffs])
        bord accent (.dirty) : la chip, ou son menu, n'est pas dans l'état que le disque porte
     .m-err    le refus de la carte, en rouge
  sous les cartes : le refus de l'envoi entier (`stale`, forme) ; .empty « Aucune carte de skill. »
.card.ko (une carte refusée) : bord danger
le hash : `#monsters/<id>` — la page l'écrit au choix du monstre : recharger y revient ; `#monsters/mode/<clé>` (`story`, `joint-challenge`… — B47, pour le banc) ouvre le picker sur ce mode de jeu, lui seul enfoncé ; une clé inconnue ne filtre rien
```

Le roster vient de `GET /api/monsters/roster` (`monstersRoster` : les monstres
des guides avec leurs guides, puis ceux du site, `counts`, et `modeGroups` —
les modes de jeu, cf. plus bas), lu à la
PREMIÈRE venue sur l'onglet, pas au démarrage — le serveur le calcule une
fois et le garde tant que ni les monstres, ni les donjons, ni les guides
n'ont bougé ; sans tables du jeu sur le poste, la liste du site manque
(`siteError`, le badge dit « site illisible ») et les monstres des guides
restent. La fiche vient de `GET /api/monsters/state?id=`
(`monsterSheetState`) : la ligne du monstre, `kit` — ses cartes et ses chips
telles que l'admin les calcule (`monsterKitCards` de
`src/lib/admin/monster-kit.ts`, sur le COMMITTÉ : quick édite ce que le site
montre, sans tables du jeu), chaque chip avec sa place par défaut
(`defaultCards`) —, `disk` — le curé restreint à ce kit (`chipOwner`,
`chipHide`, `chipAdd`) —, le catalogue des effets, `shared` (les skills que
d'autres monstres portent) et `guideBase`. La page ne recopie aucune règle :
la place d'une chip est `chipOwner` du disque ou de la saisie, sinon
`defaultCards`. Un geste redessine SA carte — et, pour un déplacement, la
carte quittée et la carte cible —, le focus reste sur la chip ; la savebar
compte chaque chip déplacée, masquée, rétablie, ajoutée ou retirée. Poser une
chip sur une carte qui la masquait l'y rétablit (la règle de l'admin).
« Enregistrer » envoie à `POST /api/monsters` (`saveMonsterKit`) les chips
déplacées (`chipOwner` : buff → carte, `null` = par défaut), les deux listes
ENTIÈRES des cartes modifiées (une ref héritée du fichier, que la carte ne
montre pas, y reste) et `was`, le `disk` chargé. Le serveur refuse `stale`,
sans rien écrire, si le disque porte autre chose pour ce kit ; contrôle
l'envoi contre le kit qu'il recalcule (un buff déplacé est une chip du kit,
sa cible une de ses cartes ; une ref masquée nouvelle est une chip de la
carte, un effet ajouté nouveau est du catalogue), écrit par
`applyKitCuration` — le store de l'admin, avec tous les skills du kit — et
committe `chore(monsters): <nom> (<id>)`. Un refus est SITUÉ à sa carte :
cerclée, son message dessous, sa saisie gardée — y retoucher le lève.
« Annuler » relit le disque. Changer de monstre ou quitter l'onglet avec des
changements en attente demande confirmation (`canLeave`). Une icône que le
site n'a pas (un monstre hors de ses pages) laisse son cadre vide. Propres à
l'onglet, dans `tabs/monsters.css` : `.m-char`, `.m-who`, `.m-face`, `.m-id`,
`.m-traits`, `.m-mono`, `.m-guides`, `.m-link`, `.m-cols`, `.m-wide`,
`.m-card`, `.m-body`, `.m-err`, `.m-skico`, `.m-skid`, `.m-desc`, `.m-chips`,
`.m-chip`, `.m-chn`, `.m-move` — la tuile d'effet est celle de `pv.css`
(`effectTile`, `.pv-fx` : 22 px sur une chip, 28 dans le picker d'effets), la
feuille n'en garde rien ; pour le picker de monstres, sous `.hp-modal` : `.m-pk`, `.m-pico`,
`.m-pn`, `.m-pname`, `.m-pwhere`, et l'élargissement du panneau
(`:has(.m-pk)`).

Les modes de jeu (B47). Le picker filtre par mode « comme le damage calc » :
`modeGroups` du serveur donne les groupes (`key`, `label`, `count` — les
monstres du roster qui s'y affrontent), dans l'ordre et sous les titres de la
liste de modes du damage calc du site, et chaque ligne du roster porte `modes`
(les clés de ses groupes, par ses spawns) et `zones`. La liste est faite par
`gameModeGroups` (`src/lib/admin/game-modes.ts`) : `encounters.json` par id de
donjon, les donjons peuplés, ni retirés ni des skirmish du Monad Gate ; Story
puis Origin Story en tête (les quatre modes story en deux familles), ensuite la
première apparition ; les slugs d'un même titre en UN groupe (les trois tours,
les deux Special Request, les deux boss de guild raid). La clé d'un groupe est
stable et jamais localisée : `story`, `origin`, sinon le titre anglais en slug
(`skyward-tower`). Le damage calc garde sa propre logique : les deux doivent
rester alignés. Un quick lancé avant ce code ne sert ni `modes` ni
`modeGroups` : pas de pastille de mode, la ligne garde la chaîne `place`.

### Items (`wide`, fait — B44)

Le catalogue d'items du site (`data/generated/items.json` : gemmes, matériaux,
présents, boîtes, monnaies, costumes, créations — pas l'équipement) et
l'entrée curée de chacun (`data/curated/items.json`), l'éditeur « Item » de
l'admin sur le modèle d'Effets. Croquis du rendu :

```
.head  Items — Le catalogue d'items du site… et ce que le wiki y corrige… Rien ne s'écrit à la saisie… refait leur entrée du catalogue servi et committe les deux fichiers…
.savebar   2 items modifiés · 1 refus   [Annuler] [Enregistrer]   (un lot : tous les items modifiés, pas seulement celui à l'écran)
   sans tables du jeu sur le poste : badge warn « enregistrement impossible sur ce poste (tables du jeu absentes) », [Enregistrer] éteint (`title` = la raison du serveur) — tout se lit quand même
.card.pad  .form, sur UNE ligne quand la fenêtre le permet : [Chercher 30ch « Nom (en) ou id »] Type [tous | box | costume | custom | gem | goods | material | present] (.i-seg, les types PRÉSENTS, servis par l'état) [☐ sans description] [☐ sans icône] [☐ curés seulement] [☐ masqués] [☐ sprites à intégrer]   …à droite .i-new : [Nouvel item 22ch, chasse fixe « ID (ex. TI_Item_Stamina) », `list` = les sprites à intégrer] [＋ item]
   dessous, le compte : « 1149 items + 59 monnaies · 102 sans description · 496 sprites à intégrer · 23 curés » ; dès qu'un filtre ou la recherche joue : « 4 sur 1208 entrées »
   sans images du jeu sur le poste : « … · sprites : images du jeu absentes sur ce poste · … »
.i-cols — deux colonnes (le catalogue | la fiche, 560 px ; l'une sous l'autre sous 1000 px)
  gauche .card.i-list : le catalogue en LIGNES, dans l'ordre du fichier, qui défile dans sa carte
     une ligne (.i-row, un bouton) : tuile d'item 32 px (`itemTile` de `gear-view.mjs` — cadre de rareté du grade, icône sous `images/items`, étoiles ; « ? » en pointillés sans icône) · nom EN (« sans nom » en rouge) · ✎ accent si une entrée curée existe · badges « nouveau » (edit), « masqué » (off) … à droite « desc ✓ » (vert) / « desc — » (ambre) · point
        dessous : id (chasse fixe) · type · grade
        dessous, en italique atténué : POURQUOI la ligne répond à la recherche — « nom en », « id SYS_ASSET_GOLD »
        point : accent = modifié, pas enregistré ; rouge = refusé au dernier enregistrement (`title` = le refus)
     par pages de 100 : card-foot « 100 lignes montrées sur 1208 » … [Afficher plus (100)] ; un filtre ou la recherche repart de la première page, un item ouvert par l'adresse fait venir la sienne
     l'item ouvert garde sa ligne hors des filtres ; en tête, .i-sep « Nouveaux, pas encore enregistrés (1) » et les créations de « ＋ item », puis .i-sep « Catalogue »
     « sprites à intégrer » coché : le catalogue laisse la place aux sprites `TI_*` extraits que rien ne porte — tuile 32 px, nom en chasse fixe, « sprite à intégrer — un clic ouvre sa création » ; les autres filtres sont éteints, la recherche joue sur le nom du sprite ; compte « 496 sprites à intégrer — extraits du jeu, portés par aucun item »
     .empty « Aucun item ne correspond. » · « Aucun sprite à intégrer. » · « Images du jeu absentes sur ce poste. »
  droite .card.i-sheet (l'item choisi, `#items/<id>` ; avant, un .empty « Choisir un item dans le catalogue. »)
     tuile 56 px · nom effectif (le nom anglais saisi, sinon la base, sinon l'id) · id (chasse fixe) · type · grade · ★★★ · badges (« nouveau », « curé », « masqué », « refusé », « modifié »)
     p.i-err : le refus de l'item, en rouge, SUR sa fiche (`stale`, une erreur du store, un rebake qui a levé)
     p.hint : une CRÉATION (« Création : cet id est absent du catalogue. Au moins un nom anglais… ») ; une création déjà au catalogue (« … La vider puis « Enregistrer » la retire du catalogue. »)
     Nom  … à droite [clé du jeu (ex. SYS_STAMINA) 30ch, chasse fixe] [clé…] (.btn.ghost.sm ; Entrée dans le champ aussi)
        six champs, deux par rangée (.i-langs : en · jp · kr · zh · fr · es), `placeholder` = la base ; « Vide = le nom du catalogue »
     Description  … [clé du jeu (ex. SYS_DISC_TICKET_STAMINA)] [clé…]
        six textarea, `placeholder` = la base
     .form  [Icône (sprite items) 30ch, chasse fixe, `list` = les sprites à intégrer, `placeholder` = l'icône de base] · son aperçu, une tuile 34 px · [☐ Masquer du site (bruit, interne)]
     Note interne (textarea)
     [Vider] (.btn.ghost) « Remet la fiche à la base : « Enregistrer » retire alors l'entrée curée. »
```

Tout ce qui se lit vient de `GET /api/items/state` (`itemsState` : le
catalogue servi RELU DU DISQUE à chaque appel — l'import statique du site ne
bougerait plus dans le processus de quick après un rebake —, sous l'overlay
du curé, celui de l'admin : `listItemEntries` ; par item sa ligne, sa `base`
— l'entrée du catalogue, le placeholder — et son entrée curée du disque ; les
sprites à intégrer, les comptes, les types présents, les langues du jeu, le
dossier des icônes, et `canBake`). Plus d'un mégaoctet : lu à la PREMIÈRE
venue sur l'onglet, pas au démarrage, puis relu à chaque venue tant que rien
n'est en attente. La RECHERCHE est au serveur : `GET /api/items/search?q=`
(`itemsSearch`) joue la règle d'Effets (`effectMatches` : chaque mot de la
saisie commence un mot du champ) sur le nom anglais effectif et l'id — 200 ms
après la dernière frappe, seule la dernière demande se dessine. Les filtres
sont à la page. « clé… » demande `GET /api/items/text?key=` (`resolveText` →
`resolveGameText` de l'admin) et pose les six langues du champ — une langue
que la clé ne porte pas est vidée ; une clé inconnue va au journal. Une frappe
ne redessine pas la fiche : son titre, ses deux tuiles, le point de sa ligne,
ses badges et la savebar suivent ; la LIGNE du catalogue ne suit qu'après
« Enregistrer ». « ＋ item » prend l'id TEL QUEL (ni espace, ni `%`, ni `/` —
la règle du serveur) : un id qui existe ouvre sa fiche, un id nouveau pose une
fiche vierge qui ne compte pas tant que rien n'y est saisi ; née d'un sprite
(`TI_…`), elle porte son icône DANS le champ. Un id existant n'est jamais
décodé ni ré-encodé : `Hero%20Piece` est écrit ainsi dans les deux fichiers,
et l'adresse l'encode à son tour (`#items/Hero%2520Piece`). « Enregistrer »
envoie tous les items modifiés à `POST /api/items` (`saveItems`), chacun avec
l'entrée que la page avait chargée (`was`) et `create` pour une création : le
serveur refuse TOUT, avant d'écrire, sans tables du jeu ; sinon, par item, il
compacte l'entrée comme l'éditeur de l'admin (langues vides retirées,
`hidden` seulement s'il est vrai — l'entrée vide retire la clé), l'écrit par
`upsertItemCurated` puis refait son entrée du catalogue
(`bakeItemCatalogEntry`), et committe UNE fois `data/curated/items.json` et
`data/generated/items.json`. Un item refusé GARDE sa saisie, point rouge, sa
raison sur sa fiche — sauf si le disque avait changé (`stale`) : sa fiche
montre alors le disque. « Annuler » rend le disque et retire les créations.
Quitter l'onglet avec des items en attente demande confirmation (`canLeave`).
Propres à l'onglet, dans `tabs/items.css` : `.i-new`, `.i-total`, `.i-seg`
(le segmenté de Gear reco, recopié faute de composant commun), `.i-cols`,
`.i-list`, `.i-rows`, `.i-sep`, `.i-row`, `.i-cur`, `.i-why`, `.i-desc`,
`.i-sheet`, `.i-err`, `.i-bhead`, `.i-key`, `.i-langs`, `.i-icon-pv` — et la
tuile d'item `.gv-*` de Gear reco, recopiée sous `#tab-items` (`gear.css` ne
la règle que sous `#c-gear`) ; `itemTile` prend pour elle un `dir` (`items`),
le dossier du sprite quand ce n'est pas `equipment`.

## Guides — croquis

### Guides (`wide`, fait — F18 ; guides généraux et import, F19 ; une catégorie à la fois, A37)

La vue d'ensemble des guides du site et l'éditeur des guides de boss (les
catégories de `GUIDE_SPECS`, guild raid compris depuis F33), l'éditeur « Guide editor » de l'admin sans
ses catégories mortes — et, sous la même coquille, les trois guides généraux à
fragment éditable et l'import de contribution (F19, plus bas). Croquis du
rendu :

```
.head  Guides — Les guides de boss du site, par catégorie : un clic ouvre le guide… la date du guide est re-datée dans le même commit…
LA VUE D'ENSEMBLE (#gd-overview, `#guides/<cat>`) — UNE catégorie à la fois (A37)
.card.pad  .form : [Chercher 30ch « début d'un mot du titre ou du slug »] [☐ cachés] « 93 guides dans 10 catégories · 57 cachés »
.card.pad  .form : .drop « Importer une contribution — glisser ici (ou cliquer) le JSON d'un outil /contribute ou d'une review de Shiraen… » (F19 : `POST /api/guides/import`, le journal dit l'issue, la vue d'ensemble se relit ; un fichier qui n'est pas du JSON est refusé sans appel)
.gd-cats (role tablist, le `.tab` de 32 px des sous-onglets, sur plusieurs lignes plutôt qu'en défilement)  [General Guides 14] [Adventure 20] [Guild Raid 5] [World Boss 6] [Skyward Tower 2 contenu en code] … — une entrée par catégorie SERVIE, dans l'ordre du site (vivante : au moins un guide visible — sans « cachés », Adventure License et Monad Gate n'y sont pas) : son libellé, le badge de son compte ; une catégorie dont quick n'édite AUCUN guide (tour, autres) reste là, grise, « contenu en code », `disabled` — elle ne s'ouvre pas, ses guides ne se voient que par la recherche
   UNE .card.gd-cat sous la rangée : la catégorie dépliée — celle du hash, sinon la dernière montrée (`localStorage` `quick.guides.cat`), sinon la première éditable ; ← → Home End passent d'une catégorie éditable à l'autre
   la recherche non vide traverse TOUTES les catégories : la rangée reste (aucun onglet actif), la liste montre une .card.gd-cat par catégorie qui a une correspondance, celles en code comprises ; un clic sur une catégorie lève la recherche et l'ouvre ; vide : une seule catégorie
     card-head : le libellé anglais · le slug (chasse fixe) · badge « N guides » · badge « N cachés » · badge warn « contenu en code » (une catégorie dont quick n'édite AUCUN guide : tour, monad, autres)
     table : Guide (titre = un bouton pour un guide éditable — `editable` de la LIGNE : les catégories de `GUIDE_SPECS`, et trois généraux sur quatorze —, son slug dessous en chasse fixe) | Boss / combat (en clair) | Mis à jour (chasse fixe) | Versions (badge « 5 · 2026-10 », suivi de « dont 1 cachée » quand des versions le sont — B66 ; ou « plat ») | État (badges « caché », « en mise à jour », « contenu en code ») | « site ↗ » (le site de dev du poste, nouvel onglet)
     une ligne « contenu en code » est atténuée (pas de bouton) ; une ligne cachée l'est davantage
     Dimensional Singularity (C29) : AU-DESSUS de la table, .card.gd-cover « Couverture vidéo EX Buff » · badge « 0 / 32 combinaisons » (ok quand tout est couvert, warn sinon) · .lbl « une combinaison boss × EX Buff est couverte dès qu'elle a une vidéo » ; table Boss (un bouton : ouvre le guide sur Vidéos) | Couvertes (badge « n/m » : ok tout, warn en partie, refused rien) | Sans vidéo (.rws : icône 24 px + nom de chaque cible sans vidéo, « — » sinon) ; les boss les plus démunis d'abord (`ex` de la ligne, servi par `GET /api/guides`)
     General Guides : ses guides rangés par PALIER (`tier` de la ligne) — un tbody.gd-tier par palier servi (`tiers`, l'ordre de lecture du site) qui en a, ouvert par un sous-titre en travers de la table (tr.gd-tier-head : « First Steps » · sa clé en chasse fixe), puis Banners & Pulls, Resources & Daily Loop, Heroes & Gear ; dans un palier, l'ordre du serveur
   .empty « Aucun guide ne correspond. »
LE GUIDE (#gd-guide, `#guides/<cat>/<slug>` ; la vue d'ensemble se cache)
.card.pad.gd-head  [← Guides] titre anglais (celui de Méta, en direct) ; dessous badge off de la catégorie · cat/slug (chasse fixe) · le boss ou le combat · « mis à jour le … » · badge « N versions » · badge « caché » · badge « en mise à jour » (B66) … [ouvrir sur le site ↗]
.savebar   2 onglets modifiés · 1 refus   Aperçu [en|fr|es|jp|kr|zh]   [Annuler] [Enregistrer]   (TOUT le guide part : brouillon, meta, `was` ; un commit) — « Aperçu » absent de Combat et Vidéos
.gd-tabs (role tablist, le `.tab` de 32 px de la Fiche perso)  [Méta] [Combat] [Intro] [Tips] [Notes] [Persos] [Équipe] [Vidéos] — Notes, Équipe, Vidéos selon la spec de la catégorie ; un point accent = l'onglet diffère du disque, rouge = un refus
.gd-versions (versionné seulement)  [2026-10 récente] [2026-05] [2025-12] … [＋ version]  « Méta, Combat et Intro valent pour tout le guide ; l'état du boss, Tips, Notes, Persos, Équipe et Vidéos sont ceux de la version. »
   un onglet de version cachée porte « cachée » après sa clé ; sous la rangée, la case de la version MONTRÉE (B66) : [☐ Cachée — hors du sélecteur du site, joignable par #version=2026-10] (`version.json { hidden }`, sa tranche propre `version` dans le compte de la savebar)
   un point sur l'onglet d'une version : accent = modifiée (contenu ou case « Cachée »), rouge = refusée ; « ＋ version » déplie .gd-addv : [Nouvelle version AAAA-MM] [Dupliquer depuis ▾] [Nom affiché, en anglais (vide : la date)] (repris de la version dupliquée, traduit à la création) [Créer la version] annuler · « Écrit le dossier sans committer : « Enregistrer » l'emportera. »
   après la création : p.gd-note « Version 2026-11 posée sur le disque, pas encore committée… [Ouvrir le Journal du site prérempli ↗] » (le gabarit « Mise à jour » du Journal, guide · mode · mois · slug)
#gd-panel — Méta : .gd-cols, deux .card (Titre | Description), puis la carte des drapeaux en pleine largeur, puis [Traduire]
   LE TEXTE (.gd-text, celui de la Fiche perso) : [l'anglais — un champ d'une ligne pour un titre, une textarea de deux lignes qui grandit sinon] · .gd-pv l'aperçu (les segments que le site rendra, une balise inconnue en ROUGE) · .gd-err son refus · ▸ [Traductions (5)] badge warn « à retraduire » « 3 / 5 » — déplié : cinq champs fr · es · jp · kr · zh, trois par rangée, placeholder = l'anglais
   [☐ Caché — hors des listes du site, joignable par son URL]  « icône … · auteur … · mis à jour le … (posé au commit) »
   dessous : [☐ En cours de mise à jour — le guide reste listé, sa page porte un avertissement] (`meta.updating`, B66)
#gd-panel — Combat : .card « Combat » (group) : icône 36 px · nom · mode · group (chasse fixe) [Changer…] (le picker partagé en LIGNES : icône, nom, id ; recherche par début de mot) — versionné : « un seul pour tout le guide : changer ici vaut pour toutes les versions qui en portent un »
   adventure : .card « Donjons » — ol : nom · id · ↑ ↓ ✕ par donjon, [＋ donjon] (picker en lignes) ; « Au moins un donjon est requis. » en rouge
   dimensional-singularity : .card « Boss » — nom · id [Changer…] (picker en lignes sur tous les monstres)
   versionné : .card « État du boss pour 2026-10 » — une .gd-pin par monstre du combat : icône · nom · difficultés · badge ok « live » + « N archives — s'épingle depuis l'extractor » / « jamais versionné », ou badge warn « épinglé · v2 · note » [dépingler] (le pin se LIT et se DÉPINGLE ici, il ne se crée pas : extractor, 19-20)
#gd-panel — Intro : .card « Intro » (badge « requise » selon la spec ; « partagée par toutes les versions ») : le texte ; [Traduire]
#gd-panel — Tips : sans titres (special request, irregular, AL, adventure) : .card « Conseils » : LE BLOC (.gd-text à textarea de quatre lignes, UN CONSEIL PAR LIGNE ; l'aperçu en liste à puces ; les traductions sont des blocs aussi, remplis par index — l'anglais porte la structure : une ligne jp en plus ne crée pas de conseil)
   avec titres (joint, world boss, dim) : une .card « Section n » par section — ✕ en tête, le titre (placeholder « Titre automatique — saisir pour remplacer » quand un `rawTitle` est préservé), le bloc ; [＋ section] ; [Traduire]
#gd-panel — Notes : une .card « Note n » par paragraphe (✕), le texte ; [＋ note] ; [Traduire]
#gd-panel — Persos : une .card « Groupe n » par groupe — ✕, .gd-heroes (une tuile par perso : la vignette de perso en 44 px, le nom d'affichage anglais dessous, ✕ au coin ; un nom hors du roster : la case « ? » et la tuile cerclée de rouge) [＋ héros] (le picker partagé en multi, les persos du groupe cochés), la raison ; [＋ groupe] ; [Traduire]
   en sections (world boss, dim) : une .card « Section n » (✕, titre) qui porte ses groupes et son [＋ groupe] ; [＋ section]
#gd-panel — Équipe : slots (joint) : UNE .card « Équipe » — .gd-slots : une ligne numérotée par slot = ses alternatives en tuiles [＋ héros] ✕, [＋ slot] (4 au plus) ; la note
   buckets (special request) : une .card par plage — « Stages [1] → [5] » ✕, les slots, la note ; [＋ plage de stages]
   sections (world boss) : une .card « Phase n » — ✕, titre, slots, note ; [＋ équipe (phase)]
   named (irregular, AL) : une .card « Équipe n » — ✕, titre (auto ou libre), slots, la note en BLOC (un paragraphe par ligne) ; [＋ équipe] ; [Traduire]
#gd-panel — Vidéos : .card « Vidéos » badge du compte ; une ligne par vidéo : titre · auteur · plateforme · id · badge du `label` (préservé) · ✕
   puis .card « Ajouter une vidéo » · .lbl « YouTube, Twitch ou Bilibili — elle part avec « Enregistrer » » : le formulaire partagé (`video-add.js`, B48), avec [Libellé d'onglet] ; la vidéo se pose en fin de liste de la version MONTRÉE (chaque version a la sienne, une ancienne comprise)
   dimensional-singularity (`spec.exVideos`, C29) : p.lbl « 3 combinaisons boss × EX Buff, dérivées de la rotation… » ; une .card.gd-exslot par combinaison du boss choisi au Combat (`options.exSlots`) — card-head : icône d'élément ou de classe 24 px · « EX · Striker » · la desc du jeu en .lbl · badge ok « 2 vidéos » ou warn « aucune vidéo » ; corps : ses vidéos (la ligne ci-dessus, ✕ chacune, plusieurs permises) puis SON formulaire partagé (`gd-va-<cible>`), qui pose la vidéo avec cet `ex` ; puis .card « Combinaison disparue de la rotation » (badge warn, la vidéo gardée, badge warn « ex · healer », le choix de combinaison) s'il y en a ; puis .card « Vidéos d'avant l'EX Buff » (badge off du compte, .lbl « tournées avant le patch du 20/11/2026… ») : leurs lignes, chacune avec un .gd-vex discret [combinaison ▾ — aucune | EX · Striker…], sans incitation ; une ligne refusée (`ex` inconnu, doublon exact) : titre rouge, la raison dessous ; sans combinaison dans la donnée : la liste et l'ajout ordinaires
UN GUILD RAID (F33 ; `#guides/guild-raid/<slug>/<version>`, `…/phase2` pour un lien ou le banc) : la même coquille, ses sous-onglets à lui — [Méta] [Combat] [Intro] [Phase 1] [Phase 2] ; « Méta et Intro valent pour tout le guide ; Combat, Phase 1 et Phase 2 sont ceux de la version. » ; l'onglet d'une version à l'ancien format porte « ancien format » ; « ＋ version » : la clé préremplie du mois, [Dupliquer depuis ▾] ne liste que les versions au gabarit
   Combat : .card « Combats de 2026-08 » — trois lignes .gd-battle.gd-rgroup : le rôle (.gd-rrole : Sous-boss A, Sous-boss B, Boss principal) · icône 36 px · nom · group (chasse fixe) [Changer…] (le picker en lignes, sur les sous-boss ou sur les boss principaux) ; puis la carte « État des boss » des versionnés (.gd-pin, [dépingler])
   Phase 1 : une .card par sous-boss (card-head : icône 28 px · « Sous-boss A » · son combat), en SECTIONS .gd-rsec (titre en capitales grises .gd-rh + indication, un filet entre deux) : Notes (LE BLOC, un paragraphe par ligne) · Persos recommandés (une .gd-rgroup-row par groupe : tuiles ✕ [＋ héros] · ✕ du groupe · la raison, LE TEXTE ; [＋ groupe]) · Équipe (.gd-slots : « ＋ poste », 4 au plus ; la note) · Vidéo (une ligne : titre · plateforme · id · [Auteur 22ch] · ✕ ; sinon [＋ vidéo] ouvre le formulaire partagé `video-add.js` dans la section, [annuler])
   Phase 2 : .gd-rbar — .gd-rteams (role tablist : un onglet de 32 px par équipe, sa pastille 20 px — élément ou sprite d'effet — et son titre ; `draggable`, le trait d'insertion de `sortable.mjs` ; un point rouge = refusée) [＋ équipe] · « une équipe à la fois ; glisser un onglet, ou ← →, change l'ordre du site » ; puis LA carte de l'équipe montrée (card-head : « Équipe n » · « 4 postes · 11 geas · 4 builds » · ← → ✕), en sections :
     Titre (LE TEXTE en ligne ; .form : [Badge ▾ aucun | fire | water | earth | light | dark | sprite d'effet…] [Sprite d'effet 22ch, chasse fixe, datalist des sprites du guide] · la pastille en aperçu)
     Postes (.gd-slots)
     Geas actifs : .gd-geas-cols, deux colonnes (une sous 1000 px) « Bonus de score 9 / 10 » | « Malus de score 2 / 10 » — rangés par le SIGNE des points, comme sur le site ; un .gd-geas par geas du pool des deux sous-boss de la version (bouton `aria-pressed` : cadre de grade + glyphe 36 px · le texte du jeu · les points en chasse fixe, vert « +20% » / rouge « -45% » ; actif = bord accent) ; un geas actif hors du pool : .chip.gd-stray rouge « geas 30 — hors du pool de la version » ✕ ; sans table : « Aucun geas déblocable… » en rouge
     Builds : une .gd-rbuild par perso (tuile 44 px · .gd-rstats : huit champs de 9ch SPD EFF ATK DEF HP CHC CHD Trans. · ↑ ↓ ✕) ; « Priorité de stats » [＋] (le picker en lignes pose un token `{S/…}`) : un champ en chasse fixe, les tokens séparés par « > », son aperçu ; .gd-requips : une colonne par pièce (Arme, Amulette, Talisman, Set, EE) — [＋] (token `{I-W/…}`, `{I-A/…}`, `{I-T/…}`, `{AS/…}`), une textarea en chasse fixe, UNE OPTION PAR LIGNE, son aperçu (.gd-pv : le rendu du site, une balise inconnue en rouge) ; ses notes (LE BLOC, une note par ligne) ; [＋ build] (le picker en choix unique) ; la note de pied du tableau (LE TEXTE)
     Notes : une .gd-rnote par bloc, dans l'ordre — « Paragraphe » (LE TEXTE) ou « Liste à puces » (LE BLOC, une puce par ligne), ↑ ↓ ✕ ; [＋ paragraphe] [＋ liste]
     Vidéo (comme en phase 1) ; [Traduire] en pied : il vaut pour TOUTES les équipes de la phase, pas la seule montrée
   une version à l'ancien format : .card.pad.gd-legacy (bord ambre) — badge warn « ancien format » · « Version 2026-02 : ancien format, non éditable dans quick. » · ce qui l'écarte du gabarit (trois écarts, « et N de plus ») ; dessous ses fichiers en LECTURE (.gd-old, badge off « lecture ») : les combats sans [Changer…], les sous-boss et les équipes en tuiles et en texte gris (.gd-ro), un `turnOrder` sous un badge warn — aucun champ, aucun geste
   un refus (`GuideRefusal` : onglet `battle` / `phase1` / `phase2`, le rang du sous-boss ou de l'équipe, le champ) : la carte cerclée de rouge, sa raison sous la section (« geas : … », « build 2 : … »), le point rouge sur l'onglet et sur l'équipe
en tête du panneau : les refus qui ne visent aucun onglet (le disque a changé, la forme) en rouge
le hash : `#guides/<cat>` (la vue d'ensemble, sur cette catégorie), `#guides/<cat>/<slug>` (un guide), `#guides/<cat>/<slug>/<version>` (une version) — la page les écrit ; `#guides` seul se lit (la dernière catégorie montrée) et se réécrit en `#guides/<cat>` ; « ← Guides » revient sur la catégorie du guide ; `…/<sous-onglet>` (`tips`, `team`…) en plus, pour un lien ou le banc, ne s'écrit pas ; la page déjà chargée, un chemin (`sections.go('guides/<cat>/<slug>')`, « ouvrir dans Guides » de l'Extraction) se lit pareil à chaque venue (A44) : ce guide, sa version, son sous-onglet, ou la vue d'ensemble sur la catégorie — un guide ouvert qui porte des changements ne se quitte que sur la confirmation de « ← Guides » ; refusé, il reste et l'adresse le redit ; le même guide demandé garde sa saisie ; un guide que le serveur ne connaît pas, au chargement comme par un chemin : « Guide inconnu : `<cat>/<slug>` » au journal, le guide ouvert reste, sinon la vue d'ensemble sur sa catégorie (ou celle d'`openCat`), et l'adresse ne le redit plus
UN GUIDE GÉNÉRAL (F19 ; `#guides/general-guides/<slug>`, `…/<onglet>` pour un lien ou le banc) : la même coquille — en-tête (titre, badge « General Guides », cat/slug, la date), savebar, .gd-tabs — mais les sous-onglets, les cartes et les champs viennent de la FORME servie (`spec.tabs` : onglets › blocs › champs, cf. `general-guide-form.ts`) ; la page ne connaît aucun des quatre guides
   un bloc = une .card.gd-card (card-head : son libellé, son indication, badge du compte) : un texte seul (LE TEXTE), des textes (une rangée numérotée par texte, ✕, [＋ paragraphe]), ou une liste d'entrées
   une entrée : une CARTE (.gd-entry — en tête le perso de l'entrée en tuile 44 px + [Changer…], ou « Source n » / « Item n » ; ✕ ; le corps : les champs, les courts côte à côte) ; ou une LIGNE compacte — un produit du jeu (.gd-prod : [S|A|B|C] (.gd-prio, re-cliquer efface) · icône + nom · coût avec l'icône de la monnaie · « 5 / daily » … [＋ note] ; la note ouverte = LE TEXTE sous la ligne), un palier de priorité (.gd-rank : rang · tuile du perso [Changer…] · [Palier ▾ : les crans PLEINS du perso, 3★ 4★ 5★ 6★] ↑ ↓ ✕)
   les champs : text (LE TEXTE, en ligne pour un libellé) · hero (tuile + [Changer…], le picker partagé en choix unique ; « pas encore sorti » coché = un champ nu pour le nom) · heroes (tuiles ✕ [＋ héros], le picker en multi) · select · stars · string · number · check · target (une cible de transcendance, CHAÎNE du site : étoiles 3-6 + [Any] + note, F25) · priority · impact (table 3★→6★ × PvE / PvP, cinq étoiles cliquables par case ; re-cliquer vide) · cost (montant + monnaie) · limit (compte + période, la période éteinte sans compte) · product (lecture) · levels (des niveaux cochables, C13 : .gd-prio.gd-levels, un bouton `aria-pressed` par niveau de la table du jeu du héros, la liste gardée croissante) · op (la relation avec l'entrée SUIVANTE, C13 : un select [> | ≥ | —], « — » = `null`) · group (des textes FACULTATIFS sous une clé, C13 : details.gd-group replié — summary [le libellé] badge « 5 / 6 » ; déplié : ses champs en colonne, en retrait d'un filet ; il reste déplié d'un dessin à l'autre, un refus dedans l'ouvre et le cercle)
   une sous-liste (.gd-sub : les entrées d'une source — chacune une .gd-nested avec ✕, [＋ entrée]) ; [＋ héros] (une liste par perso : le picker pose l'entrée), [＋ source], [＋ item], [＋ paragraphe] ; [Traduire] en pied d'onglet
   Premium & Limited (F25, revue de Sevih) : QUATRE sous-onglets [Premium · Reviews] [Premium · Priorités] [Limited · Reviews] [Limited · Priorités] (`…/premium-priorities` par le hash) — la forme le dit (`view` du bloc), la page ne nomme pas le guide
     Reviews (`view: 'roster'`, à la façon de contribute/premium-reviews) : UNE .card.gd-roster-card — card-head : « Reviews » · badge « 11 / 13 reviews » (les persos du roster du bucket, `options.rosters`, dont l'anglais est écrit) · badge warn « 2 manquantes » ; p.gd-missing « Sans review : A, B » ; .gd-roster : une LIGNE par perso du roster (button.gd-rrow : vignette 32 px · ★ écrite / ☆ à écrire · le nom · le résumé en chasse fixe « PvE 4 to 5 · PvP Any · impact 3/2 · 2/2 · 3/5 · 2/4 » (3★ → 6★, PvE/PvP, – = vide) ; « — pas de review » sans entrée), puis « Hors roster · pas encore sortis » et leurs lignes (badge warn « pas encore sorti » / « hors roster ») ; UNE review dépliée à la fois, sa .gd-entry juste sous sa ligne (un clic déplie, un autre replie ; une ligne ☆ cliquée CRÉE l'entrée du perso, dépliée) ; en pied [＋ review] (le picker en choix unique sur les persos du roster SANS entrée — « Tous les persos du roster ont leur review. ») [＋ pas encore sorti] (une entrée au nom libre, dépliée)
       la review dépliée : en tête la tuile 44 px + [Changer…] (ou le nom libre), ✕ ; [☐ Pas encore sorti] ; LE TEXTE ; Cible PvE / Cible PvP (`target`, .gd-target : .gd-stars ☆3 ★4 ★5 ☆6 (un clic pose une étoile, un second étend en plage, une borne cliquée se retire — la règle de `RecoTargetStars`) · [Any] (`aria-pressed`) · [note (facultatif) 20ch] · l'écho de la CHAÎNE écrite « 4 to 5 dps », celle que le site écrit) ; Impact : table 3★ → 6★ × PvE / PvP, chaque case cinq étoiles cliquables (.gd-stars, re-cliquer la note la vide), plus de select
       « Traduire » vaut pour TOUTES les reviews de l'onglet, repliées comprises (les textes des données, pas ceux dessinés) ; un refus sur une review repliée cercle sa LIGNE (.gd-rrow.ko), dépliée son champ
     Priorités (`view: 'tiles'`) : UNE .card.gd-tiers « Priorités » — une .gd-tier par palier (data-block = l'id du bloc : « 1er choix » badge du compte, …, « Priorité de transcendance ») : .gd-tiles, la RANGÉE de vignettes, l'ordre = le rang — chaque .gd-pick (`draggable`) : le rang en haut à gauche, la tuile de perso 44 px, [Palier ▾ : ses crans PLEINS, sous le libellé du jeu « 3★ »] dessous (select.w-qty.gd-step, 8.5ch : à 6ch le chevron dessiné ne laissait que le chiffre), ↑ ↓ ✕ (22 px) ; [＋] clôt la rangée (le picker en MULTI comme les items de Gear reco : cochés = les persos du palier, les nouveaux à la suite dans l'ordre des clics, « Valider » REMPLACE le palier — un nom hors du roster reste à sa place)
       le glisser-déposer (`ui/sortable.mjs`, branché une fois sur #gd-panel) : la vignette saisie s'atténue (.dragging), le trait d'insertion se pose du côté où elle tombera (.drop-before / .drop-after, 5 px d'accent), une rangée survolée hors de ses vignettes se cercle (.drop-end : elle tombera en fin) — aussi d'un palier à l'AUTRE ; ↑ ↓ restent le chemin du clavier et du banc ; Free Heroes : [Sources] ; Shop : [Guild] [Joint Challenge] [Friendship] [Arena] [Star's Memory] [World Boss] [Survey Hub] [Event] [General / Resource] [Supply Module] [Rico Secret] (+ un onglet pour la note d'un shop absent de la rotation)
   Core Fusion (C13) : la forme de Premium & Limited SANS bucket — DEUX sous-onglets [Reviews] [Priorités] (`#guides/general-guides/core-fusion/priorities` par le hash) ; rien de neuf dans la coquille, trois genres de champ (levels, op, group)
     Reviews (`view: 'roster'`, le roster = les FUSIONS DU JEU, `options.rosters['core-fusion']`) : la même .gd-roster-card — « 6 / 6 reviews », les manquantes, une LIGNE par héros fusion (vignette 32 px · ★ / ☆ · le nom · le résumé « Lv 3, 5 · 5 / 6 changements ») ; une fusion du jeu SANS review : badge warn « sans review — le build refusera » après son nom (.gd-unreviewed, le `missing` du bloc dans la forme — la saisie reste permise, le build du site, lui, la refuse ; Premium & Limited n'en a pas) ; en pied [＋ review] SEUL — pas de [＋ pas encore sorti] (la forme ne libère pas le nom : une fusion existe dans le jeu ou n'existe pas), le séparateur dit « Hors roster »
       la review dépliée : en tête la tuile 44 px + [Changer…], ✕ ; LE TEXTE ; « Niveaux recommandés » [1|2|3|4|5] (les niveaux de la table de fusion du héros, `options.levels` — pas 3-6 : un niveau absent du jeu casse le build) ; ▸ [Ce qui change à la fusion] « 5 / 6 » — déplié : six fois LE TEXTE, S1 · S2 · S3 · Chaîne / Dual · Passif de fusion · Transcendance, chacun son aperçu et ses traductions ; un texte vidé est ABSENT du fichier, le groupe vide aussi
     Priorités (`view: 'tiles'`) : la même .gd-tiers — TROIS paliers « 1re priorité », « 2e priorité », « 3e priorité » ; chaque .gd-pick : le rang, la tuile 44 px, [Palier ▾], puis [Relation ▾ : > | ≥ | —] (avec la vignette SUIVANTE du palier ; celle de la dernière ne se rend pas sur le site ; 6ch), le même badge « sans review — le build refusera » si la fusion n'a pas sa review (plié sur trois lignes, 84 px au plus), ↑ ↓ ✕ ; le glisser-déposer emporte palier et relation
   un refus est situé à la CLÉ du champ (le chemin dans les données : `reviews.premium.2.review`, `reviews.0.changes.s1`) : le champ cerclé, son message dessous, le point rouge sur l'onglet
```

Tout ce qui se lit vient de `GET /api/guides` (`guidesOverview` : par catégorie
vivante — ou toutes avec `?hidden=1` —, ses guides triés comme le site, le
combat en clair, `editable` et `tier` par ligne, les comptes, les `tiers`
libellés, `siteBase` : UNE réponse pour toutes les catégories, la rangée n'en
relit aucune), relu à chaque
venue sur la vue d'ensemble, de `GET /api/guides/general?slug=`
(`generalGuideState` : la forme, les données du store, le roster, les paliers
pleins par perso, les persos attendus (`rosters`), les niveaux de fusion par
héros fusion (`levels`, C13), les refs, les langues — F19), et de `GET /api/guides/state?cat=&slug=`
(`guideDraftState` : le brouillon de l'admin — `loadGuideDraft` —, les textes
de meta éditables, la `spec`, les options des pickers selon elle, les `refs`,
les pins en lecture, les langues) — la page n'en recopie aucune règle. Les
textes sont ceux de la Fiche perso : l'aperçu par `POST /api/guides/preview`
(`previewInline`, UNE requête pour tous les textes du sous-onglet montré, 400 ms
après la dernière frappe, dans la langue de la savebar), « Traduire » par
`POST /api/translate` qui ÉCRASE les cinq langues des textes anglais de
l'onglet. La savebar compte les SOUS-ONGLETS (par version) qui diffèrent du
disque, le brouillon nettoyé comme le store l'écrirait (une section sans
conseil, un groupe vide, une équipe sans slot ne comptent pas) ; `pinned` ne
part que si la page a dépinglé. « Enregistrer » envoie TOUT à `POST
/api/guides` (`saveGuide`) : `was` — le brouillon et le meta chargés — contre
le disque (`stale` : relu tel quel), chaque texte contrôlé (tags inline par
la résolution du site, l'anglais), les noms de persos contre le roster, ce que
le store exigerait (intro, combat, clé de version), un écart SITUÉ (version,
onglet, ligne, champ : la saisie reste, la ligne cerclée, le point rouge) ;
puis `saveGuideDraft` (toutes les versions, et le `hidden` de chacune dans son
`version.json`), `patchGuideMetaFields` (titre, description, `hidden`,
`updating`), ce qui a bougé lu de git, le stamp de `meta.updated`
si un fichier hors archive a bougé, UN commit `chore(guides): <cat>/<slug>`
du dossier modifié et du meta ; rien n'a bougé : rien n'est committé. « ＋
version » (`POST /api/guides/version`) écrit le dossier SANS committer, refuse
tant que des changements attendent, puis propose le Journal du site. Un guide
GÉNÉRAL envoie ses données entières à `POST /api/guides/general`
(`saveGeneralGuide` : `was` contre le store, chaque champ contrôlé sur la
forme — textes et tags, noms dans le roster sauf un perso « pas encore
sorti », paliers pleins, priorités, grilles —, un écart situé à sa clé, puis
le store de l'admin, le stamp, UN commit `chore(guides): general-guides/<slug>`
— pour les shops, le curé, le dérivé et l'éditorial dedans) ; la savebar y
compte les ONGLETS qui diffèrent du disque, les données nettoyées comme le
store les écrirait (un texte facultatif vide, une case décochée ne comptent
pas). L'import (`POST /api/guides/import`, `importContributionAction`) remet
le JSON tel quel à `importContribution` de l'admin puis committe ce qu'il a
écrit, `chore(guides): import <kind>`. Un autre guide, ou quitter l'onglet,
avec des changements en attente : sur confirmation (`canLeave`). Propres à
l'onglet, dans `tabs/guides.css` : `.gd-cats`, `.gd-cat`, `.gd-tier`
(`-head`), `.gd-open`, `.gd-slug`, `.gd-row`, `.gd-state`, `.gd-site`, `.gd-head`,
`.gd-id`, `.gd-traits`, `.gd-pv-lang`, `.gd-seg` (le segmenté, recopié),
`.gd-tabs`, `.gd-versions`, `.gd-vtabs`, `.gd-addv`, `.gd-note`, `.gd-stack`,
`.gd-cols`, `.gd-wide`, `.gd-card`, `.gd-body`, `.gd-foot`, `.gd-err`,
`.gd-ko`, `.gd-text`, `.gd-trs`, `.gd-pv` (ses segments `.pv-*` sont dans
`pv.css`), `.gd-battle`, `.gd-dungeons`, `.gd-pin`, `.gd-pn`,
`.gd-heroes`, `.gd-hero`, `.gd-slots`, `.gd-slot`, `.gd-group`,
`.gd-videos`, `.gd-vt` ; pour les pickers en lignes, sous `.hp-modal` :
`.gd-pico`, `.gd-pk`, `.gd-pname`, `.gd-pid` ; pour les guides généraux (F19) :
`.gd-field` (`-inline`, `-text`, `-hero`, `-check`), `.gd-entry`, `.gd-sub`,
`.gd-nested`, `.gd-rows`, `.gd-prod` (`-row`, `-item`, `-name`, `-cost`,
`-limit`), `.gd-rank` (`-n`), `.gd-prio`, `.gd-impact`, `.gd-gen-text`, et
`.drop.busy` pour l'import.

## Outils — croquis

### Noms (1200 px, fait — B34)

Le nom court d'affichage et les alias de recherche d'un perso, les deux outils
de l'admin en un onglet. Croquis du rendu :

```
.head  Noms — Le nom court d'affichage d'un perso et ses alias de recherche…
.savebar   2 persos modifiés · 1 refus   [Annuler] [Enregistrer]   (un lot : tous les persos modifiés, pas seulement celui à l'écran)
.card.n-cols — deux colonnes (320 px | le reste ; l'une sous l'autre sous 900 px)
  gauche .n-side : [Chercher un perso…] [État ▾ : À traiter (défaut) · Nom court trop long · Avec nom court · Avec alias · Tous]
                   « 3 à traiter sur 129 »
                   la liste (elle défile dans sa colonne), une ligne = un bouton : vignette 32 px · nom EN · badge d'état · point
                     badge : « déborde » (ko) = à traiter ; « court trop long » (warn) ; « court » (ok) = un nom court qui tient ; rien quand tout tient
                     point : accent = modifié, pas enregistré ; rouge = refusé au dernier enregistrement
                     tri : à traiter, puis court trop long, puis par nom ; le perso ouvert garde sa ligne hors du filtre d'état
                   .empty « Aucun perso à traiter… » quand la liste est vide
  droite .n-sheet (le perso choisi, `#names/<id>` ; avant, un .empty « Choisir un perso dans la liste. »)
     vignette 56 px · nom EN · ses badges (l'état, « refusé : le disque avait changé », « modifié »)
     p.hint  la règle : le nom court là où le nom complet ne tient pas sur deux lignes de 80 px ; sans valeur, l'anglais sert
     table  Langue | Nom complet + badge « tient » (ok) / « déborde » (ko) | Nom court : [input 22ch, placeholder = le nom complet] puis le verdict du nom court EFFECTIF
            verdict : badge « tient » / « déborde » / « — » (aucun nom court) / « … » (le serveur n'a pas encore jugé) ; champ vide = « = en : S.Regina » atténué devant le badge
     Alias de recherche  « Déjà cherchable » : .chip.base (atténués, sans croix)
                         « Alias (n) » : un cadre de champ (.n-box) — .chip.alias (accent, ✕), .chip.alias.warn + title « déjà cherchable sans cet alias », puis l'input « + alias (Entrée, virgule)… »
                         Entrée ou virgule ajoute, Retour arrière sur champ vide retire le dernier, ✕ retire ; le texte encore dans le champ part avec « Enregistrer »
```

Le verdict vient du serveur, jamais de la page : `/api/names/state` le donne
pour le disque (la liste et les badges d'état ne bougent donc qu'après
« Enregistrer », quand l'état est relu), `POST /api/names/fit` pour la saisie
— 300 ms après la dernière frappe, les noms courts effectifs du perso en une
requête, gardés par texte. Le point d'une ligne et le badge « modifié » suivent
la saisie aussitôt. Quitter l'onglet avec des persos en attente demande
confirmation (`canLeave`), comme la Fiche perso.

### Web Vitals (1200 px, fait — 17/12)

LCP, INP et CLS au P75, mesurés chez les visiteurs (Cloudflare Web
Analytics), et les pages à optimiser d'abord. Rien ne s'écrit.

```
.head  Web Vitals — Ce que les visiteurs mesurent, au P75…
.card.pad  .form [Période du détail ▾ 30 | 7 jours] [Appareil ▾] [Langue ▾] [Vues minimum 500] [Lire chez Cloudflare] (primary) ; dessous : robots exclus ou compris, ou ce qui manque
.card  table : P75 | LCP | INP | CLS | Vues mesurées — 7 jours, 30 jours, puis « Par appareil », « Par langue » sur la période du détail
.card  « Les plus lentes à s'afficher (LCP) » : badge · la page (un lien) · vues — 20 au plus
.card  « Les plus lentes à répondre (INP) » : de même
```

Les badges suivent les seuils de Google : `ok` jusqu'à 2,5 s / 200 ms / 0,1,
`ko` au-delà de 4 s / 500 ms / 0,25, `warn` entre les deux, `off` sans mesure.
`GET /api/web-vitals/state` dit ce qui manque dans `.env.local`, sans rien
demander à Cloudflare ; `GET /api/web-vitals?days=&device=&host=` est une
lecture réelle : le premier clic sur le bouton, puis chaque changement de
filtre. Les 500 pages les plus vues sont lues, la page les trie et retire
celles sous « Vues minimum » (`ui/web-vitals.mjs`) : 500 d'office, soit une
cinquantaine de mesures réelles, Cloudflare n'en gardant qu'une sur dix environ. Un chemin est compté
toutes langues confondues, sauf langue choisie (la langue est un sous-domaine).
