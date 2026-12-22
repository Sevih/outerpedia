/**
 * Boss de World Boss et de Guild Raid sous condition : geas choisis contre le
 * boss principal, bonus d'équipe donnés par chaque héros d'une classe, lignes
 * permanentes posées au premier tour, effets temporaires du boss à déclarer.
 *
 * Les effets attendus viennent des textes du jeu (« Per Dark Ally, reduces
 * Boss DEF by 25% », « For each Striker ally, increases Critical Damage of all
 * allies by 500% each »…).
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import targetsData from '../../../data/generated/damage/targets.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import encountersData from '../../../data/generated/encounters.json';
import glossariesData from '../../../data/generated/glossaries.json';
import { guildRaidGeas, pickGeas } from './geas';
import {
  buildDamageReport,
  type AttackerBuildInput,
  type DamageData,
  type TargetBuildInput,
} from './inputs';
import {
  geasEntries,
  passiveAffectsDamageAmount,
  staticBossPassives,
  type GeasBuffs,
} from './passives';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ } from './scenario';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
  equipment: equipmentData,
} as unknown as DamageData;

const encounters = encountersData as unknown as Parameters<typeof guildRaidGeas>[1];
const glossary = glossariesData.geas as Parameters<typeof guildRaidGeas>[2];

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

const geas = (...ids: string[]): GeasBuffs[] =>
  ids.map((id) => ({
    id,
    holder: glossary[id].type === 'buff_boss' ? 'boss' : 'hero',
    buffIds: glossary[id].values!,
  }));

/** Boss de Guild Raid sans effet d'équipe : seuls les geas du test jouent. */
const GORNOLF = resolvePresetTarget('70401001:' + bossOf('70401001'), 0)!;
function bossOf(dungeon: string): string {
  const ref = (encountersData as Record<string, { monsters?: { id: string; role?: string }[] }>)[
    dungeon
  ];
  return ref.monsters!.find((m) => m.role === 'boss')!.id;
}

const run = (
  id: string,
  atk: Partial<AttackerBuildInput> & { team?: string[] } = {},
  tgt: Partial<TargetBuildInput> = {},
) => {
  const { team, ...over } = atk;
  return buildDamageReport(
    {
      id,
      level: 120,
      affinityLevel: 0,
      codexLevel: 0,
      skillLevels: {},
      sheet: { atk: 10000, def: 5000, hp: 20000, critical_rate: 500, critical_dmg: 3000 },
      ...(team ? { allies: team.map((a) => ({ id: a })) } : {}),
      ...over,
    },
    {
      element: 'fire',
      stats: { hp: 5_000_000, def: 2000, dmgRed: 0 },
      boss: true,
      monsterId: GORNOLF.monsterId,
      ...tgt,
    },
    data,
    { trace: true },
  );
};
type Report = ReturnType<typeof run>;
/** Somme ‰ d'un paragraphe de la formule sur le S1 (§ 9.1 = dégâts infligés). */
const sum = (r: Report, ref: string): number =>
  r.slots
    .find((s) => s.slot === 'S1' && s.burst === undefined)!
    .report.states[0].branches[0].trace!.find((t) => t.ref === ref)!.out;

const LIGHT = one('light', 'CCT_ATTACKER');
const DARK = one('dark', 'CCT_ATTACKER');
const FIRE_MAGE = one('fire', 'CCT_MAGE');

