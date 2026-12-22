/**
 * Réglages de scénario que lisent les passifs des héros : lieu du combat
 * (tour), classe de la cible, comparaison de stats, marqueurs à stacks,
 * alliés tombés, victimes, débuffs de cible à valeur propre. Valeurs attendues
 * tirées des tables (buffs.json) et des descriptions du jeu.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import { resolveGearGroups, resolveTalismanMainBuff } from './preset-gear';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';
import {
  buildDamageReport,
  countLaunchSelfBuffs,
  type AttackerBuildInput,
  type DamageData,
  type DamageReportResult,
  type TargetBuildInput,
} from './inputs';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

const run = (
  id: string,
  over: Partial<AttackerBuildInput> = {},
  tgt: Partial<TargetBuildInput> = {},
): DamageReportResult =>
  buildDamageReport(
    {
      id,
      level: 120,
      affinityLevel: 0,
      codexLevel: 0,
      skillLevels: {},
      sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 2000 },
      ...over,
    },
    { element: 'fire', stats: { hp: 5_000_000, def: 2000, dmgRed: 500 }, boss: true, ...tgt },
    data,
    { trace: true },
  );
/** Somme ‰ d'un paragraphe de la formule sur une ligne (§ 9.1 infligés, § 9.2
 *  réductions de la cible). */
const sum = (r: DamageReportResult, ref: string, slot = 'S3'): number =>
  r.slots
    .find((s) => s.slot === slot && s.burst === undefined)!
    .report.states[0].branches[0].trace!.find((t) => t.ref === ref)!.out;
const dealt = (r: DamageReportResult, slot?: string) => sum(r, '§ 9.1', slot);

const SIGMA = '2000052';
const REY = '2000087';
const ANARKY = '2000116';
const DOMINE = '2000112';
const LAMBDA = '2000124';
const SWEETHEART_LUNA = '2000125';
const ASTEI = '2000059';
const DEMIURGE_LUNA = '2000119';
const SAERAN = '2000129';
const ALICE = '2000020';
const TITIA = '2000122';

describe('lieu du combat : tour', () => {
  it('Santa Sweetheart Luna : +20 % de DMG Increase par stack, dix au plus', () => {
    const at = (n: number) => run(SWEETHEART_LUNA, { buffStacks: { '2000125_2_0_1': n } });
    const boost = (n: number) => at(n).combatStats.damage_boost ?? 0;
    expect(boost(1) - boost(0)).toBe(200);
    expect(boost(10) - boost(0)).toBe(2000);
    expect(boost(99)).toBe(boost(10));
    expect(at(0).kitPassives!.dynamic.find((d) => d.buffId === '2000125_2_0_1')).toMatchObject({
      side: 'attacker',
      maxStacks: 10,
    });
  });

  it('Sigma : +150 % de dégâts et taux critique +20 % en tour seulement', () => {
    const field = run(SIGMA);
    for (const mode of ['tower', 'tower_hard', 'tower_element']) {
      const tower = run(SIGMA, {}, { mode });
      expect(dealt(tower) - dealt(field)).toBe(1500);
      expect(tower.combatStats.critical_rate - field.combatStats.critical_rate).toBe(200);
    }
    expect(dealt(run(SIGMA, {}, { mode: 'world_boss' }))).toBe(dealt(field));
  });
});

describe('cible : classe et comparaison de stats', () => {
  const healer = Object.values(data.targets!.targets).find((t) => t.class === 'CCT_PRIEST')!.id;
  const striker = Object.values(data.targets!.targets).find((t) => t.class === 'CCT_ATTACKER')!.id;
  const ee = { gear: { ee: { enchant: 10 } } };

  it('Rey : bonus contre un Healer, jugé sur la classe du monstre choisi', () => {
    const on = (monsterId: string) =>
      run(REY, ee, { monsterId }).gearPassives!.entries.find(
        (e) => e.buffId === 'BID_CEQUIP_2000087_1',
      )!;
    expect(on(healer)).toMatchObject({ active: true, condition: 'TARGET_CLASS' });
    expect(on(striker).active).toBe(false);
  });

  it('Rey : cible manuelle, classe inconnue, la condition se déclare', () => {
    const id = 'BID_CEQUIP_2000087_1';
    const e = (over = {}) =>
      run(REY, { ...ee, ...over }).gearPassives!.entries.find((x) => x.buffId === id)!;
    expect(e()).toMatchObject({ stateful: true, active: false, conditionValue: 5 });
    expect(e({ metConditions: [id] }).active).toBe(true);
  });

  it('Anarky (DEF) et Gnosis Domine (VIT) : déclarées, jamais devinées', () => {
    const pierce = (metConditions: string[]) =>
      run(ANARKY, { ...ee, metConditions }).gearPassives!.entries.find(
        (e) => e.buffId === 'BID_CEQUIP_2000116_ADD',
      )!;
    expect(pierce([])).toMatchObject({ stateful: true, active: false, conditionValue: 5 });
    expect(pierce(['BID_CEQUIP_2000116_ADD']).active).toBe(true);
    const id = 'trancendent_8_2000112_5';
    expect(dealt(run(DOMINE, { metConditions: [id] })) - dealt(run(DOMINE))).toBe(500);
  });
});

