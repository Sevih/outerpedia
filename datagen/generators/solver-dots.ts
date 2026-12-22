/**
 * Générateur SOLVER — DÉGÂTS SUR LA DURÉE que le kit pose : `characters.json` ›
 * `dots` et `dotBoost`, aussi dans `form`. Ajout du 22/12/2026, `schema` inchangé.
 *
 * `dots` : par attaque (`S1`…`B3`), au niveau MAX, UNE entrée par pose. Deux poses du
 * même `id` sont deux DoT qui vivent et tapent à part (Vlada S3, damage-formula § 11).
 *   - tick = `stat` × `rate` ‰, lu EN DIRECT à chaque tour (hors bonus du lancement),
 *     relevé par Σ `dotBoost` ; `ignoresDef` : ni défense, ni PEN, ni réduction ;
 *   - un tick ne prend NI critique, NI taux de dégâts (DMG Increase de la fiche, `kitDmg`,
 *     `eeDmg`, `teamPassives` › `dmg`, `damage-nodes.json`), NI taux d'élément. Hors
 *     `ignoresDef`, seules jouent la DEF de la cible, la PEN de la fiche et la STAT de
 *     réduction de dégâts de la cible, bornée à 900 ‰ (`CFormula.CalcDamageDOT`) ;
 *   - `stat` : `atk`, `hp`, `eff` du héros, ou `targetHp` (Curse, PV max de la cible) ;
 *   - `turns` : -1 = sans fin ; `stacks` : poids du taux, absent = 1 ;
 *   - `chance` : ‰, avant la résistance ; `ignoreResist` : pas de jet de résistance ;
 *   - `target` / `when` : `boss`, `alone` (seul ennemi), avantage d'élément ;
 *   - `state` : à déclarer par le joueur, mêmes libellés que `kitDmg`. Un état que
 *     l'attaque pose à coup sûr avant le DoT n'est pas à déclarer (bursts de G. Notia) ;
 *   - `eeFrom` / `eeBelow` : la ligne joue à partir de / sous ce niveau d'EE porté,
 *     1 = dès +0 (Bell Cranel : son EE rend ses Burn irrésistibles) ;
 *   - `unique` : une seule instance par `id` sur la cible (`IsIDOverlap` faux) ; une
 *     nouvelle pose remplace l'ancienne, sauf si elle durerait moins (`CBuff`).
 *
 * `dotBoost` : ‰ ajoutés au taux des DoT de la cible, de `types` donnés. Ils se
 * SOMMENT, et valent pour les DoT de toute l'équipe. `from` : `kit`, `transcend`
 * (`minStars`), `fusion` (`minFusion`) ou `ee` (`levelThreshold`, 1 = dès +0).
 *
 * Pas ici : DoT des chaînes et des backups, des passifs (début de combat, début de
 * tour, coup reçu, transcendance), de l'EE ; détonations ; renforts portés par le héros
 * lui-même (ils règlent les DoT qu'il SUBIT).
 *
 * Un type, une cible ou une condition non prévus jettent.
 */
import { DOT_ENHANCE_OF, DOT_TICK } from '../../src/lib/damage/dots';
import { isIgnoreResist } from '../../src/lib/damage/inputs';
import type { DamageCharacter, DamageSkill } from '../damage/characters';
import { buffRowAtLevel } from '../lib/buff';
import { STAT_KEYS } from '../lib/stat-keys';
import { bool, indexBy, num, splitCsv, type Row } from '../lib/tables';
import {
  gateOf,
  launchPenOf,
  SLOT_OF,
  type Gate,
  type KitTiers,
  type LaunchBonusKind,
  type LaunchHero,
  type LaunchPenTables,
  type LaunchSkill,
} from './solver-launch-pen';

