/** Le rapport mensuel en PDF : la lecture (réponses simulées), la page A4, l'impression (jamais lancée ici). */
import { describe, expect, it, vi } from 'vitest';
import type { Fetch } from './cloudflare';
import { BROWSER, findProgram } from './programs';
import { pageName, siteReport, type Report } from './report-data';
import { change, reportHtml, ticks } from './report-html';
import { composeArgs, openMail } from './report-mail';
import { makeReport, parseEntries, printArgs, reportPath } from './report-pdf';

const CONFIG = { token: 'SECRET-TOKEN', account: 'acc', site: 'tag' };
/** Un chemin absolu porte sa lettre de lecteur sous Windows, et l'URL aussi. */
const [ROOT, ROOT_URL] = process.platform === 'win32' ? ['C:/', 'file:///C:/'] : ['/', 'file:///'];
const NOW = new Date('2026-12-20T08:00:00Z');
const group = (dimension: string, rows: [string, number][]) =>
  rows.map(([key, count]) => ({ count, dimensions: { [dimension]: key } }));
const MAIN = {
  total: [{ count: 250_000, sum: { visits: 40_000 } }],
  days: [
    { sum: { visits: 900 }, dimensions: { date: '2026-11-19' } },
    { sum: { visits: 1200 }, dimensions: { date: '2026-11-20' } },
    { sum: { visits: 1500 }, dimensions: { date: '2026-12-19' } },
  ],
  hosts: group('requestHost', [
    ['outerpedia.com', 150_000],
    ['kr.outerpedia.com', 60_000],
    ['outerpedia-com.translate.goog', 10],
  ]),
  devices: group('deviceType', [['mobile', 200_000]]),
  countries: group('countryName', [
    ['US', 90_000],
    ['KR', 60_000],
    ['T1', 50],
    ['XX', 40],
  ]),
  pages: group('requestPath', [
    ['/', 30_000],
    ['/characters', 20_000],
  ]),
  vitals: [
    {
      count: 9,
      quantiles: {
        largestContentfulPaintP75: 1_900_000,
        interactionToNextPaintP75: 250_000,
        cumulativeLayoutShiftP75: -1,
      },
    },
  ],
};
/** Répond à la requête principale et à celle de la période d'avant, quel que soit leur ordre. */
const cloudflare = (before: unknown, main: unknown = MAIN) =>
  vi.fn<Fetch>(async (_url, init) => {
    const data = String(init.body).includes('days:') ? main : before;
    return new Response(
      JSON.stringify(
        data
          ? { data: { viewer: { accounts: [data] } } }
          : { data: null, errors: [{ message: 'too old' }] },
      ),
    );
  });
const BEFORE = { total: [{ count: 200_000, sum: { visits: 50_000 } }] };

describe('siteReport', () => {
  it('30 jours pleins finissant hier, les deux périodes sans jour commun', async () => {
    const fetcher = cloudflare(BEFORE);
    const r = await siteReport(CONFIG, { now: NOW, fetcher });
    const bodies = fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)).query);
    const range = (q: string) => /geq: "(.+?)", datetime_leq: "(.+?)"/.exec(q)?.slice(1);
    expect(bodies.map(range)).toEqual([
      ['2026-11-19T23:59:59Z', '2026-12-19T23:59:59Z'],
      ['2026-10-20T23:59:59Z', '2026-11-19T23:59:59Z'],
    ]);
    expect([r.from, r.to, r.days.length]).toEqual(['2026-11-20', '2026-12-19', 30]);
    expect([r.days[0], r.days[1], r.days[29]]).toEqual([
      { date: '2026-11-20', visits: 1200 },
      { date: '2026-11-21', visits: 0 },
      { date: '2026-12-19', visits: 1500 },
    ]);
  });

  it('nomme langues, pays, appareils et pages ; laisse un hôte étranger et un code inconnu', async () => {
    const r = await siteReport(CONFIG, { now: NOW, fetcher: cloudflare(BEFORE) });
    const names = (rows: { name: string }[]) => rows.map((x) => x.name);
    expect(names(r.languages)).toEqual(['English', 'Korean']);
    expect(names(r.countries)).toEqual(['US', 'South Korea']);
    expect(names(r.devices)).toEqual(['Mobile']);
    expect(names(r.pages)).toEqual(['Home', 'Characters']);
    expect(r).toMatchObject({
      visits: 40_000,
      views: 250_000,
      previous: { visits: 50_000, views: 200_000 },
      vitals: { lcp: 1900, inp: 250, cls: null },
    });
  });

  it('période d’avant refusée : pas de comparaison, le reste tient ; rien de mesuré : des nuls', async () => {
    const r = await siteReport(CONFIG, { now: NOW, fetcher: cloudflare(null) });
    expect(r.previous).toEqual({ visits: null, views: null });
    expect(r.visits).toBe(40_000);
    const empty = await siteReport(CONFIG, {
      now: NOW,
      fetcher: cloudflare({}, {}).mockImplementation(
        async () => new Response(JSON.stringify({ data: { viewer: { accounts: [{}] } } })),
      ),
    });
    expect(empty).toMatchObject({ visits: null, views: null, pages: [], vitals: { lcp: null } });
  });
});

