/** Ce que tous les onglets partagent (`lib.js`, `sortable.mjs`) : « Pousser », « Relancer quick », le journal, le glisser-déposer. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GitState } from './actions';
import { assemblePage } from './ui-serve';
import { UI, readTab, shell, openWindow } from './ui-page';

describe('gitBar — le bouton « Pousser » de l’en-tête', () => {
  afterEach(() => vi.unstubAllGlobals());

  /**
   * `gitBar` de la page, sur l'en-tête de la VRAIE coquille posé dans un
   * document happy-dom. `lib.js` est du JavaScript de navigateur, hors du
   * typage des scripts : il se charge par son chemin, et ne lit `document`
   * qu'à l'appel.
   */
  async function bar() {
    const { document } = openWindow();
    // Le menu latéral et l'en-tête : tout ce qui précède le journal.
    document.body.innerHTML = /<body>([\s\S]*?)<aside class="journal"/.exec(shell())?.[1] ?? '';
    vi.stubGlobal('document', document);
    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      gitBar: (git: GitState & { bench?: boolean }) => void;
    };
    const button = document.getElementById('push') as unknown as HTMLButtonElement;
    const count = document.getElementById('push-count') as unknown as HTMLElement;
    return { gitBar: lib.gitBar, button, count };
  }

  it('est éteint tant que l’état de git n’est pas arrivé', async () => {
    const { button, count } = await bar();
    expect(button.className).toBe('btn primary');
    expect(button.disabled).toBe(true);
    expect(count.textContent).toBe('0');
  });

  it('pose le compte des commits en attente et s’allume', async () => {
    const { gitBar, button, count } = await bar();
    gitBar({ branch: 'main', ahead: 2, behind: 0 });
    expect(count.textContent).toBe('2');
    expect(button.disabled).toBe(false);
    expect(button.title).toBe('2 commits à pousser sur main — lance la CI');
    expect(count.classList.contains('warn')).toBe(false);
  });

  it('s’éteint à zéro', async () => {
    const { gitBar, button, count } = await bar();
    gitBar({ branch: 'main', ahead: 1, behind: 0 });
    gitBar({ branch: 'main', ahead: 0, behind: 0 });
    expect(count.textContent).toBe('0');
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Rien à pousser');
  });

  it('dit le retard sur l’amont, sans s’éteindre', async () => {
    const { gitBar, button, count } = await bar();
    gitBar({ branch: 'main', ahead: 1, behind: 3 });
    expect(count.textContent).toBe('1');
    expect(count.classList.contains('warn')).toBe(true);
    expect(button.disabled).toBe(false);
    expect(button.title).toBe('3 commits sur origin que tu n’as pas : `git pull --rebase` d’abord');
  });

  it('le pied du menu dit le retard et le quick de banc, sans ouvrir le menu du poste', async () => {
    const { gitBar } = await bar();
    const say = () => document.getElementById('host-say')?.textContent;
    gitBar({ branch: 'main', ahead: 1, behind: 3 });
    expect(say()).toBe('3 commits de retard sur origin');
    expect(document.getElementById('host-git')?.textContent).toBe('main, 1 à pousser, 3 de retard');
    expect(document.getElementById('host-menu')?.hidden).toBe(true);
    gitBar({ branch: 'essai', ahead: 1, behind: 3, bench: true });
    expect(say()).toBe('Quick de banc');
  });

  it('dit « pas d’amont » quand la branche ne suit rien', async () => {
    const { gitBar, button, count } = await bar();
    gitBar({ branch: 'essai', ahead: null, behind: 0 });
    expect(count.textContent).toBe('pas d’amont');
    expect(button.disabled).toBe(true);
    expect(button.title).toContain('essai');
  });
});

