// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATE_TASK_IDS } from './tasks';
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

it('adjust : ±10 bornés entre 0 et le maximum', () => {
  const id = 'craft-weekly-personal-gift';
  // Des heures d'écart avec les autres tests : l'anti double-tap est par module.
  let hour = 1;
  const adjust = (delta: number) => {
    vi.setSystemTime(new Date(Date.UTC(2026, 11, 23, hour++)));
    act(() => state.adjust(id, 'weekly', delta));
    return state.view.weekly[id].count;
  };
  expect(adjust(-10)).toBe(0);
  expect(adjust(10)).toBe(10);
  expect(adjust(285)).toBe(295);
  expect(adjust(10)).toBe(300);
  expect(adjust(-10)).toBe(290);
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

describe('synchronisation', () => {
  const KEY = 'k'.repeat(43);
  const NOON = Date.parse('2026-12-24T12:00:00Z');
  const reply = (count: number) => ({
    ok: true,
    json: async () => ({
      cycles: {
        daily: {
          cycle: Date.parse('2026-12-24T00:00:00Z'),
          at: NOON,
          counts: { 'free-recruit-custom': count },
        },
      },
    }),
  });
  const importText = (text: string) => {
    act(() => state.setImportData(text));
    act(() => state.handleImport());
  };
  const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

  it('sans clé : aucun appel', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await settle(180_000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.syncStatus).toBeNull();
  });

  it('clé collée : lecture tout de suite puis toutes les 10 s, case cochée ; `sync:` coupe', async () => {
    vi.setSystemTime(NOON);
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<unknown>>(async () =>
      reply(1),
    );
    vi.stubGlobal('fetch', fetchMock);
    importText(`sync:${KEY}`);
    await settle();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/tracker-sync');
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: `Bearer ${KEY}` });
    expect(state.view.daily['free-recruit-custom'].count).toBe(1);
    expect(state.syncStatus).toMatchObject({ ok: true });

    // Décochée à la main : la lecture suivante, identique, n'y revient pas.
    act(() => state.toggle('free-recruit-custom', 'daily'));
    await settle(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state.view.daily['free-recruit-custom'].count).toBe(0);

    importText('sync:');
    await settle(180_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state.syncStatus).toBeNull();
  });

  it('réglages reçus : appliqués avant les comptes, dont ils fixent la borne', async () => {
    vi.setSystemTime(NOON);
    const cycle = Date.parse('2026-12-24T00:00:00Z');
    const counts = { 'terminus-isle': 2, 'ark-raid': 4 };
    const values = {
      hasTerminusSupportPack: true,
      hasVeronicaPremiumPack: true,
      hasCompletedElementalTower: true,
    };
    const body = { cycles: { daily: { cycle, at: NOON, counts } }, settings: { at: NOON, values } };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => body })),
    );
    expect(state.view.daily['elemental-tower']).toBeDefined();
    importText(`sync:${KEY}`);
    await settle();
    expect(state.settings).toMatchObject({ ...values, hasAllRegularHeroesSixStar: false });
    expect(state.view.daily['terminus-isle'].count).toBe(2);
    expect(state.view.daily['ark-raid'].count).toBe(4);
    expect(state.view.daily['elemental-tower']).toBeUndefined();

    // Changé à la main : la lecture suivante, identique, n'y revient pas.
    act(() => state.setSettings({ ...state.settings, hasCompletedElementalTower: false }));
    await settle(60_000);
    expect(state.settings.hasCompletedElementalTower).toBe(false);
    expect(state.view.daily['elemental-tower']).toBeDefined();
  });

  /** Sert `body`, modifiable d'une lecture à l'autre. */
  const serve = (body: { cycles: object; settings: { at: number; values: object } }) => {
    vi.setSystemTime(NOON);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => body })),
    );
    return body;
  };

  it('réglage reçu sans aucun compte : appliqué une fois, puis la main tient', async () => {
    const on = { at: NOON, values: { hasTerminusSupportPack: true } };
    const body = serve({ cycles: {}, settings: on });
    importText(`sync:${KEY}`);
    await settle();
    expect(state.settings.hasTerminusSupportPack).toBe(true);

    act(() => state.setSettings({ ...state.settings, hasTerminusSupportPack: false }));
    await settle(120_000);
    expect(state.settings.hasTerminusSupportPack).toBe(false);

    // La valeur reçue change, puis revient : elle reprend la main.
    body.settings = { at: NOON + 1, values: { hasTerminusSupportPack: false } };
    await settle(60_000);
    body.settings = { at: NOON + 2, values: { hasTerminusSupportPack: true } };
    await settle(60_000);
    expect(state.settings.hasTerminusSupportPack).toBe(true);
  });

  it('tâche réaffichée par un réglage reçu : son compte est pris dans la même lecture', async () => {
    act(() => state.setSettings({ ...state.settings, hasCompletedElementalTower: true }));
    expect(state.view.daily['elemental-tower']).toBeUndefined();
    const cycle = Date.parse('2026-12-24T00:00:00Z');
    serve({
      cycles: { daily: { cycle, at: NOON, counts: { 'elemental-tower': 1 } } },
      settings: { at: NOON, values: { hasCompletedElementalTower: false } },
    });
    importText(`sync:${KEY}`);
    await settle();
    expect(state.view.daily['elemental-tower'].count).toBe(1);
  });

  it('panne du serveur : ne se dit pas comme une clé refusée', async () => {
    vi.setSystemTime(NOON);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 503 })),
    );
    importText(`sync:${KEY}`);
    await settle();
    expect(state.syncStatus).toEqual({ ok: false, refused: false });
  });

  it('tâche cochée par le jeu, masquée puis réaffichée : le compte revient', async () => {
    const id = 'shop-starmem-arena';
    const cycle = Date.parse('2026-12-24T00:00:00Z');
    serve({
      cycles: { daily: { cycle, at: NOON, counts: { [id]: 1 } } },
      settings: { at: NOON, values: {} },
    });
    importText(`sync:${KEY}`);
    await settle();
    expect(state.view.daily[id].count).toBe(1);
    act(() => state.toggleEnabled(id, 'daily'));
    await settle(10_000);
    expect(state.view.daily[id]).toBeUndefined();
    act(() => state.toggleEnabled(id, 'daily'));
    await settle(10_000);
    expect(state.view.daily[id].count).toBe(1);
  });

  it('sauvegarde plus ancienne importée : le compte reçu du jeu revient', async () => {
    vi.setSystemTime(NOON);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(1)),
    );
    window.confirm = () => true;
    importText(`sync:${KEY}`);
    await settle();
    importText(exportState(EMPTY_PROGRESS, state.settings));
    expect(state.view.daily['free-recruit-custom'].count).toBe(0);
    await settle(10_000);
    expect(state.view.daily['free-recruit-custom'].count).toBe(1);
  });

  it('refus du serveur : dit, sans toucher à la progression', async () => {
    vi.setSystemTime(NOON);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404 })),
    );
    const before = state.view.daily;
    importText(`sync:${KEY}`);
    await settle();
    expect(state.syncStatus).toEqual({ ok: false, refused: true });
    expect(Object.values(state.view.daily).map((t) => t.count)).toEqual(
      Object.values(before).map((t) => t.count),
    );
  });

  it('limite atteinte (429) : dernier état gardé sans message, puis reprise seule', async () => {
    vi.setSystemTime(NOON);
    const fetchMock = vi.fn(async (): Promise<unknown> => reply(1));
    vi.stubGlobal('fetch', fetchMock);
    importText(`sync:${KEY}`);
    await settle();
    fetchMock.mockImplementation(async () => ({ ok: false, status: 429 }));
    await settle(20_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(state.syncStatus).toEqual({ ok: true, gameAt: NOON });
    fetchMock.mockImplementation(async () => reply(1));
    await settle(10_000);
    expect(state.syncStatus).toEqual({ ok: true, gameAt: NOON });
  });

  it('onglet caché : aucun appel ; au retour, lecture immédiate même si une autre pendait', async () => {
    vi.setSystemTime(NOON);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const show = (visible: boolean) => {
      hidden.mockReturnValue(!visible);
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
    };
    // Première lecture sans réponse ; son annulation la rejette, comme un vrai fetch.
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit): Promise<unknown> =>
        new Promise((_, reject) =>
          init.signal!.addEventListener('abort', () => reject(new Error('annulée'))),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    importText(`sync:${KEY}`);
    await settle();
    expect(fetchMock).toHaveBeenCalledOnce();

    show(false);
    await settle(120_000);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(state.syncStatus).toBeNull();

    fetchMock.mockImplementation(async () => reply(1));
    show(true);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(state.view.daily['free-recruit-custom'].count).toBe(1);
    // Une seule cadence après le retour.
    await settle(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  describe('préférences', () => {
    const ARENA = 'shop-starmem-arena';
    type Call = [url: string, init: RequestInit];
    /** Seconde par seconde : `act` ne rend l'écran qu'à sa sortie. */
    const run = async (seconds: number) => {
      for (let i = 0; i < seconds; i += 1) await settle(1_000);
    };
    /** Serveur de test : rend `preferences`, garde les dépôts acceptés. */
    const serve = (preferences?: object, deposit: object = { ok: true, status: 200 }) => {
      vi.setSystemTime(NOON);
      let kept = preferences;
      const fetchMock = vi.fn(async (...[, init]: Call) => {
        if (init.method !== 'PUT')
          return { ok: true, status: 200, json: async () => ({ cycles: {}, preferences: kept }) };
        if ('ok' in deposit && deposit.ok) kept = { at: NOON, ...JSON.parse(String(init.body)) };
        return deposit;
      });
      vi.stubGlobal('fetch', fetchMock);
      return () =>
        fetchMock.mock.calls
          .filter(([, init]) => init.method === 'PUT')
          .map(([, init]) => JSON.parse(String(init.body)));
    };

    it('sans clé : une case changée n’appelle rien et ne note rien', async () => {
      const deposits = serve();
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await run(60);
      expect(fetch).not.toHaveBeenCalled();
      expect(deposits()).toEqual([]);
      expect(localStorage.getItem('outerpedia:progress-tracker:sync')).toBeNull();
    });

    it('changées à la main : un seul dépôt une seconde après, préférences seules', async () => {
      const deposits = serve();
      importText(`sync:${KEY}`);
      await run(10);
      expect(deposits()).toEqual([]); // jamais réglé : rien
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await settle(500);
      act(() => state.setSettings({ ...state.settings, buysChaosRiftExtraEntry: true }));
      await settle(1_000);
      expect(deposits()).toEqual([
        {
          version: 1,
          ageMs: 1_000,
          enabledTasks: state.settings.enabledTasks,
          buysChaosRiftExtraEntry: true,
          offeredTasks: [...LATE_TASK_IDS],
        },
      ]);
      expect(deposits()[0].enabledTasks.daily).not.toContain(ARENA);
      await run(60);
      expect(deposits()).toHaveLength(1);
    });

    it('un autre réglage changé : aucun dépôt', async () => {
      const deposits = serve();
      importText(`sync:${KEY}`);
      await settle();
      act(() => state.setSettings({ ...state.settings, displayMode: 'single-page' }));
      await run(20);
      expect(deposits()).toEqual([]);
    });

    it('dépôt limité (429) : silencieux, retenté avec son âge', async () => {
      const deposit = { ok: false, status: 429 };
      const deposits = serve(undefined, deposit);
      importText(`sync:${KEY}`);
      await settle();
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await settle(1_000);
      expect(state.syncStatus).toMatchObject({ ok: true });
      Object.assign(deposit, { ok: true, status: 200 });
      await run(9);
      expect(deposits().map((d) => d.ageMs)).toEqual([1_000, 10_000]);
      await run(20);
      expect(deposits()).toHaveLength(2);
    });

    it('changement fait pendant un envoi : déposé à son tour', async () => {
      let answer = () => {};
      const slow = { ok: true, status: 200 };
      const deposits = serve();
      const fast = fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (...call: Call) => {
          const res = await (fast as unknown as (...c: Call) => Promise<unknown>)(...call);
          if (call[1].method !== 'PUT' || deposits().length > 1) return res;
          await new Promise<void>((done) => (answer = done));
          return slow;
        }),
      );
      importText(`sync:${KEY}`);
      await settle();
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await run(2);
      expect(deposits()).toHaveLength(1);
      act(() => state.toggleEnabled('shop-fp-gold', 'daily'));
      answer();
      await settle(); // la réponse s'affiche avant la seconde d'attente
      await run(12);
      expect(deposits()).toHaveLength(2);
      expect(deposits()[1].enabledTasks.daily).toEqual(state.settings.enabledTasks.daily);
      expect(deposits()[1].enabledTasks.daily).not.toContain('shop-fp-gold');
    });

    it('import d’une sauvegarde : pas un changement à la main', async () => {
      const { enabledTasks } = state.settings;
      const deposits = serve({ at: NOON, enabledTasks, buysChaosRiftExtraEntry: false });
      window.confirm = () => true;
      importText(`sync:${KEY}`);
      await settle();
      importText(exportState(EMPTY_PROGRESS, { ...state.settings, buysChaosRiftExtraEntry: true }));
      expect(state.settings.buysChaosRiftExtraEntry).toBe(true);
      await run(20);
      expect(deposits()).toEqual([]);
    });

    it('navigateur neuf, première lecture en panne : la bonne liste n’est pas écrasée', async () => {
      const { enabledTasks } = state.settings;
      const without = (...ids: string[]) => enabledTasks.daily.filter((id) => !ids.includes(id));
      const deposits = serve({
        at: NOON,
        enabledTasks: { ...enabledTasks, daily: without(ARENA) },
        buysChaosRiftExtraEntry: true,
      });
      const good = fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ ok: false, status: 503 })),
      );
      importText(`sync:${KEY}`);
      await run(3);
      act(() => state.toggleEnabled('shop-fp-gold', 'daily'));
      await run(2);
      vi.stubGlobal('fetch', good);
      await run(20);
      expect(deposits()).toHaveLength(1);
      expect(deposits()[0].enabledTasks.daily).toEqual(without(ARENA, 'shop-fp-gold'));
      expect(deposits()[0].buysChaosRiftExtraEntry).toBe(true);
      expect(state.settings.enabledTasks.daily).toEqual(without(ARENA, 'shop-fp-gold'));
    });

    it('dépôt refusé après la reprise : une case remise à la main le reste (R-495)', async () => {
      const { enabledTasks } = state.settings;
      const daily = enabledTasks.daily.filter((id) => id !== ARENA);
      const deposit = { ok: false, status: 429 };
      const deposits = serve(
        { at: NOON, enabledTasks: { ...enabledTasks, daily }, buysChaosRiftExtraEntry: false },
        deposit,
      );
      const good = fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ ok: false, status: 503 })),
      );
      importText(`sync:${KEY}`);
      await settle();
      act(() => state.toggleEnabled('shop-fp-gold', 'daily'));
      vi.stubGlobal('fetch', good);
      await run(2);
      // Liste reprise, dépôt refusé : la case enlevée par le serveur est remise ici.
      expect(deposits()).toHaveLength(1);
      expect(state.settings.enabledTasks.daily).not.toContain(ARENA);
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await run(2);
      Object.assign(deposit, { ok: true, status: 200 });
      await run(20);
      const expected = enabledTasks.daily.filter((id) => id !== 'shop-fp-gold');
      expect(state.settings.enabledTasks.daily).toEqual(expected);
      expect(deposits().at(-1).enabledTasks.daily).toEqual(expected);
    });

    it('navigateur neuf : reprend la liste du serveur sans rien déposer', async () => {
      const { enabledTasks } = state.settings;
      const daily = enabledTasks.daily.filter((id) => id !== ARENA);
      const deposits = serve({
        at: NOON,
        enabledTasks: { ...enabledTasks, daily },
        buysChaosRiftExtraEntry: true,
      });
      importText(`sync:${KEY}`);
      await settle();
      expect(state.settings.enabledTasks.daily).toEqual(daily);
      expect(state.settings.buysChaosRiftExtraEntry).toBe(true);
      await run(20);
      expect(deposits()).toEqual([]);
      // Remise à la main : elle part, et la reprise ne revient pas dessus.
      act(() => state.toggleEnabled(ARENA, 'daily'));
      await run(30);
      expect(state.settings.enabledTasks.daily).toContain(ARENA);
      expect(deposits()).toHaveLength(1);
      expect(deposits()[0].enabledTasks.daily).toContain(ARENA);
    });
  });

  it('clé mal formée : erreur d’import, rien n’est enregistré', () => {
    importText('sync:court');
    expect(state.importError).toBe(true);
    expect(localStorage.getItem('outerpedia:progress-tracker:sync')).toBeNull();
  });
});
