import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readHashParam, writeHashParam } from '@/lib/url-hash';

/**
 * Le hash-comme-jeu-de-paramètres (`#version=x&team=1`) est le deep-link des
 * guides récurrents : une régression ici casse silencieusement les liens
 * partagés (paramètre perdu à l'écriture, décodage faux). Environnement node →
 * on stubbe le strict nécessaire de `window` : location.hash mutable,
 * replaceState qui l'écrit, dispatchEvent absorbé (l'événement de synchro
 * useUrlSlice est testé par ailleurs via les composants).
 */
const fakeWindow = {
  location: { hash: '', pathname: '/en/guides/adventure', search: '' },
  history: {
    // Un hash vide s'écrit par le chemin seul (sans `#`) : on le garde pour le vérifier.
    replaceState: (_state: unknown, _title: string, url: string) => {
      fakeWindow.lastUrl = url;
      fakeWindow.location.hash = url.startsWith('#') ? url : '';
    },
  },
  lastUrl: '',
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};
vi.stubGlobal('window', fakeWindow);

beforeEach(() => {
  fakeWindow.location.hash = '';
});

describe('readHashParam', () => {
  it('absent → null (hash vide comme paramètre manquant)', () => {
    expect(readHashParam('version')).toBeNull();
    fakeWindow.location.hash = '#version=jun2026';
    expect(readHashParam('team')).toBeNull();
  });

  it('un hash mal encodé se lit tel quel, sans jeter', () => {
    for (const hash of ['#version=100%', '#version=%E0%A4']) {
      fakeWindow.location.hash = hash;
      expect(readHashParam('version')).toBe(hash.slice('#version='.length));
    }
  });

  it('lit sa tranche parmi plusieurs paramètres', () => {
    fakeWindow.location.hash = '#version=jun2026&phase=p2&team=1';
    expect(readHashParam('version')).toBe('jun2026');
    expect(readHashParam('phase')).toBe('p2');
    expect(readHashParam('team')).toBe('1');
  });

  it('rétrocompatible : le hash mono-paramètre des anciens liens', () => {
    fakeWindow.location.hash = '#version=may2025';
    expect(readHashParam('version')).toBe('may2025');
  });

  it('segments malformés ignorés (pas de =, segment vide)', () => {
    fakeWindow.location.hash = '#scrollTo&&version=x';
    expect(readHashParam('scrollTo')).toBeNull();
    expect(readHashParam('version')).toBe('x');
  });

  it('décode les valeurs encodées (la valeur peut contenir & ou =)', () => {
    fakeWindow.location.hash = '#q=a%26b%3Dc';
    expect(readHashParam('q')).toBe('a&b=c');
  });
});

describe('writeHashParam', () => {
  it('écrit sur hash vide', () => {
    writeHashParam('version', 'jun2026');
    expect(readHashParam('version')).toBe('jun2026');
  });

  it('préserve les autres paramètres (le contrat central du module)', () => {
    fakeWindow.location.hash = '#version=jun2026&phase=p2';
    writeHashParam('team', '2');
    expect(readHashParam('version')).toBe('jun2026');
    expect(readHashParam('phase')).toBe('p2');
    expect(readHashParam('team')).toBe('2');
  });

  it('remplace la valeur existante sans dupliquer la clé', () => {
    fakeWindow.location.hash = '#team=1&phase=p2';
    writeHashParam('team', '3');
    expect(readHashParam('team')).toBe('3');
    expect((fakeWindow.location.hash.match(/team=/g) ?? []).length).toBe(1);
  });

  it('aller-retour : les caractères spéciaux survivent à l’encodage', () => {
    writeHashParam('q', 'a&b=c #é');
    expect(readHashParam('q')).toBe('a&b=c #é');
  });

  it('null retire le paramètre et garde les autres', () => {
    fakeWindow.location.hash = '#version=jun2026&tab=very-hard';
    writeHashParam('tab', null);
    expect(readHashParam('tab')).toBeNull();
    expect(readHashParam('version')).toBe('jun2026');
  });

  it('sans paramètre restant, l’URL perd son # (onglet par défaut : URL propre)', () => {
    fakeWindow.location.hash = '#tab=very-hard';
    writeHashParam('tab', null);
    expect(fakeWindow.lastUrl).toBe('/en/guides/adventure');
    expect(fakeWindow.location.hash).toBe('');
  });
});