describe('« Pousser » relu au retour sur la page, `post()` coupé', () => {
  afterEach(() => vi.unstubAllGlobals());

  /**
   * La VRAIE coquille et le vrai `lib.js`, démarrés par `sections.start()`, sans
   * section. `fetch` est factice : `/api/state` pose « Pousser » à 1, `/api/git`
   * répond ce que le test lui fait répondre (`git`), un POST passe par `posted`.
   */
  async function quick(
    opts: {
      git?: () => Promise<unknown>;
      posted?: (path: string) => Promise<unknown>;
      /** `/api/state` répond 500. */
      stateDown?: boolean;
      /** L'hôte que le serveur a posé dans la page (`stampPage`). */
      host?: string;
    } = {},
  ) {
    vi.resetModules();
    const window = openWindow({ url: 'http://localhost:4747/' });
    const { document } = window;
    document.body.innerHTML = (
      /<body>([\s\S]*)<\/body>/.exec(assemblePage(shell(), readTab))?.[1] ?? ''
    ).replace(/<script[\s\S]*?<\/script>/g, '');
    if (opts.host) document.head.innerHTML = `<meta name="quick-host" content="${opts.host}" />`;
    const answer = (data: unknown, status = 200) => ({
      ok: status < 400,
      status,
      json: async () => data,
    });
    const reads: string[] = [];
    const fetch = vi.fn(async (path: string, init?: unknown) => {
      if (path === '/api/state' && opts.stateDown) return answer({ error: 'curé illisible' }, 500);
      if (path === '/api/state')
        return answer({
          imgBase: 'https://img.test',
          git: { branch: 'main', ahead: 1, behind: 0 },
        });
      if (path === '/api/git') {
        reads.push(path);
        return opts.git ? opts.git() : answer({ branch: 'main', ahead: 1, behind: 0 });
      }
      if (init) return opts.posted ? opts.posted(path) : answer({ ok: true });
      return answer({});
    });
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void };
      post: (path: string, payload: unknown) => Promise<{ ok: boolean; log?: string[] }>;
    };
    lib.sections.start();
    const settle = async () => {
      for (let i = 0; i < 6; i++) await new Promise((done) => setTimeout(done, 0));
    };
    await settle();
    const el = (id: string) => document.getElementById(id) as unknown as HTMLButtonElement;
    return {
      window,
      fetch,
      lib,
      reads,
      settle,
      count: () => el('push-count').textContent,
      button: () => el('push'),
      log: () => el('log').textContent,
      state: () => el('journal').dataset.state,
      focus: () => window.dispatchEvent(new window.Event('focus')),
      visible: () => document.dispatchEvent(new window.Event('visibilitychange')),
      answer,
    };
  }
  /** Une réponse tenue : `release` la lâche. */
  const held = () => {
    let release: (v: unknown) => void = () => {};
    const promise = new Promise((done) => (release = done));
    return { promise, release };
  };

  it('`/api/state` en échec : le journal le dit, avec sa raison et le remède', async () => {
    const page = await quick({ stateDown: true });
    expect(page.state()).toBe('ko');
    expect(page.log()).toMatch(/État de quick illisible.*curé illisible.*recharge la page/);
  });

  it('le retour sur la page (`focus`, puis `visibilitychange`) relit `/api/git` et repose le compte', async () => {
    let ahead = 1;
    const page = await quick({
      git: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ branch: 'main', ahead, behind: 0 }),
      }),
    });
    expect(page.count()).toBe('1');
    expect(page.reads).toEqual([]);

    // Un commit au terminal entre-temps : le compte monte sans passer par l'accueil.
    ahead = 2;
    page.focus();
    await page.settle();
    expect(page.reads).toHaveLength(1);
    expect(page.count()).toBe('2');

    ahead = 3;
    page.visible();
    await page.settle();
    expect(page.reads).toHaveLength(2);
    expect(page.count()).toBe('3');
    expect(page.button().disabled).toBe(false);
  });

  it('le poste qui sert suit chaque réponse, sans rechargement ni lecture de plus', async () => {
    const from = (machine: object | null, status = 200) => ({
      ok: status < 400,
      status,
      headers: new Headers(
        machine ? { 'x-quick-machine': encodeURIComponent(JSON.stringify(machine)) } : {},
      ),
      json: async () => ({ branch: 'main', ahead: 1, behind: 0 }),
    });
    let next = from({ name: 'Fixe', host: 'pc-bureau', rank: 0 });
    const page = await quick({ git: async () => next });
    const brand = page.window.document.getElementById('machine')!;
    const shown = () => [
      brand.textContent?.replace(/\s+/g, ' ').trim(),
      brand.getAttribute('data-rank'),
      page.window.document.title,
    ];
    // Aucun en-tête encore : rien n'est deviné.
    expect(shown().slice(0, 2)).toEqual(['q quick', null]);

    page.focus();
    await page.settle();
    expect(shown()).toEqual(['F Fixe', '0', 'Fixe · quick']);
    expect(brand.getAttribute('title')).toContain('Fixe (pc-bureau)');

    // La bascule : l'autre poste répond.
    next = from({ name: 'Portable', host: 'pc-sac', rank: 1 });
    page.focus();
    await page.settle();
    expect(shown()).toEqual(['P Portable', '1', 'Portable · quick']);

    // Un 502 de Caddy ne dit pas de poste ; un hôte hors table perd la couleur.
    next = from(null, 502);
    page.focus();
    await page.settle();
    expect(shown()[0]).toBe('P Portable');
    next = from({ name: 'autre', host: 'autre', rank: null });
    page.focus();
    await page.settle();
    expect(shown()).toEqual(['A autre', null, 'autre · quick']);
  });

  it('le `fetch` direct d’une section montre aussi le poste ; un en-tête illisible ne casse rien', async () => {
    let raw = encodeURIComponent(JSON.stringify({ name: 'Portable', host: 'pc-sac', rank: 1 }));
    const page = await quick({
      posted: async () => ({
        ...page.answer({ ok: true }),
        headers: new Headers({ 'x-quick-machine': raw }),
        body: new Response('{"ok":true}').body,
      }),
    });
    const name = () => page.window.document.getElementById('machine-name')?.textContent;
    // Comme une section : le `fetch` global, sans `post` ni `getJson`.
    await fetch('/api/translate', { method: 'POST' });
    expect(name()).toBe('Portable');

    for (raw of ['%E0%A4%A', 'pas du json', 'null', '{}'])
      expect(await page.lib.post('/api/x', {}), raw).toMatchObject({ ok: true });
    expect(name()).toBe('Portable');
  });

  it('chaque envoi, `post` ou direct, joint le poste qui a servi la page ; une lecture non', async () => {
    const page = await quick({ host: 'pc-bureau' });
    const from = (path: string) => {
      const init = page.fetch.mock.calls.find(([p]) => p === path)?.[1] as RequestInit | undefined;
      const headers = new Headers(init?.headers);
      return [headers.get('x-quick-page'), headers.get('content-type')];
    };
    await page.lib.post('/api/x', {}).catch(() => {});
    await fetch('/api/y', { method: 'POST', headers: { 'content-type': 'application/json' } });
    page.focus();
    await page.settle();
    expect(from('/api/x')).toEqual(['pc-bureau', 'application/json']);
    expect(from('/api/y')).toEqual(['pc-bureau', 'application/json']);
    expect(from('/api/git')).toEqual([null, null]);
  });

  it('deux retours rapprochés font UNE lecture ; une lecture refusée garde le compte', async () => {
    const answer = held();
    let refuse = false;
    const page = await quick({
      git: async () => {
        if (refuse) throw new TypeError('Failed to fetch');
        await answer.promise;
        return {
          ok: true,
          status: 200,
          json: async () => ({ branch: 'main', ahead: 4, behind: 0 }),
        };
      },
    });
    page.focus();
    page.visible();
    page.focus();
    await page.settle();
    expect(page.reads).toHaveLength(1);
    answer.release(null);
    await page.settle();
    expect(page.count()).toBe('4');

    // Quick arrêté : rien ne se dit, le dernier état reste.
    refuse = true;
    page.focus();
    await page.settle();
    expect(page.reads).toHaveLength(2);
    expect(page.count()).toBe('4');
    expect(page.state()).toBe('idle');

    // Un quick lancé avant ce code (404) : pareil.
    refuse = false;
    const page2 = await quick({ git: async () => page.answer({ error: 'introuvable' }, 404) });
    page2.focus();
    await page2.settle();
    expect(page2.reads).toHaveLength(1);
    expect(page2.count()).toBe('1');
  });

  it('pendant un push, le compte suit mais « Pousser » reste éteint', async () => {
    const page = await quick({
      git: async () => page.answer({ branch: 'main', ahead: 5, behind: 0 }),
    });
    page.button().classList.add('busy');
    page.button().disabled = true;
    page.focus();
    await page.settle();
    expect(page.count()).toBe('5');
    expect(page.button().disabled).toBe(true);
  });

  it('un `fetch` qui rejette : `post()` résout `{ ok: false }`, le journal en échec, `/api/git` relu', async () => {
    const page = await quick({
      posted: async () => {
        throw new TypeError('Failed to fetch');
      },
      git: async () => page.answer({ branch: 'main', ahead: 2, behind: 0 }),
    });
    const out = await page.lib.post('/api/comics', { batches: [] });
    expect(out.ok).toBe(false);
    expect(out.log).toEqual([
      'connexion coupée : Failed to fetch — l’enregistrement a pu passer, relis l’état avant de recommencer',
    ]);
    expect(page.state()).toBe('ko');
    expect(page.log()).toContain('connexion coupée : Failed to fetch');
    // Le serveur a pu committer avant la coupure : « Pousser » est relu.
    await page.settle();
    expect(page.reads).toEqual(['/api/git']);
    expect(page.count()).toBe('2');
  });

  it('une réponse coupée en cours de lecture : `{ ok: false }` aussi, les étapes reçues gardées', async () => {
    const step = new TextEncoder().encode(`${JSON.stringify({ step: 'upload des planches' })}\n`);
    let reads = 0;
    const page = await quick({
      posted: async () => ({
        ok: true,
        status: 200,
        body: {
          getReader: () => ({
            read: async () => {
              reads += 1;
              if (reads === 1) return { value: step };
              throw new TypeError('network error');
            },
          }),
        },
      }),
    });
    // `post()` résout : un appelant sans `finally` (« Publier » des 4-comics,
    // `c-add` des codes promo) passe à la ligne qui rallume son bouton.
    const out = await page.lib.post('/api/comics', { batches: [] });
    expect(out).toEqual({
      ok: false,
      log: [
        'connexion coupée : network error — l’enregistrement a pu passer, relis l’état avant de recommencer',
      ],
    });
    expect(page.log()).toContain('upload des planches');
    expect(page.state()).toBe('ko');
    await page.settle();
    expect(page.reads).toEqual(['/api/git']);
  });

  /** Une réponse dont le corps rend `chunks`, un par lecture, puis se clôt. */
  const streamed = (status: number, chunks: string[]) => {
    const left = chunks.map((c) => new TextEncoder().encode(c));
    return async () => ({
      ok: status < 400,
      status,
      body: {
        getReader: () => ({
          read: async () => {
            const value = left.shift();
            return value ? { value } : { done: true };
          },
        }),
      },
    });
  };

  it('corps vide, statut 502 (le POST que Caddy n’a pas rejoué) : le statut dit pourquoi', async () => {
    const page = await quick({ posted: streamed(502, []) });
    const out = await page.lib.post('/api/discord/send', { content: 'x' });
    expect(out).toEqual({ ok: false, log: ['HTTP 502 — corps vide'] });
    expect(page.state()).toBe('ko');
    expect(page.log()).toContain('HTTP 502 — corps vide');
  });

  it('corps non JSON, statut 502 : `post()` résout avec le début de la page d’erreur', async () => {
    const html = '<html><body>502 Bad Gateway</body></html>';
    const page = await quick({ posted: streamed(502, [html]) });
    const out = await page.lib.post('/api/discord/send', { content: 'x' });
    expect(out).toEqual({ ok: false, log: [`HTTP 502 — ${html}`] });
    expect(page.state()).toBe('ko');
  });

  it('flux 200 clos sans `done` : « réponse interrompue », l’étape reçue gardée', async () => {
    const page = await quick({
      posted: streamed(200, [`${JSON.stringify({ step: 'envoi du message' })}\n`]),
    });
    const out = await page.lib.post('/api/discord/send', { content: 'x' });
    expect(out).toEqual({
      ok: false,
      log: ['HTTP 200 — réponse interrompue (flux clos sans issue)'],
    });
    expect(page.state()).toBe('ko');
    expect(page.log()).toContain('envoi du message');
    expect(page.log()).toContain('HTTP 200 — réponse interrompue (flux clos sans issue)');
  });
});

