import { describe, expect, it } from 'vitest';
import { machineHeader, machineOf } from './machine';

describe('machineOf — le poste qui sert', () => {
  const table = ' pc-bureau:Fixe , pc-sac : Portable';

  it('la même table donne à chaque poste son libellé et son rang', () => {
    expect(machineOf('PC-Bureau', table)).toEqual({ name: 'Fixe', host: 'PC-Bureau', rank: 0 });
    expect(machineOf('pc-sac', table)).toEqual({ name: 'Portable', host: 'pc-sac', rank: 1 });
  });

  it('hôte inconnu, table absente ou mal écrite : le nom d’hôte brut', () => {
    for (const raw of [table, undefined, '', 'autre', 'autre:', ':Fixe'])
      expect(machineOf('autre', raw)).toEqual({ name: 'autre', host: 'autre', rank: null });
  });

  it('l’en-tête reste en ASCII et se relit', () => {
    const machine = { name: 'Été', host: 'h', rank: 0 };
    const value = machineHeader(machine);
    expect(value).toMatch(/^[\x21-\x7e]+$/);
    expect(JSON.parse(decodeURIComponent(value))).toEqual(machine);
  });
});