describe('compteurs et marqueurs', () => {
  it('Demiurge Lambda : ses stacks donnent des stats, et +100 % contre un boss au plafond', () => {
    const at = (n: number, ee = false) =>
      run(LAMBDA, {
        buffStacks: { '2000124_2_1': n },
        ...(ee ? { gear: { ee: { enchant: 10 } } } : {}),
      });
    const boost = (n: number) => at(n).combatStats.damage_boost ?? 0;
    expect(boost(4) - boost(0)).toBe(200);
    expect(boost(99)).toBe(boost(10));
    expect(dealt(at(9))).toBe(dealt(at(0)));
    expect(dealt(at(10)) - dealt(at(9))).toBe(1000);
    // EE : +5 % d'ATK par stack.
    expect(at(10, true).combatStats.atk / at(0, true).combatStats.atk).toBeCloseTo(1.5, 3);
    // Le compteur se déclare sous le nom du skill, sans case en double.
    expect(at(0).kitPassives!.dynamic.find((d) => d.buffId === '2000124_2_1')).toMatchObject({
      side: 'attacker',
      maxStacks: 10,
    });
    expect(at(0).kitPassives!.entries.some((e) => e.stateful)).toBe(false);
  });

  it('Santa Sweetheart Luna alliée : ses stacks sont les siens, l’état se déclare', () => {
    const id = '2000125_2_0_4';
    const e = (metConditions: string[]) =>
      run(ALICE, { allies: [{ id: '2000125' }], metConditions }).allyPassives!.entries.find(
        (x) => x.buffId === id,
      )!;
    expect(e([])).toMatchObject({ stateful: true, active: false });
    expect(e([id]).active).toBe(true);
  });

  it('Demiurge Astei : rien sans victime, un stack par tour avec victime', () => {
    const at = (killCount?: number) => dealt(run(ASTEI, killCount ? { killCount } : {}));
    const row = run(ASTEI, {}).kitPassives!.entries.find(
      (e) => e.buff.type === 'BT_DMG_KILL_COUNT_STACK',
    )!;
    expect(row.buff.stacks).toBe(0);
    expect(at(1) - at()).toBe(50);
    expect(at(10) - at()).toBe(500);
  });

  it('Demiurge Luna transformée : +50 % par allié en moins, sans rien déclarer', () => {
    const at = (fallenAllies: number) =>
      dealt(run(DEMIURGE_LUNA, { fallenAllies, transformed: true }));
    expect(at(3) - at(0)).toBe(1500);
    expect(at(1) - at(0)).toBe(500);
  });

  it('Demiurge Saeran : +20 % par débuff de la cible, +200 % au plus', () => {
    const at = (debuffCount: number) => dealt(run(SAERAN, {}, { debuffCount }), 'S1');
    expect(at(5) - at(0)).toBe(1000);
    expect(at(20) - at(0)).toBe(2000);
  });
});

describe('débuffs de cible à valeur propre, déclarés par leur skill', () => {
  it('Alice : −20 % de réduction de dégâts sur la cible', () => {
    const id = '2000020_3_3';
    const at = (n: number) => sum(run(ALICE, { buffStacks: { [id]: n } }), '§ 9.2');
    expect(at(1) - at(0)).toBe(-200);
    expect(at(9)).toBe(at(1));
  });

  it('Titia : −15 % par stack sur la stat de la cible, 5 au plus', () => {
    const id = '2000122_3_1';
    const red = (n: number) => run(TITIA, { buffStacks: { [id]: n } }).targetStats.dmgRed;
    expect(red(0)).toBe(500);
    expect(red(2)).toBe(200);
    expect(red(9)).toBe(red(5));
  });
});

