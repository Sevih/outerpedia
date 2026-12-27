/**
 * Une liste éditée en UN bloc de texte (une ligne = une entrée) : chaque entrée
 * porte ses traductions, et les garde quand des lignes s'insèrent, s'effacent ou se
 * déplacent autour d'elle. Pur, pour être testé sans page.
 */

/** Les entrées retirées d'une liste, par leur anglais : coupées puis recollées, elles reviennent. */
const spares = new WeakMap();

/**
 * Pose les lignes `lines` (la langue `def`) dans `list`, EN PLACE : les objets sont
 * gardés, c'est à eux que la page rattache ses traductions. Une ligne d'anglais
 * inchangé garde son entrée où qu'elle soit ; entre les deux, une ligne retouchée
 * garde celle de son rang ; une ligne de plus est nouvelle, sans traduction.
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
  const middle = typed.map((line, i) => {
    if (kept[i]) return kept[i];
    if (line && spare.has(line)) {
      const back = spare.get(line);
      spare.delete(line);
      return back;
    }
    const t = pool.shift() ?? { [def]: '' };
    t[def] = line;
    return t;
  });
  for (const t of pool)
    if (en(t) && Object.keys(t).some((l) => l !== def && t[l]?.trim())) spare.set(en(t), t);

  list.splice(0, list.length, ...old.slice(0, head), ...middle, ...old.slice(old.length - tail));
}
