// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EMPTY_PROGRESS, exportState } from './tracker';
import { useTrackerState } from './use-tracker-state';

let host: HTMLDivElement;
let root: Root;
let state: ReturnType<typeof useTrackerState>;

const WINDOWS = {};
function Probe() {
  // eslint-disable-next-line react-hooks/globals -- sonde de test
  state = useTrackerState(WINDOWS, 'Remplacer ?');
  return null;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T23:59:30Z'));
  localStorage.clear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root.render(<Probe />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('une coche posée juste après minuit UTC, avant le tic, survit au tic', () => {
  const id = Object.keys(state.view.daily)[0];
  vi.setSystemTime(new Date('2026-12-23T00:00:10Z'));
  act(() => state.toggle(id, 'daily'));
  expect(state.view.daily[id].count).toBeGreaterThan(0);
  act(() => vi.advanceTimersByTime(120_000));
  expect(state.view.daily[id].count).toBeGreaterThan(0);
});

it('un import refusé à la confirmation ne remplace rien', () => {
  // Après la coche du test précédent : l'anti double-tap est par module.
  vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
  const id = Object.keys(state.view.daily)[0];
  act(() => state.toggle(id, 'daily'));
  expect(state.view.daily[id].count).toBeGreaterThan(0);
  const confirm = vi.fn(() => false);
  window.confirm = confirm;
  act(() => state.setImportData(exportState(EMPTY_PROGRESS, state.settings)));
  act(() => state.handleImport());
  expect(confirm).toHaveBeenCalledOnce();
  expect(state.view.daily[id].count).toBeGreaterThan(0);
});
