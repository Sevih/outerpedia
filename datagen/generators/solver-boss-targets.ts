/**
 * Générateur SOLVER — `boss-targets.json` : un boss comme CIBLE de dégâts, pour
 * le champ boss de l'Optimizer de gear-solver. Ajout du 20/12/2026, `schema`
 * inchangé. Dimensional Singularity seulement ; World Boss et Guild Raid
 * entreraient comme d'autres clés de `modes`, à la même forme.
 *
 * MÊMES RÈGLES QUE LE CALCULATEUR DU SITE : les passifs sont ceux que classe
 * `staticBossPassives` (src/lib/damage/passives.ts), les rangs et l'EX Buff ceux
 * de `addedBossPassives` et `singularityExChoice`, les stats celles de
 * `combatStatAt`. Ce fichier ne fait que les PROJETER ; une règle se change
 * là-bas, jamais ici.
 *
 * Lecture :
 *   - clés : `id` de mode et de boss de `team-bosses.json` ;
 *   - `tiers` : rang atteint. `def` et `dmgRed` = stats de combat du boss, sans les
 *     quirks du compte ; `dmgRed` (‰) = fiche + réduction du rang. `offElement` =
 *     ‰ retirés des dégâts FINAUX d'un héros sans avantage d'élément. `exBuff` =
 *     clé d'`exBuffs` que le jeu applique à ce rang ;
 *   - `atk` et `eff` (tiers, ajout du 20/12/2026) : pour les Chaos Modules qui
 *     comparent une stat de la cible à celle du héros (`condStat` de
 *     `chaos-module-options.json`). Sans les hausses temporaires du boss (+30 % d'ATK
 *     après certains skills) ni l'effet des alliés ;
 *   - `hp` (tiers, ajout du 20/12/2026) : PV max de combat, pour un bonus proportionnel
 *     aux PV de la cible (`gear-effects.json` › `scale`). Boss à score : la largeur de
 *     la tranche du rang, cf. `scoredBossHp` ;
 *   - `enemies` (ajout du 20/12/2026) : ennemis présents avec le boss, lui compris,
 *     pour `per: 'missing_enemy'` de `kitDmg` / `eeDmg` ;
 *   - `buffs` (ajout du 20/12/2026) : buffs que le boss porte tout le combat et que le
 *     jeu compte (`GetBuffCount` : `ToolTipID` > 0, hors neutres), invisibles compris,
 *     pour `per: 'target_buffs'` de `kitDmg` / `eeDmg`. Kit et options de rang ; le
 *     même aux rangs servis (le build jette sinon). Absent = aucun ;
 *   - `immune` (ajout du 20/12/2026) : types d'effets auxquels le boss est immunisé
 *     (`buffImmune`), pour `ownDebuffs` de `characters.json`. Absent = aucun ;
 *   - taux de dégâts = 1000 ‰ + bonus du héros + `dmg` − `dmgRed`, jamais sous 300 ‰ :
 *     sans ce plancher la somme serait négative (`dmgRed` vaut 2500 ou 3500) ;
 *   - `passives` : ce qui change les dégâts que les héros infligent. Sans aucune
 *     condition = toujours actif. `effect` :
 *       `dmg`      ‰ ajoutés au taux de dégâts (positif = le héros tape plus fort) ;
 *       `def`      ‰ sur la DEF du boss ;
 *       `chc`      ‰ ajoutés au taux critique du héros ;
 *       `crit_dmg` ‰ ajoutés au taux d'un coup CRITIQUE seulement ;
 *   - `class` / `element` : héros concerné ; `team` : nombre EXACT de membres de
 *     l'équipe, héros compris ; `state` : à déclarer par le joueur, un même libellé
 *     = une seule case pour toutes ses lignes ; `unless` : id du
 *     passif qui l'annule ; `stacks` : plafond, `value` = un stack ; `per` :
 *     `value` par buff ou par débuff porté par le héros, sans plafond connu.
 *
 * Écarté : ce qui ne change pas un coup (SPD, DoT, dégâts de break, dégâts reçus)
 * et ce qui ne sert que les attaques de soutien. Un effet ou une condition que
 * cette forme ne sait pas dire est signalé au build et absent du fichier.
 */
