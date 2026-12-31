import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GitState } from './actions';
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

describe('Tableau de bord — la page, sur le vrai markup', () => {
  afterEach(() => vi.unstubAllGlobals());

  interface Dash {
    today: string;
    inbox:
      | {
          key: string;
          label: string;
          detail: string;
          tone: string;
          tab: string | null;
          sheet?: string;
        }[]
      | null;
    git: {
      branch: string;
      ahead: number | null;
      behind: number;
      last: { hash: string; subject: string; when: string } | null;
      dirty: number;
    } | null;
    game: {
      site: string;
      version: string | null;
      client: string;
    } | null;
    banners: {
      active: { id: string; name: string; daysLeft: number }[];
      upcoming: { id: string; name: string; inDays: number }[];
      missing: number;
      drift: number;
      gameError?: string;
    } | null;
    coupons: {
      total: number;
      active: number;
      next: string | null;
      error?: string;
    } | null;
    notes: { id: string; date: string; title: string }[];
    errors: Record<string, string>;
  }

  type Proposal = { files: string[]; error?: string };

  const field = (key: string, label: string, done: number, missing: number) => ({
    key,
    label,
    done,
    missing: Array.from({ length: missing }, (_, i) => ({ id: String(i) })),
  });
  const COVER = {
    total: 132,
    fields: [
      field('prosCons', 'Pros / Cons', 49, 83),
      field('synergies', 'Synergies', 25, 107),
      field('tags', 'Tags', 44, 88),
      field('rank', 'Rang PvE', 132, 0),
      field('shortName', 'Nom court', 36, 96),
    ],
  };

  /** Un poste où chaque carte a quelque chose à dire. */
  const busy = (over: Partial<Dash> = {}): Dash => ({
    today: '2026-10-08',
    inbox: [
      {
        key: 'tags',
        label: 'Dead inline tags',
        detail: '2 tag(s) resolve to nothing',
        tone: 'danger',
        tab: null,
      },
      {
        key: 'extract:character',
        label: 'Character',
        detail: '1 new',
        tone: 'warn',
        tab: 'extractor/character',
      },
      {
        key: 'extract:item',
        label: 'Item',
        detail: '3 typo',
        tone: 'muted',
        tab: 'names',
      },
    ],
    git: {
      branch: 'main',
      ahead: 2,
      behind: 0,
      last: { hash: 'f1b28e5', subject: 'feat(quick): tableau de bord', when: 'il y a 3 heures' },
      dirty: 3,
    },
    game: { site: '1.11.404', version: '1.11.404', client: 'same' },
    banners: {
      active: [
        { id: '2', name: 'Bella', daysLeft: 1 },
        { id: '1', name: 'Anna', daysLeft: 12 },
      ],
      upcoming: [{ id: '4', name: 'Dana', inDays: 5 }],
      missing: 2,
      drift: 1,
    },
    coupons: {
      total: 13,
      active: 8,
      next: '2026-10-08',
    },
    notes: [{ id: '1', date: '2026-10-07', title: '[Notice] 10/7 Rolling Patch' }],
    errors: {},
    ...over,
  });

  /** Le même poste, sans rien à signaler. */
  const quiet = (over: Partial<Dash> = {}): Dash =>
    busy({
      inbox: [],
      git: { branch: 'main', ahead: 0, behind: 0, last: null, dirty: 0 },
      banners: { active: [], upcoming: [], missing: 0, drift: 0 },
      coupons: { total: 0, active: 0, next: null },
      notes: [],
      ...over,
    });

  /**
   * La page de quick dans un document happy-dom, comme pour Noms et Bannières :
   * la VRAIE coquille assemblée, le vrai `lib.js` et le vrai
   * `tabs/dashboard.js` (eux seuls), démarrés par `sections.start()`. `fetch`
   * est factice : il sert `served.state`, compte les lectures de
   * `/api/dashboard` et répond à « Pousser ».
   */
  async function dashboard(
    opts: {
      state?: Dash;
      hash?: string;
      /** `/api/dashboard/proposal` : sa réponse (rien, par défaut), ou `'never'` — il traîne. */
      proposal?: Proposal | 'never';
      pushed?: unknown;
      status?: number;
      git?: GitState;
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

    const served = {
      state: opts.state ?? busy(),
      reads: 0,
      retries: 0,
      proposal: opts.proposal ?? { files: [] },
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
      if (path === '/api/dashboard') {
        served.reads += 1;
        return opts.status
          ? answer({ ok: false, log: ['Error: route cassée'] }, false)
          : answer(served.state);
      }
      if (path.startsWith('/api/dashboard/proposal')) {
        if (path.endsWith('?retry=1')) served.retries += 1;
        return served.proposal === 'never' ? new Promise(() => {}) : answer(served.proposal);
      }
      if (path === '/api/character/coverage') return answer(COVER);
      if (path === '/api/push')
        return answer(
          opts.pushed ?? {
            ok: true,
            log: ['poussé — la CI build et déploie.'],
            git: { branch: 'main', ahead: 0, behind: 0 },
          },
        );
      if (path === '/api/character/roster')
        return opts.heroes === 'down' ? ROSTER_DOWN : answer({ roster: opts.heroes ?? [] });
      // `/api/state`, sans `git` d'office : l'en-tête ne suit alors que le
      // tableau de bord.
      return answer({ imgBase: 'https://img.test', host: 'banc', port: 4747, git: opts.git });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    // `quick:saved` : happy-dom ne distribue que SES événements, pas l'`Event`
    // de Node que `lib.js` construirait ici.
    vi.stubGlobal('Event', window.Event);

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'dashboard.js'));
    lib.sections.start();
    const settle = async () => {
      for (let i = 0; i < 3; i++) await new Promise((done) => setTimeout(done, 0));
    };
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLButtonElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const text = (node: Element | null | undefined) =>
      (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return {
      el,
      all,
      text,
      served,
      posts,
      settle,
      rosterReads: () => rosterReads(fetch),
      /** « À faire » : la pastille, ce qui s'y lit, le bouton et où il mène. */
      todo: () =>
        all('#h-todo .h-row').map((li) => {
          const button = li.querySelector('button');
          return [
            li.querySelector('.dot')?.className.trim(),
            text(li.querySelector('span')),
            button ? `${text(button)} ${button.getAttribute('data-go') ?? ''}`.trim() : '',
          ];
        }),
      /** Les lignes cliquables d'un bloc. */
      rows: (id: string) =>
        all(`#${id} .row-btn`).map((b) => [
          ...[...b.querySelectorAll('.row-txt > span, :scope > span:not(.row-txt, .ht)')].map(text),
          b.dataset.go,
        ]),
      /** Les phrases d'un bloc : rien à montrer, ou illisible. */
      notes: (id: string) => all(`#${id} .h-note`).map((p) => text(p)),
    };
  }

  it('le groupe Accueil en tête : il ouvre la page, et le tableau de bord se lit', async () => {
    const page = await dashboard();
    expect(page.all('#tabs h3').map((h) => page.text(h))).toEqual([
      'Accueil',
      'Contenu',
      'Publication',
      'Données',
      'Outils',
    ]);
    expect(
      page.all('#tabs [data-group="home"]').map((b) => [b.dataset.tab, b.textContent]),
    ).toEqual([
      ['dashboard', 'Tableau de bord'],
      ['patch', 'Patch'],
    ]);
    // Sans hash : la première section du premier groupe, et elle seule.
    expect(
      page
        .all('main > section')
        .filter((s) => !s.hidden)
        .map((s) => s.id),
    ).toEqual(['tab-dashboard']);
    expect(page.all('#tabs [data-tab="dashboard"]')[0].getAttribute('aria-current')).toBe('page');
    // Tous les écrans sont au menu, un seul est l'écran courant.
    expect(page.all('#tabs button')).toHaveLength(19);
    expect(page.all('#tabs [aria-current]')).toHaveLength(1);
    // Pas `wide` : la section reste dans les 1200 px.
    expect(page.all('main')[0].classList.contains('wide')).toBe(false);
    expect(page.served.reads).toBe(1);
    expect(page.posts).toEqual([]);
  });

  it('« À faire » : ce qui demande un geste, en français, chacun à son écran', async () => {
    const page = await dashboard();
    expect(page.todo()).toEqual([
      ['dot warn', '2 enregistrements à mettre en ligne', 'Pousser'],
      ['dot ko', '2 tags inconnus du site', ''],
      ['dot warn', 'Héros 1 à intégrer', 'Ouvrir extractor/character'],
      ['dot', 'Items 3 à corriger', 'Ouvrir names'],
      ['dot warn', '2 bannières à ajouter, 1 à aligner sur le jeu', 'Ouvrir banners'],
    ]);
    // Un code promo qui se termine n'est pas une chose à faire (sevih, 31/12).
    expect(page.text(page.el('h-todo'))).not.toContain('code');
    // L'en-tête dit le même compte.
    expect(page.text(page.el('push-count'))).toBe('2');
  });

  it('des tags inconnus : où ils sont ; une forme que la page ne connaît pas garde ses mots', async () => {
    const base = { tone: 'danger', tab: null };
    const page = await dashboard({
      state: quiet({
        inbox: [
          {
            ...base,
            key: 'tags',
            label: 'Dead inline tags',
            detail: '1 tag(s) resolve to nothing — gear-presets.json.dps',
          },
          {
            ...base,
            key: 'tags',
            label: 'Dead inline tags',
            detail: '1 tag(s) resolve to nothing',
            tab: 'character/2000012/pros-cons',
            sheet: 'character/2000012/pros-cons',
          },
          {
            ...base,
            key: 'extract',
            label: 'Extraction',
            detail: 'contrôle impossible : table absente',
            tab: 'extractor',
          },
          {
            key: 'extract:monster',
            label: 'Monster',
            detail: '2 new · 1 diff · 3 removed',
            tone: 'danger',
            tab: 'extractor/monster',
          },
          {
            key: 'assets',
            label: 'Assets',
            detail: '40 missing from the pool',
            tone: 'warn',
            tab: 'gamedata',
          },
        ],
      }),
    });
    expect(page.todo()).toEqual([
      ['dot ko', '1 tag inconnu du site gear-presets.json.dps', ''],
      ['dot ko', '1 tag inconnu du site', 'Ouvrir character/2000012/pros-cons'],
      ['dot ko', 'Extraction contrôle impossible : table absente', 'Ouvrir extractor'],
      ['dot ko', 'Monstres 2 à intégrer, 1 à revoir, 3 retirés du jeu', 'Ouvrir extractor/monster'],
      ['dot warn', '40 images du jeu manquantes', 'Ouvrir gamedata'],
    ]);
  });

  it('rien à signaler : « Rien à faire. »', async () => {
    const page = await dashboard({ state: quiet() });
    expect(page.todo()).toEqual([]);
    expect(page.notes('h-todo')).toEqual(['Rien à faire.']);
    expect(page.notes('h-live')).toEqual(['Aucune bannière.']);
    expect(page.rows('h-live')).toEqual([['Aucun code promo actif', '', 'coupons']]);
    expect(page.notes('h-notes')).toEqual(['Aucune note lue.']);
  });

  it('« Fiches à compléter » : ce qui manque le plus d’abord, sans les champs facultatifs', async () => {
    const page = await dashboard();
    expect(page.rows('h-cov')).toEqual([
      ['Synergies', '107 à faire', 'character/manque/synergies'],
      ['Pros / Cons', '83 à faire', 'character/manque/prosCons'],
    ]);
    page.all('#h-cov .row-btn')[1].click();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(location.hash).toBe('#character/manque/prosCons');
  });

  it('« En ligne en ce moment » et les notes : des faits, sans couleur d’alerte', async () => {
    const page = await dashboard();
    expect(page.rows('h-live')).toEqual([
      ['Bella', 'bannière, dernier jour', 'banners'],
      ['Anna', 'bannière, encore 12 jours', 'banners'],
      ['Dana', 'bannière, dans 5 jours', 'banners'],
      ['8 codes promo actifs', 'le prochain se termine le 08/10/2026', 'coupons'],
    ]);
    expect(page.all('#h-live .badge, #h-live .dot')).toEqual([]);
    expect(page.rows('h-notes')).toEqual([
      ['[Notice] 10/7 Rolling Patch', '07/10/2026', 'discord/note/1'],
    ]);
    page.all('#h-live .row-btn')[3].click();
    expect(page.el('tab-coupons').hidden).toBe(false);
  });

  it('le jeu : à jour, un patch qui attend, sans client, en retard', async () => {
    const game = async (over: Partial<NonNullable<Dash['game']>>) => {
      const page = await dashboard({
        state: quiet({ game: { site: '1.11.404', version: '1.11.404', client: 'same', ...over } }),
      });
      return [page.all('#h-game .dot')[0].className, page.text(page.el('h-game')), page.todo()];
    };
    expect(await game({})).toEqual(['dot ok', 'Le site est à jour avec le jeu1.11.404', []]);
    expect(await game({ version: '1.11.405', client: 'ahead' })).toEqual([
      'dot warn',
      'Un patch attend1.11.404',
      [['dot warn', 'Un patch du jeu attend version 1.11.405', 'Ouvrir patch']],
    ]);
    expect((await game({ version: null, client: 'absent' }))[1]).toBe(
      'Le jeu n’est pas installé sur ce poste1.11.404',
    );
    expect((await game({ version: '1.11.403', client: 'behind' }))[1]).toBe(
      'Le jeu de ce poste est en retard sur le site1.11.404',
    );
  });

  it('ce que « Appliquer » écrirait : ses fichiers ; tant qu’il se calcule, « Rien à faire » ne se dit pas', async () => {
    const rows = async (files: string[]) =>
      (await dashboard({ state: quiet(), proposal: { files } })).todo();
    expect(await rows(['glossaries.json', 'solver/version.json'])).toEqual([
      [
        'dot warn',
        '2 fichiers du jeu à appliquer glossaries.json, solver/version.json',
        'Ouvrir patch',
      ],
    ]);
    expect((await rows(['a', 'b', 'c', 'd', 'e']))[0][1]).toBe(
      '5 fichiers du jeu à appliquer a, b, c, d et 1 de plus',
    );

    const slow = await dashboard({ state: quiet(), proposal: 'never' });
    expect(slow.notes('h-todo')).toEqual(['Comparaison avec le jeu…']);
    expect(slow.el('h-refresh').disabled).toBe(false);
    expect((await dashboard({ proposal: 'never' })).todo()).toHaveLength(5);
  });

  it('un échec se dit, « Réessayer » le relance, et lui seul', async () => {
    const page = await dashboard({
      state: quiet(),
      proposal: { files: [], error: 'délai de 15 s dépassé, arrêté' },
    });
    expect(page.todo()).toEqual([
      ['dot ko', 'Comparaison avec le jeu impossible délai de 15 s dépassé, arrêté', 'Réessayer'],
    ]);
    page.served.proposal = { files: [] };
    page.all('#h-todo [data-retry]')[0].click();
    await page.settle();
    expect(page.notes('h-todo')).toEqual(['Rien à faire.']);
    expect(page.served.retries).toBe(1);
    expect(page.served.reads).toBe(1);
  });

  it('le dépôt en retard : dit avec le geste ; sans amont, rien', async () => {
    const late = await dashboard({
      state: quiet({ git: { branch: 'main', ahead: 1, behind: 3, last: null, dirty: 1 } }),
    });
    expect(late.todo()).toEqual([
      ['dot warn', '1 enregistrement à mettre en ligne', 'Pousser'],
      ['dot warn', '3 commits à récupérer `git pull --rebase`, au terminal, avant de pousser', ''],
    ]);
    expect(late.el('push-count').classList.contains('warn')).toBe(true);
    const none = await dashboard({
      state: quiet({ git: { branch: 'essai', ahead: null, behind: 0, last: null, dirty: 0 } }),
    });
    expect(none.todo()).toEqual([]);
    expect(none.text(none.el('push-count'))).toBe('pas d’amont');
  });

  it('un bloc illisible le dit à sa place, les autres sont servis', async () => {
    const page = await dashboard({
      state: busy({
        inbox: null,
        game: null,
        banners: null,
        errors: {
          inbox: 'extraction indisponible',
          game: 'manifest.dat illisible',
          banners: 'banner.json cassé',
        },
      }),
    });
    expect(page.todo().at(-1)).toEqual([
      'dot ko',
      'Contrôles illisible extraction indisponible',
      '',
    ]);
    expect(page.notes('h-game')).toEqual(['Illisible : manifest.dat illisible']);
    expect(page.notes('h-live')).toEqual(['Illisible : banner.json cassé']);
    expect(page.rows('h-live')).toHaveLength(1);
    expect(page.el('journal').hidden).toBe(true);

    const local = await dashboard({
      state: quiet({
        coupons: { total: 1, active: 1, next: '2026-10-31', error: 'R2 unreadable' },
      }),
    });
    expect(local.rows('h-live')).toEqual([
      [
        '1 code promo actif',
        'le prochain se termine le 31/10/2026, copie de ce poste, R2 injoignable',
        'coupons',
      ],
    ]);
  });

  it('une route en erreur passe par le journal, et « Actualiser » se rallume', async () => {
    const page = await dashboard({ status: 500 });
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.text(page.el('log'))).toContain('Tableau de bord illisible');
    expect(page.text(page.el('log'))).toContain('Error: route cassée');
    expect(page.el('h-refresh').disabled).toBe(false);
    expect(page.el('h-refresh').classList.contains('busy')).toBe(false);
  });

  it('« Actualiser » relit, et redessine ce que le serveur dit maintenant', async () => {
    const page = await dashboard();
    page.served.state = quiet();
    page.el('h-refresh').click();
    expect(page.el('h-refresh').disabled).toBe(true);
    expect(page.el('h-refresh').classList.contains('busy')).toBe(true);
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(page.notes('h-todo')).toEqual(['Rien à faire.']);
    expect(page.el('h-refresh').disabled).toBe(false);
  });

  it('quitter puis revenir relit ; ouvert ailleurs, il ne lit rien avant qu’on y vienne', async () => {
    const page = await dashboard({ hash: '#coupons' });
    expect(page.el('tab-dashboard').hidden).toBe(true);
    expect(page.served.reads).toBe(0);
    const menu = page.all('#tabs [data-tab="dashboard"]')[0];
    menu.click();
    await page.settle();
    expect(page.served.reads).toBe(1);
    page.all('#h-todo [data-go="names"]')[0].click();
    expect(page.el('tab-names').hidden).toBe(false);
    menu.click();
    await page.settle();
    expect(page.served.reads).toBe(2);
  });

  it('`quick:saved` : un geste réussi relit le tableau s’il est à l’écran — pas autrement', async () => {
    const page = await dashboard();
    expect(page.el('push').disabled).toBe(false);
    page.served.state = quiet();
    // « Pousser » de la liste est celui de l'en-tête.
    page.all('#h-todo [data-push]')[0].click();
    await page.settle();
    expect(page.posts).toEqual(['/api/push']);
    expect(page.served.reads).toBe(2);
    expect(page.notes('h-todo')).toEqual(['Rien à faire.']);

    // Un push refusé n'a rien changé : pas de relecture.
    const refused = await dashboard({
      pushed: {
        ok: false,
        log: ['git push a échoué'],
        git: { branch: 'main', ahead: 2, behind: 1 },
      },
    });
    refused.el('push').click();
    await refused.settle();
    expect(refused.posts).toEqual(['/api/push']);
    expect(refused.served.reads).toBe(1);

    // Tableau caché : il se relira en revenant, pas maintenant.
    const hidden = await dashboard({
      hash: '#coupons',
      git: { branch: 'main', ahead: 1, behind: 0 },
    });
    expect(hidden.el('push').disabled).toBe(false);
    hidden.el('push').click();
    await hidden.settle();
    expect(hidden.posts).toEqual(['/api/push']);
    expect(hidden.served.reads).toBe(0);
  });

  it('les bannières portent la vignette complète ; le roster lu une fois, « Rafraîchir » compris', async () => {
    const heroes = [rosterHero('2', 'Bella'), rosterHero('4', 'Dana', RARE_MAGE)];
    const page = await dashboard({ heroes });
    const tiles = () => page.all('#h-live .row-btn > .ht');
    // Bella (active) et Dana (à venir) sont du roster servi ; Anna n'y est pas.
    expect(tiles().map(tileLook)).toEqual([TILE_FULL, TILE_NEUTRAL, TILE_RARE_MAGE]);
    expect(tiles().map((t) => t.getAttribute('style'))).toEqual(
      Array.from({ length: 3 }, () => '--ht:32px'),
    );
    expect(page.rosterReads()).toBe(1);

    // « Rafraîchir » relit le tableau, pas le roster.
    page.el('h-refresh').click();
    await page.settle();
    expect(page.served.reads).toBe(2);
    expect(tiles().map(tileLook)).toEqual([TILE_FULL, TILE_NEUTRAL, TILE_RARE_MAGE]);
    expect(page.rosterReads()).toBe(1);

    // Illisible : les vignettes neutres, comme avant, et le journal au repos.
    const down = await dashboard({ heroes: 'down' });
    expect(down.all('#h-live .row-btn > .ht').map(tileLook)).toEqual([
      TILE_NEUTRAL,
      TILE_NEUTRAL,
      TILE_NEUTRAL,
    ]);
    expect(down.el('journal').hidden).toBe(true);

    // Tableau caché au démarrage : rien n'est lu tant qu'il ne vient pas à l'écran.
    const hidden = await dashboard({ hash: '#coupons', heroes });
    expect(hidden.rosterReads()).toBe(0);
  });
});
