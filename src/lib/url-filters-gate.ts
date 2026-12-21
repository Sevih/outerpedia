/**
 * MASQUE DES LISTES FILTRÉES PAR L'URL (diagnostic perf du 17/12, point 6).
 *
 * `/characters` et les tier lists arrivent du serveur sans filtre (HTML en
 * cache, query ignorée) ; le composant lit l'URL au montage et retire des
 * cartes : décalage mesuré de 0,13 à 0,32 sur un lien partagé. Un script en
 * tête de `<body>` pose `data-url-filters` sur `<html>` AVANT la première
 * peinture quand l'URL porte une de ces clés ; les zones `.url-filtered`
 * restent alors invisibles (globals.css) jusqu'à ce que le composant ait
 * appliqué les filtres et retiré l'attribut (`useUrlFiltersReveal`). Sans
 * JavaScript, la CSS les montre d'elle-même au bout de 3 s.
 */
export const URL_FILTERS_ATTR = 'data-url-filters';

/** Classe des zones masquées tant que les filtres de l'URL ne sont pas appliqués. */
export const URL_FILTERED_CLASS = 'url-filtered';

/**
 * Clés de filtre lues au montage : `TierListBrowser` (q, el, cl, r, role, tr)
 * et `CharactersBrowser` (z, sort, et les anciens params en clair). Une clé de
 * trop ne fait que masquer la grille le temps de l'hydratation.
 */
export const URL_FILTER_KEYS = [
  'q',
  'el',
  'cl',
  'r',
  'role',
  'tr',
  'z',
  'sort',
  'chain',
  'gift',
  'tags',
  'tl',
  'b',
  'd',
  'el2',
  'src',
  'uniq',
  'tb',
] as const;

/** Script en ligne (CSP : `'unsafe-inline'` est permis, cf. next.config.ts). */
export const URL_FILTERS_SCRIPT = `try{var p=new URLSearchParams(location.search);if(${JSON.stringify(
  URL_FILTER_KEYS,
)}.some(function(k){return p.get(k)}))document.documentElement.setAttribute('${URL_FILTERS_ATTR}','')}catch(e){}`;