import en from '../../src/i18n/locales/en';
import { applyStatEnhance } from '../../src/lib/damage/aggregate';
import { conditionBuffRef } from '../../src/lib/damage/gear';
import {
  addedBossPassives,
  CLASS_ENUM,
  conditionForAttacker,
  staticBossPassives,
  teamClassOf,
  type BossPassiveEntry,
} from '../../src/lib/damage/passives';
import { singularityExChoice } from '../../src/lib/damage/singularity';
import { combatStatAt, expandRankContexts } from '../../src/lib/monster-stats';
import { damageBuffRows, type DamageBuffLevel } from '../damage/buffs';
import { buildDamageTargets } from '../damage/targets';
import { buildMonsters } from '../extractor/specs/monster';
import { buildEffectGlossary } from '../lib/effects';
import { buildEncounters } from './encounters';
import type { SingularityData } from './singularity';

export interface BossTargetPassive {
  /** Id du buff. */
  id: string;
  effect: 'dmg' | 'def' | 'chc' | 'crit_dmg';
  value: number;
  class?: string;
  element?: string;
  team?: { count: number; class?: string; element?: string };
  state?: { en: string };
  unless?: string;
  stacks?: number;
  per?: 'hero_buffs' | 'hero_debuffs';
}

export interface BossTargetTier {
  hp: number;
  atk: number;
  eff: number;
  def: number;
  dmgRed: number;
  offElement?: number;
  exBuff?: string;
}

export interface BossTarget {
  element: string;
  enemies: number;
  buffs?: number;
  immune?: string[];
  tiers: Record<string, BossTargetTier>;
  passives: BossTargetPassive[];
}

export interface BossTargetsFile {
  modes: Record<
    'dimensional-singularity',
    {
      exBuffs: Record<string, { value: number; class?: string; element?: string }>;
      bosses: Record<string, BossTarget>;
    }
  >;
}

/**
 * Buffs permanents comptés que posent ces ids sur le boss lui-même : passifs sans
 * condition ni fin, sûrs, `ToolTipID` > 0, ni débuff ni neutres. Un id une fois.
 */
export function permanentBuffs(ids: string[], rows: Record<string, DamageBuffLevel[]>): number {
  return [...new Set(ids)].filter((b) => {
    const r = rows[b]?.at(-1);
    return (
      !!r &&
      r.targetType === 'ME' &&
      ['PASSIVE', 'PASSIVE2', 'ON_SPAWN', 'ON_SPAWN2'].includes(r.createType ?? '') &&
      r.conditionType === undefined &&
      r.turnDuration === -1 &&
      (r.tooltipId ?? 0) > 0 &&
      r.createRate >= 1000 &&
      r.buffDebuffType === 'BUFF'
    );
  }).length;
}

/** Rangs servis (demande du lecteur). */
const TIERS = ['SSS', 'EX'];
const ELEMENTS = ['CET_EARTH', 'CET_WATER', 'CET_FIRE', 'CET_LIGHT', 'CET_DARK'];
/** `STAT_TYPE` du client comparé par un passif de Singularity. */
const COMPARED_STATS: Record<number, string> = { 3: 'Speed' };

/** Libellé anglais du calculateur du site (`tools.damage-calculator.context.*`). */
export const calculatorLabel = (key: string): string => {
  const s = (en as Record<string, string>)[`tools.damage-calculator.context.${key}`];
  if (!s) throw new Error(`boss-targets : libellé ${key} absent du calculateur`);
  return s;
};
const classOf = (value: number | undefined): string | undefined =>
  Object.keys(CLASS_ENUM).find((c) => CLASS_ENUM[c] === value);

/** Sans effet sur un coup de héros : écartés en connaissance de cause. */
const IGNORED_STATS = new Set(['ST_SPEED', 'ST_DMG_REDUCE_RATE']);
const IGNORED_TYPES =
  /^BT_(WG_DMG_REDUCE|STAT_(BUFF|DEBUFF)_ENHANCE|(BURN|BLEED|POISON|LIGHTNING|CURSE|PUNISH|2000092)_ENHANCE|ENHANCE_(COMMON|ALL))$/;

/**
 * Ce que l'entrée change à un coup de héros : `null` = rien, `undefined` = cette
 * forme ne sait pas le dire.
 */
