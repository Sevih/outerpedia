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

/** La part de `n` qu'est ce que deux lignes ont en commun ; 0 si l'une est vide. */
const share = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ n) =>
  a && b ? likeness(a, b) / n : 0;
/** Retouchée sur place : la moitié de la plus courte est restée. */
const retouched = (/** @type {string} */ a, /** @type {string} */ b) =>
  share(a, b, Math.min(a.length, b.length)) >= 0.5;
/** Retouchée ET déplacée : presque la même ligne. */
const moved = (/** @type {string} */ a, /** @type {string} */ b) =>
  share(a, b, Math.max(a.length, b.length)) >= 0.7;

/**
 * Pose les lignes `lines` (la langue `def`) dans `list`, EN PLACE : les objets sont
 * gardés, c'est à eux que la page rattache ses traductions.
 *
 * - une ligne d'anglais inchangé garde son entrée, où qu'elle soit ;
 * - une ligne retouchée sur place (entre les mêmes voisines) garde la sienne ;
 * - retouchée ET déplacée du même geste, elle ne la garde que si une seule ancienne
 *   ligne lui ressemble, et qu'elle est seule à lui ressembler ;
 * - toute autre ligne est nouvelle, sans traduction : mieux vaut en redemander une que
 *   montrer celle d'une autre.
 *
 * Une entrée retirée reste de côté : recollée telle quelle, elle retrouve la sienne.
 *
 * @param {Record<string, string>[]} list
 * @param {string[]} lines
 * @param {string} def
 */
export function alignLines(list, lines, def) {
  const old = [...list];
  const en = (/** @type {Record<string, string>} */ t) => t[def] ?? '';
  const spare = spares.get(list) ?? new Map();
  spares.set(list, spare);

  /** Pour chaque ligne, le rang de son ancienne entrée. @type {(number | undefined)[]} */
  const from = lines.map(() => undefined);
  const left = new Set(old.keys());
  const take = (/** @type {number} */ i, /** @type {number} */ o) => {
    from[i] = o;
    left.delete(o);
  };
  // L'anglais inchangé : par les deux bouts d'abord (des lignes identiques gardent
  // chacune la leur), puis où qu'il soit.
  let head = 0;
  while (head < old.length && head < lines.length && en(old[head]) === lines[head])
    take(head, head++);
  for (
    let i = lines.length - 1, o = old.length - 1;
    i >= head && o >= head && en(old[o]) === lines[i];
    i--, o--
  )
    take(i, o);
  lines.forEach((line, i) => {
    if (from[i] !== undefined || !line) return;
    const o = [...left].find((k) => en(old[k]) === line);
    if (o !== undefined) take(i, o);
  });
  /** @type {(Record<string, string> | undefined)[]} */
  const back = lines.map((line, i) => {
    if (from[i] !== undefined || !line || !spare.has(line)) return undefined;
    const t = spare.get(line);
    spare.delete(line);
    return t;
  });

  // Sur place : les lignes nouvelles entre deux lignes gardées, face aux anciennes entrées
  // que ces deux-là encadraient.
  const free = () => [...lines.keys()].filter((i) => from[i] === undefined && !back[i]);
  /** @type {Map<string, { lo: number, hi: number, rows: number[] }>} */
  const gaps = new Map();
  for (const i of free()) {
    const lo = from.slice(0, i).findLast((o) => o !== undefined) ?? -1;
    const hi = from.slice(i + 1).find((o) => o !== undefined) ?? old.length;
    const key = `${lo} ${hi}`;
    const gap = gaps.get(key) ?? { lo, hi, rows: [] };
    gap.rows.push(i);
    gaps.set(key, gap);
  }
  for (const { lo, hi, rows } of gaps.values()) {
    const olds = [...left].filter((o) => o > lo && o < hi);
    const now = rows.map((i) => lines[i]);
    const had = olds.map((o) => en(old[o]));
    const pairs =
      rows.length > olds.length
        ? match(had, now).map((r, k) => [rows[r], olds[k]])
        : match(now, had).map((k, r) => [rows[r], olds[k]]);
    for (const [i, o] of pairs) if (retouched(lines[i], en(old[o]))) take(i, o);
  }
  // Déplacée ET retouchée : seulement sans hésitation possible, dans les deux sens.
  const rows = free();
  const olds = [...left];
  for (const i of rows) {
    const like = olds.filter((o) => moved(lines[i], en(old[o])));
    if (like.length === 1 && rows.filter((k) => moved(lines[k], en(old[like[0]]))).length === 1)
      take(i, like[0]);
  }

  const next = lines.map((line, i) => {
    const o = from[i];
    const t = (o === undefined ? back[i] : old[o]) ?? {};
    t[def] = line;
    return t;
  });
  for (const o of left) {
    const t = old[o];
    if (en(t) && Object.keys(t).some((l) => l !== def && t[l]?.trim())) spare.set(en(t), t);
  }
  list.splice(0, list.length, ...next);
}
