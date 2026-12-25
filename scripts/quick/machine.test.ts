import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { machineHeader, machineOf, movedRefusal, stampPage } from './machine';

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

describe('stampPage — la page porte l’hôte qui la sert', () => {
  it('dans la vraie coquille, encodé ; marqueur perdu : une erreur', () => {
    const shell = readFileSync(resolve(import.meta.dirname, 'ui/index.html'), 'utf8');
    expect(stampPage(shell, 'pc "été"')).toContain(
      '<meta name="quick-host" content="pc%20%22%C3%A9t%C3%A9%22" />',
    );
    expect(() => stampPage('<html></html>', 'pc')).toThrow(/quick-host/);
  });
});

describe('movedRefusal — une page servie par l’autre poste', () => {
  const table = 'pc-bureau:Fixe,pc-sac:Portable';
  const post = (page: string | undefined, origin?: string) =>
    movedRefusal({ method: 'POST', page, origin }, 'pc-sac', table);

  it('refusée : les deux postes, rien d’enregistré, recharger', () => {
    const said = post('pc-bureau');
    expect(said).toContain('page ouverte sur Fixe, mais c’est Portable qui répond');
    expect(said).toMatch(/Rien n’a été enregistré.*recharge la page/);
    expect(post('%E0%A4%A')).toContain('%E0%A4%A');
  });

  it('même hôte : acceptée, quel que soit le libellé ; une lecture aussi', () => {
    expect(post('pc-sac')).toBeNull();
    expect(movedRefusal({ method: 'POST', page: 'a', origin: undefined }, 'a', '')).toBeNull();
    expect(
      movedRefusal({ method: 'GET', page: 'pc-bureau', origin: 'x' }, 'pc-sac', table),
    ).toBeNull();
  });

  it('un hôte à encoder se compare à ce que `stampPage` a posé', () => {
    const page = stampPage('<meta name="quick-host" content="" />', 'pc été').split('"')[3];
    expect(movedRefusal({ method: 'POST', page, origin: 'x' }, 'pc été', table)).toBeNull();
  });

  it('sans l’indication : une page est refusée, un script passe', () => {
    expect(post(undefined, 'http://localhost:4747')).toContain('ne dit pas quel poste');
    expect(post(undefined)).toBeNull();
  });
});
