// @vitest-environment happy-dom
/** Rangées Chaos de la reco : Réacteur (tuile + ordre des lignes) et Module (tuile + effets). */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  GearRecoSection,
  ReactorPrio,
  type GearBuildView,
  type GearRecoLabels,
} from './GearRecoSection';

const LABELS: GearRecoLabels = {
  weapon: 'Weapon',
  amulet: 'Accessory',
  talisman: 'Talisman',
  set: 'Armor Set',
  substatPrio: 'Substats',
  setEffects: 'Set Effects',
  note: 'Notes',
  piece2: '2-Set',
  piece4: '4-Set',
  source: 'Source',
  reactor: 'Chaos Reactor',
  module: 'Chaos Module',
  reactorElem: 'The line of the target element',
};
const base: GearBuildView = {
  name: 'DPS',
  weapons: [],
  amulets: [],
  talismans: [],
  sets: [],
  setEffects: [],
};
const html = (b: GearBuildView) =>
  renderToStaticMarkup(<GearRecoSection builds={[b]} labels={LABELS} />);

describe('GearRecoSection — pièces Chaos', () => {
  it('un build sans pièce Chaos ne montre aucune rangée Chaos', () => {
    const out = html({ ...base, weapons: [{ id: '1', name: 'Sword', icon: 'x' }] });
    expect(out).not.toContain('Chaos Reactor');
    expect(out).not.toContain('Chaos Module');
  });

  it('Réacteur : tuile sous images/items et lien vers sa fiche, lignes dans l’ordre', () => {
    const out = html({
      ...base,
      reactor: {
        item: {
          id: '300000',
          name: 'Chaos Reactor',
          icon: 'TI_Reactor_Attack',
          iconSrc: '/images/items/TI_Reactor_Attack.webp',
          grade: 'unique',
          slug: 'chaos-reactor-legendary',
        },
        prio: 'ELEM DMG UP%>ATK%=CHD',
      },
    });
    expect(out).toContain('Chaos Reactor');
    expect(out).toContain('/images/items/TI_Reactor_Attack.webp');
    expect(out).toContain('/equipment/chaos-reactor-legendary');
    const order = ['DMG UP%', 'ATK%', 'CHD'].map((k) => out.indexOf(k));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('ligne élémentaire : la stat sans « ELEM » et les cinq éléments', () => {
    const out = renderToStaticMarkup(<ReactorPrio prio="ELEM DMG UP%>ATK%" />);
    expect(out).not.toContain('ELEM');
    expect(out.match(/<img[^>]*IG_Turn_Element_/g)?.length).toBe(5);
    // Icône de la ligne lue dans REACTOR_LINES (ELEM n'est pas une clé de STAT_ICON).
    expect(out).toMatch(/<img[^>]*CM_Stat_Icon_DMG_INCREASE/);
    expect(out).toMatch(/<img[^>]*CM_Stat_Icon_ATK/);
  });

  it('Module : effets numérotés dans l’ordre curé, inconnu signalé', () => {
    const out = html({
      ...base,
      module: {
        effects: [
          { effect: 'A', icon: 'TI_Icon_UO_Accessary_06', desc: 'First effect' },
          { effect: 'B', desc: 'UO_NOPE', unresolved: true },
        ],
      },
    });
    expect(out).toContain('Chaos Module');
    expect(out.indexOf('First effect')).toBeLessThan(out.indexOf('UO_NOPE'));
    expect(out).toContain('1.');
    expect(out).toContain('text-red-400');
  });
});
