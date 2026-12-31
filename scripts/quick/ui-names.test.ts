import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assemblePage } from './ui-serve';
import {
  UI,
  readTab,
  shell,
  openWindow,
  type RosterHero,
  rosterHero,
  RARE_MAGE,
  ROSTER_DOWN,
  rosterReads,
  tileLook,
  TILE_FULL,
  TILE_RARE_MAGE,
  TILE_NEUTRAL,
} from './ui-page';

describe('Noms — la page, sur le vrai markup', () => {
  // Une mesure différée encore en attente partirait après la page du test, sans `document`.
  const later = globalThis.setTimeout;
  const pending: ReturnType<typeof setTimeout>[] = [];
  afterEach(() => {
    pending.splice(0).forEach((id) => clearTimeout(id));
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const LANGS = ['en', 'jp', 'kr', 'zh', 'fr', 'es'];
  const per = <T>(value: T, over: Record<string, T> = {}): Record<string, T> => ({
    ...Object.fromEntries(LANGS.map((l) => [l, value])),
    ...over,
  });

  interface Row {
    id: string;
    name: string;
    full: Record<string, string>;
    short: Record<string, string>;
    aliases: string[];
    base: string[];
    fits: { full: Record<string, boolean>; short: Record<string, boolean | null> };
    todo: boolean;
  }
  const row = (id: string, name: string, over: Partial<Row> = {}): Row => ({
    id,
    name,
    full: per(name),
    short: {},
    aliases: [],
    base: [name.toLowerCase(), id],
    fits: { full: per(true), short: per<boolean | null>(null) },
    todo: false,
    ...over,
  });

  /** Quatre persos, un par état : à traiter, nom court trop long, nom court, rien. */
  const roster = (): Row[] => [
    row('4', 'Zed'),
    row('3', 'Short Carla', {
      short: { en: 'S.Carla' },
      aliases: ['carlita'],
      fits: { full: per(true, { en: false }), short: per<boolean | null>(true) },
    }),
    row('2', 'Long Bella', {
      short: { en: 'L.Bella', jp: 'とても長いベラの名前です' },
      fits: { full: per(true), short: per<boolean | null>(true, { jp: false }) },
    }),
    row('1', 'Overflowing Name Anna', {
      fits: { full: per(true, { en: false, fr: false }), short: per<boolean | null>(null) },
      todo: true,
    }),
  ];

  type Call = { path: string; body: unknown };

  /**
   * La page de quick dans un document happy-dom : la VRAIE coquille assemblée,
   * le vrai `lib.js` et le vrai `tabs/names.js` (eux seuls : les autres onglets
   * ne sont pas chargés), démarrés par `sections.start()`. `fetch` est factice :
   * il sert `rows`, juge un nom court à sa longueur (dix caractères au plus) et
   * note ce que la page poste.
   */
  async function names(
    opts: {
      hash?: string;
      rows?: Row[];
      saved?: (changes: Call['body']) => unknown;
      /** `/api/character/roster` : ses lignes (aucune, par défaut), ou `'down'` — il ne répond pas. */
      heroes?: RosterHero[] | 'down';
    } = {},
  ) {
    vi.resetModules();
    const window = openWindow({ url: `http://localhost:4747/${opts.hash ?? ''}` });
    const { document } = window;
    const page = assemblePage(shell(), readTab);
    document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '').replace(
      /<script[\s\S]*?<\/script>/g,
      '',
    );

    const disk = { rows: opts.rows ?? roster() };
    const calls: Call[] = [];
    const confirm = vi.fn(() => true);
    const answer = (data: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      let read = false;
      return {
        ok: true,
        json: async () => data,
        body: {
          getReader: () => ({
            read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
          }),
        },
      };
    };
    const fetch = vi.fn(async (path: string, init?: { body?: string }) => {
      const body: unknown = init?.body ? JSON.parse(init.body) : undefined;
      if (init) calls.push({ path, body });
      if (path === '/api/names/state') return answer({ rows: disk.rows, langs: LANGS, width: 80 });
      if (path === '/api/names/fit')
        return answer({ fits: (body as { texts: string[] }).texts.map((t) => t.length <= 10) });
      if (path === '/api/names') return answer(opts.saved?.(body) ?? { ok: true, log: ['fait'] });
      if (path === '/api/character/roster')
        return opts.heroes === 'down' ? ROSTER_DOWN : answer({ roster: opts.heroes ?? [] });
      return answer({ imgBase: 'https://img.test', host: 'banc', port: 4747 });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('Event', window.Event);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('confirm', confirm);
    vi.stubGlobal('setTimeout', (run: () => void, ms?: number) => {
      const id = later(run, ms);
      pending.push(id);
      return id;
    });

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void; go: (path: string) => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'names.js'));
    lib.sections.start();
    const settle = () => new Promise((done) => setTimeout(done, 0));
    await settle();
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string) =>
      target.dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
    return {
      el,
      all,
      calls,
      confirm,
      disk,
      settle,
      rosterReads: () => rosterReads(fetch),
      /** Une venue par un chemin, comme d'une autre section (`sections.go`). */
      go: (path: string) => lib.sections.go(path),
      /** Les lignes : le nom, puis ce que disent les badges sous le nom court. */
      list: () =>
        all('#n-list tr').map((tr) => [
          tr.querySelector('.n-name')?.textContent,
          [...tr.querySelectorAll('[data-notes] .badge')]
            .map((b) =>
              b.children.length
                ? `${b.firstChild?.textContent}${[...b.children].map((c) => c.textContent).join(' ')}`
                : b.textContent,
            )
            .join(' | '),
        ]),
      dirty: () => all('#n-list tr.dirty').map((tr) => tr.dataset.id),
      filter: (id: string) => all(`#n-state [data-f="${id}"]`)[0].click(),
      /** Ouvre une langue à côté de l'anglais. */
      lang: (l: string) => {
        if (!all('#n-langs [aria-pressed]').length) all('#n-langs button')[0].click();
        all(`#n-langs [data-show-lang="${l}"]`)[0].click();
      },
      short: (id: string, lang: string) =>
        all(`#n-list tr[data-id="${id}"] input[data-lang="${lang}"]`)[0] as HTMLInputElement,
      alias: (id: string) =>
        all(`#n-list tr[data-id="${id}"] input[data-alias]`)[0] as HTMLInputElement,
      twins: (id: string) => all(`#n-list tr[data-id="${id}"] [data-twins]`)[0].textContent,
      type: (input: HTMLInputElement, value: string) => {
        input.value = value;
        fire(input, 'input');
      },
    };
  }

  it('la section est servie, dans Outils', async () => {
    const { all, el } = await names();
    const tab = all('#tabs [data-tab="names"]')[0];
    expect([tab.dataset.group, tab.textContent]).toEqual(['tools', 'Noms courts']);
    expect(el('tab-names').hidden).toBe(true);
    tab.click();
    expect(el('tab-names').hidden).toBe(false);
    expect(all('#tabs [data-tab="names"]')[0].getAttribute('aria-current')).toBe('page');
    // Pas `wide` : la section reste dans les 1200 px.
    expect(all('main')[0].classList.contains('wide')).toBe(false);
  });

  it('ouvre sur « À régler » quand il y a de quoi ; les filtres, la recherche', async () => {
    const page = await names();
    expect(page.el('n-total').textContent?.trim()).toBe('2 noms ne tiennent pas sous la carte.');
    expect(page.all('#n-state [aria-pressed="true"]')[0].textContent).toBe('À régler');
    expect(page.list()).toEqual([
      ['Long Bella', 'nom court trop long : jp'],
      ['Overflowing Name Anna', 'nom complet trop long : en fr'],
    ]);
    page.filter('all');
    expect(page.list().map(([name]) => name)).toEqual([
      'Long Bella',
      'Overflowing Name Anna',
      'Short Carla',
      'Zed',
    ]);
    page.filter('short');
    expect(page.list().map(([name]) => name)).toEqual(['Long Bella', 'Short Carla']);
    page.filter('alias');
    expect(page.list()).toEqual([['Short Carla', '']]);
    page.filter('all');
    page.type(page.el('n-q'), 'carl');
    expect(page.list().map(([name]) => name)).toEqual(['Short Carla']);
    page.type(page.el('n-q'), 'zzz');
    expect([page.el('n-empty').hidden, page.el('n-empty').textContent]).toEqual([
      false,
      'Aucun héros ne correspond.',
    ]);
  });

  it('rien à régler : la page le dit, et montre les noms courts', async () => {
    const page = await names({ rows: roster().filter((r) => ['3', '4'].includes(r.id)) });
    expect(page.el('n-total').textContent?.trim()).toBe('Tous les noms tiennent sous leur carte.');
    expect(page.list()).toEqual([['Short Carla', '']]);
    page.filter('todo');
    expect(page.el('n-empty').textContent).toBe('Rien à régler.');
  });

  it('l’anglais seul, une traduction à la demande ; un badge ouvre la langue en défaut', async () => {
    const page = await names();
    expect(page.all('#n-head th')).toHaveLength(3);
    expect(page.short('2', 'jp')).toBeUndefined();
    page.all('#n-list tr[data-id="2"] [data-show-lang="jp"]')[0].click();
    expect(page.short('2', 'jp').value).toBe('とても長いベラの名前です');
    // Une langue vide prend l'anglais ; le nom complet de la langue est dessous.
    page.filter('all');
    page.lang('fr');
    expect([page.short('3', 'fr').value, page.short('3', 'fr').placeholder]).toEqual([
      '',
      'S.Carla',
    ]);
    expect(page.all('#n-list tr[data-id="3"] small')[0].textContent).toBe('Short Carla');
  });

  it('la saisie relance le verdict, 300 ms après la dernière frappe, en UNE requête', async () => {
    const page = await names();
    page.lang('jp');
    vi.useFakeTimers();
    page.type(page.short('1', 'en'), 'O.A');
    page.type(page.short('1', 'en'), 'O.Anna');
    page.type(page.short('1', 'jp'), 'とても長いアンナの名前');
    expect(page.list()[1]).toEqual(['Overflowing Name Anna', '…']);
    await vi.advanceTimersByTimeAsync(299);
    expect(page.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(page.calls).toEqual([
      { path: '/api/names/fit', body: { texts: ['O.Anna', 'とても長いアンナの名前'] } },
    ]);
    expect(page.list()[1][1]).toBe('nom court trop long : jp');
    page.type(page.short('1', 'jp'), '');
    expect(page.list()[1][1]).toBe('tient');
    expect(page.short('1', 'jp').placeholder).toBe('O.Anna');

    expect(page.dirty()).toEqual(['1']);
    expect(page.el('n-count').textContent?.trim()).toBe('1 héros modifié');
    expect(page.el('n-save').disabled).toBe(false);
    // Revenu à la valeur du disque : plus rien en attente.
    page.type(page.short('1', 'en'), '');
    expect(page.dirty()).toEqual([]);
    expect(page.el('n-save').disabled).toBe(true);
  });

  it('un alias que la recherche trouve déjà est signalé', async () => {
    const page = await names();
    page.filter('alias');
    expect(page.alias('3').value).toBe('carlita');
    page.type(page.alias('3'), 'carlita, SHORT CARLA, sc');
    expect(page.twins('3')).toBe('déjà trouvé sans alias : SHORT CARLA');
  });

  it('« Enregistrer » : tout le lot, puis le disque relu', async () => {
    const page = await names({
      saved: () => ({
        ok: false,
        log: ['REFUSÉ — Zed'],
        refused: ['4'],
        reasons: { '4': 'trop long' },
        saved: ['1', '3'],
      }),
    });
    page.filter('all');
    page.lang('fr');
    page.type(page.short('1', 'en'), 'O.Anna');
    page.type(page.alias('3'), 'carlita, carla s, ');
    page.type(page.short('4', 'fr'), 'Z');
    expect(page.el('n-count').textContent?.trim()).toBe('3 héros modifiés');
    await page.settle();
    page.calls.length = 0;
    page.disk.rows = roster().map((r) =>
      r.id === '1'
        ? { ...r, short: { en: 'O.Anna' }, todo: false, fits: { ...r.fits, short: per(true) } }
        : r.id === '3'
          ? { ...r, aliases: ['carlita', 'carla s'] }
          : r,
    );
    page.el('n-save').click();
    await page.settle();
    await page.settle();
    expect(page.calls.find((c) => c.path === '/api/names')?.body).toEqual({
      changes: [
        { id: '1', short: { en: 'O.Anna' }, aliases: [], was: { short: {}, aliases: [] } },
        {
          id: '3',
          short: { en: 'S.Carla' },
          aliases: ['carlita', 'carla s'],
          was: { short: { en: 'S.Carla' }, aliases: ['carlita'] },
        },
        { id: '4', short: { fr: 'Z' }, aliases: [], was: { short: {}, aliases: [] } },
      ],
    });
    // Le refusé garde sa saisie, avec la raison.
    expect(page.dirty()).toEqual(['4']);
    expect(page.list().at(-1)?.[1]).toContain('refusé : trop long');
    expect(page.short('4', 'fr').value).toBe('Z');
    expect(page.el('n-total').textContent?.trim()).toBe('1 nom ne tient pas sous la carte.');
    expect(page.el('n-count').textContent).toBe('1 héros modifié 1 refus');
    expect(page.el('n-save').disabled).toBe(false);
  });

  it('le disque avait changé : la ligne montre le disque, la saisie se copie de l’avis', async () => {
    const page = await names({
      hash: '#names/4',
      saved: () => ({
        ok: false,
        log: ['REFUSÉ — Zed'],
        refused: ['4'],
        stale: ['4'],
        reasons: { '4': 'le disque avait changé' },
        saved: [],
      }),
    });
    page.type(page.short('4', 'en'), 'Z');
    page.el('n-save').click();
    await page.settle();
    await page.settle();
    expect(page.short('4', 'en').value).toBe('');
    expect(page.el('n-count').textContent?.trim()).toBe('1 refus');
    expect(page.all('.stale-note')[0].textContent).toContain('sous Zed');
  });

  it('un enregistrement compare à ce qui était affiché au DÉBUT de la saisie, pas à la dernière relecture', async () => {
    const page = await names({
      saved: () => ({ ok: false, log: ['REFUSÉ'], refused: ['4'], reasons: {}, saved: [] }),
    });
    page.filter('all');
    page.type(page.short('4', 'en'), 'Z');
    // Refusé, le lot relit la page : le disque a bougé entre-temps.
    page.disk.rows = roster().map((r) => (r.id === '4' ? { ...r, aliases: ['ailleurs'] } : r));
    for (let i = 0; i < 2; i++) {
      page.el('n-save').click();
      await page.settle();
      await page.settle();
    }
    const last = page.calls.filter((c) => c.path === '/api/names').at(-1)?.body;
    expect(last).toMatchObject({ changes: [{ id: '4', was: { short: {}, aliases: [] } }] });
  });

  it('`#names/<id>`, au démarrage ou par un chemin : la ligne du héros, hors du filtre', async () => {
    const page = await names({ hash: '#names/3' });
    expect(page.el('tab-names').hidden).toBe(false);
    const current = () =>
      page.all('#n-list tr[aria-current="true"] .n-name').map((n) => n.textContent);
    expect(current()).toEqual(['Short Carla']);
    page.go('names/4');
    expect(current()).toEqual(['Zed']);
    // Un filtre choisi reprend la main ; un id inconnu ne bouge rien.
    page.filter('todo');
    expect(current()).toEqual([]);
    page.go('names/ghost');
    expect(current()).toEqual([]);
  });

  it('« Annuler » rend le disque ; quitter l’écran avec des changements demande confirmation', async () => {
    const page = await names({ hash: '#names/1' });
    expect(page.confirm).not.toHaveBeenCalled();
    page.type(page.short('1', 'en'), 'O.Anna');
    page.confirm.mockReturnValueOnce(false);
    page.all('#tabs [data-tab="coupons"]')[0].click();
    expect(page.confirm).toHaveBeenCalledTimes(1);
    expect(page.el('tab-names').hidden).toBe(false);

    page.confirm.mockReturnValueOnce(false);
    page.el('n-reset').click();
    expect(page.el('n-reset').disabled).toBe(false); // refusé : la saisie reste
    page.el('n-reset').click();
    page.confirm.mockClear();
    expect(page.short('1', 'en').value).toBe('');
    page.all('#tabs [data-tab="coupons"]')[0].click();
    expect(page.confirm).not.toHaveBeenCalled();
    expect(page.el('tab-names').hidden).toBe(true);
  });

  it('les vignettes : le roster lu une fois, à la première venue ; illisible, elles restent neutres', async () => {
    const page = await names({
      heroes: [rosterHero('1', 'Overflowing Name Anna'), rosterHero('2', 'Long Bella', RARE_MAGE)],
    });
    expect(page.rosterReads()).toBe(0);
    page.go('names/1');
    await page.settle();
    page.filter('all');
    expect(page.all('#n-list .ht').map(tileLook)).toEqual([
      TILE_RARE_MAGE,
      TILE_FULL,
      TILE_NEUTRAL,
      TILE_NEUTRAL,
    ]);
    page.all('#tabs [data-tab="coupons"]')[0].click();
    page.go('names/2');
    await page.settle();
    expect(page.rosterReads()).toBe(1);

    const down = await names({ heroes: 'down' });
    down.go('names/1');
    await down.settle();
    expect(down.all('#n-list .ht').map(tileLook)).toEqual([TILE_NEUTRAL, TILE_NEUTRAL]);
    expect(down.el('journal').hidden).toBe(true);
    down.go('names/2');
    await down.settle();
    expect(down.rosterReads()).toBe(2);
  });
});