describe('pageName', () => {
  it.each([
    ['/', 'Home'],
    ['/characters/', 'Characters'],
    ['/tierlistpve', 'Tier List PvE'],
    ['/guides/some-mode', 'Some Mode guides'],
    ['/guides/some-mode/no-such-guide', 'No Such Guide'],
    ['/characters/no-such-hero', 'No Such Hero'],
  ])('%s : %s', (path, name) => expect(pageName(path)).toBe(name));
});

const REPORT: Report = {
  from: '2026-11-20',
  to: '2026-12-19',
  botsExcluded: true,
  visits: 40_000,
  views: 250_000,
  previous: { visits: 50_000, views: null },
  days: [
    { date: '2026-12-18', visits: 1200 },
    { date: '2026-12-19', visits: 1500 },
  ],
  languages: [{ name: 'English', views: 150_000 }],
  devices: [{ name: 'Tablet', views: 400 }],
  countries: [],
  pages: [{ name: 'A <b> & C', views: 30_000 }],
  vitals: { key: '', views: 9, lcp: 1900, inp: 250, cls: null },
};
const ENTRIES = [
  { section: 'guides' as const, text: 'Boss “X” <i>', url: 'https://outerpedia.com/x' },
];
const OPTS = { date: '2026-12-31', logo: 'data:,' };

describe('reportHtml', () => {
  it('titre, période, chiffres, évolution, seuils et contenu, tout échappé', () => {
    const html = reportHtml(REPORT, ENTRIES, OPTS);
    for (const part of [
      'Monthly report: December 2026',
      'Traffic from November 20, 2026 to December 19, 2026, bots excluded',
      '40,000',
      '-20.0% vs previous 30 days',
      '6.3',
      '60%',
      '&lt;1%',
      'A &lt;b&gt; &amp; C',
      'Boss &quot;X&quot; &lt;i&gt;',
      'href="https://outerpedia.com/x"',
      'Good',
      'Needs improvement',
      'Not measured',
      'are estimates',
    ])
      expect(html, part).toContain(part);
    expect(html).not.toMatch(/[\u2010-\u2015]/);
    expect(html).not.toContain('by country');
  });

  it('sans mesure ni contenu : les blocs tombent, robots compris est dit', () => {
    const html = reportHtml(
      { ...REPORT, botsExcluded: false, visits: null, views: null, days: [], pages: [] },
      [],
      OPTS,
    );
    expect(html).not.toMatch(/Visits per day|Most viewed|Published on|bots excluded|NaN|null/);
    expect(html).toContain('Automated traffic is included');
  });

  it('graduations rondes, évolution signée', () => {
    expect(ticks(1500)).toEqual([0, 500, 1000, 1500]);
    expect(ticks(4321)).toEqual([0, 2000, 4000, 6000]);
    expect(ticks(0)).toEqual([0, 1]);
    expect(change(110, 100)).toBe('+10.0% vs previous 30 days');
    expect([change(1, 0), change(1, null), change(null, 1)]).toEqual(['', '', '']);
  });
});

describe('makeReport', () => {
  it('imprime le mois de la fin de période, logo compris', async () => {
    const print = vi.fn(async () => {});
    const out = await makeReport(REPORT, { to: '2026-12-31', entries: ENTRIES }, print);
    expect(out).toMatchObject({ ok: true, month: '2026-12' });
    const [html, target] = print.mock.calls[0] as unknown as [string, string];
    expect(html).toContain('src="data:image/png;base64,');
    expect(target).toBe(reportPath('2026-12'));
  });

  it('l’évolution est là d’office, absente si on la refuse', async () => {
    const print = vi.fn(async () => {});
    const html = async (over: object) => {
      await makeReport(REPORT, { to: '2026-12-31', ...over }, print);
      return (print.mock.lastCall as unknown as [string])[0];
    };
    expect(await html({})).toContain('-20.0% vs previous 30 days');
    expect(await html({ change: true })).toContain('-20.0% vs previous 30 days');
    expect(await html({ change: false })).not.toContain('previous 30 days');
  });

  it('refuse sans lecture, sans date, avec un mot écarté ; dit une impression ratée', async () => {
    const print = vi.fn(async () => {
      throw new Error('navigateur introuvable');
    });
    const say = async (...args: [Report | null, { to?: unknown; entries?: unknown }]) =>
      (await makeReport(...args, print)).log[0];
    expect(await say(null, { to: '2026-12-31' })).toMatch(/lis d’abord/);
    expect(await say(REPORT, { to: '../../x' })).toMatch(/illisible/);
    expect(
      await say(REPORT, { to: '2026-12-31', entries: [{ section: 'news', text: 'Templets' }] }),
    ).toMatch(/templets/);
    expect(print).not.toHaveBeenCalled();
    expect(await say(REPORT, { to: '2026-12-31' })).toBe('navigateur introuvable');
  });

  it('ne garde des entrées reçues que le lisible et les liens https', () => {
    expect(
      parseEntries([
        null,
        { section: 'x', text: 'a' },
        { section: 'news', text: 1 },
        { section: 'news', text: 'a', url: 'javascript:alert(1)', id: 'z' },
      ]),
    ).toEqual([{ section: 'news', text: 'a', url: '' }]);
    expect(parseEntries('x')).toEqual([]);
  });

  it('un mois seulement fait un chemin', () => {
    expect(reportPath('2026-12')).toMatch(/\.quick.reports.2026-12\.pdf$/);
    for (const bad of ['', '2026-13', '../2026-12', '2026-12/..'])
      expect(reportPath(bad)).toBeNull();
  });

  it('imprime sans tête, dans un profil à part, sans date ni adresse en marge', () => {
    expect(printArgs(`${ROOT}a b/r.html`, '/a b/r.pdf', '/p')).toEqual(
      expect.arrayContaining([
        '--headless',
        '--user-data-dir=/p',
        '--no-pdf-header-footer',
        '--print-to-pdf=/a b/r.pdf',
        `${ROOT_URL}a%20b/r.html`,
      ]),
    );
  });
});

