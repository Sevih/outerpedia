/**
 * Tests par PROPRIÉTÉS (fast-check) : des règles qui valent pour tout scénario,
 * là où les fixtures ne couvrent que ce qui a été mesuré en jeu. Le générateur
 * tire un état `?z=` complet (héros, fiche, équipement, chips, alliés, procs
 * déclarés, quirks, cible preset ou manuelle) et passe par le même pont que
 * l'écran (`buildInputsFromZ` puis `buildDamageReport`).
 *
 * La graine est FIXE : la CI rejoue toujours les mêmes tirages. Chercher plus
 * large : `PBT_RUNS=5000 PBT_SEED=7 pnpm exec vitest run
 * src/lib/damage/properties.test.ts`. fast-check affiche graine, chemin et cas
 * réduit en cas d'échec.
 *
 * fast-check 5 : `fc.assert` rend une promesse. Sans `await`, le test passerait
 * sans rien vérifier.
 *
 * Les exceptions voulues par le jeu sont écartées dans la règle, avec leur
 * raison. Un écart à la spec encore ouvert est en `it.fails` à la fin : il
 * devient rouge le jour où le moteur est corrigé, son exception se retire
 * alors avec lui.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import buffsData from '../../../data/generated/damage/buffs.json';
import charactersData from '../../../data/generated/damage/characters.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import growthData from '../../../data/generated/damage/growth.json';
import targetsData from '../../../data/generated/damage/targets.json';
import encountersData from '../../../data/generated/encounters.json';
import setsData from '../../../data/generated/equipment/sets.json';
import { getAmuletFamilies, getWeaponFamilies } from '@/lib/data/equipment';
import { LEGACY_STAT_SLUGS } from '@/lib/stats';
import type { ActiveBuff } from './aggregate';
import {
  adjustLastHitDamage,
  calcCharacterSharedDamage,
  calcDamageCore,
  calcDamageDOT,
  checkResistThreshold,
} from './formula';
import {
  buildCombatStats,
  buildDamageReport,
  type DamageData,
  type DamageReportResult,
} from './inputs';
import { resolveGearGroups, resolveTalismanMainBuff, talismanMainBuffs } from './preset-gear';
import { resolvePresetTarget } from './preset-target';
import { enumerateBranches } from './report';
import { buildInputsFromZ, type CalculatorUrlState, upgradeUrlState } from './scenario';
import { sheetToCombatStat } from './sheet';
import type { DamageCoreInput } from './types';

const RUNS = Number(process.env.PBT_RUNS ?? 60);
const SEED = Number(process.env.PBT_SEED ?? 20261231);
/** Un tirage par défaut tient en quelques secondes ; une recherche, non. */
const TIMEOUT = 15_000 + RUNS * 200;

/** Chaque règle a SA graine, fixe (tirée de son nom) : une graine commune
 *  rejouerait les mêmes scénarios partout. */
const ruleSeed = () =>
  [...(expect.getState().currentTestName ?? '')].reduce(
    (h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) | 0,
    SEED,
  );
const params = () => ({ numRuns: RUNS, seed: ruleSeed() });
/** Les règles sur une seule fonction ne coûtent presque rien. */
const pureParams = () => ({ numRuns: RUNS * 10, seed: ruleSeed() });

// ── Données gelées : un calcul qui les modifierait lèverait ─────────────────

function deepFreeze<T>(o: T): T {
  if (o !== null && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}

const data = deepFreeze({
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
}) as unknown as DamageData;

// ── Générateur de scénarios ─────────────────────────────────────────────────

const HEROES = Object.keys(data.characters.characters);
const PRESETS = Object.entries(
  encountersData as unknown as Record<string, { monsters?: { id: string }[] }>,
).flatMap(([id, e]) => (e.monsters ?? []).map((m) => `${id}:${m.id}`));
const MAINS = talismanMainBuffs().map((m) => m.key);
const RAISES = ['atk', 'def', 'chd', 'pen', 'spd', 'eff'];
const LOWERS = RAISES.map((k) => `${k}_down`);

const int = (min: number, max: number) => fc.integer({ min, max });
/** Saisie entière, telle que l'écran la rend. */
const num = (min: number, max: number) => int(min, max).map(String);
/** Saisie en % au dixième, comme la fiche du jeu. */
const pct = (min: number, max: number) => int(min * 10, max * 10).map((n) => String(n / 10));
const opt = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: undefined });
const flag = opt(fc.constant(1 as const));

