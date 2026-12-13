/**
 * Le TRI du pool de la Custom Banner (guide « Free Heroes & Starter Banners »,
 * onglet Custom Banner) : quels héros du pool le guide ne traite pas encore.
 *
 * Un héros du pool est TRAITÉ quand il figure dans un groupe de picks
 * recommandés, ou dans `notRecommended` (vu, écarté exprès). Les autres sont
 * « non traités » : un héros entré dans le pool à un patch l'est d'office. Seuls
 * les 3★ et plus comptent dans l'ALERTE (badge de la liste des guides, en-tête
 * du panneau) : personne ne recommande un 1★ ou un 2★, ils restent montrés,
 * repliés, sans sonner.
 *
 * Module PUR (ni disque, ni store) : le serveur de quick et ses tests le
 * partagent ; la page de quick refait le même calcul en direct sur la saisie.
 */

/** Rareté à partir de laquelle un héros non traité déclenche l'alerte. */
export const CUSTOM_POOL_ALERT_RARITY = 3;

/** Un héros du pool : son nom d'affichage anglais (la clé du guide) et sa rareté de base. */
export interface PoolHero {
  name: string;
  rarity: number;
}

/** Ce que le tri lit du guide : les noms des groupes recommandés, et les écartés. */
export interface CustomBannerNames {
  picks: { names: string[] }[];
  notRecommended: string[];
}

export interface CustomPoolTriage {
  /** Héros du pool dans aucune des deux listes, par rareté décroissante puis nom. */
  untreated: PoolHero[];
  /** Ceux de `untreated` qui sonnent (rareté ≥ `CUSTOM_POOL_ALERT_RARITY`). */
  alert: PoolHero[];
  /** Noms des deux listes qui ne sont plus (ou pas) dans le pool. */
  stray: string[];
}

export function triageCustomPool(pool: PoolHero[], data: CustomBannerNames): CustomPoolTriage {
  const treated = new Set([...data.picks.flatMap((p) => p.names), ...data.notRecommended]);
  const inPool = new Set(pool.map((h) => h.name));
  const untreated = pool
    .filter((h) => !treated.has(h.name))
    .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  return {
    untreated,
    alert: untreated.filter((h) => h.rarity >= CUSTOM_POOL_ALERT_RARITY),
    stray: [...treated].filter((n) => !inPool.has(n)).sort((a, b) => a.localeCompare(b)),
  };
}
