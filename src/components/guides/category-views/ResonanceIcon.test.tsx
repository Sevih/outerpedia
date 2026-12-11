// @vitest-environment happy-dom
/**
 * La bulle de Regional Resonance au tap, au clic et au clavier (R-037, R-038).
 * Les séquences sont celles qu'un navigateur émet, y compris le cas douteux de
 * la revue : focus PUIS clic au même geste, qui ne doit pas refermer la bulle.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResonanceIcon } from './ResonanceIcon';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  (window as unknown as { ontouchstart: null }).ontouchstart = null;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ResonanceIcon
        resonance={{ icon: '/r.webp', title: 'Regional Resonance', area: 'Zone', lines: ['+300%'] }}
      />,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete (window as unknown as { ontouchstart?: null }).ontouchstart;
  vi.useRealTimers();
});

const bubbleOpen = () => document.querySelector('[role="tooltip"]') !== null;
const button = () => host.querySelector('button')!;

type EventCtor = new (type: string, init?: PointerEventInit) => Event;

function fire(target: Element, type: string, Ctor: EventCtor = Event, init: PointerEventInit = {}) {
  const e = new Ctor(type, { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(e);
    vi.advanceTimersByTime(50);
  });
  return e;
}

/** Un tap : pointeur, toucher, puis — si `touchend` n'est pas annulé — focus et clic synthétisés. */
function tap(target: HTMLElement): { clicked: boolean } {
  fire(target, 'pointerdown', PointerEvent, { pointerType: 'touch' });
  fire(target, 'touchstart');
  fire(target, 'pointerup', PointerEvent, { pointerType: 'touch' });
  if (fire(target, 'touchend').defaultPrevented) return { clicked: false };
  act(() => target.focus());
  fire(target, 'click', MouseEvent);
  return { clicked: true };
}

describe('ResonanceIcon', () => {
  it('tap : le premier ouvre, sans focus ni clic derrière ; le second referme', () => {
    expect(tap(button()).clicked).toBe(false);
    expect(bubbleOpen()).toBe(true);
    expect(tap(button()).clicked).toBe(false);
    expect(bubbleOpen()).toBe(false);
  });

  it('R-037 : focus puis clic au même geste laisse la bulle ouverte', () => {
    act(() => {
      button().focus();
      vi.advanceTimersByTime(50);
    });
    expect(bubbleOpen()).toBe(true);
    fire(button(), 'click', MouseEvent);
    expect(bubbleOpen()).toBe(true);
  });

  it('R-038 : le clavier passe par Radix, ouvert au focus, fermé au blur', () => {
    act(() => {
      button().focus();
      vi.advanceTimersByTime(50);
    });
    expect(bubbleOpen()).toBe(true);
    expect(button().getAttribute('aria-describedby')).toBe(
      document.querySelector('[role="tooltip"]')!.id,
    );
    act(() => {
      button().blur();
      vi.advanceTimersByTime(50);
    });
    expect(bubbleOpen()).toBe(false);
  });

  it('R-043 : un défilement parti de l’icône ne bascule pas la bulle', () => {
    const scroll = () => {
      fire(button(), 'pointerdown', PointerEvent, { pointerType: 'touch' });
      fire(button(), 'touchstart');
      fire(button(), 'touchmove');
      fire(button(), 'touchend');
    };
    scroll();
    expect(bubbleOpen()).toBe(false);
    tap(button());
    expect(bubbleOpen()).toBe(true);
    scroll();
    expect(bubbleOpen()).toBe(true);
    // Le geste suivant repart de zéro : un vrai tap referme.
    tap(button());
    expect(bubbleOpen()).toBe(false);
  });

  it('un tap ailleurs referme', () => {
    tap(button());
    expect(bubbleOpen()).toBe(true);
    fire(document.body, 'touchstart');
    expect(bubbleOpen()).toBe(false);
  });
});
