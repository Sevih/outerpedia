/** Les pastilles du menu, sur le vrai markup. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { READ_ONLY_POSTS } from './shot.mjs';
import { assemblePage } from './ui-serve';
import { UI, readTab, shell, openWindow } from './ui-page';

describe('Pastilles du menu — la page, sur le vrai markup', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Badges = Record<string, { count: number; tone: string }>;

  /** De quoi faire dans Extraction (rouge), Fiche perso (ambre) et Effets (atténué). */
  const BUSY: Badges = {
    extractor: { count: 17, tone: 'danger' },
    character: { count: 2, tone: 'warn' },
    effects: { count: 1, tone: 'muted' },
  };

  /**
   * La page de quick dans un document happy-dom : la VRAIE coquille, le vrai
   * `lib.js`, et les deux sections de l'accueil (`dashboard.js`, `patch.js`).
   * `fetch` est factice : il sert `served.sections` sur `/api/badges` — dont il
   * compte les lectures —, un tableau de bord et un Patch au repos, et répond
   * à « Pousser » (`pushed`) comme à un geste de Patch : sans `git`, sauf le
   * commit des données, qui en ajoute un au compte (`served.ahead`). `posted`
   * répond à un autre POST, celui d'une section (`page.post`).
   */
  async function menu(
    opts: {
      sections?: Badges;
      hash?: string;
      pushed?: unknown;
      status?: number;
      /** Les fichiers modifiés que Patch voit : sans eux, « Committer » est éteint. */
      dirty?: number;
      /** La réponse à un POST que ni « Pousser » ni Patch ne font. */
      posted?: (path: string) => unknown;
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

    const served = {
      sections: opts.sections ?? BUSY,
      status: opts.status ?? 200,
      reads: 0,
      /** Les commits à pousser que Patch voit, et que son commit fait monter. */
      ahead: 0,
    };
    const posts: string[] = [];
    const answer = (data: unknown, ok = true) => {
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      let read = false;
      return {
        ok,
        json: async () => data,
        body: {
          getReader: () => ({
            read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
          }),
        },
      };
    };
    const fetch = vi.fn(async (path: string, init?: { body?: string }) => {
      if (init) posts.push(path);
      if (path === '/api/badges') {
        served.reads += 1;
        return served.status === 200
          ? answer({ sections: served.sections, at: '2026-10-13T12:02:00.000Z' })
          : answer({ ok: false, log: ['Error: extraction indisponible'] }, false);
      }
      if (path === '/api/dashboard/proposal') return answer({ files: [] });
      if (path === '/api/dashboard')
        return answer({
          today: '2026-10-13',
          inbox: [],
          git: null,
          game: null,
          banners: null,
          coupons: null,
          errors: {},
        });
      if (path === '/api/patch/state')
        return answer({
          job: null,
          source: 'steam',
          steam: true,
          site: '1.11.404',
          client: '1.11.404',
          checkpoint: { steam: null, android: null },
          git: { branch: 'main', ahead: served.ahead, behind: 0, dirty: opts.dirty ?? 0 },
          messageMax: 200,
          errors: {},
        });
      if (path === '/api/patch/commit') {
        served.ahead += 1;
        return answer({
          ok: true,
          code: 0,
          log: ['commit des données : terminé.'],
          git: { branch: 'main', ahead: served.ahead, behind: 0 },
        });
      }
      const posted = init ? opts.posted?.(path) : undefined;
      if (posted) return answer(posted);
      if (path === '/api/push')
        return answer(
          opts.pushed ?? {
            ok: true,
            log: ['poussé — la CI build et déploie.'],
            git: { branch: 'main', ahead: 0, behind: 0 },
          },
        );
      // Un geste de Patch : son issue d'une pièce, sans `git` — rien n'est committé.
      if (init) return answer({ ok: true, code: 0, log: ['dry-run de la promotion : terminé.'] });
      return answer({
        imgBase: 'https://img.test',
        host: 'banc',
        port: 4747,
        git: { branch: 'main', ahead: 1, behind: 0 },
      });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('Event', window.Event);

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void };
      post: (path: string, payload: unknown) => Promise<unknown>;
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'dashboard.js'));
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'patch.js'));
    lib.sections.start();
    /** Laisse la page lire ce qui est arrivé — sous de faux minuteurs aussi. */
    const settle = async () => {
      for (let i = 0; i < 4; i++)
        if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
        else await new Promise((done) => setTimeout(done, 0));
    };
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLButtonElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    /** Un onglet d'une rangée du menu : son libellé, puis sa pastille — compte et classe. */
    const tabOf = (b: HTMLElement) => {
      const badge = b.querySelector('.badge');
      return [
        (b.firstChild?.textContent ?? '').trim(),
        ...(badge ? [badge.textContent, badge.className.replace('badge ', '')] : []),
      ];
    };
    return {
      el,
      all,
      served,
      posts,
      settle,
      /** L'enregistrement d'une section : le `post()` de `lib.js`, tel quel. */
      post: (path: string) => lib.post(path, {}),
      /** Les sections d'un groupe, de même. */
      tabs: (group: string) => all(`#tabs [data-group="${group}"]`).map(tabOf),
      /** Les sections qui portent une pastille, par leur id. */
      badged: () =>
        all('#tabs button')
          .filter((b) => b.querySelector('.badge'))
          .map((b) => b.dataset.tab),
    };
  }

  it('au chargement : une pastille par section qui a à faire', async () => {
    const page = await menu();
    expect(page.served.reads).toBe(1);
    expect(page.tabs('data')).toEqual([['Rangs'], ['Tables du jeu'], ['Extraction', '17', 'ko']]);
    expect(page.tabs('content')).toEqual([
      ['Fiches héros', '2', 'warn'],
      ['Guides'],
      ['Effets', '1', 'off'],
      ['Monstres'],
      ['Items'],
    ]);
    // La pastille dit d'où vient son compte, et de quand.
    expect(page.all('#tabs [data-tab="extractor"] .badge')[0].title).toMatch(
      /^À faire, d’après le Tableau de bord — relu à \d{2}:\d{2}$/,
    );
    // Rien n'est posté : la route est un GET, et le banc de captures la relaie.
    expect(page.posts).toEqual([]);
    expect(READ_ONLY_POSTS.has('/api/badges')).toBe(false);
  });

  it('le menu reste le menu : la sélection et les clics tiennent sous les pastilles', async () => {
    const page = await menu();
    expect(page.all('#tabs [data-tab="dashboard"]')[0].getAttribute('aria-current')).toBe('page');
    // Un clic sur la pastille est un clic sur son onglet.
    (page.all('#tabs [data-tab="character"] .badge')[0] as HTMLElement).click();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.all('#tabs [data-tab="character"]')[0].getAttribute('aria-current')).toBe('page');
    (page.all('#tabs [data-tab="effects"] .badge')[0] as HTMLElement).click();
    expect(page.el('tab-effects').hidden).toBe(false);
    expect(page.all('#tabs [aria-current]').map((b) => b.dataset.tab)).toEqual(['effects']);
  });

  it('l’en-tête suit l’écran, son aide est repliée ; Ctrl S n’enregistre que ce qui attend', async () => {
    const page = await menu();
    expect(page.el('page-title').textContent).toBe('Tableau de bord');
    page.el('help').click();
    expect(page.el('page-help').hidden).toBe(false);
    expect(page.all('#page-help li').length).toBeGreaterThan(0);
    page.all('#tabs [data-tab="names"]')[0].click();
    expect(page.el('page-title').textContent).toBe('Noms courts');
    expect(page.el('page-help').hidden).toBe(true);

    const save = page.all('#tab-names .savebar .btn.primary')[0] as HTMLButtonElement;
    const other = page.all('#tab-ranks .savebar .btn.primary')[0] as HTMLButtonElement;
    const saved = vi.fn();
    save.addEventListener('click', saved);
    other.addEventListener('click', saved);
    const press = () => {
      const e = new window.KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(e);
      return e.defaultPrevented;
    };
    save.disabled = true;
    other.disabled = false;
    // Rien à enregistrer ici : ni l'écran caché, ni la fenêtre « Enregistrer sous » du navigateur.
    expect(press()).toBe(true);
    expect(saved).not.toHaveBeenCalled();
    save.disabled = false;
    press();
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('rien à faire : aucune pastille, les libellés seuls', async () => {
    const page = await menu({ sections: {} });
    expect(page.served.reads).toBe(1);
    expect(page.all('#tabs .badge')).toEqual([]);
    expect(page.all('#tabs [data-group="data"]').map((b) => b.textContent)).toEqual([
      'Rangs',
      'Tables du jeu',
      'Extraction',
    ]);
  });

  it('venir au tableau de bord relit ; une section traitée perd sa pastille', async () => {
    const page = await menu();
    page.all('#tabs [data-tab="patch"]')[0].click();
    page.all('#tabs [data-tab="ranks"]')[0].click();
    await page.settle();
    // Ni Patch ni Rangs ne relisent.
    expect(page.served.reads).toBe(1);

    page.served.sections = { character: { count: 2, tone: 'danger' } };
    page.all('#tabs [data-tab="dashboard"]')[0].click();
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.badged()).toEqual(['character']);
    // Déjà dessus : un clic de plus n'est pas une venue.
    page.all('#tabs [data-tab="dashboard"]')[0].click();
    await page.settle();
    expect(page.served.reads).toBe(2);
  });

  it('un `post()` qui a committé relit après trois secondes, pas avant ; rien de committé : jamais', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // L'en-tête montre 1 commit à pousser (`/api/state`) : la réponse en rend 2.
    const page = await menu({
      posted: () => ({ ok: true, log: ['fait'], git: { branch: 'main', ahead: 2, behind: 0 } }),
    });
    page.served.sections = {};
    await page.post('/api/names');
    expect(page.el('push-count').textContent).toBe('2');
    // Le diff de l'inbox peut encore être celui d'avant : la relecture attend.
    await vi.advanceTimersByTimeAsync(2900);
    expect(page.served.reads).toBe(1);
    expect(page.badged()).toEqual(['character', 'effects', 'extractor']);
    await vi.advanceTimersByTimeAsync(100);
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.badged()).toEqual([]);
    // Une fois, pas en boucle.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(2);
    // Le même enregistrement, rejoué : le compte ne monte plus (rien à committer).
    await page.post('/api/names');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(2);

    // Un geste réussi dont le compte ne bouge pas : rien n'a été committé.
    const same = await menu({
      posted: () => ({ ok: true, log: ['fait'], git: { branch: 'main', ahead: 1, behind: 0 } }),
    });
    await same.post('/api/names');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(same.served.reads).toBe(1);

    // Un lot à moitié refusé qui a committé le reste : en échec, mais le compte monte.
    const half = await menu({
      posted: () => ({
        ok: false,
        log: ['2 refusés'],
        git: { branch: 'main', ahead: 2, behind: 0 },
      }),
    });
    await half.post('/api/ranks');
    await vi.advanceTimersByTimeAsync(3000);
    await half.settle();
    expect(half.served.reads).toBe(2);

    // Une réponse sans `git` : un geste qui ne committe pas.
    const bare = await menu({ posted: () => ({ ok: true, log: ['fait'] }) });
    await bare.post('/api/character/preview');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(bare.served.reads).toBe(1);

    // Sans amont, le compte ne dit rien : la réussite du geste en tient lieu.
    const none = { branch: 'essai', ahead: null, behind: 0 };
    let ok = true;
    const detached = await menu({ posted: () => ({ ok, log: ['fait'], git: none }) });
    await detached.post('/api/names');
    await detached.post('/api/names');
    await vi.advanceTimersByTimeAsync(3000);
    await detached.settle();
    expect(detached.served.reads).toBe(2);
    ok = false;
    await detached.post('/api/names');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(detached.served.reads).toBe(2);
  });

  it('« Pousser » ne relit pas les pastilles : un push ne change pas l’inbox', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const page = await menu();
    page.served.sections = {};
    page.el('push').click();
    await page.settle();
    expect(page.posts).toEqual(['/api/push']);
    // Le bouton suit (1 → 0), le tableau de bord aussi (`quick:saved`) — pas le menu.
    expect(page.el('push-count').textContent).toBe('0');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(1);
    expect(page.badged()).toEqual(['character', 'effects', 'extractor']);

    const refused = await menu({
      pushed: {
        ok: false,
        log: ['git push a échoué'],
        git: { branch: 'main', ahead: 1, behind: 1 },
      },
    });
    refused.el('push').click();
    await refused.settle();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refused.posts).toEqual(['/api/push']);
    expect(refused.served.reads).toBe(1);
  });

  it('Patch : le dry-run n’annonce rien et ne relit pas ; un geste qui écrit (`quick:changed`) relit après trois secondes, sans commit', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const page = await menu({ hash: '#patch' });
    expect(page.served.reads).toBe(1);
    let changed = 0;
    document.addEventListener('quick:changed', () => (changed += 1));

    // Le dry-run ne fait que lire : ni annonce, ni relecture.
    page.served.sections = { extractor: { count: 4, tone: 'warn' } };
    page.el('p-dry').click();
    await page.settle();
    expect(page.posts).toEqual(['/api/patch/promote']);
    expect(changed).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(1);
    expect(page.tabs('data')[2]).toEqual(['Extraction', '17', 'ko']);

    // « Promouvoir » écrit le validé, sans committer : annoncé, relu à trois secondes.
    expect(page.el('p-apply').disabled).toBe(false);
    page.el('p-apply').click();
    await page.settle();
    expect(page.posts).toEqual(['/api/patch/promote', '/api/patch/promote']);
    expect(changed).toBe(1);
    await vi.advanceTimersByTimeAsync(2900);
    expect(page.served.reads).toBe(1);
    await vi.advanceTimersByTimeAsync(100);
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.tabs('data')[2]).toEqual(['Extraction', '4', 'warn']);

    // Deux écritures rapprochées (le rafraîchissement, deux fois) : une seule
    // relecture, trois secondes après la dernière — un dry-run entre-temps n'y change rien.
    page.el('p-refresh').click();
    await page.settle();
    await vi.advanceTimersByTimeAsync(2000);
    page.el('p-refresh').click();
    await page.settle();
    page.el('p-dry').click();
    await page.settle();
    expect(page.posts.slice(2)).toEqual([
      '/api/patch/refresh',
      '/api/patch/refresh',
      '/api/patch/promote',
    ]);
    expect(changed).toBe(3);
    await vi.advanceTimersByTimeAsync(2900);
    expect(page.served.reads).toBe(2);
    await vi.advanceTimersByTimeAsync(100);
    await page.settle();
    expect(page.served.reads).toBe(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(3);
  });

  it('Patch : le commit des données relit après trois secondes, une fois', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const page = await menu({ hash: '#patch', dirty: 3 });
    let changed = 0;
    document.addEventListener('quick:changed', () => (changed += 1));
    page.served.sections = {};
    expect(page.el('p-commit').disabled).toBe(false);
    page.el('p-commit').click();
    await page.settle();
    expect(page.posts).toEqual(['/api/patch/commit']);
    // Annoncé par Patch ET vu par `post()` (le compte monte) : une seule relecture.
    expect(changed).toBe(1);
    expect(page.el('push-count').textContent).toBe('1');
    await vi.advanceTimersByTimeAsync(2900);
    expect(page.served.reads).toBe(1);
    await vi.advanceTimersByTimeAsync(100);
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.badged()).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(page.served.reads).toBe(2);
  });

  it('une route en erreur laisse le menu tel qu’il est, sans un mot au journal', async () => {
    const page = await menu();
    page.served.status = 500;
    page.all('#tabs [data-tab="patch"]')[0].click();
    page.all('#tabs [data-tab="dashboard"]')[0].click();
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.badged()).toEqual(['character', 'effects', 'extractor']);
    expect(page.el('journal').hidden).toBe(true);

    // Dès le chargement : un menu sans pastille, et la page s'ouvre quand même.
    const down = await menu({ status: 500 });
    expect(down.served.reads).toBe(1);
    expect(down.badged()).toEqual([]);
    expect(down.el('tab-dashboard').hidden).toBe(false);
    expect(down.el('journal').hidden).toBe(true);
  });

  it('un minuteur armé par une page fermée ne lit rien pour la suivante', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const old = await menu();
    old.el('push').click();
    await old.settle();
    const next = await menu();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(old.served.reads).toBe(1);
    expect(next.served.reads).toBe(1);
  });

  it('la route : `GET /api/badges` rend `badgesState`, sans rien d’autre du tableau de bord', () => {
    const server = readFileSync(resolve(import.meta.dirname, 'server.ts'), 'utf8');
    expect(server).toContain("if (req.method === 'GET' && url.pathname === '/api/badges') {");
    expect(server.match(/badgesState\(\)/g)).toHaveLength(1);
    expect(server.match(/dashboardState\(\)/g)).toHaveLength(1);
  });
});
