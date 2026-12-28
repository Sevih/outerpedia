/**
 * Primitive #team-passives — PASSIFS PERMANENTS QU'UN HÉROS DONNE À SON ÉQUIPE
 * (transcendance, compétence, EE), pour `solver/characters.json` › `teamPassives`.
 *
 * Retenu : les buffs `PASSIVE` / `PASSIVE2` qui visent `MY_TEAM` ou
 * `MY_TEAM_WITHOUT_ME`. Un buff posé par une action (durée en tours) n'en est pas.
 *
 * Client (relevé du 20/12/2026) :
 *   - niveau d'un buff de compétence = niveau de la compétence, la ligne la plus
 *     haute ≤ ce niveau (`CBuffTempletContainer.GetBuffTemplet`) ; niveau 1 pour
 *     un EE (`GetBuffTemplet(buffID, 1)`) ;
 *   - à la mort du porteur (`CCharacterBattle.SetDead` › `ClearBuffByCaster`),
 *     seules les lignes `RemoveOnCasterDie` partent ; une condition sur les
 *     stacks du porteur (`CASTER_STACK_OVER`) tombe aussi ;
 *   - tout se cumule d'un porteur à l'autre ;
 *   - `BT_STAT_PREMIUM` entre dans la fiche du PORTEUR (`isStatSheetBuff`),
 *     jamais dans celle de ses coéquipiers.
 *
 * REMPLACEMENT : deux lignes d'un héros qui ne diffèrent que par leur palier et
 * leur valeur se remplacent, le plus haut palier atteint l'emporte ; toutes les
 * autres s'ajoutent. `tiersOf` jette si les tables ne tiennent pas dans cette
 * règle (effet qui disparaît à un palier, deux lignes de même clé à la fois).
 *
 * Un type, une stat ou une condition non prévus jettent : un passif tu fausserait
 * le calcul en silence. `IGNORED_TYPES` liste ce qui est écarté exprès.
 */
import { buffRowAtLevel, expandBuffIds, isStatSheetBuff, type BuffGroup } from './buff';
import { CHARACTER_ELEMENT_TYPE } from './enums';
import { bool, indexBy, num, splitCsv, type Row } from './tables';

export type TeamPassiveEffect =
  | 'atk'
  | 'def'
  | 'hp'
  | 'spd'
  | 'chc'
  | 'chd'
  | 'eff'
  | 'res'
  | 'pen'
  | 'dmg_up'
  | 'dmg_red'
  | 'dmg'
  | 'dmg_boss'
  | 'dmg_taken';

export type TeamPassiveWhen =
  | 'target_burned'
  | 'target_bleeding'
  | 'target_poisoned'
  | 'owner_barrier'
  | 'owner_def_up'
  | 'hit_by_aoe'
  | 'hit_by_counter'
  | 'bearer_stacks';

export type TeamPassiveSkill = 'S1' | 'S2' | 'S3' | 'class' | 'fusion';

export interface TeamPassive {
  from: 'transcend' | 'skill' | 'ee';
  /** `transcend` : clé de `transcendByStar` requise (absent = toujours). */
  minStars?: number;
  /** `skill` seulement. */
  skill?: TeamPassiveSkill;
  /** `skill` : niveau requis, celui de la FUSION pour `fusion` (absent = toujours). */
  level?: number;
  /** `ee` seulement : 0 = dès que l'EE est porté, 10 = à +10. */
  eeLevel?: 0 | 10;
  effect: TeamPassiveEffect;
  /** `OAT_ADD` (points) ou `OAT_RATE` (multiplie la stat). */
  ap: 'add' | 'rate';
  /** `Value` brute de la table : ‰, sauf SPD, EFF et RES en `add` (points). */
  value: number;
  /** `others` = sauf le porteur. */
  to: 'team' | 'others';
  /** Receveurs servis (`CCT_*` / `CET_*`, comme `cls` et `element`). */
  class?: string;
  element?: string;
  when?: TeamPassiveWhen;
  /** `value` compte une fois PAR débuff de la cible (Ember). */
  per?: 'target_debuffs';
  /** N'agit que sur les attaques de soutien (Dual Attack). */
  dualOnly?: true;
  /** Valeur déjà comptée dans la fiche du porteur. */
  inSheet?: true;
  /** Perdu quand le porteur meurt (absent = reste). */
  endsOnDeath?: true;
}

/** Ce qu'un passif fait, hors provenance et palier. */
type Effect = Omit<TeamPassive, 'from' | 'minStars' | 'skill' | 'level' | 'eeLevel'>;

const PERMANENT = new Set(['PASSIVE', 'PASSIVE2']);
const TO: Record<string, TeamPassive['to']> = { MY_TEAM: 'team', MY_TEAM_WITHOUT_ME: 'others' };