export interface SolverDot {
  id: string;
  /** `BT_DOT_*`. */
  type: string;
  stat: string;
  rate: number;
  turns: number;
  chance: number;
  stacks?: number;
  ignoresDef?: true;
  ignoreResist?: true;
  unique?: true;
  target?: { boss?: boolean; alone?: true };
  when?: 'advantage';
  state?: { en: string };
  eeFrom?: number;
  eeBelow?: number;
}
export type SolverDots = Partial<Record<LaunchSkill, SolverDot[]>>;

export interface DotBoost {
  id: string;
  value: number;
  types: string[];
  from: 'kit' | 'transcend' | 'fusion' | 'ee';
  minStars?: number;
  minFusion?: number;
  levelThreshold?: number;
  target?: Gate['target'];
  state?: Gate['state'];
}

/** Marqueurs permanents que l'EE d'un héros pose sur lui : `ToolTipID` → niveau d'EE. */
export type EeMarks = Map<number, number>;

/** Moments de pose qui suivent l'attaque ; les autres sont ceux d'un passif. */
const POSED_BY_ATTACK = new Set(['SKILL_START', 'DAMAGE', 'SKILL_FINISH']);
const PASSIVE_TRIGGERS = new Set(['ON_TURN', 'ON_TURN_END_DEFENDER', 'ON_SPAWN']);
/** Cibles qui comprennent l'ennemi visé. */
const HITS_TARGET = new Set(['ENEMY', 'ENEMY_SKILL_TARGET', 'ENEMY_TEAM']);

/** Type de renfort → DoT qu'il relève. */
const BOOSTS = new Map<string, string[]>();
for (const [dot, enhances] of Object.entries(DOT_ENHANCE_OF))
  for (const e of enhances) BOOSTS.set(e, [...(BOOSTS.get(e) ?? []), dot]);

/**
 * Le porteur (`OWNER`) d'un DoT ou d'un renfort est la CIBLE, `gateOf` lit le héros :
 * la même condition, dite de la cible.
 */
const asTarget = (b: Row): Row => {
  const c = b.BuffConditionType || 'NONE';
  return c.startsWith('OWNER_')
    ? { ...b, BuffConditionType: c === 'OWNER_IS_BOSS' ? 'TARGET_IS_BOSS' : `TARGET_${c.slice(6)}` }
    : b;
};

function statOf(b: Row): string {
  const tick = DOT_TICK[b.Type];
  if (!tick) throw new Error(`dots : buff ${b.BuffID}, type ${b.Type} sans formule connue`);
  if (tick.stat === 'maxhp') return 'targetHp';
  const st = { atk: 'ST_ATK', buff_chance: 'ST_BUFF_CHANCE', row: b.StatType }[tick.stat];
  const key = STAT_KEYS[st ?? '']?.OAT_ADD;
  if (!key) throw new Error(`dots : buff ${b.BuffID}, stat ${st} non prévue`);
  return key;
}

