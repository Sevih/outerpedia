/**
 * quick/ui/build-name — le nom d'un build, recalculé à l'écran pendant qu'on
 * l'édite. Double de `buildName` (src/lib/gear-build-name.ts, qui dit la
 * règle) : la page ne charge que du JavaScript nu. `build-name.test.ts` tient
 * les deux ensemble sur tous les builds du fichier.
 */

/**
 * @param {readonly (readonly { set: string }[])[]} combos
 * @param {readonly string[]} tags
 * @param {{ set: (id: string) => string, tag: (tag: string) => string, mix: (set: string) => string }} words
 * @returns {string}
 */
export function buildName(combos, tags, words) {
  const [first = [], ...others] = combos.map((c) => c.map((p) => p.set));
  const common = first.find((id) => others.every((c) => c.includes(id)));
  const base = !others.length
    ? first.map(words.set).join(' + ')
    : common === undefined
      ? ''
      : words.mix(words.set(common));
  const extra = tags.map(words.tag).join(' / ');
  return base && extra ? `${base} (${extra})` : base || extra;
}