describe('geas : liste offerte', () => {
  it('les deux sous-boss de la même saison, contre le boss principal seulement', () => {
    const offered = guildRaidGeas(encounters['70401001'], encounters, glossary)!;
    const ids = offered.map((g) => g.id);
    expect(ids).toContain('94');
    // 20 geas par saison, moins les interdictions et changements de boss.
    expect(ids.length).toBeGreaterThan(14);
    expect(ids.length).toBeLessThanOrEqual(20);
    expect(guildRaidGeas(encounters['70401101'], encounters, glossary)).toBeUndefined();
    expect(GORNOLF.geas?.map((g) => g.id)).toEqual(ids);
  });

  it('un id déclaré que le combat n’offre pas est écarté', () => {
    expect(pickGeas(GORNOLF.geas, ['94', '33', 12])?.map((g) => g.id)).toEqual(['94']);
    expect(pickGeas(GORNOLF.geas, 'x')).toBeUndefined();
    expect(pickGeas(undefined, ['94'])).toBeUndefined();
  });

  it('z `gs` atteint la cible', () => {
    const { target } = buildInputsFromZ(
      { a: LIGHT, ti: `70401001:${GORNOLF.monsterId}`, gs: ['94', '99'] },
      { resolvePreset: resolvePresetTarget },
    );
    expect(target?.geas?.map((g) => g.id)).toEqual(['94', '99']);
  });

  it('aucun buff de geas n’est absent des tables', () => {
    for (const g of Object.keys(glossary)) {
      if (!glossary[g].type.startsWith('buff_')) continue;
      const r = run(LIGHT, {}, { geas: geas(g) });
      const missing = r.bossPassives!.unresolved.filter((u) =>
        glossary[g].values!.includes(u.buffId),
      );
      expect(missing, g).toEqual([]);
    }
  });
});

describe('geas : effets', () => {
  const def = (tgt: Partial<TargetBuildInput>, atk = {}) => run(LIGHT, atk, tgt).targetStats.def!;

  it('DEF du boss : −50 %, +30 % une seule fois pour deux geas au même buff', () => {
    expect(def({ geas: geas('33') })).toBe(def({}) / 2);
    expect(def({ geas: geas('35') })).toBe(def({}) * 1.3);
  });

  it('−25 % de DEF par allié Dark, attaquant compris, −100 % au plus', () => {
    const g = { geas: geas('94') };
    expect(def(g)).toBe(def({}));
    const dark = heroes('dark', 'CCT_ATTACKER', 2, [DARK]);
    expect(def(g, { team: dark })).toBe(def({}) / 2);
    expect(run(DARK, { team: dark }, g).targetStats.def!).toBe(def({}) / 4);
  });

  it('dégâts d’un élément : seul l’attaquant de cet élément en profite', () => {
    expect(sum(run(LIGHT, {}, { geas: geas('2') }), '§ 9.1') - sum(run(LIGHT), '§ 9.1')).toBe(350);
    expect(sum(run(DARK, {}, { geas: geas('2') }), '§ 9.1')).toBe(sum(run(DARK), '§ 9.1'));
  });

  it('stats d’une classe : +40 % de pénétration aux Strikers', () => {
    const pierce = (id: string, tgt = {}) => run(id, {}, tgt).combatStats.pierce_power_rate ?? 0;
    expect(pierce(LIGHT, { geas: geas('66') }) - pierce(LIGHT)).toBe(400);
    expect(pierce(FIRE_MAGE, { geas: geas('66') })).toBe(pierce(FIRE_MAGE));
  });

  it('cible empoisonnée : à déclarer, sauf si une chip la pose', () => {
    const id = glossary['89'].values![0];
    const e = (atk = {}, tgt = {}) =>
      run(LIGHT, atk, { geas: geas('89'), ...tgt }).bossPassives!.entries.find(
        (x) => x.buffId === id,
      )!;
    expect(e()).toMatchObject({ active: false, declarable: true, added: 'geas' });
    expect(e({ metConditions: [id] }).active).toBe(true);
    expect(sum(run(LIGHT, { metConditions: [id] }, { geas: geas('89') }), '§ 9.1')).toBe(
      sum(run(LIGHT), '§ 9.1') + 2000,
    );
  });

  it('victimes : rien au départ, +300 % par tour avec victime pour un héros Water', () => {
    const WATER = one('water', 'CCT_ATTACKER');
    const at = (killCount: number) =>
      sum(run(WATER, { killCount }, { geas: geas('100') }), '§ 9.1');
    expect(at(0)).toBe(sum(run(WATER), '§ 9.1'));
    expect(at(2) - at(0)).toBe(6000);
  });

  it('une cible en break : +500 % de dégâts', () => {
    const at = (g?: GeasBuffs[]) =>
      sum(run(LIGHT, {}, { broken: true, ...(g ? { geas: g } : {}) }), '§ 9.1');
    expect(at(geas('53')) - at()).toBe(5000);
  });

  it('sans effet sur les montants : soins, CP, DoT', () => {
    for (const id of ['13', '25', '49', '64', '75', '84', '90', '91'])
      expect(geasEntries(geas(id)[0], data.buffs), id).toEqual([]);
  });

  it('ATK du boss : une entrée, qui ne pèse que si un effet du héros la lit', () => {
    const [e] = geasEntries(geas('5')[0], data.buffs);
    expect(e).toMatchObject({ side: 'defender', buff: { stat: 'ST_ATK' } });
    expect(passiveAffectsDamageAmount(e, new Set(['ST_ATK']))).toBe(false);
    expect(passiveAffectsDamageAmount(e, new Set(), new Set(['ST_ATK']))).toBe(true);
  });
});