interface Scenario {
  z: CalculatorUrlState;
  codex: number;
  guild: number;
  quirks?: Record<string, number>;
}

const manualTarget = fc.record({
  g: fc.constant(1 as const),
  te: fc.constantFrom('fire', 'water', 'earth', 'light', 'dark'),
  tb: flag,
  tv: fc.record({
    hp: num(1000, 9_000_000),
    def: num(0, 6000),
    dmgRed: pct(0, 60),
    cdmgRed: pct(0, 60),
    res: num(0, 400),
    atk: num(0, 9000),
    speed: num(0, 300),
    eff: num(0, 300),
  }),
});
const presetTarget = fc.record({ ti: fc.constantFrom(...PRESETS), si: int(0, 12) });

/** Buffs du kit d'un héros : les ids que `ab` et `cs` peuvent déclarer. */
const kitBuffIds = (hero: string): string[] =>
  data.characters.characters[hero].skills.flatMap(
    (s) => data.characters.skills[s.id]?.levels[0]?.buffIds ?? [],
  );

const scenarioWith = (target: fc.Arbitrary<Partial<CalculatorUrlState>>): fc.Arbitrary<Scenario> =>
  fc
    .record({
      a: fc.constantFrom(...HEROES),
      x: opt(int(0, 8)),
      af: int(0, 100),
      lv: int(1, 120),
      k: fc.record({ S1: int(1, 5), S2: int(1, 5), S3: int(1, 5) }),
      w: opt(fc.constantFrom(...getWeaponFamilies().map((f) => f.slug))),
      y: int(0, 4),
      m: opt(fc.constantFrom(...getAmuletFamilies().map((f) => f.slug))),
      q: int(0, 4),
      s: fc.uniqueArray(fc.tuple(fc.constantFrom(...Object.keys(setsData)), int(0, 1)), {
        maxLength: 2,
        selector: ([id]) => id,
      }),
      t: flag,
      eo: opt(fc.constant(0 as const)),
      e: int(0, 10),
      tm: opt(fc.constantFrom(...MAINS)),
      v: fc.record({
        // Jamais sous le terme Codex (10 % de la base) : une fiche réelle le
        // contient, et la part restante deviendrait négative.
        atk: num(300, 9000),
        def: num(200, 6000),
        hp: num(3000, 60_000),
        speed: num(80, 320),
        critical_rate: pct(0, 100),
        critical_dmg: pct(150, 400),
        pierce_power_rate: pct(0, 80),
        damage_boost: pct(0, 100),
        buff_chance: num(0, 500),
      }),
      h: opt(num(1, 100)),
      th: opt(num(1, 100)),
      fm: flag,
      b: fc.subarray([...RAISES, ...LOWERS]),
      d: fc.subarray(['t_def', 't_def_down', 't_res', 't_res_down', 't_marked']),
      bk: flag,
      en: flag,
      n: opt(int(1, 4)),
      od: opt(int(0, 10)),
      db: opt(int(0, 10)),
      dd: opt(int(0, 10)),
      fa: opt(int(0, 3)),
      kn: opt(int(0, 5)),
      pn: opt(int(0, 2)),
      al: fc.array(
        fc.tuple(
          fc.constantFrom(...HEROES),
          int(0, 8),
          fc.constantFrom(...MAINS, ''),
          int(0, 10),
          int(0, 1),
          int(0, 1),
        ),
        { maxLength: 3 },
      ),
      target,
      declared: fc.array(int(0, 3), { minLength: 40, maxLength: 40 }),
      quirkLevel: fc.constantFrom(0, 5, 10),
      codex: int(0, 11),
      guild: int(0, 10),
    })
    .map(({ target: tgt, declared, quirkLevel, codex, guild, ...z }) => {
      const ids = new Set([z.a, ...z.al.map(([id]) => id)].flatMap(kitBuffIds));
      const ab: [string, number][] = [];
      const cs: string[] = [];
      [...ids].forEach((id, i) => {
        const pick = declared[i % declared.length];
        if (pick === 1) ab.push([id, 1 + (i % 3)]);
        if (pick === 2) cs.push(id);
      });
      return {
        // Un vrai état d'URL est du JSON : les champs absents n'y sont pas.
        z: JSON.parse(JSON.stringify({ ...z, ab, cs, ...tgt })) as CalculatorUrlState,
        codex,
        guild,
        ...(quirkLevel
          ? { quirks: Object.fromEntries(data.growth.awakening.map((n) => [n.id, quirkLevel])) }
          : {}),
      };
    });

