import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** `site.ts` fige le routage au chargement : env stubbée puis module frais. */
async function load(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import('@/lib/cdn-html');
}

const PROD = {
  NEXT_PUBLIC_SITE_ORIGIN: 'https://outerpedia.com',
  NEXT_PUBLIC_LANG_ROUTING: 'subdomain',
};

/** Faux `next start` local : chaque requête passe par `handle`, journalisée. */
let server: Server | undefined;
const seen: string[] = [];
async function serve(handle: (req: IncomingMessage, res: ServerResponse) => void) {
  server = createServer((req, res) => {
    seen.push(`${req.headers.host}${req.url}`);
    handle(req, res);
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return (server.address() as AddressInfo).port;
}

afterEach(async () => {
  seen.length = 0;
  if (server) {
    server.closeAllConnections();
    await new Promise((r) => server!.close(r));
    server = undefined;
  }
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('cdnHtmlHosts', () => {
  it('prod : les hôtes de langue derrière Cloudflare, sans zh', async () => {
    const { cdnHtmlHosts } = await load(PROD);
    expect(cdnHtmlHosts().toSorted()).toEqual(
      [
        'outerpedia.com',
        'fr.outerpedia.com',
        'es.outerpedia.com',
        'jp.outerpedia.com',
        'kr.outerpedia.com',
      ].toSorted(),
    );
  });

  it('routage par chemin (dev, staging) : aucun hôte', async () => {
    const { cdnHtmlHosts } = await load({
      NEXT_PUBLIC_SITE_ORIGIN: 'https://staging.example',
      NEXT_PUBLIC_LANG_ROUTING: 'path',
    });
    expect(cdnHtmlHosts()).toEqual([]);
  });
});

describe('cdnHtmlUrls', () => {
  it('garde le `/` de la racine et colle les chemins aux hôtes', async () => {
    const { cdnHtmlUrls } = await load(PROD);
    const urls = cdnHtmlUrls(['/', '/tierlist']);
    expect(urls).toContain('https://outerpedia.com/');
    expect(urls).toContain('https://jp.outerpedia.com/tierlist');
    expect(urls).toHaveLength(10);
  });
});

describe('refreshCdnHtml', () => {
  it('routage par chemin : ni chauffe ni purge, et rien à signaler', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { refreshCdnHtml } = await load({
      NEXT_PUBLIC_SITE_ORIGIN: 'https://staging.example',
      NEXT_PUBLIC_LANG_ROUTING: 'path',
      CLOUDFLARE_API_TOKEN: 't',
      CLOUDFLARE_ZONE_ID: 'z',
    });
    expect(await refreshCdnHtml(['/'])).toEqual({ purged: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('prod sans clés Cloudflare : sautée, en clair', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubEnv('CLOUDFLARE_API_TOKEN', '');
    vi.stubEnv('CLOUDFLARE_ZONE_ID', '');
    const { refreshCdnHtml } = await load(PROD);
    const r = await refreshCdnHtml(['/']);
    expect(r.purged).toBe(false);
    expect(r.error).toMatch(/CLOUDFLARE_/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('warm — se résout dans tous les cas (R-288)', () => {
  it('relance tant que Next sert la page périmée, puis s’arrête', async () => {
    const states = ['STALE', 'STALE', 'HIT'];
    const port = await serve((_req, res) => {
      res.setHeader('x-nextjs-cache', states.shift() ?? 'HIT');
      res.end('<html></html>');
    });
    const { warm } = await load(PROD);
    await warm('jp.outerpedia.com', '/tierlist', { port, pauseMs: 1 });
    expect(seen).toEqual(Array(3).fill('jp.outerpedia.com/tierlist'));
  });

  it('réponse coupée en plein corps', async () => {
    const port = await serve((_req, res) => {
      res.writeHead(200, { 'content-length': '1000', 'x-nextjs-cache': 'STALE' });
      res.write('<html>');
      setTimeout(() => res.socket?.destroy(), 20);
    });
    const { warm } = await load(PROD);
    await expect(warm('outerpedia.com', '/', { port, pauseMs: 1 })).resolves.toBeUndefined();
  });

  it('corps qui cale : le délai coupe et la promesse se résout', async () => {
    const port = await serve((_req, res) => {
      res.writeHead(200, { 'content-length': '1000', 'x-nextjs-cache': 'HIT' });
      res.write('<html>');
    });
    const { warm } = await load(PROD);
    await expect(
      warm('outerpedia.com', '/', { port, timeoutMs: 50, pauseMs: 1 }),
    ).resolves.toBeUndefined();
    expect(seen).toHaveLength(1);
  });

  it('process injoignable', async () => {
    const port = await serve(() => {});
    await new Promise((r) => server!.close(r));
    server = undefined;
    const { warm } = await load(PROD);
    await expect(warm('outerpedia.com', '/', { port, pauseMs: 1 })).resolves.toBeUndefined();
  });
});

describe('refreshCdnHtml — prod avec clés (R-292)', () => {
  async function prodWithKeys(cloudflare: () => Promise<Response>) {
    const port = await serve((_req, res) => {
      res.setHeader('x-nextjs-cache', 'HIT');
      res.end('ok');
    });
    const calls: { url: string; init: RequestInit; warmedBefore: number }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init, warmedBefore: seen.length });
        return cloudflare();
      }),
    );
    const mod = await load({
      ...PROD,
      PORT: String(port),
      CLOUDFLARE_API_TOKEN: 'tok',
      CLOUDFLARE_ZONE_ID: 'zone',
    });
    return { ...mod, calls };
  }

  it('chauffe chaque page sur chaque hôte, PUIS purge leurs URL, sans zh', async () => {
    const { refreshCdnHtml, calls } = await prodWithKeys(async () => Response.json({}));
    expect(await refreshCdnHtml(['/', '/tierlist'])).toEqual({ purged: true });
    expect(seen).toHaveLength(10);
    expect(seen).toContain('kr.outerpedia.com/tierlist');
    expect(calls).toHaveLength(1);
    expect(calls[0].warmedBefore).toBe(10);
    expect(calls[0].url).toBe('https://api.cloudflare.com/client/v4/zones/zone/purge_cache');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const { files } = JSON.parse(String(calls[0].init.body)) as { files: string[] };
    expect(files).toHaveLength(10);
    expect(files).toContain('https://outerpedia.com/');
    expect(files.some((f) => f.includes('zh.'))).toBe(false);
    expect(seen.some((h) => h.startsWith('zh.'))).toBe(false);
  });

  it('Cloudflare en erreur HTTP : pas de jet, l’échec revient en clair', async () => {
    const { refreshCdnHtml } = await prodWithKeys(async () => new Response('', { status: 403 }));
    expect(await refreshCdnHtml(['/'])).toEqual({
      purged: false,
      error: 'purge HTML en échec (HTTP 403).',
    });
  });

  it('Cloudflare injoignable : pas de jet, l’échec revient en clair', async () => {
    const { refreshCdnHtml } = await prodWithKeys(async () => {
      throw new Error('network down');
    });
    const r = await refreshCdnHtml(['/']);
    expect(r.purged).toBe(false);
    expect(r.error).toMatch(/network down/);
  });
});
