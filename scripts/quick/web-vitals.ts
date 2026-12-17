/**
 * web-vitals — l'onglet « Web Vitals » : LCP, INP et CLS au P75 mesurés chez les
 * visiteurs (Cloudflare Web Analytics), et les pages à optimiser d'abord.
 *
 * Une lecture = UNE requête : les P75 sur 7 et 30 jours, puis, pour la période
 * choisie, le découpage par appareil et par hôte (la langue est un sous-domaine)
 * et les pages les plus vues. La page trie ces pages par lenteur
 * (`ui/web-vitals.mjs`) : trier à la source ferait remonter celles vues une fois.
 */
import { LANGUAGES, LANGS, type Lang } from '@/lib/i18n/config';
import { micros, num, rumRead, type CloudflareConfig, type Fetch, type RumRow } from './cloudflare';
import type { VitalsRow } from './ui/web-vitals.mjs';

const DATASET = 'rumWebVitalsEventsAdaptiveGroups';
export const P75 =
  'count quantiles { largestContentfulPaintP75 interactionToNextPaintP75 cumulativeLayoutShiftP75 }';
/** Les pages lues, les plus vues d'abord. */
const PAGES = 500;

export interface VitalsQuery {
  days: 7 | 30;
  /** Une valeur de `deviceType` telle que l'API la rend, ou vide. */
  device: string;
  /** Un hôte (`fr.outerpedia.com`), ou vide. */
  host: string;
}

/** Ce que la page demande (`?days=7&device=…&host=…`) ; `null` si ce n'en est pas une. */
export function parseVitalsQuery(params: URLSearchParams): VitalsQuery | null {
  const days = params.get('days') ?? '30';
  const device = params.get('device') ?? '';
  const host = params.get('host') ?? '';
  // Les deux valeurs finissent dans le texte de la requête GraphQL.
  if (!/^[\w -]{0,40}$/.test(device) || !/^[a-z0-9.-]{0,100}$/i.test(host)) return null;
  return days === '7' || days === '30' ? { days: days === '7' ? 7 : 30, device, host } : null;
}

/** La langue d'un hôte du site : son sous-domaine, l'anglais sur le domaine nu ; `null` ailleurs. */
export const hostLang = (host: string): Lang | null =>
  LANGS.find(
    (l) => host === [LANGUAGES[l].subdomain, 'outerpedia.com'].filter(Boolean).join('.'),
  ) ?? null;

/** Le libellé d'un hôte : sa langue, sinon l'hôte tel quel. */
export function hostLabel(host: string): string {
  const lang = hostLang(host);
  return lang ? LANGUAGES[lang].abbrev : host;
}

/** Une ligne de Web Vitals, unités converties ; `key` = sa valeur de `dimension`. */
export const vitalsRow = (row: RumRow | undefined, dimension = ''): VitalsRow => {
  const cls = num(row?.quantiles?.cumulativeLayoutShiftP75);
  return {
    key: dimension ? String(row?.dimensions?.[dimension] ?? '') : '',
    views: num(row?.count) ?? 0,
    lcp: micros(row?.quantiles?.largestContentfulPaintP75),
    inp: micros(row?.quantiles?.interactionToNextPaintP75),
    cls: cls === null || cls < 0 ? null : Math.round(cls * 1000) / 1000,
  };
};

/** `GET /api/web-vitals`. Le découpage et les pages suivent les filtres, comme les totaux. */
export async function webVitals(
  config: CloudflareConfig,
  { days, device, host }: VitalsQuery,
  opts?: { now?: Date; fetcher?: Fetch },
) {
  const more =
    (device ? `, deviceType: ${JSON.stringify(device)}` : '') +
    (host ? `, requestHost: ${JSON.stringify(host)}` : '');
  const { data, botsExcluded } = await rumRead(
    config,
    (filter) => {
      const by = (alias: string, dimension: string, limit: number) =>
        `${alias}: ${DATASET}(limit: ${limit}, orderBy: [count_DESC], filter: ${filter(days, more)}) { dimensions { ${dimension} } ${P75} }`;
      return [
        `week: ${DATASET}(limit: 1, filter: ${filter(7, more)}) { ${P75} }`,
        `month: ${DATASET}(limit: 1, filter: ${filter(30, more)}) { ${P75} }`,
        by('devices', 'deviceType', 10),
        by('hosts', 'requestHost', 20),
        by('pages', 'requestPath', PAGES),
      ].join('\n');
    },
    opts,
  );
  const rows = (name: string, dimension: string) =>
    (data[name] ?? []).map((r) => vitalsRow(r, dimension)).filter((r) => r.key);
  return {
    days,
    botsExcluded,
    week: vitalsRow(data.week?.[0]),
    month: vitalsRow(data.month?.[0]),
    devices: rows('devices', 'deviceType'),
    hosts: rows('hosts', 'requestHost').map((r) => ({ ...r, label: hostLabel(r.key) })),
    pages: rows('pages', 'requestPath'),
  };
}
