import { describe, expect, it } from 'vitest';
import { branchRefusal, fetchVerdict } from './commit-guard';

describe('branchRefusal', () => {
  it('main passe ; une autre branche est refusée, sauf --any-branch', () => {
    expect(branchRefusal('main', false)).toBeNull();
    expect(branchRefusal('quick/serie-2712a', false)).toContain('« quick/serie-2712a », pas main');
    expect(branchRefusal('HEAD', false)).toContain('--any-branch');
    expect(branchRefusal('quick/serie-2712a', true)).toBeNull();
  });
});

describe('fetchVerdict', () => {
  it('distingue une branche neuve d’un GitHub injoignable', () => {
    expect(fetchVerdict(true, '')).toBe('ok');
    expect(fetchVerdict(false, "fatal: couldn't find remote ref essai")).toBe('absent');
    expect(fetchVerdict(false, 'fatal: unable to access: Could not resolve host')).toBe(
      'unreachable',
    );
  });
});
