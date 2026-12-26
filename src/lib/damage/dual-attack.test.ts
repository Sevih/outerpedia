/**
 * Ligne « Dual Attack » (`DA`) : le coup qu'un héros porte quand un allié
 * l'appelle. Règles lues dans le client (docs/specs/damage-formula.md § 18),
 * montants posés à la main (tables du jeu 1.4.23). Relevé en jeu : le Dual Attack
 * de Lambda contre Meteos (26/12/2026), rejoué coup par coup en fin de fichier.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import LZString from 'lz-string';
import lambdaMeteos from './fixtures/lambda-meteos-singularity-da.json';
import { buildDamageReport, type DamageData } from './inputs';
import { resolveGearGroups, resolveTalismanMainBuff } from './preset-gear';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

const report = (z: Partial<CalculatorUrlState>, target = {}) =>
  buildDamageReport(
    buildInputsFromZ({
      a: '2000089', // Caren : Eau, Striker, aucun effet propre au Dual Attack
      eo: 0,
      v: { atk: '10000', def: '5000', hp: '20000', critical_dmg: '300', speed: '200' },
      ...z,
    }).attacker!,
    { element: 'CET_LIGHT', stats: { def: 1000, hp: 1_000_000 }, boss: true, ...target },
    data,
    { trace: true },
  );
const line = (r: ReturnType<typeof report>, slot: string) =>
  r.slots.find((s) => s.slot === slot && s.burst === undefined)!;
const normal = (r: ReturnType<typeof report>, slot: string) =>
  line(r, slot).report.states[0].branches.find((b) => b.branch === 'normal')!;

describe('Dual Attack', () => {
  it('suit le niveau de Chain Passive : 1000 ‰ au niveau 1, 1200 ‰ au niveau 5', () => {
    const at = (DA?: number) =>
      normal(report(DA === undefined ? {} : { k: { DA } }), 'DA').totalDamage;
    expect(at(5) / at(1)).toBeCloseTo(1.2, 3);
    expect(at()).toBe(at(5)); // niveau max par défaut
    // Le niveau saisi ne touche aucune autre ligne.
    expect(normal(report({ k: { DA: 1 } }), 'S1').totalDamage).toBe(
      normal(report({}), 'S1').totalDamage,
    );
  });

  it('chaque héros a sa ligne ; sans chaîne de coups, elle le dit (Lisha, Lily)', () => {
    const missing: string[] = [];
    for (const id of Object.keys(data.characters.characters)) {
      const da = line(report({ a: id }), 'DA');
      expect(da, id).toBeDefined();
      if (da.hitsUnresolved) missing.push(id);
      else expect(normal(report({ a: id }), 'DA').totalDamage, id).toBeGreaterThan(0);
    }
    expect(missing).toEqual(['2000005', '2000011']);
  });

  // Gain attendu en ‰ dans la somme des buffs de dégâts (§ 9.1).
  it.each<[string, Partial<CalculatorUrlState>, number]>([
    ['EE de Sofia alliée', { al: [['2000006', 0, '', 0, 1, 0]] }, 200],
    ['Module Striker', { cm: 'ATTACKER_02_1' }, 500],
  ])('%s : sur le Dual Attack seul', (_, z, gain) => {
    const sum = (r: ReturnType<typeof report>, slot: string) =>
      Number(normal(r, slot).trace!.find((t) => t.ref === '§ 9.1')?.out ?? 0);
    const [on, off] = [report(z), report({})];
    expect(sum(on, 'DA') - sum(off, 'DA')).toBe(gain);
    for (const slot of ['S1', 'S2', 'S3'])
      expect(normal(on, slot).totalDamage, slot).toBe(normal(off, slot).totalDamage);
  });

  it('pose ses DoT, sans grossir la détonation du kit (Francesca)', () => {
    const r = report({ a: '2000015' });
    expect(line(r, 'DA').dots).toMatchObject([
      { buffId: '2000015_backup_1_1', type: 'BT_DOT_BLEED', poses: 2, turnDuration: 2 },
    ]);
    const s1 = line(r, 'S1').dots!.find((d) => d.type === 'BT_DOT_BLEED')!;
    expect(line(r, 'DA').dots![0].damagePerTick).toBe(s1.damagePerTick);
    const without = structuredClone(data);
    for (const sk of Object.values(without.characters.skills))
      if (sk.type.startsWith('SKT_BACKUP')) for (const l of sk.levels) l.buffIds = [];
    const { attacker } = buildInputsFromZ({ a: '2000015', v: { atk: '10000' } });
    const target = { element: 'CET_LIGHT', stats: { def: 1000 }, boss: true };
    const detonations = (d: DamageData) =>
      buildDamageReport(attacker!, target, d).slots.flatMap((x) => x.detonations ?? []);
    expect(detonations(data).length).toBeGreaterThan(0);
    expect(detonations(data)).toEqual(detonations(without));
  });

  it('lit la stat propre au Dual Attack (Snow : SPD)', () => {
    const at = (speed: string, slot: string) =>
      normal(report({ a: '2000003', v: { atk: '10000', hp: '20000', speed } }), slot);
    expect(at('300', 'DA').totalDamage).toBeGreaterThan(at('150', 'DA').totalDamage);
  });

  // Lambda appelée par Eva, sous Barrière : Meteos subit +100 % (déclaré).
  it('relevé en jeu : chaque coup de Lambda contre Meteos, au point près', () => {
    const state = JSON.parse(
      LZString.decompressFromEncodedURIComponent(lambdaMeteos.z),
    ) as CalculatorUrlState;
    const hits = (z: CalculatorUrlState) => {
      const { attacker, target } = buildInputsFromZ(z, {
        codexLevel: lambdaMeteos.codex,
        guildLevel: lambdaMeteos.guild,
        premiumHp: false,
        quirks: lambdaMeteos.quirks,
        resolvePreset: resolvePresetTarget,
        resolveGear: resolveGearGroups,
        resolveTalismanMain: resolveTalismanMainBuff,
      });
      return line(buildDamageReport(attacker!, target!, data), 'DA')
        .report.states[0].branches.find((b) => b.branch === 'critical')!
        .hits.map((h) => h.damage);
    };
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    expect(hits(state)).toEqual([9976, 9976, 9976, 9976, 9976, 9976, 39909]);
    expect(sum(hits({ ...state, cs: [] }))).toBe(86958);
  });
});