describe('findProgram', () => {
  const on = (path: string) => (p: string) => p === path;
  it('la variable d’abord ; posée sur un fichier absent, elle le dit', () => {
    const env = { QUICK_BROWSER: ' /opt/b ', PATH: '/usr/bin' };
    expect(findProgram(BROWSER, env, 'linux', () => true)).toBe('/opt/b');
    expect(() => findProgram(BROWSER, env, 'linux', () => false)).toThrow(
      /QUICK_BROWSER.*\/opt\/b/,
    );
  });
  it('sinon le PATH, ou les dossiers de programmes de Windows', () => {
    expect(findProgram(BROWSER, { PATH: '/bin:/usr/bin' }, 'linux', on('/usr/bin/chromium'))).toBe(
      '/usr/bin/chromium',
    );
    const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    const env = {
      ProgramFiles: 'C:\\Program Files',
      'ProgramFiles(x86)': 'C:\\Program Files (x86)',
    };
    expect(findProgram(BROWSER, env, 'win32', on(edge))).toBe(edge);
    expect(() => findProgram(BROWSER, {}, 'linux', () => false)).toThrow(
      /introuvable.*QUICK_BROWSER/,
    );
  });
});

describe('openMail', () => {
  const RAW = {
    to: '2026-12-31',
    subject: "It's done, \u2014 100% (December)",
    body: "Hi,\n\nHere's a 'quote', a=b & é\n\nThanks!",
  };
  /** Ce que Thunderbird lit d'une valeur sans guillemets : coupée aux virgules, puis décodée. */
  const parsed = (args: string[]) =>
    Object.fromEntries(
      args[1].split(',').map((pair) => {
        const at = pair.indexOf('=');
        return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))];
      }),
    );

  it('un mail prêt, PDF joint, en texte brut ; rien que de l’ASCII sans guillemet', async () => {
    const open = vi.fn(async () => {});
    const env = { QUICK_REPORT_TO: ' someone@example.com ' };
    const out = await openMail(RAW, { env, exists: () => true, open });
    expect(out.ok).toBe(true);
    const [args] = open.mock.calls[0] as unknown as [string[]];
    expect(args).toHaveLength(2);
    expect(args[0]).toBe('-compose');
    expect(args[1]).toMatch(/^[\w.!~*()%=,-]+$/);
    expect(parsed(args)).toEqual({
      to: 'someone@example.com',
      subject: "It's done, - 100% (December)",
      body: RAW.body,
      attachment: expect.stringMatching(/^file:\/\/\/.*2026-12\.pdf$/),
      format: 'text',
    });
  });

  it('sans destinataire configuré, le champ reste vide et le journal le dit', async () => {
    const open = vi.fn(async () => {});
    const out = await openMail(RAW, { env: {}, exists: () => true, open });
    expect(out.log[0]).toMatch(/QUICK_REPORT_TO/);
    expect(parsed((open.mock.calls[0] as unknown as [string[]])[0])).not.toHaveProperty('to');
  });

  it('un chemin à espaces et virgules reste une seule pièce jointe', () => {
    const [, arg] = composeArgs({
      to: '',
      subject: 's',
      body: 'b',
      attachment: `${ROOT}a b/c,d.pdf`,
    });
    expect(parsed(['', arg]).attachment).toBe(`${ROOT_URL}a%20b/c,d.pdf`);
  });

  it('refuse un mot écarté, un texte vide, un PDF absent ; dit un lancement raté', async () => {
    const open = vi.fn(async () => {
      throw new Error('Thunderbird introuvable');
    });
    const say = async (raw: object, exists = true) =>
      (await openMail({ ...RAW, ...raw }, { env: {}, exists: () => exists, open })).log[0];
    expect(await say({ body: 'some templets' })).toMatch(/templets/);
    expect(await say({ subject: ' ' })).toMatch(/vide/);
    expect(await say({}, false)).toMatch(/PDF/);
    expect(await say({ to: '../x' })).toMatch(/PDF/);
    expect(open).not.toHaveBeenCalled();
    expect(await say({})).toMatch(/introuvable/);
  });
});
