/**
 * Une liste éditée en UN bloc de texte (une ligne = une entrée) : chaque entrée
 * porte ses traductions, et les garde quand des lignes s'insèrent, s'effacent ou se
 * déplacent autour d'elle. Pur, pour être testé sans page.
 */

/** Les entrées retirées d'une liste, par leur anglais : coupées puis recollées, elles reviennent. */
const spares = new WeakMap();

/** Ce que deux lignes ont en commun, au début et à la fin. */
function likeness(/** @type {string} */ a, /** @type {string} */ b) {
  const max = Math.min(a.length, b.length);
  let head = 0;
  while (head < max && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < max - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return head + tail;
}

/**
 * Marie chaque élément de `few` à un élément de `many`, sans croiser : le plus
 * ressemblant, le premier à égalité. Rend les rangs dans `many`.
 *
 * @param {string[]} few
 * @param {string[]} many
 */
function match(few, many) {
  let from = 0;
  return few.map((text, i) => {
    const last = many.length - (few.length - i);
    let best = from;
    for (let k = from + 1; k <= last; k++)
      if (likeness(text, many[k]) > likeness(text, many[best])) best = k;
    from = best + 1;
    return best;
  });
}

/**
 * Pose les lignes `lines` (la langue `def`) dans `list`, EN PLACE : les objets sont
 * gardés, c'est à eux que la page rattache ses traductions. Une ligne d'anglais
 * inchangé garde son entrée où qu'elle soit ; entre les deux, une ligne retouchée
 * garde la sienne, reconnue à sa ressemblance quand des lignes s'ajoutent ou s'effacent
 * du même geste, au rang sinon ; une ligne de plus est nouvelle, sans traduction.
 *
 * @param {Record<string, string>[]} list
 * @param {string[]} lines
 * @param {string} def
 */
export function alignLines(list, lines, def) {
  const old = [...list];
  const en = (/** @type {Record<string, string>} */ t) => t[def] ?? '';
  let head = 0;
  while (head < old.length && head < lines.length && en(old[head]) === lines[head]) head++;
  let tail = 0;
  while (
    tail < old.length - head &&
    tail < lines.length - head &&
    en(old[old.length - 1 - tail]) === lines[lines.length - 1 - tail]
  )
    tail++;

  const pool = old.slice(head, old.length - tail);
  const typed = lines.slice(head, lines.length - tail);
  const spare = spares.get(list) ?? new Map();
  spares.set(list, spare);
  /** @type {(Record<string, string> | undefined)[]} */
  const kept = typed.map((line) => {
    const i = line ? pool.findIndex((t) => en(t) === line) : -1;
    return i < 0 ? undefined : pool.splice(i, 1)[0];
  });
  typed.forEach((line, i) => {
    if (kept[i] || !line || !spare.has(line)) return;
    kept[i] = spare.get(line);
    spare.delete(line);
  });
  const free = typed.flatMap((_, i) => (kept[i] ? [] : [i]));
  const words = free.map((i) => typed[i]);
  const had = pool.map(en);
  const pairs =
    free.length > pool.length
      ? match(had, words).map((f, p) => [f, p])
      : match(words, had).map((p, f) => [f, p]);
  for (const [f, p] of pairs) kept[free[f]] = pool[p];
  const taken = new Set(pairs.map(([, p]) => p));
  const middle = typed.map((line, i) => {
    const t = kept[i] ?? {};
    t[def] = line;
    return t;
  });
  for (const t of pool.filter((_, p) => !taken.has(p)))
    if (en(t) && Object.keys(t).some((l) => l !== def && t[l]?.trim())) spare.set(en(t), t);

  list.splice(0, list.length, ...old.slice(0, head), ...middle, ...old.slice(old.length - tail));
}
