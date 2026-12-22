import { describe, expect, it, vi } from 'vitest';
import { whenUnlocked } from './git-retry';

const LOCKED = { ok: false, out: "fatal: Unable to create '.git/index.lock': File exists." };

describe('whenUnlocked', () => {
  it('réessaie tant que l’index est pris', () => {
    const run = vi.fn(() => ({ ok: true, out: 'fait' })).mockReturnValueOnce(LOCKED);
    expect(whenUnlocked(run, 3, 1)).toEqual({ ok: true, out: 'fait' });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('un verrou qui reste : l’échec remonte, borné', () => {
    const run = vi.fn(() => LOCKED);
    expect(whenUnlocked(run, 3, 1)).toBe(LOCKED);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('une autre erreur ne se réessaie pas', () => {
    const run = vi.fn(() => ({ ok: false, out: 'fatal: pathspec' }));
    whenUnlocked(run, 3, 1);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
