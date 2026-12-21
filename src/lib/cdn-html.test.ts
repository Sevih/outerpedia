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

afterEach(() => {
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