function effectOf(
  e: BossPassiveEntry,
): Pick<BossTargetPassive, 'effect' | 'value' | 'per'> | null | undefined {
  const { type, stat, applyingType, value = 0 } = e.buff;
  if (IGNORED_TYPES.test(type)) return null;
  if (e.side === 'attacker') {
    if (type === 'BT_DMG') return { effect: 'dmg', value };
    if (type === 'BT_DMG_OWNER_BUFF') return { effect: 'dmg', value, per: 'hero_buffs' };
    if (type === 'BT_DMG_OWNER_DEBUFF') return { effect: 'dmg', value, per: 'hero_debuffs' };
    if (type !== 'BT_STAT' || stat === undefined) return undefined;
    if (IGNORED_STATS.has(stat)) return null;
    if (applyingType !== 'OAT_ADD') return undefined;
    if (stat === 'ST_DMG_BOOST') return { effect: 'dmg', value };
    if (stat === 'ST_CRITICAL_RATE') return { effect: 'chc', value };
    if (stat === 'ST_CRITICAL_DMG_RATE') return { effect: 'crit_dmg', value };
    return undefined;
  }
  // Côté boss, une réduction positive affaiblit le coup : le signe se retourne.
  if (type === 'BT_DMG_REDUCE') return { effect: 'dmg', value: -value };
  if (type !== 'BT_STAT') return undefined;
  if (stat === 'ST_DEF' && applyingType === 'OAT_RATE') return { effect: 'def', value };
  if (applyingType !== 'OAT_ADD') return undefined;
  if (stat === 'ST_DMG_REDUCE_RATE') return { effect: 'dmg', value: -value };
  if (stat === 'ST_E_CRI_DMG_REDUCE') return { effect: 'crit_dmg', value: -value };
  return undefined;
}

type Gate = Pick<BossTargetPassive, 'class' | 'element' | 'team' | 'state' | 'unless'>;

/** Quand l'entrée agit, vu du héros ; `undefined` = non exprimable. */
function gateOf(e: BossPassiveEntry, effectName: (id: string) => string): Gate | undefined {
  const out: Gate = {
    ...(e.targetClass !== undefined ? { class: e.targetClass } : {}),
    ...(e.targetElement !== undefined ? { element: ELEMENTS[e.targetElement] } : {}),
  };
  // Réservé à certains skills : aucun boss de Singularity n'en porte.
  if (e.callers) return undefined;
  if (e.rage) return { ...out, state: { en: 'Boss enraged' } };
  if (e.unless !== undefined) return { ...out, unless: e.unless };
  const condition = conditionForAttacker(e);
  if (condition === undefined) return out;
  const value = e.conditionValue ?? 0;
  const label = (s: string): Gate => ({ ...out, state: { en: s } });

  const count = /^OWNER_TEAM_(ELEMENT|CLASS)_([A-Z]+)_COUNT$/.exec(condition);
  if (count) {
    const who =
      count[1] === 'ELEMENT'
        ? { element: `CET_${count[2]}` }
        : { class: teamClassOf(`MY_TEAM_${count[2]}`) };
    return { ...out, team: { count: value, ...who } };
  }
  if (condition === 'OWNER_CLASS') {
    const cls = classOf(value);
    return cls === undefined ? undefined : { ...out, class: cls };
  }
  if (condition === 'OWNER_ELEMENT') return { ...out, element: ELEMENTS[value] };
  if (condition === 'OWNER_RUN_COUNTER') return label(calculatorLabel('cond.owner_run_counter'));
  if (condition === 'OWNER_HPRATE_UNDER' || condition === 'OWNER_HPRATE_OVER')
    return label(
      calculatorLabel(`cond.${condition.toLowerCase()}`).replace('{n}', String(value / 10)),
    );
  const compare = /^OWNER_(OVER|UNDER)_COMPARE_TO_STAT_CASTER$/.exec(condition);
  if (compare && COMPARED_STATS[value])
    return label(
      calculatorLabel(`cond.owner_stat_${compare[1].toLowerCase()}`).replace(
        '{stat}',
        COMPARED_STATS[value],
      ),
    );
  const ref = conditionBuffRef(condition, value);
  if (ref !== undefined) {
    const key = condition.startsWith('OWNER_')
      ? `boss_cond.${condition.toLowerCase()}_ref`
      : `cond_ref.${condition.toLowerCase()}`;
    return label(calculatorLabel(key).replace('{buff}', effectName(ref)));
  }
  return undefined;
}

