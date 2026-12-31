/**
 * Générateur SOLVER — `boss-targets.json` : un boss comme CIBLE de dégâts, pour
 * le champ boss de l'Optimizer de gear-solver. Ajout du 20/12/2026, `schema`
 * inchangé. World Boss et Guild Raid ajoutés le 22/12/2026, Chaos Rift le
 * 25/12/2026, mêmes champs.
 *
 * MÊMES RÈGLES QUE LE CALCULATEUR DU SITE : les passifs sont ceux que classe
 * `staticBossPassives` (src/lib/damage/passives.ts), les rangs et l'EX Buff ceux
 * de `addedBossPassives` et `singularityExChoice`, les stats celles de
 * `combatStatAt`. Ce fichier ne fait que les PROJETER ; une règle se change
 * là-bas, jamais ici.
 *
 * Lecture :
 *   - clés : `id` de mode de `team-bosses.json`. Boss : en Singularity, le même id ;
 *     en World Boss, l'id du MONSTRE (élément et passifs changent d'une phase et
 *     d'une ligue à l'autre) ; en Guild Raid, `SEASON4_MAIN`, `SEASON4_SUB1`… La
 *     saison y est celle du groupe d'encounters, pas celle de `place`
 *     (`SYS_GUILD_RAID_S2` = `SEASON1_…`). `place` = id du boss dans `team-bosses.json` ;
 *     en Chaos Rift, le `DungeonID`, le même id que `team-bosses.json` et que `boss`
 *     dans `chaos-rift.json` ;
 *   - `tiers` en Chaos Rift : le tier, « 1 » à « 10 ». Les buffs que le tier donne à
 *     tout ennemi (`riftTierBuffs`) y sont comptés, dans `dmgRed` et dans `eff`. La
 *     vague ne change rien (`CSpawnData.GetCharacterData` ne lit que le tier), et il
 *     n'y a pas de malus hors avantage d'élément (`offElement`) ;
 *   - `effects` (Chaos Rift) : les 0 à 2 effets que le serveur tire à chaque combat ne
 *     sont PAS dans `tiers`, un boss y est donné sans effet. Clés = ids d'`effects` de
 *     `chaos-rift.json` ; un id absent ne change pas un coup de héros. En ‰ : `hp` et
 *     `atk` multiplient la valeur du tier (100 = × 1,1, tronqué), `dmgRed` s'ajoute à
 *     celui du tier, `final` se retire des dégâts finaux (50 = × 0,95) ;
 *   - `tiers` d'un World Boss : les rangs de SA phase, dans l'ordre ; d'un raid : le
 *     numéro de stage, sans les stages au-delà du dernier de la table ;
 *   - `geas` (boss principal d'un raid) : ceux que ses sous-boss débloquent et qui
 *     changent un coup de héros. Deux geas peuvent porter le même passif (même
 *     `id`) : le jeu ne le pose qu'une fois ;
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
 *     la tranche du rang, cf. `scoredBossHp`. World Boss : `WorldBossMaxHP`, la
 *     largeur moins un. Raid : les PV du stage ;
 *   - `enemies` (ajout du 20/12/2026) : ennemis présents avec le boss, lui compris,
 *     pour `per: 'missing_enemy'` de `kitDmg` / `eeDmg` ;
 *   - `buffs` (ajout du 20/12/2026) : buffs que le boss porte tout le combat et que le
 *     jeu compte (`GetBuffCount` : `ToolTipID` > 0, hors neutres), invisibles compris,
 *     pour `per: 'target_buffs'` de `kitDmg` / `eeDmg`. Kit et options de rang ; le
 *     même aux rangs servis (le build jette sinon). Absent = aucun ;
 *   - `immune` (ajout du 20/12/2026) : types d'effets auxquels le boss est immunisé
 *     (`buffImmune`), pour `ownDebuffs` de `characters.json`. Absent = aucun ;
 *   - `statImmune` (ajout du 27/12/2026) : stats que rien ne baisse chez le boss
 *     (`statBuffImmune`), `ST_DEF` = aucune baisse de DEF ne tient. Absent = aucune ;
 *   - `defDownOnce` (ajout du 31/12/2026) : ids des passifs de ce boss (geas compris)
 *     qui baissent sa DEF et que le jeu ne cumule pas avec Decreased Defense
 *     (`defDownOnceOf`). Une seule des deux baisses compte, de même taux. Absent = aucun ;
 *   - taux de dégâts = 1000 ‰ + bonus du héros + `dmg` − `dmgRed`, jamais sous 300 ‰ :
 *     sans ce plancher la somme serait négative (`dmgRed` vaut 2500 ou 3500) ;
 *   - `passives` : ce qui change les dégâts que les héros infligent. Sans aucune
 *     condition = toujours actif. `effect` :
 *       `dmg`      ‰ ajoutés au taux de dégâts (positif = le héros tape plus fort) ;
 *       `def`      ‰ sur la DEF du boss ;
 *       `chc`      ‰ ajoutés au taux critique du héros ;
 *       `chc_rate` ‰ DU taux critique du héros (−1000 = plus aucun critique) ;
 *       `crit_dmg` ‰ ajoutés au taux d'un coup CRITIQUE seulement ;
 *       `atk`, `hp`, `hero_def`, `eff` ‰ de la stat du héros ; `eff_flat` : points,
 *                  ajoutés à la fiche avant les taux ;
 *       `pen`      ‰ ajoutés à la pénétration du héros ;
 *       `advantage` avantage d'élément forcé, sans `value` ;
 *   - `class` / `element` : héros concerné ; `team` : nombre EXACT de membres de
 *     l'équipe, héros compris ; `state` : à déclarer par le joueur, un même libellé
 *     = une seule case pour toutes ses lignes ; `unless` : id du
 *     passif qui l'annule ; `stacks` : plafond, `value` = un stack ; `per` :
 *     `value` par buff ou par débuff porté par le héros (`target_debuffs` : par le
 *     boss), sans plafond connu ;
 *   - ajouts du 22/12/2026 : `each` : `value` par membre de l'équipe concerné, héros
 *     compris, jusqu'à `max`, au profit de tous ; `skills` : seulement ces skills ;
 *     `range` : seulement les skills de cette portée ; `when` : relation d'élément du
 *     héros face au boss (un avantage forcé vaut `advantage`) ; `needs` : la case de
 *     `state` n'a de sens qu'avec un membre de cette classe ; `turns` : durée de
 *     l'effet que `state` déclare ;
 *   - `uncounted` (ajout du 22/12/2026) : ce qui change les dégâts du héros concerné
 *     sans que `passives` sache le dire. Texte à afficher, jamais compté.
 *
 * Écarté : ce qui ne change pas un coup (SPD, DoT, dégâts de break, dégâts reçus)
 * et ce qui ne sert que les attaques de soutien. Un effet ou une condition que
 * cette forme ne sait pas dire est signalé au build et absent du fichier.
 */
