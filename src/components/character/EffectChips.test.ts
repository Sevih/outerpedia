import { describe, expect, it } from 'vitest';
import { isChipLocked, isDebuffEffect, mergeChipSource } from './EffectChips';

// La divergence historique : l'affichage traitait `neutral`/`cc` en debuff
// (`category !== 'buff'`) tandis que la clé de dédup les traitait en buff
// (`category === 'debuff'`) — deux chips de couleurs opposées pouvaient donc
// fusionner. Ce test grave la règle unique que les deux usages partagent.
describe('isDebuffEffect', () => {
  it('un statut nommé fait foi, quelle que soit la catégorie', () => {
    expect(isDebuffEffect('buff', true)).toBe(true);
    expect(isDebuffEffect('debuff', false)).toBe(false);
    expect(isDebuffEffect('neutral', false)).toBe(false);
  });

  it("à défaut de statut, seul `buff` n'est pas un debuff", () => {
    expect(isDebuffEffect('buff')).toBe(false);
    expect(isDebuffEffect('debuff')).toBe(true);
    expect(isDebuffEffect('neutral')).toBe(true);
    expect(isDebuffEffect('cc')).toBe(true);
  });
});

describe('mergeChipSource', () => {
  it('même nature : le niveau le plus bas', () => {
    expect(mergeChipSource({ kind: 'burst', level: 3 }, { kind: 'burst', level: 1 })).toEqual({
      kind: 'burst',
      level: 1,
    });
  });

  it('natures différentes : la moins exigeante devient la source, les autres en `also`', () => {
    expect(mergeChipSource({ kind: 'transcend', level: 3 }, { kind: 'ee', level: 10 })).toEqual({
      kind: 'ee',
      level: 10,
      also: [{ kind: 'transcend', level: 3 }],
    });
  });
});

describe('isChipLocked', () => {
  const gate = { skillLevel: 2, burst2: true, burst3: false };
  it('transcendance : verrouillée tant que le passif n’a pas ce niveau', () => {
    expect(isChipLocked({ kind: 'transcend', level: 3 }, gate)).toBe(true);
    expect(isChipLocked({ kind: 'transcend', level: 2 }, gate)).toBe(false);
  });

  it('burst : 2 et 3 suivent les colonnes de la table, 1 jamais ; EE jamais', () => {
    expect(isChipLocked({ kind: 'burst', level: 3 }, gate)).toBe(true);
    expect(isChipLocked({ kind: 'burst', level: 2 }, gate)).toBe(false);
    expect(isChipLocked({ kind: 'burst', level: 1 }, { ...gate, burst2: false })).toBe(false);
    expect(isChipLocked({ kind: 'ee', level: 10 }, gate)).toBe(false);
  });

  it('une autre source déverrouillée suffit ; sans palier, rien n’est atténué', () => {
    expect(isChipLocked({ kind: 'burst', level: 3, also: [{ kind: 'ee', level: 1 }] }, gate)).toBe(
      false,
    );
    expect(isChipLocked({ kind: 'transcend', level: 4 })).toBe(false);
  });
});