describe('portée du skill', () => {
  const range = (id: string, type: string) =>
    data.characters.characters[id].skills
      .map((s) => data.characters.skills[s.id])
      .find((s) => s.type === type)!.rangeType;
  const AIS = '2000096';
  const SWITCH = '2000096_3_4';
  const BRIAREOS = ['1031', 'BID_IRREGULAR_UO_WEAPON_4'];
  const SUREFIRE = ['1001', 'BID_ITEM_UO_WEAPON_01'];
  const weapon = (group: string): Partial<AttackerBuildInput> => ({
    gear: { weapon: { groups: [group], tier: 4 } },
  });

  it('Ais Wallenstein : S3 monocible, sur toute l’équipe une fois sa case cochée', () => {
    expect(range(AIS, 'SKT_ULTIMATE')).toBe('SINGLE');
    const e = run(AIS).kitPassives!.entries.find((x) => x.buffId === SWITCH)!;
    expect(e).toMatchObject({ stateful: true, active: false, callers: ['SKT_ULTIMATE'] });
  });

  it('les armes à portée ne jouent que sur les skills de cette portée', () => {
    const callers = ([group, buffId]: string[], metConditions: string[] = [], id = AIS) =>
      run(id, { ...weapon(group), metConditions }).gearPassives!.entries.find(
        (e) => e.buffId === buffId,
      )!.callers;
    expect(callers(SUREFIRE)).toContain('SKT_ULTIMATE');
    expect(callers(SUREFIRE, [SWITCH])).not.toContain('SKT_ULTIMATE');
    // Core Fusion Lisha : S2 sur deux cibles, monocible une fois le buff là —
    // trop tard pour un buff de début de skill.
    expect(callers(SUREFIRE, ['2700005_2_2'], '2700005')).not.toContain('SKT_SECOND');
    expect(callers(BRIAREOS)).not.toContain('SKT_ULTIMATE');
    expect(callers(BRIAREOS, [SWITCH])).toContain('SKT_ULTIMATE');
    const s3 = (metConditions: string[]) =>
      dealt(run(AIS, { ...weapon(BRIAREOS[0]), metConditions }));
    expect(s3([SWITCH]) - s3([])).toBe(400);
  });
});

describe('buffs d’équipe réservés à un élément', () => {
  const declared = (id: string, ally: string, buffId: string) =>
    run(id, { allies: [{ id: ally, ee: { enchant: 10 } }] }).allyPassives!.dynamic.find(
      (d) => d.buffId === buffId,
    );

  it('EE de Titia : +15 % de DMG Boost par stack aux Fire, rien aux autres', () => {
    const id = 'BID_CEQUIP_2000122_ADD';
    const fire = Object.values(data.characters.characters).find(
      (c) => c.element === 'CET_FIRE' && c.id !== TITIA,
    )!.id;
    expect(declared(fire, TITIA, id)).toMatchObject({ side: 'attacker', maxStacks: 4 });
    expect(declared(ALICE, TITIA, id)).toBeUndefined();
  });

  it('le porteur en profite aussi', () => {
    const r = run(TITIA, { gear: { ee: { enchant: 10 } } });
    expect(
      r.gearPassives!.dynamic.find((d) => d.buffId === 'BID_CEQUIP_2000122_ADD'),
    ).toMatchObject({ side: 'attacker', maxStacks: 4 });
  });
});

describe('stats de la cible lues par un effet du héros', () => {
  const REGINA = '2000085'; // EE : +10 % de l'ATK de la cible
  const ee = { gear: { ee: { enchant: 10 } } } satisfies Partial<AttackerBuildInput>;
  const at = (atk?: number, fx: Partial<TargetBuildInput> = {}) =>
    run(REGINA, ee, { stats: { hp: 5_000_000, def: 2000, ...(atk ? { atk } : {}) }, ...fx });

  it('ATK de la cible : 10 % en plus aux dégâts, signalée comme lue', () => {
    expect(at().targetStatsRead).toContain('ST_ATK');
    expect(dealt(at(4464)) - dealt(at())).toBe(446);
    expect(run(SIGMA).targetStatsRead).toEqual([]);
  });
});

