/** Aucun appel réel : la réponse de Cloudflare est simulée, la page dans happy-dom. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Fetch } from './cloudflare';
import { assemblePage } from './ui-serve';
import { format, slowest, tone } from './ui/web-vitals.mjs';
import { hostLabel, parseVitalsQuery, webVitals } from './web-vitals';

const UI = resolve(import.meta.dirname, 'ui');
const row = (count: number, lcp: number, inp: number, cls: number, dimensions = {}) => ({
  count,
  dimensions,
  quantiles: {
    largestContentfulPaintP75: lcp,
    interactionToNextPaintP75: inp,
    cumulativeLayoutShiftP75: cls,
  },
});
const ACCOUNT = {
  week: [row(100, 1_900_000, 150_000, 0.0512)],
  month: [row(1000, 2_600_000, 520_000, 0.3)],
  devices: [
    row(600, 3_000_000, 300_000, 0.1, { deviceType: 'mobile' }),
    row(400, 1_500_000, 90_000, 0, { deviceType: 'desktop' }),
  ],
  hosts: [
    row(700, 2_000_000, 100_000, 0, { requestHost: 'outerpedia.com' }),
    row(300, 2_000_000, 100_000, 0, { requestHost: 'fr.outerpedia.com' }),
  ],
  pages: [
    row(500, 1_000_000, 100_000, 0, { requestPath: '/' }),
    row(300, 5_000_000, -1, 0, { requestPath: '/tier-list' }),
    row(200, 3_000_000, 600_000, 0, { requestPath: '/guides' }),
    row(10, 9_000_000, 900_000, 0, { requestPath: '/rare' }),
  ],
};
const CONFIG = { token: 'SECRET', account: 'acc', site: 'tag' };
const read = async (device = '', host = '') => {
  const fetcher = vi.fn<Fetch>(async () =>
    Response.json({ data: { viewer: { accounts: [ACCOUNT] } } }),
  );
  const out = await webVitals(CONFIG, { days: 7, device, host }, { fetcher });
  const { query } = JSON.parse(fetcher.mock.calls[0][1].body as string) as { query: string };
  return { out, query };
};

describe('webVitals', () => {
  it('convertit les unités, garde « non mesuré », nomme la langue', async () => {
    const { out, query } = await read();
    expect(out.week).toEqual({ key: '', views: 100, lcp: 1900, inp: 150, cls: 0.051 });
    expect(out.pages[1]).toEqual({ key: '/tier-list', views: 300, lcp: 5000, inp: null, cls: 0 });
    expect(out.hosts.map((h) => h.label)).toEqual(['EN', 'FR']);
    expect(out.botsExcluded).toBe(true);
    expect(query.match(/bot: 0/g)).toHaveLength(5);
    expect(query).not.toMatch(/deviceType: |requestHost: |SECRET/);
  });

  it('les filtres portent sur les cinq lectures', async () => {
    const { query } = await read('mobile', 'fr.outerpedia.com');
    expect(query.match(/deviceType: "mobile", requestHost: "fr.outerpedia.com"/g)).toHaveLength(5);
  });

  it('refuse un filtre qui sortirait de sa chaîne', () => {
    const ask = (q: string) => parseVitalsQuery(new URLSearchParams(q));
    expect(ask('')).toEqual({ days: 30, device: '', host: '' });
    expect(ask('days=7&device=mobile')).toEqual({ days: 7, device: 'mobile', host: '' });
    for (const bad of ['days=90', 'device=a"}', 'host=x.com"', 'host=a%0Ab'])
      expect(ask(bad), bad).toBeNull();
  });

  it('un hôte inconnu garde son nom', () => {
    expect(hostLabel('jp.outerpedia.com')).toBe('JP');
    expect(hostLabel('autre.example')).toBe('autre.example');
  });
});

describe('seuils et tri', () => {
  it.each([
    ['lcp', 2500, 'ok', '2,50 s'],
    ['lcp', 2501, 'warn', '2,50 s'],
    ['lcp', 4001, 'ko', '4,00 s'],
    ['inp', 200, 'ok', '200 ms'],
    ['inp', 501, 'ko', '501 ms'],
    ['cls', 0.1, 'ok', '0,10'],
    ['cls', 0.2, 'warn', '0,20'],
    ['cls', null, 'off', '—'],
  ] as const)('%s %s : %s', (metric, value, badge, text) => {
    expect(tone(metric, value)).toBe(badge);
    expect(format(metric, value)).toBe(text);
  });

  it('les plus lentes d’abord, sans les pages peu vues ni non mesurées', async () => {
    const { pages } = (await read()).out;
    expect(slowest(pages, 'lcp', 50).map((p) => p.key)).toEqual(['/tier-list', '/guides', '/']);
    expect(slowest(pages, 'inp', 50).map((p) => p.key)).toEqual(['/guides', '/']);
    expect(slowest(pages, 'lcp', 0, 1).map((p) => p.key)).toEqual(['/rare']);
  });
});

describe('Web Vitals — la page', () => {
  const opened: Window[] = [];
  afterEach(async () => {
    vi.unstubAllGlobals();
    for (const w of opened.splice(0)) await w.happyDOM.close();
  });

  async function page(missing: string[] = [], hash = '#web-vitals') {
    const { out } = await read();
    vi.resetModules();
    const window = new Window({ url: `http://localhost:4747/${hash}` });
    opened.push(window);
    const { document } = window;
    const html = assemblePage(readFileSync(resolve(UI, 'index.html'), 'utf8'), (name) => {
      const file = resolve(UI, 'tabs', `${name}.html`);
      return existsSync(file) ? readFileSync(file, 'utf8') : null;
    });
    document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '').replace(
      /<script[\s\S]*?<\/script>/g,
      '',
    );
    const asked: string[] = [];
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) => {
        if (path === '/api/web-vitals/state') return Response.json({ missing });
        if (path.startsWith('/api/web-vitals?')) {
          asked.push(path);
          return Response.json(out);
        }
        return Response.json({});
      }),
    );
    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'web-vitals.js'));
    lib.sections.start();
    const settle = () => new Promise((done) => setTimeout(done, 5));
    await settle();
    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const set = (id: string, value: string, event: string) => {
      el(id).value = value;
      el(id).dispatchEvent(new window.Event(event) as unknown as Event);
    };
    const links = (id: string) =>
      [...document.querySelectorAll(`#${id} a`)].map((a) => a.getAttribute('href'));
    const click = (selector: string) =>
      (document.querySelector(selector) as unknown as HTMLElement).click();
    const come = () => click('#tabs [data-tab="web-vitals"]');
    const sort = (metric: string) => click(`#wv-head [data-sort="${metric}"]`);
    return { el, set, links, asked, settle, come, sort };
  }

  it('lit à la première venue à l’écran ; sans variable, dit laquelle et ne demande rien', async () => {
    const p = await page([], '#coupons');
    expect(p.asked).toEqual([]);
    p.come();
    await p.settle();
    expect(p.asked).toEqual(['/api/web-vitals?days=30&device=&host=']);

    const off = await page(['CLOUDFLARE_SITE_TAG']);
    off.set('wv-days', '7', 'change');
    await off.settle();
    expect(off.asked).toEqual([]);
    expect([off.el('wv-read').disabled, off.el('wv-out').hidden]).toEqual([true, true]);
    expect(off.el('wv-note').textContent).toContain('CLOUDFLARE_SITE_TAG');
  });

  it('les pages, la plus lente d’abord ; un titre range, un filtre relit, le minimum de vues non', async () => {
    const p = await page();
    await p.settle();
    expect(p.el('wv-pages').textContent).toMatch(/7 jours1,90 s bon150 ms bon0,05 bon/);
    expect(p.el('wv-totals').textContent).toContain('Téléphone');
    // 500 vues d'office : une mesure sur dix, en dessous un P75 est du bruit.
    expect(p.links('wv-pages')).toEqual(['https://outerpedia.com/']);

    p.set('wv-min', '50', 'input');
    expect(p.links('wv-pages')[0]).toBe('https://outerpedia.com/tier-list');
    p.sort('inp');
    expect(p.links('wv-pages')[0]).toBe('https://outerpedia.com/guides');
    p.sort('lcp');
    p.set('wv-min', '0', 'input');
    expect(p.links('wv-pages')[0]).toBe('https://outerpedia.com/rare');
    expect(p.asked).toHaveLength(1);

    p.set('wv-host', 'fr.outerpedia.com', 'change');
    await p.settle();
    expect(p.asked[1]).toBe('/api/web-vitals?days=30&device=&host=fr.outerpedia.com');
    expect(p.links('wv-pages')[0]).toBe('https://fr.outerpedia.com/rare');
    expect(p.el('wv-host').value).toBe('fr.outerpedia.com');
  });
});
