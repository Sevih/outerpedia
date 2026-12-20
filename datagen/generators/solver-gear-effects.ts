/**
 * Générateur SOLVER — `gear-effects.json` : ce que l'effet unique d'une arme ou
 * d'un accessoire change à un coup du porteur. Ajout du 20/12/2026, `schema`
 * inchangé.
 *
 * Clé : id d'effet (`equipment.json` › `setId` des pièces) ; valeur : ses entrées,
 * une par buff retenu. Une entrée :
 *   - `buff` : id du buff ;
 *   - `effect` : ce qui bouge. `dmg` = ‰ ajoutés au taux de dégâts ; `atk`, `def`,
 *     `spd`, `chc`, `crit_dmg`, `pen`, `eff` = stat du porteur (ou de la cible, cf.
 *     `to`) ; `dmg_red` = réduction de dégâts de la cible ; `marked` = la cible est
 *     marquée, le coup final × `values` / 1000 (`CFormula`) ;
 *   - `apply` : `add` (points, ‰ pour CHC, CHD, PEN), `rate` (‰ de la stat),
 *     `mult` (`marked`) ;
 *   - `values` : niveau 1 à 5 = breakthrough 0 à 4 de la pièce ;
 *   - `skills` : attaques servies (`trigger` absent), ou qui posent le buff
 *     (`trigger` présent). Absent = toutes ;
 *   - `range` : seulement les attaques `single` ou `all` (`attackRange`) ;
 *   - `to` : absent = le porteur ; `team` = toute l'équipe, porteur compris ;
 *     `others` = les alliés, porteur exclu ; `target` = la cible du coup ;
 *   - `scale` : `dmg` proportionnel à une stat, = min(⌊stat × value / 1000⌋, `cap`) ‰.
 *     `of: 'target'` = la cible (PV max pour `hp`), `of: 'wearer'` = le porteur
 *     (le bonus va aux alliés, cf. `to`) ;
 *   - `per` : `lost_hp` = ⌊value × PV perdus / PV max⌋ du porteur ; `hero_buffs` =
 *     value par buff du porteur (ni neutre ni sans effet nommé) ;
 *   - `notCritical` : coups non critiques (et ratés) seulement ;
 *   - `target`, `state` : comme `kitDmg` (`solver-launch-pen.ts`) ;
 *   - `trigger` : buff posé par un événement, pour `turns` tours (absent = tient
 *     jusqu'à la fin du combat). `before_attack` = au lancement de l'attaque, il
 *     pèse donc sur elle ; `after_action`, `after_kill`, `after_crit`,
 *     `after_non_attack` = à la fin de l'action ; `battle_start` ; `turn_start` ;
 *     `turn_start_debuffed` = au début d'un tour où le porteur a un débuff ;
 *     `when_hit`, `when_hit_by_aoe`. Sans `trigger` : actif à chaque coup servi ;
 *   - `chances` : ‰ de pose par niveau, quand ils ne valent pas tous 1000 ;
 *   - `cooldowns` : tours avant une nouvelle pose, par niveau (`BuffCool`) ;
 *   - `stacks` : plafond, `values` = un stack ;
 *   - `tooltipId` : l'effet nommé du jeu (Increased Attack…). Deux effets de même
 *     `tooltipId` ne s'ajoutent pas, y compris celui d'un allié ou d'un skill.
 *
 * Pas ici : PvP, Counterattack, DoT, soins, barrières, priorité, temps de recharge,
 * tours en plus, stats de défense du porteur, débuffs qui ne touchent pas un coup
 * du porteur ; le permanent déjà dans la fiche (`BT_STAT_PREMIUM`). `TEXT_MISMATCH` :
 * effets dont le texte et le buff disent deux stats différentes.
 *
 * Un type, une cible ou une condition non prévus jettent.
 */
import { buffRowAtLevel } from '../lib/buff';
import { bool, num, splitCsv, type Row } from '../lib/tables';
import {
  gateOf,
  SLOT_OF,
  type LaunchPenTables,
  type LaunchPenTarget,
  type LaunchSkill,
} from './solver-launch-pen';

export type GearEffectKind =
  'dmg' | 'atk' | 'def' | 'spd' | 'chc' | 'crit_dmg' | 'pen' | 'eff' | 'dmg_red' | 'marked';

export type GearTrigger =
  | 'before_attack'
  | 'after_action'
  | 'after_kill'
  | 'after_crit'
  | 'after_non_attack'
  | 'battle_start'
  | 'turn_start'
  | 'turn_start_debuffed'
  | 'when_hit'
  | 'when_hit_by_aoe';

