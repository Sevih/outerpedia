/**
 * Filtre « Damage scaling » de la liste des héros : il lit `attackStat`
 * (mécanique du jeu) de damage-scaling.json. Le test de concordance avec
 * l'ancienne lecture des textes EN du kit est retiré avec ce champ de
 * characters-list.json (R-122, 13/12).
 */
import { describe, expect, it } from 'vitest';
import { getCharacterListItems } from './characters';
import { characterScaling, getDamageScaling } from './damage-scaling';

describe('characterScaling', () => {
  const items = getCharacterListItems();

  it('a des héros HP et DEF (le fichier est bien lu)', () => {
    expect(items.some((c) => characterScaling(c.id) === 'hp')).toBe(true);
    expect(items.some((c) => characterScaling(c.id) === 'def')).toBe(true);
  });

  it("ne porte que des stats connues du filtre (une autre retomberait sur l'ATK)", () => {
    const unknown = Object.entries(getDamageScaling())
      .filter(([, v]) => v.attackStat && !['hp', 'def'].includes(v.attackStat))
      .map(([id, v]) => `${id}: ${v.attackStat}`);
    expect(unknown).toEqual([]);
  });

  it("met l'ATK par défaut à un id absent", () => {
    expect(characterScaling('0')).toBe('atk');
  });
});
