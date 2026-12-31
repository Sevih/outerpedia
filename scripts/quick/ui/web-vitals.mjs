/**
 * quick/ui/web-vitals — juger et trier les Web Vitals. PUR ; chargé par l'onglet
 * « Web Vitals » et couvert par les tests, comme `comics-group.mjs`.
 */

/**
 * Une mesure au P75 : `lcp` et `inp` en millisecondes, `cls` sans unité, `null`
 * si rien n'a été mesuré. `key` : la page, l'appareil ou l'hôte ; vide, le total.
 * @typedef {'lcp' | 'inp' | 'cls'} Metric
 * @typedef {{ key: string, views: number, lcp: number | null, inp: number | null, cls: number | null }} VitalsRow
 */

/**
 * Les seuils de Google au P75 (web.dev/vitals) : bon jusqu'au premier COMPRIS,
 * mauvais au-delà du second.
 * @type {Record<Metric, readonly [number, number]>}
 */
export const THRESHOLDS = { lcp: [2500, 4000], inp: [200, 500], cls: [0.1, 0.25] };

/**
 * La classe de badge d'une mesure : `ok`, `warn`, `ko`, ou `off` sans mesure.
 * @param {Metric} metric
 * @param {number | null} value
 */
export function tone(metric, value) {
  if (value === null) return 'off';
  const [good, poor] = THRESHOLDS[metric];
  return value <= good ? 'ok' : value <= poor ? 'warn' : 'ko';
}

/**
 * @param {Metric} metric
 * @param {number | null} value
 */
export function format(metric, value) {
  if (value === null) return '—';
  const two = (/** @type {number} */ n) => n.toFixed(2).replace('.', ',');
  if (metric === 'cls') return two(value);
  return metric === 'lcp' ? `${two(value / 1000)} s` : `${value} ms`;
}

/**
 * Les pages les plus lentes d'abord, parmi celles vues au moins `min` fois : sous
 * ce nombre, un P75 ne veut rien dire. À égalité, la plus vue.
 * @template {VitalsRow} R
 * @param {readonly R[]} pages
 * @param {Metric} metric
 * @param {number} min
 * @param {number} [limit]
 * @returns {R[]}
 */
export function slowest(pages, metric, min, limit = 20) {
  return pages
    .filter((p) => p[metric] !== null && p.views >= min)
    .sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0) || b.views - a.views)
    .slice(0, limit);
}