describe('log — le journal en haut de la page', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Lib = {
    log: (lines: string[], ok?: boolean, doing?: string) => void;
    journalWire: () => void;
  };

  /**
   * `log` de la page, sur l'aside de la VRAIE coquille (la méthode de
   * `gitBar`). Le presse-papiers est factice ; `scrollIntoView` aussi, pour
   * voir quand la page remonte au journal.
   */
  async function journal(clipboard: unknown = { writeText: vi.fn(() => Promise.resolve()) }) {
    const { document } = openWindow();
    document.body.innerHTML =
      /<p class="sr-only" id="journal-say"[\s\S]*?<\/aside>/.exec(shell())?.[0] ?? '';
    vi.stubGlobal('document', document);
    vi.stubGlobal('navigator', { clipboard });
    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as Lib;
    lib.journalWire();
    const el = (id: string) => document.getElementById(id) as unknown as HTMLElement;
    const aside = el('journal');
    const scroll = vi.fn();
    aside.scrollIntoView = scroll;
    return {
      log: lib.log,
      aside,
      scroll,
      bar: el('journal-toggle'),
      last: el('journal-last'),
      title: el('journal-title'),
      dot: el('journal-dot'),
      copy: el('journal-copy'),
      /** Les lignes de `#log`, ou `null` tant qu'il est replié. */
      lines: () =>
        el('log').hidden ? null : [...el('log').children].map((d) => [d.className, d.textContent]),
    };
  }

  it('n’occupe rien au repos', async () => {
    const { log, aside, last, copy, lines } = await journal();
    expect(aside.hidden).toBe(true);
    expect(aside.dataset.state).toBe('idle');
    expect(last.textContent).toBe('');
    expect(copy.hidden).toBe(true);
    expect(lines()).toBeNull();
    // Un journal vidé y revient.
    log(['Code requis.'], false);
    log([]);
    expect(aside.hidden).toBe(true);
    expect(aside.dataset.state).toBe('idle');
  });

  it('`run` : une ligne, l’étape en cours, ni journal déplié ni bouton', async () => {
    const { log, aside, scroll, bar, last, dot, copy, lines } = await journal();
    log([], undefined, 'envoi au serveur');
    expect(aside.hidden).toBe(false);
    expect(aside.dataset.state).toBe('run');
    expect(dot.className).toBe('dot run');
    expect(last.textContent).toBe('envoi au serveur');
    expect(last.hidden).toBe(false);
    expect(lines()).toBeNull();
    expect(copy.hidden).toBe(true);

    log(['écrit'], undefined, 'git commit');
    expect(last.textContent).toBe('git commit');
    log(['écrit', 'committé']);
    expect(last.textContent).toBe('committé');
    expect(aside.dataset.state).toBe('run');
    // Pas de journal déplié pendant qu'une opération court, même au clic.
    bar.click();
    expect(lines()).toBeNull();
    expect(bar.getAttribute('aria-expanded')).toBe('false');
    expect(scroll).not.toHaveBeenCalled();
  });

  it('`ok` : une ligne verte, la dernière, sans bouton — le clic déplie', async () => {
    const { log, aside, scroll, bar, last, title, dot, copy, lines } = await journal();
    log(['écrit', 'committé — 1 commit à pousser.'], true);
    expect(aside.hidden).toBe(false);
    expect(aside.dataset.state).toBe('ok');
    expect(dot.className).toBe('dot ok');
    expect(last.textContent).toBe('committé — 1 commit à pousser.');
    expect(last.hidden).toBe(false);
    expect(title.hidden).toBe(true);
    expect(lines()).toBeNull();
    expect(copy.hidden).toBe(true);
    expect(bar.getAttribute('aria-expanded')).toBe('false');
    // L'opération est finie : la page remonte au journal s'il ne se voit pas.
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    // Le vert : `data-state` sur la ligne, la classe sur la dernière étape.
    expect(readFileSync(resolve(UI, 'quick.css'), 'utf8')).toMatch(
      /\.journal\[data-state='ok'\] \.journal-last \{\s*color: var\(--success\);/,
    );

    bar.click();
    expect(bar.getAttribute('aria-expanded')).toBe('true');
    expect(lines()).toEqual([
      ['', 'écrit'],
      ['ok', 'committé — 1 commit à pousser.'],
    ]);
    // Déplié, le titre remplace la ligne ; toujours pas de bouton.
    expect(last.hidden).toBe(true);
    expect(title.hidden).toBe(false);
    expect(copy.hidden).toBe(true);
    bar.click();
    expect(lines()).toBeNull();
    expect(last.hidden).toBe(false);
  });

  it('`ko` : tout le journal d’office, la dernière ligne en rouge, et « Copier »', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const { log, aside, scroll, bar, dot, copy, lines } = await journal({ writeText });
    vi.useFakeTimers();
    log(['écrit', 'git commit', 'git push : refusé\n ! [rejected] main -> main'], false);
    expect(aside.hidden).toBe(false);
    expect(aside.dataset.state).toBe('ko');
    expect(dot.className).toBe('dot ko');
    expect(bar.getAttribute('aria-expanded')).toBe('true');
    expect(lines()).toEqual([
      ['', 'écrit'],
      ['', 'git commit'],
      ['ko', 'git push : refusé\n ! [rejected] main -> main'],
    ]);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    expect(copy.hidden).toBe(false);
    expect(copy.className).toBe('btn ghost sm');
    expect(copy.textContent).toBe('Copier');

    copy.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      'écrit\ngit commit\ngit push : refusé\n ! [rejected] main -> main',
    );
    expect(copy.textContent).toBe('copié');
    await vi.advanceTimersByTimeAsync(1999);
    expect(copy.textContent).toBe('copié');
    await vi.advanceTimersByTimeAsync(1);
    expect(copy.textContent).toBe('Copier');
  });

  it('« Copier » dit « impossible » quand le presse-papiers se refuse', async () => {
    const refused = { writeText: vi.fn(() => Promise.reject(new Error('NotAllowedError'))) };
    // Permission refusée, puis page non sécurisée : `navigator.clipboard` absent.
    for (const clipboard of [refused, null]) {
      const { log, copy } = await journal(clipboard);
      vi.useFakeTimers();
      log(['Code requis.'], false);
      copy.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(copy.textContent).toBe('impossible');
      await vi.advanceTimersByTimeAsync(2000);
      expect(copy.textContent).toBe('Copier');
      vi.useRealTimers();
    }
    expect(refused.writeText).toHaveBeenCalledExactlyOnceWith('Code requis.');
  });

  it('une opération suivante repart de zéro', async () => {
    const { log, aside, bar, last, copy, lines } = await journal();
    log(['écrit', 'git push : refusé'], false);
    expect(lines()).toHaveLength(2);

    log([], undefined, 'envoi au serveur');
    expect(aside.dataset.state).toBe('run');
    expect(lines()).toBeNull();
    expect(bar.getAttribute('aria-expanded')).toBe('false');
    expect(copy.hidden).toBe(true);
    expect(last.textContent).toBe('envoi au serveur');

    log(['git : rien à committer.'], true);
    expect(aside.dataset.state).toBe('ok');
    expect(last.textContent).toBe('git : rien à committer.');
    bar.click();
    expect(lines()).toEqual([['ok', 'git : rien à committer.']]);
  });
});

