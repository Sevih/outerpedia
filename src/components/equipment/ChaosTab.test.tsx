// @vitest-environment happy-dom
/**
 * Rendu des onglets Chaos et gemmes de /equipment et des fiches Chaos (B80) sur
 * la donnée réelle : chaque Reactor, chaque Module, chaque gemme et chaque prisme
 * apparaît, les prismes dans l'onglet gemmes seulement.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChaosTab, GemsTab, type BrowserLabels } from './EquipmentBrowser';
import { ChaosDetail, type ChaosDetailLabels } from './ChaosDetail';
import { getChaosTabView, getEquipmentDetail, getGemsTabView } from '@/lib/data/equipment-detail';
import { getGems } from '@/lib/data/gems';
import { getAstralPrisms, getChaosModules, getChaosReactors } from '@/lib/data/equipment-chaos';

const LABELS = {
  class: 'Class',
  options: { element: {}, class: {} },
  chaos: {
    reactor: 'Chaos Reactor',
    module: 'Chaos Module',
    random: 'Random',
    lv: 'Lv.',
  },
  gems: { gems: 'Gems', prisms: 'Astral Prisms', stage: 'Stage {n}' },
} as unknown as BrowserLabels;

const DETAIL_LABELS: ChaosDetailLabels = {
  kind: 'Chaos Reactor',
  line: 'Line {n}',
  fixed: 'Fixed',
  random: 'Random',
  element: 'Element',
  grade: 'Grade',
  range: 'min → max',
  lv: 'Lv.',
};

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('onglet Chaos', () => {
  const html = renderToStaticMarkup(<ChaosTab data={getChaosTabView('en')} labels={LABELS} />);

  it('rend une carte par Reactor et par Module, aucun prisme', () => {
    for (const x of [...getChaosReactors(), ...getChaosModules()])
      expect(count(html, `href="/equipment/${x.slug}"`)).toBe(1);
    expect(count(html, 'data-prism=')).toBe(0);
  });

  it('les tuiles pointent vers images/items (icônes du jeu)', () => {
    expect(html).toContain('/images/items/TI_Reactor_Attack.webp');
  });
});

describe('onglet gemmes', () => {
  const html = renderToStaticMarkup(
    <GemsTab data={getGemsTabView('en', (c) => c)} labels={LABELS} />,
  );

  it('rend une cellule par gemme puis une par prisme, gemmes en premier', () => {
    expect(count(html, 'data-gem=')).toBe(Object.keys(getGems()).length);
    expect(count(html, 'data-prism=')).toBe(getAstralPrisms().prisms.length);
    expect(html.indexOf('data-gem=')).toBeLessThan(html.indexOf('data-prism='));
    expect(html).toContain('/images/items/TI_GEM_ATK_1.webp');
    expect(html).toContain('Stage 6');
  });
});

describe('fiches Chaos', () => {
  it('Reactor : bloc de lignes tirées avec plage de rangs et de valeurs', () => {
    const r = getChaosReactors().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(r.slug, 'en')!} labels={DETAIL_LABELS} />,
    );
    expect(html).toContain('Line 1, Line 2, Line 3 · Random');
    expect(html).toContain('2% → 20%');
  });

  it('Module : valeur à chaque niveau', () => {
    const m = getChaosModules().find((x) => x.grade === 'unique' && !x.fixed)!;
    const html = renderToStaticMarkup(
      <ChaosDetail model={getEquipmentDetail(m.slug, 'en')!} labels={DETAIL_LABELS} />,
    );
    const effects = getEquipmentDetail(m.slug, 'en')!.chaos!.moduleEffects!;
    const levels = effects.reduce((n, e) => n + e.levels.length, 0);
    expect(html.match(/Lv\.(<!-- -->)?\d+/g)).toHaveLength(levels);
  });
});