export interface GearEffectEntry {
  buff: string;
  effect: GearEffectKind;
  apply: 'add' | 'rate' | 'mult';
  values: number[];
  skills?: LaunchSkill[];
  range?: 'single' | 'all';
  to?: 'team' | 'others' | 'target';
  scale?: { of: 'target' | 'wearer'; stat: 'hp' | 'atk' | 'def' | 'eff'; cap: number };
  per?: 'lost_hp' | 'hero_buffs';
  notCritical?: true;
  target?: LaunchPenTarget;
  state?: { en: string };
  trigger?: GearTrigger;
  turns?: number;
  chances?: number[];
  cooldowns?: number[];
  stacks?: number;
  tooltipId?: number;
}

const LEVELS = [1, 2, 3, 4, 5];
const SLOTS = Object.values(SLOT_OF);

const STAT_OF: Record<string, GearEffectKind> = {
  ST_ATK: 'atk',
  ST_DEF: 'def',
  ST_SPEED: 'spd',
  ST_CRITICAL_RATE: 'chc',
  ST_CRITICAL_DMG_RATE: 'crit_dmg',
  ST_PIERCE_POWER_RATE: 'pen',
  ST_BUFF_CHANCE: 'eff',
  ST_DMG_REDUCE_RATE: 'dmg_red',
};
const SCALED_STAT: Record<string, NonNullable<GearEffectEntry['scale']>['stat']> = {
  ST_HP: 'hp',
  ST_ATK: 'atk',
  ST_DEF: 'def',
  ST_BUFF_CHANCE: 'eff',
};
/** Plafond du client pour un bonus proportionnel à une stat (`FindBuffAdditionalDamage`). */
const SCALE_CAP = 1000;
/** `CFormula` : coup sur une cible marquée × 1150 / 1000. */
const MARKED = 1150;

/** Buffs écartés exprès, hors des familles déjà écartées par type. */
const TEXT_MISMATCH = new Set([
  // Le texte annonce des dégâts critiques, la Resilience ou la DEF ; le buff donne
  // de l'Effectiveness.
  'BID_FESTIVAL_UO_ACC_1',
  'BID_EVENTITEM_UO_ACC_12',
  'BID_EVENTITEM_UO_ACC_13',
]);
/** Types sans effet sur un coup du porteur, écartés en connaissance de cause. */
const IGNORED_TYPE =
  /^BT_(NONE|STAT_PREMIUM|DMG_PVP_CONTENT|DOT_|HEAL|SHIELD|ACTION_GAUGE|AP_CHARGE|COOL|ADDITIVE_TURN|REMOVE_DEBUFF|EXTEND_|STUN|AGGRO|IMMUNE|STEALTHED|REVIVAL|RUN_FIRST_SKILL|SHARE_DMG|INCREASE_RECEIVE_HEAL|STAT_OWNER_LOST_HP_RATE_HALF)/;
/** Stats de défense, inutiles à un coup du porteur. */
const DEFENSIVE_STATS = new Set(['ST_BUFF_RESIST', 'ST_COUNTER_RATE']);

/** Ce que pose l'événement de la ligne ; absent = actif à chaque coup servi. */
function triggerOf(b: Row): GearTrigger | undefined | false {
  const condition = b.BuffConditionType || 'NONE';
  const value = num(b.BuffConditionValue);
  switch (b.BuffCreateType) {
    case 'PASSIVE':
      return undefined;
    case 'SKILL_START':
      // Retiré à la fin de l'attaque, sûr : un bonus de cette attaque seulement.
      return b.BuffRemoveType === 'ON_SKILL_FINISH' && num(b.CreateRate) === 1000
        ? undefined
        : 'before_attack';
    case 'SKILL_FINISH':
      if (condition === 'OWNER_KILL') return 'after_kill';
      if (condition === 'OWNER_CRITICAL') return 'after_crit';
      if (condition === 'OWNER_SKILL_NO_DAMAGE') return 'after_non_attack';
      if (condition === 'OWNER_RUN_COUNTER') return false;
      return 'after_action';
    case 'ON_SPAWN':
      return 'battle_start';
    case 'ON_TURN':
      if (condition === 'OWNER_HAS_BUFF' && value === 9999) return 'turn_start_debuffed';
      return 'turn_start';
    case 'ON_TURN_END_DEFENDER':
      if (condition === 'CASTER_DAMAGED') return 'when_hit';
      if (condition === 'CASTER_DAMAGED_ALL_RANGE') return 'when_hit_by_aoe';
  }
  throw new Error(
    `gear-effects : buff ${b.BuffID}, pose ${b.BuffCreateType} ${condition} non prévue`,
  );
}

