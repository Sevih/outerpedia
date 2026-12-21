/**
 * Lignes d'effet venues d'un Burst (perte de PV, détonation) : la ligne le dit
 * (« S1 · Burst »), demande de sevih du 21/12 sur Aisla — sa perte de PV à 5 %
 * (2000123_U_1) ne vient que des états burst de S1.
 */
import { describe, expect, it } from 'vitest';
import { buildDamageReport } from '@/lib/damage/inputs';
import { buildInputsFromZ, type CalculatorUrlState } from '@/lib/damage/scenario';
import { loadDamageTables } from '@/lib/data/damage-tables';
import { mergeByBurst } from './ResultTable';

describe('mergeByBurst', () => {
  const pick = (sr: { hpLosses?: { buffId: string; amount: number }[] }) =>
    (sr.hpLosses ?? []).map((h) => ({ key: `${h.buffId}|${h.amount}`, item: h }));

  it('Aisla contre une cible manuelle à 500 000 PV : 3 % en S1, 5 % en « S1 · Burst »', async () => {
    const data = await loadDamageTables();
    const st = { a: '2000123', g: 1, te: 'fire', tv: { hp: '500000' } } as CalculatorUrlState;
    const { attacker, target } = buildInputsFromZ(st, { codexLevel: 0, guildLevel: 0 });
    const report = buildDamageReport(attacker!, target!, data, {});
    const lines = mergeByBurst(report.slots, 'Burst', pick).map(
      ({ slot, item }) => `${slot} ${item.buffId} ${item.amount}`,
    );
    expect(lines).toEqual(['S1 2000123_1_1 15000', 'S1 · Burst 2000123_U_1 25000']);
  }, 60_000);

  it('paliers partiels nommés, ligne aussi posée par la base sans mention', () => {
    const h = (amount: number) => ({ buffId: 'x', amount });
    const slots = [
      { slot: 'S2', hpLosses: [h(1)] },
      { slot: 'S2', burst: 1, hpLosses: [h(1)] },
      { slot: 'S2', burst: 2, hpLosses: [h(2)] },
      { slot: 'S2', burst: 3, hpLosses: [h(2)] },
    ] as unknown as Parameters<typeof mergeByBurst>[0];
    const lines = mergeByBurst(slots, 'Burst', pick).map(
      ({ slot, item }) => `${slot}:${item.amount}`,
    );
    expect(lines).toEqual(['S2:1', 'S2 · Burst 2/3:2']);
  });
});
