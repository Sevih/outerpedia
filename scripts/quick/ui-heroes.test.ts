/** La vignette et le picker de héros partagés (`hero-tile`, `hero-picker`). */
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UI, openWindow } from './ui-page';

describe('hero-tile — la vignette de perso du site', () => {
  type Hero = { id?: string; name?: string; rarity?: number; element?: string; class?: string };
  const load = async () =>
    (await import(/* @vite-ignore */ resolve(UI, 'hero-tile.mjs'))) as {
      heroTile: (
        env: { imgBase: string },
        hero: Hero | undefined,
        opts?: { px?: number; name?: boolean },
      ) => string;
    };
  const ENV = { imgBase: 'https://img.test' };
  /** La vignette, posée dans un document : ses calques se lisent par sélecteur. */
  const mount = async (hero: Hero | undefined, opts?: { px?: number; name?: boolean }) => {
    const { heroTile } = await load();
    const { document } = openWindow();
    document.body.innerHTML = heroTile(ENV, hero, opts);
    return document.body as unknown as HTMLElement;
  };
  const srcs = (root: HTMLElement, selector: string) =>
    [...root.querySelectorAll(selector)].map((i) => i.getAttribute('src'));

  it('un perso du roster : le fond de sa rareté, son visage, l’ombre, le vignetage, son élément et sa classe — les sprites de `Thumbnail`', async () => {
    const body = await mount({ id: '2000055', rarity: 3, element: 'fire', class: 'striker' });
    const tile = body.firstElementChild as HTMLElement;
    expect(body.children).toHaveLength(1);
    expect(tile.className).toBe('ht');
    // 44 px par défaut ; décorative : un nom la double toujours.
    expect(tile.getAttribute('style')).toBe('--ht:44px');
    expect(tile.getAttribute('aria-hidden')).toBe('true');
    // Les calques, dans l'ordre du prefab.
    expect([...tile.children].map((c) => c.className)).toEqual([
      'ht-bg',
      'ht-face',
      'ht-shade',
      'ht-dim',
      'ht-el',
      'ht-cls',
    ]);
    expect(srcs(tile, 'img')).toEqual([
      'https://img.test/images/ui/boss/CT_Slot_Unique.webp',
      'https://img.test/images/characters/faceicon/FI_2000055.webp',
      'https://img.test/images/ui/boss/CT_Slot_Dim_2.webp',
      'https://img.test/images/ui/boss/CT_Element_Fire.webp',
      'https://img.test/images/ui/boss/CT_Class_Striker.webp',
    ]);
    expect(tile.querySelector('.ht-shade')?.getAttribute('style')).toBe(
      "border-image-source:url('https://img.test/images/ui/boss/CT_Slot_Bottom.webp')",
    );
    expect(tile.querySelector('.ht-el')?.getAttribute('data-el')).toBe('fire');
    expect([...tile.querySelectorAll('img')].every((i) => i.getAttribute('alt') === '')).toBe(true);
    const face = tile.querySelector('.ht-face');
    expect([face?.getAttribute('width'), face?.getAttribute('loading')]).toEqual(['44', 'lazy']);
  });

  it('le fond suit la rareté (Magic, Rare, Unique) ; sans rareté connue, le fond Normal ; sans élément ni classe, pas d’icône au coin', async () => {
    const slot = async (hero: Hero) => srcs(await mount(hero), '.ht-bg')[0];
    expect(await slot({ id: '1', rarity: 1 })).toMatch(/\/ui\/boss\/CT_Slot_Magic\.webp$/);
    expect(await slot({ id: '1', rarity: 2 })).toMatch(/\/ui\/boss\/CT_Slot_Rare\.webp$/);
    expect(await slot({ id: '1', rarity: 3 })).toMatch(/\/ui\/boss\/CT_Slot_Unique\.webp$/);
    expect(await slot({ id: '1' })).toMatch(/\/ui\/bg\/TI_Slot_Normal\.webp$/);
    expect(await slot({ id: '1', rarity: 7 })).toMatch(/\/ui\/bg\/TI_Slot_Normal\.webp$/);

    const bare = await mount({ id: '1' }, { px: 24 });
    expect(bare.firstElementChild?.getAttribute('style')).toBe('--ht:24px');
    expect(bare.querySelectorAll('.ht-el, .ht-cls')).toHaveLength(0);
    expect(srcs(bare, '.ht-face')).toEqual([
      'https://img.test/images/characters/faceicon/FI_1.webp',
    ]);
  });

  it('`name` : le nom sous la vignette, dans une carte à sa mesure ; hors du roster, la case « ? »', async () => {
    const card = (await mount({ id: '1', name: 'Aer <b>', rarity: 3 }, { px: 64, name: true }))
      .firstElementChild as HTMLElement;
    expect(card.className).toBe('ht-card');
    expect(card.getAttribute('style')).toBe('--ht:64px');
    expect([...card.children].map((c) => c.className)).toEqual(['ht', 'ht-n']);
    // Le nom est échappé, et son `title` le porte en entier (deux lignes au plus).
    expect(card.querySelector('.ht-n')?.textContent).toBe('Aer <b>');
    expect(card.querySelector('.ht-n')?.getAttribute('title')).toBe('Aer <b>');
    expect(card.querySelector('b')).toBeNull();

    // Un nom que le roster ne connaît pas : pas d'id, pas d'image.
    const stray = (await mount({ name: 'Nobody' }, { name: true }))
      .firstElementChild as HTMLElement;
    expect(stray.querySelector('.ht')?.className).toBe('ht none');
    expect(stray.querySelector('.ht')?.textContent).toBe('?');
    expect(stray.querySelectorAll('img')).toHaveLength(0);
    expect(stray.querySelector('.ht-n')?.textContent).toBe('Nobody');
    // Sans perso du tout, et sans nom : la case seule.
    const none = (await mount(undefined)).firstElementChild as HTMLElement;
    expect(none.className).toBe('ht none');
    expect(none.getAttribute('style')).toBe('--ht:44px');
  });
});