const anyScenario = scenarioWith(fc.oneof(presetTarget, manualTarget));
const manualScenario = scenarioWith(manualTarget);

// ── Rejeu et comparaison ────────────────────────────────────────────────────

function report(s: Scenario): DamageReportResult {
  const { attacker, target, targetsHit } = buildInputsFromZ(s.z, {
    codexLevel: s.codex,
    guildLevel: s.guild,
    ...(s.quirks ? { quirks: s.quirks } : {}),
    resolvePreset: resolvePresetTarget,
    resolveGear: resolveGearGroups,
    resolveTalismanMain: resolveTalismanMainBuff,
  });
  if (!attacker || !target) throw new Error('scénario non résolu');
  return buildDamageReport(deepFreeze(attacker), deepFreeze(target), data, {
    includeMissBranch: true,
    ...(targetsHit !== undefined ? { targetsHit } : {}),
  });
}

/** Les lignes d'un rapport, par slot, burst, état et branche. */
function linesOf(r: DamageReportResult): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of r.slots)
    for (const st of s.report.states)
      for (const b of st.branches)
        out.set(`${s.slot}b${s.burst ?? 0}#${st.chain} ${b.branch}`, b.totalDamage);
  return out;
}

/** Chance de critique par ligne : le taux critique joue sur elle et sur la
 *  moyenne, jamais sur les dégâts d'une branche. */
function critChancesOf(r: DamageReportResult): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of r.slots)
    for (const st of s.report.states)
      out.set(
        `${s.slot}b${s.burst ?? 0}#${st.chain}`,
        st.branches.find((b) => b.branch === 'critical')?.probability ?? 0,
      );
  return out;
}

/** Chaque ligne de `low` existe dans `high` et n'y fait pas moins de dégâts. */
function expectNeverLower(low: DamageReportResult, high: DamageReportResult, what: string): void {
  const h = linesOf(high);
  for (const [key, damage] of linesOf(low)) {
    expect(h.get(key), `${what} : la ligne ${key} disparaît`).toBeDefined();
    expect(h.get(key)!, `${what} : ${key}`).toBeGreaterThanOrEqual(damage);
  }
}

const withSheet = (s: Scenario, slug: string, value: number): Scenario => ({
  ...s,
  z: { ...s.z, v: { ...s.z.v, [slug]: String(value) } },
});
const withTarget = (s: Scenario, key: string, value: number): Scenario => ({
  ...s,
  z: { ...s.z, tv: { ...s.z.tv, [key]: String(value) } },
});
const withChip = (s: Scenario, side: 'b' | 'd', chip: string): Scenario => ({
  ...s,
  z: { ...s.z, [side]: [...(s.z[side] ?? []).filter((k) => k !== chip), chip] },
});
const withoutChip = (s: Scenario, side: 'b' | 'd', chip: string): Scenario => ({
  ...s,
  z: { ...s.z, [side]: (s.z[side] ?? []).filter((k) => k !== chip) },
});

interface Entry {
  side: string;
  active: boolean;
  callers?: string[];
  buff: ActiveBuff;
}
const activeEntries = (r: DamageReportResult): Entry[] =>
  [
    r.gearPassives,
    r.kitPassives,
    r.quirkPassives,
    r.chaosPassives,
    r.allyPassives,
    r.bossPassives,
  ].flatMap((i) => ((i?.entries ?? []) as Entry[]).filter((e) => e.active));

// ── Règles sur le calcul complet ────────────────────────────────────────────

