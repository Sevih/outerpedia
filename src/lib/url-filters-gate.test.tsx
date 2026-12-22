// @vitest-environment happy-dom
/**
 * Masque des listes filtrées par l'URL (diagnostic perf du 17/12, point 6) :
 * le script pose l'attribut avant la peinture, le composant ne le retire
 * qu'une fois la grille filtrée dans le DOM.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { URL_FILTERS_ATTR, URL_FILTERS_SCRIPT } from '@/lib/url-filters-gate';
import { UrlFiltersScript } from '@/components/seo/UrlFiltersScript';
import { TierListBrowser, type TierListRow } from '@/components/tierlist/TierListBrowser';

vi.mock('next/navigation', () => ({ usePathname: () => '/tierlistpvp' }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const html = document.documentElement;
const runScript = (url: string) => {
  history.replaceState(null, '', url);
  new Function(URL_FILTERS_SCRIPT)();
};

afterEach(() => {
  html.removeAttribute(URL_FILTERS_ATTR);
  history.replaceState(null, '', '/');
});

describe('script du masque', () => {
  it('pose l’attribut quand l’URL porte un filtre', () => {
    runScript('/characters?z=abc');
    expect(html.hasAttribute(URL_FILTERS_ATTR)).toBe(true);
  });

  it('rien pour une URL sans filtre, un paramètre étranger ou une clé vide', () => {
    for (const url of ['/characters', '/tierlist?utm_source=discord', '/tierlist?q=']) {
      runScript(url);
      expect(html.hasAttribute(URL_FILTERS_ATTR), url).toBe(false);
    }
  });
});

describe('UrlFiltersScript', () => {
  it('servi, c’est un script exécutable', () => {
    // `window` absent, comme au rendu serveur.
    vi.stubGlobal('window', undefined);
    const served = UrlFiltersScript();
    vi.unstubAllGlobals();
    expect(served.props.type).toBe('text/javascript');
    expect(served.props.dangerouslySetInnerHTML.__html).toBe(URL_FILTERS_SCRIPT);
  });

  it('rendu par le navigateur, il est inerte et React n’avertit pas', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(<UrlFiltersScript />));
    expect(host.querySelector('script')!.type).toBe('text/plain');
    expect(error).not.toHaveBeenCalled();
    act(() => root.unmount());
    vi.restoreAllMocks();
  });
});

const row = (id: string, element: string): TierListRow => ({
  id,
  slug: id,
  name: `Hero ${id}`,
  searchNames: [id],
  element,
  class: 'striker',
  rarity: 3,
  tags: [],
  rank: 'S',
});

describe('TierListBrowser derrière le masque', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('retire l’attribut seulement quand la grille est déjà filtrée', async () => {
    runScript('/tierlistpvp?el=fire');
    const seen: string[] = [];
    const remove = html.removeAttribute.bind(html);
    vi.spyOn(html, 'removeAttribute').mockImplementation((name: string) => {
      if (name === URL_FILTERS_ATTR) seen.push(host.querySelector('.url-filtered')!.textContent!);
      remove(name);
    });
    await act(async () =>
      root.render(
        <TierListBrowser
          rows={[row('a1', 'fire'), row('b2', 'water')]}
          labels={{
            disclaimer: 'd',
            charactersCount: '{count} characters',
            bar: {
              searchPlaceholder: 's',
              clear: 'c',
              elements: 'e',
              classes: 'cl',
              rarity: 'r',
              filtersTitle: 'f',
              advanced: 'a',
              starAria: 'star',
            },
          }}
        />,
      ),
    );
    expect(html.hasAttribute(URL_FILTERS_ATTR)).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain('Hero a1');
    expect(seen[0]).not.toContain('Hero b2');
  });
});