/** Projette les entrées d'un boss ; `lost` = celles que la forme ne sait pas dire. */
export function projectPassives(
  entries: BossPassiveEntry[],
  effectName: (id: string) => string,
): { passives: BossTargetPassive[]; lost: string[] } {
  // Renfort des stats visibles du boss (§ 14.1), comme le moteur : Ksai double
  // la réduction de son enrage.
  const holder = entries.filter((e) => e.side === 'defender').map((e) => e.buff);
  const passives: BossTargetPassive[] = [];
  const lost: string[] = [];
  for (const raw of entries) {
    const e =
      raw.side === 'defender' ? { ...raw, buff: applyStatEnhance([raw.buff], holder)[0] } : raw;
    const effect = effectOf(e);
    if (effect === null) continue;
    const gate = effect && gateOf(e, effectName);
    if (!effect || !gate) {
      lost.push(`${e.buffId} (${e.buff.type}, ${e.condition ?? 'sans condition'})`);
      continue;
    }
    passives.push({
      id: e.buffId,
      ...effect,
      ...gate,
      ...(e.maxStacks !== undefined ? { stacks: e.maxStacks } : {}),
    });
  }
  return { passives, lost };
}

/**
 * PV max d'un boss à score (`CCustomBossData.CalcBasicStatHp` →
 * `CCustomBossStatValue.SetBaseValue`) : `MaxDamage` − début de tranche, sans bonus
 * de PV (`GetFinalValue` rend la base). Le début vaut `MinDamage` au premier rang,
 * `MinDamage` − 1 après un changement de rang (`ChangeNextLevelData`).
 */
export function scoredBossHp(
  damage: { min?: number; max?: number } | undefined,
  first: boolean,
): number {
  if (!damage?.min || !damage.max) throw new Error('boss-targets : rang sans tranche de dégâts');
  return damage.max - damage.min + (first ? 0 : 1);
}

