/**
 * Passifs de boss SOUS CONDITION (passives.ts), sur les boss de la Dimensional
 * Singularity et quelques boss de World Boss : classe et élément de
 * l'attaquant, nombre exact dans l'équipe, PV, skill du coup, états déclarés
 * (z `cs`), buffs qui montent (z `ab`).
 *
 * Les effets attendus viennent des descriptions du jeu (« If there are 3/4
 * Fire members among the enemies, damage taken increases by 50%/120% »…).
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import {
  buildDamageReport,
  type AttackerBuildInput,
  type DamageData,
  type TargetBuildInput,
} from './inputs';
import { conditionForAttacker, staticBossPassives } from './passives';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

/** `n` persos d'un élément et d'une classe, sans l'attaquant. */
const heroes = (element: string, cls: string, n: number, not: string[] = []): string[] => {
  const ids = Object.values(data.characters.characters)
    .filter(
      (c) => c.element === `CET_${element.toUpperCase()}` && c.class === cls && !not.includes(c.id),
    )
    .map((c) => c.id);
  expect(ids.length, `${element} ${cls}`).toBeGreaterThanOrEqual(n);
  return ids.slice(0, n);
};
const one = (element: string, cls: string): string => heroes(element, cls, 1)[0];

const run = (
  monsterId: string,
  id: string,
  over: Partial<AttackerBuildInput> & { team?: string[] } = {},
  tgt: Partial<TargetBuildInput> = {},
) => {
  const { team, ...atk } = over;
  return buildDamageReport(
    {
      id,
      level: 120,
      affinityLevel: 0,
      codexLevel: 0,
      skillLevels: {},
      sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
      ...(team ? { allies: team.map((a) => ({ id: a })) } : {}),
      ...atk,
    },
    {
      element: 'fire',
      stats: { hp: 5_000_000, def: 2000, dmgRed: 500 },
      boss: true,
      monsterId,
      ...tgt,
    },
    data,
    { trace: true },
  );
};
type Report = ReturnType<typeof run>;

/** Ce que les entrées ACTIVES du boss ajoutent, par type ou par stat. */
const active = (r: Report, what: string): number =>
  r
    .bossPassives!.entries.filter(
      (e) => e.active && !e.callers && (e.buff.stat ?? e.buff.type) === what,
    )
    .reduce((sum, e) => sum + (e.buff.value ?? 0) * (e.buff.stacks ?? 1), 0);
const entry = (r: Report, buffId: string) =>
  r.bossPassives!.entries.find((e) => e.buffId === buffId)!;

const KSAI = '60000002';
const METEOS = '60000003';
const TYRANT = '60000004';
const HARSHNA = '60000005';
const CHIMERA = '60000007';
const SHICHIFUJA = '60000008';
const VI = '60000009';
const URD = '60000010';
const SKULD = '60000012';
const BELIAL = '60000001';

describe('passifs de boss — équipe du joueur', () => {
  const fire = one('fire', 'CCT_ATTACKER');
  const others = heroes('fire', 'CCT_MAGE', 3, [fire]);
  const water = heroes('water', 'CCT_MAGE', 3);

  it('Chimera : 3 Fire = +50 %, 4 Fire = +120 %, jamais la somme ; 2 Fire = rien', () => {
    const gain = (team: string[]) => active(run(CHIMERA, fire, { team }), 'BT_DMG_REDUCE');
    const none = gain([]);
    expect(gain(others.slice(0, 1)) - none).toBe(0);
    expect(gain(others.slice(0, 2)) - none).toBe(-500);
    expect(gain(others) - none).toBe(-1200);
    expect(gain([...others.slice(0, 2), water[0]]) - none).toBe(-500);
  });

  it('Ksai : +25 % de DMG Boost par membre Water, attaquant compris ou non', () => {
    const boost = (id: string, team: string[]) => active(run(KSAI, id, { team }), 'ST_DMG_BOOST');
    expect(boost(fire, [])).toBe(0);
    expect(boost(water[0], [])).toBe(250);
    expect(boost(fire, water.slice(0, 2))).toBe(500);
    expect(boost(one('water', 'CCT_ATTACKER'), water)).toBe(1000);
    // … et la stat de combat le porte.
    const rate = (team: string[]) => run(KSAI, fire, { team }).combatStats.damage_boost ?? 0;
    expect(rate(water) - rate([])).toBe(750);
  });

  it('Harshna : 3 Earth = +70 %, 4 Earth = +150 %', () => {
    const earth = heroes('earth', 'CCT_ATTACKER', 2);
    const mages = heroes('earth', 'CCT_RANGER', 2);
    const boost = (team: string[]) => active(run(HARSHNA, earth[0], { team }), 'ST_DMG_BOOST');
    expect(boost([mages[0]])).toBe(0);
    expect(boost(mages)).toBe(700);
    expect(boost([...mages, earth[1]])).toBe(1500);
  });

  it('Tyrant Toddler : exactement 1 Ranger divise sa DEF par deux', () => {
    const rangers = heroes('water', 'CCT_RANGER', 2);
    const def = (team: string[]) => run(TYRANT, fire, { team }).targetStats.def;
    expect(def([])).toBe(2000);
    expect(def(rangers.slice(0, 1))).toBe(1000);
    expect(def(rangers)).toBe(2000);
  });

  it('Mage seul dans l’équipe : les Strikers gagnent +8 % par stack, 10 au plus', () => {
    const id = 'singularity_passive_enemy_1_mage';
    const r = (team: string[], n: number, who = fire) =>
      run(BELIAL, who, { team, buffStacks: { [id]: n } });
    expect(active(r(water.slice(0, 1), 0), 'ST_DMG_BOOST')).toBe(0);
    expect(entry(r(water.slice(0, 1), 0), id).declarable).toBe(true);
    expect(active(r(water.slice(0, 1), 3), 'ST_DMG_BOOST')).toBe(240);
    expect(active(r(water.slice(0, 1), 99), 'ST_DMG_BOOST')).toBe(800);
    // Deux Mages, ou un attaquant d'une autre classe : rien à déclarer.
    expect(active(r(water.slice(0, 2), 3), 'ST_DMG_BOOST')).toBe(0);
    expect(entry(r(water.slice(0, 2), 3), id).declarable).toBeUndefined();
    expect(entry(r(water.slice(0, 1), 3, others[0]), id).active).toBe(false);
  });
});

