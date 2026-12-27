/** Le message que lit la personne qui lance le patch quand le jeu ajoute une valeur. */
import { describe, expect, it } from 'vitest';
import { issuesMessage } from './validate';

describe('issuesMessage', () => {
  it('rien d’inconnu : pas de message', () => {
    expect(issuesMessage('héros', [])).toBeUndefined();
  });

  it('nomme chaque valeur, dit quoi faire, et abrège une longue liste', () => {
    const issues = Array.from({ length: 12 }, (_, i) => ({ path: `h${i}`, message: 'inconnu' }));
    const text = issuesMessage('héros', issues)!;
    expect(text).toContain('héros : 12 valeur(s)');
    expect(text).toContain('h0 : inconnu');
    expect(text).toContain('et 2 autre(s)');
    expect(text).toContain('À faire');
  });
});
