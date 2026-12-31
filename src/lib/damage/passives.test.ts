/**
 * Passifs de BOSS (passives.ts) — rejoués sur les VRAIS artefacts committés,
 * témoin « Starving Devil » (Unidentified Chimera stage 12, monstre 403400261,
 * passif 131113) : le cas qui a motivé le chantier (Sevih 05/08/2026 — « c'est
 * un débuff comme un autre », jamais de stats saisies trafiquées).
 *
 * Attendus dérivés des TABLES (BuffTemplet via buffs.json), jamais recopiés
 * d'un rendu : crit +100 % / crit dmg −85 % sur l'équipe joueuse, réductions
 * élémentaires du boss (−15 % si l'attaquant a l'avantage, +50 % sinon), les
 * WG_DMG_REDUCE en entrées de jauge (§ 11). Les MONTANTS se lisent dans
 * buffs.json (`lv`) : leur valeur du jour est gardée, comme alarme de patch,
 * par datagen/damage/damage-data.test.ts — ici on teste le moteur.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../../data/generated/damage/characters.json';
import growthData from '../../../data/generated/damage/growth.json';
import buffsData from '../../../data/generated/damage/buffs.json';
import equipmentData from '../../../data/generated/damage/equipment.json';
import targetsData from '../../../data/generated/damage/targets.json';
import {
  buildDamageReport,
  FX_CATALOG,
  type AttackerBuildInput,
  type DamageData,
  type TargetBuildInput,
} from './inputs';
import {
  chipVersusPassive,
  elementConditionMet,
  passiveAffectsDamageAmount,
  resolveBossPassives,
  staticBossPassives,
  statPremiumCovered,
  type ElementConditionContext,
  replacedPassives,
} from './passives';
import { getMonster } from '@/lib/data/monsters';
import { resolvePresetTarget } from './preset-target';
import { buildInputsFromZ, type CalculatorUrlState } from './scenario';
import { Element } from './types';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  targets: targetsData,
} as unknown as DamageData;

/** Valeur d'un buff de la table (niveau 1) — l'attendu des tests. */
const lv = (id: string): number => {
  const v = data.buffs.buffs[id]?.find((l) => l.level === 1)?.value;
  expect(v, `${id} absent de buffs.json`).toBeDefined();
  return v!;
};

/** Unidentified Chimera, stage 12 — seul passif : 131113 (Starving Devil). */
const CHIMERA_12 = '403400261';

/** Témoins du roster par élément (le boss est TERRE) : feu = avantage,
 *  eau = désavantage, terre = neutre (EQUAL couvre aussi lumière/ténèbres). */
const FIRE = '2000001';
const WATER = '2000003';
const EARTH = '2000008';

const attacker = (id: string): AttackerBuildInput => ({
  id,
  level: 120,
  affinityLevel: 0,
  codexLevel: 0,
  skillLevels: {},
  sheet: { atk: 10000, critical_rate: 500, critical_dmg: 1500 },
});

const target = (): TargetBuildInput => ({
  element: 'earth',
  stats: { hp: 500000, def: 2000 },
  boss: true,
  monsterId: CHIMERA_12,
});

describe('passives — elementConditionMet, la fonction de condition partagée', () => {
  const ctx = (a: Element, d: Element, forced = false): ElementConditionContext => ({
    attackerElement: a,
    defenderElement: d,
    ...(forced ? { forcedSuperiority: true } : {}),
  });
  const met = (cond: string, c: ElementConditionContext, value?: number) =>
    elementConditionMet(cond, value, c, 'defender');

  it('WIN/LOSE/EQUAL — EQUAL est le « ni l’un ni l’autre », pas « même élément »', () => {
    expect(met('ATTACKER_ELEMENT_WIN', ctx(Element.Fire, Element.Earth))).toBe(true);
    expect(met('ATTACKER_ELEMENT_LOSE', ctx(Element.Water, Element.Earth))).toBe(true);
    expect(met('ATTACKER_ELEMENT_EQUAL', ctx(Element.Earth, Element.Earth))).toBe(true);
    // Lumière vs terre : hors du cycle feu>terre>eau → EQUAL, jamais rien.
    expect(met('ATTACKER_ELEMENT_EQUAL', ctx(Element.Light, Element.Earth))).toBe(true);
    expect(met('ATTACKER_ELEMENT_WIN', ctx(Element.Light, Element.Earth))).toBe(false);
    // Condition non élémentaire : pas la sienne — l'appelant décide.
    expect(met('OWNER_HAS_BUFF', ctx(Element.Fire, Element.Earth))).toBeUndefined();
  });

  it('avantage FORCÉ (CheckElementWin) : WIN même pour un attaquant désavantagé', () => {
    // Eau contre terre : désavantage — le buff de supériorité le rend gagnant.
    const c = ctx(Element.Water, Element.Earth, true);
    expect(met('ATTACKER_ELEMENT_WIN', c)).toBe(true);
    expect(met('ATTACKER_ELEMENT_LOSE', c)).toBe(false);
    expect(met('ATTACKER_ELEMENT_EQUAL', c)).toBe(false);
    // TARGET_ELEMENT est une égalité d'élément : le drapeau n'y joue pas.
    expect(met('TARGET_ELEMENT', c, 1)).toBe(true);
  });

  it('infériorité forcée : sans effet sur les conditions (seule la supériorité compte)', () => {
    // Le contexte ne porte pas l'infériorité : un drapeau de plus, ignoré.
    const c = { ...ctx(Element.Fire, Element.Earth), forcedInferiority: true };
    expect(met('ATTACKER_ELEMENT_WIN', c)).toBe(true);
    expect(met('ATTACKER_ELEMENT_LOSE', c)).toBe(false);
  });

  it('TARGET_ELEMENT : égalité STRICTE, ConditionValue absente = 0 = Terre', () => {
    // Ars Nova buff `9` : −450 si l'attaquant est LUMIÈRE (ConditionValue 3).
    // Prouvé in-game 24/08/2026 (Gnosis Beth, fixture gnosisbeth-arsnova) —
    // avec le +300 EQUAL du buff `7`, S1 au raid EXACT.
    expect(met('TARGET_ELEMENT', ctx(Element.Light, Element.Light), 3)).toBe(true);
    expect(met('TARGET_ELEMENT', ctx(Element.Dark, Element.Light), 3)).toBe(false);
    // L'extracteur omet les zéros : absente = CET_EARTH.
    expect(met('TARGET_ELEMENT', ctx(Element.Earth, Element.Light))).toBe(true);
    expect(met('TARGET_ELEMENT', ctx(Element.Fire, Element.Light))).toBe(false);
  });

  it('TARGET_ELEMENT vu du PORTEUR : boss → l’attaquant, équipement → la cible', () => {
    const c = ctx(Element.Fire, Element.Water);
    expect(elementConditionMet('TARGET_ELEMENT', 2, c, 'defender')).toBe(true); // attaquant feu
    expect(elementConditionMet('TARGET_ELEMENT', 2, c, 'attacker')).toBe(false);
    expect(elementConditionMet('TARGET_ELEMENT', 1, c, 'attacker')).toBe(true); // cible eau
    expect(elementConditionMet('TARGET_ELEMENT', 1, c, 'defender')).toBe(false);
  });
});

