/** Onglets dérivés de `/wallpapers` : « New » copie, « Archivés » déplace. */
import { describe, expect, it } from 'vitest';
import { wallpaperTabs } from './tabs';

const w = (f: string, extra: object = {}) => ({ f, w: 1, h: 1, ...extra });
const source = {
  Banner: [w('B1'), w('B2', { since: '1.11.801' }), w('B3', { since: '1.11.902' })],
  Cutin: [
    w('C1', { since: '1.11.903' }),
    w('C2', { since: '1.11.902', retired: true }),
    w('C1@1', { retired: true }),
  ],
};
const order = ['Cutin', 'Banner'];
const shape = (version: string) =>
  Object.fromEntries(
    wallpaperTabs(source, order, version).map((t) => [t.key, t.items.map((i) => i.f)]),
  );

describe('wallpaperTabs', () => {
  it('New : le patch majeur et ses hotfix seulement, sans retirer de la catégorie', () => {
    expect(shape('1.11.903')).toEqual({
      New: ['C1', 'B3'],
      Cutin: ['C1'],
      Banner: ['B1', 'B2', 'B3'],
      Archived: ['C2', 'C1@1'],
    });
  });

  it('New en premier, Archivés en dernier, et l’origine gardée pour les URL', () => {
    const tabs = wallpaperTabs(source, order, '1.11.902');
    expect(tabs.map((t) => t.key)).toEqual(['New', 'Cutin', 'Banner', 'Archived']);
    expect(tabs[0].items.map((i) => i.cat)).toEqual(['Cutin', 'Banner']);
  });

  it('patch majeur sans nouveauté, ou version illisible : pas d’onglet New', () => {
    expect(shape('1.12.001')).not.toHaveProperty('New');
    expect(shape('')).not.toHaveProperty('New');
  });
});
