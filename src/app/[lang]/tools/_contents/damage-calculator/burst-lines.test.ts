/**
 * Lignes d'effet venues d'un Burst (perte de PV, détonation) : la ligne le dit
 * (« S1 · Burst »), demande de sevih du 21/12 sur Aisla — sa perte de PV à 5 %
 * (2000123_U_1) ne vient que des états burst de S1.
 */
import { describe, expect, it } from 'vitest';
import { buildDamageReport } from '@/lib/damage/inputs';
import { buildInputsFromZ, type CalculatorUrlState } from '@/lib/damage/scenario';
import { loadDamageTables } from '@/lib/data/damage-tables';
import { dotSources, mergeByBurst } from './ResultTable';
import { distinctDots, dotKey } from '@/lib/damage/inputs';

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
    expect(lines).toEqual([
      'S1 2000123_1_1 15000',
      'S1 · Burst 2000123_U_1 25000',
      'DA 2000123_backup_1_1 15000',
    ]);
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

describe('dotSources', () => {
  it('Sigma : le Shock dit « S2 », puis « S2, S3 » avec la case du S3, même nombre', async () => {
    const data = await loadDamageTables();
    const run = (cs?: string[]) => {
      const st = {
        a: '2000052',
        g: 1,
        te: 'earth',
        tv: { hp: '500000' },
        ...(cs ? { cs } : {}),
      } as CalculatorUrlState;
      const { attacker, target } = buildInputsFromZ(st, { codexLevel: 0, guildLevel: 0 });
      const atk = { ...attacker!, sheet: { atk: 5000, hp: 20000 } };
      const report = buildDamageReport(atk, target!, data, {});
      const sources = dotSources(report.slots, 'Burst');
      return distinctDots(report.slots).map(
        (d) => `${(sources.get(dotKey(d)) ?? []).join(', ')} ${d.buffId} ${d.damagePerTick}`,
      );
    };
    const off = run();
    const on = run(['2000052_3_3']);
    expect(off).toHaveLength(1);
    expect(off[0]).toMatch(/^S2 2000052_2_1 \d+$/);
    expect(on).toEqual([off[0].replace(/^S2 /, 'S2, S3 ')]);
  }, 60_000);

  it('sources triées par slot, Burst compris (R-284)', async () => {
    const data = await loadDamageTables();
    const order = (label: string) => Number(label.slice(1, 2));
    let checked = 0;
    for (const a of ['2000014', '2000073', '2000081', '2000082', '2000117', '2700056']) {
      const st = { a, g: 1, te: 'earth', tv: { hp: '500000' } } as CalculatorUrlState;
      const { attacker, target } = buildInputsFromZ(st, { codexLevel: 0, guildLevel: 0 });
      const atk = { ...attacker!, sheet: { atk: 5000, hp: 20000, buff_chance: 300 } };
      const report = buildDamageReport(atk, target!, data, {});
      for (const labels of dotSources(report.slots, 'Burst').values()) {
        const slots = labels.map(order);
        expect(slots).toEqual([...slots].sort((x, y) => x - y));
        if (labels.length > 1 && labels.some((l) => l.includes('Burst'))) checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, 60_000);

  it('poses par lancer : « ×N » sur chaque source, séparé quand le nombre diffère (Bell Cranel)', async () => {
    const data = await loadDamageTables();
    const run = (e: number) => {
      const st = {
        a: '2000095',
        g: 1,
        te: 'earth',
        tv: { hp: '500000', res: '1000' },
        e,
      } as CalculatorUrlState;
      const { attacker, target } = buildInputsFromZ(st, { codexLevel: 0, guildLevel: 0 });
      const atk = { ...attacker!, sheet: { atk: 4000 } };
      const report = buildDamageReport(atk, target!, data, {});
      const sources = dotSources(report.slots, 'Burst');
      return distinctDots(report.slots).map(
        (d) =>
          `${(sources.get(dotKey(d)) ?? []).join(', ')} | ${d.tooltipId} ${Math.round(d.applyProbability * 100)}%`,
      );
    };
    // EE +9 : jets contre la RES, 2 poses (S1, Burst 1) puis 3 (Bursts 2 et 3).
    expect(run(9)).toEqual([
      'S1 ×2 | 1 17%',
      'S3 ×2 | 1 100%',
      'S1 · Burst 2 ×3 | 1 25%',
      'S1 · Burst 3 ×3 | 1001 25%',
      'DA | 1001 100%',
    ]);
    // EE +10 : résistance ignorée, tout à 100 % : la ligne de l'infobulle 1
    // fusionne des sources ×2 et ×3, chacune garde son compte.
    expect(run(10)).toEqual([
      'S1 ×2, S1 · Burst 2 ×3, S3 ×2 | 1 100%',
      'S1 · Burst 3 ×3, DA | 1001 100%',
    ]);
  }, 60_000);
});