describe('passives — Ars Nova (raid_2), donnée réelle', () => {
  it('le buff 9 (TARGET_ELEMENT 3) est une entrée évaluable, plus un unresolved', () => {
    const s = staticBossPassives('407600853', data.targets!, data.buffs)!;
    const nine = s.entries.find((e) => e.buffId === '9');
    expect(nine).toMatchObject({
      side: 'defender',
      condition: 'TARGET_ELEMENT',
      conditionValue: 3,
      buff: { type: 'BT_DMG_REDUCE', applyingType: 'OAT_RATE', value: lv('9') }, // −450
    });
    expect(s.unresolved.some((u) => u.buffId === '9')).toBe(false);
  });
});

describe('passives — Starving Devil (Chimera stage 12), donnée réelle', () => {
  it('extraction statique : 10 entrées classées (dont 2 d’enrage et 3 WG)', () => {
    const s = staticBossPassives(CHIMERA_12, data.targets!, data.buffs)!;
    expect(s).toBeDefined();
    const byId = (id: string) => s.entries.filter((e) => e.buffId === id);
    // Équipe joueuse (ENEMY_TEAM) : crit forcé + crit dmg −85 %.
    expect(byId('4076007_15_1')[0]).toMatchObject({
      side: 'attacker',
      buff: {
        type: 'BT_STAT',
        stat: 'ST_CRITICAL_RATE',
        applyingType: 'OAT_ADD',
        value: lv('4076007_15_1'), // 1000
      },
    });
    expect(byId('4076007_15_2')[0]).toMatchObject({
      side: 'attacker',
      buff: {
        type: 'BT_STAT',
        stat: 'ST_CRITICAL_DMG_RATE',
        applyingType: 'OAT_ADD',
        value: lv('4076007_15_2'), // −850
      },
    });
    // Boss (ME) : réductions conditionnées à l'élément de l'attaquant.
    expect(byId('1')[0]).toMatchObject({
      side: 'defender',
      condition: 'ATTACKER_ELEMENT_WIN',
      buff: { type: 'BT_DMG_REDUCE', applyingType: 'OAT_RATE', value: lv('1') }, // −150
    });
    expect(byId('2')[0]).toMatchObject({ condition: 'ATTACKER_ELEMENT_LOSE' });
    expect(byId('3')[0]).toMatchObject({ condition: 'ATTACKER_ELEMENT_EQUAL' });
    // ENRAGE (skill SKT_RAGE_ENTER1, 131125) : DMG Reduce +400 ‰ en OAT_ADD
    // sur le boss — canal de STAT défenseur § 16.1, gaté par la coche.
    expect(byId('Common_Rage_Buff_3')[0]).toMatchObject({
      skillId: '131125',
      side: 'defender',
      rage: true,
      buff: {
        type: 'BT_STAT',
        stat: 'ST_DMG_REDUCE_RATE',
        applyingType: 'OAT_ADD',
        value: lv('Common_Rage_Buff_3'), // 400
      },
    });
    // Armures (BT_WG_DMG_REDUCE sous condition élémentaire) : entrées de
    // jauge côté boss, lues par CalcDamageWG (§ 11).
    expect(byId('armor_common_1')[0]).toMatchObject({
      side: 'defender',
      condition: 'ATTACKER_ELEMENT_EQUAL',
      buff: { type: 'BT_WG_DMG_REDUCE', value: lv('armor_common_1') },
    });
    expect(byId('armor_common_2')[0]).toMatchObject({ condition: 'ATTACKER_ELEMENT_LOSE' });
    expect(s.entries).toHaveLength(10);
    // BT_DMG sortants du boss (4/5/6) : jamais calculés — absents, pas signalés.
    expect(byId('4')).toHaveLength(0);
    // ATK de l'enrage : lue seulement par un effet du héros (Thumping Odyssey).
    expect(byId('common_rage_buff_atk_turn')[0]).toMatchObject({
      side: 'defender',
      rage: true,
      buff: { stat: 'ST_ATK' },
    });
    // Le WG_DMG_REDUCE du bouclier de rage (OWNER_HAS_BUFF) : à déclarer.
    expect(byId('4076007_15_3_1')[0]).toMatchObject({
      condition: 'OWNER_HAS_BUFF',
      stateful: true,
    });
    expect(s.unresolved).toEqual([]);
  });

  it('jauge : l’armure du boss mord sur les dégâts de jauge (désavantage seulement)', () => {
    const gauge = (id: string) =>
      buildDamageReport(attacker(id), target(), data).slots.find(
        (sl) => sl.report.weaknessGaugeDamage > 0,
      )?.report.weaknessGaugeDamage;
    // Feu (avantage) : armures inactives ; eau (désavantage) : −500 ‰.
    expect(gauge(FIRE)).toBeDefined();
    expect(gauge(WATER) ?? 0).toBeLessThan(gauge(FIRE)!);
  });

  it('chips : la crit CHANCE ne pèse un montant que si le kit la LIT (2000067)', () => {
    const s = staticBossPassives(CHIMERA_12, data.targets!, data.buffs)!;
    const byId = (id: string) => s.entries.find((e) => e.buffId === id)!;
    // Kit qui ne lit PAS le taux crit : il ne pèse que sur P(crit) § 4 —
    // la chip est tue, le moteur garde l'entrée (test « crit forcé »).
    const plain = new Set(buildDamageReport(attacker(FIRE), target(), data).attackerAmountStats);
    expect(plain.has('ST_CRITICAL_RATE')).toBe(false);
    expect(passiveAffectsDamageAmount(byId('4076007_15_1'), plain)).toBe(false);
    // Crit dmg −85 % : nourrit la branche crit § 7.5 → chip.
    expect(passiveAffectsDamageAmount(byId('4076007_15_2'), plain)).toBe(true);
    // Défenseur : feedRow ne laisse déjà passer que les canaux consommés.
    expect(passiveAffectsDamageAmount(byId('1'), plain)).toBe(true);
    expect(passiveAffectsDamageAmount(byId('Common_Rage_Buff_3'), plain)).toBe(true);
    // 2000067 (2000067_2_6 : +50 % du taux CRIT en dégâts, famille § 9.1) :
    // la lecture ouvre la stat — la chip s'affiche pour lui (Sevih 17/08/2026).
    const reader = new Set(
      buildDamageReport(attacker('2000067'), target(), data).attackerAmountStats,
    );
    expect(reader.has('ST_CRITICAL_RATE')).toBe(true);
    expect(passiveAffectsDamageAmount(byId('4076007_15_1'), reader)).toBe(true);
  });

  it('enrage : inactif par défaut, la coche l’active et la réduction § 16.1 mord', () => {
    const off = buildDamageReport(attacker(FIRE), target(), data);
    const on = buildDamageReport(attacker(FIRE), { ...target(), enraged: true }, data);
    const rageOf = (r: typeof off) =>
      r.bossPassives!.entries.find((e) => e.buffId === 'Common_Rage_Buff_3')!;
    expect(rageOf(off).active).toBe(false);
    expect(rageOf(on).active).toBe(true);
    // DMG Reduce de la cible : 0 → 400 ‰ (§ 16.1, A = 0) — les dégâts chutent.
    const dmg = (r: typeof off) => r.slots[0].report.states[0].expectedDamage;
    expect(dmg(on)).toBeLessThan(dmg(off));
  });

  it('équipe joueuse : les débuffs traversent § 16.1 — crit forcé, crit dmg −850', () => {
    const r = buildDamageReport(attacker(FIRE), target(), data);
    // 500 + 1000, borné à 1000 ‰ (§ 16, `SetFinalValue`).
    expect(lv('4076007_15_1')).toBe(1000);
    expect(r.combatStats.critical_rate).toBe(1000);
    expect(r.combatStats.critical_dmg).toBe(1500 + lv('4076007_15_2')); // 1500 − 850
    // +100 % de taux crit → P(crit) = 1, la branche normale reste émise à
    // P = 0 (normal/crit toujours émis — leurs dégâts ne dépendent pas de P).
    for (const s of r.slots) {
      for (const st of s.report.states) {
        expect(st.branches.map((b) => b.branch)).toEqual(['normal', 'critical']);
        expect(st.branches[0].probability).toBe(0);
        expect(st.branches[1].probability).toBe(1);
      }
    }
  });

  it('réduction § 9.2 du boss selon l’élément : feu −150, eau +500, terre +500', () => {
    const reduceOf = (id: string): number => {
      const r = buildDamageReport(attacker(id), target(), data, { trace: true });
      const step = r.slots[0].report.states[0].branches[0].trace?.find((t) => t.ref === '§ 9.2');
      expect(step).toBeDefined();
      return step!.out;
    };
    expect(reduceOf(FIRE)).toBe(lv('1')); // avantage (−150) : le boss prend PLUS
    expect(reduceOf(WATER)).toBe(lv('2')); // désavantage : −50 %
    expect(reduceOf(EARTH)).toBe(lv('3')); // neutre (EQUAL) : −50 % aussi
  });

  it('le rapport expose bossPassives : entrées évaluées + non-résolus', () => {
    const r = buildDamageReport(attacker(FIRE), target(), data);
    expect(r.bossPassives).toBeDefined();
    const active = r.bossPassives!.entries.filter((e) => e.active).map((e) => e.buffId);
    expect(active.sort()).toEqual(['1', '4076007_15_1', '4076007_15_2']);
    expect(r.bossPassives!.unresolved).toEqual([]);
  });

  it('sans monsterId : aucun passif, rien ne bouge', () => {
    const r = buildDamageReport(attacker(FIRE), { ...target(), monsterId: undefined }, data);
    expect(r.bossPassives).toBeUndefined();
    expect(r.combatStats.critical_dmg).toBe(1500);
  });

  it('monsterId sans tables targets : signalé non résolu, jamais tu', () => {
    const bare = { ...data, targets: undefined };
    const r = buildDamageReport(attacker(FIRE), target(), bare);
    expect(r.bossPassives?.entries).toEqual([]);
    expect(r.bossPassives?.unresolved[0].reason).toContain('targets');
    expect(r.combatStats.critical_dmg).toBe(1500);
  });

  it('monstre inconnu des tables : signalé aussi', () => {
    const r = buildDamageReport(attacker(FIRE), { ...target(), monsterId: '999999' }, data);
    expect(r.bossPassives?.entries).toEqual([]);
    expect(r.bossPassives?.unresolved[0].reason).toContain('absent');
  });
});