describe('World Boss : bonus d’équipe', () => {
  // Venion, phase « Uncharted » (passif 134205).
  const VENION = '4086014';
  const venion = (id: string, team: string[] = []) => run(id, { team }, { monsterId: VENION });

  it('+500 % CRIT DMG à tous par Striker, +125 % ATK par Mage', () => {
    const strikers = heroes('dark', 'CCT_ATTACKER', 2, [DARK]);
    const alone = venion(FIRE_MAGE);
    const pair = venion(FIRE_MAGE, strikers);
    const of = (r: Report, id: string) => r.bossPassives!.entries.find((e) => e.buffId === id)!;
    expect(of(alone, '4086014_5_1_1').active).toBe(false);
    expect(of(pair, '4086014_5_1_1')).toMatchObject({ active: true, buff: { stacks: 2 } });
    expect(of(pair, '4086014_5_2_1')).toMatchObject({ active: true, buff: { stacks: 1 } });
    // Contre un boss sans bonus d'équipe, pour écarter les passifs des alliés.
    const plain = run(FIRE_MAGE, { team: strikers });
    const gain = (st: string) => pair.combatStats[st] - plain.combatStats[st];
    expect(gain('critical_dmg')).toBe(10000);
    expect(gain('atk')).toBeGreaterThan(10000);
  });

  it('Drakhan : un seul bonus par élément présent, quel que soit le nombre', () => {
    const earth = heroes('earth', 'CCT_ATTACKER', 2);
    const at = (team: string[]) =>
      run(LIGHT, { team }, { monsterId: '4086032' }).bossPassives!.entries;
    const of = (team: string[], id: string) => at(team).find((e) => e.buffId === id)!;
    // Earth : +50 % CRIT DMG ; Dark : +30 % ATK, absent de l'équipe.
    expect(of([], '4086032_6_1_1').active).toBe(false);
    expect(of(earth, '4086032_6_1_1')).toMatchObject({
      active: true,
      buff: { value: 500, stacks: 1 },
    });
    expect(of(earth, '4086032_6_5_1').active).toBe(false);
  });

  it('avantage élémentaire forcé pour toute l’équipe', () => {
    const e = venion(DARK).bossPassives!.entries.find((x) => x.buffId === '4086013_4_18')!;
    expect(e).toMatchObject({ side: 'attacker', active: true });
  });

  it('ses lignes sans valeur (effacement de la phase précédente) ne comptent pas', () => {
    const ids = staticBossPassives(VENION, data.targets!, data.buffs)!.entries.map((e) => e.buffId);
    expect(ids).not.toContain('4086014_5_13');
  });
});