describe('cible immunisée au débuff que le skill pose', () => {
  const ERIS = '2000117'; // S3 : Burn et Bleed avant de frapper, +20 % par débuff
  const immune = (types: string[], stats: string[] = []) => {
    const id = 'immune-test';
    const kit = { id, element: 'CET_FIRE', skills: [], buffImmune: types, statBuffImmune: stats };
    return { ...data, targets: { targets: { [id]: kit }, skills: {} } } as unknown as DamageData;
  };
  const eris = (d: DamageData, id = ERIS) =>
    buildDamageReport(
      {
        id,
        level: 120,
        affinityLevel: 0,
        codexLevel: 0,
        skillLevels: {},
        sheet: { atk: 10000, hp: 50000 },
      },
      { element: 'fire', stats: { def: 2000 }, boss: true, monsterId: 'immune-test' },
      d,
      { trace: true },
    );

  it('Eris S3 : le Burn refusé ne compte pas, et sa ligne tombe à 0 %', () => {
    const free = eris(immune([]));
    const fireproof = eris(immune(['BT_DOT_BURN']));
    expect(dealt(free) - dealt(fireproof)).toBe(200);
    const burn = (r: DamageReportResult) =>
      r.slots.find((s) => s.slot === 'S3')!.dots!.find((l) => l.type === 'BT_DOT_BURN')!;
    expect(burn(free).applyProbability).toBeGreaterThan(0);
    expect(burn(fireproof).applyProbability).toBe(0);
  });

  it('Rhona S3 : pas de DEF −50 % sur un boss dont la DEF ne baisse pas', () => {
    const s3 = (d: DamageData) =>
      eris(d, '2000008').slots.find((s) => s.slot === 'S3')!.report.states[0].branches[0]
        .totalDamage;
    expect(s3(immune([], ['ST_DEF']))).toBeLessThan(s3(immune([])));
  });

  it('DEF −50 % cochée à la main : refusée par la même cible, signalée (R-270)', () => {
    const run = (d: DamageData, fx: string[]) =>
      buildDamageReport(
        {
          id: ERIS,
          level: 120,
          affinityLevel: 0,
          codexLevel: 0,
          skillLevels: {},
          sheet: { atk: 10000, hp: 50000 },
        },
        { element: 'fire', stats: { def: 2000 }, boss: true, monsterId: 'immune-test', fx },
        d,
      );
    const s1 = (r: DamageReportResult) =>
      r.slots.find((s) => s.slot === 'S1')!.report.states[0].branches[0].totalDamage;
    const free = immune([]);
    const hard = immune([], ['ST_DEF']);
    expect(s1(run(free, ['t_def_down']))).toBeGreaterThan(s1(run(free, [])));
    expect(s1(run(hard, ['t_def_down']))).toBe(s1(run(hard, [])));
    expect(run(hard, ['t_def_down']).unresolvedFx).toEqual(['t_def_down — cible immunisée']);
    // Un buff de la cible n'est jamais refusé par son immunité.
    expect(s1(run(hard, ['t_def']))).toBeLessThan(s1(run(hard, [])));
  });
});

describe('condition *_HAS_BUFF lue par groupe d’effets (R-269)', () => {
  // Skadi : son S3 pose Rush (tooltip 2000114) et +100 % de dégâts sous
  // OWNER_HAS_BUFF 2000114 — un GROUPE de ToolTipGroupTemplet.
  const s3 = (tooltipGroups?: Record<string, number[]>) => {
    const d = { ...data, buffs: { ...data.buffs, tooltipGroups } } as DamageData;
    return buildDamageReport(
      {
        id: '2000114',
        level: 120,
        affinityLevel: 0,
        codexLevel: 0,
        skillLevels: {},
        sheet: { atk: 10000, hp: 50000 },
      },
      { element: 'fire', stats: { def: 2000 }, boss: true },
      d,
    ).slots.find((s) => s.slot === 'S3')!.report.states[0].branches[0].totalDamage;
  };

  it('remplie quand le tooltip posé est membre du groupe, pas sinon', () => {
    expect(s3({ '2000114': [2000114] })).toBe(s3());
    expect(s3({ '2000114': [1, 1001] })).toBeLessThan(s3());
  });
});

