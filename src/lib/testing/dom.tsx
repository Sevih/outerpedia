import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/** Petit banc de rendu des tests d'écran (happy-dom), sans dépendance. */
let root: Root | undefined;
let host: HTMLElement | undefined;

export function mount(node: ReactNode): void {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(node));
}

/** À appeler en `afterEach`. */
export function unmount(): void {
  act(() => root?.unmount());
  host?.remove();
}

const named = (el: Element) => el.getAttribute('aria-label') ?? el.textContent ?? '';

/** Boutons dont le nom est `name`, ou lui correspond. */
export function buttons(name: string | RegExp): HTMLButtonElement[] {
  return [...document.querySelectorAll('button')].filter((b) =>
    typeof name === 'string' ? named(b).trim() === name : name.test(named(b)),
  );
}

/** Clique LE bouton de ce nom ; lève s'il manque ou s'il y en a plusieurs. */
export function click(name: string | RegExp): void {
  const found = buttons(name);
  if (found.length !== 1) throw new Error(`${found.length} bouton(s) « ${name} »`);
  act(() => found[0].click());
}

export function type(placeholder: string, value: string): void {
  const input = document.querySelector<HTMLInputElement>(`[placeholder="${placeholder}"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export const links = () => [...document.querySelectorAll('a')];