/** Les DoT que posent les attaques d'un héros, ou de sa forme de combat. */
export function dotsOf(
  char: LaunchHero & Pick<DamageCharacter, 'skills'>,
  skills: Record<string, DamageSkill>,
  t: LaunchPenTables,
  eeMarks: EeMarks = new Map(),
): SolverDots {
  const out: SolverDots = {};
  for (const { id } of char.skills) {
    const sk = skills[id];
    const slot = sk && SLOT_OF[sk.type];
    const top = sk?.levels.at(-1);
    if (!slot || !top) continue;
    const rows = top.buffIds.map((b) => buffRowAtLevel(t.buffs, b, top.level));

    /** L'attaque donne-t-elle au héros, à coup sûr et avant le DoT, l'état qu'il lit ? */
    const selfPosed = (dot: Row, at: number, members: number[]): boolean =>
      rows.some((p, i) => {
        if (!p || !members.includes(num(p.ToolTipID))) return false;
        const before =
          (p.BuffCreateType === 'SKILL_START' && dot.BuffCreateType !== 'SKILL_START') ||
          (p.BuffCreateType === dot.BuffCreateType && i < at);
        return (
          before &&
          (p.BuffConditionType || 'NONE') === 'NONE' &&
          num(p.CreateRate) === 1000 &&
          (p.TargetType === 'ME' || p.TargetType === 'MY_TEAM')
        );
      });

    /** `false` = jamais posé. */
    const conditionOf = (b: Row, at: number): Partial<SolverDot> | false => {
      const condition = b.BuffConditionType || 'NONE';
      if (condition === 'ATTACKER_ELEMENT_WIN') return { when: 'advantage' };
      if (condition === 'OWNER_ALONE') return { target: { alone: true } };
      if (condition === 'CASTER_HAS_BUFF' || condition === 'CASTER_HAS_NOT_BUFF') {
        const has = condition === 'CASTER_HAS_BUFF';
        const ref = num(b.BuffConditionValue);
        const members = (t.tooltipGroups.get(String(ref)) ?? [String(ref)]).map((m) => num(m));
        const levels = members.flatMap((m) => eeMarks.get(m) ?? []);
        if (levels.length) return { [has ? 'eeFrom' : 'eeBelow']: Math.min(...levels) };
        if (selfPosed(b, at, members)) return has ? {} : false;
      }
      const gate = gateOf(asTarget(b), char, t.effectName);
      if (!gate) return false;
      const { boss, ...rest } = gate.target ?? {};
      if (Object.keys(rest).length)
        throw new Error(`dots : buff ${b.BuffID}, condition ${condition} non prévue`);
      return {
        ...(boss !== undefined ? { target: { boss } } : {}),
        ...(gate.state ? { state: gate.state } : {}),
      };
    };

    const posed = rows.flatMap((b, at): SolverDot[] => {
      if (!b?.Type?.startsWith('BT_DOT_') || b.Type === 'BT_DOT_CURSE_CAP') return [];
      if (!b.TargetType.startsWith('ENEMY') || PASSIVE_TRIGGERS.has(b.BuffCreateType)) return [];
      const callers = splitCsv(b.CallerSkillType);
      const called = !callers.length || callers.includes('SKT_ALL') || callers.includes(sk.type);
      if (
        !called ||
        !POSED_BY_ATTACK.has(b.BuffCreateType) ||
        !HITS_TARGET.has(b.TargetType) ||
        b.ApplyingType !== 'OAT_RATE' ||
        num(b.Value) <= 0 ||
        num(b.TurnDuration) === 0
      )
        throw new Error(`dots : buff ${b.BuffID} de ${char.id} ${slot}, pose non prévue`);
      const condition = conditionOf(b, at);
      if (!condition) return [];
      const stacks = num(b.StackCount) || 1;
      return [
        {
          id: b.BuffID,
          type: b.Type,
          stat: statOf(b),
          rate: num(b.Value),
          turns: num(b.TurnDuration),
          chance: num(b.CreateRate),
          ...(stacks > 1 ? { stacks } : {}),
          ...(DOT_TICK[b.Type].formula === 'flat' ? { ignoresDef: true as const } : {}),
          ...(isIgnoreResist(b.BuffDebuffType) ? { ignoreResist: true as const } : {}),
          ...(bool(b.IsIDOverlap) ? {} : { unique: true as const }),
          ...condition,
        },
      ];
    });
    if (posed.length) out[slot] = [...(out[slot] ?? []), ...posed];
  }
  return out;
}

/** Renfort de DoT posé sur l'ennemi pour tout le combat. */
export const DOT_BOOST: LaunchBonusKind = {
  serves: (b) => BOOSTS.has(b.Type),
  targets: ['ENEMY_TEAM'],
  check: (b) => {
    const callers = splitCsv(b.CallerSkillType);
    const lasting = b.BuffCreateType === 'PASSIVE' && num(b.TurnDuration) === -1;
    // `CheckCondition` les laisse s'ajouter : deux renforts du même type comptent tous deux.
    if (!lasting || !bool(b.IsTypeOverlap) || (callers.length && !callers.includes('SKT_ALL')))
      throw new Error(`dots : renfort ${b.BuffID} non prévu`);
  },
  gate: () => ({}),
  read: asTarget,
};

