import LZString from 'lz-string';
import { describe, expect, it } from 'vitest';
import { decodeTeam, encodeTeam } from './team-share';

const known = (id: string) => /^\d+$/.test(id);
const z = (value: unknown) => `?z=${LZString.compressToEncodedURIComponent(JSON.stringify(value))}`;

describe('partage d’une équipe', () => {
  it('aller-retour : héros, ordre de chaîne et nom', () => {
    const team = ['2000001', null, '2000003', null];
    expect(decodeTeam(encodeTeam(team, [2, 0, 1, 3], 'Équipe 1'), known)).toEqual({
      team,
      order: [2, 0, 1, 3],
      name: 'Équipe 1',
    });
  });

  it('équipe vierge : rien dans l’adresse', () => {
    expect(encodeTeam([null, null, null, null], [0, 1, 2, 3], '')).toBe('');
    expect(decodeTeam('', known)).toBeNull();
  });

  it('les anciens liens `?t=` se lisent toujours', () => {
    expect(decodeTeam('?t=2000001,,2000003,&o=1023&n=Old', known)).toEqual({
      team: ['2000001', null, '2000003', null].map((id) => id || null),
      order: [1, 0, 2, 3],
      name: 'Old',
    });
  });

  it('lien abîmé, héros inconnu, ordre impossible : jamais d’erreur', () => {
    expect(decodeTeam('?z=%%%', known)).toBeNull();
    expect(decodeTeam(z('texte'), known)).toBeNull();
    expect(decodeTeam(z({ t: 'x', n: 3 }), known)).toEqual({});
    expect(decodeTeam(z({ t: ['inconnu', '2000002'], o: '0000' }), known)).toEqual({
      team: [null, '2000002', null, null],
    });
  });
});