import en from '../../src/i18n/locales/en';
import { applyStatEnhance } from '../../src/lib/damage/aggregate';
import { conditionBuffRef } from '../../src/lib/damage/gear';
import { FX_CATALOG } from '../../src/lib/damage/inputs';
import {
  addedBossPassives,
  chipVersusPassive,
  CLASS_ENUM,
  conditionForAttacker,
  geasEntries,
  replacedPassives,
  staticBossPassives,
  teamClassOf,
  type BossPassiveEntry,
  type GeasBuffs,
} from '../../src/lib/damage/passives';
import { riftTierBuffs } from '../../src/lib/damage/content-rules';
import { guildRaidGeas } from '../../src/lib/damage/geas';
import { singularityExChoice } from '../../src/lib/damage/singularity';
import {
  combatStatAt,
  expandRankContexts,
  ranksOfMonster,
  type SpawnContext,
} from '../../src/lib/monster-stats';
import { damageBuffRows, type DamageBuffLevel, type DamageBuffsData } from '../damage/buffs';
import { buildDamageTargets } from '../damage/targets';
import { buildMonsters } from '../extractor/specs/monster';
import { buildEffectGlossary } from '../lib/effects';
import { CHARACTER_ELEMENT_TYPE, slugEnum } from '../lib/enums';
import { indexBy, loadTable, splitCsv } from '../lib/tables';
import type { ChaosRiftFile } from './chaos-rift';
import { buildEncounters, type DungeonMonster, type DungeonRef } from './encounters';
import type { SingularityData } from './singularity';
import { effectNamer } from './solver-effect-name';

