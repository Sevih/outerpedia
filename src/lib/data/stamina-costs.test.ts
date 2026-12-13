/** Accesseurs de stamina-costs.json : lecture tolérante, `undefined` pour une entrée absente. */
import { describe, expect, it } from 'vitest';
import { specialRequestLimit } from './stamina-costs';

describe('specialRequestLimit', () => {
  it('lit la limite quotidienne du stage 13 des deux modes', () => {
    for (const mode of ['DM_RAID_1', 'DM_RAID_2']) {
      const l = specialRequestLimit(mode, 13);
      expect(l?.dailyLimit, mode).toBeGreaterThan(0);
      expect(l?.bosses, mode).toBeGreaterThan(0);
    }
  });

  it('rend undefined pour un mode ou un stage absent', () => {
    expect(specialRequestLimit('DM_RAID_9', 13)).toBeUndefined();
    expect(specialRequestLimit('DM_RAID_1', 99)).toBeUndefined();
  });
});
