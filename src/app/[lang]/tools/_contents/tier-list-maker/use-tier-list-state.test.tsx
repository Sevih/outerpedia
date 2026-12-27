// @vitest-environment happy-dom
/**
 * Tier list ouverte par lien court `?s=` : une lecture en échec garde le lien
 * dans l'adresse et se réessaie ; un lien mort (404) se comporte comme avant.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { makeDefaultTiers } from './contracts';
import { buildCanon, encodeState, NO_CANON_ORDER } from './share-codec';
import { useTierListState } from './use-tier-list-state';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const canon = buildCanon([], [], [], NO_CANON_ORDER);
const z = encodeState('My list', makeDefaultTiers(), canon);
let state: ReturnType<typeof useTierListState>;
const Probe = () => {
  const current = useTierListState({ canon });
  useEffect(() => {
    state = current;
  });
  return null;
};
let root: Root;

beforeEach(async () => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/tier-list-maker?s=0oLx4q4AbSI3');
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  history.replaceState(null, '', '/');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const open = async (fetchMock: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(fetchMock));
  await act(async () => root.render(<Probe />));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
};

it.each([
  ['503', async () => new Response('', { status: 503 })],
  ['réseau coupé', async () => Promise.reject(new Error('offline'))],
])('%s : le lien reste, réessayer charge la liste', async (_, fail) => {
  await open(fail);
  expect(location.search).toBe('?s=0oLx4q4AbSI3');
  expect(state.retryShortLink).not.toBeNull();

  vi.stubGlobal('fetch', async () => Response.json({ z }));
  await act(async () => state.retryShortLink!());
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(state.title).toBe('My list');
  expect(state.retryShortLink).toBeNull();
  expect(location.search).toBe('?s=0oLx4q4AbSI3');
});

it('liste modifiée après l’échec : plus de réessai, l’adresse suit la saisie', async () => {
  await open(async () => new Response('', { status: 503 }));
  await act(async () => state.setTitle('Mine'));
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(state.retryShortLink).toBeNull();
  expect(location.search).toMatch(/^\?z=/);
});

it('lien mort (404) : liste vide, adresse nettoyée, rien à réessayer', async () => {
  await open(async () => new Response('', { status: 404 }));
  expect(state.retryShortLink).toBeNull();
  expect(location.search).toBe('');
});

it('au doigt : le défilement ne sélectionne rien, l’appui long prend le portrait', async () => {
  await open(async () => new Response('', { status: 404 }));
  const press = () =>
    act(async () =>
      state.onItemPointerDown(
        { pointerType: 'touch', button: 0, clientX: 10, clientY: 10 } as React.PointerEvent,
        'c:1',
      ),
    );
  const fire = (type: string, y = 10) =>
    act(async () => void window.dispatchEvent(new PointerEvent(type, { clientX: 10, clientY: y })));

  await press();
  await fire('pointercancel');
  expect(state.selectedKey).toBeNull();

  await press();
  await fire('pointermove', 40);
  await act(async () => vi.advanceTimersByTimeAsync(1000));
  expect(state.drag).toBeNull();

  await press();
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(state.drag?.key).toBe('c:1');
  await fire('pointercancel');
  expect(state.drag).toBeNull();
  expect(state.selectedKey).toBeNull();

  await press();
  await fire('pointerup');
  expect(state.selectedKey).toBe('c:1');
});
