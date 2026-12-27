import { describe, expect, it } from 'vitest';

import { itemMainOptionValue, sumFactorsF32 } from './item';

describe('options d’équipement (§ 17.5, float32)', () => {
  it('sumFactorsF32 : somme séquentielle float32', () => {
    expect(sumFactorsF32([])).toBe(0);
    expect(sumFactorsF32([0.5, 0.5])).toBe(1);
    // 0.4 n’est pas représentable : la somme accumule l’erreur f32 réelle
    expect(sumFactorsF32([0.4, 0.4, 0.4])).toBe(1.2000000476837158);
  });

  it('option principale : value × (1+enchant+singularité) × (1+breakLimit), tronqué', () => {
    expect(itemMainOptionValue(100, 0)).toBe(100);
    expect(itemMainOptionValue(100, 1)).toBe(200);
    expect(itemMainOptionValue(100, 1, 0.25)).toBe(250);
    expect(itemMainOptionValue(100, 1, 0.25, 0.25)).toBe(281); // 2,25×100×1,25 = 281,25
    // facteur d’enchant réel (3 niveaux à 0.4) sur une main ATK 18
    expect(itemMainOptionValue(18, sumFactorsF32([0.4, 0.4, 0.4]))).toBe(39); // 39,6 → 39
  });
});