describe('sortable.mjs — le glisser-déposer d’une liste, par délégation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Le VRAI `sortable.mjs` sur deux rangées dans un document happy-dom vide. */
  async function rows() {
    vi.resetModules();
    const window = openWindow({ url: 'http://localhost:4747/' });
    const { document } = window;
    document.body.innerHTML = `<div id="root">
      <div class="row" id="a"><span class="it" draggable="true">a0</span><span class="it" draggable="true">a1</span><span class="it" draggable="true">a2</span><button>+</button></div>
      <div class="row" id="b"></div>
    </div>`;
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    const { sortable } = (await import(/* @vite-ignore */ resolve(UI, 'sortable.mjs'))) as {
      sortable: (
        root: HTMLElement,
        opts: {
          onMove: (from: number, to: number, fromList: HTMLElement, toList: HTMLElement) => void;
          item?: string;
          list?: string;
        },
      ) => () => void;
    };
    const el = (id: string) => document.getElementById(id) as unknown as HTMLElement;
    const items = (id: string) => [...el(id).querySelectorAll('.it')] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string) =>
      target.dispatchEvent(
        new window.Event(type, { bubbles: true, cancelable: true }) as unknown as Event,
      );
    const onMove = vi.fn<(from: number, to: number, a: HTMLElement, b: HTMLElement) => void>();
    const off = sortable(el('root'), { onMove, item: '.it', list: '.row' });
    return { el, items, fire, onMove, off };
  }

  it('saisi puis déposé sur un autre élément : `onMove(from, to)` dans la même liste, l’index d’arrivée compte le retrait ; les classes du geste retombent', async () => {
    const { el, items, fire, onMove } = await rows();
    const [a0, , a2] = items('a');
    fire(a0, 'dragstart');
    expect(a0.classList.contains('dragging')).toBe(true);
    // Survoler a2 (sans coordonnées : avant lui) pose le trait d'insertion.
    fire(a2, 'dragover');
    expect(a2.classList.contains('drop-before')).toBe(true);
    // Survoler la rangée hors de ses éléments : en fin.
    fire(el('a').querySelector('button') as unknown as HTMLElement, 'dragover');
    expect(a2.classList.contains('drop-before')).toBe(false);
    expect(el('a').classList.contains('drop-end')).toBe(true);
    fire(a2, 'drop');
    // a0 tombe avant a2 : l'index 2 moins son propre retrait = 1.
    expect(onMove).toHaveBeenCalledWith(0, 1, el('a'), el('a'));
    expect(a0.classList.contains('dragging')).toBe(false);
    expect(el('root').querySelectorAll('.drop-before, .drop-after, .drop-end')).toHaveLength(0);
  });

  it('déposé sur lui-même, ou juste avant son suivant : rien ne bouge ; `dragend` relâche', async () => {
    const { items, fire, onMove } = await rows();
    const [a0, a1] = items('a');
    fire(a0, 'dragstart');
    fire(a0, 'drop');
    expect(onMove).not.toHaveBeenCalled();
    fire(a0, 'dragstart');
    fire(a1, 'drop');
    expect(onMove).not.toHaveBeenCalled();
    fire(a0, 'dragstart');
    fire(a0, 'dragend');
    expect(a0.classList.contains('dragging')).toBe(false);
    // Plus rien de saisi : un dépôt ne fait rien.
    fire(a1, 'drop');
    expect(onMove).not.toHaveBeenCalled();
  });

  it('déposé dans une AUTRE liste (vide) : `onMove` avec les deux listes, en fin ; débranché, plus rien', async () => {
    const { el, items, fire, onMove, off } = await rows();
    const [, a1] = items('a');
    fire(a1, 'dragstart');
    fire(el('b'), 'dragover');
    expect(el('b').classList.contains('drop-end')).toBe(true);
    fire(el('b'), 'drop');
    expect(onMove).toHaveBeenCalledWith(1, 0, el('a'), el('b'));
    // Hors de toute liste : rien.
    fire(items('a')[0], 'dragstart');
    fire(el('root'), 'drop');
    expect(onMove).toHaveBeenCalledTimes(1);
    off();
    fire(items('a')[0], 'dragstart');
    expect(items('a')[0].classList.contains('dragging')).toBe(false);
  });
});

