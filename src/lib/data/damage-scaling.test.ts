/**
 * Filtre « Damage scaling » de la liste des héros : il lit `attackStat`
 * (mécanique du jeu) et doit rendre les mêmes héros que l'ancienne lecture des
 * textes EN du kit (`damageScaling` de characters-list.json), sur les données
 * promues. Un écart nomme le perso et les deux valeurs.
 *
 * Test d'ALARME, pas de vérité : un écart demande de regarder les deux
 * lectures (kit rédigé autrement, mécanique nouvelle), pas de corriger
 * `attackStat` pour le faire taire. Le test de concordance disparaît quand
 * datagen retire `damageScaling` de characters-list.json.
 */
import { describe, expect, it } from 'vitest';
import { getCharacterListItems } from './characters';
import { characterScaling, getDamageScaling } from './damage-scaling';

describe('characterScaling', () => {
  const items = getCharacterListItems();

  it('rend la même stat que les textes du kit pour chaque héros de la liste', () => {
    const gaps = items
      .map((c) => ({ id: c.id, texts: c.damageScaling ?? 'atk', stat: characterScaling(c.id) }))
      .filter((g) => g.texts !== g.stat);
    expect(gaps).toEqual([]);
  });

  it('retient les mêmes héros pour chaque pilule du filtre', () => {
    for (const s of ['atk', 'hp', 'def'] as const) {
      const before = items.filter((c) => (c.damageScaling ?? 'atk') === s).map((c) => c.id);
      const after = items.filter((c) => characterScaling(c.id) === s).map((c) => c.id);
      expect(after, s).toEqual(before);
    }
  });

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
