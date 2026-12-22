/**
 * Générateur SOLVER — PÉNÉTRATION POSÉE AU LANCEMENT d'une attaque :
 * `characters.json` › `kitPen` (compétences, transcendance, passif de classe) et
 * `eePen` (EE porté). Ajout du 20/12/2026, `schema` inchangé.
 *
 * Retenu : les `BT_STAT ST_PIERCE_POWER_RATE` créés à `SKILL_START` (posés avant
 * le coup, retirés après : ils pèsent sur CE coup, mesuré en jeu sur Rhona et
 * Caren, cf. src/lib/damage/gear.ts) ou `PASSIVE`, quand le héros les reçoit.
 *
 * Lecture :
 *   - `value` = ‰ de PEN à AJOUTER à celle de la fiche ; le client borne le total
 *     à 1000 (`CFormula`). Au niveau MAX des compétences, comme `bestSkill` ;
 *   - `id` = buff : deux entrées de même `id` ne s'ajoutent pas (Delta : boss, OU
 *     PV max de la cible sous les siens) ;
 *   - `skills` = attaques servies, les trois bursts séparés (absent = toutes) ;
 *   - `shared` = c'est l'effet Increased Penetration du jeu : deux ne s'ajoutent
 *     pas (`IsTypeOverlap` faux), y compris avec celui d'un allié ;
 *   - `target` = ce que la cible doit être. `weak` : le héros a l'avantage
 *     d'élément, forcé compris (`advantage`) ; `singularity` : boss de Dimensional
 *     Singularity ; `irregular` : monstre Irregular ;
 *   - `state` = à déclarer par le joueur, libellés du calculateur du site ; un même
 *     état = un même texte (« Self has … » pour tout ce que le héros porte). Un buff
 *     que l'attaque pose à coup sûr sur le héros AVANT de frapper n'est pas à
 *     déclarer : deux entrées de même `id`, sans attaque commune, l'une sans `state`
 *     pour cette attaque, l'autre avec pour le reste (Rush et le S3 de Skadi, mesuré).
 *     Un état que le héros porte tout le combat dès un palier de son kit (marqueur
 *     permanent) : une entrée de plus, sans `state`, avec ce palier (Dahlia) ;
 *   - `minStars` (kit) = clé de `transcendByStar` ; `minFusion` (kit, Core Fusion) =
 *     niveau de fusion requis, absent = dès 1. Un même `id` à deux paliers : la plus
 *     forte des entrées ouvertes ; `levelThreshold` (EE) = niveau
 *     d'EE requis, comme `ee-passives.json` (1 = dès +0).
 *
 * Pas ici : la PEN permanente de transcendance (`BT_STAT_PREMIUM`, déjà dans
 * `ingredients.skill8ByLevel`), les bonus posés APRÈS l'attaque pour des tours
 * (`SKILL_FINISH`…), les chaînes et Dual Attacks, la PEN réservée aux tours.
 * Une baisse de DEF de la cible n'est pas de la PEN (Rhona S3).
 *
 * Un type ou une condition non prévus jettent : les taire fausserait le calcul.
 */
import { conditionBuffRef } from '../../src/lib/damage/gear';
import { CLASS_ENUM } from '../../src/lib/damage/passives';
import type { DamageCharacter, DamageSkill } from '../damage/characters';
import { buffRowAtLevel, type BuffGroup } from '../lib/buff';
import { bool, indexBy, num, splitCsv, type Row } from '../lib/tables';
import { calculatorLabel } from './solver-boss-targets';

export type LaunchSkill = 'S1' | 'S2' | 'S3' | 'B1' | 'B2' | 'B3';

export interface LaunchPenTarget {
  boss?: boolean;
  element?: string;
  class?: string;
  weak?: true;
  singularity?: true;
  irregular?: true;
  /** `kitDmg` / `eeDmg` seulement : la cible est en Break. */
  broken?: true;
}

