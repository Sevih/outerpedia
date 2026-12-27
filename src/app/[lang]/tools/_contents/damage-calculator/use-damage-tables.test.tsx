// @vitest-environment happy-dom
/** Tables du moteur en échec : un nouvel essai les redemande, sans recharger la page. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { DamageData } from '@/lib/damage/inputs';
import { useDamageTables } from './use-damage-tables';

const load = vi.hoisted(() => vi.fn<() => Promise<DamageData>>());
vi.mock('@/lib/data/damage-tables', () => ({ loadDamageTables: load }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('échec, puis nouvel essai réussi', async () => {
  const tables = {} as DamageData;
  load.mockRejectedValueOnce(new Error('réseau coupé')).mockResolvedValue(tables);
  let state!: ReturnType<typeof useDamageTables>;
  function Probe() {
    const none = {
      chars: [],
      weapons: [],
      amulets: [],
      talismans: [],
      talismanMains: [],
      targets: [],
      rankOptions: [],
      geas: {},
      drawnBuffs: [],
    };
    state = useDamageTables({ ...none, attackerId: 'x', devMode: false });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
  expect(state.dmgErr).toBe('réseau coupé');
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => state.retryTables());
  expect(load).toHaveBeenCalledTimes(2);
  expect(state.dmgErr).toBeNull();
  expect(state.dmgData).toBe(tables);
  act(() => root.unmount());
});
