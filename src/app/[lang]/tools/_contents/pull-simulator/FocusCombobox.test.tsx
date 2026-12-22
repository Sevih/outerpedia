// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FocusCombobox } from './FocusCombobox';
import type { GachaChar } from './PullSimulatorBrowser';

vi.mock('@/components/character/CharacterPortrait', () => ({ CharacterPortrait: () => null }));

const hero = (id: string, name: string) =>
  ({ id, name, searchNames: [name.toLowerCase()] }) as unknown as GachaChar;
const OPTIONS = [hero('1', 'Aer'), hero('2', 'Caren'), hero('3', 'Saeran')];

let host: HTMLDivElement;
let root: Root;
const onPick = vi.fn();

beforeEach(() => {
  onPick.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root.render(
      <FocusCombobox
        options={OPTIONS}
        displayName={(c) => c.name}
        label="Focus"
        placeholder="Search"
        noResults="None"
        onPick={onPick}
      />,
    ),
  );
  act(() => input().focus());
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const input = () => host.querySelector('input')!;
const key = (k: string) =>
  act(() => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  });
const type = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
const target = () =>
  document.getElementById(input().getAttribute('aria-activedescendant') ?? '')?.textContent;

it('au clavier : flèches (en boucle) puis Entrée', () => {
  key('ArrowDown');
  expect(target()).toBe('Aer');
  key('ArrowUp');
  expect(target()).toBe('Saeran');
  key('Enter');
  expect(onPick).toHaveBeenCalledExactlyOnceWith('3');
  expect(host.querySelector('[role="listbox"]')).toBeNull();
});

it('Échap ferme la liste, une flèche la rouvre', () => {
  key('Escape');
  expect(input().getAttribute('aria-expanded')).toBe('false');
  key('ArrowDown');
  expect(input().getAttribute('aria-expanded')).toBe('true');
});

it('un seul résultat : Entrée le prend ; aucun : un message', () => {
  type('caren');
  key('Enter');
  expect(onPick).toHaveBeenCalledExactlyOnceWith('2');
  type('zzz');
  expect(host.querySelector('[role="status"]')!.textContent).toBe('None');
});