export function buildBossTargets(singularity: SingularityData): BossTargetsFile {
  const { dungeons } = buildEncounters();
  const { monsters } = buildMonsters();
  const glossary = buildEffectGlossary();
  const effectName = (id: string): string => {
    const effect =
      glossary.effects.get(id) ?? glossary.effects.get(glossary.byTooltip.get(id) ?? '');
    if (!effect?.name.en) throw new Error(`boss-targets : effet ${id} sans nom`);
    return effect.name.en;
  };

  // Un boss = un donjon (une ligne par créneau de la rotation).
  const dungeonOf = new Map<string, string>();
  for (const b of singularity.groups.flatMap((g) => g.bosses))
    for (const id of b.monsters) {
      const known = dungeonOf.get(id);
      if (known !== undefined && known !== b.dungeon)
        throw new Error(`boss-targets : boss ${id} dans deux donjons (${known}, ${b.dungeon})`);
      dungeonOf.set(id, b.dungeon);
    }

  const targets = buildDamageTargets(new Set(dungeonOf.keys()));
  const refs = new Set<string>([
    ...Object.values(targets.skills).flatMap((s) => s.levels.flatMap((l) => l.buffIds)),
    ...Object.values(targets.targets).flatMap((t) => t.rage?.breakBuffIds ?? []),
    ...Object.values(singularity.exBuffs ?? {}).map((x) => x.option),
    ...[...dungeonOf.values()].flatMap((d) =>
      (dungeons[d]?.ranks ?? []).flatMap((r) => r.options ?? []),
    ),
  ]);
  const buffs = { ...damageBuffRows(refs), trust: [] };

  const exBuffs: BossTargetsFile['modes']['dimensional-singularity']['exBuffs'] = {};
  for (const [id, x] of Object.entries(singularity.exBuffs ?? {})) {
    const [e] = addedBossPassives([], { exBuff: x.option }, buffs).entries;
    const effect = e && effectOf(e);
    const gate = e && gateOf(e, effectName);
    if (effect?.effect !== 'dmg' || !gate || (!gate.class && !gate.element))
      throw new Error(`boss-targets : EX Buff ${id} (${x.option}) illisible`);
    exBuffs[id] = { value: effect.value, ...gate };
  }

  const bosses: Record<string, BossTarget> = {};
  for (const [id, dungeon] of [...dungeonOf].sort(([a], [b]) => Number(a) - Number(b))) {
    const monster = monsters[id];
    const ref = dungeons[dungeon];
    const spawn = ref?.monsters?.find((m) => m.id === id);
    const kit = staticBossPassives(id, targets, buffs);
    if (!monster || !ref?.ranks || !spawn || !kit)
      throw new Error(`boss-targets : boss ${id} (donjon ${dungeon}) incomplet`);

    const contexts = expandRankContexts(
      { level: spawn.level, label: '', ...(ref.adv ? { adv: ref.adv } : {}) },
      ref.ranks,
      spawn.role,
    );
    const tiers: BossTarget['tiers'] = {};
    const kitIds = (targets.targets[id].skills ?? []).flatMap(
      (s) => targets.skills[s.id]?.levels.at(-1)?.buffIds ?? [],
    );
    const counted = new Set<number>();
    for (const rank of TIERS) {
      const ctx = contexts.find((c) => c.rank === rank);
      if (!ctx) throw new Error(`boss-targets : boss ${id} sans rang ${rank}`);
      const stat = (slug: string): number => {
        const range = monster.stats[slug];
        return range ? combatStatAt(slug, range, ctx, monster.statPremium).combat : 0;
      };
      const added = addedBossPassives([], { rankOptions: ctx.options }, buffs).entries;
      const rankReduce = added
        .filter((e) => e.side === 'defender' && e.buff.stat === 'ST_DMG_REDUCE_RATE')
        .reduce((sum, e) => sum + (e.buff.value ?? 0), 0);
      const offElement = (condition: string): number =>
        added
          .filter((e) => e.buff.type === 'BT_DMG_REDUCE_FINAL' && e.condition === condition)
          .reduce((sum, e) => sum + (e.buff.value ?? 0), 0);
      const lose = offElement('ATTACKER_ELEMENT_LOSE');
      if (lose !== offElement('ATTACKER_ELEMENT_EQUAL') || offElement('ATTACKER_ELEMENT_WIN'))
        throw new Error(`boss-targets : boss ${id}, règle d'élément de ${rank} non prévue`);
      counted.add(permanentBuffs([...kitIds, ...(ctx.options ?? [])], buffs.buffs));
      const own = singularityExChoice(singularity, dungeon, ref.ranks, rank)?.default;
      const exBuff = Object.entries(singularity.exBuffs ?? {}).find(([, x]) => x.option === own);
      tiers[rank] = {
        hp: scoredBossHp(ctx.damage, contexts.indexOf(ctx) === 0),
        atk: stat('atk'),
        eff: stat('buff_chance'),
        def: stat('def'),
        dmgRed: stat('dmg_reduce') + rankReduce,
        ...(lose ? { offElement: lose } : {}),
        ...(exBuff ? { exBuff: exBuff[0] } : {}),
      };
    }

    const { passives, lost } = projectPassives(kit.entries, effectName);
    for (const { entries } of [
      addedBossPassives(targets.targets[id].rage?.breakBuffIds ?? [], undefined, buffs),
    ])
      for (const e of entries) {
        const effect = effectOf(e);
        if (effect) passives.push({ id: e.buffId, ...effect, state: { en: 'Boss broken' } });
      }
    for (const what of [...lost, ...kit.unresolved.map((u) => `${u.buffId} : ${u.reason}`)])
      console.warn(`⚠ boss-targets : boss ${id}, passif absent du fichier : ${what}`);
    // Ennemis de la même vague, le boss compris.
    const enemies = ref
      .monsters!.filter((m) => m.wave === spawn.wave)
      .reduce((n, m) => n + (m.count ?? 1), 0);
    if (counted.size !== 1)
      throw new Error(`boss-targets : boss ${id}, buffs permanents différents selon le rang`);
    const [count] = counted;
    bosses[id] = {
      element: `CET_${monster.element.toUpperCase()}`,
      enemies,
      ...(count ? { buffs: count } : {}),
      ...(targets.targets[id].buffImmune?.length
        ? { immune: [...targets.targets[id].buffImmune!] }
        : {}),
      tiers,
      passives,
    };
  }
  return { modes: { 'dimensional-singularity': { exBuffs, bosses } } };
}