export interface LaunchPen {
  id: string;
  value: number;
  /** Dégâts seulement : `value` vaut pour UN allié manquant, place vide comprise
   *  (`missing_ally`), pour UN ennemi de moins que quatre (`missing_enemy`), pour
   *  UN stack de la ressource du héros (`own_stack`, jusqu'à `max`), ou pour UN
   *  buff ou débuff compté, cf. `solver-launch-dmg.ts`. */
  per?:
    | 'missing_ally'
    | 'missing_enemy'
    | 'own_stack'
    | 'hero_buffs'
    | 'hero_debuffs'
    | 'team_buffs'
    | 'target_buffs'
    | 'target_debuffs';
  /** `own_stack` : stacks au plus (`StackCount` de la ressource). */
  max?: number;
  /** Plafond du total de l'entrée en ‰ (`LimitValue`), quel que soit le compte. */
  cap?: number;
  skills?: LaunchSkill[];
  shared?: true;
  target?: LaunchPenTarget;
  state?: { en: string };
}
export type KitPen = LaunchPen & { minStars?: number; minFusion?: number };
export type EePen = LaunchPen & { levelThreshold: number };

export const SLOT_OF: Record<string, LaunchSkill> = {
  SKT_FIRST: 'S1',
  SKT_SECOND: 'S2',
  SKT_ULTIMATE: 'S3',
  SKT_BURST_1: 'B1',
  SKT_BURST_2: 'B2',
  SKT_BURST_3: 'B3',
};
const SLOTS = Object.values(SLOT_OF);
const ELEMENTS = ['CET_EARTH', 'CET_WATER', 'CET_FIRE', 'CET_LIGHT', 'CET_DARK'];
/** Créations qui pèsent sur le coup lancé. */
const AT_LAUNCH = new Set(['SKILL_START', 'PASSIVE', 'PASSIVE2']);
/** Marqueur que portent les boss de Dimensional Singularity (`Singularity_check`). */
const SINGULARITY_MARK = 4089003;
/** Marqueur des ennemis Irregular (`common_monster_passive_irregular_check`). */
const IRREGULAR_MARK = 4089002;
/**
 * `ToolTipGroupTemplet` 2300121 = deux marqueurs sans nom, celui de Delta (Heatwave
 * Cop) et celui que Ryu Lion pose sur les alliés Terre (`2000097_2_4`) : les deux
 * héros dans la même équipe.
 */
const DELTA_WITH_RYU_LION = 2300121;
/** Marqueurs de Demiurge Luna, White Night et Polar Night : l'id du kit qui joue. */
const LUNA_FORMS = new Set([2000119, 2000120]);
/** `STAT_TYPE` comparés (`GetStatValue` : les PV y sont les PV MAX). */
const COMPARED_STATS: Record<number, string> = { 1: 'Max Health', 3: 'Speed', 5: 'Defense' };

export interface LaunchPenTables {
  /** `BuffTemplet` par `BuffID`. */
  buffs: Map<string, Row[]>;
  groups: Map<string, BuffGroup>;
  effectName: (tooltipId: string) => string;
  /** `ToolTipGroupTemplet` : groupe → `ToolTipID` membres. Une condition `*_HAS_BUFF`
   *  nomme un GROUPE : le client cherche un buff porté de l'un de ses membres
   *  (`CCharacterBattle.IsCheckHasBuff`). */
  tooltipGroups: Map<string, string[]>;
}

/** Le kit lu : celui du héros, ou de sa forme de combat. */
export type LaunchHero = Pick<DamageCharacter, 'class' | 'element'> & { id?: string };

export type Gate = Pick<LaunchPen, 'target' | 'state'>;

/** Un bonus servi par cette mécanique : la PEN ici, les dégâts dans `solver-launch-dmg.ts`. */
export interface LaunchBonusKind {
  /** La ligne en est-elle un, pour le héros ? (type et stat ; le reste est commun) */
  serves(b: Row): boolean;
  /** `TargetType` retenus ; les autres ne servent pas le héros. */
  targets: readonly string[];
  /** Jette sur une application que le champ ne sait pas dire. */
  check(b: Row): void;
  /** Condition que porte le type lui-même (`BT_DMG_TO_BOSS`). */
  gate(b: Row): Gate;
  /** Ce qui multiplie la valeur. */
  per?(b: Row): LaunchPen['per'];
  /** Plafond du total, en ‰. */
  cap?(b: Row): number | undefined;
  /** Ligne à lire pour sa condition, quand le porteur n'est pas le héros. */
  read?(b: Row): Row;
  /** L'effet n'a pas de valeur (avantage d'élément forcé). */
  valueless?: true;
}

/** `BT_STAT` seul : le PREMIUM est dans la fiche, `BT_STAT_TOWER_CONTENT` ne vaut
 *  que dans une tour. */
