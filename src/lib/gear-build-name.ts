/**
 * Le NOM d'un build d'équipement recommandé, calculé depuis ses sets : il ne
 * s'écrit pas dans `gear-reco.json` (règle validée par Sevih le 28/12/2026).
 *
 *   - un set de 4 pièces : son nom (« Penetration ») ;
 *   - deux sets de 2 pièces : les deux (« Immunity + Swiftness ») ;
 *   - plusieurs combos au choix : leur set commun et « mix » (« Penetration mix ») ;
 *   - ce que les sets ne disent pas, entre parenthèses (« Speed (PvP) ») : les
 *     mentions du build (`GearBuild.tags`), seules quand les combos n'ont aucun
 *     set commun (« DPS »).
 *
 * PUR : des ids de sets en entrée, les mots donnés par l'appelant.
 * `scripts/quick/ui/build-name.mjs` en est le double pour la page de quick,
 * tenu par `scripts/quick/build-name.test.ts`.
 */

/** Les mots d'un nom de build, dans une langue. */
export interface BuildNameWords {
  /** Nom court d'un set, par id. */
  set: (id: string) => string;
  /** Libellé d'une mention. */
  tag: (tag: string) => string;
  /** « {set} mix ». */
  mix: (set: string) => string;
}

/** Nom d'un build ; vide quand ni ses sets ni ses mentions ne le nomment. */
export function buildName(
  combos: readonly (readonly { set: string }[])[],
  tags: readonly string[],
  words: BuildNameWords,
): string {
  const sets = combos.map((c) => c.map((p) => p.set));
  const [first = [], ...others] = sets;
  const common = first.find((id) => others.every((c) => c.includes(id)));
  const base = !others.length
    ? first.map(words.set).join(' + ')
    : common === undefined
      ? ''
      : words.mix(words.set(common));
  const extra = tags.map(words.tag).join(' / ');
  return base && extra ? `${base} (${extra})` : base || extra;
}