describe('passives — conditions et cibles sur la donnée réelle (revue du 09/10)', () => {
  /** Monstre dont un passif porte `TARGET_ELEMENT` sans ConditionValue
   *  (= Terre) — le cas de 4004005 et de ses copies. */
  const EARTH_GATED = '4004005';
  const reduceOf = (monsterId: string, a: Element, d: Element, forced = false): number =>
    resolveBossPassives(monsterId, data.targets!, data.buffs, {
      attackerElement: a,
      defenderElement: d,
      ...(forced ? { forcedSuperiority: true } : {}),
    })!
      .entries.filter((e) => e.side === 'defender' && e.active && e.buff.type === 'BT_DMG_REDUCE')
      .reduce((sum, e) => sum + (e.buff.value ?? 0), 0);

  it('4004005 : la ligne « Terre » (ConditionValue absente) vaut contre un attaquant Terre', () => {
    const s = staticBossPassives(EARTH_GATED, data.targets!, data.buffs)!;
    const earth = s.entries.find(
      (e) => e.condition === 'TARGET_ELEMENT' && e.conditionValue === undefined,
    );
    expect(earth).toBeDefined();
    const on = resolveBossPassives(EARTH_GATED, data.targets!, data.buffs, {
      attackerElement: Element.Earth,
      defenderElement: Element.Earth,
    })!.entries.find((e) => e.buffId === earth!.buffId)!;
    expect(on.active).toBe(true);
    // Contre Terre, la réduction est celle de la ligne en plus du reste —
    // la même somme qu'un attaquant Eau, que le boss traite pareil.
    expect(reduceOf(EARTH_GATED, Element.Earth, Element.Earth)).toBe(
      reduceOf(EARTH_GATED, Element.Water, Element.Earth),
    );
    expect(reduceOf(EARTH_GATED, Element.Earth, Element.Earth)).toBeGreaterThan(
      reduceOf(EARTH_GATED, Element.Fire, Element.Earth),
    );
  });

  it('avantage forcé : un attaquant neutre a la réduction d’un attaquant gagnant', () => {
    // 401801 (ténèbres) : lumière/ténèbres neutre, aucun élément ne le bat
    // hors cycle — le drapeau donne la somme du cas WIN.
    const neutral = reduceOf('401801', Element.Water, Element.Dark);
    const forced = reduceOf('401801', Element.Water, Element.Dark, true);
    expect(forced).not.toBe(neutral);
    const win = resolveBossPassives('401801', data.targets!, data.buffs, {
      attackerElement: Element.Water,
      defenderElement: Element.Dark,
      forcedSuperiority: true,
    })!.entries.filter((e) => e.condition === 'ATTACKER_ELEMENT_WIN');
    expect(win.length).toBeGreaterThan(0);
    for (const e of win) expect(e.active).toBe(true);
  });

  it('PASSIVE2 : lignes acceptées ; ENEMY_TEAM_<CLASSE> selon la classe de l’attaquant', () => {
    const s = staticBossPassives('4086025', data.targets!, data.buffs)!;
    const mage = s.entries.find((e) => e.buffId === '4086025_6_4');
    // Ligne PASSIVE2 (CDMG des Mages) : présente, ciblée par classe.
    expect(data.buffs.buffs['4086025_6_4']![0].createType).toBe('PASSIVE2');
    expect(mage).toMatchObject({ side: 'attacker', targetClass: 'CCT_MAGE' });
    const activeFor = (cls: string) =>
      resolveBossPassives('4086025', data.targets!, data.buffs, {
        attackerElement: Element.Fire,
        defenderElement: Element.Dark,
        attackerClass: cls,
      })!.entries.find((e) => e.buffId === '4086025_6_4')!.active;
    expect(activeFor('CCT_ATTACKER')).toBe(false);
    expect(activeFor('CCT_MAGE')).toBe(true);
  });

  it('BT_LIMIT_DMG_TURN du boss : signalé, jamais tu', () => {
    // 50000010 : plafond de dégâts par tour (licence_upgrade64).
    const limit = staticBossPassives('50000010', data.targets!, data.buffs)!;
    expect(limit.unresolved.find((u) => u.buffId === 'licence_upgrade64')?.reason).toContain(
      'plafond',
    );
    expect(limit.entries.some((e) => e.buffId === 'licence_upgrade64')).toBe(false);
  });

  it('passif de FICHE (BT_STAT_PREMIUM) : porté par `Monster.statPremium`, ni entrée ni unresolved', () => {
    // 4244004 : Monad Gate route 3, DEF +1000 % de fiche (skill 165301).
    const premium = staticBossPassives('4244004', data.targets!, data.buffs)!;
    const row = data.buffs.buffs['monad_gate_new_route_3_1']![0];
    expect(statPremiumCovered(row)).toBe(true);
    expect(premium.unresolved.some((u) => u.buffId === 'monad_gate_new_route_3_1')).toBe(false);
    expect(premium.entries.some((e) => e.buffId === 'monad_gate_new_route_3_1')).toBe(false);
    expect(getMonster('4244004')!.statPremium!.def!.rate).toBe(row.value);
  });

  it('pas de double compte sur la donnée réelle : chaque ligne couverte est dans `statPremium`, jamais ailleurs', () => {
    let covered = 0;
    for (const id of Object.keys(data.targets!.targets)) {
      const st = staticBossPassives(id, data.targets!, data.buffs)!;
      for (const ref of data.targets!.targets[id]!.skills) {
        const skill = data.targets!.skills[ref.id];
        if (skill?.subType !== 'PASSIVE') continue;
        for (const buffId of skill.levels[0]?.buffIds ?? []) {
          for (const row of data.buffs.buffs[buffId] ?? []) {
            if (!statPremiumCovered(row)) continue;
            covered++;
            expect(
              st.entries.some((e) => e.buffId === buffId),
              `${id} ${buffId}`,
            ).toBe(false);
            expect(
              st.unresolved.some((u) => u.buffId === buffId),
              `${id} ${buffId}`,
            ).toBe(false);
            // Le champ porte la stat, du même signe (plusieurs lignes peuvent s'y sommer).
            const p = Object.values(getMonster(id)?.statPremium ?? {});
            const v = row.value ?? 0;
            expect(
              p.some(
                (x) =>
                  Math.sign((row.applyingType === 'OAT_RATE' ? x.rate : x.flat) ?? 0) ===
                  Math.sign(v),
              ),
              `${id} ${buffId}`,
            ).toBe(true);
          }
        }
      }
    }
    expect(covered).toBeGreaterThan(100);
  });

  it('un BuffID listé deux fois sans IsIDOverlap ne compte qu’une fois', () => {
    // Passif 170057 des raids de guilde : `guild_raid_common_10` deux fois.
    const s = staticBossPassives('440400470', data.targets!, data.buffs)!;
    expect(s.entries.filter((e) => e.buffId === 'guild_raid_common_10')).toHaveLength(1);
  });
});