const STAT_EFFECTS: Record<string, TeamPassiveEffect> = {
  ST_ATK: 'atk',
  ST_DEF: 'def',
  ST_HP: 'hp',
  ST_SPEED: 'spd',
  ST_CRITICAL_RATE: 'chc',
  ST_CRITICAL_DMG_RATE: 'chd',
  ST_BUFF_CHANCE: 'eff',
  ST_BUFF_RESIST: 'res',
  ST_PIERCE_POWER_RATE: 'pen',
  ST_DMG_BOOST: 'dmg_up',
  ST_DMG_REDUCE_RATE: 'dmg_red',
};
const TYPE_EFFECTS: Record<string, TeamPassiveEffect> = {
  BT_DMG: 'dmg',
  BT_DMG_TO_BOSS: 'dmg_boss',
  BT_DMG_REDUCE: 'dmg_taken',
  // Ember. Servi ICI seulement, jamais aussi dans `kitDmg` (solver-attack-context) :
  // le lecteur compte le porteur avec son équipe, il compterait deux fois.
  BT_DMG_TARGET_DEBUFF: 'dmg',
};
/**
 * Écartés exprès (accord du lecteur, 20/12/2026) : dégâts selon les PV perdus du
 * porteur (Mero), selon une stat du receveur (Kuro, un compteur de stacks), et
 * jauge de break (aucun dégât).
 */
const IGNORED_TYPES = new Set([
  'BT_NONE',
  // Un groupe ne fait rien lui-même : `effectsOf` lit ses enfants.
  'BT_GROUP',
  'BT_GROUP_CASTER_TOOLTIP_CHECK',
  'BT_DMG_CASTER_LOST_HP_RATE',
  'BT_DMG_OWNER_STAT',
  'BT_WG_DMG',
]);

/** Condition « porte tel état » : `BuffConditionValue` = id de `BuffToolTipTemplet`. */
const STATES: Record<string, Record<number, TeamPassiveWhen>> = {
  TARGET_HAS_BUFF: { 1: 'target_burned', 3: 'target_bleeding', 4: 'target_poisoned' },
  OWNER_HAS_BUFF: { 29: 'owner_barrier', 6: 'owner_def_up' },
};
const CONDITIONS: Record<string, TeamPassiveWhen> = {
  TARGET_SKILL_RANGE_ALL: 'hit_by_aoe',
  TARGET_RUN_COUNTER: 'hit_by_counter',
  CASTER_STACK_OVER: 'bearer_stacks',
};
/** Ordre du client (`CHARACTER_CLASS_TYPE`, `CHARACTER_ELEMENT_TYPE`). */
const CLASSES = ['', 'CCT_DEFENDER', 'CCT_ATTACKER', 'CCT_RANGER', 'CCT_MAGE', 'CCT_PRIEST'];

/** L'effet d'équipe d'une ligne de buff, `undefined` si ce n'en est pas un. */
export function teamEffectOf(b: Row): Effect | undefined {
  if (!PERMANENT.has(b.BuffCreateType) || !b.TargetType?.startsWith('MY_TEAM')) return undefined;
  if (IGNORED_TYPES.has(b.Type) || num(b.Value) === 0) return undefined;
  const fail = (what: string): never => {
    throw new Error(`team-passives : buff ${b.BuffID}, ${what} non prévu`);
  };
  const to = TO[b.TargetType] ?? fail(`cible ${b.TargetType}`);
  const effect =
    (b.Type === 'BT_STAT' || b.Type === 'BT_STAT_PREMIUM'
      ? STAT_EFFECTS[b.StatType]
      : TYPE_EFFECTS[b.Type]) ?? fail(`effet ${b.Type} ${b.StatType}`);
  const ap =
    b.ApplyingType === 'OAT_ADD'
      ? 'add'
      : b.ApplyingType === 'OAT_RATE'
        ? 'rate'
        : fail(`application ${b.ApplyingType}`);

  const out: Effect = { effect, ap, value: num(b.Value), to };
  if (b.Type === 'BT_DMG_TARGET_DEBUFF') out.per = 'target_debuffs';
  const condition = b.BuffConditionType || 'NONE';
  const value = num(b.BuffConditionValue);
  if (condition === 'OWNER_CLASS') out.class = CLASSES[value] || fail(`classe ${value}`);
  else if (condition === 'OWNER_ELEMENT')
    out.element = CHARACTER_ELEMENT_TYPE[value] ?? fail(`élément ${value}`);
  else if (condition !== 'NONE')
    out.when =
      STATES[condition]?.[value] ??
      CONDITIONS[condition] ??
      fail(`condition ${condition} ${value}`);

  const callers = splitCsv(b.CallerSkillType);
  if (callers.length && !callers.includes('SKT_ALL')) {
    if (!callers.every((c) => c.startsWith('SKT_BACKUP_'))) fail(`appel ${b.CallerSkillType}`);
    out.dualOnly = true;
  }
  if (isStatSheetBuff(b)) out.inSheet = true;
  if (bool(b.RemoveOnCasterDie) || condition === 'CASTER_STACK_OVER') out.endsOnDeath = true;
  return out;
}

/** Deux lignes de même clé (même provenance) se remplacent. */
export function replacementKey(e: Effect): string {
  return [e.effect, e.ap, e.to, e.class, e.element, e.when, e.per, e.dualOnly].join('|');
}