describe('« Relancer quick » — le bouton de l’en-tête', () => {
  afterEach(() => vi.unstubAllGlobals());

  /**
   * La VRAIE coquille et le vrai `lib.js`, démarrés sans section. `confirm` dit
   * `yes`, `POST /api/restart` rend `restart` (une pièce JSON, comme le
   * serveur), `GET /api/ping` rend tour à tour les PID de `pings` (`null` : le
   * serveur ne répond pas encore), et `location.reload` est compté.
   */
  async function page(opts: {
    yes?: boolean;
    restart: unknown;
    status?: number;
    pings: (number | { pid: number; host: string } | null)[];
  }) {
    vi.resetModules();
    const window = openWindow({ url: 'http://localhost:4747/' });
    const { document } = window;
    document.body.innerHTML = (
      /<body>([\s\S]*)<\/body>/.exec(assemblePage(shell(), readTab))?.[1] ?? ''
    ).replace(/<script[\s\S]*?<\/script>/g, '');
    const one = (data: unknown, status = 200) => {
      let sent = false;
      return {
        ok: status < 400,
        status,
        json: async () => data,
        body: {
          getReader: () => ({
            read: async () => {
              if (sent) return { done: true };
              sent = true;
              return { value: new TextEncoder().encode(JSON.stringify(data)) };
            },
          }),
        },
      };
    };
    const posted: string[] = [];
    const fetch = vi.fn(async (path: string, init?: unknown) => {
      if (path === '/api/state') return one({ git: { branch: 'main', ahead: 0, behind: 0 } });
      if (path === '/api/ping') {
        const ping = opts.pings.shift();
        if (ping === null || ping === undefined) throw new TypeError('Failed to fetch');
        return one({ ok: true, ...(typeof ping === 'number' ? { pid: ping } : ping) });
      }
      if (init) {
        posted.push(path);
        return one(opts.restart, opts.status ?? 200);
      }
      return one({});
    });
    const reload = vi.fn();
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', { ...window.location, hash: '', reload });
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    const asked: string[] = [];
    vi.stubGlobal('confirm', (q: string) => (asked.push(q), opts.yes ?? true));
    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: {
        start: () => void;
        register: (name: string, section: { dirty: () => boolean }) => void;
      };
      relaunch: (o?: { every?: number; within?: number }) => Promise<boolean>;
    };
    lib.sections.start();
    const el = (id: string) => document.getElementById(id) as unknown as HTMLButtonElement;
    return {
      lib,
      pings: opts.pings,
      posted,
      reload,
      asked,
      button: () => el('restart'),
      quit: el('quit'),
      settle: () => new Promise((done) => setTimeout(done, 10)),
      log: () => el('log').textContent,
      state: () => el('journal').dataset.state,
    };
  }

  it('est dans le menu du poste, à côté de « Quitter »', () => {
    const menu = /id="host-menu"[\s\S]*?<\/div>/.exec(shell())?.[0] ?? '';
    expect(menu).toContain('id="restart"');
    expect(menu.indexOf('id="restart"')).toBeLessThan(menu.indexOf('id="quit"'));
  });

  it('demande d’abord ; refusé, rien ne part', async () => {
    const p = await page({ yes: false, restart: { ok: true, pid: 1 }, pings: [] });
    expect(await p.lib.relaunch({ every: 1, within: 50 })).toBe(false);
    expect(p.asked[0]).toContain('Relancer quick ?');
    expect(p.posted).toEqual([]);
  });

  it('accepté : attend un AUTRE PID sur `/api/ping`, puis recharge la page', async () => {
    // L'ancien répond encore, puis plus personne, puis le nouveau.
    const p = await page({
      restart: { ok: true, log: ['quick redémarre…'], pid: 41 },
      pings: [41, null, 42],
    });
    const out = p.lib.relaunch({ every: 1, within: 2000 });
    expect(await out).toBe(true);
    expect(p.posted).toEqual(['/api/restart']);
    expect(p.reload).toHaveBeenCalledTimes(1);
  });

  it('l’autre poste répond pendant l’arrêt : la page attend le sien', async () => {
    const p = await page({
      restart: { ok: true, log: [], pid: 41, host: 'pc-bureau' },
      pings: [{ pid: 7, host: 'pc-sac' }, { pid: 42, host: 'pc-bureau' }, null],
    });
    expect(await p.lib.relaunch({ every: 1, within: 2000 })).toBe(true);
    expect(p.pings).toEqual([null]);
  });

  it('« Quitter » demande d’abord, dit la saisie en attente ; refusé, rien ne part', async () => {
    const p = await page({ yes: false, restart: { ok: true }, pings: [] });
    p.quit.click();
    await p.settle();
    expect(p.asked[0]).toContain('Quitter quick ?');
    expect(p.asked[0]).not.toContain('non enregistrés');
    p.lib.sections.register('names', { dirty: () => true });
    p.quit.click();
    await p.settle();
    expect(p.asked[1]).toContain('non enregistrés');
    expect(p.posted).toEqual([]);
  });

  it('« Quitter » pendant un geste : le serveur refuse, la page reste utilisable', async () => {
    const error = 'Arrêt refusé : un geste est en cours (/api/ranks) — attends sa fin.';
    const p = await page({ restart: { ok: false, error }, status: 409, pings: [] });
    p.quit.click();
    await p.settle();
    expect(p.posted).toEqual(['/api/quit']);
    expect(p.log()).toContain(error);
    expect(p.quit.disabled).toBe(false);
  });

  it('« Quitter » accepté : la page s’éteint', async () => {
    const p = await page({ restart: { ok: true, log: ['Serveur arrêté'] }, pings: [] });
    p.quit.click();
    await p.settle();
    expect(p.quit.disabled).toBe(true);
  });

  it('refusé par le serveur (un geste court) : le journal dit lequel, le bouton se rallume', async () => {
    const error = 'Relance refusée : un geste est en cours (/api/ranks) — attends sa fin.';
    const p = await page({ restart: { ok: false, error }, status: 409, pings: [] });
    expect(await p.lib.relaunch({ every: 1, within: 50 })).toBe(false);
    expect(p.log()).toContain(error);
    expect(p.state()).toBe('ko');
    expect(p.button().disabled).toBe(false);
    expect(p.reload).not.toHaveBeenCalled();
  });

  it('pas de retour dans le délai : le journal dit de lire la sortie du serveur', async () => {
    const p = await page({ restart: { ok: true, pid: 41 }, pings: [41, 41, 41, 41, 41, 41] });
    expect(await p.lib.relaunch({ every: 5, within: 20 })).toBe(false);
    expect(p.state()).toBe('ko');
    expect(p.log()).toContain('outerpedia-quick.log');
    expect(p.button().disabled).toBe(false);
    expect(p.reload).not.toHaveBeenCalled();
  });
});
