// @vitest-environment happy-dom
/**
 * Portraits dans un guide à onglets : un lien partagé ouvre le bon onglet et y
 * défile, et revenir sur un onglet déjà visité ne redéfile pas (R-337).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SegmentedTabs } from '@/components/guides/SegmentedTabs';
import { HeroJumpBar } from './HeroJumpBar';

const panel = (id: string) => (
  <div>
    <HeroJumpBar ariaLabel="On this page" heroes={[{ id, name: id, iconSrc: '/x.webp' }]} />
    <section id={id} />
  </div>
);

let host: HTMLDivElement;
let root: Root;
const mount = () =>
  act(() => {
    root.render(
      <SegmentedTabs
        urlKey="tab"
        ariaLabel="tabs"
        tabs={[
          { key: 'premium', label: 'Premium', content: panel('aaa') },
          { key: 'limited', label: 'Limited', content: panel('bbb') },
        ]}
      />,
    );
  });
const tab = (i: number) =>
  act(() => host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i].click());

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

describe('HeroJumpBar', () => {
  it('un lien vers un héros du second onglet y défile une fois', () => {
    window.history.replaceState(null, '', '/#tab=limited&section=bbb');
    mount();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#tab=limited&section=bbb');
  });

  it('changer d’onglet puis revenir ne redéfile pas', () => {
    mount();
    act(() => host.querySelector<HTMLAnchorElement>('nav a')!.click());
    expect(window.location.hash).toBe('#section=aaa');
    tab(1);
    expect(window.location.hash).toBe('#tab=limited');
    tab(0);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });
});
