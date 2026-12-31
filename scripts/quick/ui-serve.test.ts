import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { READ_ONLY_POSTS, openTab, tabsOf as menuTabs } from './shot.mjs';
import { screenOf } from './ui/menu.mjs';
import { UI_TYPES, assemblePage, resolveUiFile, tabsOf } from './ui-serve';
import { UI, readTab, shell } from './ui-page';

const TABS = [
  'dashboard',
  'patch',
  'coupons',
  'banners',
  'events',
  'changelog',
  'monthly-report',
  'comics',
  'ranks',
  'gamedata',
  'extractor',
  'character',
  'effects',
  'monsters',
  'items',
  'guides',
  'discord',
  'names',
  'web-vitals',
];

describe('assemblePage — la coquille et ses onglets', () => {
  it('remplace chaque marqueur par le markup de son onglet, dans l’ordre', () => {
    const page = assemblePage('<main>\n<!-- @tab a -->\n<!-- @tab b -->\n<p>fin</p></main>', (n) =>
      n === 'a' ? '<section id="tab-a">A</section>\n' : '<section id="tab-b" hidden>B</section>\n',
    );
    expect(page).toBe(
      '<main>\n<section id="tab-a">A</section>\n<section id="tab-b" hidden>B</section>\n<p>fin</p></main>',
    );
  });

  it('pose le markup tel quel, `$&` et consorts compris', () => {
    // Une chaîne de remplacement lirait `$&` et `$1` comme des renvois.
    expect(assemblePage('<!-- @tab a -->', () => '<b title="$& $1 $$">x</b>')).toBe(
      '<b title="$& $1 $$">x</b>',
    );
  });

  it('refuse un onglet réclamé sans fichier, en le nommant', () => {
    expect(() => assemblePage('<!-- @tab coupons --><!-- @tab nope -->', () => null)).toThrow(
      /« coupons ».*tabs\/coupons\.html manque/,
    );
    expect(() =>
      assemblePage('<!-- @tab coupons --><!-- @tab nope -->', (n) => (n === 'nope' ? null : 'ok')),
    ).toThrow(/« nope »/);
  });

  it('refuse un marqueur mal écrit plutôt que de le laisser dans la page', () => {
    for (const bad of ['<!-- @tab Ranks -->', '<!--@tab ranks-->', '<!-- @tab ../x -->'])
      expect(() => assemblePage(`<main>${bad}</main>`, () => 'ok')).toThrow(/illisible/);
    // Et un onglet ne peut pas en glisser un autre.
    expect(() => assemblePage('<!-- @tab a -->', () => '<!-- @tab b -->')).toThrow(/illisible/);
  });

  it('assemble la vraie page : dix-neuf sections, plus aucun marqueur', () => {
    expect(tabsOf(shell())).toEqual(TABS);
    const page = assemblePage(shell(), readTab);
    expect(page).not.toContain('@tab');
    expect(
      [...page.matchAll(/<section id="tab-([a-z0-9-]+)"( hidden)?>/g)].map((m) => m[1]),
    ).toEqual(TABS);
    // Une seule section sans `hidden`, la première : c'est elle que la page ouvre.
    expect(page.match(/<section id="tab-[a-z0-9-]+">/g)).toEqual(['<section id="tab-dashboard">']);
    // Les sections sont dans `<main>` ; le journal est AVANT lui, sous `#tabs`.
    expect(page.indexOf('<main>')).toBeLessThan(page.indexOf('<section id="tab-dashboard">'));
    expect(page.indexOf('id="tabs"')).toBeLessThan(page.indexOf('<aside class="journal"'));
    expect(page.indexOf('</aside>')).toBeLessThan(page.indexOf('<main>'));
    expect(page.indexOf('<div id="log"')).toBeLessThan(page.indexOf('</aside>'));
  });

  it('chaque onglet de la coquille a ses trois fichiers, son entrée du menu et son import', () => {
    const page = shell();
    for (const tab of TABS) {
      expect(existsSync(resolve(UI, 'tabs', `${tab}.js`)), `${tab}.js`).toBe(true);
      expect(readTab(tab), `${tab}.html`).toMatch(new RegExp(`^<section id="tab-${tab}"`));
      expect(existsSync(resolve(UI, 'tabs', `${tab}.css`)), `${tab}.css`).toBe(true);
      expect(page).toContain(`<link rel="stylesheet" href="/ui/tabs/${tab}.css" />`);
      expect(page).toContain(`import '/ui/tabs/${tab}.js';`);
      // Le menu : `lib.js` le pose d'après `GROUPS` (`menu.mjs`).
      expect(screenOf(tab), tab).toMatchObject({
        id: tab,
        label: expect.stringMatching(/./),
        sub: expect.stringMatching(/./),
      });
      expect(readFileSync(resolve(UI, 'tabs', `${tab}.js`), 'utf8')).toContain(
        `sections.register('${tab}', {`,
      );
    }
    expect(menuTabs(assemblePage(page, readTab))).toEqual(TABS);
    // Et rien dans `tabs/` que la coquille ne réclame pas — sauf deux
    // modules des Fiches héros : Gear reco (et sa feuille), le nom court et les alias.
    expect(readdirSync(resolve(UI, 'tabs')).sort()).toEqual(
      [
        ...TABS.flatMap((t) => [`${t}.css`, `${t}.html`, `${t}.js`]),
        'gear.css',
        'gear.js',
        'hero-names.js',
      ].sort(),
    );
  });

  it('Vidéos n’est plus une section : ni menu, ni marqueur, ni fichiers — son formulaire vit dans la fiche d’un perso et dans un guide', () => {
    const ui = (file: string): string => readFileSync(resolve(UI, file), 'utf8');
    expect(shell()).not.toMatch(/tabs\/videos|@tab videos/);
    expect(ui('lib.js')).not.toMatch(/id: 'videos'|targets/);
    for (const ext of ['html', 'js', 'css'])
      expect(existsSync(resolve(UI, 'tabs', `videos.${ext}`)), ext).toBe(false);
    // Le formulaire d'ajout : UN module et UNE feuille, liée avant celles des onglets.
    const link = '<link rel="stylesheet" href="/ui/video-add.css" />';
    expect(shell()).toContain(link);
    expect(shell().indexOf(link)).toBeLessThan(shell().indexOf('/ui/tabs/dashboard.css'));
    for (const tab of ['character', 'guides']) {
      const js = ui(`tabs/${tab}.js`);
      expect(js, tab).toContain("from '../video-add.js';");
      // Plus de renvoi vers la section disparue.
      expect(js, tab).not.toMatch(/ajouter dans Vidéos|sections\.go\('videos'\)|v-target/);
      // Les règles du formulaire ne sont dans aucune feuille d'onglet.
      expect(ui(`tabs/${tab}.css`), tab).not.toMatch(/\.va\b|\.va-/);
    }
    // Les deux ne lisent YouTube que par ces deux routes — des lectures.
    const form = ui('video-add.js');
    expect([...form.matchAll(/fetch\(\s*['`](\/api\/[a-z/-]+)/g)].map((m) => m[1])).toEqual([
      '/api/youtube',
      '/api/character/video-meta',
    ]);
    expect(form).not.toContain('post(');
  });

  it('Gear reco n’est plus une section : ni menu, ni marqueur, ni feuille, ni import — la fiche le charge', () => {
    const tab = (file: string): string => readFileSync(resolve(UI, 'tabs', file), 'utf8');
    expect(shell()).not.toMatch(/gear\.(?:css|js)|@tab gear/i);
    expect(screenOf('gear')).toBeUndefined();
    expect(tab('gear.js')).not.toContain('sections.register');
    // Le module et sa feuille viennent avec la « Fiche perso », son hôte dans son markup.
    expect(tab('character.js')).toContain("from './gear.js';");
    expect(tab('character.css')).toContain("@import url('/ui/tabs/gear.css');");
    expect(tab('character.html')).toContain('<div id="c-gear" role="tabpanel"');
    // Sa feuille ne règle que ce qui vit sous cet hôte.
    const selectors = tab('gear.css')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('}')
      .filter((rule) => rule.includes('{'))
      // Dans un `@media` ou un `@container`, la règle est après son accolade.
      .map((rule) => rule.slice(0, rule.lastIndexOf('{')))
      .flatMap((head) => head.slice(head.lastIndexOf('{') + 1).split(','))
      .map((sel) => sel.trim());
    expect(selectors.length).toBeGreaterThan(100);
    expect(selectors.filter((sel) => !sel.startsWith('#c-gear'))).toEqual([]);
  });

  it('l’aperçu des textes a UNE feuille, `pv.css`, liée avant les onglets : ses jetons sont ceux du site, aucun onglet ne les recopie', () => {
    const page = shell();
    const link = '<link rel="stylesheet" href="/ui/pv.css" />';
    expect(page).toContain(link);
    expect(page.indexOf(link)).toBeLessThan(page.indexOf('href="/ui/tabs/'));
    // Les jetons qu'elle pose : les valeurs de `globals.css`, sous les mêmes noms.
    const pv = readFileSync(resolve(UI, 'pv.css'), 'utf8');
    const site = readFileSync(resolve(import.meta.dirname, '../../src/app/globals.css'), 'utf8');
    const value = (css: string, token: string) =>
      new RegExp(`^\\s*${token}: (#[0-9a-f]{6});`, 'm').exec(css)?.[1];
    const tokens = [...pv.matchAll(/^\s*(--[a-z-]+): #/gm)].map((m) => m[1]);
    expect(tokens).toEqual([
      '--buff',
      '--debuff',
      '--buff-tint',
      '--debuff-tint',
      '--stat',
      '--highlight',
      '--equipment',
    ]);
    for (const token of tokens) expect(value(pv, token), token).toBe(value(site, token));
    expect(value(site, '--buff-tint')).toBe('#4cc2ff');
    // La tuile d'effet : le fond noir, les trois couches en masque de luminance.
    expect(pv).toMatch(/\.pv-fx \{[^}]*background: #000;/);
    expect(pv).toMatch(/\.pv-fx i \{[^}]*mask: var\(--x-src\)[^}]*mask-mode: luminance;/);
    // Les écarts du site : `gap-0.5` (icône, effet), `gap-1` (item, stat).
    expect(pv).toMatch(/\.pv-seg \{[^}]*gap: 2px;/);
    expect(pv).toMatch(/\.pv-seg\.wide \{\s*gap: 4px;/);
    // Les onglets n'en gardent que leur conteneur : ni segment, ni classe de couleur, ni jeton.
    for (const tab of ['character', 'guides', 'events', 'gear', 'monsters', 'extractor']) {
      const css = readFileSync(resolve(UI, 'tabs', `${tab}.css`), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        '',
      );
      expect(css, tab).not.toMatch(/\.pv-(seg|u|ico|it|unknown)\b|\.text-[a-z]/);
      expect(css, tab).not.toMatch(/--(buff|debuff|stat|highlight|equipment)(-tint|-bg)?:/);
      expect(css, tab).not.toMatch(/\.(c-fx|x-ico|m-fx|ex-fx)\b/);
    }
  });

  it('la vignette de perso a UNE feuille, `hero-tile.css`, liée avant les onglets : aucun onglet ne garde son visage ni son portrait', () => {
    const page = shell();
    const link = '<link rel="stylesheet" href="/ui/hero-tile.css" />';
    expect(page).toContain(link);
    expect(page.indexOf(link)).toBeLessThan(page.indexOf('href="/ui/tabs/'));
    // Les mesures de `Thumbnail`, en fractions de la case de 128 : le visage en
    // 122 centré, l'ombre de 122 × 32 et ses bords de 28, l'élément de 45 qui
    // déborde du coin haut droit, la classe de 34 dessous.
    const css = readFileSync(resolve(UI, 'hero-tile.css'), 'utf8');
    expect(css).toMatch(/\.ht \{[^}]*width: var\(--ht\);\s*height: var\(--ht\);/);
    expect(css).toMatch(
      /\.ht-face,\s*\.ht-dim \{\s*left: 2\.34375%;\s*top: 2\.34375%;\s*width: 95\.3125%;\s*height: 95\.3125%;/,
    );
    expect(css).toMatch(/\.ht-dim \{\s*opacity: 0\.651;/);
    expect(css).toMatch(/\.ht-shade \{[^}]*height: 25%;[^}]*border-image-slice: 0 28 fill;/);
    expect(css).toMatch(
      /\.ht-el \{\s*top: -4\.3828%;\s*right: -4\.7656%;\s*width: 35\.15625%;\s*height: 35\.15625%;/,
    );
    expect(css).toMatch(
      /\.ht-cls \{\s*top: 30\.53125%;\s*right: 0;\s*width: 26\.5625%;\s*height: 26\.5625%;/,
    );
    // Le picker et les onglets passent par elle : plus de classe de visage ni de
    // portrait à eux, plus d'adresse de visage bâtie à la main.
    const read = (file: string) =>
      readFileSync(resolve(UI, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const users = ['character', 'guides', 'banners', 'changelog', 'dashboard', 'names', 'ranks'];
    for (const tab of users) {
      expect(read(`tabs/${tab}.css`), tab).not.toMatch(
        /\.(face|c-face|gd-noface)\b|\.(c|gd)-hero img/,
      );
      const js = readFileSync(resolve(UI, 'tabs', `${tab}.js`), 'utf8');
      expect(js, tab).toContain("import { heroTile } from '../hero-tile.mjs';");
      expect(js, tab).not.toMatch(/faceicon\/FI_|portrait\/CT_/);
    }
    expect(read('hero-picker.css')).not.toMatch(/\.hp-(fi|el)\b/);
    expect(readFileSync(resolve(UI, 'hero-picker.mjs'), 'utf8')).not.toContain('faceicon/FI_');
  });

  it('aucun `id` en double dans la page : deux onglets peuvent partager une lettre, pas un id', () => {
    // « Fiche perso » et Codes promo préfixent tous deux en `c-` : un id repris
    // et `$('c-list')` rendrait l'élément de l'autre onglet, sans erreur.
    const ids = [...assemblePage(shell(), readTab).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    // Et ceux que `character.js` pose lui-même ne sont pas ceux de Codes promo.
    const coupons = [...(readTab('coupons') ?? '').matchAll(/\sid="(c-[^"]+)"/g)].map((m) => m[1]);
    const posed = readFileSync(resolve(UI, 'tabs', 'character.js'), 'utf8');
    expect(coupons.length).toBeGreaterThan(0);
    expect(coupons.filter((id) => posed.includes(`id="${id}"`))).toEqual([]);
  });
});

describe('resolveUiFile — la garde de GET /ui/…', () => {
  const root = resolve('/srv/quick/ui');
  const under = (...parts: string[]): string => [root, ...parts].join(sep);

  it('rend le fichier et son type pour ce que la page charge', () => {
    expect(resolveUiFile(root, 'quick.css')).toEqual({
      file: under('quick.css'),
      type: 'text/css; charset=utf-8',
    });
    expect(resolveUiFile(root, 'lib.js')).toEqual({
      file: under('lib.js'),
      type: 'text/javascript; charset=utf-8',
    });
    expect(resolveUiFile(root, 'tabs/ranks.js')?.file).toBe(under('tabs', 'ranks.js'));
    expect(resolveUiFile(root, 'tabs/./ranks.js')?.file).toBe(under('tabs', 'ranks.js'));
  });

  it('donne à chaque extension de la liste son type MIME exact', () => {
    expect(Object.fromEntries(UI_TYPES)).toEqual({
      '.css': 'text/css; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.mjs': 'text/javascript; charset=utf-8',
      '.woff2': 'font/woff2',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
    });
    for (const [ext, type] of UI_TYPES)
      expect(resolveUiFile(root, `fonts/a${ext.toUpperCase()}`)?.type).toBe(type);
  });

  it('refuse une extension hors liste', () => {
    for (const path of [
      'index.html',
      'tabs/ranks.html',
      'lib.ts',
      'lib.js.map',
      'data.json',
      'lib',
      'tabs',
      'tabs/',
      '.css/x',
      '',
    ])
      expect(resolveUiFile(root, path), path).toBeNull();
  });

  it('refuse `..`, sous toutes ses écritures', () => {
    for (const path of [
      '../server.ts',
      '../discord-editor.mjs',
      'tabs/../../discord-editor.mjs',
      'tabs/../lib.js',
      '%2e%2e/discord-editor.mjs',
      '..%2fdiscord-editor.mjs',
      '%2e%2e%2fdiscord-editor.mjs',
      'tabs%2f..%2f..%2fdiscord-editor.mjs',
      '..\\discord-editor.mjs',
      '..%5cdiscord-editor.mjs',
    ])
      expect(resolveUiFile(root, path), path).toBeNull();
  });

  it('refuse un chemin qui sort du dossier', () => {
    for (const path of [
      '/etc/quick.css',
      '%2fetc%2fquick.css',
      '//etc/quick.css',
      `${root}-old/quick.css`,
      'quick.css%00.png',
      '%zz.css',
    ])
      expect(resolveUiFile(root, path), path).toBeNull();
  });
});

describe('shot — la page que le banc de captures photographie', () => {
  const page = (): string => assemblePage(shell(), readTab);

  it('ouvre l’onglet demandé dans le HTML, et lui seul', () => {
    const html = openTab(page(), 'ranks', 2500);
    expect(html).toContain('<section id="tab-ranks">');
    expect(html.match(/<section id="tab-[a-z0-9-]+" hidden>/g)).toHaveLength(TABS.length - 1);
  });

  it('pose l’image d’attente juste avant </body>', () => {
    expect(openTab(page(), 'coupons', 1200)).toMatch(
      /<img src="\/__settle\?ms=1200" alt="" hidden \/>\n<\/body>/,
    );
  });

  it('refuse un onglet que la page ne porte pas', () => {
    expect(() => openTab(page(), 'nope', 0)).toThrow(/onglet inconnu/);
  });

  it('ne relaie ni « Pousser » ni un enregistrement : aucun n’est une lecture', () => {
    for (const path of [
      '/api/push',
      '/api/patch/refresh',
      '/api/patch/promote',
      '/api/patch/commit',
      '/api/patch/news',
      '/api/patch/stop',
      '/api/coupons',
      '/api/banners',
      '/api/events',
      '/api/changelog',
      '/api/monthly-report/sent',
      '/api/monthly-report/pdf',
      '/api/monthly-report/mail',
      '/api/translate',
      '/api/gear-reco/translate',
      '/api/comics',
      '/api/ranks',
      '/api/gear-reco',
      '/api/names',
      '/api/effects',
      '/api/character',
      '/api/guides',
      '/api/monsters',
      '/api/discord/send',
      '/api/quit',
      '/api/restart',
    ])
      expect(READ_ONLY_POSTS.has(path), path).toBe(false);
  });

  it('relaie le verdict d’un nom court saisi : il ne fait que lire', () => {
    expect(READ_ONLY_POSTS.has('/api/names/fit')).toBe(true);
  });

  it('du journal du site, relaie l’aperçu d’une entrée et rien d’autre', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/changelog'))).toEqual([
      '/api/changelog/preview',
    ]);
  });

  it('des effets, ne relaie aucun POST : la recherche et l’id d’une création sont des GET', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/effects'))).toEqual([]);
  });

  it('de la fiche perso, relaie l’aperçu de ses textes et les métadonnées d’une vidéo — deux lectures —, pas l’enregistrement', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/character'))).toEqual([
      '/api/character/preview',
      // « ＋ vidéo » : `resolveVideo` seul, rien d'écrit (la fiche ET un guide l'appellent).
      '/api/character/video-meta',
    ]);
    expect(READ_ONLY_POSTS.has('/api/character')).toBe(false);
    // L'ancien geste, qui committait, n'existe plus : rien à relayer sous ce nom.
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/video'))).toEqual([]);
  });

  it('des événements, relaie l’aperçu de ses textes et rien d’autre : l’enregistrement publie sur R2 et committe', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/events'))).toEqual([
      '/api/events/preview',
    ]);
    expect(READ_ONLY_POSTS.has('/api/events')).toBe(false);
  });

  it('des guides, relaie l’aperçu de ses textes et rien d’autre — ni l’enregistrement, ni « ＋ version »', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/guides'))).toEqual([
      '/api/guides/preview',
    ]);
    expect(READ_ONLY_POSTS.has('/api/guides')).toBe(false);
    expect(READ_ONLY_POSTS.has('/api/guides/version')).toBe(false);
  });

  it('de l’extraction, ne relaie aucun POST : confirmer, appliquer, intégrer (un item, une entité, un mode) écrivent et committent ; la fiche, le plan d’un mode et un sprite sont des GET', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/extractor'))).toEqual([]);
    expect(READ_ONLY_POSTS.has('/api/extractor/accept')).toBe(false);
    expect(READ_ONLY_POSTS.has('/api/extractor/item')).toBe(false);
    expect(READ_ONLY_POSTS.has('/api/extractor/integrate')).toBe(false);
    expect(READ_ONLY_POSTS.has('/api/extractor/mode')).toBe(false);
    // « Figer » écrit une archive, des guides, et committe : son plan est un GET.
    expect(READ_ONLY_POSTS.has('/api/extractor/freeze')).toBe(false);
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/sprite'))).toEqual([]);
  });

  it('des monstres, ne relaie aucun POST : le roster et l’état d’un kit sont des GET', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/monsters'))).toEqual([]);
  });

  it('des tables du jeu, ne relaie aucun POST : l’onglet ne fait que des GET', () => {
    expect([...READ_ONLY_POSTS].filter((path) => path.startsWith('/api/gamedata'))).toEqual([]);
  });
});