describe('passives — skills de perso portés par un monstre (audit du 27/12, DG-1)', () => {
  const kit = (id: string) => staticBossPassives(id, data.targets!, data.buffs)!.entries;

  it('Eliza boss : ses deux réductions de dégâts permanentes comptent', () => {
    // Skill 6, son passif de classe : lu dans les tables de skills de PERSO.
    const cut = kit('401301').filter((e) => e.buff.stat === 'ST_DMG_REDUCE_RATE');
    expect(cut.map((e) => [e.buffId, e.side, e.condition, e.buff.value])).toEqual([
      ['2000035_2_6', 'defender', undefined, lv('2000035_2_6')],
      ['2000035_2_9', 'defender', undefined, lv('2000035_2_9')],
    ]);
  });

  it('Lyla en renfort : le niveau 1 du buff seul, jamais la somme des niveaux', () => {
    expect(data.buffs.buffs['2000047_2_2']!.length).toBeGreaterThan(1);
    const cut = kit('4500051').filter((e) => e.buffId === '2000047_2_2');
    expect(cut.map((e) => e.buff.value)).toEqual([lv('2000047_2_2')]);
  });
});

describe('passives — avantage forcé dans le moteur (même drapeau que le taux du coup)', () => {
  const darkBoss = (monsterId: string): TargetBuildInput => ({
    element: 'dark',
    stats: { hp: 500000, def: 2000 },
    boss: true,
    monsterId,
  });
  const reduceOn = (r: ReturnType<typeof buildDamageReport>, slot: string, burst?: number) =>
    r.slots
      .find((sl) => sl.slot === slot && sl.burst === burst)!
      .report.states[0].branches[0].trace!.find((t) => t.ref === '§ 9.2')!.out;

  it('Ame (eau, neutre vs ténèbres) : le S2 et ses bursts voient l’avantage, le S1 non', () => {
    // 2000019_2_1 : BT_DMG_ELEMENT_SUPERIORITY restreint au S2 et aux bursts.
    const r = buildDamageReport(attacker('2000019'), darkBoss('401801'), data, { trace: true });
    const entries = r.bossPassives!.entries;
    const win = entries.filter((e) => e.condition === 'ATTACKER_ELEMENT_WIN');
    const equal = entries.filter((e) => e.condition === 'ATTACKER_ELEMENT_EQUAL');
    expect(win.length).toBeGreaterThan(0);
    expect(equal.length).toBeGreaterThan(0);
    for (const e of win) {
      expect(e.active).toBe(false);
      expect(e.bySkill?.SKT_SECOND).toBe(true);
      expect(e.bySkill?.SKT_FIRST).toBeUndefined();
    }
    for (const e of equal) expect(e.bySkill?.SKT_SECOND).toBe(false);
    // § 9.2 de la ligne S2 = la somme du cas WIN, celle du S1 = le cas neutre.
    // `tower_hard_mob_18_07` ne joue que sur les skills de zone.
    const sum = (list: typeof entries) =>
      list
        .filter((e) => e.side === 'defender' && e.buff.type === 'BT_DMG_REDUCE' && !e.callers)
        .reduce((acc, e) => acc + (e.buff.value ?? 0), 0);
    const total = (list: typeof entries) => list.reduce((acc, e) => acc + (e.buff.value ?? 0), 0);
    const plain = entries.filter((e) => e.side === 'defender' && e.condition === undefined);
    const area = (skill: string) =>
      total(entries.filter((e) => e.active && e.callers?.includes(skill)));
    expect(reduceOn(r, 'S2')).toBe(sum([...plain, ...win]) + area('SKT_SECOND'));
    expect(reduceOn(r, 'S1')).toBe(sum([...plain, ...equal]) + area('SKT_FIRST'));
    expect(reduceOn(r, 'S2')).not.toBe(reduceOn(r, 'S1'));
    expect(reduceOn(r, 'S2', 1)).toBe(reduceOn(r, 'S2'));
  });

  it('drapeau global (passif de fusion 7072) : la condition WIN du kit s’allume aussi', () => {
    // 2700070 : `core_passive_element_super` (SKT_ALL) + `core_passive_element_dmg`
    // (BT_DMG sous ATTACKER_ELEMENT_WIN), même niveau du passif de fusion.
    const r = buildDamageReport(attacker('2700070'), target(), data);
    const dmg = r.kitPassives!.entries.find((e) => e.buffId === 'core_passive_element_dmg');
    expect(dmg).toBeDefined();
    expect(dmg!.active).toBe(true); // ténèbres vs terre : neutre sans le drapeau
    // Côté boss : la réduction « avantage » du Chimera s'applique (feu = WIN).
    const one = r.bossPassives!.entries.find((e) => e.buffId === '1')!;
    expect(one.active).toBe(true);
    expect(one.bySkill).toBeUndefined();
  });
});