describe('buffs que le jeu compte sans icône', () => {
  it('le marqueur des boss de Dimensional Singularity compte pour « par buff de la cible »', () => {
    // 2000062 : ultime +20 % par buff de la cible. Urd (60000010) porte
    // Singularity_check, sans icône, compté par GetBuffCount.
    const s3 = (monsterId?: string) =>
      buildDamageReport(
        {
          id: '2000062',
          level: 120,
          affinityLevel: 0,
          codexLevel: 0,
          skillLevels: {},
          sheet: { atk: 10000, hp: 50000 },
        },
        { element: 'fire', stats: { def: 2000 }, boss: true, ...(monsterId ? { monsterId } : {}) },
        data,
        { trace: true },
      )
        .slots.find((s) => s.slot === 'S3')!
        .report.states[0].branches[0].trace!.find((t) => t.ref === '§ 9.1')!.out as number;
    expect(s3('60000010') - s3()).toBe(200);
  });
});

describe('buffs cachés à condition (inventaire datagen du 20/12/2026)', () => {
  const PRIEST = '2000009';
  const DEFENDER = '2000001';
  const run = (
    id: string,
    tgt: { boss?: boolean; monsterId?: string } = { boss: true },
    allies?: string[],
  ) =>
    buildDamageReport(
      {
        id,
        level: 120,
        affinityLevel: 0,
        codexLevel: 0,
        skillLevels: {},
        sheet: { atk: 10000, hp: 50000 },
        ...(allies ? { allies: allies.map((a) => ({ id: a })) } : {}),
      },
      { element: 'fire', stats: { def: 2000 }, ...tgt },
      data,
    );
  const hidden = (r: ReturnType<typeof run>) => [
    ...(r.kitPassives?.hiddenBuffs ?? []),
    ...(r.allyPassives?.hiddenBuffs ?? []),
  ];
  const hints = (r: ReturnType<typeof run>) => (r.hiddenBuffHints ?? []).map((h) => h.when);

  it('Rhona : posé en passif sans tester sa condition, compté contre tout le monde', () => {
    expect(hidden(run('2000008'))).toContain('2000008_3_4');
    expect(hidden(run('2000008', { boss: false }))).toContain('2000008_3_4');
  });

  it('Ryu Lion : un buff à toute l’équipe, qu’il attaque ou soit allié ; un de plus après une attaque sur un boss', () => {
    expect(hidden(run('2000097'))).toEqual(expect.arrayContaining(['2000097_2_4']));
    expect(hidden(run('2000097'))).not.toContain('2000097_2_5');
    expect(hidden(run('2000114', { boss: true }, ['2000097']))).toContain('2000097_2_4');
    expect(hints(run('2000097'))).toEqual(['after_attack']);
    expect(hints(run('2000097', { boss: false }))).toEqual([]);
  });

  it('Heatwave Cop Delta : un permanent, un de plus après une attaque sur un boss', () => {
    expect(hidden(run('2000121'))).toContain('2000121_2_1');
    expect(hints(run('2000121'))).toEqual(['after_attack']);
  });

  it('Demiurge Delta : aux Priests de l’équipe, lui compris, jamais aux autres classes', () => {
    expect(hidden(run('2000100'))).toContain('trancendent_8_2000100_3_2');
    expect(hidden(run(PRIEST, { boss: true }, ['2000100']))).toContain('trancendent_8_2000100_3_2');
    expect(hidden(run('2000114', { boss: true }, ['2000100']))).not.toContain(
      'trancendent_8_2000100_3_2',
    );
  });

  it('Summer Knight’s Dream Ember : pendant un ultime lancé avec la ressource pleine, signalé', () => {
    const h = run('2000106').hiddenBuffHints ?? [];
    expect(h).toEqual([
      { buffId: '2000106_3_2', when: 'full_resource', callers: ['SKT_ULTIMATE'] },
    ]);
  });

  it('Monad Iota : posé au spawn, compté', () => {
    expect(hidden(run('2000111'))).toContain('trancendent_8_2000111_2');
  });

  it('Planet Purification Unit : signalé pour un Defender seulement', () => {
    expect(hints(run(DEFENDER, { boss: true, monsterId: '60000002' }))).toContain('boss_skill');
    expect(hints(run('2000114', { boss: true, monsterId: '60000002' }))).not.toContain(
      'boss_skill',
    );
  });

  it('rejetés : marqueurs de stack posés en fin de skill ou à chaque tour, buffs à condition de fin de skill', () => {
    // Lambda : seul le marqueur posé au spawn compte, pas ceux de fin de skill.
    const lambda = hidden(run('2000124'));
    expect(lambda).toEqual(['trancendent_8_2000124_3_1']);
    // Luna 2000125 : marqueurs de fin ou de début de skill et de début de tour.
    expect(hidden(run('2000125'))).toEqual([]);
    // 2000102 : BT_STAT de fin de skill à condition, ni compté ni signalé.
    const r = run('2000102');
    expect(hidden(r)).toEqual([]);
    expect(r.hiddenBuffHints ?? []).toEqual([]);
  });
});