const PEN: LaunchBonusKind = {
  serves: (b) => b.Type === 'BT_STAT' && b.StatType === 'ST_PIERCE_POWER_RATE',
  targets: ['ME', 'MY_TEAM'],
  check: (b) => {
    if (b.ApplyingType !== 'OAT_ADD' || num(b.Value) < 0)
      throw new Error(`launch-pen : buff ${b.BuffID}, application non prévue`);
  },
  gate: () => ({}),
};

/** Condition d'une ligne ; `false` = jamais vraie pour ce héros. */
export function gateOf(b: Row, hero: LaunchHero, effectName: (id: string) => string): Gate | false {
  const condition = b.BuffConditionType || 'NONE';
  const value = num(b.BuffConditionValue);
  const state = (key: string, vars: Record<string, string> = {}): Gate => ({
    state: {
      en: Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), calculatorLabel(key)),
    },
  });
  switch (condition) {
    case 'NONE':
      return {};
    case 'TARGET_IS_BOSS':
      return { target: { boss: value === 1 } };
    case 'TARGET_BREAK':
      return { target: { broken: true } };
    case 'TARGET_ELEMENT':
      return { target: { element: ELEMENTS[value] } };
    case 'TARGET_CLASS':
      return { target: { class: Object.keys(CLASS_ENUM).find((c) => CLASS_ENUM[c] === value) } };
    case 'ATTACKER_ELEMENT_WIN':
      return { target: { weak: true } };
    // Le porteur est le héros lui-même : connu d'avance.
    case 'OWNER_ELEMENT':
      return hero.element === ELEMENTS[value] ? {} : false;
    case 'OWNER_CLASS':
      return CLASS_ENUM[hero.class] === value ? {} : false;
    case 'OWNER_HAS_BUFF':
      if (LUNA_FORMS.has(value)) return hero.id === String(value) ? {} : false;
      break;
    case 'OWNER_RESOURCE':
      return state('cond.owner_resource');
    case 'OWNER_ALONE':
      // Porté par la cible (groupe d'Edelweiss) : un seul ennemi en face.
      if (b.TargetType === 'ENEMY') return state('cond.target_alone');
      return state('cond.owner_alone');
    case 'TARGET_HAS_BUFF':
      if (value === SINGULARITY_MARK) return { target: { singularity: true } };
      if (value === IRREGULAR_MARK) return { target: { irregular: true } };
      break;
    case 'OWNER_HAS_ALL_BUFF':
      if (value === DELTA_WITH_RYU_LION) return { state: { en: 'Ryu Lion is in the team' } };
      break;
    case 'CASTER_ENEMY_TEAM_HAS_BUFF':
      if (value === IRREGULAR_MARK) return { target: { irregular: true } };
      break;
    case 'OWNER_RUN_COUNTER':
      return state('cond.owner_run_counter');
    // Le lanceur est le héros ; strictement au-dessus (`CBuff.CheckCondition`).
    case 'CASTER_HPRATE_OVER':
      return state('cond.owner_hprate_over', { n: String(value / 10) });
    case 'TARGET_OVER_COMPARE_TO_STAT_CASTER':
    case 'TARGET_UNDER_COMPARE_TO_STAT_CASTER':
      if (COMPARED_STATS[value])
        return state(`cond.${condition.toLowerCase()}`, { stat: COMPARED_STATS[value] });
      break;
  }
  // Le lanceur est le héros : même état, donc même texte que `OWNER_`.
  const label = condition.replace(/^CASTER_(HAS_(NOT_)?BUFF)$/, 'OWNER_$1').toLowerCase();
  // 9996 à 9999 : « un buff » ou « un débuff », quel qu'il soit.
  if (value >= 9996 && value <= 9999) return state(`cond.${label}`);
  const ref = conditionBuffRef(condition, value);
  if (ref !== undefined) return state(`cond_ref.${label}`, { buff: effectName(ref) });
  throw new Error(`launch-pen : buff ${b.BuffID}, condition ${condition} ${value} non prévue`);
}

/** Deux conditions à remplir ensemble : celle du groupe et celle de l'enfant. */
function both(a: Gate, b: Gate, id: string): Gate {
  if (a.state && b.state) throw new Error(`launch-pen : buff ${id}, deux états à la fois`);
  const target = { ...a.target, ...b.target };
  return {
    ...(Object.keys(target).length ? { target } : {}),
    ...(a.state || b.state ? { state: a.state ?? b.state } : {}),
  };
}

