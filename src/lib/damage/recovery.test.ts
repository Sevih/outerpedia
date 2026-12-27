/** Tests de la perte de PV d'un skill — cas dérivés de la spec § 14.5, calculés à la main. */
import { describe, expect, it } from 'vitest';

import { calcReverseHealValue } from './recovery';

describe('calcReverseHealValue', () => {
  const base = { value: 250, sourceStatValue: 40000, hp: 20000, shieldHP: 0 };

  it('stat-basé, non mitigé', () => {
    expect(calcReverseHealValue(base)).toBe(10000);
  });

  it('cappé par le plus petit BT 20', () => {
    expect(calcReverseHealValue({ ...base, capValue: 4000 })).toBe(4000);
    expect(calcReverseHealValue({ ...base, capValue: 15000 })).toBe(10000);
  });

  it('protection létale : laisse 1 (PV + shield) hors contenu létal', () => {
    expect(calcReverseHealValue({ ...base, hp: 8000, shieldHP: 1000 })).toBe(8999);
    expect(calcReverseHealValue({ ...base, hp: 8000, shieldHP: 1000, canKill: true })).toBe(10000);
    // strictement supérieur requis : HP+shield == v → protégé aussi
    expect(calcReverseHealValue({ ...base, hp: 10000 })).toBe(9999);
  });

  it('_ABLE_KILL (1.4.17) : ignore le cap BT 20 et tue sans protection létale', () => {
    expect(calcReverseHealValue({ ...base, capValue: 4000, ableKill: true })).toBe(10000);
    expect(calcReverseHealValue({ ...base, hp: 8000, shieldHP: 1000, ableKill: true })).toBe(10000);
    // Les types non létaux (16/17) restent cappés.
    expect(calcReverseHealValue({ ...base, capValue: 4000 })).toBe(4000);
  });

  it('garde INVINCIBLE : aucune perte de PV (§ 14.5)', () => {
    expect(calcReverseHealValue({ ...base, invincible: true })).toBe(0);
    expect(calcReverseHealValue({ ...base, invincible: true, canKill: true })).toBe(0);
  });
});