describe('propriétés du calcul complet', { timeout: TIMEOUT }, () => {
  it('dégâts entiers et ≥ 1, taux ≥ 300 ‰, probabilités à 1, moyenne entre min et max', async () => {
    await fc.assert(
      fc.property(anyScenario, (s) => {
        for (const slot of report(s).slots)
          for (const st of slot.report.states) {
            // Cible invincible (§ 7) : aucune branche, aucun dégât.
            if (slot.report.defenderInvincible) {
              expect(st.branches).toEqual([]);
              expect(st.expectedDamage).toBe(0);
              continue;
            }
            for (const b of st.branches) {
              expect(Number.isSafeInteger(b.totalDamage)).toBe(true);
              expect(b.totalDamage).toBeGreaterThanOrEqual(1);
              expect(b.damageRate).toBeGreaterThanOrEqual(300);
              expect(b.hits.reduce((sum, h) => sum + h.damage, 0)).toBe(b.totalDamage);
            }
            const possible = st.branches.filter((b) => b.probability > 0);
            const totals = possible.map((b) => b.totalDamage);
            expect(possible.reduce((p, b) => p + b.probability, 0)).toBeCloseTo(1, 9);
            // Marge : l'espérance est une somme de flottants.
            expect(st.expectedDamage).toBeGreaterThanOrEqual(Math.min(...totals) * (1 - 1e-9));
            expect(st.expectedDamage).toBeLessThanOrEqual(Math.max(...totals) * (1 + 1e-9));
          }
      }),
      params(),
    );
  });

  // Entrées et tables sont gelées (`deepFreeze`) : les modifier lèverait. La
  // page met le lien à niveau avant de le lire (`applyZ`), le pont aussi : un
  // lien d'avant C27 (anciens slugs de stat) rend le rapport d'un lien neuf.
  it('un lien mis à niveau, ancien ou neuf, rend le même rapport', async () => {
    const legacy = Object.fromEntries(
      Object.entries(LEGACY_STAT_SLUGS).map(([old, slug]) => [slug, old]),
    );
    const toLegacy = (slug: string) => legacy[slug] ?? slug;
    await fc.assert(
      fc.property(anyScenario, (s) => {
        const { v = {}, tm, al = [] } = s.z;
        const old: CalculatorUrlState = {
          ...s.z,
          v: Object.fromEntries(Object.entries(v).map(([slug, value]) => [toLegacy(slug), value])),
          ...(tm !== undefined ? { tm: toLegacy(tm) } : {}),
          al: al.map(([id, x, main, ...rest]) => [id, x, toLegacy(main), ...rest]) as typeof al,
        };
        expect(old.v).toHaveProperty('dmg_boost');
        const expected = report(s);
        expect(upgradeUrlState(old)).toEqual(s.z);
        for (const z of [old, upgradeUrlState(old), upgradeUrlState(s.z)])
          expect(report({ ...s, z })).toEqual(expected);
      }),
      params(),
    );
  });

  // Les PV se testent à PV pleins : sous 100 %, `floor(PV max × %)` peut faire
  // bouger d'un ‰ un bonus « PV perdus » (Naru Kang 2000024, sets Revenge et
  // Patience). C'est l'arrondi de la saisie en %, pas une perte de dégâts.
  it.each([
    ['atk', 137],
    ['def', 211],
    ['hp', 2000],
    ['speed', 20],
    ['critical_rate', 5],
    ['critical_dmg', 13],
    ['pierce_power_rate', 5],
    ['damage_boost', 4],
    ['buff_chance', 50],
  ])('plus de %s sur la fiche ne baisse jamais les dégâts', async (slug, step) => {
    await fc.assert(
      fc.property(anyScenario, (drawn) => {
        const s = slug === 'hp' ? { ...drawn, z: { ...drawn.z, h: '100' } } : drawn;
        const more = Math.round((Number(s.z.v![slug]) + step) * 10) / 10;
        const [low, high] = [report(s), report(withSheet(s, slug, more))];
        expectNeverLower(low, high, `${slug} +${step}`);
        const chances = critChancesOf(high);
        for (const [key, chance] of critChancesOf(low)) {
          if (slug === 'critical_rate') expect(chances.get(key)).toBeGreaterThanOrEqual(chance);
          else expect(chances.get(key)).toBe(chance);
        }
      }),
      params(),
    );
  });

  it.each([
    ['def', 300],
    ['dmgRed', 3],
    ['cdmgRed', 5],
  ])('plus de %s chez la cible n’augmente jamais les dégâts', async (key, step) => {
    await fc.assert(
      fc.property(manualScenario, (s) => {
        const more = Math.round((Number(s.z.tv![key]) + step) * 10) / 10;
        expectNeverLower(report(withTarget(s, key, more)), report(s), `cible ${key} +${step}`);
      }),
      params(),
    );
  });

  it('un buff coché sur l’attaquant ne baisse jamais les dégâts, un débuff ne les augmente jamais', async () => {
    await fc.assert(
      fc.property(anyScenario, fc.constantFrom(...RAISES, ...LOWERS), (s, chip) => {
        const off = report(withoutChip(s, 'b', chip));
        const on = report(withChip(s, 'b', chip));
        if (RAISES.includes(chip)) expectNeverLower(off, on, `chip ${chip}`);
        else expectNeverLower(on, off, `chip ${chip}`);
      }),
      params(),
    );
  });

  it('cible marquée ou DEF réduite : jamais moins de dégâts ; DEF augmentée : jamais plus', async () => {
    await fc.assert(
      fc.property(anyScenario, fc.constantFrom('t_marked', 't_def_down', 't_def'), (s, chip) => {
        const off = report(withoutChip(s, 'd', chip));
        const on = report(withChip(s, 'd', chip));
        if (chip !== 't_def') {
          expectNeverLower(off, on, `chip ${chip}`);
          return;
        }
        // Voulu par le jeu (§ 14.1) : une cible qui porte un
        // BT_STAT_BUFF_ENHANCE sous −1000 ‰ retourne ses buffs de stat, sa DEF
        // baisse donc quand on la lui augmente (monstre 4086036, −3000 ‰).
        const reversed = activeEntries(on).some(
          (e) =>
            e.side === 'defender' &&
            e.buff.type === 'BT_STAT_BUFF_ENHANCE' &&
            (e.buff.value ?? 0) < -1000,
        );
        if (!reversed) expectNeverLower(on, off, 'chip t_def');
      }),
      params(),
    );
  });

  it('plus de RES chez la cible ne facilite jamais la pose d’un DoT, plus d’efficacité ne la gêne jamais', async () => {
    // Par effet : une chip de débuff peut en échanger un contre un autre
    // (« si la cible porte un débuff »), on compare ceux des deux côtés.
    const chances = (s: Scenario) =>
      new Map(
        report(s).slots.flatMap((l) =>
          [...(l.dots ?? []), ...(l.hpLosses ?? [])].map(
            (d) => [`${l.slot}b${l.burst ?? 0} ${d.buffId}`, d.applyProbability] as const,
          ),
        ),
      );
    const expectOrdered = (low: Scenario, high: Scenario, what: string) => {
      const h = chances(high);
      for (const [key, chance] of chances(low))
        expect(h.get(key) ?? 1, `${what} : ${key}`).toBeGreaterThanOrEqual(chance);
    };
    await fc.assert(
      fc.property(manualScenario, int(1, 200), (s, step) => {
        const res = Number(s.z.tv!.res) + step;
        const eff = Number(s.z.v!.buff_chance) + step;
        expectOrdered(withTarget(s, 'res', res), s, `RES +${step}`);
        expectOrdered(s, withSheet(s, 'buff_chance', eff), `efficacité +${step}`);
        const plain = withoutChip(withoutChip(s, 'd', 't_res'), 'd', 't_res_down');
        expectOrdered(withChip(plain, 'd', 't_res'), plain, 'chip t_res');
        expectOrdered(plain, withChip(plain, 'd', 't_res_down'), 'chip t_res_down');
      }),
      params(),
    );
  });

  it('un coup critique ne fait jamais moins qu’un coup normal, un coup manqué jamais plus', async () => {
    await fc.assert(
      fc.property(anyScenario, (s) => {
        const r = report(s);
        // Voulu par le jeu : BT_DMG_NOT_CRITICAL ne sert que les coups non
        // critiques (Glorious Radiance Legacy), et des dégâts critiques tombés
        // sous 100 % après réduction de la cible font un critique plus faible
        // (le critique REMPLACE le taux de 1000 ‰, § 7).
        const critCanBeWeaker =
          activeEntries(r).some((e) => e.buff.type === 'BT_DMG_NOT_CRITICAL') ||
          (r.combatStats.critical_dmg ?? 0) - (r.targetStats.cdmgRed ?? 0) < 1000;
        const lines = linesOf(r);
        for (const [key, damage] of lines) {
          if (!key.endsWith(' normal')) continue;
          const of = (branch: string) => lines.get(key.replace(/normal$/, branch));
          expect(of('miss')).toBeLessThanOrEqual(damage);
          const crit = of('critical');
          if (crit !== undefined && !critCanBeWeaker)
            expect(crit, key).toBeGreaterThanOrEqual(damage);
        }
      }),
      params(),
    );
  });

  it('au-delà de 100 % de pénétration ou de taux critique, la fiche n’apporte plus rien', async () => {
    await fc.assert(
      fc.property(
        anyScenario,
        fc.constantFrom('pierce_power_rate', 'critical_rate'),
        int(1, 100),
        (drawn, slug, extra) => {
          // Sans le débuff de Pénétration, qui ferait repasser sous 100 %.
          const s = withoutChip(drawn, 'b', 'pen_down');
          const capped = report(withSheet(s, slug, 100));
          const overReport = report(withSheet(s, slug, 100 + extra));
          const over = linesOf(overReport);
          for (const [key, damage] of linesOf(capped)) expect(over.get(key)).toBe(damage);
          expect(critChancesOf(overReport)).toEqual(critChancesOf(capped));
        },
      ),
      params(),
    );
  });
});

