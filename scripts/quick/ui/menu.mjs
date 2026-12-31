/**
 * Le menu de quick : ses groupes et ses écrans, dans l'ordre du menu latéral. Un
 * écran = une section de la page (`tab-<id>`) ; `label` est son titre, `sub` la
 * phrase à côté du titre, `help` ce que montre le bouton « Aide ». `wide` : l'écran
 * prend toute la largeur ; `split` : une liste et une fiche côte à côte, chacune son
 * défilement. Le premier écran est celui que la page ouvre.
 *
 * @typedef {{ id: string, label: string, sub: string, help: string[], wide?: true, split?: true }} Screen
 * @typedef {{ id: string, label: string, sections: Screen[] }} Group
 */

/** @type {Group[]} */
export const GROUPS = [
  {
    id: 'home',
    label: 'Accueil',
    sections: [
      {
        id: 'dashboard',
        label: 'Tableau de bord',
        sub: 'Ce qui t’attend aujourd’hui',
        help: [
          '« À faire » ne montre que ce qui demande un geste : un clic ouvre l’écran au bon endroit.',
          '« Fiches à compléter » : un clic liste les héros à qui il manque ce champ.',
          'Les jours se comptent en UTC.',
        ],
      },
      {
        id: 'patch',
        label: 'Patch',
        wide: true,
        sub: 'Mettre le site à jour après un patch du jeu',
        help: [
          'Les quatre étapes se font dans l’ordre ; la suivante s’ouvre seule, un clic sur un titre ouvre la sienne.',
          '« Appliquer » se défait par git tant que rien n’est poussé.',
          '« Android » lit la version du téléphone au lieu de Steam.',
          'Rien ne part en ligne avant « Pousser ».',
        ],
      },
    ],
  },
  {
    id: 'content',
    label: 'Contenu',
    sections: [
      {
        id: 'character',
        label: 'Fiches héros',
        wide: true,
        split: true,
        sub: 'Rangs, textes, skills et builds de chaque héros',
        help: [
          'Rien ne part avant « Enregistrer » ; le site change après « Pousser ».',
          '« Enregistrer » envoie d’un coup la fiche, le nom court et les builds. Si l’un est refusé, sa saisie reste et la barre le nomme.',
          'Pros et cons : une ligne par point. Les traductions suivent leur ligne ; « Traduire » remplit celles qui manquent.',
          'Un tag que le site ne connaît pas sort en rouge dans le rendu.',
          'Retirer un effet d’un skill ne change que l’affichage du site, jamais la donnée du jeu.',
          'Un point jaune sur un onglet : un champ encore vide. « Il manque » liste les héros concernés.',
        ],
      },
      {
        id: 'guides',
        label: 'Guides',
        wide: true,
        split: true,
        sub: 'Les guides du site, leurs versions et leurs textes',
        help: [
          'Une ligne = un conseil. L’anglais porte la structure ; « Traduire » remplit les autres langues, à relire.',
          '« Enregistrer » envoie tout le guide ; sa date se met à jour en même temps.',
          'Les guides écrits dans le code ne s’éditent pas ici.',
          'Un guild raid s’édite par version, au nouveau format seulement ; les anciennes versions se lisent.',
          'Présentation et combat valent pour toutes les versions ; le reste est celui de la version choisie.',
          'Une contribution (le JSON d’un outil /contribute) se glisse n’importe où sur cet écran : fusionnée, traduite et enregistrée d’un coup.',
        ],
      },
      {
        id: 'effects',
        label: 'Effets',
        wide: true,
        split: true,
        sub: 'Les buffs et debuffs du glossaire',
        help: [
          'Le jeu fournit le texte ; ce que tu changes ici s’affiche à la place. Un champ vidé reprend le texte du jeu.',
          'La recherche lit le nom dans toutes les langues, l’id et les clés des tags.',
          'Un effet créé (＋) sert à une mécanique que le jeu ne nomme pas. Il lui faut au moins un nom anglais.',
        ],
      },
      {
        id: 'monsters',
        label: 'Monstres',
        wide: true,
        split: true,
        sub: 'Les effets affichés sur les skills des monstres',
        help: [
          'Les monstres utilisés par un guide viennent en premier. Les stages d’un même boss tiennent sur une ligne ; le stage se choisit dans sa fiche.',
          'Retirer un effet ne change que l’affichage du site, jamais la donnée du jeu.',
          'Un réglage de skill vaut pour tous les monstres qui le portent.',
        ],
      },
      {
        id: 'items',
        label: 'Items',
        wide: true,
        split: true,
        sub: 'Gemmes, matériaux, présents, monnaies et costumes',
        help: [
          'Seul ce que tu changes est gardé ; le reste vient du jeu. Un champ vidé reprend le texte du jeu.',
          '« Images à rattacher » : des images du jeu qu’aucun item n’utilise encore. Un clic en crée l’item.',
          '« Prendre » remplit un champ dans toutes les langues, d’après la clé d’un texte du jeu.',
          'Un item créé (＋) a besoin d’au moins un nom anglais ; vidé puis enregistré, il disparaît.',
        ],
      },
    ],
  },
  {
    id: 'publication',
    label: 'Publication',
    sections: [
      {
        id: 'coupons',
        label: 'Codes promo',
        sub: 'En ligne moins de 10 minutes après l’ajout',
        help: [
          'Un code ajouté part tout de suite en ligne, puis s’enregistre. « Pousser » reconstruit aussi le site.',
          'Plusieurs récompenses : « ＋ Récompense » après chacune.',
        ],
      },
      {
        id: 'banners',
        label: 'Bannières',
        sub: 'Les recrutements affichés sur l’accueil du site',
        help: [
          '« Enregistrer » met la liste en ligne en moins de 10 minutes.',
          'Les bannières que le jeu annonce et qui manquent ici apparaissent en tête.',
        ],
      },
      {
        id: 'events',
        label: 'Événements',
        split: true,
        sub: 'Les événements communautaires du site',
        help: [
          'L’état (à venir, en cours, terminé) se déduit des dates, en UTC.',
          'Un événement à venir n’affiche que sa famille et sa date, sauf si « Dévoiler avant le début » est coché. Un brouillon n’est jamais publié.',
          '« Enregistrer » met la liste en ligne en moins de 10 minutes, sans « Pousser ».',
          'Les images se posent à la main dans data/editorial/events, puis partent avec le commit.',
        ],
      },
      {
        id: 'changelog',
        label: 'Journal du site',
        split: true,
        sub: 'Les nouveautés annoncées sur l’accueil et /changelog',
        help: [
          'Une entrée n’est en ligne qu’après « Pousser », à sa date si elle est dans le futur : le site lit le journal au build.',
        ],
      },
      {
        id: 'monthly-report',
        label: 'Rapport mensuel',
        wide: true,
        sub: 'Le mail du mois : nouveautés, guides, trafic',
        help: [
          'Quick n’envoie rien : ouvre le mail dans Thunderbird, envoie-le, puis marque-le comme envoyé. La période suivante repart de là.',
          'Un chiffre laissé vide n’apparaît pas dans le mail.',
        ],
      },
      {
        id: 'comics',
        label: '4-comics',
        sub: 'Ajouter des planches à la galerie',
        help: [
          'La langue se lit dans le nom du fichier (_EN, _JP, _KR) ; sinon, c’est la langue par défaut.',
          'Un seul envoi pour toutes les planches, visibles aussitôt dans la galerie.',
        ],
      },
      {
        id: 'discord',
        label: 'Discord',
        wide: true,
        sub: 'Écrire un message posté par le bot',
        help: [
          'Aucune mention ne notifie. Rien n’est enregistré ni poussé.',
          '« Proposer un brouillon » résume la note officielle choisie.',
        ],
      },
    ],
  },
  {
    id: 'data',
    label: 'Données',
    sections: [
      {
        id: 'ranks',
        label: 'Rangs',
        wide: true,
        sub: 'Les notes des tier lists, tous les héros à la fois',
        help: [
          'Clique une lettre pour la changer, ou va dessus avec Tab et tape S, A, B, C, D, E.',
          'Les cases modifiées sont entourées en jaune ; tout part d’un seul enregistrement.',
          'Le chevron ouvre les rangs par étoiles d’un héros.',
          'Les tier lists changent après « Pousser ».',
        ],
      },
      {
        id: 'gamedata',
        label: 'Tables du jeu',
        split: true,
        sub: 'Les données brutes du jeu, en lecture seule',
        help: [
          'Les tables que notre code lit viennent en premier, avec les fichiers qui s’en servent.',
        ],
      },
      {
        id: 'extractor',
        label: 'Extraction',
        wide: true,
        sub: 'Ce que le dernier patch du jeu change',
        help: [
          '« Intégrer » écrit la fiche dans les données du site et l’enregistre.',
          'Un monstre peut aussi se figer : les guides gardent alors l’ancienne version.',
          'Les images mises en place partent avec l’étape « Committer » de Patch.',
        ],
      },
    ],
  },
  {
    id: 'tools',
    label: 'Outils',
    sections: [
      {
        id: 'names',
        label: 'Noms courts',
        sub: 'Les noms trop longs pour la carte d’un héros',
        help: [
          'Un nom court s’affiche sous la carte quand le nom complet ne tient pas.',
          'Les alias servent à la recherche du site.',
        ],
      },
      {
        id: 'web-vitals',
        label: 'Vitesse du site',
        sub: 'Le temps d’affichage mesuré chez les visiteurs',
        help: [
          'Trois visites sur quatre font mieux que le chiffre affiché.',
          'LCP : quand le contenu principal apparaît. INP : réaction au clic. CLS : ce qui bouge pendant le chargement.',
        ],
      },
    ],
  },
];

/** Un écran, par son id. */
export const screenOf = (/** @type {string} */ id) =>
  GROUPS.flatMap((g) => g.sections).find((s) => s.id === id);
