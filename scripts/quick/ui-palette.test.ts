/** « Aller à… » et la recherche « { » : ce qui sort, et dans quel ordre. */
import { describe, expect, it } from 'vitest';
import { findEntries } from './ui/palette.mjs';
import { matchAny, openBrace } from './ui/tag-bar.mjs';

describe('findEntries — « Aller à… »', () => {
  const ENTRIES = [
    { to: 'character/1', label: 'Demiurge Stella', kind: 'héros', words: ['ds'] },
    { to: 'character/2', label: 'Stella', kind: 'héros' },
    { to: 'events', label: 'Événements', kind: 'écran' },
  ];
  const found = (q: string) => findEntries(ENTRIES, q).map((e) => e.to);

  it('le début du nom d’abord, sans accents, et par alias', () => {
    expect(found('stella')).toEqual(['character/2', 'character/1']);
    expect(found('evenements')).toEqual(['events']);
    expect(found('ds')).toEqual(['character/1']);
    expect(found('zzz')).toEqual([]);
  });
});

describe('matchAny, openBrace — « { » puis un nom', () => {
  const refs = {
    effectBuff: [{ value: 'BT_STAT|ST_ATK', label: 'Attack Up' }],
    effectDebuff: [{ value: 'BT_STAT|ST_ATK', label: 'Reduced Attack' }],
    character: [
      { value: 'Tamara', label: 'Tamara' },
      { value: 'Attila', label: 'Attila', disabled: true as const },
    ],
  };

  it('traverse les types, le début du nom d’abord ; une ref absente du patch n’y est pas', () => {
    expect(matchAny(refs, 'att').map((o) => o.type)).toEqual(['B', 'D']);
    expect(matchAny(refs, '')).toEqual([]);
  });

  it('un héros est suivi de ses skills', () => {
    expect(matchAny(refs, 'tam').map((o) => [o.type, o.slot])).toEqual([
      ['P', ''],
      ['SK', 'S1'],
      ['SK', 'S2'],
      ['SK', 'S3'],
      ['SK', 'Passive'],
      ['SK', 'Chain'],
    ]);
  });

  it('l’accolade en cours, l’accolade fermante comprise ; pas un tag déjà typé', () => {
    expect(openBrace('Use {tam', 8)).toEqual({ query: 'tam', start: 4, end: 8 });
    expect(openBrace('Use {tam} now', 8)).toEqual({ query: 'tam', start: 4, end: 9 });
    expect(openBrace('Use {P/Tam', 10)).toBeNull();
    expect(openBrace('a {B/x} b', 9)).toBeNull();
    expect(openBrace('{a\nb', 4)).toBeNull();
  });
});