describe('hero-picker — le picker de héros partagé, dans un document', () => {
  afterEach(() => vi.unstubAllGlobals());

  interface Hero {
    id: string;
    name: string;
    class: string;
    element?: string;
    builds?: number;
  }
  const ROSTER: Hero[] = [
    { id: '1', name: 'Aer', class: 'striker', element: 'fire', builds: 3 },
    { id: '2', name: 'Alice', class: 'mage', element: 'earth', builds: 0 },
    { id: '3', name: 'Astei', class: 'healer', element: 'fire', builds: 1 },
  ];
  type Options = {
    roster: Hero[];
    imgBase: string;
    title: string;
    onPick: (picked: unknown) => unknown;
    [more: string]: unknown;
  };

  /**
   * Le VRAI `hero-picker.mjs` dans un document happy-dom vide : la modale est à
   * lui, il la pose dans `<body>` au premier appel. Un bouton tient lieu de
   * celui qui l'ouvre.
   */
  async function picker() {
    vi.resetModules();
    const window = openWindow({ url: 'http://localhost:4747/' });
    const { document } = window;
    document.body.innerHTML = '<button id="opener">Choisir</button>';
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    const mod = (await import(/* @vite-ignore */ resolve(UI, 'hero-picker.mjs'))) as {
      openHeroPicker: (opts: Options) => void;
      closeHeroPicker: () => void;
      heroFilters: () => { elements: Set<string>; classes: Set<string>; seg: string };
    };
    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string, key?: string) =>
      target.dispatchEvent(
        (key
          ? new window.KeyboardEvent(type, { key, bubbles: true, cancelable: true })
          : new window.Event(type, { bubbles: true })) as unknown as Event,
      );
    const onPick = vi.fn<(picked: unknown) => unknown>();
    return {
      ...mod,
      el,
      all,
      fire,
      onPick,
      document,
      open: (over: Partial<Options> = {}) =>
        mod.openHeroPicker({
          roster: ROSTER,
          imgBase: 'https://img.test',
          title: 'Choisir un perso',
          onPick,
          opener: () => el('opener'),
          ...over,
        }),
      names: () => all('#hp-results .hp-tile').map((t) => t.querySelector('.hp-n')?.textContent),
      tile: (id: string) => all('#hp-results .hp-tile').find((t) => t.dataset.id === id)!,
      search: (q: string) => {
        el('hp-q').value = q;
        fire(el('hp-q'), 'input');
      },
    };
  }

  it('pose SA modale dans <body>, une fois, et l’ouvre : titre, compte, tuiles, recherche au focus', async () => {
    const p = await picker();
    expect(p.el('hp-modal')).toBeNull();
    p.open();
    p.closeHeroPicker();
    p.open();

    expect(p.all('.hp-modal')).toHaveLength(1);
    expect(p.el('hp-modal').parentElement).toBe(p.document.body as unknown as HTMLElement);
    expect(p.el('hp-modal').hidden).toBe(false);
    expect(p.el('hp-title').textContent).toBe('Choisir un perso');
    expect(p.el('hp-tally').textContent).toBe('3 persos');
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
    expect(p.document.activeElement).toBe(
      p.el('hp-q') as unknown as typeof p.document.activeElement,
    );
    // Une tuile : la vignette du site (64 px) dans son anneau, le nom dessous —
    // sous la base des images. Ce roster ne porte pas la rareté : le fond neutre.
    const tile = p.tile('1');
    expect(tile.title).toBe('Aer');
    const ht = tile.querySelector('.hp-ring > .ht');
    expect(ht?.getAttribute('style')).toBe('--ht:64px');
    expect(ht?.querySelector('.ht-face')?.getAttribute('src')).toBe(
      'https://img.test/images/characters/faceicon/FI_1.webp',
    );
    expect(ht?.querySelector('.ht-bg')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/bg/TI_Slot_Normal.webp',
    );
    expect(ht?.querySelector('.ht-el img')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/boss/CT_Element_Fire.webp',
    );
    expect(ht?.querySelector('.ht-cls')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/boss/CT_Class_Striker.webp',
    );
    // Choix unique : pas de pied, pas de pastille.
    expect(p.el('hp-foot').hidden).toBe(true);
    expect(p.all('.hp-cnt')).toEqual([]);
  });

  it('la recherche filtre par nom, et dit quand rien ne correspond', async () => {
    const p = await picker();
    p.open();
    p.search('  aL ');
    expect(p.names()).toEqual(['Alice']);
    expect(p.el('hp-none').hidden).toBe(true);
    p.search('zzz');
    expect(p.names()).toEqual([]);
    expect(p.el('hp-none').hidden).toBe(false);
    expect(p.el('hp-none').textContent).toBe('Aucun perso ne correspond.');
  });

  it('les pastilles : celles que le roster porte, dans l’ordre du site ; aucune enfoncée = tout', async () => {
    const p = await picker();
    p.open();
    const togs = (group: string) =>
      p.all(`#hp-filters [aria-label="${group}"] .hp-tog`).map((b) => b.getAttribute('aria-label'));
    expect(togs('Élément')).toEqual(['Fire', 'Earth']);
    expect(togs('Classe')).toEqual(['Striker', 'Mage', 'Healer']);

    p.all('#hp-filters [data-element="fire"]')[0].click();
    expect(p.names()).toEqual(['Aer', 'Astei']);
    expect(p.all('#hp-filters [data-element="fire"]')[0].getAttribute('aria-pressed')).toBe('true');
    p.all('#hp-filters [data-class="healer"]')[0].click();
    expect(p.names()).toEqual(['Astei']);
    p.all('#hp-filters [data-element="fire"]')[0].click();
    p.all('#hp-filters [data-class="healer"]')[0].click();
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
  });

  it('les filtres survivent à la fermeture là où l’appelant les garde, pas la recherche', async () => {
    const p = await picker();
    const filters = p.heroFilters();
    p.open({ filters });
    p.all('#hp-filters [data-class="mage"]')[0].click();
    p.search('al');
    p.closeHeroPicker();

    p.open({ filters });
    expect(p.el('hp-q').value).toBe('');
    expect(p.names()).toEqual(['Alice']);
    expect(p.all('#hp-filters [data-class="mage"]')[0].getAttribute('aria-pressed')).toBe('true');
    // Un autre appelant, ses propres filtres : rien d'enfoncé.
    p.open({ filters: p.heroFilters() });
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
  });

  it('choix unique : la tuile cliquée part à `onPick`, la modale se ferme, le focus revient', async () => {
    const p = await picker();
    p.open({ chosen: '2' });
    // Le perso en cours porte l'anneau.
    expect(p.tile('2').getAttribute('aria-current')).toBe('true');
    expect(p.tile('2').querySelector('.hp-ring')?.classList.contains('on')).toBe(true);
    expect(p.tile('1').hasAttribute('aria-current')).toBe(false);

    p.tile('3').click();
    expect(p.onPick.mock.calls).toEqual([['3']]);
    expect(p.el('hp-modal').hidden).toBe(true);
    expect(p.document.activeElement).toBe(
      p.el('opener') as unknown as typeof p.document.activeElement,
    );
  });

  it('`onPick` qui rend false garde la modale ouverte (un abandon refusé)', async () => {
    const p = await picker();
    p.onPick.mockReturnValue(false);
    p.open();
    p.tile('1').click();
    expect(p.onPick.mock.calls).toEqual([['1']]);
    expect(p.el('hp-modal').hidden).toBe(false);
  });

  it('Entrée dans la recherche prend la première tuile montrée', async () => {
    const p = await picker();
    p.open();
    p.search('as');
    p.fire(p.el('hp-q'), 'keydown', 'Enter');
    expect(p.onPick.mock.calls).toEqual([['3']]);
    expect(p.el('hp-modal').hidden).toBe(true);
  });

  it('Échap, la croix et le voile ferment sans rien poser', async () => {
    const p = await picker();
    p.open();
    p.fire(p.document.body as unknown as HTMLElement, 'keydown', 'Escape');
    expect(p.el('hp-modal').hidden).toBe(true);
    p.open();
    p.el('hp-close').click();
    expect(p.el('hp-modal').hidden).toBe(true);
    p.open();
    // Un clic DANS le panneau ne ferme pas ; sur le voile, si.
    p.all('.hp-panel')[0].click();
    expect(p.el('hp-modal').hidden).toBe(false);
    p.el('hp-modal').click();
    expect(p.el('hp-modal').hidden).toBe(true);
    expect(p.onPick).not.toHaveBeenCalled();
  });

  it('multi : les tuiles se cochent dans l’ordre des clics, le pied récapitule, « Valider » rend la liste', async () => {
    const p = await picker();
    p.open({ multi: true, chosen: ['3'] });
    expect(p.el('hp-foot').hidden).toBe(false);
    expect(p.el('hp-tally').textContent).toBe('1 choisi sur 3');
    expect(p.tile('3').getAttribute('aria-pressed')).toBe('true');
    expect(p.tile('3').querySelector('.hp-cnt')?.textContent).toBe('✓');
    expect(p.tile('1').getAttribute('aria-pressed')).toBe('false');

    p.tile('1').click();
    expect(p.el('hp-modal').hidden).toBe(false);
    expect(p.onPick).not.toHaveBeenCalled();
    expect(p.el('hp-tally').textContent).toBe('2 choisis sur 3');
    expect(p.all('#hp-foot .hp-recap')[0].textContent).toBe('Astei, Aer');
    // Un second clic décoche.
    p.tile('3').click();
    expect(p.all('#hp-foot .hp-recap')[0].textContent).toBe('Aer');
    p.tile('2').click();

    expect(p.all('#hp-foot button').map((b) => b.textContent)).toEqual(['Annuler', 'Valider']);
    p.all('#hp-foot [data-hp="ok"]')[0].click();
    expect(p.onPick.mock.calls).toEqual([[['1', '2']]]);
    expect(p.el('hp-modal').hidden).toBe(true);
  });

  it('multi : « Annuler » ne pose rien, Entrée dans la recherche valide', async () => {
    const p = await picker();
    p.open({ multi: true });
    expect(p.all('#hp-foot .hp-recap')[0].textContent).toBe('Aucun perso.');
    p.tile('2').click();
    p.all('#hp-foot [data-hp="cancel"]')[0].click();
    expect(p.el('hp-modal').hidden).toBe(true);
    expect(p.onPick).not.toHaveBeenCalled();

    p.open({ multi: true });
    p.tile('2').click();
    p.search('ae');
    p.fire(p.el('hp-q'), 'keydown', 'Enter');
    // La recherche ne décoche pas ce qu'elle cache.
    expect(p.onPick.mock.calls).toEqual([[['2']]]);
  });

  it('ce qu’un appelant y ajoute : un groupe segmenté, son badge, le `title` de ses tuiles', async () => {
    const p = await picker();
    p.open({
      tally: () => '3 persos · 2 avec recos · 1 sans',
      seg: {
        label: 'Recos',
        options: [
          ['', 'Tous'],
          ['with', 'Avec recos'],
          ['without', 'Sans recos'],
        ],
        test: (c: Hero, has: string) =>
          has === 'with' ? Boolean(c.builds) : has === 'without' ? !c.builds : true,
      },
      hint: (c: Hero) => `${c.name} — ${c.builds} builds`,
    });
    expect(p.el('hp-tally').textContent).toBe('3 persos · 2 avec recos · 1 sans');
    expect(p.tile('1').title).toBe('Aer — 3 builds');
    const seg = () => p.all('#hp-filters .hp-seg button');
    expect(seg().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Tous', 'true'],
      ['Avec recos', 'false'],
      ['Sans recos', 'false'],
    ]);
    seg()[2].click();
    expect(p.names()).toEqual(['Alice']);
    expect(seg().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    seg()[1].click();
    expect(p.names()).toEqual(['Aer', 'Astei']);
  });

  it('autre chose que des héros : `tile` dessine la tuile, `rows` la range en lignes, la recherche et le vide se nomment', async () => {
    const p = await picker();
    const effects = [
      { id: '1', name: 'Burned', isDebuff: true },
      { id: '7', name: 'Increased Attack', isDebuff: false },
    ];
    p.open({
      roster: effects as unknown as Hero[],
      title: 'Ajouter un effet',
      rows: true,
      tile: (o: { name: string }) => `<i class="fx"></i><span>${o.name}</span>`,
      placeholder: 'Chercher un effet…',
      none: 'Aucun effet ne correspond.',
    });
    expect(p.el('hp-q').placeholder).toBe('Chercher un effet…');
    expect(p.el('hp-q').getAttribute('aria-label')).toBe('Chercher un effet');
    expect(p.el('hp-results').className).toBe('hp-tiles rows');
    // La tuile est celle de l'appelant, dans le bouton du picker : ni vignette ni anneau.
    expect(p.tile('1').innerHTML).toBe('<i class="fx"></i><span>Burned</span>');
    expect(p.tile('1').title).toBe('Burned');
    expect(p.all('#hp-results .ht, #hp-results .hp-ring')).toEqual([]);
    // Sans classe ni élément : aucune pastille.
    expect(p.all('#hp-filters .hp-tog')).toEqual([]);
    p.search('att');
    expect(p.all('#hp-results .hp-tile').map((t) => t.dataset.id)).toEqual(['7']);
    p.search('zzz');
    expect(p.el('hp-none').textContent).toBe('Aucun effet ne correspond.');
    p.search('');
    p.tile('7').click();
    expect(p.onPick).toHaveBeenCalledWith('7');

    // Rouvert sur des héros : la grille de vignettes, ses mots à elle.
    p.open();
    expect(p.el('hp-q').placeholder).toBe('Chercher un perso…');
    expect(p.el('hp-q').getAttribute('aria-label')).toBe('Chercher un perso');
    expect(p.el('hp-results').className).toBe('hp-tiles');
    expect(p.el('hp-none').textContent).toBe('Aucun perso ne correspond.');
    expect(p.all('#hp-results .ht')).toHaveLength(3);
  });

  it('`match` : la recherche de l’appelant remplace « le nom qui contient », sur la saisie en minuscules', async () => {
    const p = await picker();
    const match = vi.fn((c: Hero, q: string) => c.id === q || c.name.toLowerCase().startsWith(q));
    p.open({ match });
    // Par le début seulement : « li » est au milieu d'« Alice ».
    p.search('  AL ');
    expect(p.names()).toEqual(['Alice']);
    expect(match).toHaveBeenCalledWith(ROSTER[0], 'al');
    p.search('li');
    expect(p.names()).toEqual([]);
    // Et par ce que l'appelant veut : ici l'id.
    p.search('3');
    expect(p.names()).toEqual(['Astei']);
    // Une saisie vide ne lui demande rien : tout est montré.
    match.mockClear();
    p.search('');
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
    expect(match).not.toHaveBeenCalled();
  });

  it('`pills` : des pastilles à libellé, après celles du roster ; aucune enfoncée = tout, et l’appelant les garde', async () => {
    const p = await picker();
    const filters = p.heroFilters();
    const pills = {
      label: 'Recos',
      options: [
        ['with', 'avec recos'],
        ['none', 'sans reco'],
      ],
      of: (c: Hero) => (c.builds ? 'with' : 'none'),
    };
    p.open({ pills, filters });
    const togs = () => p.all('#hp-filters [aria-label="Recos"] .hp-tog');
    expect(togs().map((b) => [b.textContent, b.className, b.getAttribute('aria-pressed')])).toEqual(
      [
        ['avec recos', 'hp-tog txt', 'false'],
        ['sans reco', 'hp-tog txt', 'false'],
      ],
    );
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);

    togs()[1].click();
    expect(p.names()).toEqual(['Alice']);
    expect(togs()[1].getAttribute('aria-pressed')).toBe('true');
    // Deux enfoncées : l'une OU l'autre ; elles se combinent aux pastilles du roster.
    togs()[0].click();
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
    p.all('#hp-filters [data-element="fire"]')[0].click();
    togs()[1].click();
    expect(p.names()).toEqual(['Aer', 'Astei']);

    // Rouvert avec les mêmes filtres : la pastille est restée enfoncée.
    p.closeHeroPicker();
    p.open({ pills, filters });
    expect(togs().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    // Sans `pills`, aucune pastille à libellé — et celles d'un autre appelant ne filtrent rien.
    p.open({ filters: { elements: new Set(), classes: new Set(), seg: '' } });
    expect(p.all('#hp-filters .hp-tog.txt')).toEqual([]);
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
  });

  it('`pills` en tableau : un groupe par libellé, dans l’ordre ; OU dans un groupe, ET entre eux ; `of` à plusieurs valeurs', async () => {
    const p = await picker();
    const filters = p.heroFilters();
    const pills = [
      {
        label: 'Recos',
        options: [
          ['with', 'avec recos'],
          ['none', 'sans reco'],
        ],
        of: (c: Hero) => (c.builds ? 'with' : 'none'),
      },
      {
        label: 'Rôles',
        options: [
          ['dps', 'dps'],
          ['none', 'support'],
        ],
        // Plusieurs valeurs : Alice est des deux. `none` est aussi une valeur de « Recos ».
        of: (c: Hero) => (c.id === '1' ? ['dps'] : c.id === '2' ? ['dps', 'none'] : ['none']),
      },
    ];
    p.open({ pills, filters });
    expect(p.all('#hp-filters [data-pills]').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Recos',
      'Rôles',
    ]);
    const togs = (group: string) => p.all(`#hp-filters [aria-label="${group}"] .hp-tog`);
    expect(togs('Recos').map((b) => b.textContent)).toEqual(['avec recos', 'sans reco']);
    expect(togs('Rôles').map((b) => b.textContent)).toEqual(['dps', 'support']);

    togs('Rôles')[0].click();
    expect(p.names()).toEqual(['Aer', 'Alice']);
    // La même valeur dans l'autre groupe n'a pas bougé : chaque groupe a les siennes.
    togs('Rôles')[1].click();
    expect(togs('Recos').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
    // ET entre les groupes : « avec recos » parmi ceux d'un rôle enfoncé.
    togs('Rôles')[0].click();
    togs('Recos')[0].click();
    expect(p.names()).toEqual(['Astei']);

    // Rouvert avec les mêmes filtres : chaque groupe retrouve ses pastilles.
    p.closeHeroPicker();
    p.open({ pills, filters });
    expect(togs('Recos').map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(togs('Rôles').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    // Un groupe retiré ne filtre plus ; celui qui reste garde les siennes.
    p.open({ pills: [pills[1]], filters });
    expect(p.names()).toEqual(['Alice', 'Astei']);
  });

  it('`counted` : chaque pastille du groupe porte son compte, celui du `seg` courant', async () => {
    const p = await picker();
    p.open({
      filters: p.heroFilters(),
      pills: [
        {
          label: 'Recos',
          options: [
            ['with', 'avec recos'],
            ['none', 'sans reco'],
          ],
          of: (c: Hero) => (c.builds ? 'with' : 'none'),
          counted: true,
        },
      ],
      seg: {
        label: 'Élément',
        options: [
          ['', 'Tous'],
          ['fire', 'Feu'],
        ],
        test: (c: Hero, value: string) => !value || c.element === value,
      },
    });
    const togs = () => p.all('#hp-filters [aria-label="Recos"] .hp-tog');
    const seg = () => p.all('#hp-filters .hp-seg button');
    expect(togs().map((b) => b.textContent)).toEqual(['avec recos 2', 'sans reco 1']);
    expect(togs()[0].querySelector('.hp-num')?.textContent).toBe('2');
    // Le compte suit le `seg`, pas la recherche ni les pastilles enfoncées.
    seg()[1].click();
    expect(togs().map((b) => b.textContent)).toEqual(['avec recos 2', 'sans reco 0']);
    togs()[1].click();
    p.search('zzz');
    expect(togs().map((b) => b.textContent)).toEqual(['avec recos 2', 'sans reco 0']);
    seg()[0].click();
    expect(togs().map((b) => b.textContent)).toEqual(['avec recos 2', 'sans reco 1']);
    expect(togs()[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('un roster sans élément : ni pastille d’élément, ni icône sur la tuile', async () => {
    const p = await picker();
    p.open({ roster: ROSTER.map(({ id, name, class: cls }) => ({ id, name, class: cls })) });
    expect(p.all('#hp-filters [data-element]')).toEqual([]);
    expect(p.all('#hp-results .ht')).toHaveLength(3);
    expect(p.all('#hp-results .ht-el')).toEqual([]);
    expect(p.names()).toEqual(['Aer', 'Alice', 'Astei']);
  });
});
