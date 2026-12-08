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
  line: 'Line {n}',
  fixed: 'Fixed',
  random: 'Random',
};

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('onglet Chaos', () => {
  const html = renderToStaticMarkup(
    <GearTab rows={getChaosTabView('en', { random: 'Random' })} labels={LABELS} />,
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

  it('Reactors : chaque option tirée avec sa plage, éléments pour les options élémentaires', () => {
    expect(html).toContain('ATK% 2% → 20%');
    expect(html).toContain('DMG UP% 4% → 40%');
    expect(html).toContain('/images/ui/elem/');
  });

  it('Modules : rangs de tirage du plus faible au plus fort, jamais « Lv. »', () => {
    expect(html).not.toContain('Lv.');
    // Lettres du jeu en couleur : « E → SSS ».
    expect(html).toMatch(/>E<\/span>(<!-- -->)? → (<!-- -->)?<span[^>]*>SSS</);
    expect(html).not.toContain('Grade');
    expect(html).toContain('5% → 50%');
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

  it('bandeau : recherche, type de stat, compteur des gemmes et prismes affichés', () => {
    expect(html).toContain('placeholder="Search"');
    expect(html).toContain('>Type<');
    expect(html).toContain(`>${Object.keys(getGems()).length + getAstralPrisms().prisms.length}<`);
  });
});

describe('fiches Chaos', () => {
  it('Reactor : bloc de lignes tirées, chips de rang par option', () => {
    const r = getChaosReactors().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(r.slug, 'en')!} labels={DETAIL_LABELS} />,
    );
    expect(html).toContain('Line 1, Line 2, Line 3 · Random');
    // Chips de rang, du plus faible au plus fort, mêmes composants que le Module.
    const rows = getEquipmentDetail(r.slug, 'en')!.chaos!.reactorLines![0].rows;
    expect(count(html, 'data-reactor-option=')).toBe(rows.length);
    const seen = [...html.matchAll(/data-rank="(\d+)"/g)].map((x) => Number(x[1]));
    expect(seen).toHaveLength(rows.reduce((n, x) => n + x.ranks.length, 0));
    expect(seen.slice(0, 10)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(html).toMatch(/>E<\/span><\/span><span[^>]*>2%</);
    expect(html).toMatch(/>SSS<\/span><\/span><span[^>]*>20%</);
    expect(html).not.toContain('Grade');
  });

  it('Reactor Epic : seulement les rangs qui existent (10 → 6)', () => {
    const r = getChaosReactors().find((x) => x.grade === 'rare' && !x.fixed)!;
    const html = renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(r.slug, 'en')!} labels={DETAIL_LABELS} />,
    );
    const seen = new Set([...html.matchAll(/data-rank="(\d+)"/g)].map((x) => Number(x[1])));
    expect([...seen].sort((a, b) => b - a)).toEqual([10, 9, 8, 7, 6]);
  });

  it('Module : un chip par rang, du plus faible (10) au plus fort (1)', () => {
    const m = getChaosModules().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(m.slug, 'en')!} labels={DETAIL_LABELS} />,
    );
    const effects = getEquipmentDetail(m.slug, 'en')!.chaos!.moduleEffects!;
    const ranks = effects.reduce((n, e) => n + e.ranks.length, 0);
    const seen = [...html.matchAll(/data-rank="(\d+)"/g)].map((x) => Number(x[1]));
    expect(seen).toHaveLength(ranks);
    expect(seen.slice(0, 10)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(html).not.toContain('Lv.');
  });
});