type Boost = ReturnType<typeof launchPenOf>[number];
const boostOf = (
  { id, value, target, state }: Boost,
  from: DotBoost['from'],
  tier: Pick<DotBoost, 'minStars' | 'minFusion' | 'levelThreshold'>,
  t: LaunchPenTables,
): DotBoost => ({
  id,
  value,
  types: BOOSTS.get(t.buffs.get(id)![0].Type)!,
  from,
  ...tier,
  ...(target ? { target } : {}),
  ...(state ? { state } : {}),
});

/** Les renforts du kit : compétences, passif de classe, transcendance, fusion. */
export function kitDotBoosts(
  char: LaunchHero & Pick<DamageCharacter, 'skills'>,
  skills: Record<string, DamageSkill>,
  tiers: KitTiers,
  t: LaunchPenTables,
): DotBoost[] {
  const out = new Map<string, DotBoost>();
  for (const { id } of char.skills) {
    const sk = skills[id];
    if (!sk) continue;
    const from =
      sk.type === 'SKT_UNIQUE_PASSIVE'
        ? 'transcend'
        : sk.type === 'SKT_FUSION_PASSIVE'
          ? 'fusion'
          : 'kit';
    if (from === 'kit' && !SLOT_OF[sk.type] && sk.type !== 'SKT_CLASS_PASSIVE') continue;
    const levels = from === 'kit' ? sk.levels.slice(-1) : sk.levels;
    levels.forEach((l, i) => {
      const tier =
        i === 0 || from === 'kit'
          ? {}
          : from === 'fusion'
            ? { minFusion: tiers.fusion(l.level) }
            : { minStars: tiers.stars(l.level) };
      for (const b of l.buffIds)
        for (const found of launchPenOf(b, l.level, undefined, char, t, DOT_BOOST)) {
          const known = out.get(found.id);
          if (!known) out.set(found.id, boostOf(found, from, tier, t));
          else if (known.value !== found.value)
            throw new Error(`dots : renfort ${found.id}, valeur changée au niveau ${l.level}`);
        }
    });
  }
  return [...out.values()];
}

/** Les renforts d'un EE, trouvés par `eePens(…, DOT_BOOST)`. */
export const eeDotBoosts = (
  found: (Boost & { levelThreshold: number })[],
  t: LaunchPenTables,
): DotBoost[] => found.map((b) => boostOf(b, 'ee', { levelThreshold: b.levelThreshold }, t));

/** Id de héros → marqueurs que son EE pose sur lui pour tout le combat. */
export function eeMarksByHero(
  items: Row[],
  options: Row[],
  buffs: LaunchPenTables['buffs'],
): Map<string, EeMarks> {
  const optionById = indexBy(options);
  const out = new Map<string, EeMarks>();
  for (const it of items) {
    if (it.ItemSubType !== 'ITS_EQUIP_EXCLUSIVE' || !it.CharacterLimit) continue;
    const marks: EeMarks = out.get(it.CharacterLimit) ?? new Map();
    for (const id of splitCsv(it.UniqueOptionID)) {
      const o = optionById.get(id);
      for (const buffId of splitCsv(o?.BuffID)) {
        const b = buffRowAtLevel(buffs, buffId, 1);
        const mark =
          b?.BuffCreateType === 'PASSIVE' &&
          b.TargetType === 'ME' &&
          num(b.TurnDuration) === -1 &&
          num(b.CreateRate) === 1000 &&
          (b.BuffConditionType || 'NONE') === 'NONE' &&
          num(b.ToolTipID) > 0;
        if (mark) marks.set(num(b.ToolTipID), num(o?.Level) || 1);
      }
    }
    if (marks.size) out.set(it.CharacterLimit, marks);
  }
  return out;
}