export interface BossTargetPassive {
  /** Id du buff. */
  id: string;
  effect:
    | 'dmg'
    | 'def'
    | 'chc'
    | 'chc_rate'
    | 'crit_dmg'
    | 'atk'
    | 'hp'
    | 'hero_def'
    | 'eff'
    | 'eff_flat'
    | 'pen'
    | 'advantage';
  /** Absent d'`advantage` seulement. */
  value?: number;
  class?: string;
  element?: string;
  team?: { count: number; class?: string; element?: string };
  state?: { en: string };
  unless?: string;
  stacks?: number;
  per?: 'hero_buffs' | 'hero_debuffs' | 'target_debuffs';
  each?: { class?: string; element?: string; max: number };
  skills?: string[];
  range?: 'all' | 'single';
  when?: 'advantage' | 'equal' | 'disadvantage';
  needs?: { class: string };
  turns?: number;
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

export interface BossTargetUncounted {
  element?: string;
  class?: string;
  what: { en: string };
}

export interface BossTarget {
  element: string;
  enemies: number;
  buffs?: number;
  immune?: string[];
  statImmune?: string[];
  defDownOnce?: string[];
  tiers: Record<string, BossTargetTier>;
  passives: BossTargetPassive[];
  uncounted?: BossTargetUncounted[];
}

export interface WorldBossTarget extends BossTarget {
  /** Id du boss dans `team-bosses.json`. */
  place: string;
  name: string;
  league: string;
  /** Vague du donjon : 1 ou 2. */
  phase: number;
}

export interface GuildRaidTarget extends BossTarget {
  place: string;
  name: string;
  role: 'main' | 'sub';
  geas?: { id: string; desc: { en: string }; passives: BossTargetPassive[] }[];
}

/** Ce qu'un effet tiré du Chaos Rift change, en ‰ : une seule de ces clés. */
export type RiftEffect = Partial<Record<'hp' | 'atk' | 'dmgRed' | 'final', number>>;

export interface BossTargetsFile {
  modes: {
    'world-boss': { bosses: Record<string, WorldBossTarget> };
    'guild-raid': { bosses: Record<string, GuildRaidTarget> };
    'chaos-rift': {
      effects: Record<string, RiftEffect>;
      bosses: Record<string, BossTarget>;
    };
    'dimensional-singularity': {
      exBuffs: Record<string, { value: number; class?: string; element?: string }>;
      bosses: Record<string, BossTarget>;
    };
  };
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

/**
 * Passifs qui baissent la DEF du boss et prennent la même place que Decreased Defense
 * (`chipVersusPassive`, la règle du calculateur). Interrogée à valeurs égales : à
 * valeurs différentes, elle départage aussi par la durée, que le fichier ne dit pas.
 * Jette donc sur une baisse d'un autre taux ou temporaire.
 */
export function defDownOnceOf(
  passives: readonly BossTargetPassive[],
  rows: Record<string, DamageBuffLevel[]>,
): string[] {
  const chip = FX_CATALOG.t_def_down!;
  const ids = new Set<string>();
  for (const { id, effect, value } of passives) {
    const row = rows[id]?.[0];
    if (effect !== 'def' || (value ?? 0) >= 0 || !row) continue;
    const probe = { ...chip, value: row.value, applyingType: row.applyingType };
    if (chipVersusPassive(probe, row) === undefined) continue;
    if (value !== chip.value || row.turnDuration !== -1)
      throw new Error(`boss-targets : ${id}, baisse de DEF non cumulable d'un cas non prévu`);
    ids.add(id);
  }
  return [...ids];
}

/** Rangs servis (demande du lecteur). */
const TIERS = ['SSS', 'EX'];
/** `STAT_TYPE` du client comparé par un passif de boss servi. */
const COMPARED_STATS: Record<number, string> = { 3: 'Speed', 15: 'Effectiveness' };
/** `ST_GET_CHARACTER_EXP_RATE`, sans effet en combat : compteur caché d'Epsilon. */
const ELEMENT_COUNTER = 21;
const RAGED = { en: 'Boss enraged' };
const BROKEN = { en: 'Boss broken' };

/** Libellé anglais du calculateur du site (`tools.damage-calculator.context.*`). */
export const calculatorLabel = (key: string): string => {
  const s = (en as Record<string, string>)[`tools.damage-calculator.context.${key}`];
  if (!s) throw new Error(`boss-targets : libellé ${key} absent du calculateur`);
  return s;
};
/** Classe → suffixe de `sys.class.*`. */
const CLASS_SLUGS: Record<string, string> = {
  CCT_DEFENDER: 'defender',
  CCT_ATTACKER: 'striker',
  CCT_RANGER: 'ranger',
  CCT_MAGE: 'mage',
  CCT_PRIEST: 'healer',
};
/** Taux posé sur une stat du héros. */
const HERO_RATES: Record<string, BossTargetPassive['effect']> = {
  ST_ATK: 'atk',
  ST_HP: 'hp',
  ST_DEF: 'hero_def',
  ST_BUFF_CHANCE: 'eff',
  ST_CRITICAL_RATE: 'chc_rate',
};
const classOf = (value: number | undefined): string | undefined =>
  Object.keys(CLASS_ENUM).find((c) => CLASS_ENUM[c] === value);

/** Sans effet sur un coup de héros : écartés en connaissance de cause. */
const IGNORED_STATS = new Set([
  'ST_SPEED',
  'ST_DMG_REDUCE_RATE',
  'ST_BUFF_RESIST',
  'ST_GET_CHARACTER_EXP_RATE',
]);
/** Stats du BOSS qu'aucun coup de héros ne lit ; ses hausses d'ATK et d'EFF restent
 *  hors de `tiers` (en-tête). */
const IGNORED_BOSS_STATS = new Set(['ST_SPEED', 'ST_ATK', 'ST_BUFF_CHANCE', 'ST_BUFF_RESIST']);
const IGNORED_TYPES =
  /^BT_(WG_DMG|WG_DMG_REDUCE|WG_INVINCIBLE|IMMEDIATELY_\w+_CAP|DOT_CURSE_CAP|REVERSE_HEAL_CAP|(BURN|BLEED|POISON|LIGHTNING|CURSE|PUNISH|2000092)_ENHANCE|ENHANCE_(COMMON|ALL))$/;

/**
 * Ce que l'entrée change à un coup de héros : `null` = rien, `undefined` = cette
 * forme ne sait pas le dire.
 */
function effectOf(
  e: BossPassiveEntry,
): Pick<BossTargetPassive, 'effect' | 'value' | 'per'> | null | undefined {
  const { type, stat, applyingType, value = 0 } = e.buff;
  if (IGNORED_TYPES.test(type)) return null;
  // Renfort des stats visibles : ceux du boss sont déjà appliqués (`projectPassives`) ;
  // chez le héros il touche aussi des buffs que ce fichier ne connaît pas.
  if (/^BT_STAT_(BUFF|DEBUFF)_ENHANCE$/.test(type)) return e.side === 'attacker' ? undefined : null;
  if (e.side === 'attacker') {
    // Seul le boss est une cible de ce fichier. `BREAK` : état ajouté par `gateOf`.
    if (/^BT_DMG(_TO_BOSS|_TARGET_BREAK|_KILL_COUNT_STACK)?$/.test(type))
      return { effect: 'dmg', value };
    if (type === 'BT_DMG_TARGET_DEBUFF') return { effect: 'dmg', value, per: 'target_debuffs' };
    if (type === 'BT_DMG_ELEMENT_SUPERIORITY') return { effect: 'advantage' };
    if (type === 'BT_DMG_OWNER_BUFF') return { effect: 'dmg', value, per: 'hero_buffs' };
    if (type === 'BT_DMG_OWNER_DEBUFF') return { effect: 'dmg', value, per: 'hero_debuffs' };
    if (type !== 'BT_STAT' || stat === undefined) return undefined;
    if (IGNORED_STATS.has(stat)) return null;
    if (applyingType === 'OAT_RATE' && HERO_RATES[stat]) return { effect: HERO_RATES[stat], value };
    if (applyingType !== 'OAT_ADD') return undefined;
    if (stat === 'ST_BUFF_CHANCE') return { effect: 'eff_flat', value };
    if (stat === 'ST_PIERCE_POWER_RATE') return { effect: 'pen', value };
    if (stat === 'ST_DMG_BOOST') return { effect: 'dmg', value };
    if (stat === 'ST_CRITICAL_RATE') return { effect: 'chc', value };
    if (stat === 'ST_CRITICAL_DMG_RATE') return { effect: 'crit_dmg', value };
    return undefined;
  }
  // Côté boss, une réduction positive affaiblit le coup : le signe se retourne.
  if (type === 'BT_DMG_REDUCE') return { effect: 'dmg', value: -value };
  if (type !== 'BT_STAT' || stat === undefined) return undefined;
  if (IGNORED_BOSS_STATS.has(stat)) return null;
  if (stat === 'ST_DEF' && applyingType === 'OAT_RATE') return { effect: 'def', value };
  if (applyingType !== 'OAT_ADD') return undefined;
  if (stat === 'ST_DMG_REDUCE_RATE') return { effect: 'dmg', value: -value };
  if (stat === 'ST_E_CRI_DMG_REDUCE') return { effect: 'crit_dmg', value: -value };
  return undefined;
}

type Gate = Pick<
  BossTargetPassive,
  | 'class'
  | 'element'
  | 'team'
  | 'state'
  | 'unless'
  | 'each'
  | 'skills'
  | 'range'
  | 'when'
  | 'needs'
  | 'turns'
>;

const S123 = ['S1', 'S2', 'S3'];
const RELATIONS: Record<string, BossTargetPassive['when']> = {
  ATTACKER_ELEMENT_WIN: 'advantage',
  ATTACKER_ELEMENT_EQUAL: 'equal',
  ATTACKER_ELEMENT_LOSE: 'disadvantage',
};

/** Quand l'entrée agit, vu du héros ; `undefined` = non exprimable. */
function gateOf(e: BossPassiveEntry, effectName: (id: string) => string): Gate | undefined {
  const out: Gate = {
    ...(e.targetClass !== undefined ? { class: e.targetClass } : {}),
    ...(e.targetElement !== undefined ? { element: CHARACTER_ELEMENT_TYPE[e.targetElement] } : {}),
  };
  // Réservé à certains skills par son lanceur : aucun boss servi n'en porte.
  if (e.callers) return undefined;
  if (e.rage) return { ...out, state: RAGED };
  if (e.perTeam) {
    const { element, class: cls, max } = e.perTeam;
    return {
      ...out,
      each: {
        ...(element !== undefined ? { element: CHARACTER_ELEMENT_TYPE[element] } : { class: cls }),
        max,
      },
    };
  }
  if (e.turns !== undefined) {
    if (e.condition === 'TARGET_TEAM_ACTIVED_CLASS') {
      const cls = classOf(e.conditionValue);
      const name = cls && (en as Record<string, string>)[`sys.class.${CLASS_SLUGS[cls]}`];
      if (!cls || !name) return undefined;
      return {
        ...out,
        state: { en: `After a ${name} acts` },
        needs: { class: cls },
        turns: e.turns,
      };
    }
    // Effet visible : la case est celle des passifs qui le testent.
    return e.buff.tooltipId
      ? {
          ...out,
          state: {
            en: calculatorLabel('cond_ref.target_has_buff').replace(
              '{buff}',
              effectName(String(e.buff.tooltipId)),
            ),
          },
          turns: e.turns,
        }
      : undefined;
  }
  if (e.unless !== undefined) return { ...out, unless: e.unless };
  if (e.buff.type === 'BT_DMG_TARGET_BREAK')
    return e.condition ? undefined : { ...out, state: BROKEN };
  const condition = conditionForAttacker(e);
  if (condition === undefined) return out;
  const value = e.conditionValue ?? 0;
  const label = (s: string): Gate => ({ ...out, state: { en: s } });

  if (RELATIONS[condition]) return { ...out, when: RELATIONS[condition] };
  if (condition === 'OWNER_SKILL_123') return { ...out, skills: S123 };
  if (condition === 'OWNER_SKILL_RANGE_ALL') return { ...out, range: 'all' };
  if (condition === 'OWNER_SKILL_RANGE_SINGLE') return { ...out, range: 'single' };
  if (condition === 'OWNER_CP_OVER')
    return label(calculatorLabel('cond.owner_cp_over').replace('{n}', String(value)));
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
  if (condition === 'OWNER_ELEMENT') return { ...out, element: CHARACTER_ELEMENT_TYPE[value] };
  if (condition === 'OWNER_RUN_COUNTER') return label(calculatorLabel('cond.owner_run_counter'));
  if (condition === 'OWNER_HPRATE_UNDER' || condition === 'OWNER_HPRATE_OVER')
    return label(
      calculatorLabel(`cond.${condition.toLowerCase()}`).replace('{n}', String(value / 10)),
    );
  // Compteur caché : le boss gagne 1 par élément distinct de l'équipe, les héros
  // valent 2 (`common_check_unify_element`) ; au-dessus = un seul élément.
  if (condition === 'OWNER_OVER_COMPARE_TO_STAT_CASTER' && value === ELEMENT_COUNTER)
    return label('All heroes share the same element');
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
  // « un buff » (9996, 9998), « un débuff » (9997, 9999), comme le calculateur.
  if (condition === 'OWNER_HAS_BUFF' && value >= 9996 && value <= 9999)
    return label(calculatorLabel(`boss_cond.owner_has_${value % 2 ? 'debuff' : 'buff'}`));
  return undefined;
}

/**
 * Passifs connus et laissés de côté (décision du 28/12/2026) : ils ne servent que
 * les Dual Attacks, hors de ce fichier. Tout autre passif perdu reste signalé.
 */
const LEFT_OUT = new Set(['Singularity_Passive_SHA_A_3', 'guild_raid_02_passive_1_3']);

/** Projette les entrées d'un boss ; `lost` = celles que la forme ne sait pas dire. */
export function projectPassives(
  entries: BossPassiveEntry[],
  effectName: (id: string) => string,
  /** `StackCount` d'un buff : plafond de `BT_DMG_KILL_COUNT_STACK`. */
  stackCap: (id: string) => number | undefined = () => undefined,
  /** Tables des buffs : de deux passifs sous la même case dont le jeu ne garde
   *  qu'un, un seul est écrit (`replacedPassives`). */
  buffs: Pick<DamageBuffsData, 'buffs'> = { buffs: {} },
): { passives: BossTargetPassive[]; lost: string[]; uncounted: BossTargetUncounted[] } {
  // Renfort des stats visibles du boss (§ 14.1), comme le moteur : Ksai double
  // la réduction de son enrage.
  const holder = entries.filter((e) => e.side === 'defender').map((e) => e.buff);
  const passives: BossTargetPassive[] = [];
  const lost: string[] = [];
  const uncounted: BossTargetUncounted[] = [];
  /** Passifs écrits, par case (condition d'application) : actifs ensemble. */
  const byGate = new Map<string, { entry: BossPassiveEntry; passive: BossTargetPassive }[]>();
  for (const raw of entries) {
    const e =
      raw.side === 'defender' ? { ...raw, buff: applyStatEnhance([raw.buff], holder)[0] } : raw;
    const effect = effectOf(e);
    if (effect === null) continue;
    const gate = effect && gateOf(e, effectName);
    if (!effect && e.side === 'attacker' && e.buff.type === 'BT_STAT_BUFF_ENHANCE') {
      const who = enhanceTarget(e, effectName);
      if (who) {
        const { team, ...target } = who;
        const rate = `${(e.buff.value ?? 0) / 10}%`;
        uncounted.push({
          ...target,
          what: { en: `stat buffs on this hero are ${rate} stronger${team}` },
        });
        continue;
      }
    }
    if (!effect || !gate) {
      if (LEFT_OUT.has(e.buffId)) continue;
      lost.push(`${e.buffId} (${e.buff.type}, ${e.condition ?? 'sans condition'})`);
      continue;
    }
    const stacks = e.buff.type === 'BT_DMG_KILL_COUNT_STACK' ? stackCap(e.buffId) : e.maxStacks;
    const passive: BossTargetPassive = {
      id: e.buffId,
      ...effect,
      ...gate,
      ...(stacks !== undefined ? { stacks } : {}),
    };
    passives.push(passive);
    const key = JSON.stringify(gate);
    byGate.set(key, [...(byGate.get(key) ?? []), { entry: e, passive }]);
  }
  const replaced = new Set(
    [...byGate.values()].flatMap((group) => {
      const out = replacedPassives(
        group.map((g) => g.entry),
        buffs,
      );
      return group.filter((g) => out.has(g.entry)).map((g) => g.passive);
    }),
  );
  return { passives: passives.filter((p) => !replaced.has(p)), lost, uncounted };
}

/** Héros que vise un renfort de buffs de stats ; `undefined` = condition imprévue. */
function enhanceTarget(
  e: BossPassiveEntry,
  effectName: (id: string) => string,
): { element?: string; class?: string; team: string } | undefined {
  const { each, element, class: cls, ...rest } = gateOf(e, effectName) ?? { when: 'equal' };
  if (Object.keys(rest).length) return undefined;
  const target = { ...(element ? { element } : {}), ...(cls ? { class: cls } : {}) };
  if (!each) return { ...target, team: '' };
  // Donné à toute l'équipe par un membre : au-delà d'un, le taux ne serait plus le bon.
  if (!each.element || each.max !== 1) return undefined;
  const name = (en as Record<string, string>)[`sys.element.${slugEnum(each.element)}`];
  return name ? { ...target, team: ` with a ${name} hero in the team` } : undefined;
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

/** Ennemis de la même vague, le boss compris. */
const enemiesOf = (ref: DungeonRef, spawn: DungeonMonster): number =>
  ref.monsters!.filter((m) => m.wave === spawn.wave).reduce((n, m) => n + (m.count ?? 1), 0);

/** Donjon de Guild Raid → id du raid dans `team-bosses.json` (`TitleStr`). */
function guildRaidTitles(): Map<string, string> {
  const raids = indexBy(loadTable('GuildRaidTemplet'));
  return new Map(
    loadTable('GuildRaidGradeTemplet').map((g) => [
      g.BossDungeonID ?? '',
      raids.get(g.GuildRaidID ?? '')?.TitleStr ?? '',
    ]),
  );
}

/** Stats du boss que lit `tiers` et qu'un tier du Chaos Rift relève. */
const RIFT_TIER_STATS: Record<string, { field: 'dmgRed' | 'eff'; applying: string }> = {
  ST_DMG_REDUCE_RATE: { field: 'dmgRed', applying: 'OAT_ADD' },
  ST_BUFF_CHANCE: { field: 'eff', applying: 'OAT_RATE' },
};
/** Sans effet sur un coup de héros : dégâts infligés et RES du boss. */
const RIFT_TIER_IGNORED = new Set(['ST_DMG_BOOST', 'ST_BUFF_RESIST']);

/**
 * Ce que les buffs d'un tier du Chaos Rift ajoutent au boss : `dmgRed` en points,
 * `eff` en ‰ de sa stat. Jette sur un buff que `tiers` ne sait pas dire.
 */
export function riftTierBonus(
  ids: readonly string[],
  rows: Record<string, DamageBuffLevel[]>,
): { dmgRed: number; eff: number } {
  const out = { dmgRed: 0, eff: 0 };
  for (const id of ids) {
    const row = rows[id]?.[0];
    const always =
      row?.type === 'BT_STAT' &&
      row.targetType === 'ME' &&
      row.createType === 'PASSIVE' &&
      row.conditionType === undefined &&
      row.turnDuration === -1;
    const known = RIFT_TIER_STATS[row?.stat ?? ''];
    if (always && RIFT_TIER_IGNORED.has(row.stat ?? '')) continue;
    if (!always || !known || row.applyingType !== known.applying || row.value === undefined)
      throw new Error(`boss-targets : buff de tier du Chaos Rift ${id} non prévu`);
    out[known.field] += row.value;
  }
  return out;
}

/** Effets tirés qu'aucun coup de héros ne lit : stats offensives, SPD et RES du boss,
 *  exécution et scellement de son Ultime enragé, jauge d'action. */
const RIFT_EFFECT_IGNORED = new Set([
  'ST_DMG_BOOST',
  'ST_SPEED',
  'ST_BUFF_RESIST',
  'ST_CRITICAL_RATE',
  'ST_PIERCE_POWER_RATE',
  'BT_KILL_UNDER_HP_RATE',
  'BT_SEALED_RESURRECTION',
  'BT_ACTION_GAUGE',
]);
const RIFT_EFFECTS: Record<string, { field: keyof RiftEffect; applying: string }> = {
  ST_HP: { field: 'hp', applying: 'OAT_RATE' },
  ST_ATK: { field: 'atk', applying: 'OAT_RATE' },
  ST_DMG_REDUCE_RATE: { field: 'dmgRed', applying: 'OAT_ADD' },
  BT_DMG_REDUCE_FINAL: { field: 'final', applying: 'OAT_RATE' },
};

/** Un effet tiré du Chaos Rift ; `undefined` = ne change pas un coup de héros. Jette
 *  sur un effet inconnu. */
export function riftEffectOf(id: string, row: DamageBuffLevel | undefined): RiftEffect | undefined {
  const isStat = row?.type === 'BT_STAT' || row?.type === 'BT_STAT_PREMIUM';
  const key = (isStat ? row.stat : row?.type) ?? '';
  if (RIFT_EFFECT_IGNORED.has(key)) return undefined;
  const known = RIFT_EFFECTS[key];
  if (
    !row ||
    !known ||
    row.value === undefined ||
    row.applyingType !== known.applying ||
    row.targetType !== 'ME' ||
    row.conditionType !== undefined
  )
    throw new Error(`boss-targets : effet tiré du Chaos Rift ${id} non prévu`);
  return { [known.field]: row.value };
}

/** Jette sur un boss du Chaos Rift que `tiers` et `effects` ne sauraient pas dire. */
export function checkRiftBoss(
  dungeon: string,
  tiers: BossTarget['tiers'],
  tierCount: number,
  premium: Parameters<typeof combatStatAt>[3],
): void {
  if (Object.keys(tiers).length !== tierCount)
    throw new Error(`boss-targets : Chaos Rift ${dungeon}, des tiers manquent`);
  // Les taux d'une stat s'additionnent : à côté d'un autre, `effects` ne multiplierait plus.
  if (premium?.hp?.rate || premium?.atk?.rate)
    throw new Error(`boss-targets : Chaos Rift ${dungeon}, taux de PV ou d'ATK non prévu`);
}

export function buildBossTargets(
  singularity: SingularityData,
  chaosRift: ChaosRiftFile,
): BossTargetsFile {
  const { dungeons, geas: geasPool } = buildEncounters();
  const { monsters } = buildMonsters();
  const glossary = buildEffectGlossary();
  const effectName = effectNamer(
    glossary,
    new Map(loadTable('ToolTipGroupTemplet').map((g) => [g.ID, splitCsv(g.ToolTipMember)])),
  );

  // Un boss = un donjon (une ligne par créneau de la rotation).
  const dungeonOf = new Map<string, string>();
  for (const b of singularity.groups.flatMap((g) => g.bosses))
    for (const id of b.monsters) {
      const known = dungeonOf.get(id);
      if (known !== undefined && known !== b.dungeon)
        throw new Error(`boss-targets : boss ${id} dans deux donjons (${known}, ${b.dungeon})`);
      dungeonOf.set(id, b.dungeon);
    }

  // Les autres modes : le boss de chaque combat, hors donjons retirés.
  const fights = Object.entries(dungeons).flatMap(([dungeon, ref]) =>
    !ref.retired && /^(world_boss|guild_raid_(main|sub)_boss|chaos_rift)$/.test(ref.mode)
      ? (ref.monsters ?? [])
          .filter((m) => m.role === 'boss')
          .map((spawn) => ({ dungeon, ref, spawn }))
      : [],
  );
  const geasOf = (dungeon: string): GeasBuffs[] =>
    guildRaidGeas(dungeons[dungeon], dungeons, geasPool) ?? [];

  const targets = buildDamageTargets(
    new Set([...dungeonOf.keys(), ...fights.map((f) => f.spawn.id)]),
  );
  const refs = new Set<string>([
    ...Object.values(targets.skills).flatMap((s) => s.levels.flatMap((l) => l.buffIds)),
    ...Object.values(targets.targets).flatMap((t) => t.rage?.breakBuffIds ?? []),
    ...Object.values(singularity.exBuffs ?? {}).map((x) => x.option),
    ...[...dungeonOf.values()].flatMap((d) =>
      (dungeons[d]?.ranks ?? []).flatMap((r) => r.options ?? []),
    ),
    ...fights.flatMap((f) => geasOf(f.dungeon).flatMap((g) => g.buffIds)),
    ...chaosRift.tiers.flatMap((t) => riftTierBuffs(chaosRift, t.tier) ?? []),
    ...chaosRift.bossBuffs.map((b) => b.buff),
  ]);
  const buffs = { ...damageBuffRows(refs), trust: [] };
  const project = (entries: BossPassiveEntry[]): ReturnType<typeof projectPassives> =>
    projectPassives(entries, effectName, (id) => buffs.buffs[id]?.[0]?.stackCount, buffs);
  /** Buffs permanents du kit et des options de rang (`buffs` du fichier). */
  const kitBuffs = (id: string, options: string[] = []): number =>
    permanentBuffs(
      [
        ...(targets.targets[id].skills ?? []).flatMap(
          (s) => targets.skills[s.id]?.levels.at(-1)?.buffIds ?? [],
        ),
        ...options,
      ],
      buffs.buffs,
    );
  /** Passifs du kit et du break ; signale ce que la forme ne sait pas dire. */
  const passivesOf = (id: string): Pick<BossTarget, 'passives' | 'uncounted'> => {
    const kit = staticBossPassives(id, targets, buffs);
    if (!kit) throw new Error(`boss-targets : boss ${id} sans kit`);
    const { passives, lost, uncounted } = project(kit.entries);
    const { entries } = addedBossPassives(
      targets.targets[id].rage?.breakBuffIds ?? [],
      undefined,
      buffs,
    );
    for (const e of entries) {
      const effect = effectOf(e);
      if (effect) passives.push({ id: e.buffId, ...effect, state: BROKEN });
    }
    // Jauge, DoT, vitesse, Chain et Dual Attack : hors du fichier, rien à signaler.
    const unresolved = kit.unresolved.filter(({ buffId }) => {
      const row = buffs.buffs[buffId]?.[0];
      // Plafond des dégâts reçus par tour (`InitTurnLimitDamage`, total du tour).
      if (
        row?.type === 'BT_LIMIT_DMG_TURN' &&
        row.applyingType === 'OAT_ADD' &&
        row.conditionType === 'TARGET_ELEMENT'
      ) {
        const cap = (row.value ?? 0).toLocaleString('en-US');
        uncounted.push({
          element: CHARACTER_ELEMENT_TYPE[row.conditionValue ?? 0],
          what: { en: `this hero's damage is capped at ${cap} per turn` },
        });
        return false;
      }
      return (
        !IGNORED_TYPES.test(row?.type ?? '') &&
        row?.stat !== 'ST_SPEED' &&
        !/^(SKT_(STRIKE|BACKUP)_[A-Z]+,?)+$/.test(row?.callerSkillType ?? '')
      );
    });
    for (const what of [...lost, ...unresolved.map((u) => `${u.buffId} : ${u.reason}`)])
      console.warn(`⚠ boss-targets : boss ${id}, passif absent du fichier : ${what}`);
    return { passives, ...(uncounted.length ? { uncounted } : {}) };
  };
  const immuneOf = (id: string): Pick<BossTarget, 'immune' | 'statImmune'> => {
    const { buffImmune, statBuffImmune } = targets.targets[id];
    return {
      ...(buffImmune?.length ? { immune: [...buffImmune] } : {}),
      ...(statBuffImmune?.length ? { statImmune: [...statBuffImmune] } : {}),
    };
  };

  const exBuffs: BossTargetsFile['modes']['dimensional-singularity']['exBuffs'] = {};
  for (const [id, x] of Object.entries(singularity.exBuffs ?? {})) {
    const [e] = addedBossPassives([], { exBuff: x.option }, buffs).entries;
    const effect = e && effectOf(e);
    const gate = e && gateOf(e, effectName);
    if (
      effect?.effect !== 'dmg' ||
      effect.value === undefined ||
      !gate ||
      (!gate.class && !gate.element)
    )
      throw new Error(`boss-targets : EX Buff ${id} (${x.option}) illisible`);
    exBuffs[id] = { value: effect.value, ...gate };
  }

  const bosses: Record<string, BossTarget> = {};
  for (const [id, dungeon] of [...dungeonOf].sort(([a], [b]) => Number(a) - Number(b))) {
    const monster = monsters[id];
    const ref = dungeons[dungeon];
    const spawn = ref?.monsters?.find((m) => m.id === id);
    if (!monster || !ref?.ranks || !spawn)
      throw new Error(`boss-targets : boss ${id} (donjon ${dungeon}) incomplet`);

    const contexts = expandRankContexts(
      { level: spawn.level, label: '', ...(ref.adv ? { adv: ref.adv } : {}) },
      ref.ranks,
      spawn.role,
    );
    const tiers: BossTarget['tiers'] = {};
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
      counted.add(kitBuffs(id, ctx.options));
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

    const enemies = enemiesOf(ref, spawn);
    if (counted.size !== 1)
      throw new Error(`boss-targets : boss ${id}, buffs permanents différents selon le rang`);
    const [count] = counted;
    bosses[id] = {
      element: `CET_${monster.element.toUpperCase()}`,
      enemies,
      ...(count ? { buffs: count } : {}),
      ...immuneOf(id),
      tiers,
      ...passivesOf(id),
    };
  }

  /** `rates` : taux (‰) que le combat ajoute à des stats du boss, par slug. */
  const statsOf = (
    id: string,
    ctx: SpawnContext,
    rates?: Record<string, number>,
  ): BossTargetTier => {
    const stat = (slug: string): number => {
      // Stat absente de la fiche : un passif peut encore la donner (`statPremium`).
      const range = monsters[id].stats[slug] ?? { min: 0, max: 0 };
      return combatStatAt(slug, range, ctx, monsters[id].statPremium, rates).combat;
    };
    return {
      hp: stat('hp'),
      atk: stat('atk'),
      eff: stat('buff_chance'),
      def: stat('def'),
      dmgRed: stat('dmg_reduce'),
    };
  };
  const common = ({ ref, spawn }: (typeof fights)[number]): Omit<BossTarget, 'tiers'> => {
    const count = kitBuffs(spawn.id);
    return {
      element: `CET_${monsters[spawn.id].element.toUpperCase()}`,
      enemies: enemiesOf(ref, spawn),
      ...(count ? { buffs: count } : {}),
      ...immuneOf(spawn.id),
      ...passivesOf(spawn.id),
    };
  };

  const worldBosses: Record<string, WorldBossTarget> = {};
  for (const fight of fights.filter((f) => f.ref.mode === 'world_boss')) {
    const { dungeon, ref, spawn } = fight;
    const place = /^world_boss:(\d+)$/.exec(ref.group ?? '')?.[1];
    const league = ref.difficulty?.name?.en;
    const name = monsters[spawn.id]?.name?.en;
    if (!place || !league || !name || worldBosses[spawn.id])
      throw new Error(`boss-targets : World Boss ${spawn.id} (donjon ${dungeon}) illisible`);
    const tiers: BossTarget['tiers'] = {};
    for (const ctx of expandRankContexts(
      { level: spawn.level, label: '', ...(ref.adv ? { adv: ref.adv } : {}) },
      ranksOfMonster(ref, spawn.id),
      spawn.role,
    )) {
      if (!ctx.rank || !ctx.bar || ctx.options?.length)
        throw new Error(`boss-targets : World Boss ${spawn.id}, rang ${ctx.rank} non prévu`);
      // `WorldBossMaxHP` = la colonne du rang, largeur de la tranche moins un.
      tiers[ctx.rank] = statsOf(spawn.id, { ...ctx, bossHp: ctx.bar - 1 });
    }
    const { passives, ...rest } = common(fight);
    worldBosses[spawn.id] = {
      place,
      name,
      league,
      phase: spawn.wave ?? 1,
      ...rest,
      tiers,
      passives,
    };
  }

  const raidTitle = guildRaidTitles();
  const raids: Record<string, GuildRaidTarget> = {};
  for (const fight of fights.filter((f) => f.ref.mode.startsWith('guild_raid_'))) {
    const { dungeon, ref, spawn } = fight;
    const key = /(SEASON\d+_(?:MAIN|SUB\d+))$/.exec(ref.group ?? '')?.[1];
    const stage = /^stage_(\d+)$/.exec(ref.difficulty?.key ?? '')?.[1];
    const place = raidTitle.get(dungeon);
    const name = monsters[spawn.id]?.name?.en;
    if (!key || !stage || !place || !name || !ref.bossHp || ref.ranks)
      throw new Error(`boss-targets : Guild Raid ${spawn.id} (donjon ${dungeon}) illisible`);
    const { passives, ...rest } = common(fight);
    const boss: GuildRaidTarget = {
      place,
      name,
      role: ref.mode === 'guild_raid_main_boss' ? 'main' : 'sub',
      ...rest,
      tiers: {},
      passives,
    };
    // Un boss par stage dans les tables, un seul ici : tout le reste doit coïncider.
    const known = raids[key];
    if (known && JSON.stringify({ ...known, tiers: {}, geas: undefined }) !== JSON.stringify(boss))
      throw new Error(`boss-targets : ${key}, le stage ${stage} diffère des précédents`);
    const target = (raids[key] ??= boss);
    if (target.tiers[stage]) throw new Error(`boss-targets : ${key}, deux stages ${stage}`);
    target.tiers[stage] = statsOf(spawn.id, {
      level: spawn.level,
      ...(ref.adv ? { adv: ref.adv } : {}),
      bossHp: ref.bossHp,
    });
    if (known) continue;
    const geas = geasOf(dungeon).flatMap((g) => {
      const { passives: changed, lost } = project(geasEntries(g, buffs));
      for (const what of lost)
        console.warn(`⚠ boss-targets : ${key}, geas ${g.id} absent du fichier : ${what}`);
      const desc = geasPool[g.id].desc.en.replace(/\\n/g, '\n');
      return changed.length ? [{ id: g.id, desc: { en: desc }, passives: changed }] : [];
    });
    if (geas.length) target.geas = geas;
  }

  const riftEffects: Record<string, RiftEffect> = {};
  for (const { id, buff } of chaosRift.bossBuffs) {
    const effect = riftEffectOf(id, buffs.buffs[buff]?.[0]);
    if (effect) riftEffects[id] = effect;
  }
  const rifts: Record<string, BossTarget> = {};
  for (const fight of fights.filter((f) => f.ref.mode === 'chaos_rift')) {
    const { dungeon, ref, spawn } = fight;
    // Boss seul de son donjon, et donjon que le Rift propose.
    if (rifts[dungeon] || !chaosRift.dungeons[dungeon])
      throw new Error(`boss-targets : Chaos Rift ${spawn.id} (donjon ${dungeon}) illisible`);
    const tiers: BossTarget['tiers'] = {};
    for (const ctx of expandRankContexts(
      { level: spawn.level, label: '', ...(ref.adv ? { adv: ref.adv } : {}) },
      ref.ranks,
      spawn.role,
    )) {
      const buffIds = riftTierBuffs(chaosRift, ctx.stage);
      if (!ctx.stage || !buffIds || ctx.damage || ctx.options?.length || tiers[ctx.stage])
        throw new Error(`boss-targets : Chaos Rift ${dungeon}, tier ${ctx.stage} non prévu`);
      const bonus = riftTierBonus(buffIds, buffs.buffs);
      const stats = statsOf(spawn.id, ctx, { buff_chance: bonus.eff });
      tiers[ctx.stage] = { ...stats, dmgRed: stats.dmgRed + bonus.dmgRed };
    }
    checkRiftBoss(dungeon, tiers, chaosRift.tiers.length, monsters[spawn.id].statPremium);
    const { passives, ...rest } = common(fight);
    rifts[dungeon] = { ...rest, tiers, passives };
  }

  for (const boss of [worldBosses, raids, rifts, bosses].flatMap((b): BossTarget[] =>
    Object.values(b),
  )) {
    const geas = (boss as GuildRaidTarget).geas ?? [];
    const once = defDownOnceOf([...boss.passives, ...geas.flatMap((g) => g.passives)], buffs.buffs);
    if (once.length) boss.defDownOnce = once;
  }

  return {
    modes: {
      'world-boss': { bosses: worldBosses },
      'guild-raid': { bosses: raids },
      'chaos-rift': { effects: riftEffects, bosses: rifts },
      'dimensional-singularity': { exBuffs, bosses },
    },
  };
}