/**
 * Lignes d'une provenance, palier par palier (croissants) : une ligne est émise
 * au palier où elle apparaît ou change de valeur.
 */
export function tiersOf(
  where: string,
  tiers: { level: number; effects: Effect[] }[],
): { level: number; effect: Effect }[] {
  const out: { level: number; effect: Effect }[] = [];
  const current = new Map<string, string>();
  for (const { level, effects } of tiers) {
    const seen = new Set<string>();
    for (const effect of effects) {
      const key = replacementKey(effect);
      if (seen.has(key)) throw new Error(`team-passives : ${where}, deux lignes ${key} à ${level}`);
      seen.add(key);
      const state = JSON.stringify(effect);
      if (current.get(key) === state) continue;
      current.set(key, state);
      out.push({ level, effect });
    }
    for (const key of current.keys())
      if (!seen.has(key)) throw new Error(`team-passives : ${where}, ${key} perdu à ${level}`);
  }
  return out;
}

export interface TeamPassiveTables {
  /** `CharacterSkillLevelTemplet` par `SkillID`. */
  levelsBySkill: Map<string, Row[]>;
  buffs: Map<string, Row[]>;
  groups: Map<string, BuffGroup>;
  items: Row[];
  /** `ItemSpecialOptionTemplet`. */
  options: Row[];
}

const SKILL_OF_COL: Record<string, TeamPassiveSkill> = {
  Skill_1: 'S1',
  Skill_2: 'S2',
  Skill_3: 'S3',
  Skill_22: 'class',
  Skill_23: 'fusion',
};

/** Lit les passifs d'équipe d'un héros. Les niveaux de Skill_8 et de Skill_23
 *  dépendent des paliers du héros : `starsOf` et `fusionLevelOf` les traduisent. */
export function teamPassiveReader(t: TeamPassiveTables) {
  const optionById = indexBy(t.options);
  const eeByCharacter = new Map<string, Row[]>();
  for (const it of t.items)
    if (it.ItemSubType === 'ITS_EQUIP_EXCLUSIVE' && it.CharacterLimit)
      eeByCharacter.set(it.CharacterLimit, [...(eeByCharacter.get(it.CharacterLimit) ?? []), it]);

  const effectsOf = (buffIds: string | undefined, level: number): Effect[] =>
    expandBuffIds(splitCsv(buffIds), t.buffs, t.groups, level).flatMap(({ id, choice }) => {
      const row = buffRowAtLevel(t.buffs, id, level);
      const effect = row && teamEffectOf(row);
      if (effect && choice) throw new Error(`team-passives : ${id} tiré au hasard dans son groupe`);
      return effect ?? [];
    });

  return function teamPassivesOf(
    c: Row,
    starsOf: (level: number) => number,
    fusionLevelOf: (level: number) => number,
  ): TeamPassive[] {
    const out: TeamPassive[] = [];
    for (const col of Object.keys(c).filter((k) => /^Skill_\d+$/.test(k))) {
      const levels = [...(t.levelsBySkill.get(c[col]) ?? [])].sort(
        (a, b) => num(a.SkillLevel) - num(b.SkillLevel),
      );
      const tiers = levels.map((l) => {
        const level = num(l.SkillLevel);
        return { level, effects: effectsOf(l.BuffID, level) };
      });
      for (const { level, effect } of tiersOf(`${c.ID} ${col}`, tiers)) {
        const always = level === tiers[0].level;
        if (col === 'Skill_8') {
          out.push({
            from: 'transcend',
            ...(always ? {} : { minStars: starsOf(level) }),
            ...effect,
          });
          continue;
        }
        const skill = SKILL_OF_COL[col];
        if (!skill) throw new Error(`team-passives : ${c.ID}, passif d'équipe dans ${col}`);
        const at = skill === 'fusion' ? fusionLevelOf(level) : level;
        out.push({ from: 'skill', skill, ...(always ? {} : { level: at }), ...effect });
      }
    }
    for (const it of eeByCharacter.get(c.ID) ?? []) {
      const rows = splitCsv(it.UniqueOptionID).flatMap((id) => {
        const o = optionById.get(id);
        return o?.OptionType === 'IOT_BUFF' ? [o] : [];
      });
      // Lignes actives à un niveau d'EE : la plus haute non `IsAdd`, plus les `IsAdd`.
      const activeAt = (level: number): Effect[] => {
        const reached = rows.filter((r) => (num(r.Level) || 1) <= level);
        const base = reached
          .filter((r) => !bool(r.IsAdd))
          .sort((a, b) => num(b.Level) - num(a.Level))
          .slice(0, 1);
        return [...base, ...reached.filter((r) => bool(r.IsAdd))].flatMap((r) =>
          effectsOf(r.BuffID, 1),
        );
      };
      const tiers = [1, 10].map((level) => ({ level, effects: activeAt(level) }));
      for (const { level, effect } of tiersOf(`${c.ID} EE ${it.ID}`, tiers))
        out.push({ from: 'ee', eeLevel: level === 1 ? 0 : 10, ...effect });
    }
    return out;
  };
}
