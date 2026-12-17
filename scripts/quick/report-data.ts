/**
 * report-data — les chiffres du rapport mensuel : le bloc de trafic du mail ET le
 * PDF, d'UNE seule lecture, pour qu'ils disent la même chose.
 *
 * La période : 30 jours UTC PLEINS, jusqu'à hier. Une fenêtre glissante
 * couperait le premier et le dernier jour de la courbe.
 *
 * Les pages sortent avec leur nom anglais (`pageName`), jamais leur chemin. La
 * mise en page est dans `report-html.ts`, l'impression dans `report-pdf.ts`.
 */
import en from '@/i18n/locales/en';
import { characterDisplayName, getCharacterBySlug } from '@/lib/data/characters';
import { getGuide } from '@/lib/data/guides';
import { LANGUAGES } from '@/lib/i18n/config';
import { EXTRA_PAGES, NAV_ITEMS } from '@/lib/nav';
import {
  daysBefore,
  num,
  rumRead,
  type CloudflareConfig,
  type Fetch,
  type RumRow,
} from './cloudflare';
import type { VitalsRow } from './ui/web-vitals.mjs';
import { hostLang, P75, vitalsRow } from './web-vitals';

const DAYS = 30;
const VIEWS = 'rumPageloadEventsAdaptiveGroups';

/** Une part des pages vues : une langue, un appareil, un pays, une page. */
export interface Share {
  name: string;
  views: number;
}

export interface Report {
  /** Premier et dernier jour UTC couverts, compris. */
  from: string;
  to: string;
  botsExcluded: boolean;
  visits: number | null;
  views: number | null;
  /** Les totaux des 30 jours d'avant ; nuls s'ils n'ont pas pu être lus. */
  previous: { visits: number | null; views: number | null };
  days: { date: string; visits: number }[];
  languages: Share[];
  devices: Share[];
  countries: Share[];
  pages: Share[];
  vitals: VitalsRow;
}

const text = (key: string): string | undefined => (en as Record<string, string>)[key];
const titled = (slug: string): string =>
  slug.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Le nom anglais d'une page du site, d'après son chemin sans langue. */
export function pageName(path: string): string {
  const clean = path.replace(/\/+$/, '');
  if (!clean) return 'Home';
  const nav = [...NAV_ITEMS, ...EXTRA_PAGES].find((p) => p.href === clean);
  const named = nav && text(nav.key);
  if (named) return named;
  const [first, second, third] = clean.slice(1).split('/');
  if (!second) return text(`tools.${first}`)?.replace(' - ', ' ') ?? titled(first);
  if (first === 'characters') {
    const c = getCharacterBySlug(second);
    if (c) return characterDisplayName(c);
  }
  if (first === 'guides') {
    const title = third && getGuide(second, third)?.title.en;
    return title || `${titled(third ?? second)}${third ? '' : ' guides'}`;
  }
  return titled(clean.slice(clean.lastIndexOf('/') + 1));
}

/** Le nom anglais d'une langue ou d'un pays ; `null` pour un code que personne ne connaît. */
function englishName(type: 'language' | 'region', code: string): string | null {
  try {
    const name = new Intl.DisplayNames('en', { type, style: 'short', fallback: 'none' }).of(code);
    return name && !/^Unknown/.test(name) ? name : null;
  } catch {
    return null;
  }
}

const languageName = (host: string): string | null => {
  const lang = hostLang(host);
  return lang && englishName('language', LANGUAGES[lang].htmlLang);
};

/** Les lignes d'un découpage ; celles que `name` ne nomme pas sont laissées. */
const shares = (
  rows: RumRow[] | undefined,
  dimension: string,
  name: (key: string) => string | null,
): Share[] =>
  (rows ?? []).flatMap((r) => {
    const label = name(String(r.dimensions?.[dimension] ?? ''));
    return label ? [{ name: label, views: num(r.count) ?? 0 }] : [];
  });

/** Le trafic et la qualité des 30 derniers jours pleins, et le total des 30 d'avant. */
export async function siteReport(
  config: CloudflareConfig,
  { now = new Date(), fetcher }: { now?: Date; fetcher?: Fetch } = {},
): Promise<Report> {
  // Les deux bornes du filtre sont COMPRISES : finir à la dernière seconde d'hier.
  const midnight = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const end = (daysAgo: number) => ({
    now: new Date(midnight.getTime() - daysAgo * 86_400_000 - 1000),
    fetcher,
  });
  const dates = Array.from({ length: DAYS }, (_, i) => daysBefore(midnight, DAYS - i).slice(0, 10));
  const total = (filter: (days: number) => string) =>
    `total: ${VIEWS}(limit: 1, filter: ${filter(DAYS)}) { count sum { visits } }`;
  const [main, before] = await Promise.all([
    rumRead(
      config,
      (filter) => {
        const by = (alias: string, dimension: string, limit: number) =>
          `${alias}: ${VIEWS}(limit: ${limit}, orderBy: [count_DESC], filter: ${filter(DAYS)}) { count dimensions { ${dimension} } }`;
        return [
          total(filter),
          `days: ${VIEWS}(limit: ${DAYS + 1}, orderBy: [date_ASC], filter: ${filter(DAYS)}) { sum { visits } dimensions { date } }`,
          by('hosts', 'requestHost', 20),
          by('devices', 'deviceType', 10),
          by('countries', 'countryName', 10),
          by('pages', 'requestPath', 10),
          `vitals: rumWebVitalsEventsAdaptiveGroups(limit: 1, filter: ${filter(DAYS)}) { ${P75} }`,
        ].join('\n');
      },
      end(0),
    ),
    // La comparaison est un plus : refusée (trop ancien), le rapport s'en passe.
    rumRead(config, total, end(DAYS)).catch(() => null),
  ]);
  const { data, botsExcluded } = main;
  const perDay = new Map(
    (data.days ?? []).map((r) => [String(r.dimensions?.date ?? ''), num(r.sum?.visits) ?? 0]),
  );
  // Robots exclus d'un côté seulement : rien de comparable.
  const past = before?.botsExcluded === botsExcluded ? before.data.total?.[0] : undefined;
  return {
    from: dates[0],
    to: dates[DAYS - 1],
    botsExcluded,
    visits: num(data.total?.[0]?.sum?.visits),
    views: num(data.total?.[0]?.count),
    previous: { visits: num(past?.sum?.visits), views: num(past?.count) },
    days: dates.map((date) => ({ date, visits: perDay.get(date) ?? 0 })),
    languages: shares(data.hosts, 'requestHost', languageName),
    devices: shares(data.devices, 'deviceType', (d) => d && titled(d)),
    countries: shares(data.countries, 'countryName', (c) => englishName('region', c)).slice(0, 6),
    pages: shares(data.pages, 'requestPath', (p) => p && pageName(p)),
    vitals: vitalsRow(data.vitals?.[0]),
  };
}