describe('passifs de boss — classe, PV, stats', () => {
  it('Ksai : +50 % de dégâts subis de la classe 1 du client (Defender)', () => {
    // La description dit « Strikers » ; la ligne porte 1, et 2 = Striker
    // partout ailleurs (`CHARACTER_CLASS_TYPE`). À mesurer en jeu.
    const red = (cls: string) => active(run(KSAI, one('fire', cls)), 'BT_DMG_REDUCE');
    expect(red('CCT_DEFENDER')).toBe(-500);
    expect(red('CCT_ATTACKER')).toBe(0);
  });

  it('Skuld : +50 % contre un attaquant à 90 % de PV ou moins', () => {
    const red = (hpPct: number) =>
      active(run(SKULD, one('fire', 'CCT_ATTACKER'), { hpPct }), 'BT_DMG_REDUCE');
    expect(red(100)).toBe(0);
    expect(red(91)).toBe(0);
    expect(red(90)).toBe(-500);
  });

  it('VI : dégâts critiques subis −100 % ; DoT +150 %, sauf la malédiction', () => {
    const r = run(VI, one('fire', 'CCT_ATTACKER'));
    expect(r.targetStats.cdmgRed).toBe(1000);
    expect(active(r, 'BT_ENHANCE_ALL') + active(r, 'BT_CURSE_ENHANCE')).toBe(0);
  });

  it('Urd : +10 % par buff porté par l’attaquant', () => {
    const bonus = (buffCount: number) =>
      run(URD, one('fire', 'CCT_ATTACKER'), {
        buffCount,
      }).slots[0].report.states[0].branches[0].trace!.find((t) => t.ref === '§ 9.1')!.out;
    expect(bonus(3) - bonus(0)).toBe(300);
  });
});

describe('passifs de boss — états déclarés', () => {
  const striker = one('water', 'CCT_ATTACKER');
  const red = (monster: string, over: Parameters<typeof run>[2] = {}) =>
    active(run(monster, striker, over), 'BT_DMG_REDUCE');

  it('jamais devinés : Belial gelé, Barrier face à Meteos, plus rapide que Tyrant', () => {
    for (const [monster, buffId] of [
      [BELIAL, 'Singularity_Passive_Bel_SS_1'],
      [METEOS, 'Singularity_Passive_Mete_A_1'],
      [TYRANT, 'singularity_passive_td_a_1'],
    ]) {
      expect(red(monster)).toBe(0);
      expect(entry(run(monster, striker), buffId)).toMatchObject({
        stateful: true,
        declarable: true,
        active: false,
      });
      expect(red(monster, { metConditions: [buffId] })).toBe(-1000);
    }
  });

  it('un buff posé par une chip remplit la condition : Critical Damage contre Harshna', () => {
    expect(red(HARSHNA)).toBe(0);
    expect(red(HARSHNA, { fx: ['chd'] })).toBe(-1000);
  });

  it('Chimera : avec ou sans Penetration, toujours l’un des deux', () => {
    expect(red(CHIMERA)).toBe(500);
    expect(red(CHIMERA, { fx: ['pen'] })).toBe(-500);
    expect(red(CHIMERA, { metConditions: ['Singularity_CHI_PASSIVE_1_3'] })).toBe(-500);
    // Une seule case pour la paire.
    const e = entry(run(CHIMERA, striker), 'Singularity_CHI_PASSIVE_1_4');
    expect(e.stateful).toBeUndefined();
    expect(e.declarable).toBeUndefined();
  });

  it('« n’a pas le buff » : compté d’office, levé par la chip ou par la déclaration', () => {
    const holder = (buffId: string): string =>
      Object.keys(data.targets!.targets).find((m) =>
        staticBossPassives(m, data.targets!, data.buffs)!.entries.some((e) => e.buffId === buffId),
      )!;
    const entry = (
      buffId: string,
      over: Partial<AttackerBuildInput> = {},
      tgt: Partial<TargetBuildInput> = {},
    ) =>
      run(holder(buffId), one('earth', 'CCT_MAGE'), over, tgt).bossPassives!.entries.find(
        (e) => e.buffId === buffId,
      )!;
    // Boss de tour : dégâts réduits tant que l'attaquant n'a pas Increased
    // Effectiveness.
    const tower = 'tower_very_hard_boss_2000068_4_3';
    expect(entry(tower)).toMatchObject({ active: true, declarable: true, assumed: true });
    expect(entry(tower, { metConditions: [tower] }).active).toBe(false);
    expect(entry(tower, { fx: ['eff'] }).active).toBe(false);
    expect(entry(tower, { fx: ['atk'] }).active).toBe(true);
    // « un débuff » (groupe 9999) : toute chip de débuff sur la cible le lève.
    const any = '4500350_4_1';
    expect(entry(any).active).toBe(true);
    expect(entry(any, {}, { fx: ['t_marked'] }).active).toBe(false);
    expect(entry(any, {}, { fx: ['t_def'] }).active).toBe(true);
  });

  it('Shichifuja : +200 % en contre-attaque ; le Dual Attack est signalé', () => {
    const id = 'Singularity_Passive_SHA_A_2';
    expect(active(run(SHICHIFUJA, striker), 'BT_DMG')).toBe(0);
    expect(active(run(SHICHIFUJA, striker, { metConditions: [id] }), 'BT_DMG')).toBe(2000);
    expect(
      run(SHICHIFUJA, striker).bossPassives!.unresolved.find(
        (u) => u.buffId === 'Singularity_Passive_SHA_A_3',
      )?.reason,
    ).toContain('SKT_BACKUP');
  });
});

