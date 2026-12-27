import { describe, expect, it } from 'vitest';
import { alignLines } from './ui/block-items.mjs';

type T = Record<string, string>;
const abc = (): T[] => ['A', 'B', 'C'].map((en) => ({ en, fr: `${en}-fr` }));
const show = (list: T[]) => list.map((t) => [t.en, t.fr ?? null]);

describe('alignLines', () => {
  it('une ligne insérée, au début, au milieu, à la fin : les autres gardent leurs traductions', () => {
    const at = (lines: string[]) => {
      const list = abc();
      alignLines(list, lines, 'en');
      return show(list);
    };
    expect(at(['NEW', 'A', 'B', 'C'])).toEqual([['NEW', null], ['A', 'A-fr'], ['B', 'B-fr'], ['C', 'C-fr']]); // prettier-ignore
    expect(at(['A', 'NEW', 'B', 'C'])).toEqual([['A', 'A-fr'], ['NEW', null], ['B', 'B-fr'], ['C', 'C-fr']]); // prettier-ignore
    expect(at(['A', 'B', 'C', 'NEW'])).toEqual([['A', 'A-fr'], ['B', 'B-fr'], ['C', 'C-fr'], ['NEW', null]]); // prettier-ignore
  });

  it('tapée lettre à lettre après Entrée : pareil', () => {
    const list = abc();
    for (const line of ['', 'N', 'NE', 'NEW']) alignLines(list, ['A', line, 'B', 'C'], 'en');
    expect(show(list)).toEqual([['A', 'A-fr'], ['NEW', null], ['B', 'B-fr'], ['C', 'C-fr']]); // prettier-ignore
  });

  it('une ligne retouchée garde son entrée (à retraduire) ; une ligne effacée emporte la sienne', () => {
    const list = abc();
    const b = list[1];
    alignLines(list, ['A', 'B2', 'C'], 'en');
    expect(list[1]).toBe(b);
    expect(show(list)[1]).toEqual(['B2', 'B-fr']);
    alignLines(list, ['A', 'C'], 'en');
    expect(show(list)).toEqual([['A', 'A-fr'], ['C', 'C-fr']]); // prettier-ignore
  });

  it('coupée puis recollée ailleurs, ou annulée : elle retrouve ses traductions', () => {
    const list = abc();
    alignLines(list, ['B', 'C'], 'en');
    alignLines(list, ['B', 'C', 'A'], 'en');
    expect(show(list)).toEqual([['B', 'B-fr'], ['C', 'C-fr'], ['A', 'A-fr']]); // prettier-ignore
  });

  it('deux lignes jointes puis séparées : rien n’est perdu', () => {
    const list = abc();
    alignLines(list, ['AB', 'C'], 'en');
    alignLines(list, ['A', 'B', 'C'], 'en');
    expect(show(list)).toEqual([['A', 'A-fr'], ['B', 'B-fr'], ['C', 'C-fr']]); // prettier-ignore
  });

  it('un bloc remplacé d’un collage : chaque ligne connue est reprise', () => {
    const list = abc();
    alignLines(list, ['C', 'X', 'A'], 'en');
    expect(show(list)).toEqual([['C', 'C-fr'], ['X', 'B-fr'], ['A', 'A-fr']]); // prettier-ignore
  });
});
