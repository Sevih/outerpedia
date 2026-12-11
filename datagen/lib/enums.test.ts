import { describe, expect, it } from 'vitest';
import { cetOfValue, slugEnum } from './enums';

describe('cetOfValue — CHARACTER_ELEMENT_TYPE du client', () => {
  it("suit l'ordre de l'enum (EARTH, WATER, FIRE, LIGHT, DARK)", () => {
    expect(['0', '1', '2', '3', '4'].map(cetOfValue)).toEqual([
      'CET_EARTH',
      'CET_WATER',
      'CET_FIRE',
      'CET_LIGHT',
      'CET_DARK',
    ]);
  });
  it('une cellule vide vaut 0 (le parseur omet les zéros) : CET_EARTH', () => {
    expect(cetOfValue(undefined)).toBe('CET_EARTH');
    expect(cetOfValue('')).toBe('CET_EARTH');
  });
  it("lève hors de l'enum", () => {
    expect(() => cetOfValue('5')).toThrow();
    expect(() => cetOfValue('-1')).toThrow();
    expect(() => cetOfValue('x')).toThrow();
  });
  it('slugEnum en fait un slug du site', () => {
    expect(slugEnum(cetOfValue('3'))).toBe('light');
  });
});