/** Conditions qui disent l'événement (`triggerOf`) ou la portée, pas un état. */
const TRIGGER_CONDITIONS = new Set([
  'OWNER_KILL',
  'OWNER_CRITICAL',
  'OWNER_SKILL_NO_DAMAGE',
  'CASTER_DAMAGED',
  'CASTER_DAMAGED_ALL_RANGE',
]);
const RANGE_OF: Record<string, 'single' | 'all'> = {
  CASTER_SKILL_RANGE_SINGLE: 'single',
  CASTER_SKILL_RANGE_ALL: 'all',
};
const TO_OF: Record<string, GearEffectEntry['to'] | null> = {
  ME: null,
  MY_TEAM: 'team',
  MY_TEAM_WITHOUT_ME: 'others',
  ENEMY: 'target',
  ENEMY_SKILL_TARGET: 'target',
  ENEMY_TEAM: 'target',
};

/** Ce que le buff fait au coup ; `null` = rien, écarté. */
function effectOf(
  b: Row,
): Pick<GearEffectEntry, 'effect' | 'apply' | 'scale' | 'per' | 'notCritical' | 'target'> | null {
  const rate = (): 'rate' => {
    if (b.ApplyingType !== 'OAT_RATE')
      throw new Error(`gear-effects : buff ${b.BuffID}, application non prévue`);
    return 'rate';
  };
  const stat = (): GearEffectKind | null => {
    if (DEFENSIVE_STATS.has(b.StatType)) return null;
    const effect = STAT_OF[b.StatType];
    if (!effect) throw new Error(`gear-effects : buff ${b.BuffID}, stat ${b.StatType} non prévue`);
    return effect;
  };
  switch (b.Type) {
    case 'BT_DMG':
      return { effect: 'dmg', apply: rate() };
    case 'BT_DMG_TO_BOSS':
      return { effect: 'dmg', apply: rate(), target: { boss: true } };
    case 'BT_DMG_TARGET_BREAK':
      return { effect: 'dmg', apply: rate(), target: { broken: true } };
    case 'BT_DMG_NOT_CRITICAL':
      return { effect: 'dmg', apply: rate(), notCritical: true };
    case 'BT_DMG_OWNER_BUFF':
      return { effect: 'dmg', apply: rate(), per: 'hero_buffs' };
    case 'BT_DMG_OWNER_LOST_HP_RATE':
      return { effect: 'dmg', apply: rate(), per: 'lost_hp' };
    case 'BT_DMG_TARGET_STAT':
    case 'BT_DMG_CASTER_STAT': {
      const scaled = SCALED_STAT[b.StatType];
      if (!scaled)
        throw new Error(`gear-effects : buff ${b.BuffID}, stat ${b.StatType} non prévue`);
      const of = b.Type === 'BT_DMG_TARGET_STAT' ? 'target' : 'wearer';
      return { effect: 'dmg', apply: rate(), scale: { of, stat: scaled, cap: SCALE_CAP } };
    }
    case 'BT_STAT':
    case 'BT_STAT_OWNER_LOST_HP_RATE': {
      const effect = stat();
      if (!effect) return null;
      const apply = b.ApplyingType === 'OAT_ADD' ? 'add' : rate();
      return { effect, apply, ...(b.Type === 'BT_STAT' ? {} : { per: 'lost_hp' as const }) };
    }
    case 'BT_MARKING':
      return { effect: 'marked', apply: 'mult' };
  }
  if (IGNORED_TYPE.test(b.Type)) return null;
  throw new Error(`gear-effects : buff ${b.BuffID}, type ${b.Type} non prévu`);
}