/**
 * Ce qu'un buff ajoute au coup du héros. Attaques servies : celles de son
 * `CallerSkillType`. Posé à `SKILL_START`, il ne l'est que par les attaques qui le
 * portent, `refs` (absent : il vient d'un passif) ; permanent, il agit dès le début du
 * combat, quelle que soit la compétence qui le porte.
 */
export function launchPenOf(
  buffId: string,
  level: number,
  refs: LaunchSkill[] | undefined,
  hero: LaunchHero,
  t: LaunchPenTables,
  kind: LaunchBonusKind = PEN,
  outer: Gate = {},
): LaunchPen[] {
  const b = buffRowAtLevel(t.buffs, buffId, level);
  if (!b || !AT_LAUNCH.has(b.BuffCreateType)) return [];
  const isGroup = b.Type === 'BT_GROUP' || b.Type === 'BT_GROUP_CASTER_TOOLTIP_CHECK';
  if (isGroup) {
    const group = t.groups.get(b.Value ?? '');
    const kids = group?.kids ?? [];
    if (!kids.some((k) => servedRow(t, k, level, kind))) return [];
    if (!group?.all && kids.length > 1)
      throw new Error(`launch-pen : groupe ${buffId} tiré au hasard`);
    const gate = gateOf(b, hero, t.effectName);
    if (!gate) return [];
    return kids.flatMap((k) => launchPenOf(k, level, refs, hero, t, kind, both(outer, gate, k)));
  }
  if (!servedRow(t, buffId, level, kind)) return [];
  if (!kind.targets.includes(b.TargetType)) return [];
  const callers = splitCsv(b.CallerSkillType);
  const called =
    !callers.length || callers.includes('SKT_ALL')
      ? SLOTS
      : callers.flatMap((c) => SLOT_OF[c] ?? []);
  const own =
    refs && b.BuffCreateType === 'SKILL_START' ? called.filter((s) => refs.includes(s)) : called;
  if (!own.length) return [];
  kind.check(b);
  if (num(b.CreateRate) !== 1000) throw new Error(`launch-pen : buff ${buffId}, tiré au hasard`);
  // Stat par stack de la ressource : la condition nomme la ressource elle-même,
  // `value` × stacks dès le seuil (`CBuff.RefreshStackStat`).
  const stack = b.Type === 'BT_STACK_STAT' ? stackOf(b, t) : undefined;
  const gate = stack ? {} : gateOf(kind.read?.(b) ?? b, hero, t.effectName);
  if (!gate) return [];
  const skills = SLOTS.filter((s) => own.includes(s));
  const per = kind.per?.(b);
  const cap = kind.cap?.(b);
  return [
    {
      id: buffId,
      value: num(b.Value),
      ...(per ? { per } : {}),
      ...(stack ? { max: stack } : {}),
      ...(cap !== undefined ? { cap } : {}),
      ...(skills.length < SLOTS.length ? { skills } : {}),
      ...(bool(b.IsTypeOverlap) ? {} : { shared: true as const }),
      ...both(outer, both(kind.gate(b), gate, buffId), buffId),
    },
  ];
}

/** Plafond de la ressource que lit un `BT_STACK_STAT` ; jette hors de la forme sue. */
function stackOf(b: Row, t: LaunchPenTables): number {
  const ref = num(b.BuffConditionValue);
  const stacks = [...t.buffs.values()].flatMap((rows) =>
    rows.filter((r) => r.Type === 'BT_STACK' && num(r.ToolTipID) === ref),
  );
  const max = new Set(stacks.map((r) => num(r.StackCount)));
  if (
    b.BuffConditionType !== 'CASTER_HAS_BUFF' ||
    num(b.BuffConditionValue2) > 1 ||
    max.size !== 1 ||
    [...max][0] < 2
  )
    throw new Error(`launch-pen : buff ${b.BuffID}, ressource ${ref} non prévue`);
  return [...max][0];
}

/** Le buff porte-t-il ce bonus au lancement ? */
function servedRow(
  t: LaunchPenTables,
  buffId: string,
  level: number,
  kind: LaunchBonusKind,
): boolean {
  const b = buffRowAtLevel(t.buffs, buffId, level);
  if (!b || !AT_LAUNCH.has(b.BuffCreateType) || !kind.serves(b)) return false;
  return !!kind.valueless || num(b.Value) !== 0;
}

