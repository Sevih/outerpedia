/** Une famille d'éveil jamais relue ne passe pas pour un Quirk. */
import { describe, expect, it } from 'vitest';
import { assertAwakeningTypes } from './growth';

describe('assertAwakeningTypes', () => {
  it('laisse passer les familles connues, lève sur une neuve en la nommant', () => {
    expect(() => assertAwakeningTypes(['ELEMENTAL', 'JOB', 'PVE'])).not.toThrow();
    expect(() => assertAwakeningTypes(['JOB', 'NEW_FAMILY'])).toThrow(/NEW_FAMILY/);
  });
});
