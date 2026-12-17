/**
 * cloudflare — lire l'API GraphQL Analytics de Cloudflare, côté serveur.
 *
 * `cloudflareGraphql` est le client, sans rien savoir de ce qu'il lit ;
 * `rumRead` lit Web Analytics (datasets `rum*`) d'un site, robots exclus quand
 * l'API le permet. Aucune écriture : le jeton n'a que « Account Analytics ·
 * Read » (cf. `.env.example`).
 *
 * LE JETON ne sort pas d'ici : ni dans une réponse, ni dans un message
 * d'erreur (`scrub`). Sans les trois variables, rien n'est demandé.
 *
 * Les noms de champs viennent du schéma de l'API, que la doc de Web Analytics ne
 * décrit pas : `bot` vaut 1 pour un robot, 0 sinon ; les temps sont en
 * MICROSECONDES, une valeur négative veut dire « non mesuré ». Au-delà de
 * quelques jours, Cloudflare ne garde qu'une mesure sur dix environ : `count` et
 * `visits` sont déjà extrapolés, ce sont des estimations.
 */

const ENDPOINT = 'https://api.cloudflare.com/client/v4/graphql';
const TIMEOUT_MS = 30_000;
const DAY_MS = 86_400_000;

const VARS = {
  token: 'CLOUDFLARE_ANALYTICS_TOKEN',
  account: 'CLOUDFLARE_ACCOUNT_ID',
  site: 'CLOUDFLARE_SITE_TAG',
} as const;

export interface CloudflareConfig {
  token: string;
  account: string;
  site: string;
}

/** Les variables absentes ou vides, par leur nom — de quoi le dire dans la page. */
export function cloudflareMissing(env: Record<string, string | undefined>): string[] {
  return Object.values(VARS).filter((name) => !env[name]?.trim());
}

/** La configuration, ou une erreur qui nomme ce qui manque. */
export function cloudflareConfig(env: Record<string, string | undefined>): CloudflareConfig {
  const missing = cloudflareMissing(env);
  if (missing.length) throw new Error(`absent de .env.local : ${missing.join(', ')}`);
  return {
    token: env[VARS.token]!.trim(),
    account: env[VARS.account]!.trim(),
    site: env[VARS.site]!.trim(),
  };
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Un refus de l'API elle-même (`errors`) : la requête est arrivée, elle ne convient pas. */
export class GraphqlRefusal extends Error {}

/**
 * Une requête GraphQL : son `data`, ou une erreur lisible — le réseau, le
 * statut HTTP, ou les messages de l'API (`GraphqlRefusal`).
 */
export async function cloudflareGraphql<T>(
  query: string,
  variables: Record<string, string>,
  token: string,
  fetcher: Fetch = fetch,
): Promise<T> {
  const scrub = (s: string) => s.replaceAll(token, '…').slice(0, 300);
  let res: Response;
  let payload: { data?: T | null; errors?: { message?: string }[] | null } | null;
  try {
    res = await fetcher(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    payload = await res.json().catch(() => null);
  } catch (e: unknown) {
    // Pas de `cause` : elle pourrait porter la requête, donc l'en-tête.
    throw new Error(
      `Cloudflare injoignable : ${scrub(e instanceof Error ? e.message : String(e))}`,
    );
  }
  if (payload?.errors?.length)
    throw new GraphqlRefusal(
      `Cloudflare refuse (HTTP ${res.status}) : ${scrub(payload.errors.map((e) => e.message ?? '?').join(' / '))}`,
    );
  if (!res.ok || !payload?.data) throw new Error(`Cloudflare : HTTP ${res.status}, pas de données`);
  return payload.data;
}

/** Une ligne d'un dataset groupé ; les champs demandés seuls y sont. */
export interface RumRow {
  count?: unknown;
  sum?: { visits?: unknown };
  dimensions?: Record<string, unknown>;
  quantiles?: Record<string, unknown>;
}

/** Un nombre de l'API (`uint64` peut arriver en chaîne), ou `null`. */
export const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** Microsecondes → millisecondes ; négatif = non mesuré. */
export const micros = (v: unknown): number | null => {
  const n = num(v);
  return n === null || n < 0 ? null : Math.round(n / 1000);
};

/** L'instant à `days` jours de `now`, à la seconde. */
export const daysBefore = (now: Date, days: number): string =>
  new Date(now.getTime() - days * DAY_MS).toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * Lit Web Analytics : `fields(filter)` écrit les champs sous `accounts`, où
 * `filter(days, more)` est le filtre du site sur les `days` derniers jours.
 * Robots exclus (`bot: 0`) ; si l'API refuse CE filtre, relu sans, et
 * `botsExcluded` le dit. Tout autre refus remonte.
 */
export async function rumRead(
  config: CloudflareConfig,
  fields: (filter: (days: number, more?: string) => string) => string,
  { now = new Date(), fetcher }: { now?: Date; fetcher?: Fetch } = {},
): Promise<{ data: Record<string, RumRow[]>; botsExcluded: boolean }> {
  const run = async (bots: string) => {
    const filter = (days: number, more = '') =>
      `{ siteTag: $site, datetime_geq: "${daysBefore(now, days)}", datetime_leq: "${daysBefore(now, 0)}"${bots}${more} }`;
    const data = await cloudflareGraphql<{
      viewer?: { accounts?: Record<string, RumRow[]>[] };
    }>(
      `query ($account: string!, $site: string!) { viewer { accounts(filter: { accountTag: $account }) { ${fields(filter)} } } }`,
      { account: config.account, site: config.site },
      config.token,
      fetcher,
    );
    const account = data.viewer?.accounts?.[0];
    if (!account)
      throw new Error(
        `Cloudflare : compte introuvable (${VARS.account}, ou le jeton n'y a pas accès)`,
      );
    return account;
  };
  try {
    return { data: await run(', bot: 0'), botsExcluded: true };
  } catch (e: unknown) {
    if (!(e instanceof GraphqlRefusal) || !/\bbot\b/i.test(e.message)) throw e;
    return { data: await run(''), botsExcluded: false };
  }
}

/** Le trafic des 30 derniers jours, pour le rapport mensuel. */
export interface SiteTraffic {
  visits: number | null;
  views: number | null;
  /** Les chemins les plus vus, toutes langues confondues (la langue est un sous-domaine). */
  top: string[];
  lcpMs: number | null;
  botsExcluded: boolean;
}

export async function siteTraffic(
  config: CloudflareConfig,
  opts?: { now?: Date; fetcher?: Fetch },
): Promise<SiteTraffic> {
  const { data, botsExcluded } = await rumRead(
    config,
    (filter) => `
      total: rumPageloadEventsAdaptiveGroups(limit: 1, filter: ${filter(30)}) { count sum { visits } }
      top: rumPageloadEventsAdaptiveGroups(limit: 5, orderBy: [count_DESC], filter: ${filter(30)}) { count dimensions { requestPath } }
      vitals: rumWebVitalsEventsAdaptiveGroups(limit: 1, filter: ${filter(30)}) { quantiles { largestContentfulPaintP75 } }`,
    opts,
  );
  const total = data.total?.[0];
  return {
    visits: num(total?.sum?.visits),
    views: num(total?.count),
    top: (data.top ?? []).map((r) => String(r.dimensions?.requestPath ?? '')).filter(Boolean),
    lcpMs: micros(data.vitals?.[0]?.quantiles?.largestContentfulPaintP75),
    botsExcluded,
  };
}
