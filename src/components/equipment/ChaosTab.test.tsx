// @vitest-environment happy-dom
/**
 * Rendu des onglets Chaos et gemmes de /equipment et des fiches Chaos (B80) sur
 * la donnée réelle : chaque Reactor, chaque Module, chaque gemme et chaque prisme
 * apparaît ; les Astral Prisms en UN tableau (une ligne par effet, une colonne
 * par taille de chaîne) et une légende des séries ; les Modules en rangs de
 * tirage, du plus faible au plus fort.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GearTab, GemsTab, type BrowserLabels } from './EquipmentBrowser';
import { ChaosDetail, type ChaosDetailLabels } from './ChaosDetail';
import { getChaosTabView, getEquipmentDetail, getGemsTabView } from '@/lib/data/equipment-detail';
import { getGems } from '@/lib/data/gems';
import { getAstralPrisms, getChaosModules, getChaosReactors } from '@/lib/data/equipment-chaos';

const LABELS = {
  class: 'Class',
  level: 'Level',
  type: 'Type',
  all: 'All',
  search: 'Search',
  clear: 'Clear',
  options: { element: {}, class: {} },
  gems: {
    gems: 'Gems',
    stage: 'Stage {n}',
    prisms: {
      title: 'Astral Prisms',
      guide: 'GUIDE',
      durability: 'DURABILITY',
      chain2: 'Chain ×{0}: Adjacent Prism effects ×1.25',
      chain3: 'Chain ×{0}: Adjacent Prism effects ×1.5',
      mergeTitle: 'Fuse Prisms',
      merge: 'Combine 2 Stage 6 Gems with a Blueprint\\nto obtain an Astral Prism.',
      rerollTitle: 'Reroll Prism Stats',
      reroll: 'REROLL',
    },
  },
} as unknown as BrowserLabels;

const DETAIL_LABELS: ChaosDetailLabels = {
  kind: 'Chaos Reactor',
  fixed: 'Fixed',
  atRandom: '{n} at random',
};

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('onglet Chaos', () => {
  const html = renderToStaticMarkup(
    <GearTab rows={getChaosTabView('en', { atRandom: '{n} at random' })} labels={LABELS} />,
  );

  it('rend une carte par Reactor et par Module, aucun prisme', () => {
    for (const x of [...getChaosReactors(), ...getChaosModules()])
      expect(count(html, `href="/equipment/${x.slug}"`)).toBe(1);
    expect(count(html, 'data-prism-effect=')).toBe(0);
  });

  it('les tuiles pointent vers images/items (icônes du jeu)', () => {
    expect(html).toContain('/images/items/TI_Reactor_Attack.webp');
  });

  it('bandeau des autres onglets : recherche, classe, compteur ; pas de groupe Level vide', () => {
    expect(html).toContain('placeholder="Search"');
    expect(html).toContain('>Class<');
    expect(html).not.toContain('>Level<');
    expect(html).toContain(`>${getChaosReactors().length + getChaosModules().length}<`);
  });

  it('max roll seulement : options de Reactor et effets de Module à leur valeur max', () => {
    expect(html).toContain('ATK% 20%');
    expect(html).toContain('DMG UP% 40%');
    expect(html).toContain('/images/ui/elem/');
    expect(html).toContain('Increases Ultimate Skill damage by <span');
    expect(html).not.toContain('→');
    expect(html).not.toContain('Lv.');
    expect(html).not.toContain('Grade');
    expect(html).not.toContain('SSS');
  });
});

describe('onglet gemmes', () => {
  const html = renderToStaticMarkup(
    <GemsTab data={getGemsTabView('en', (c) => c)} labels={LABELS} />,
  );

  it('rend une cellule par gemme, puis UN tableau de prismes : une ligne par effet', () => {
    const stats = new Set(getAstralPrisms().prisms.map((p) => p.stat));
    expect(count(html, 'data-gem=')).toBe(Object.keys(getGems()).length);
    expect(count(html, 'data-prism-effect=')).toBe(stats.size);
    expect(count(html, '<table')).toBe(2);
    expect(html.indexOf('data-gem=')).toBeLessThan(html.indexOf('data-prism-effect='));
    expect(html).toContain('/images/items/TI_GEM_ATK_1.webp');
    expect(html).toContain('Stage 6');
  });

  it('colonnes ×1, Chain ×2, Chain ×3 (texte du jeu coupé au « : »)', () => {
    expect(html).toContain('×1<');
    expect(html).toContain('Chain ×2');
    expect(html).toContain('Adjacent Prism effects ×1.25');
    expect(html).toContain('Chain ×3');
    expect(html).not.toContain('{0}');
    expect(html).toContain('Smite');
    for (const v of ['5%', '6.2%', '7.5%']) expect(html).toContain(`>${v}<`);
  });

  it('textes du jeu en tête, légende des séries sous le tableau', () => {
    for (const s of ['GUIDE', 'DURABILITY', 'Fuse Prisms', 'REROLL']) expect(html).toContain(s);
    expect(html).not.toContain('\\n');
    expect(count(html, 'data-prism-series=')).toBe(getAstralPrisms().prisms.length / 6);
    expect(html).toContain('Crimson Dimension');
    expect(html).toContain('Stormcloud Chaos');
    expect(html.indexOf('data-prism-effect=')).toBeLessThan(html.indexOf('data-prism-series='));
  });

  it("légende : l'icône de chaque prisme sous images/items, plus une tuile en tête de carte", () => {
    const icons = new Set(getAstralPrisms().prisms.map((p) => p.icon));
    expect(count(html, 'data-prism-icon=')).toBe(icons.size);
    for (const icon of icons) expect(html).toContain(`/images/items/${icon}.webp`);
    // `src=` : React 19 ajoute aussi des <link rel="preload"> vers les mêmes images.
    expect(count(html, 'src="/images/items/TI_Prism_')).toBe(icons.size + 1);
  });

  it('bandeau : recherche, type de stat, compteur des gemmes et prismes affichés', () => {
    expect(html).toContain('placeholder="Search"');
    expect(html).toContain('>Type<');
    expect(html).toContain(`>${Object.keys(getGems()).length + getAstralPrisms().prisms.length}<`);
  });
});

describe('fiches Chaos', () => {
  const detailHtml = (slug: string) =>
    renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(slug, 'en')!} labels={DETAIL_LABELS} />,
    );
  const cols = (html: string) =>
    [...html.matchAll(/data-rank-col="(\d+)"/g)].map((x) => Number(x[1]));
  const cells = (html: string) => count(html, 'data-rank="');

  it('Reactor : un tableau par bloc, colonnes E → SSS, une cellule par rang du pool', () => {
    const r = getChaosReactors().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = detailHtml(r.slug);
    expect(html).toContain('>3 at random<');
    expect(html).not.toContain('Line ');
    expect(count(html, '<table')).toBe(1);
    expect(cols(html)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    // En-têtes : les lettres du jeu, dans l'ordre, en couleur.
    const heads = [...html.matchAll(/data-rank-col="\d+"><span[^>]*>([A-Z]+)</g)].map((x) => x[1]);
    expect(heads).toEqual(['E', 'D', 'C', 'B', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS']);
    const rows = getEquipmentDetail(r.slug, 'en')!.chaos!.reactorLines![0].rows;
    expect(count(html, 'data-rank-row=')).toBe(rows.length);
    expect(cells(html)).toBe(rows.reduce((n, x) => n + x.ranks.length, 0));
    expect(html).toContain('>2%</td>');
    expect(html).toContain('>20%</td>');
    expect(html).not.toContain('Grade');
  });

  it('Reactor Epic : 5 colonnes, seulement les rangs qui existent (E → A), « 2 at random »', () => {
    const r = getChaosReactors().find((x) => x.grade === 'rare' && !x.fixed)!;
    const html = detailHtml(r.slug);
    expect(cols(html)).toEqual([10, 9, 8, 7, 6]);
    expect(html).toContain('>2 at random<');
  });

  it('Reactor à lignes fixes : UNE section « Fixed », pas de tableau, la lettre et la valeur', () => {
    const r = getChaosReactors().find((x) => x.slug === 'starter-reactor-ver-1-0')!;
    const html = detailHtml(r.slug);
    expect(count(html, '<table')).toBe(0);
    expect(count(html, '<section')).toBe(1);
    expect(count(html, '>Fixed<')).toBe(1);
    expect(count(html, 'data-rank-row=')).toBe(r.optionGroups.length);
    expect(cells(html)).toBe(r.optionGroups.length);
    expect(html).not.toContain('at random');
  });

  it('Module : un tableau, une ligne par effet, colonnes E → SSS', () => {
    const m = getChaosModules().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = detailHtml(m.slug);
    const effects = getEquipmentDetail(m.slug, 'en')!.chaos!.moduleEffects!;
    expect(count(html, '<table')).toBe(1);
    expect(cols(html)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(count(html, 'data-rank-row=')).toBe(effects.length);
    expect(cells(html)).toBe(effects.reduce((n, e) => n + e.ranks.length, 0));
    expect(html).not.toContain('Lv.');
    // Tête de ligne : le texte du jeu (max roll), pas la phrase avec plage.
    expect(html).not.toContain('→');
  });

  // `grade` des options : attend la promotion de `chaos-module.json` (17/12/2026).
  const epic = getChaosModules().find((x) => x.grade === 'rare' && !x.fixed)!;
  it.skipIf(!epic.options.every((o) => 'grade' in o))('Module Epic : 5 colonnes, E → A', () => {
    expect(cols(detailHtml(epic.slug))).toEqual([10, 9, 8, 7, 6]);
  });

  it('Module à effet fixe : pas de tableau', () => {
    const m = getChaosModules().find((x) => x.fixed)!;
    expect(count(detailHtml(m.slug), '<table')).toBe(0);
  });
});
