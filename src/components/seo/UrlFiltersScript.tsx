'use client';

import { URL_FILTERS_SCRIPT } from '@/lib/url-filters-gate';

/**
 * Script du masque des listes filtrées (`url-filters-gate`), à poser en tête de
 * `<body>`. Il ne sert qu'au HTML servi. Rendu par le navigateur (changement de
 * langue, qui remonte le layout), il ne tournerait pas et React le signale en
 * console : il y devient un bloc de texte inerte. D'où le composant client et
 * l'écart de `type` à l'hydratation, voulu (motif de la doc de Next, « Preventing
 * flash before hydration »).
 */
export function UrlFiltersScript() {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: URL_FILTERS_SCRIPT }}
    />
  );
}
