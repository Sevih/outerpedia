/** Lignes de `/characters` : la facette « Damage scaling » vient bien de `characterScaling` (R-121). */
import { describe, expect, it } from 'vitest';
import { characterScaling } from '@/lib/data/damage-scaling';
import { buildCharacterRows } from './rows';

describe('buildCharacterRows', () => {
  const rows = buildCharacterRows('en');

  it('porte au moins un héros HP et un héros DEF', () => {
    expect(rows.some((r) => r.scaling === 'hp')).toBe(true);
    expect(rows.some((r) => r.scaling === 'def')).toBe(true);
  });

  it('donne à chaque ligne la stat de characterScaling', () => {
    const gaps = rows.filter((r) => r.scaling !== characterScaling(r.id)).map((r) => r.id);
    expect(gaps).toEqual([]);
  });
});
