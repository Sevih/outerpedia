import { useLayoutEffect } from 'react';
import { URL_FILTERS_ATTR } from '@/lib/url-filters-gate';

/**
 * Montre les zones `.url-filtered` dès que `settled` : filtres de l'URL lus ET
 * rendus (valeurs différées comprises). Effet de layout : l'attribut tombe dans
 * le même cadre que le DOM filtré, jamais avant. Cf. `@/lib/url-filters-gate`.
 */
export function useUrlFiltersReveal(settled: boolean): void {
  useLayoutEffect(() => {
    if (settled) document.documentElement.removeAttribute(URL_FILTERS_ATTR);
  }, [settled]);
}