/** Palier qui ouvre un niveau du passif de transcendance, ou de celui de fusion. */
export interface KitTiers {
  stars(level: number): number;
  fusion(level: number): number;
}

/** Le kit d'un héros. */
export function kitPenOf(
  char: LaunchHero & Pick<DamageCharacter, 'skills'>,
  skills: Record<string, DamageSkill>,
  tiers: KitTiers,
  t: LaunchPenTables,
  kind: LaunchBonusKind = PEN,
): KitPen[] {
  const kit = char.skills.flatMap(({ id }) => skills[id] ?? []);
  const refs = new Map<string, LaunchSkill[]>();
  for (const sk of kit) {
    const slot = SLOT_OF[sk.type];
    if (!slot) continue;
    for (const b of sk.levels.at(-1)?.buffIds ?? []) refs.set(b, [...(refs.get(b) ?? []), slot]);
  }
  /**
   * L'attaque pose-t-elle elle-même l'état que lit ce buff ? Le client crée les buffs
   * de lancement dans l'ordre, ceux de l'attaque puis ceux des passifs, et vérifie
   * chaque condition à la création (`CSkillManager.GetBuffList`, `CreateBuffList`) ;
   * un buff permanent la vérifie au coup. La condition nomme un groupe d'effets.
   */
  const selfPosed = (slot: LaunchSkill, b: Row): boolean => {
    const members = t.tooltipGroups.get(String(num(b.BuffConditionValue))) ?? [];
    return kit.some((sk) => {
      if (SLOT_OF[sk.type] !== slot) return false;
      const top = sk.levels.at(-1);
      const ids = top?.buffIds ?? [];
      const at = b.BuffCreateType === 'SKILL_START' ? ids.indexOf(b.BuffID) : -1;
      return (at < 0 ? ids : ids.slice(0, at)).some((id) => {
        const p = buffRowAtLevel(t.buffs, id, top!.level);
        const callers = splitCsv(p?.CallerSkillType);
        return (
          p?.BuffCreateType === 'SKILL_START' &&
          members.some((m) => num(m) === num(p.ToolTipID)) &&
          (p.BuffConditionType || 'NONE') === 'NONE' &&
          num(p.CreateRate) === 1000 &&
          (p.TargetType === 'ME' || p.TargetType === 'MY_TEAM') &&
          (!callers.length || callers.includes('SKT_ALL') || callers.includes(sk.type))
        );
      });
    });
  };
  /**
   * Palier à partir duquel le héros porte l'état pour tout le combat : un marqueur
   * permanent de son kit (`PASSIVE`, sans condition ni fin, sûr). `undefined` = jamais.
   */
  const permanent = (b: Row): Pick<KitPen, 'minStars' | 'minFusion'> | undefined => {
    const members = t.tooltipGroups.get(String(num(b.BuffConditionValue))) ?? [];
    const marks = (id: string, level: number): boolean => {
      const p = buffRowAtLevel(t.buffs, id, level);
      return (
        !!p &&
        p.BuffCreateType === 'PASSIVE' &&
        (p.BuffConditionType || 'NONE') === 'NONE' &&
        num(p.CreateRate) === 1000 &&
        p.TargetType === 'ME' &&
        num(p.TurnDuration) === -1 &&
        members.some((m) => num(m) === num(p.ToolTipID))
      );
    };
    for (const sk of kit) {
      const tiered = sk.type === 'SKT_UNIQUE_PASSIVE' || sk.type === 'SKT_FUSION_PASSIVE';
      const levels = tiered ? sk.levels : sk.levels.slice(-1);
      const i = levels.findIndex((l) => l.buffIds.some((id) => marks(id, l.level)));
      if (i < 0) continue;
      if (!tiered || i === 0) return {};
      return sk.type === 'SKT_FUSION_PASSIVE'
        ? { minFusion: tiers.fusion(levels[i].level) }
        : { minStars: tiers.stars(levels[i].level) };
    }
    return undefined;
  };
  const split = (pen: KitPen, level: number): KitPen[] => {
    const b = buffRowAtLevel(t.buffs, pen.id, level);
    if (!b || !pen.state || !/^(OWNER|CASTER)_HAS_BUFF$/.test(b.BuffConditionType)) return [pen];
    const { state, skills = SLOTS, ...rest } = pen;
    // Porté en permanence dès un palier : sans état à partir de lui, sous état avant.
    const always = permanent(b);
    if (always) {
      if (rest.minStars !== undefined || rest.minFusion !== undefined)
        throw new Error(`launch-pen : buff ${pen.id}, état permanent sous un palier`);
      const free = { ...rest, ...(pen.skills ? { skills } : {}), ...always };
      return Object.keys(always).length ? [pen, free] : [free];
    }
    const sure = skills.filter((s) => selfPosed(s, b));
    if (!sure.length) return [pen];
    const others = skills.filter((s) => !sure.includes(s));
    return [
      { ...rest, ...(others.length || pen.skills ? { skills: sure } : {}) },
      ...(others.length ? [{ ...rest, skills: others, state }] : []),
    ];
  };
  const out = new Map<string, KitPen>();
  const add = (pen: KitPen): void => {
    // Même buff sous deux conditions (Delta) : deux entrées ; mêmes faits : une.
    const key = JSON.stringify([pen.id, pen.target, pen.state, pen.value]);
    if (!out.has(key)) out.set(key, pen);
  };
  for (const sk of kit) {
    if (sk.type === 'SKT_UNIQUE_PASSIVE' || sk.type === 'SKT_FUSION_PASSIVE') {
      // Passif à paliers : une entrée au niveau où le bonus arrive ou change.
      const before = new Map<string, string>();
      sk.levels.forEach((l, i) => {
        const now = new Map(
          l.buffIds.flatMap((b) => {
            const pens = launchPenOf(b, l.level, refs.get(b), char, t, kind);
            return pens.length ? [[b, pens] as const] : [];
          }),
        );
        for (const b of before.keys())
          if (!now.has(b)) throw new Error(`launch-pen : ${b} perdu au niveau ${l.level}`);
        const tier =
          i === 0
            ? {}
            : sk.type === 'SKT_FUSION_PASSIVE'
              ? { minFusion: tiers.fusion(l.level) }
              : { minStars: tiers.stars(l.level) };
        for (const [b, pens] of now) {
          const facts = JSON.stringify(pens);
          if (before.get(b) === facts) continue;
          before.set(b, facts);
          for (const pen of pens) for (const p of split({ ...pen, ...tier }, l.level)) add(p);
        }
      });
      continue;
    }
    if (!SLOT_OF[sk.type] && sk.type !== 'SKT_CLASS_PASSIVE') continue;
    const top = sk.levels.at(-1);
    for (const b of top?.buffIds ?? [])
      for (const pen of launchPenOf(b, top!.level, refs.get(b), char, t, kind))
        for (const p of split(pen, top!.level)) add(p);
  }
  return [...out.values()];
}

