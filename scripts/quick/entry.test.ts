import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { entry, json, sendPage } from './entry';
import { MACHINE_HEADER, PAGE_HEADER } from './machine';

const source = readFileSync(resolve(import.meta.dirname, 'server.ts'), 'utf8');

let server: Server | undefined;
afterEach(async () => {
  await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
  server = undefined;
});

/** Un vrai serveur derrière `entry`, sur un port libre ; `reached` : ce que la route a reçu. */
async function serve() {
  const reached: string[] = [];
  const live = (server = createServer());
  await new Promise<void>((done) => live.listen(0, '127.0.0.1', done));
  // Le port que la garde attend n'est connu qu'ici.
  const { port } = live.address() as AddressInfo;
  live.on(
    'request',
    entry({
      port,
      peers: [],
      host: 'pc-sac',
      machines: 'pc-bureau:Fixe,pc-sac:Portable',
      route: async (req, res, url) => {
        reached.push(`${req.method} ${url.pathname}`);
        if (url.pathname === '/')
          return sendPage(res, '<meta name="quick-host" content="" />', 'pc-sac');
        if (url.pathname === '/api/panne') throw new Error('panne');
        json(res, { ok: true });
      },
    }),
  );
  const at = `http://127.0.0.1:${port}`;
  const send = (path: string, headers: Record<string, string> = {}, method = 'POST') =>
    fetch(`${at}${path}`, { method, headers: { origin: at, ...headers } });
  return { at, reached, send };
}

/** Le poste que dit une réponse, `null` sans l'en-tête. */
const said = (res: Response): string | null => {
  const raw = res.headers.get(MACHINE_HEADER);
  return raw && (JSON.parse(decodeURIComponent(raw)) as { name: string }).name;
};

describe('entry — le poste dit à la page', () => {
  it('sur chaque réponse d’une route, échec compris', async () => {
    const { at } = await serve();
    const ok = await fetch(`${at}/api/ping`);
    expect([ok.status, said(ok)]).toEqual([200, 'Portable']);
    const down = await fetch(`${at}/api/panne`);
    expect([down.status, said(down)]).toEqual([500, 'Portable']);
  });

  it('la page porte l’hôte et ne se garde pas en cache ; `server.ts` la sert par là', async () => {
    const { at } = await serve();
    const page = await fetch(at);
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(await page.text()).toBe('<meta name="quick-host" content="pc-sac" />');
    expect(source).toContain('sendPage(res, page, HOST)');
    expect(source).not.toContain('text/html');
  });

  it('jamais sur un refus de la garde', async () => {
    const { send, reached } = await serve();
    const no = await send('/api/ping', { origin: 'https://ailleurs.test' });
    expect([no.status, said(no)]).toEqual([403, null]);
    expect(reached).toEqual([]);
  });
});

describe('entry — une page servie par l’autre poste n’écrit pas ici', () => {
  /** Les chemins de chaque condition `POST`, qui peut en porter plusieurs. */
  const routes = [...source.matchAll(/req\.method === 'POST' &&([^{]*)\{/g)].map((m) =>
    [...m[1].matchAll(/url\.pathname === '([^']+)'/g)].map((path) => path[1]),
  );
  const posts = routes.flat();

  it('toute route de `server.ts` est un GET ou un POST lu par ce test', () => {
    // Une autre méthode, une autre écriture de la condition : ce test ne la verrait pas.
    const methods = [...source.matchAll(/req\.method\b(.{0,11})/g)].map((m) => m[1]);
    for (const m of methods) expect(m).toMatch(/^ === '(GET'|POST')/);
    expect(routes).toHaveLength(methods.filter((m) => m.includes('POST')).length);
    for (const paths of routes) expect(paths).not.toEqual([]);
    expect(posts).toEqual(expect.arrayContaining(['/api/push', '/api/guides', '/api/restart']));
  });

  it('chaque POST est refusé avant la route, et le refus dit qui répond', async () => {
    const { send, reached } = await serve();
    for (const path of posts) {
      const res = await send(path, { [PAGE_HEADER]: 'pc-bureau' });
      expect([res.status, said(res)], path).toEqual([409, 'Portable']);
      const out = (await res.json()) as { ok: boolean; error: string; log: string[] };
      expect(out).toEqual({ ok: false, error: out.error, log: [out.error] });
      expect(out.error).toContain('page ouverte sur Fixe');
    }
    expect(reached).toEqual([]);
  });

  it('chaque POST du même poste passe ; une page muette non, une lecture si', async () => {
    const { at, send, reached } = await serve();
    for (const path of posts)
      expect((await send(path, { [PAGE_HEADER]: 'pc-sac' })).status, path).toBe(200);
    expect(reached).toHaveLength(posts.length);
    expect((await send('/api/guides')).status).toBe(409);
    expect(reached).toHaveLength(posts.length);
    expect((await fetch(`${at}/api/git`, { headers: { [PAGE_HEADER]: 'pc-bureau' } })).status).toBe(
      200,
    );
  });
});
