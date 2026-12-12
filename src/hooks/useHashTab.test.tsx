// @vitest-environment happy-dom
/**
 * Onglets des pages de guides dans le hash (sevih, 12/12 : l'onglet de
 * /guides/adventure se perdait au rechargement et au partage). Rendu réel
 * (react-dom) dans happy-dom : lecture du lien, écriture sans entrée
 * d'historique, URL propre sur l'onglet par défaut.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHashTab } from './useHashTab';

const KEYS = ['story', 'very-hard'] as const;

function Bar() {
  const [active, select] = useHashTab(KEYS, 'tab');
  return (
    <div role="tablist">
      {KEYS.map((k) => (
        <button key={k} id={k} role="tab" aria-selected={k === active} onClick={() => select(k)}>
          {k}
        </button>
      ))}
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
const selected = () => host.querySelector('[aria-selected="true"]')?.id;
const mount = () =>
  act(() => {
    root.render(<Bar />);
  });
const click = (id: string) =>
  act(() => {
    host.querySelector<HTMLButtonElement>(`#${id}`)!.click();
  });

beforeEach(() => {
  window.history.replaceState(null, '', '/en/guides/adventure');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe('useHashTab', () => {
  it('sans hash : le premier onglet', async () => {
    await mount();
    expect(selected()).toBe('story');
  });

  it('un lien partagé (#tab=very-hard) ouvre son onglet', async () => {
    window.history.replaceState(null, '', '/en/guides/adventure#tab=very-hard');
    await mount();
    expect(selected()).toBe('very-hard');
  });

  it('une clé inconnue retombe sur le défaut', async () => {
    window.history.replaceState(null, '', '/en/guides/adventure#tab=nope');
    await mount();
    expect(selected()).toBe('story');
  });

  it('un clic écrit le hash par replaceState, sans pushState', async () => {
    const push = vi.spyOn(window.history, 'pushState');
    await mount();
    await click('very-hard');
    expect(window.location.hash).toBe('#tab=very-hard');
    expect(selected()).toBe('very-hard');
    expect(push).not.toHaveBeenCalled();
  });

  it('revenir à l’onglet par défaut rend une URL propre', async () => {
    window.history.replaceState(null, '', '/en/guides/adventure?x=1#tab=very-hard');
    await mount();
    await click('story');
    expect(window.location.hash).toBe('');
    expect(window.location.href.endsWith('/en/guides/adventure?x=1')).toBe(true);
    expect(selected()).toBe('story');
  });

  it('suit un changement de hash venu du navigateur', async () => {
    await mount();
    await act(() => {
      window.history.replaceState(null, '', '/en/guides/adventure#tab=very-hard');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(selected()).toBe('very-hard');
  });
});