// ── Règles sur les fonctions de la formule ──────────────────────────────────

const core: fc.Arbitrary<DamageCoreInput> = fc.record({
  attackStat: int(0, 60_000),
  skillFactor: int(1, 6000),
  piercePowerRate: int(0, 1500),
  piercePower: int(0, 5000),
  defense: int(0, 100_000),
  damageFactor: int(1, 2000),
  damageRate: int(300, 12_000),
  defenderMarked: fc.boolean(),
  elementalRate: fc.constantFrom(800, 1000, 1200, 1350),
  isMissed: fc.boolean(),
  finalReduceRate: int(0, 1200),
});

describe('propriétés de la formule', () => {
  it.each([
    ['attackStat', 1],
    ['skillFactor', 1],
    ['damageFactor', 1],
    ['damageRate', 1],
    ['piercePowerRate', 1],
    ['piercePower', 1],
    ['defense', -1],
    ['finalReduceRate', -1],
  ] as const)('cœur : %s dans un seul sens, au point près', async (key, dir) => {
    await fc.assert(
      fc.property(core, int(1, 500), (input, step) => {
        const moved = calcDamageCore({ ...input, [key]: input[key]! + step });
        const damage = calcDamageCore(input);
        expect(damage).toBeGreaterThanOrEqual(1);
        expect(dir * (moved - damage)).toBeGreaterThanOrEqual(0);
      }),
      pureParams(),
    );
  });

  it('cœur : à 100 % de pénétration, la DEF ne compte plus', async () => {
    await fc.assert(
      fc.property(core, int(0, 500), int(0, 100_000), (input, over, defense) => {
        const at = (piercePowerRate: number, def: number) =>
          calcDamageCore({ ...input, piercePowerRate, defense: def });
        expect(at(1000 + over, defense)).toBe(at(1000, input.defense));
      }),
      pureParams(),
    );
  });

  // Le calcul complet n'a jamais d'esquive côté cible : elle se teste ici.
  it('branches : probabilités entre 0 et 1, de somme 1, esquive comprise', async () => {
    await fc.assert(
      fc.property(int(0, 1500), int(0, 1500), fc.boolean(), (criticalRate, avoid, cannotCrit) => {
        const branches = enumerateBranches({ criticalRate }, { avoid }, false, true, cannotCrit);
        for (const b of branches) {
          expect(b.probability).toBeGreaterThanOrEqual(0);
          expect(b.probability).toBeLessThanOrEqual(1);
        }
        expect(branches.reduce((p, b) => p + b.probability, 0)).toBeCloseTo(1, 9);
        expect(branches.some((b) => b.branch === 'critical')).toBe(!cannotCrit);
      }),
      pureParams(),
    );
  });

  it('dernier coup : le total est atteint, jamais raboté', async () => {
    await fc.assert(
      fc.property(int(0, 1e6), int(0, 1e6), int(1, 1e6), (total, before, hit) => {
        const last = adjustLastHitDamage(total, before, hit);
        expect(last).toBeGreaterThanOrEqual(hit);
        expect(before + last).toBe(Math.max(total, before + hit));
      }),
      pureParams(),
    );
  });

  it('DoT : jamais négatif, monotone, réduction plafonnée à 90 %', async () => {
    await fc.assert(
      fc.property(core, int(0, 5000), int(0, 900), int(1, 400), (c, attackRate, reduce, step) => {
        const tick = (dmgReduceRate: number, defense = c.defense, statValue = c.attackStat) =>
          calcDamageDOT({ ...c, attackRate, dmgReduceRate, defense, statValue });
        const base = tick(reduce);
        expect(base).toBeGreaterThanOrEqual(0);
        expect(tick(reduce + step)).toBeLessThanOrEqual(base);
        expect(tick(reduce, c.defense + step)).toBeLessThanOrEqual(base);
        expect(tick(reduce, c.defense, c.attackStat + step)).toBeGreaterThanOrEqual(base);
        expect(tick(900 + step)).toBe(tick(900));
      }),
      pureParams(),
    );
  });

  it('résistance : seuil entre 0 et 1000, croissant avec la RES, décroissant avec l’efficacité', async () => {
    await fc.assert(
      fc.property(int(0, 3000), int(0, 3000), int(1, 200), (eff, res, step) => {
        const t = checkResistThreshold(eff, res);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1000);
        expect(checkResistThreshold(eff, res + step)).toBeGreaterThanOrEqual(t);
        expect(checkResistThreshold(eff + step, res)).toBeLessThanOrEqual(t);
      }),
      pureParams(),
    );
  });

  it('partage de dégâts : rien ne se crée ni ne se perd', async () => {
    await fc.assert(
      fc.property(
        int(0, 5_000_000),
        fc.array(int(0, 250), { maxLength: 3 }),
        opt(int(0, 1000)),
        (damage, multi, single) => {
          const r = calcCharacterSharedDamage(damage, multi, single);
          const shared = r.multiShared.reduce((a, b) => a + b, 0) + r.singleShared;
          expect(r.remaining).toBeGreaterThanOrEqual(0);
          expect(r.remaining + shared).toBe(damage);
        },
      ),
      pureParams(),
    );
  });

  it('sans buff de combat, la stat de combat est exactement celle de la fiche', async () => {
    await fc.assert(
      fc.property(
        int(0, 2000),
        int(0, 100),
        int(0, 60_000),
        int(0, 1500),
        (baseValue, archiveRatePermille, sub, premiumRatePermille) => {
          // La fiche vient d'un sous-total entier : toutes les valeurs ne sont
          // pas atteignables (à +100 % de premium, elle est toujours paire).
          const sheetValue =
            Math.trunc((sub * (1000 + premiumRatePermille)) / 1000) +
            Math.trunc((baseValue * archiveRatePermille) / 1000);
          const combat = sheetToCombatStat({
            sheetValue,
            baseValue,
            archiveRatePermille,
            buffValue: 0,
            buffValueRate: 0,
            premiumRatePermille,
          });
          expect(combat).toBe(sheetValue);
        },
      ),
      pureParams(),
    );
  });
});