describe('World Boss : Ragnakeus', () => {
  const RAGNAKEUS = '4086037';
  const boss = { monsterId: RAGNAKEUS };

  it('+30 % de dégâts aux Fire, Water et Earth dès son premier tour, rien aux Light', () => {
    const FIRE = one('fire', 'CCT_ATTACKER');
    expect(sum(run(FIRE, {}, boss), '§ 9.1') - sum(run(FIRE), '§ 9.1')).toBe(300);
    expect(sum(run(LIGHT, {}, boss), '§ 9.1')).toBe(sum(run(LIGHT), '§ 9.1'));
  });

  it('DEF −50 % pendant 4 tours : proposé avec un Defender, compté déclaré', () => {
    const id = '4086001_5_3';
    const team = heroes('fire', 'CCT_DEFENDER', 1);
    const e = (atk = {}) =>
      run(LIGHT, atk, boss).bossPassives!.entries.find((x) => x.buffId === id)!;
    expect(e()).toMatchObject({ active: false, turns: 4 });
    expect(e().declarable).toBeUndefined();
    expect(e({ team })).toMatchObject({ active: false, declarable: true });
    expect(e({ metConditions: [id] }).active).toBe(false);
    const on = run(LIGHT, { team, metConditions: [id] }, boss);
    expect(on.targetStats.def).toBe(run(LIGHT, { team }, boss).targetStats.def! / 2);
  });
});

describe('effets temporaires du boss sur sa défense', () => {
  const TIMED = [
    ['5050150', 'tower_element_52797'],
    ['4500258', '2000077_2_5'],
  ] as const;

  it.each(['4500288', '4500293'])(
    '%s : le −300 % de Regina, réservé à son S2, ne compte jamais quand on la frappe',
    (monsterId) => {
      const r = run(LIGHT, { metConditions: ['4500288_2_3'] }, { monsterId });
      expect(r.bossPassives!.entries.some((x) => x.buffId === '4500288_2_3')).toBe(false);
      expect(r.bossPassives!.unresolved.find((u) => u.buffId === '4500288_2_3')?.reason).toMatch(
        /ne compte jamais/,
      );
    },
  );

  it.each(TIMED)('%s, %s : inactif sans déclaration, actif coché (R-257)', (monsterId, id) => {
    const e = (atk = {}) =>
      run(LIGHT, atk, { monsterId }).bossPassives!.entries.find((x) => x.buffId === id);
    expect(e()).toMatchObject({ active: false, declarable: true });
    expect(e()!.assumed).toBeUndefined();
    expect(e({ metConditions: [id] })!.active).toBe(true);
  });

  it('aucun effet temporaire d’aucun boss n’est compté sans déclaration', () => {
    const early = Object.keys(data.targets!.targets).flatMap((monsterId) =>
      run(LIGHT, {}, { monsterId })
        .bossPassives!.entries.filter((x) => x.turns !== undefined && x.active)
        .map((x) => `${monsterId} ${x.buffId}`),
    );
    expect(early).toEqual([]);
  }, 60_000);

  it('posé par le S2 du boss, il vaut pour TOUS les coups reçus (R-258)', () => {
    const id = '2000077_2_5';
    const totals = (atk = {}) =>
      run(LIGHT, atk, { monsterId: '4500258' }).slots.map(
        (s) => s.report.states[0]?.branches[0].totalDamage ?? 0,
      );
    const off = totals();
    const on = totals({ metConditions: [id] });
    expect(off.filter((d) => d > 0).length).toBeGreaterThan(2);
    off.forEach((d, i) => {
      if (d > 0) expect(on[i]).toBeLessThan(d);
    });
  });
});

describe('World Boss : critiques annulés par classe (posés au changement de tour)', () => {
  const critOf = (id: string, monsterId: string) =>
    run(id, {}, { monsterId }).combatStats.critical_rate ?? 0;

  // Les deux Dahlia de la ligue Extreme portent les mêmes lignes.
  it.each(['4086023', '4086024'])(
    '%s : Striker, Defender et Healer à 0 %, Mage et Ranger inchangés',
    (dahlia) => {
      for (const cls of ['CCT_ATTACKER', 'CCT_DEFENDER', 'CCT_PRIEST'])
        expect(critOf(one('dark', cls), dahlia), cls).toBe(0);
      for (const cls of ['CCT_MAGE', 'CCT_RANGER'])
        expect(critOf(one('fire', cls), dahlia), cls).toBeGreaterThan(0);
    },
  );
});
