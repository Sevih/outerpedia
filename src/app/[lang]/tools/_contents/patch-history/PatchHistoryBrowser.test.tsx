// @vitest-environment happy-dom
/**
 * Texte des posts à la demande (diagnostic perf du 17/12, point 5) : la page
 * n'a que la liste ; un post ouvert (clic ou `#slug`) demande son texte, la
 * recherche demande celui de toute la langue une seule fois.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PatchHistoryBrowser,
  type PatchHistoryLabels,
  type PatchPost,
} from './PatchHistoryBrowser';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const POSTS: PatchPost[] = [
  { id: 1, date: '2026-12-01', slug: 'first', type: 'update', title: 'Patch one' },
  { id: 2, date: '2026-12-02', slug: 'second', type: 'notice', title: 'Maintenance' },
];
const CONTENTS: Record<string, string> = {
  '1': '<p>Body of one</p>',
  '2': '<p>Rare word kumquat</p><p>Fish&nbsp;&amp;&nbsp;chips</p>',
};

const archive = vi.hoisted(() => ({ down: false, wait: undefined as Promise<void> | undefined }));
vi.mock('@/lib/data/patch-legacy', () => ({
  loadLegacyPosts: async () => {
    await archive.wait;
    if (archive.down) throw new Error('réseau coupé');
    return [
      {
        id: 'l1',
        date: '2024-01-01',
        slug: 'archived',
        type: 'patchnotes',
        title: 'Archived one',
        content: '<p>Old</p>',
      },
    ];
  },
}));

const LABELS: PatchHistoryLabels = {
  eras: { major9: 'Major9', smilegate: 'Smilegate' },
  types: { update: 'Update', notice: 'Notice' },
  all: 'All',
  search: 'Search',
  loading: 'Loading…',
  retry: 'Try again',
  loadError: 'Loading failed.',
  noResults: 'No results',
  zhFallback: 'fallback',
  legacyEnOnly: 'en only',
};

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  fetchMock = vi.fn(async (url: string) => {
    const qs = new URL(url, 'https://x.test').searchParams;
    const id = qs.get('id');
    if (id === null) return Response.json({ contents: CONTENTS });
    if (!(id in CONTENTS)) return new Response('', { status: 404 });
    return Response.json({ content: CONTENTS[id] });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const render = async () => {
  await act(async () =>
    root.render(
      <PatchHistoryBrowser
        posts={POSTS}
        postsLang="jp"
        labels={LABELS}
        fallbackToEn={false}
        isEn={false}
      />,
    ),
  );
};
const row = (title: string) =>
  [...host.querySelectorAll('article button')].find((b) => b.textContent?.includes(title))!;
const titles = () => [...host.querySelectorAll('article button')].map((b) => b.textContent ?? '');
const urls = () => fetchMock.mock.calls.map(([u]) => String(u));

describe('PatchHistoryBrowser — texte à la demande', () => {
  // Ces deux-là en premier : l'archive reçue reste en mémoire du module pour les tests suivants.
  it.each(['Major9', 'Smilegate'])(
    'archive redemandée après un échec, en passant par %s : « Loading… », pas « Try again » (R-424)',
    async (via) => {
      const click = (label: string) =>
        act(async () =>
          [...host.querySelectorAll('button')].find((b) => b.textContent === label)!.click(),
        );
      archive.down = true;
      history.replaceState(null, '', '/patch-history?era=smilegate');
      await render();
      expect(host.textContent).toContain('Try again');
      let settle = () => {};
      archive.wait = new Promise<void>((r) => (settle = r));
      await click(via);
      await click('Smilegate');
      expect(host.textContent).toContain('Loading…');
      expect(host.textContent).not.toContain('Try again');
      // Second échec : le bouton revient.
      await act(async () => settle());
      archive.wait = undefined;
      expect(host.textContent).toContain('Try again');
      expect(host.textContent).not.toContain('Loading…');
    },
  );

  it('archive Smilegate en échec : un bouton pour réessayer, pas « Loading… » sans fin', async () => {
    archive.down = true;
    history.replaceState(null, '', '/patch-history?era=smilegate');
    await render();
    expect(host.textContent).not.toContain('Loading…');
    const retry = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!;
    archive.down = false;
    await act(async () => retry.click());
    expect(titles().some((t) => t.includes('Archived one'))).toBe(true);
    expect(host.textContent).not.toContain('Try again');
  });

  it('rien de demandé au chargement ; un post ouvert demande son seul texte', async () => {
    await render();
    expect(urls()).toEqual([]);
    await act(async () => (row('Patch one') as HTMLElement).click());
    expect(urls()).toEqual(['/api/patch-notes?lang=jp&id=1']);
    expect(host.textContent).toContain('Body of one');
  });

  it('un lien ?era=smilegate charge l’archive, sans « Loading… » sans fin', async () => {
    history.replaceState(null, '', '/patch-history?era=smilegate');
    await render();
    expect(host.textContent).not.toContain('Loading…');
    expect(titles().some((t) => t.includes('Archived one'))).toBe(true);
  });

  it('un lien #slug ouvre le post et en demande le texte', async () => {
    history.replaceState(null, '', '/patch-history#second');
    await render();
    expect(urls()).toEqual(['/api/patch-notes?lang=jp&id=2']);
    expect(host.textContent).toContain('Rare word kumquat');
  });

  it('la recherche trouve dans le texte une fois la langue reçue, demandée une fois', async () => {
    await render();
    const input = host.querySelector('input')!;
    const type = async (v: string) =>
      act(async () => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        set.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('kumquat');
    expect(titles().some((t) => t.includes('Maintenance'))).toBe(true);
    expect(titles().some((t) => t.includes('Patch one'))).toBe(false);
    await type('kumqua');
    expect(urls()).toEqual(['/api/patch-notes?lang=jp']);
  });

  it('texte de la langue en échec : pas de « Loading… » sans fin, redemandé à la frappe suivante (R-290)', async () => {
    let fail = true;
    const ok = fetchMock.getMockImplementation() as (url: string) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string) =>
      fail ? new Response('', { status: 502 }) : ok(url),
    );
    await render();
    const input = host.querySelector('input')!;
    const type = async (v: string) =>
      act(async () => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        set.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('kumq');
    expect(urls()).toEqual(['/api/patch-notes?lang=jp']);
    expect(host.textContent).not.toContain('Loading…');
    expect(titles().some((t) => t.includes('Maintenance'))).toBe(false);
    fail = false;
    await type('kumquat');
    expect(urls()).toEqual(['/api/patch-notes?lang=jp', '/api/patch-notes?lang=jp']);
    expect(titles().some((t) => t.includes('Maintenance'))).toBe(true);
    await type('kumqua');
    expect(urls()).toHaveLength(2);
  });

  it('un lien #slug garde le filtre de type s’il laisse voir le post, sinon le retire', async () => {
    history.replaceState(null, '', '/patch-history?type=notice#second');
    await render();
    expect(titles()).toHaveLength(1);
    expect(row('Maintenance').getAttribute('aria-expanded')).toBe('true');
  });

  it('un filtre qui cacherait le post du lien tombe', async () => {
    history.replaceState(null, '', '/patch-history?type=update#second');
    await render();
    expect(titles()).toHaveLength(2);
    expect(row('Maintenance').getAttribute('aria-expanded')).toBe('true');
  });

  it('la recherche lit les entités HTML, et dit quand rien ne correspond', async () => {
    await render();
    const input = host.querySelector('input')!;
    const type = async (v: string) =>
      act(async () => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        set.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('fish & chips');
    expect(titles()).toHaveLength(1);
    await type('zzz');
    expect(host.textContent).toContain('No results');
  });

  it('un texte introuvable : le dire et proposer de réessayer, pas « Loading… » sans fin', async () => {
    const lone: PatchPost = {
      id: 9,
      date: '2026-12-03',
      slug: 'gone',
      type: 'update',
      title: 'Gone',
    };
    await act(async () =>
      root.render(
        <PatchHistoryBrowser
          posts={[lone]}
          postsLang="en"
          labels={LABELS}
          fallbackToEn={false}
          isEn
        />,
      ),
    );
    await act(async () => (row('Gone') as HTMLElement).click());
    const body = host.querySelector('article > div')!;
    expect(body.textContent).toContain('Loading failed.');
    const before = urls().length;
    await act(async () => body.querySelector('button')!.click());
    expect(urls()).toHaveLength(before + 1);
  });
});
