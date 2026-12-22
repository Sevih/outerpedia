import { describe, expect, it } from 'vitest';
import { compareBuildId, compareVersion, majorPatch } from './version';

describe('compareVersion — versions à segments, comparées en nombres', () => {
  it('égalité, plus ancien, plus récent', () => {
    expect(compareVersion('1.11.702', '1.11.702')).toBe(0);
    expect(compareVersion('1.11.701', '1.11.702')).toBe(-1);
    expect(compareVersion('1.11.703', '1.11.702')).toBe(1);
  });

  it('segment par segment en NOMBRES : 1.11.10 > 1.11.9, 1.4.22 > 1.4.3', () => {
    expect(compareVersion('1.11.10', '1.11.9')).toBe(1);
    expect(compareVersion('1.4.3', '1.4.22')).toBe(-1);
    expect(compareVersion('2.0.0', '1.99.999')).toBe(1);
  });

  it('segments manquants = 0', () => {
    expect(compareVersion('1.4', '1.4.0')).toBe(0);
    expect(compareVersion('1.4', '1.4.1')).toBe(-1);
  });

  it('absente ou illisible → null, jamais « plus ancien »', () => {
    expect(compareVersion(null, '1.4.22')).toBeNull();
    expect(compareVersion('1.4.22', undefined)).toBeNull();
    expect(compareVersion('inconnue', '1.4.22')).toBeNull();
    expect(compareVersion('1.4.x', '1.4.22')).toBeNull();
    expect(compareVersion('', '1.4.22')).toBeNull();
  });
});

describe('compareBuildId — buildid Steam entier', () => {
  it('compare en nombres, pas en chaînes', () => {
    expect(compareBuildId('26798910', '26798910')).toBe(0);
    expect(compareBuildId('9999999', '26798910')).toBe(-1);
    expect(compareBuildId('26798911', '26798910')).toBe(1);
  });

  it('absent (install hors Steam) ou non numérique → null', () => {
    expect(compareBuildId(null, '26798910')).toBeNull();
    expect(compareBuildId('26798910', '')).toBeNull();
    expect(compareBuildId('abc', '26798910')).toBeNull();
  });
});

describe('majorPatch — un patch et ses hotfix', () => {
  it('regroupe par centaine du dernier segment', () => {
    expect(majorPatch('1.11.902')).toBe('1.11.9');
    expect(['1.11.401', '1.11.402', '1.11.406'].map(majorPatch)).toEqual(Array(3).fill('1.11.4'));
    expect(majorPatch('1.11.500')).not.toBe(majorPatch('1.11.406'));
    expect(majorPatch('1.12.902')).not.toBe(majorPatch('1.11.902'));
    expect(majorPatch('1.11.1002')).toBe('1.11.10');
  });

  it('version absente ou illisible → null', () => {
    for (const v of [undefined, null, '', '1.11', '1.11.x']) expect(majorPatch(v)).toBeNull();
  });
});