describe('buffs posés au lancement, comptés par « par buff de l’équipe »', () => {
  // Le compteur de BT_DMG_OWNER_TEAM_BUFF (GetBuffList, CCharacterBattle
  // l. 4694) prend les buffs non neutres aux tours restants > 0, infobulle
  // ou pas : ceux que H. Dianne se pose au lancement de son S3 (bonus +15 de
  // Singularity, quirk 53 en avantage d'élément) s'ajoutent aux buffs saisis.
  // Les passifs permanents (durée −1) et les débuffs n'y entrent pas.
  const s3 = (z: Partial<CalculatorUrlState>, quirks: Record<string, number> = {}) => {
    const { attacker, target } = buildInputsFromZ(
      {
        a: '2000093',
        x: 9,
        af: 100,
        k: { S1: 5, S2: 5, S3: 5 },
        v: { atk: '8555', critical_rate: '100', critical_dmg: '304' },
        ti: '75000105:60000005',
        ...z,
      },
      {
        codexLevel: 0,
        guildLevel: 0,
        quirks,
        resolvePreset: resolvePresetTarget,
        resolveGear: resolveGearGroups,
        resolveTalismanMain: resolveTalismanMainBuff,
      },
    );
    const r = buildDamageReport(attacker!, target!, data, { trace: true });
    return (slot: string) =>
      r.slots
        .find((s) => s.slot === slot && s.burst === undefined)!
        .report.states[0].branches[0].trace!.find((t) => t.ref === '§ 9.1')!.out as number;
  };
  const SINGULARITY = { ab15: ['singularity_16', 'singularity_13'] };
  const EARTH = { ti: '75000109:60000009' };

  it('les deux bonus +15 de Singularity : +2 buffs au S3, rien au S1', () => {
    const without = s3({});
    const withBonus = s3(SINGULARITY);
    expect(withBonus('S3') - without('S3')).toBe(200);
    expect(withBonus('S1')).toBe(without('S1'));
  });

  it('s’ajoutent aux buffs saisis', () => {
    expect(s3({ ...SINGULARITY, ot: 2 })('S3') - s3({ ot: 2 })('S3')).toBe(200);
  });

  it('le même +15 sur l’arme et l’accessoire compte deux fois (IsIDOverlap, R-274)', () => {
    const twice = s3({ ab15: ['singularity_16', 'singularity_16'] });
    expect(twice('S3') - s3({})('S3')).toBe(200);
  });

  it('un exemplaire par nœud pris : 67 et 69 comptent deux, un buff non cumulable une fois', () => {
    const entry = (buffId: string) =>
      ({
        buffId,
        buff: { type: 'BT_STAT', stat: 'ST_ACCURACY', applyingType: 'OAT_ADD', value: 0 },
        side: 'attacker',
        active: true,
        proc: true,
        callers: ['SKT_ULTIMATE'],
      }) as unknown as Parameters<typeof countLaunchSelfBuffs>[0][number];
    const darkLight = 'Awakening_Element_Dark_Light_ACCURACY_1';
    const normal = 'Awakening_Element_Normal_ACCURACY_2';
    expect(
      countLaunchSelfBuffs([entry(darkLight), entry(darkLight)], data.buffs, 'SKT_ULTIMATE'),
    ).toBe(2);
    expect(countLaunchSelfBuffs([entry(normal), entry(normal)], data.buffs, 'SKT_ULTIMATE')).toBe(
      1,
    );
    expect(countLaunchSelfBuffs([entry(darkLight)], data.buffs, 'SKT_FIRST')).toBe(0);
  });

  it('le quirk 53 ne compte qu’en avantage d’élément', () => {
    const q53 = { '53': 2 };
    expect(s3(EARTH, q53)('S3') - s3(EARTH)('S3')).toBe(100);
    expect(s3({}, q53)('S3')).toBe(s3({})('S3'));
  });
});