/** Id de héros → PEN que donne son EE porté. */
export function eePens(
  items: Row[],
  options: Row[],
  heroOf: (id: string) => LaunchHero | undefined,
  t: LaunchPenTables,
  kind: LaunchBonusKind = PEN,
): Map<string, EePen[]> {
  const optionById = indexBy(options);
  const out = new Map<string, EePen[]>();
  for (const it of items) {
    if (it.ItemSubType !== 'ITS_EQUIP_EXCLUSIVE' || !it.CharacterLimit) continue;
    const hero = heroOf(it.CharacterLimit);
    if (!hero) continue;
    // `OptionType` n'est pas lu : le client pose le buff de toute option unique
    // (`CItemSpecialOption`), et trois lignes +10 sont en `IOT_STAT` avec un buff
    // (Sigma 2100052 : +50 % contre les boss).
    const rows = splitCsv(it.UniqueOptionID).flatMap((id) => {
      const o = optionById.get(id);
      return o ? [o] : [];
    });
    const found = rows.flatMap((o) =>
      splitCsv(o.BuffID).flatMap((b) =>
        launchPenOf(b, 1, undefined, hero, t, kind).map((pen) => {
          const levelThreshold = num(o.Level) || 1;
          // Une ligne plus haute non `IsAdd` remplacerait celle-ci.
          if (rows.some((r) => (num(r.Level) || 1) > levelThreshold && !bool(r.IsAdd)))
            throw new Error(`launch-pen : EE ${it.ID}, ${b} remplacé à un niveau supérieur`);
          return { ...pen, levelThreshold };
        }),
      ),
    );
    if (found.length) out.set(it.CharacterLimit, [...(out.get(it.CharacterLimit) ?? []), ...found]);
  }
  return out;
}
