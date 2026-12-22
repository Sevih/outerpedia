// @vitest-environment happy-dom
/**
 * Sommaire collant : le clic écrit la section dans le hash sans toucher à
 * l'onglet du guide, et un lien partagé y défile à l'arrivée.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TocBar, type TocSection } from './TocBar';

const SECTIONS: TocSection[] = [
  { id: 'combat', accent: 'rose', label: 'Combat' },
  { id: 'gear', accent: 'amber', label: 'Gear' },
];

let host: HTMLDivElement;
let root: Root;
const mount = () =>
  act(() => {
    root.render(
      <>
        <TocBar ariaLabel="On this page" sections={SECTIONS} />
        {SECTIONS.map((s) => (
          <section key={s.id} id={s.id} />
        ))}
      </>,
    );
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.scrollTo = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

describe('TocBar', () => {
  it('le clic écrit la section à côté de l’onglet', () => {
    window.history.replaceState(null, '', '/#tab=glossary');
    mount();
    act(() => host.querySelector<HTMLAnchorElement>('a[href="#gear"]')!.click());
    expect(window.location.hash).toBe('#tab=glossary&section=gear');
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('un lien partagé défile à l’arrivée, une section inconnue ne fait rien', () => {
    window.history.replaceState(null, '', '/#section=gear');
    mount();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    root = createRoot(host);
    window.history.replaceState(null, '', '/#section=nope');
    mount();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });
});
