/**
 * Recolle un titre et un nom nu — la SEULE façon d'obtenir le nom complet.
 *
 * Module SANS DONNÉES, exprès : des composants client l'appellent, et l'importer
 * de `data/characters.ts` leur faisait embarquer les tables de tous les persos
 * (285 Ko compressés). Gardé par `client-bundle.test.ts`.
 */
export function joinDisplayName(prefix: string | null | undefined, base: string): string {
  return prefix ? `${prefix} ${base}` : base;
}
