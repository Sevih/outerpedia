// @vitest-environment happy-dom
/** Palette de recherche : attente, panne et « aucun résultat » distincts ; clavier annoncé. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SearchEntry } from '@/lib/search-index';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STRINGS = {
  placeholder: 'Search',
  noResults: 'No results',
  loading: 'Loading…',
  loadError: 'Loading failed.',
  retry: 'Try again',
  pages: 'Pages',
  characters: 'Characters',
  guides: 'Guides',
};
const ENTRIES = [
  { kind: 'character', href: '/characters/eva', label: 'Eva', terms: 'eva' },
  { kind: 'guide', href: '/guides/eva', label: 'Eva guide', terms: 'eva guide' },
] as SearchEntry[];

let root: Root;
let answer: (r: Response) => void;
const fetchMock = vi.fn(() => new Promise<Response>((r) => (answer = r)));

beforeEach(async () => {
  vi.resetModules(); // index mémorisé par module
  vi.stubGlobal('fetch', fetchMock);
  const { SearchModal } = await import('./SearchModal');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () =>
    root.render(<SearchModal lang="en" strings={STRINGS} onClose={() => {}} />),
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const input = () => document.querySelector('input')!;
const status = () => document.querySelector('[role="status"]')?.textContent;
const type = (v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), v);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }));
  });
const selected = () => document.querySelector('[role="option"][aria-selected="true"]');

it('attente, panne, nouvel essai, puis aucun résultat : quatre états distincts', async () => {
  await type('eva');
  expect(status()).toBe('Loading…');
  await act(async () => answer(new Response('{}', { status: 500 })));
  expect(status()).toContain('Loading failed.');
  await act(async () => document.querySelector<HTMLElement>('[role="status"] button')!.click());
  expect(status()).toBe('Loading…');
  await act(async () => answer(Response.json(ENTRIES)));
  expect(status()).toBeUndefined();
  await type('zzz');
  expect(status()).toBe('No results');
});

it('flèches : l’option visée est annoncée ; Entrée d’une composition n’ouvre rien', async () => {
  await act(async () => answer(Response.json(ENTRIES)));
  await type('eva');
  expect(selected()?.textContent).toBe('Eva');
  expect(input().getAttribute('aria-activedescendant')).toBe(selected()!.id);
  await key('ArrowDown');
  expect(selected()?.textContent).toBe('Eva guide');
  expect(input().getAttribute('aria-activedescendant')).toBe(selected()!.id);
  await key('Enter', { isComposing: true });
  expect(push).not.toHaveBeenCalled();
  await key('Enter');
  expect(push).toHaveBeenCalledWith('/guides/eva');
});
