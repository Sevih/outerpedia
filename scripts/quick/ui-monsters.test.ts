import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assemblePage } from './ui-serve';
import { UI, readTab, shell, openWindow } from './ui-page';

describe('Monstres — la page, sur le vrai markup', () => {
  afterEach(() => vi.unstubAllGlobals());

  const BOSS = '4318062';
  const TWIN = '4318061';
  const ADD = '4044007';
  const MOB = '4004100';
  interface Guide {
    category: string;
    slug: string;
    title: string;
  }
  const JC: Guide = {
    category: 'joint-challenge',
    slug: 'annihilator',
    title: 'Annihilator Guide',
  };
  const S3: Guide = { category: 'adventure', slug: 'S3-1-10', title: 'S3 Hard : Annihilator' };
  const FROST: Guide = { category: 'guild-raid', slug: 'frost-legion', title: 'Frost Legion' };
  /** Le roster du serveur : trois monstres des guides, puis un du site, sans guide. */
  const ROSTER = [
    {
      id: BOSS,
      name: 'Annihilator',
      type: 'area_boss',
      icon: '/images/ui/boss/MT_4014002.webp',
      place: 'Joint Challenge',
      modes: ['joint-challenge'],
      zones: ['Defeat the Annihilator Very Hard'],
      guides: [JC, S3],
    },
    {
      id: TWIN,
      name: 'Annihilator',
      type: 'boss',
      icon: 'https://cdn.test/annihilator.webp',
      place: 'Story · Joint Challenge',
      modes: ['story', 'joint-challenge'],
      zones: ['S3 · Ep1 · Stage 10', 'Defeat the Annihilator Hard'],
      guides: [JC],
    },
    {
      id: ADD,
      name: 'Giant God Soldier',
      type: 'named',
      icon: '/images/a.webp',
      place: '',
      modes: [],
      zones: [],
      guides: [FROST],
    },
    {
      id: MOB,
      name: 'Goblin Scout',
      type: 'monster',
      icon: '/images/ui/boss/MT_4004100.webp',
      place: 'Skyward Tower',
      modes: ['skyward-tower'],
      zones: ['5F'],
      guides: [],
    },
  ];
  /** Ce qu'un serveur d'avant les modes de jeu servait pour `place` : « mode · stage », en une chaîne. */
  const LEGACY_PLACE: Record<string, string> = {
    [BOSS]: 'Joint Challenge · Defeat the Annihilator Very Hard',
    [TWIN]: 'Story Hard, Joint Challenge · S3 · Ep1 · Stage 10, Defeat the Annihilator Hard',
    [ADD]: '',
    [MOB]: 'Skyward Tower · 5F',
  };
  /** La ligne d'un monstre telle que ce serveur-là la servait : ni `modes`, ni `zones`. */
  const legacyRow = ({ id, name, type, icon, guides }: (typeof ROSTER)[number]) => ({
    id,
    name,
    type,
    icon,
    place: LEGACY_PLACE[id],
    guides,
  });
  /** Les modes de jeu du serveur, dans l'ordre du damage calc ; aucun monstre du roster en Origin Story. */
  const MODES = [
    { key: 'story', label: 'Story', count: 1 },
    { key: 'origin', label: 'Origin Story', count: 0 },
    { key: 'skyward-tower', label: 'Skyward Tower', count: 1 },
    { key: 'joint-challenge', label: 'Joint Challenge', count: 2 },
  ];
  /** Le kit du boss : deux cartes à chips, et le skill technique de fin d'enrage, sans nom. */
  const CARDS = [
    {
      id: '113651',
      name: 'Target Acquired',
      type: 'first',
      desc: 'Attacks an enemy, gains a <color=#28d9ed>Barrier</color>.\\nTwice.\\n',
      iconSrc: '/images/characters/skills/Skill_First_4014002.webp',
    },
    {
      id: '113652',
      name: 'Neutralize All Fronts',
      type: 'second',
      iconSrc: 'https://cdn.test/second.webp',
    },
    { id: '113656', name: '', type: 'rage_finish1' },
  ];
  const chipRow = (buff: string, carrier: string, name: string, more: object = {}) => ({
    buff,
    carrier,
    name,
    isDebuff: false,
    defaultCards: [carrier],
    owner: null,
    hiddenOn: [],
    ...more,
  });
  const CHIPS = [
    chipRow('buff_502', '113651', 'Barrier', { icon: 'IG_Buff_Barrier' }),
    chipRow('buff_503', '113652', 'Stunned', { icon: 'IG_Buff_Stun', isDebuff: true }),
    // Portée par le skill technique, montrée par les règles sur la carte du second.
    chipRow('buff_437', '113656', 'Cooldown Reduction', { defaultCards: ['113652'] }),
  ];
  const CATALOG = {
    '1': { id: '1', name: 'Burned', icon: 'IG_Buff_Dot_Burn', isDebuff: true },
    '7': { id: '7', name: 'Increased Attack', icon: 'IG_Buff_Atk', isDebuff: false },
    '8': { id: '8', name: 'Immunity', icon: 'IG_Buff_Immune', isDebuff: false },
    '9': { id: '9', name: 'Immunity', icon: 'IG_Buff_Immune', isDebuff: false, irremovable: true },
  };
  interface KitDisk {
    chipOwner: Record<string, string>;
    chipHide: Record<string, string[]>;
    chipAdd: Record<string, string[]>;
  }
  interface Sent {
    id: string;
    changes: {
      chipOwner: Record<string, string | null>;
      chipHide: Record<string, string[]>;
      chipAdd: Record<string, string[]>;
    };
    was: KitDisk;
  }
  type Call = { path: string; body?: unknown };
  type Saved = { ok: boolean; log: string[]; [more: string]: unknown };

  /** Ce que le serveur ferait d'un envoi accepté : le curé du disque, mis à jour. */
  const written = (body: unknown, disk: KitDisk): Saved => {
    const { changes } = body as Sent;
    for (const [buff, target] of Object.entries(changes.chipOwner)) {
      if (target) disk.chipOwner[buff] = target;
      else delete disk.chipOwner[buff];
    }
    for (const section of ['chipHide', 'chipAdd'] as const)
      for (const [card, list] of Object.entries(changes[section])) {
        if (list.length) disk[section][card] = list;
        else delete disk[section][card];
      }
    return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
  };

  /**
   * La page de quick dans un document happy-dom, comme pour la « Fiche perso » :
   * la VRAIE coquille assemblée, le vrai `lib.js`, le vrai `tabs/monsters.js`, le
   * vrai `gear-view.mjs` et le vrai `hero-picker.mjs`. `fetch` est factice : il
   * sert le roster et l'état d'un monstre d'après `disk` (relu à chaque appel) —
   * seul le boss a un kit —, répond à un enregistrement (`saved` ; d'office, il
   * écrit), et note ce que la page demande.
   */
  async function monsters(
    opts: {
      hash?: string;
      disk?: Partial<KitDisk>;
      saved?: (body: unknown, disk: KitDisk) => Saved;
      siteError?: string;
      /** Un serveur lancé avant les modes de jeu : ni `modes`, ni `zones`, ni `modeGroups`. */
      legacy?: boolean;
      /** Le roster servi à la place de `ROSTER`. */
      roster?: Array<(typeof ROSTER)[number] & { otherModes?: boolean }>;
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

    const disk: KitDisk = { chipOwner: {}, chipHide: {}, chipAdd: {}, ...opts.disk };
    const calls: Call[] = [];
    const confirm = vi.fn(() => true);
    const answer = (data: unknown, status = 200) => {
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      let read = false;
      return {
        ok: status === 200,
        status,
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
      const url = new URL(path, 'http://localhost:4747');
      if (url.pathname.startsWith('/api/monsters')) calls.push(body ? { path, body } : { path });
      if (url.pathname === '/api/monsters/roster')
        return answer({
          roster: opts.legacy ? ROSTER.map(legacyRow) : (opts.roster ?? ROSTER),
          counts: { guides: 3, site: 4 },
          ...(opts.legacy ? {} : { modeGroups: MODES }),
          ...(opts.siteError ? { siteError: opts.siteError } : {}),
        });
      if (url.pathname === '/api/monsters/state') {
        const id = url.searchParams.get('id') ?? '';
        const found = ROSTER.find((m) => m.id === id);
        if (!found) return answer({ error: `monstre inconnu : ${id}` }, 404);
        const row = opts.legacy ? legacyRow(found) : found;
        const mine = id === BOSS;
        return answer({
          monster: row,
          kit: { cards: mine ? CARDS : [], chips: mine ? CHIPS : [] },
          // Une copie : la page garde l'état qu'elle a lu, le disque bouge sans elle.
          disk: JSON.parse(
            JSON.stringify(mine ? disk : { chipOwner: {}, chipHide: {}, chipAdd: {} }),
          ),
          catalog: CATALOG,
          shared: mine ? { '113651': { count: 3, names: ['Annihilator', 'Prototype'] } } : {},
          guideBase: 'https://outerpedia.local/en/guides',
        });
      }
      if (url.pathname === '/api/monsters')
        return answer(opts.saved?.(body, disk) ?? written(body, disk));
      return answer({ imgBase: 'https://img.test', host: 'banc', port: 4747 });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('confirm', confirm);
    // `quick:saved` : happy-dom ne distribue que SES événements, pas l'`Event` de Node.
    vi.stubGlobal('Event', window.Event);

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'monsters.js'));
    lib.sections.start();
    const settle = async () => {
      for (let i = 0; i < 4; i++) await new Promise((done) => setTimeout(done, 0));
    };
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string) =>
      target.dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
    const card = (id: string) => all('#m-panel [data-kit]').find((c) => c.dataset.kit === id)!;
    const chip = (id: string, ref: string) =>
      [...card(id).querySelectorAll('.m-chip')].find(
        (c) => (c as HTMLElement).dataset.ref === ref,
      ) as HTMLElement;
    /** La valeur qu'un menu porte à son DESSIN (cf. `val` de la « Fiche perso »). */
    const val = (select: Element | null): string =>
      select?.querySelector('option[selected]')?.getAttribute('value') ?? '';
    return {
      el,
      all,
      calls,
      confirm,
      disk,
      settle,
      window,
      card,
      chip,
      /** Ouvre l'onglet, comme un clic sur son entrée du menu. */
      come: async () => {
        all('#tabs [data-tab="monsters"]')[0].click();
        await settle();
      },
      /** Les lignes de la liste : nom, où, badge ; et les titres de groupe. */
      rows: () =>
        all('#m-rows .row-btn').map((t) => [
          t.querySelector('.row-txt > :first-child')?.textContent,
          t.querySelector('.row-txt .lbl')?.textContent,
          t.querySelector('.badge')?.textContent ?? '',
        ]),
      ids: () => all('#m-rows .row-btn').map((t) => t.dataset.id),
      parts: () => all('#m-rows .row-group').map((t) => t.textContent),
      tile: (id: string) => all('#m-rows .row-btn').find((t) => t.dataset.id === id)!,
      search: (q: string) => {
        el('m-q').value = q;
        fire(el('m-q'), 'input');
      },
      /** Un des menus de la liste (`m-mode`, `m-type`), ou celui des stages. */
      pick: async (id: string, value: string) => {
        el(id).value = value;
        fire(el(id), 'change');
        await settle();
      },
      options: (id: string) => [...el(id).querySelectorAll('option')].map((o) => o.textContent),
      choose: async (id: string) => {
        all('#m-rows .row-btn')
          .find((t) => t.dataset.id === id)!
          .click();
        await settle();
      },
      /** Un effet choisi dans le picker partagé. */
      chooseFx: async (id: string) => {
        all('#hp-results .hp-tile')
          .find((t) => t.dataset.id === id)!
          .click();
        await settle();
      },
      /** Les chips d'une carte : nom, classes d'état, badge, la carte de son menu, son bouton. */
      chips: (id: string) =>
        [...card(id).querySelectorAll('.m-chip')].map((c) => [
          c.querySelector('.m-chn')?.textContent,
          c.className.replace(/^chip m-chip ?/, ''),
          c.querySelector('.badge')?.textContent ?? '',
          c.querySelector('select') ? val(c.querySelector('select')) || '—' : '',
          c.querySelector('button')?.textContent,
        ]),
      /** Pose une chip sur une carte par son menu, comme le ferait la souris. */
      move: (id: string, ref: string, to: string) => {
        const menu = chip(id, ref).querySelector('select') as unknown as HTMLSelectElement;
        menu.value = to;
        fire(menu as unknown as HTMLElement, 'change');
      },
      badges: (id: string) =>
        [...card(id).querySelectorAll('.card-head .badge')]
          .map((b) => b.textContent)
          .filter(Boolean),
      count: () => el('m-count').textContent,
      save: async () => {
        el('m-save').click();
        await settle();
        await settle();
      },
      posted: () => calls.filter((c) => c.path === '/api/monsters').map((c) => c.body as Sent),
      states: () => calls.filter((c) => c.path.startsWith('/api/monsters/state')).length,
    };
  }

  const HASH = `#monsters/${BOSS}`;

  it('servie dans Contenu, après Effets, en pleine largeur — et rien n’est demandé avant d’y venir', async () => {
    const page = await monsters();
    expect(page.calls).toEqual([]);
    expect(
      page.all('#tabs [data-group="content"]').map((b) => [b.dataset.tab, b.textContent]),
    ).toEqual([
      ['character', 'Fiches héros'],
      ['guides', 'Guides'],
      ['effects', 'Effets'],
      ['monsters', 'Monstres'],
      ['items', 'Items'],
    ]);
    await page.come();
    expect(page.el('tab-monsters').hidden).toBe(false);
    expect(page.all('main')[0].classList.contains('wide')).toBe(true);
    expect(page.all('main')[0].classList.contains('split')).toBe(true);
    expect(page.el('page-title').textContent).toBe('Monstres');
    // Le roster est lu à la première venue, une fois : y revenir ne le redemande pas.
    expect(page.calls).toEqual([{ path: '/api/monsters/roster' }]);
    page.all('#tabs [data-tab="effects"]')[0].click();
    await page.come();
    expect(page.calls).toEqual([{ path: '/api/monsters/roster' }]);
  });

  it('sans monstre : la liste, ceux des guides d’abord, puis ceux du site ; aucune fenêtre ne s’ouvre', async () => {
    const page = await monsters({ hash: '#monsters' });
    expect(page.el('m-who').textContent).toBe('Choisir un monstre dans la liste.');
    expect(page.el('m-bar').hidden).toBe(true);
    expect(page.el('m-panel').innerHTML).toBe('');
    expect(page.el('hp-modal')).toBeNull();

    expect(page.parts()).toEqual(['Dans un guide', 'Autres monstres du site']);
    // Le nom, où on l'affronte (tous ses modes, sous les titres du serveur), son stage ;
    // sans mode, son type.
    expect(page.rows()).toEqual([
      ['Annihilator', 'Joint Challenge · Defeat the Annihilator Very Hard', ''],
      [
        'Annihilator',
        'Story, Joint Challenge · S3 · Ep1 · Stage 10, Defeat the Annihilator Hard',
        '',
      ],
      ['Giant God Soldier', 'Named', ''],
      ['Goblin Scout', 'Skyward Tower · 5F', ''],
    ]);
    // L'icône du serveur : relative, sous la base des images ; absolue, telle quelle.
    expect(page.tile(BOSS).querySelector('.m-pico')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/boss/MT_4014002.webp',
    );
    expect(page.tile(TWIN).querySelector('.m-pico')?.getAttribute('src')).toBe(
      'https://cdn.test/annihilator.webp',
    );
  });

  it('les stages d’un même boss : une ligne, et un menu dans la fiche', async () => {
    const stage = (id: string, zone: string) => ({ ...ROSTER[0], id, zones: [zone] });
    const page = await monsters({
      hash: '#monsters',
      roster: [...ROSTER, stage('4318063', 'Stage 2'), stage('4318064', 'Stage 2')],
    });
    expect(page.rows()[0]).toEqual(['Annihilator', 'Joint Challenge', '3 stages']);
    await page.choose(BOSS);
    expect(page.options('m-stage')).toEqual([
      'Defeat the Annihilator Very Hard',
      'Stage 2 (4318063)',
      'Stage 2 (4318064)',
    ]);
    await page.pick('m-stage', '4318064');
    expect(page.calls.at(-1)).toEqual({ path: '/api/monsters/state?id=4318064' });
    // Cherché par son id, un stage ouvre le bon.
    page.search('4318063');
    expect(page.ids()).toEqual(['4318063']);
  });

  it('la liste : le type et la recherche, par le début d’un mot du nom ou de l’id', async () => {
    const page = await monsters({ hash: '#monsters' });
    // Les types que le roster porte, les boss d'abord.
    expect(page.options('m-type')).toEqual([
      'Tous les types',
      'Boss',
      'Area boss',
      'Named',
      'Monstre',
    ]);
    await page.pick('m-type', 'boss');
    expect(page.ids()).toEqual([TWIN]);
    await page.pick('m-type', 'monster');
    expect(page.ids()).toEqual([MOB]);
    expect(page.parts()).toEqual(['Autres monstres du site']);
    await page.pick('m-type', '');

    // Par le DÉBUT d'un mot, dans n'importe quel ordre — jamais par le milieu.
    page.search('sold gi');
    expect(page.ids()).toEqual([ADD]);
    page.search('nihil');
    expect(page.ids()).toEqual([]);
    expect(page.el('m-rows').textContent).toBe('Aucun monstre ne correspond.');
    page.search('  ANNI ');
    expect(page.ids()).toEqual([BOSS, TWIN]);
    page.search('4004');
    expect(page.ids()).toEqual([MOB]);
  });

  it('le menu des modes : ceux du serveur qui ont un monstre, puis « Sans mode »', async () => {
    const page = await monsters({ hash: '#monsters' });
    expect(page.options('m-mode')).toEqual([
      'Tous les modes',
      'Story',
      'Skyward Tower',
      'Joint Challenge',
      'Sans mode',
    ]);
    // Un mode : ses monstres, celui qui en a deux compris ; il se combine au type.
    await page.pick('m-mode', 'joint-challenge');
    expect(page.ids()).toEqual([BOSS, TWIN]);
    await page.pick('m-type', 'boss');
    expect(page.ids()).toEqual([TWIN]);
    await page.pick('m-type', '');
    await page.pick('m-mode', '*aucun');
    expect(page.ids()).toEqual([ADD]);
  });

  it('« Autres modes » pour un mode qu’aucun groupe ne range, juste avant « Sans mode », qui ne garde que les monstres sans spawn', async () => {
    // Un skirmish du Monad Gate : aucune clé de mode, mais `otherModes`.
    const SKIRM = {
      id: '4090001',
      name: 'Gate Sentry',
      type: 'monster',
      icon: '/images/g.webp',
      place: 'Autres',
      modes: [],
      otherModes: true,
      zones: ['Gate'],
      guides: [FROST],
    };
    const page = await monsters({ hash: '#monsters', roster: [...ROSTER, SKIRM] });
    expect(page.options('m-mode').slice(-2)).toEqual(['Autres modes', 'Sans mode']);
    await page.pick('m-mode', '*autres');
    expect(page.ids()).toEqual([SKIRM.id]);
    // « Sans mode » : l’add sans spawn seul, sans le skirmish.
    await page.pick('m-mode', '*aucun');
    expect(page.ids()).toEqual([ADD]);
  });

  it('`#monsters/mode/<clé>` : la liste s’ouvre sur ce mode de jeu ; une clé inconnue ne filtre rien', async () => {
    const page = await monsters({ hash: '#monsters/mode/joint-challenge' });
    expect(page.el('tab-monsters').hidden).toBe(false);
    expect(page.el('m-mode').value).toBe('joint-challenge');
    expect(page.ids()).toEqual([BOSS, TWIN]);
    // Aucun état de monstre n'est demandé : le hash ne nomme personne.
    expect(page.calls).toEqual([{ path: '/api/monsters/roster' }]);
    await page.choose(TWIN);
    expect(page.window.location.hash).toBe(`#monsters/${TWIN}`);

    const other = await monsters({ hash: '#monsters/mode/nope' });
    expect(other.el('m-mode').value).toBe('');
    expect(other.rows()).toHaveLength(4);
  });

  it('un quick lancé avant les modes de jeu : pas de mode à choisir, la ligne garde « mode · stage » du serveur', async () => {
    const page = await monsters({ hash: '#monsters/mode/joint-challenge', legacy: true });
    expect(page.options('m-mode')).toEqual(['Tous les modes']);
    expect(page.rows()[0]).toEqual([
      'Annihilator',
      'Joint Challenge · Defeat the Annihilator Very Hard',
      '',
    ]);
  });

  it('sans tables du jeu : la liste dit que les monstres du site manquent', async () => {
    const page = await monsters({ hash: '#monsters', siteError: 'pas de tables' });
    expect(page.el('m-rows').querySelector('.hint')?.textContent).toContain('tables du jeu');
  });

  it('un monstre choisi : son en-tête, ses guides en liens, et l’adresse qui le dit', async () => {
    const page = await monsters({ hash: '#monsters' });
    await page.choose(BOSS);
    expect(page.window.location.hash).toBe(HASH);
    expect(page.calls.map((c) => c.path)).toEqual([
      '/api/monsters/roster',
      `/api/monsters/state?id=${BOSS}`,
    ]);
    expect(page.tile(BOSS).getAttribute('aria-current')).toBe('true');
    // Sur téléphone, la fiche prend la place de la liste ; « ← Liste » y revient.
    expect(page.el('m-split').classList.contains('open')).toBe(true);
    page.el('m-back').click();
    expect(page.el('m-split').classList.contains('open')).toBe(false);

    const who = page.el('m-who');
    expect(who.querySelector('h2')?.textContent).toBe('Annihilator');
    expect(who.querySelector('.m-face')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/boss/MT_4014002.webp',
    );
    expect([...who.querySelectorAll('.sheet-sub > span')].map((s) => s.textContent)).toEqual([
      'Joint Challenge',
      'Defeat the Annihilator Very Hard',
      'Area boss',
      BOSS,
    ]);
    expect(
      [...who.querySelectorAll('.m-guides a')].map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['Annihilator Guide', 'https://outerpedia.local/en/guides/joint-challenge/annihilator'],
      ['S3 Hard : Annihilator', 'https://outerpedia.local/en/guides/adventure/S3-1-10'],
    ]);
    // Ses stats et ses versions : la fiche d'extraction du monstre.
    expect(who.querySelector('[data-go]')?.getAttribute('data-go')).toBe(
      `extractor/monster/${BOSS}`,
    );
    expect(page.count()).toBe('');
    expect(page.el('m-save').disabled).toBe(true);
  });

  it('un monstre du site, sans guide : l’en-tête le dit, et un kit vide le dit', async () => {
    const page = await monsters({ hash: `#monsters/${MOB}` });
    expect(page.el('m-who').querySelector('.m-guides')?.textContent).toBe(
      'Aucun guide ne l’utilise',
    );
    expect(page.el('m-who').querySelector('.m-guides a')).toBeNull();
    expect(page.el('m-panel').textContent).toBe('Aucune carte de skill.');
  });

  it('`#monsters/<id>` : le kit s’ouvre sans picker — une carte par skill, ses chips, son menu, « ＋ effet »', async () => {
    const page = await monsters({ hash: HASH });
    expect(page.el('tab-monsters').hidden).toBe(false);
    expect(page.el('hp-modal')).toBeNull();
    expect(page.states()).toBe(1);

    const cards = page.all('#m-panel [data-kit]');
    expect(cards.map((c) => c.querySelector('.card-head strong')?.textContent)).toEqual([
      'Target Acquired',
      'Neutralize All Fronts',
      '(sans nom)',
    ]);
    expect(cards.map((c) => c.querySelector('.m-skid')?.textContent)).toEqual([
      '113651 · first',
      '113652 · second',
      '113656 · rage_finish1',
    ]);
    // Une icône relative passe sous la base des images ; absolue, elle reste ; le dernier n'en a pas.
    expect(cards.map((c) => c.querySelector('.m-skico')?.getAttribute('src'))).toEqual([
      'https://img.test/images/characters/skills/Skill_First_4014002.webp',
      'https://cdn.test/second.webp',
      undefined,
    ]);
    // La description, telle que le jeu l'écrit : sa couleur, ses `\n` littéraux, sans ceux de la fin.
    expect(cards[0].querySelector('.m-desc')?.innerHTML).toBe(
      'Attacks an enemy, gains a <span style="color:#28d9ed">Barrier</span>.<br>Twice.',
    );
    expect(cards[1].querySelector('.m-desc')).toBeNull();

    // Chaque chip à sa place par défaut : son menu invite, ✕ la masque.
    expect(page.chips('113651')).toEqual([['Barrier', '', '', '—', '✕']]);
    // La chip du skill technique est sur la carte où les règles la montrent.
    expect(page.chips('113652')).toEqual([
      ['Stunned', '', '', '—', '✕'],
      ['Cooldown Reduction', '', '', '—', '✕'],
    ]);
    expect(page.chips('113656')).toEqual([]);
    const menu = page.chip('113651', 'buff_502').querySelector('select')!;
    expect([...menu.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'sur la carte…',
      'Target Acquired · first',
      'Neutralize All Fronts · second',
      '(sans nom) · rage_finish1',
    ]);
    expect(menu.getAttribute('aria-label')).toBe('Carte de Barrier');
    expect(page.chip('113651', 'buff_502').title).toBe('buff_502 — porté par 113651');
    // La tuile du site (`effectTile`), 22 px : l'icône en masque teinté de sa nature ; sans icône, un cadre vide.
    expect(page.chip('113652', 'buff_503').querySelector('.pv-fx')?.className).toBe('pv-fx debuff');
    expect(page.chip('113652', 'buff_503').querySelector('.pv-fx')?.getAttribute('style')).toBe(
      "width:22px;height:22px;--x-src:url('https://img.test/images/ui/effect/IG_Buff_Stun.webp')",
    );
    expect(page.chip('113652', 'buff_437').querySelector('.pv-fx')?.className).toBe('pv-fx none');
    expect(cards.map((c) => c.querySelector('[data-act="add-chip"]')?.textContent)).toEqual(
      Array(3).fill('＋ effet'),
    );
  });

  it('le badge « partagé par N monstres » sur un skill commun, ses noms au survol', async () => {
    const page = await monsters({ hash: HASH });
    expect(page.badges('113651')).toEqual(['partagé par 3 monstres']);
    expect(page.card('113651').querySelector('.card-head .badge.off')?.getAttribute('title')).toBe(
      'Masquer ou ajouter une chip ici vaut pour tous : Annihilator, Prototype…',
    );
    expect(page.badges('113652')).toEqual([]);
  });

  it('✕ masque une chip : pointillés, « rétablir », son menu retiré — comptée ; rétablie, elle ne compte plus', async () => {
    const page = await monsters({ hash: HASH });
    page.chip('113652', 'buff_503').querySelector('button')!.click();
    expect(page.chips('113652')).toEqual([
      ['Stunned', 'off dirty', '', '', 'rétablir'],
      ['Cooldown Reduction', '', '', '—', '✕'],
    ]);
    expect(page.badges('113652')).toEqual(['modifié']);
    expect(page.badges('113651')).toEqual(['partagé par 3 monstres']);
    expect(page.count()).toBe('1 changement');
    expect(page.el('m-save').disabled).toBe(false);
    // Le focus reste sur la chip : son bouton, devenu « rétablir ».
    const back = page.chip('113652', 'buff_503').querySelector('button')!;
    expect(page.window.document.activeElement).toBe(back as unknown as Element);
    expect(back.getAttribute('aria-label')).toBe('Rétablir Stunned');

    back.click();
    expect(page.chips('113652')[0]).toEqual(['Stunned', '', '', '—', '✕']);
    expect(page.count()).toBe('');
    expect(page.el('m-save').disabled).toBe(true);
  });

  it('« ＋ effet » : le picker d’effets sur le catalogue — l’effet choisi s’ajoute, ✕ le retire', async () => {
    const page = await monsters({ hash: HASH });
    (page.card('113651').querySelector('[data-act="add-chip"]') as HTMLElement).click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Ajouter un effet — Target Acquired');
    expect(page.el('hp-tally').textContent).toBe('4 effets');
    // Les homonymes sont départagés ; pas de pastilles de type ici.
    expect(page.all('#hp-results .hp-tile').map((t) => t.textContent)).toEqual([
      'Burned',
      'Immunity (buff)',
      'Immunity (irremovable, buff)',
      'Increased Attack',
    ]);
    expect(page.all('#hp-filters .hp-tog')).toEqual([]);
    // La même tuile, à 28 px dans le picker.
    expect(page.all('#hp-results .pv-fx')).toHaveLength(4);
    expect(page.all('#hp-results .pv-fx')[0].getAttribute('style')).toMatch(
      /^width:28px;height:28px;--x-src:url\('https:\/\/img\.test\/images\/ui\/effect\//,
    );

    await page.chooseFx('7');
    expect(page.el('hp-modal').hidden).toBe(true);
    expect(page.chips('113651')).toEqual([
      ['Barrier', '', '', '—', '✕'],
      ['Increased Attack', 'dirty', 'ajoutée', '', '✕'],
    ]);
    expect(page.count()).toBe('1 changement');
    // Un effet déjà ajouté n'est plus proposé.
    (page.card('113651').querySelector('[data-act="add-chip"]') as HTMLElement).click();
    expect(page.all('#hp-results .hp-tile').map((t) => t.dataset.id)).not.toContain('7');
    page.el('hp-close').click();

    page.chip('113651', '7').querySelector('button')!.click();
    expect(page.chips('113651')).toEqual([['Barrier', '', '', '—', '✕']]);
    expect(page.count()).toBe('');
  });

  it('le menu d’une chip la DÉPLACE : elle quitte sa carte pour la cible, « déplacée » ; « par défaut » la rend', async () => {
    const page = await monsters({ hash: HASH });
    page.move('113651', 'buff_502', '113652');

    expect(page.chips('113651')).toEqual([]);
    expect(page.chips('113652')).toEqual([
      ['Barrier', 'dirty', 'déplacée', '113652', '✕'],
      ['Stunned', '', '', '—', '✕'],
      ['Cooldown Reduction', '', '', '—', '✕'],
    ]);
    // Les deux cartes portent le changement, la troisième non ; UN changement.
    expect(page.badges('113651')).toEqual(['partagé par 3 monstres', 'modifié']);
    expect(page.badges('113652')).toEqual(['modifié']);
    expect(page.badges('113656')).toEqual([]);
    expect(page.count()).toBe('1 changement');
    // Déplacée, son menu propose « par défaut » en tête, et le focus l'a suivie.
    const menu = page.chip('113652', 'buff_502').querySelector('select')!;
    expect(menu.querySelector('option')?.textContent).toBe('par défaut');
    expect(menu.className).toBe('m-move dirty');
    expect(page.window.document.activeElement).toBe(menu as unknown as Element);

    page.move('113652', 'buff_502', '');
    expect(page.chips('113651')).toEqual([['Barrier', '', '', '—', '✕']]);
    expect(page.chips('113652')).toHaveLength(2);
    expect(page.count()).toBe('');
    expect(page.badges('113652')).toEqual([]);
  });

  it('ce que le disque cure déjà : une chip posée ailleurs, une masquée, un masquage resté d’une autre carte, des ajouts', async () => {
    const page = await monsters({
      hash: HASH,
      disk: {
        chipOwner: { buff_437: '113656' },
        chipHide: { '113652': ['buff_503', 'buff_502', 'ref-heritee'] },
        chipAdd: { '113651': ['1', '404'] },
      },
    });
    // Rien n'est « modifié » : c'est l'état du disque.
    expect(page.count()).toBe('');
    expect(page.all('#m-panel .m-chip.dirty')).toEqual([]);
    // Un effet ajouté par le disque : son badge ; hors du catalogue, sa ref pour nom.
    expect(page.chips('113651')).toEqual([
      ['Barrier', '', '', '—', '✕'],
      ['Burned', '', 'ajoutée', '', '✕'],
      ['404', '', 'ajoutée', '', '✕'],
    ]);
    // Masquée sur sa carte ; et « Barrier », masquée ici alors qu'elle est montrée ailleurs.
    expect(page.chips('113652')).toEqual([
      ['Stunned', 'off', '', '', 'rétablir'],
      ['Barrier', 'off', '', '', 'rétablir'],
    ]);
    expect(page.chip('113652', 'buff_502').dataset.kind).toBe('stray');
    // Posée par le curé sur le skill technique : « déplacée », sans être modifiée.
    expect(page.chips('113656')).toEqual([['Cooldown Reduction', '', 'déplacée', '113656', '✕']]);

    // La remettre par défaut compte ; la poser sur une carte qui la masquait l'y rétablit.
    page.move('113656', 'buff_437', '');
    expect(page.chips('113652')[1]).toEqual(['Cooldown Reduction', 'dirty', '', '—', '✕']);
    expect(page.count()).toBe('1 changement');
    page.move('113651', 'buff_502', '113652');
    expect(page.chips('113652').find((c) => c[0] === 'Barrier')).toEqual([
      'Barrier',
      'dirty',
      'déplacée',
      '113652',
      '✕',
    ]);
    // Deux déplacements, et le masquage levé sur la carte cible.
    expect(page.count()).toBe('3 changements');
  });

  it('« Enregistrer » : UN envoi — les chips déplacées, les deux listes ENTIÈRES des cartes modifiées, l’état chargé ; le disque relu n’a plus rien en attente', async () => {
    const page = await monsters({
      hash: HASH,
      disk: { chipHide: { '113652': ['ref-heritee'] } },
    });
    page.move('113651', 'buff_502', '113656');
    page.chip('113652', 'buff_503').querySelector('button')!.click();
    (page.card('113651').querySelector('[data-act="add-chip"]') as HTMLElement).click();
    await page.chooseFx('1');
    expect(page.count()).toBe('3 changements');

    await page.save();
    expect(page.posted()).toEqual([
      {
        id: BOSS,
        changes: {
          chipOwner: { buff_502: '113656' },
          // La ref héritée du fichier, que la carte ne montre pas, y reste.
          chipHide: { '113651': [], '113652': ['ref-heritee', 'buff_503'] },
          chipAdd: { '113651': ['1'], '113652': [] },
        },
        was: { chipOwner: {}, chipHide: { '113652': ['ref-heritee'] }, chipAdd: {} },
      },
    ]);
    // Le disque fait foi : relu, il porte la saisie — plus rien n'est « modifié ».
    expect(page.states()).toBe(2);
    expect(page.disk).toEqual({
      chipOwner: { buff_502: '113656' },
      chipHide: { '113652': ['ref-heritee', 'buff_503'] },
      chipAdd: { '113651': ['1'] },
    });
    expect(page.count()).toBe('');
    expect(page.all('#m-panel .m-chip.dirty')).toEqual([]);
    expect(page.chips('113656')).toEqual([['Barrier', '', 'déplacée', '113656', '✕']]);
    expect(page.chips('113652')[0]).toEqual(['Stunned', 'off', '', '', 'rétablir']);
    expect(page.el('m-save').disabled).toBe(true);
  });

  it('un refus situé : la carte cerclée, son message dessous, sa saisie gardée — y retoucher le lève', async () => {
    const page = await monsters({
      hash: HASH,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [
          { card: '113652', reason: '« buff_503 » : pas une chip de cette carte' },
          { card: '113652', reason: 'autre chose' },
        ],
      }),
    });
    page.chip('113652', 'buff_503').querySelector('button')!.click();
    await page.save();

    const card = page.card('113652');
    expect(card.className).toBe('card m-card ko');
    expect(page.badges('113652')).toEqual(['modifié', 'refusé']);
    expect(card.querySelector('.m-err')?.textContent).toBe(
      '« buff_503 » : pas une chip de cette carte ; autre chose',
    );
    // La saisie est restée : la chip est toujours masquée, et comptée.
    expect(page.chips('113652')[0]).toEqual(['Stunned', 'off dirty', '', '', 'rétablir']);
    expect(page.count()).toBe('1 changement1 refus');
    expect(page.card('113651').className).toBe('card m-card');

    page.chip('113652', 'buff_503').querySelector('button')!.click();
    expect(page.card('113652').className).toBe('card m-card');
    expect(page.card('113652').querySelector('.m-err')?.textContent).toBe('');
    expect(page.count()).toBe('');
  });

  it('`stale` : le disque avait changé — la page le montre, la saisie est abandonnée, le refus dit dessous', async () => {
    const page = await monsters({
      hash: HASH,
      saved: (_, disk) => {
        // Un autre a écrit entre-temps : le disque que la page va relire.
        disk.chipAdd['113651'] = ['7'];
        return {
          ok: false,
          log: ['REFUSÉ'],
          written: false,
          stale: true,
          refused: [{ reason: 'le disque a changé depuis le chargement' }],
        };
      },
    });
    page.chip('113652', 'buff_503').querySelector('button')!.click();
    await page.save();

    expect(page.chips('113652')[0]).toEqual(['Stunned', '', '', '—', '✕']);
    expect(page.chips('113651')[1]).toEqual(['Increased Attack', '', 'ajoutée', '', '✕']);
    expect(page.count()).toBe('1 refus');
    expect(page.all('#m-panel [data-err="kit"]')[0].textContent).toBe(
      'le disque a changé depuis le chargement',
    );
    expect(page.el('m-save').disabled).toBe(true);
    // La saisie écartée se copie depuis l'avis.
    const copied = vi.fn(async (text: string) => void text);
    vi.stubGlobal('navigator', { clipboard: { writeText: copied } });
    expect(page.all('.stale-note p')[0].textContent).toContain('sous Annihilator');
    page.all('.stale-note [data-act="stale-copy"]')[0].click();
    await page.settle();
    expect(JSON.parse(copied.mock.calls[0][0])).toMatchObject({
      chipHide: { '113652': ['buff_503'] },
    });
  });

  it('« Annuler » rend le disque ; quitter l’onglet ou changer de monstre avec des changements demande', async () => {
    const page = await monsters({ hash: HASH });
    page.move('113651', 'buff_502', '113652');
    page.chip('113652', 'buff_503').querySelector('button')!.click();
    expect(page.count()).toBe('2 changements');

    // Quitter l'onglet : refusé, on y reste, la saisie avec.
    page.confirm.mockReturnValueOnce(false);
    page.all('#tabs [data-tab="effects"]')[0].click();
    expect(page.confirm).toHaveBeenCalledWith(
      '2 changements non enregistrés sur Annihilator. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.',
    );
    expect(page.el('tab-monsters').hidden).toBe(false);

    // Changer de monstre : refusé, celui en cours reste.
    page.confirm.mockReturnValueOnce(false);
    await page.choose(TWIN);
    expect(page.confirm).toHaveBeenLastCalledWith(
      'Abandonner 2 changements non enregistrés sur Annihilator ?',
    );
    expect(page.count()).toBe('2 changements');
    expect(page.tile(BOSS).getAttribute('aria-current')).toBe('true');
    // Le rechoisir ne demande rien.
    const before = page.confirm.mock.calls.length;
    await page.choose(BOSS);
    expect(page.confirm.mock.calls.length).toBe(before);

    page.el('m-reset').click();
    await page.settle();
    expect(page.count()).toBe('');
    expect(page.chips('113651')).toEqual([['Barrier', '', '', '—', '✕']]);
    // Plus rien en attente : on quitte sans question, et y revenir relit le kit.
    const asked = page.confirm.mock.calls.length;
    page.all('#tabs [data-tab="effects"]')[0].click();
    expect(page.el('tab-monsters').hidden).toBe(true);
    const read = page.states();
    await page.come();
    expect(page.confirm.mock.calls.length).toBe(asked);
    expect(page.states()).toBe(read + 1);
    expect(page.window.location.hash).toBe(HASH);
  });

  it('un monstre inconnu dans l’adresse : le journal le dit, et la liste reste là', async () => {
    const page = await monsters({ hash: '#monsters/nope' });
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain('monstre inconnu : nope');
    expect(page.el('m-who').textContent).toBe('Choisir un monstre dans la liste.');
    expect(page.rows()).toHaveLength(4);
  });
});
