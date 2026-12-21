/**
 * Resolver preset NODE (harnais § 4) — vérifie le câblage réel : encounters
 * committés, fiches monstre lues au disque, `statAt` partagé. Propriétés,
 * jamais de nombres recopiés d'un rendu.
 */
import { describe, expect, it } from 'vitest';
import type { EncountersFile } from '@contracts';
import encountersData from '../../../data/generated/encounters.json';
import { getMonster } from '@/lib/data/monsters';
import { loadDamageTables } from '@/lib/data/damage-tables';
import { buildDamageReport } from './inputs';
import { infiltrationOrder, resolvePresetTarget } from './preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';

const DUNGEONS = encountersData as unknown as EncountersFile;

/** Premier target constructible — la MÊME règle d'éligibilité que le wrapper
 *  (boss présent, fiche monstre connue, donjon non retiré). */
const ti = (() => {
  for (const [id, ref] of Object.entries(DUNGEONS)) {
    if (ref.retired) continue;
    const boss = ref.monsters?.find((m) => m.role === 'boss' && getMonster(m.id));
    if (boss) return `${id}:${boss.id}`;
  }
  return undefined;
})();

/** Premier RENFORT constructible (role add) — ciblable depuis le 06/08/2026
 *  (les vagues complètes du picker story, demande Sevih). */
const tiAdd = (() => {
  for (const [id, ref] of Object.entries(DUNGEONS)) {
    if (ref.retired) continue;
    const add = ref.monsters?.find((m) => m.role === 'add' && getMonster(m.id));
    if (add) return `${id}:${add.id}`;
  }
  return undefined;
})();

describe('resolvePresetTarget (node)', () => {
  it('résout un preset réel : élément + au moins une stat défensive > 0', () => {
    expect(ti).toBeDefined();
    const r = resolvePresetTarget(ti as string, 0);
    expect(r).toBeDefined();
    expect(r?.element).toBeTruthy();
    expect(Object.values(r?.stats ?? {}).some((v) => (v ?? 0) > 0)).toBe(true);
  });

  it('résout aussi un RENFORT (role add) — les vagues du picker story', () => {
    expect(tiAdd).toBeDefined();
    const r = resolvePresetTarget(tiAdd as string, 0);
    expect(r).toBeDefined();
    expect(r?.element).toBeTruthy();
    expect(Object.values(r?.stats ?? {}).some((v) => (v ?? 0) > 0)).toBe(true);
  });

  it('ATK, SPD et EFF du monstre suivent le rang (lues par quelques effets)', () => {
    const atk = (si: number) => resolvePresetTarget('75000105:60000005', si)!.stats;
    expect([0, 1, 3].map((si) => Math.floor(atk(si).atk! / 10))).toEqual([446, 460, 489]);
    expect(atk(0).speed).toBeGreaterThan(0);
    expect(atk(0).eff).toBeGreaterThan(0);
  });

  it('index de spawn hors bornes → clampé au dernier (comme l’UI)', () => {
    expect(resolvePresetTarget(ti as string, 9999)).toBeDefined();
  });

  it('id inconnu ou malformé → undefined, jamais de stats plausibles', () => {
    expect(resolvePresetTarget('inconnu:000', 0)).toBeUndefined();
    expect(resolvePresetTarget('sans-separateur', 0)).toBeUndefined();
  });
});

describe('world boss : PV max du boss = ceux du rang', () => {
  // `CCharacterData.MaxHP` lit `WorldBossGradeTemplet.MaxHP` du rang en scène
  // world boss (spec damage § 16.2) ; la barre du rang en vaut largeur = MaxHP + 1.
  it('chaque rang d’un boss de world boss donne hp = barre − 1', () => {
    let n = 0;
    for (const [id, ref] of Object.entries(DUNGEONS)) {
      if (ref.mode !== 'world_boss' || ref.retired) continue;
      for (const m of ref.monsters ?? []) {
        if (m.role !== 'boss' || !getMonster(m.id)) continue;
        const bars = (ref.ranks ?? []).map((r) => r.hp).filter((h): h is number => !!h);
        for (let si = 0; si < 20; si++) {
          const r = resolvePresetTarget(`${id}:${m.id}`, si);
          expect(r).toBeDefined();
          expect(bars).toContain((r!.stats.hp ?? 0) + 1);
          n++;
          const last = resolvePresetTarget(`${id}:${m.id}`, si + 1);
          if (JSON.stringify(last) === JSON.stringify(r)) break;
        }
      }
    }
    expect(n).toBeGreaterThan(0);
  });

  it('Aisla contre Harshna (Extreme League, rang SS) : pertes de PV au plafond du boss', async () => {
    // 3 % et 5 % de 3 999 999 PV dépassent le plafond de perte de PV du boss ;
    // sur les 102 836 PV de fiche, ils restaient dessous (sevih, 21/12).
    const data = await loadDamageTables();
    const st = { a: '2000123', ti: '55600004:4086030', si: 1 } as CalculatorUrlState;
    expect(resolvePresetTarget(st.ti!, 1)?.stats.hp).toBe(3_999_999);
    const { attacker, target } = buildInputsFromZ(st, {
      codexLevel: 0,
      guildLevel: 0,
      resolvePreset: resolvePresetTarget,
    });
    const report = buildDamageReport(attacker!, target!, data, {});
    const losses = report.slots.flatMap((s) => s.hpLosses ?? []);
    expect(losses.length).toBeGreaterThan(0);
    for (const h of losses) expect(h.capped).toBe(true);
  }, 60_000);
});

describe('infiltrationOrder — étage, zone, combat', () => {
  type Ref = EncountersFile[string];
  const ref = (infiltration: Ref['infiltration']): Ref => ({
    mode: 'irregular_infiltrate',
    name: { en: '' } as Ref['name'],
    infiltration,
  });
  const ev = { en: 'x' } as NonNullable<Ref['infiltration']>['event'];
  /** Les refs triées par la clé (tri stable, terme à terme, comme l'UI). */
  const sorted = (refs: Ref[]): Ref[] =>
    [...refs].sort((a, b) => {
      const oa = infiltrationOrder(a);
      const ob = infiltrationOrder(b);
      const i = oa.findIndex((v, j) => v !== ob[j]);
      return i < 0 ? 0 : oa[i] - ob[i];
    });

  it('les combats d’une zone par nœud, les zones par rang', () => {
    const a = ref({ floor: 1, zone: 1, node: 1105 });
    const b = ref({ floor: 1, zone: 1, node: 1101 });
    const c = ref({ floor: 1, zone: 2, node: 1202 });
    const d = ref({ floor: 1, zone: 1, node: 1103 });
    expect(sorted([c, a, b, d])).toEqual([b, d, a, c]);
  });

  it('les événements d’un étage après ses zones, entre eux dans l’ordre reçu', () => {
    const e1 = ref({ floor: 1, event: ev });
    const e2 = ref({ floor: 1, event: ev });
    const z = ref({ floor: 1, zone: 3, node: 1302 });
    expect(sorted([e1, z, e2])).toEqual([z, e1, e2]);
  });

  it('les étages croissants, un événement d’étage 1 avant une zone d’étage 2', () => {
    const f3 = ref({ floor: 3, zone: 1, node: 3101 });
    const f2 = ref({ floor: 2, zone: 1, node: 2102 });
    const e1 = ref({ floor: 1, event: ev });
    expect(sorted([f3, f2, e1])).toEqual([e1, f2, f3]);
  });
});