describe('passifs du boss dont le jeu ne garde qu’un (`CBuff`)', () => {
  const run = (z: Partial<CalculatorUrlState>, hero = '2000008') => {
    const { attacker: a, target: t } = buildInputsFromZ(
      {
        a: hero,
        si: 0,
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
      { resolvePreset: resolvePresetTarget },
    );
    // Avec la table d'équipement : l'EE de Rhona compte, comme sur le site.
    const equipment = equipmentData as unknown as DamageData['equipment'];
    const r = buildDamageReport(a!, t!, { ...data, equipment });
    return {
      def: r.targetStats.def,
      dmgRed: r.targetStats.dmgRed,
      res: r.targetStats.res,
      critRate: r.combatStats.critical_rate,
      atk: r.combatStats.atk,
      unresolvedFx: r.unresolvedFx,
      bossChips: r.bossChips,
      damage: r.slots
        .filter((l) => /^S[123]$/.test(l.slot) && l.burst === undefined)
        .map((l) => l.report.states[0].branches[0].totalDamage),
      replaced: (r.bossPassives?.entries ?? [])
        .filter((e) => e.replacedBy !== undefined)
        .map((e) => [e.buffId, e.replacedBy]),
      active: (r.bossPassives?.entries ?? []).filter((e) => e.active).map((e) => e.buffId),
    };
  };

  // Rhona 2000008, coups normaux. Les deux skills d'enrage posent chacun leur
  // −40 % de dégâts reçus : un seul tient. Aux stages 11 à 13, 4076009_4_5
  // double la valeur, une fois.
  it.each([
    [10, '50205010:407600959', 500, [6226, 6957, 11159]],
    [11, '50205011:407600960', 910, [4626, 5391, 8861]],
    [12, '50205012:407600961', 920, [3746, 4496, 7558]],
    [13, '50205013:407600962', 930, [3544, 4260, 7257]],
  ])('Amadeus stage %i enragé : une seule réduction', (_, ti, dmgRed, damage) => {
    const r = run({ ti, en: 1 });
    expect(r.replaced).toHaveLength(1);
    expect(r.dmgRed).toBe(dmgRed);
    expect(r.damage).toEqual(damage);
  });

  it.each([
    ['Rift 76000102', '76000102:724044001', 5346],
    ['A Knight’s Pride 410205', '410205:84044001', 5092],
  ])('%s : les deux DEF +50 %% du même groupe, niveau 2 gardé', (_, ti, def) => {
    const [low, high] = ['very_hard_ep1_2_4_3', 'very_hard_ep1_2_4_4'];
    const both = run({ ti, cs: [low, high] });
    expect(both.def).toBe(def);
    expect(both.replaced).toEqual([[low, high]]);
    // Les deux cases restent cochées : l'une ne décoche pas l'autre.
    expect(both.active).toEqual(expect.arrayContaining([low, high]));
    for (const one of [low, high]) {
      const alone = run({ ti, cs: [one] });
      expect(alone.replaced).toEqual([]);
      expect(alone.damage).toEqual(both.damage);
    }
  });

  it.each([
    ['Tower of Darkness 100F', '40242100:5050150', 6396],
    ['Universal Tower 99F', '40252099:62101070', 3808],
  ])('%s : deux DEF +50 %% sans groupe, une seule tient', (_, ti, def) => {
    expect(run({ ti, cs: ['tower_element_52797', 'tower_element_52753'] }).def).toBe(def);
  });

  it('Skyward Tower: Very Hard 5F : la réduction de la tour et celle de l’enrage', () => {
    const cs = ['tower_very_hard_common_dmg_reduce_single'];
    const ti = '40103005:40103017';
    expect(run({ ti, cs, en: 1 }).dmgRed).toBe(534);
    expect(run({ ti, cs }).dmgRed).toBe(534);
    expect(run({ ti, en: 1 }).dmgRed).toBe(534);
  });

  // Un malus par élément de héros, tous du même groupe : jamais ensemble.
  it('Amadeus stage 12 : chaque élément garde son malus de critique', () => {
    const ti = '50205012:407600961';
    for (const [hero, own] of [
      [EARTH, '4076009_4_4_10'],
      [WATER, '4076009_4_4_11'],
      [FIRE, '4076009_4_4_12'],
    ]) {
      const r = run({ ti }, hero);
      expect(r.active).toContain(own);
      expect(r.replaced).toEqual([]);
      expect(r.critRate).toBe(500);
    }
  });

  // Giant Ruins Guardian : la chip « DEF augmentée » et le passif du boss sont
  // le même effet. L'une comme l'autre allume `very_hard_ep1_2_4_1` (il réduit
  // les coups quand il porte « DEF augmentée »).
  it('Rift 76000102 : la chip DEF +50 % et le passif du boss ne comptent qu’une fois', () => {
    const ti = '76000102:724044001';
    const high = 'very_hard_ep1_2_4_4';
    const chip = run({ ti, d: ['t_def'] });
    expect(chip.def).toBe(5346);
    expect(chip.damage).toEqual([426, 980, 1509]);
    const both = run({ ti, d: ['t_def'], cs: [high] });
    expect(both.replaced).toEqual([[high, 't_def']]);
    expect(both.bossChips).toEqual({ t_def: 'same' });
    expect(chip.bossChips).toBeUndefined();
    expect([both.def, both.damage]).toEqual([chip.def, chip.damage]);
    const all = run({ ti, d: ['t_def'], cs: ['very_hard_ep1_2_4_3', high] });
    expect([all.def, all.damage]).toEqual([chip.def, chip.damage]);
  });

  // `CASTER_HAS_BUFF` 6 lit tous les buffs du boss, pas les seules chips.
  it.each([
    ['Rift 76000102', '76000102:724044001', 'very_hard_ep1_2_4_4', [426, 980, 1509]],
    ['A Knight’s Pride 410205', '410205:84044001', 'very_hard_ep1_2_4_4', [441, 1015, 1556]],
    [
      'Planetary Control Unit Epsilon stage 1',
      '70701001:440700070',
      'guild_raid_03_1_5_3',
      [603, 1389, 2105],
    ],
  ])('%s : la case « DEF augmentée » du boss vaut la chip', (_, ti, own, damage) => {
    const byCase = run({ ti, cs: [own] });
    expect(byCase.damage).toEqual(damage);
    expect(run({ ti, d: ['t_def'] }).damage).toEqual(damage);
    // Rien de coché : la réduction du boss ne joue pas.
    const cond = /_4_4$/.test(own) ? 'very_hard_ep1_2_4_1' : 'guild_raid_03_1_5_2';
    expect(byCase.active).toContain(cond);
    expect(run({ ti }).active).not.toContain(cond);
  });

  // Le break pose des débuffs sur le boss : « n'a aucun débuff » tombe.
  it('Three Cries en break : sa protection « aucun débuff » ne joue plus', () => {
    const ti = '140113:4014006';
    expect(run({ ti }).active).toContain('4500350_4_1');
    const broken = run({ ti, bk: 1 });
    expect(broken.active).not.toContain('4500350_4_1');
    expect(broken.damage).toEqual([2569, 2917, 5419]);
  });

  it('une chip d’un autre effet, ou un passif cumulable : les deux comptent', () => {
    const ti = '76000102:724044001';
    const cs = ['very_hard_ep1_2_4_4'];
    // 3564 × (1 + 50 % − 50 %) : la baisse et la hausse ont deux infobulles.
    expect(run({ ti, d: ['t_def_down'], cs })).toMatchObject({ def: 3564, replaced: [] });
    // Même infobulle que la chip, mais `IsTypeOverlap`.
    const own = 'tower_element_52927_0';
    const stack = { ti: '40222035:62001021', cs: [own] };
    const none = run({ ti: stack.ti }).def!;
    const both = run({ ...stack, d: ['t_def'] });
    expect(both.replaced).toEqual([]);
    expect(both.def).toBe(none * 2);
  });

  it('en donnée, un passif de cible qu’une chip remplace a la valeur de la chip', () => {
    const chips = Object.entries(FX_CATALOG).filter(
      ([key, b]) => key.startsWith('t_') && b?.type === 'BT_STAT',
    );
    const uneven = new Set<string>();
    let pairs = 0;
    for (const id of Object.keys(data.targets!.targets))
      for (const e of staticBossPassives(id, data.targets!, data.buffs)?.entries ?? []) {
        const row = data.buffs.buffs[e.buffId]?.[0];
        if (e.side !== 'defender' || row?.type !== 'BT_STAT' || row.isTypeOverlap) continue;
        for (const [key, chip] of chips) {
          if (e.buff.tooltipId !== chip!.tooltipId) continue;
          pairs++;
          if (e.buff.value !== chip!.value || e.buff.stat !== chip!.stat)
            uneven.add(`${e.buffId} / ${key}`);
        }
      }
    expect(pairs).toBeGreaterThan(0);
    expect([...uneven]).toEqual([]);
  });

  it.each([
    // `ti`, case du boss, DEF, dégâts : même effet que la chip, autre infobulle.
    ['Tower of Darkness 100F', '40242100:5050150', 'tower_element_52797', 6396, [4535, 4816, 7531]],
    ['Weekly Conquest Ksai', '70600015:51000028', 'licence_week_62', 6826, undefined],
  ])(
    '%s : la chip DEF +50 %% et un passif égal sans la même infobulle',
    (_, ti, own, def, damage) => {
      const both = run({ ti, d: ['t_def'], cs: [own] });
      expect(both.replaced).toEqual([[own, 't_def']]);
      expect(both.def).toBe(def);
      expect(both.damage).toEqual(run({ ti, d: ['t_def'] }).damage);
      if (damage) expect(both.damage).toEqual(damage);
    },
  );

  // Le break retire déjà 100 % de RES (`BID_BREAK_3`) : la chip « RES réduite »
  // ne la retire pas une deuxième fois, et « RES augmentée » la ramène à sa base.
  it('en break, la RES −100 % du boss et la chip ne comptent qu’une fois', () => {
    const ti = '76000102:724044001';
    const base = run({ ti }).res;
    expect(base).toBe(430);
    // 391 de RES, +10 % propre à ce boss : 391 × (1 + 10 % − 100 %).
    expect(run({ ti, bk: 1 }).res).toBe(39);
    expect(run({ ti, bk: 1, d: ['t_res_down'] }).res).toBe(39);
    const both = run({ ti, bk: 1, d: ['t_res', 't_res_down'] });
    expect(both.replaced).toEqual([['BID_BREAK_3', 't_res_down']]);
    expect(both.res).toBe(base);
  });

  it('Skyward Tower: Hard 35F : la DEF +99999 permanente refuse la chip', () => {
    const ti = '40102035:5203502';
    const chip = run({ ti, d: ['t_def'] });
    expect(chip.def).toBe(run({ ti }).def);
    expect(chip.damage).toEqual(run({ ti }).damage);
    expect(chip.unresolvedFx).toEqual(['t_def — remplacée par tower_hard_mob_35_03']);
    expect(chip.bossChips).toEqual({ t_def: 'refused' });
  });

  // Chips du héros face aux buffs que le boss lui pose. 2000001 frappe à l'ATK,
  // 2000003 gagne à la vitesse.
  it.each([
    [
      'Grand Calamari stage 13, ATK −30 %',
      '50105013:403400362',
      '2000001',
      'atk_down',
      '4034003_5_2',
      [607, 887, 723],
    ],
    [
      'Grand Calamari stage 13, SPD −30 %',
      '50105013:403400362',
      '2000003',
      'spd_down',
      '4034003_5_1',
      [994, 1048, 758],
    ],
    [
      'Weekly Conquest Anubis Guardian, ATK +30 %',
      '70600018:51000031',
      '2000001',
      'atk',
      'licence_week_102',
      [1698, 2480, 2022],
    ],
  ])('%s : la chip du héros et le buff du boss ne comptent qu’une fois', (...args) => {
    const [, ti, hero, chip, own, damage] = args;
    const both = run({ ti, b: [chip], en: 1 }, hero);
    expect(both.replaced).toEqual([[own, chip]]);
    expect(both.damage).toEqual(damage);
    expect(both.damage).toEqual(run({ ti, en: 1 }, hero).damage);
  });

  // ATK −30 % posée une seule fois, à l'entrée en enrage : la chip la remplace.
  it.each([
    ['Water Tower 90F', '40212090:62005108'],
    ['Universal Tower 50F', '40252050:62101044'],
  ])('%s enragée : la chip ATK +30 %% prend la place de l’ATK −30 %% du boss', (_, ti) => {
    const both = run({ ti, b: ['atk'], en: 1 }, '2000001');
    expect(both.replaced).toEqual([['event_monster_buff_282', 'atk']]);
    expect(both.bossChips).toEqual({ atk: 'replaces' });
    expect(both.atk).toBe(6500);
    expect(run({ ti, en: 1 }, '2000001').atk).toBe(3500);
  });

  // DEF −50 % reposée à chaque fin de tour : elle garde la place.
  it('World Boss Harshna : la DEF −50 % du boss refuse la chip DEF +50 %', () => {
    const z = { ti: '55600001:4086025', cs: ['4086025_6_1'] };
    const both = run({ ...z, d: ['t_def'] }, '2000001');
    expect(both.bossChips).toEqual({ t_def: 'refused' });
    expect(both.def).toBe(run(z, '2000001').def);
    expect(both.def).toBeLessThan(run({ ti: z.ti }, '2000001').def!);
  });

  describe('chip contre passif du boss', () => {
    const chip = FX_CATALOG.t_def!;
    const row = (more: object) =>
      ({
        level: 1,
        type: 'BT_STAT',
        stat: 'ST_DEF',
        applyingType: 'OAT_RATE',
        buffDebuffType: 'BUFF',
        value: 500,
        turnDuration: 2,
        ...more,
      }) as Parameters<typeof chipVersusPassive>[1];
    it.each([
      ['même effet', {}, 'chip'],
      ['même infobulle, avec un groupe', { tooltipId: 6, priorityGroup: 1 }, 'chip'],
      ['autre infobulle, avec un groupe', { priorityGroup: 1 }, undefined],
      ['cumulable', { tooltipId: 6, isTypeOverlap: true }, undefined],
      ['autre stat', { stat: 'ST_ATK' }, undefined],
      ['débuff', { buffDebuffType: 'DEBUFF', value: -500 }, undefined],
      ['premium', { type: 'BT_STAT_PREMIUM' }, undefined],
      ['autre valeur, permanent', { value: 200, turnDuration: -1 }, 'passive'],
      [
        'autre valeur, reposé à chaque tour, 4 tours',
        { value: 200, turnDuration: 4, createType: 'ON_TURN_END_DEFENDER' },
        'passive',
      ],
      [
        'autre valeur, reposé mais plus court',
        { value: 200, turnDuration: 2, createType: 'ON_TURN' },
        undefined,
      ],
      [
        'autre valeur, posé une seule fois',
        { value: 200, turnDuration: 4, createType: 'SKILL_FINISH' },
        'chip',
      ],
    ])('%s', (_, more, kept) => {
      expect(chipVersusPassive(chip, row(more))).toBe(kept);
    });

    // Rouge = un passif reposé à chaque tour, d'une autre valeur et plus court
    // qu'une chip : la règle ne le tranche pas.
    it('en donnée, toute paire qui se remplace est tranchée', () => {
      const open = new Set<string>();
      for (const id of Object.keys(data.targets!.targets))
        for (const e of staticBossPassives(id, data.targets!, data.buffs)?.entries ?? []) {
          const r = data.buffs.buffs[e.buffId]?.[0];
          if (r?.type !== 'BT_STAT' || r.isTypeOverlap || r.priorityGroup) continue;
          for (const [key, fx] of Object.entries(FX_CATALOG)) {
            if (fx?.type !== 'BT_STAT' || key.startsWith('t_') !== (e.side === 'defender'))
              continue;
            if (fx.stat !== r.stat) continue;
            if ((fx.debuff === true) !== (e.buff.debuff === true)) continue;
            if (chipVersusPassive(fx, r) === undefined) open.add(`${e.buffId} / ${key}`);
          }
        }
      expect([...open]).toEqual([]);
    });
  });

  describe('règle de remplacement', () => {
    const row = (more: Partial<DamageData['buffs']['buffs'][string][number]>) => [
      { level: 1, type: 'BT_STAT', stat: 'ST_DEF', buffDebuffType: 'BUFF', value: 1, ...more },
    ];
    const kept = (
      a: Parameters<typeof row>[0],
      b: Parameters<typeof row>[0],
      sides: ['attacker' | 'defender', 'attacker' | 'defender'] = ['defender', 'defender'],
    ) => {
      const entries = ['a', 'b'].map((buffId, i) => ({ buffId, side: sides[i] }));
      const out = replacedPassives(entries, { buffs: { a: row(a), b: row(b) } });
      return entries.filter((e) => !out.has(e)).map((e) => e.buffId);
    };
    it.each([
      [
        'même groupe : le niveau le plus haut',
        { priorityGroup: 1, priorityLevel: 2 },
        { priorityGroup: 1, priorityLevel: 1 },
        ['a'],
      ],
      [
        'même groupe, même niveau : le premier',
        { priorityGroup: 1, priorityLevel: 1 },
        { priorityGroup: 1, priorityLevel: 1 },
        ['a'],
      ],
      [
        'le groupe prime sur le type',
        { priorityGroup: 1, priorityLevel: 1, stat: 'ST_ATK' },
        { priorityGroup: 1, priorityLevel: 2 },
        ['b'],
      ],
      ['deux groupes : les deux', { priorityGroup: 1 }, { priorityGroup: 2 }, ['a', 'b']],
      [
        'un groupe et sans groupe, ordre inconnu : les deux (choix du moteur)',
        { priorityGroup: 1 },
        {},
        ['a', 'b'],
      ],
      ['sans groupe, même durée : le dernier', { turnDuration: 3 }, { turnDuration: 3 }, ['b']],
      ['sans groupe : le plus long', { turnDuration: 6 }, { turnDuration: 4 }, ['a']],
      [
        'permanent et temporaire, ordre inconnu : le permanent (choix du moteur)',
        { turnDuration: -1 },
        { turnDuration: 9 },
        ['a'],
      ],
      ['IsTypeOverlap d’un seul côté : les deux', { isTypeOverlap: true }, {}, ['a', 'b']],
      ['autre stat : les deux', { stat: 'ST_ATK' }, {}, ['a', 'b']],
      ['un buff et un débuff : les deux', { buffDebuffType: 'DEBUFF' }, {}, ['a', 'b']],
      [
        'un premium ne remplace rien',
        { type: 'BT_STAT_PREMIUM' },
        { type: 'BT_STAT_PREMIUM' },
        ['a', 'b'],
      ],
    ])('%s', (_, a, b, expected) => {
      expect(kept(a, b)).toEqual(expected);
    });
    it('deux porteurs : les deux', () => {
      expect(kept({}, {}, ['attacker', 'defender'])).toEqual(['a', 'b']);
    });

    // L'ordre de pose n'est pas connu : tant que les deux valeurs sont égales,
    // celui qu'on garde ne change aucun montant. Rouge = une paire à trancher.
    it('en donnée, deux passifs qui se remplacent ont la même valeur', () => {
      const uneven = new Set<string>();
      let pairs = 0;
      for (const id of Object.keys(data.targets!.targets)) {
        const entries = staticBossPassives(id, data.targets!, data.buffs)?.entries ?? [];
        entries.forEach((b, i) => {
          for (const a of entries.slice(0, i)) {
            if (!replacedPassives([a, b], data.buffs).size) continue;
            pairs++;
            if (a.buff.value !== b.buff.value || a.buff.applyingType !== b.buff.applyingType)
              uneven.add(`${a.buffId} / ${b.buffId}`);
          }
        });
      }
      expect(pairs).toBeGreaterThan(0);
      expect([...uneven]).toEqual([]);
    });
  });
});