/** Les entrées d'un buff unique d'arme ou d'accessoire. */
export function gearEffectOf(buffId: string, t: LaunchPenTables): GearEffectEntry | null {
  if (TEXT_MISMATCH.has(buffId)) return null;
  const rows = LEVELS.map((l) => buffRowAtLevel(t.buffs, buffId, l));
  const b = rows[4];
  if (!b || rows.some((r) => !r)) throw new Error(`gear-effects : buff ${buffId} sans 5 niveaux`);
  const effect = effectOf(b);
  if (!effect) return null;
  // Seuls la valeur, la chance et le temps de recharge changent d'un niveau à l'autre.
  const shape = (r: Row): string =>
    JSON.stringify({
      ...r,
      ID: 0,
      Level: 0,
      Value: 0,
      CreateRate: 0,
      BuffCool: 0,
      BuffStartCool: 0,
    });
  if (rows.some((r) => shape(r!) !== shape(b)))
    throw new Error(`gear-effects : buff ${buffId}, niveaux de forme différente`);

  const to = TO_OF[b.TargetType];
  if (to === undefined)
    throw new Error(`gear-effects : buff ${buffId}, cible ${b.TargetType} non prévue`);
  // Sur la cible, seul ce qui l'affaiblit face au coup compte.
  if (to === 'target' && !['def', 'dmg_red', 'marked'].includes(effect.effect)) return null;
  // Sur le porteur, sa propre réduction de dégâts ne touche pas ses coups.
  if (to !== 'target' && effect.effect === 'dmg_red') return null;

  const trigger = triggerOf(b);
  if (trigger === false) return null;
  const condition = b.BuffConditionType || 'NONE';
  if (condition === 'OWNER_RUN_COUNTER') return null;
  const range = RANGE_OF[condition];
  const gate =
    range || TRIGGER_CONDITIONS.has(condition) || trigger === 'turn_start_debuffed'
      ? {}
      : gateOf(b, { class: '', element: '' }, t.effectName);
  if (!gate) throw new Error(`gear-effects : buff ${buffId}, condition ${condition} jamais vraie`);
  const target = { ...effect.target, ...gate.target };

  const callers = splitCsv(b.CallerSkillType);
  const skills =
    !callers.length || callers.includes('SKT_ALL')
      ? SLOTS
      : SLOTS.filter((s) => callers.some((c) => SLOT_OF[c] === s));
  if (!skills.length) throw new Error(`gear-effects : buff ${buffId}, aucune attaque servie`);
  const chances = rows.map((r) => num(r!.CreateRate));
  const cooldowns = rows.map((r) => num(r!.BuffCool));
  const turns = num(b.TurnDuration);
  const tooltipId = num(b.ToolTipID);
  const stacks = num(b.StackCount);

  return {
    buff: buffId,
    effect: effect.effect,
    apply: effect.apply,
    values: effect.effect === 'marked' ? rows.map(() => MARKED) : rows.map((r) => num(r!.Value)),
    ...(skills.length < SLOTS.length ? { skills } : {}),
    ...(range ? { range } : {}),
    ...(to ? { to } : {}),
    ...(effect.scale ? { scale: effect.scale } : {}),
    ...(effect.per ? { per: effect.per } : {}),
    ...(effect.notCritical ? { notCritical: true as const } : {}),
    ...(Object.keys(target).length ? { target } : {}),
    ...(gate.state ? { state: gate.state } : {}),
    ...(trigger ? { trigger } : {}),
    ...(trigger && turns > 0 ? { turns } : {}),
    ...(chances.some((c) => c !== 1000) ? { chances } : {}),
    ...(cooldowns.some((c) => c > 0) ? { cooldowns } : {}),
    ...(stacks > 1 ? { stacks } : {}),
    ...(tooltipId > 0 && !bool(b.IsTypeOverlap) ? { tooltipId } : {}),
  };
}

/** Id d'effet → entrées, pour les effets uniques des armes et des accessoires. */
export function buildGearEffects(
  items: Row[],
  options: Row[],
  t: LaunchPenTables,
): Record<string, GearEffectEntry[]> {
  const byGroup = new Map<string, Row[]>();
  for (const o of options) byGroup.set(o.GroupID, [...(byGroup.get(o.GroupID) ?? []), o]);
  const out: Record<string, GearEffectEntry[]> = {};
  const ids = new Set(
    items
      .filter(
        (it) => it.ItemSubType === 'ITS_EQUIP_WEAPON' || it.ItemSubType === 'ITS_EQUIP_ACCESSORY',
      )
      .flatMap((it) => (it.UniqueOptionID && it.UniqueOptionID !== '0' ? [it.UniqueOptionID] : [])),
  );
  for (const id of [...ids].sort((a, b) => Number(a) - Number(b))) {
    const rows = splitCsv(id).flatMap((g) => byGroup.get(g) ?? []);
    if (rows.some((r) => (num(r.Level) || 1) > 1))
      throw new Error(`gear-effects : effet ${id} à plusieurs niveaux d'option`);
    const entries = rows
      .flatMap((r) => splitCsv(r.BuffID))
      .flatMap((b) => gearEffectOf(b, t) ?? []);
    if (entries.length) out[id] = entries;
  }
  return out;
}
