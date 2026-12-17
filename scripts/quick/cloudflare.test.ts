/** Aucun appel réel : `fetcher` est toujours factice. */
import { describe, expect, it, vi } from 'vitest';
import {
  cloudflareConfig,
  cloudflareGraphql,
  cloudflareMissing,
  siteTraffic,
  type Fetch,
} from './cloudflare';

const CONFIG = { token: 'SECRET-TOKEN', account: 'acc', site: 'tag' };
const NOW = new Date('2026-12-20T08:00:00.123Z');
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const account = (data: unknown) => reply({ data: { viewer: { accounts: [data] } }, errors: null });
const refusal = (message: string, status = 200) =>
  reply({ data: null, errors: [{ message }] }, status);
/** Les réponses, dans l'ordre ; et ce qui a été demandé. */
const server = (...replies: Response[]) =>
  vi.fn<Fetch>(async () => {
    const next = replies.shift();
    if (!next) throw new Error('appel de trop');
    return next;
  });
const sent = (fetcher: ReturnType<typeof server>, i = 0) => {
  const [url, init] = fetcher.mock.calls[i];
  return {
    url,
    headers: init.headers as Record<string, string>,
    ...(JSON.parse(init.body as string) as { query: string; variables: Record<string, string> }),
  };
};

describe('configuration', () => {
  const env = {
    CLOUDFLARE_ANALYTICS_TOKEN: ' t ',
    CLOUDFLARE_ACCOUNT_ID: 'a',
    CLOUDFLARE_SITE_TAG: 's',
  };
  it('nomme ce qui manque, une valeur vide comprise', () => {
    expect(cloudflareMissing(env)).toEqual([]);
    expect(cloudflareMissing({ ...env, CLOUDFLARE_SITE_TAG: ' ' })).toEqual([
      'CLOUDFLARE_SITE_TAG',
    ]);
    expect(cloudflareConfig(env)).toEqual({ token: 't', account: 'a', site: 's' });
    expect(() => cloudflareConfig({})).toThrow(/CLOUDFLARE_ANALYTICS_TOKEN.*CLOUDFLARE_ACCOUNT_ID/);
  });
  it('le jeton de la purge du cache n’est pas pris pour celui-ci', () => {
    expect(cloudflareMissing({ CLOUDFLARE_API_TOKEN: 'x' })).toContain(
      'CLOUDFLARE_ANALYTICS_TOKEN',
    );
  });
});

describe('cloudflareGraphql', () => {
  const ask = (fetcher: Fetch) => cloudflareGraphql('query', { a: 'b' }, CONFIG.token, fetcher);

  it('poste la requête avec le jeton en en-tête, et rend `data`', async () => {
    const fetcher = server(reply({ data: { x: 1 }, errors: null }));
    expect(await ask(fetcher)).toEqual({ x: 1 });
    expect(sent(fetcher)).toMatchObject({
      url: 'https://api.cloudflare.com/client/v4/graphql',
      headers: { authorization: 'Bearer SECRET-TOKEN' },
      query: 'query',
      variables: { a: 'b' },
    });
  });

  it('dit le refus, le statut ou la panne, jamais le jeton', async () => {
    const down: Fetch = async () => {
      throw new Error('échec avec Bearer SECRET-TOKEN');
    };
    const cases: [Fetch, RegExp][] = [
      [server(refusal('bad SECRET-TOKEN', 403)), /HTTP 403.*bad …/],
      [server(new Response('<html>', { status: 502 })), /HTTP 502/],
      [server(reply({ data: null })), /pas de données/],
      [down, /injoignable.*Bearer …/],
    ];
    for (const [fetcher, message] of cases) {
      const e = await ask(fetcher).then(
        () => null,
        (err: Error) => err,
      );
      expect(e?.message).toMatch(message);
      expect(e?.message).not.toContain('SECRET');
      expect(e?.cause).toBeUndefined();
    }
  });
});

describe('siteTraffic', () => {
  const DATA = {
    total: [{ count: 251000, sum: { visits: '42500' } }],
    top: [
      { count: 9, dimensions: { requestPath: '/' } },
      { count: 5, dimensions: { requestPath: '/characters' } },
    ],
    vitals: [{ quantiles: { largestContentfulPaintP75: 1_912_345 } }],
  };

  it('30 jours pleins, robots exclus, les microsecondes en millisecondes', async () => {
    const fetcher = server(account(DATA));
    expect(await siteTraffic(CONFIG, { now: NOW, fetcher })).toEqual({
      visits: 42500,
      views: 251000,
      top: ['/', '/characters'],
      lcpMs: 1912,
      botsExcluded: true,
    });
    const { query, variables } = sent(fetcher);
    expect(variables).toEqual({ account: 'acc', site: 'tag' });
    expect(query.match(/bot: 0/g)).toHaveLength(3);
    expect(query).toContain('datetime_geq: "2026-11-20T08:00:00Z"');
    expect(query).toContain('datetime_leq: "2026-12-20T08:00:00Z"');
    expect(query).not.toContain('SECRET');
  });

  it('filtre des robots refusé : relu sans, et le dit ; un autre refus remonte', async () => {
    const fetcher = server(refusal('unknown arg bot'), account(DATA));
    expect((await siteTraffic(CONFIG, { now: NOW, fetcher })).botsExcluded).toBe(false);
    expect(sent(fetcher, 1).query).not.toContain('bot');

    const denied = server(refusal('not authorized for that account'));
    await expect(siteTraffic(CONFIG, { fetcher: denied })).rejects.toThrow(/not authorized/);
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it('rien de mesuré : des nuls, pas des zéros ; compte inconnu : une erreur', async () => {
    const empty = server(
      account({ total: [], top: [], vitals: [{ quantiles: { largestContentfulPaintP75: -1 } }] }),
    );
    expect(await siteTraffic(CONFIG, { fetcher: empty })).toMatchObject({
      visits: null,
      views: null,
      top: [],
      lcpMs: null,
    });
    const none = server(reply({ data: { viewer: { accounts: [] } } }));
    await expect(siteTraffic(CONFIG, { fetcher: none })).rejects.toThrow(/compte introuvable/);
  });
});
