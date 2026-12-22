// @vitest-environment happy-dom
/**
 * Cibles à la demande : la page ne les reçoit plus, un lien partagé garde la
 * sienne tant que la liste n'est pas là, et un échec se réessaie.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import LZString from 'lz-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcTargetTables, Props } from './contracts';
import { DamageCalculatorBrowser } from './DamageCalculatorBrowser';
import DamageCalculator from './index';
import { buildTargetTables } from './target-tables';

// Les tables du moteur (11 Mo) n'ont rien à faire ici.
vi.mock('@/lib/data/damage-tables', () => ({
  loadDamageTables: () => new Promise(() => {}),
  loadSkillDescs: () => new Promise(() => {}),
}));
// Harnais éteint, comme en production.
vi.mock('./stores', async (original) => ({
  ...(await original<typeof import('./stores')>()),
  DEV_BUILD: false,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const text = () => document.body.textContent ?? '';
const button = (match: (b: HTMLButtonElement) => boolean) =>
  [...document.querySelectorAll('button')].find(match);
async function mount() {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(<DamageCalculatorBrowser {...props} />));
  await settle();
}

let tables: DcTargetTables;
let props: Props;
const fetchMock = vi.fn<(url: string) => Promise<Response>>();
const answer = () => Promise.resolve(new Response(JSON.stringify(tables)));
const zOf = (state: object) => LZString.compressToEncodedURIComponent(JSON.stringify(state));
const urlState = () =>
  JSON.parse(
    LZString.decompressFromEncodedURIComponent(
      new URLSearchParams(window.location.search).get('z') ?? '',
    ) || 'null',
  ) as { ti?: string; si?: number } | null;
/** L'URL se réécrit 400 ms après le dernier rendu. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 450)));

beforeEach(async () => {
  props ??= ((await DamageCalculator({ lang: 'en' })) as { props: Props }).props;
  if (!tables) {
    const all = await buildTargetTables('en');
    tables = { ...all, targets: all.targets.slice(0, 5) };
  }
  fetchMock.mockReset().mockImplementation(answer);
  vi.stubGlobal('fetch', fetchMock);
  window.history.replaceState(null, '', '/damage-calculator');
}, 60_000);
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('cibles du calculateur à la demande', () => {
  it('la page ne porte plus les cibles et ne les demande pas toute seule', async () => {
    expect(props).not.toHaveProperty('targets');
    await mount();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("un lien partagé garde sa cible pendant l'attente, puis l'affiche", async () => {
    const tg = tables.targets[1];
    let release = () => {};
    fetchMock.mockImplementation(
      () => new Promise((resolve) => (release = () => void answer().then(resolve))),
    );
    window.history.replaceState(null, '', `/damage-calculator?z=${zOf({ ti: tg.id })}`);
    await mount();
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/^\/api\/damage-targets\/en\?v=/);
    expect(urlState()?.ti).toBe(tg.id);
    expect(text()).toContain(props.labels.target.loading);
    release();
    await settle();
    expect(text()).toContain(tg.name);
    expect(text()).not.toContain(props.labels.target.loading);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('une cible inconnue est écartée une fois la liste chargée', async () => {
    window.history.replaceState(null, '', `/damage-calculator?z=${zOf({ ti: '1:1' })}`);
    await mount();
    await settle();
    expect(urlState()?.ti).toBeUndefined();
  });

  it('un échec garde le lien et se réessaie depuis le sélecteur', async () => {
    const tg = tables.targets[1];
    fetchMock.mockImplementation(() => Promise.resolve(new Response('', { status: 502 })));
    window.history.replaceState(null, '', `/damage-calculator?z=${zOf({ ti: tg.id })}`);
    await mount();
    expect(text()).toContain(props.labels.target.loadError);
    expect(urlState()?.ti).toBe(tg.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const open = button((b) => b.title === props.labels.select);
    await act(async () => open?.click());
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockImplementation(answer);
    const retry = button((b) => b.textContent === props.labels.target.loadRetry);
    await act(async () => retry?.click());
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(text()).toContain(tg.name);
  });
});