describe('passifs de boss — skill du coup', () => {
  it('TARGET_SKILL_123 : réduit S1, S2 et S3, pas les bursts', () => {
    // World Boss 4086007 : −70 % sur S1 à S3 (`SkillType <= SKT_ULTIMATE`).
    const withBurst = Object.values(data.characters.characters).find(
      (c) =>
        c.class === 'CCT_ATTACKER' &&
        c.skills.some((s) => data.characters.skills[s.id]?.type === 'SKT_BURST_2'),
    )!;
    const r = run('4086007', withBurst.id);
    const e = entry(r, '4086007_4_21');
    expect(e.callers).toEqual(['SKT_FIRST', 'SKT_SECOND', 'SKT_ULTIMATE']);
    const reduce = (burst: boolean) => {
      const s = r.slots.find((x) => (x.burst !== undefined) === burst && x.report.states.length)!;
      return s.report.states[0].branches[0].trace!.find((t) => t.ref === '§ 9.2')!.out;
    };
    expect(reduce(false) - reduce(true)).toBe(700);
  });
});

describe('passifs de boss — condition vue de l’attaquant', () => {
  it('OWNER parle de l’attaquant, TARGET du boss', () => {
    const view = (condition: string, side: 'attacker' | 'defender') =>
      conditionForAttacker({ condition, side });
    expect(view('OWNER_HAS_BUFF', 'defender')).toBe('TARGET_HAS_BUFF');
    expect(view('TARGET_HAS_BUFF', 'defender')).toBe('OWNER_HAS_BUFF');
    expect(view('CASTER_HAS_BUFF', 'attacker')).toBe('TARGET_HAS_BUFF');
    expect(view('OWNER_ELEMENT', 'attacker')).toBe('OWNER_ELEMENT');
    expect(view('TARGET_RUN_COUNTER', 'attacker')).toBe('OWNER_RUN_COUNTER');
    expect(view('OWNER_RAGE', 'defender')).toBe('OWNER_RAGE');
    expect(view('ATTACKER_ELEMENT_WIN', 'defender')).toBe('ATTACKER_ELEMENT_WIN');
  });

  it('aucun passif des 15 boss n’est perdu : compté, ou signalé avec sa raison', () => {
    const left = Array.from({ length: 15 }, (_, i) => `600000${String(i + 1).padStart(2, '0')}`)
      .flatMap((id) => staticBossPassives(id, data.targets!, data.buffs)!.unresolved)
      .map((u) => u.buffId);
    expect([...new Set(left)].sort()).toEqual([
      'Singularity_Passive_SHA_A_3', // Dual Attack : hors des lignes du rapport
      'singularity_passive_td_a_3', // SPD du boss au premier tour
    ]);
  });
});

describe('passifs d’allié — OWNER_ELEMENT', () => {
  it('EE de Kappa : +30 % de dégâts aux alliés Earth seulement', () => {
    const ally = { id: '2000077', ee: { enchant: 0 } };
    const on = (element: string) =>
      run(BELIAL, one(element, 'CCT_ATTACKER'), { allies: [ally] }).allyPassives!.entries.find(
        (e) => e.buffId === 'BID_CEQUIP_2000077',
      );
    expect(on('earth')).toMatchObject({ active: true, buff: { type: 'BT_DMG', value: 300 } });
    expect(on('water')?.active).toBe(false);
  });
});