// ── Écarts à la spec trouvés par ces règles ─────────────────────────────────

describe('cas chiffrés des écarts trouvés le 31/12/2026', () => {
  const base = (a: string, z: Partial<CalculatorUrlState>): Scenario => ({
    z: {
      a,
      v: {
        atk: '5000',
        def: '2000',
        hp: '20000',
        speed: '200',
        critical_rate: '100',
        critical_dmg: '250',
        pierce_power_rate: '20',
        damage_boost: '20',
      },
      ...z,
    },
    codex: 0,
    guild: 0,
  });
  const manual: Partial<CalculatorUrlState> = {
    g: 1,
    te: 'light',
    tb: 1,
    tv: { hp: '1000000', def: '2000' },
  };
  const damageOf = (s: Scenario, slot: string, branch = 'normal'): number | undefined =>
    report(s)
      .slots.find((l) => l.slot === slot)
      ?.report.states[0].branches.find((b) => b.branch === branch)?.totalDamage;

  // § 3 : la DEF −50 % que le S3 de Rhona pose au lancement s'additionne aux
  // autres taux de DEF de la cible. Cocher « DEF réduite », le même débuff
  // (il ne se cumule pas avec lui), ne change donc rien.
  it.each([
    ['cible manuelle, DEF augmentée cochée', { ...manual, d: ['t_def'] }, 11725],
    ['Vlada Assault Suit 4244006, DEF +1000 % de fiche', { ti: '74000246:4244006', si: 0 }, 9607],
  ])('Rhona 2000008, S3 : %s', (_, z, expected) => {
    const s = base('2000008', z);
    expect(damageOf(s, 'S3')).toBe(expected);
    expect(damageOf(withChip(s, 'd', 't_def_down'), 'S3')).toBe(expected);
  });

  // Même règle pour un plat : la RES −40 de l'EE d'Eliza se retire AVANT la
  // hausse de 100 %. (200 − 40) × 2 = 320 de RES, contre 100 d'efficacité.
  it('Eliza 2000035, EE au maximum : la RES qu’elle retire compte avant « RES augmentée »', () => {
    const s = base('2000035', {
      ...manual,
      e: 10,
      tv: { ...manual.tv, res: '200' },
      d: ['t_res'],
    });
    const dot = report(withSheet(s, 'buff_chance', 100))
      .slots.find((l) => l.slot === 'DA')
      ?.dots?.find((d) => d.buffId === '2000035_backup_1_1');
    expect(dot?.applyProbability).toBeCloseTo(0.3127, 4);
  });

  // § 16 (`SetFinalValue`) : le taux critique final est borné à 1000 ‰, et
  // 2000067_2_6 en tire 50 % en dégâts. Tamara porte le total à 1590 ‰.
  it('Regina 2000067, S1 : son bonus tiré du taux critique s’arrête à 100 %', () => {
    const alone = base('2000067', manual);
    const withTamara = base('2000067', {
      ...manual,
      al: [['2000060', 0, 'critical_rate', 10, 0, 0]],
      ab: [['2000060_2_1', 1]],
    });
    for (const s of [alone, withTamara, withSheet(alone, 'critical_rate', 130)]) {
      expect(report(s).combatStats.critical_rate).toBe(1000);
      expect(damageOf(s, 'S1')).toBe(5230);
      expect(damageOf(s, 'S1', 'critical')).toBe(9846);
    }
  });

  // L'ordre de § 16 : le surplus d'un passif est perdu à la première borne,
  // la baisse active se retire donc de 100 %.
  it('taux critique : passifs, borne, actifs, borne finale', () => {
    const crit = (value: number, more: Partial<ActiveBuff> = {}): ActiveBuff => ({
      type: 'BT_STAT',
      stat: 'ST_CRITICAL_RATE',
      applyingType: 'OAT_ADD',
      value,
      ...more,
    });
    const final = (sheet: number, buffs: ActiveBuff[]) =>
      buildCombatStats(
        {
          id: '2000067',
          level: 100,
          affinityLevel: 0,
          codexLevel: 0,
          sheet: { critical_rate: sheet },
          skillLevels: {},
        },
        data.characters.characters['2000067'],
        data.growth,
        buffs,
      ).critical_rate;
    const passive = { passive: true } as const;
    expect(final(900, [crit(400, passive), crit(-500)])).toBe(500);
    expect(final(900, [crit(400), crit(-500)])).toBe(800);
    expect(final(900, [crit(400), crit(-1000, { applyingType: 'OAT_RATE' })])).toBe(0);
    expect(final(300, [crit(-600, passive), crit(200)])).toBe(200);
  });
});
