/**
 * Primitive #kit-scaling — QUELLES STATS PILOTENT LES DÉGÂTS du kit d'un perso.
 *
 * UNE règle, deux consommateurs : `generators/damage-scaling.ts` (les champs de
 * saisie du damage calculator) et `generators/solver.ts` (`dmgStat`/`dmgSec` de
 * gear-solver). Ils portaient chacun la leur et divergeaient sur quatre persos
 * (audit G11) ; la règle ci-dessous est celle que les tables confirment, perso
 * par perso (docs/DONE.md, 2026-10-03).
 *
 * Deux faits du binaire (docs/specs/damage-formula.md) :
 *   - `BT_SWAP_STAT_ATTACK` (§ 10.1) : une autre stat remplace l'ATK ;
 *   - `BT_DMG_OWNER_STAT` (§ 9.1) : bonus de dégâts = stat de l'attaquant ×
 *     Value ‰ (cap 100 % PAR BUFF) ; `BT_DMG_CASTER_STAT` posé sur soi est la
 *     même chose.
 *
 * Ce qui compte :
 *   - les colonnes du kit PRINCIPAL — S1/S2/S3, Skill_8 (transcendance : le
 *     eff-scaling de Nella vit dans les buffs partagés `trancendent_8_owner_*`),
 *     Skill_22 (passif de classe : les swaps de Domine/Skadi/Anarky) et
 *     Skill_23 (core : Epsilon). PAS les skills de SOUTIEN (Skill_9/10) : leurs
 *     buffs propres portent `CallerSkillType = SKT_BACKUP_*`, ils ne pèsent que
 *     sur l'attaque de soutien, qu'aucun des deux consommateurs ne calcule
 *     (Leo `_backup_1_1` DEF, Sterope HP, Tamara SPD). Les bursts
 *     (Skill_19..21) ne portent que des buffs déjà vus en S1/S2/S3 ;
 *   - les buffs que le perso se pose à LUI-MÊME (`TargetType = ME`). Le seul
 *     autre cas du roster est un compteur, pas une stat : Kuro `2000079_2_8`
 *     (MY_TEAM) lit `ST_GET_GOLD_RATE`, que `2000079_2_9` incrémente par stack
 *     — le « +10 % de dégâts, 3 stacks max » de sa description ;
 *   - les groupes `BT_GROUP` sont expansés : leurs enfants sont les buffs
 *     réellement posés (aucun cas sur le roster à ce jour) ;
 *   - la base ET ses FORMES de combat (`lib/character-forms.ts`) : le jeu
 *     remplace le perso par sa forme, dont le kit se lit avec les mêmes
 *     colonnes et les mêmes filtres — union des résultats. Demiurge Saeran
 *     2000129 ne pose son `BT_DMG_OWNER_STAT` VIT que sous sa forme 2000130.
 *
 * Sortie en enums moteur BRUTS (`ST_*`) : chaque consommateur projette dans
 * son vocabulaire (slugs du wiki, clés de gear-solver).
 */
import { expandBuffIds, loadBuffGroups, loadBuffIndex, type BuffGroup } from './buff';
import { loadFormsByBase } from './character-forms';
import { groupBy, loadTable, splitCsv, type Row } from './tables';

/** Compétence servie par un buff, au vocabulaire de `bestSkill` du solver. */
export type ScalingSkill = 'S1' | 'S2' | 'S3' | 'burst';

const ALL_SKILLS: ScalingSkill[] = ['S1', 'S2', 'S3', 'burst'];

const SKILL_OF_CALLER: Record<string, ScalingSkill> = {
  SKT_FIRST: 'S1',
  SKT_SECOND: 'S2',
  SKT_ULTIMATE: 'S3',
  SKT_BURST_1: 'burst',
  SKT_BURST_2: 'burst',
  SKT_BURST_3: 'burst',
};

const BURST_CALLERS = ['SKT_BURST_1', 'SKT_BURST_2', 'SKT_BURST_3'];

/** Taux de dégâts = stat du PORTEUR quand la cible est ME (il est alors aussi
 *  le caster) — formule § 9.1. */
export const SELF_STAT_TYPES = new Set(['BT_DMG_OWNER_STAT', 'BT_DMG_CASTER_STAT']);

/**
 * Compétences d'un `CallerSkillType` (CSV) : `undefined` = toutes, `[]` =
 * aucune du kit principal (soutien, chaîne). Les trois états burst vont
 * ensemble : un buff qui n'en servirait qu'une partie jette, le contrat ne
 * sait pas le dire.
 */
export function skillsOfCaller(caller: string | undefined): ScalingSkill[] | undefined {
  const callers = splitCsv(caller);
  if (!callers.length || callers.includes('SKT_ALL')) return undefined;
  const bursts = BURST_CALLERS.filter((c) => callers.includes(c)).length;
  if (bursts && bursts < BURST_CALLERS.length)
    throw new Error(`kit-scaling : CallerSkillType ${caller} ne sert qu'une partie des bursts`);
  const served = new Set(callers.map((c) => SKILL_OF_CALLER[c]));
  const skills = ALL_SKILLS.filter((s) => served.has(s));
  return skills.length === ALL_SKILLS.length ? undefined : skills;
}

/** Colonnes `CharacterTemplet` du kit principal (cf. en-tête). */
export const KIT_SCALING_SKILL_COLS = [
  'Skill_1',
  'Skill_2',
  'Skill_3',
  'Skill_8',
  'Skill_22',
  'Skill_23',
];

/** Index des tables que la règle lit — chargés une fois par générateur. */
export interface KitScalingTables {
  /** `CharacterSkillLevelTemplet` par `SkillID`. */
  levelsBySkill: Map<string, Row[]>;
  /** `BuffTemplet` par `BuffID` (une ligne par niveau). */
  buffs: Map<string, Row[]>;
  groups: Map<string, BuffGroup>;
  /** Id de base → lignes `CharacterTemplet` de ses formes de combat. */
  formsByBase: Map<string, Row[]>;
}

export function loadKitScalingTables(): KitScalingTables {
  return {
    levelsBySkill: groupBy(loadTable('CharacterSkillLevelTemplet'), 'SkillID'),
    buffs: loadBuffIndex(),
    groups: loadBuffGroups(),
    formsByBase: loadFormsByBase(),
  };
}

/** La ligne d'un perso puis celles de ses formes de combat — le kit qu'il joue. */
export function kitRows(c: Row, tables: Pick<KitScalingTables, 'formsByBase'>): Row[] {
  return [c, ...(tables.formsByBase.get(c.ID) ?? [])];
}

export interface KitBonus {
  stat: string;
  /** Value / 1000, au plus haut niveau du BUFF. */
  ratio: number;
  /** Compétences servies (absent = toutes). */
  skills?: ScalingSkill[];
  /** Le skill `col` ne pose ce buff qu'à partir de ce niveau (absent = toujours). */
  from?: { col: string; level: number };
}

export interface KitScaling {
  /** `ST_*` qui remplace l'ATK dans CalcDamage (absent = ATK). */
  attackStat?: string;
  /** Stats converties en bonus de dégâts, UNE entrée par buff : le client
   *  plafonne chacun à 1000 ‰, et deux buffs d'une même stat peuvent agir
   *  ensemble (Nella) ou sur des compétences différentes (Snow). */
  bonus: KitBonus[];
}

/** Faits de scaling du kit principal d'UN perso (ligne de base + ses formes). */
export function kitScaling(c: Row, tables: KitScalingTables): KitScaling {
  const { levelsBySkill, buffs, groups } = tables;
  let attackStat: string | undefined;
  let bonus: KitBonus[] = [];

  for (const row of kitRows(c, tables)) {
    const found = new Map<string, KitBonus>();
    for (const col of KIT_SCALING_SKILL_COLS) {
      const sid = row[col];
      if (!sid) continue;
      const levels = levelsBySkill.get(sid) ?? [];
      const first = Math.min(...levels.map((l) => Number(l.SkillLevel)));
      const since = new Map<string, number>();
      for (const lvl of levels)
        for (const { id } of expandBuffIds(splitCsv(lvl.BuffID), buffs, groups, 1))
          since.set(id, Math.min(since.get(id) ?? Infinity, Number(lvl.SkillLevel)));
      for (const [id, level] of since) {
        // Tous les niveaux du buff : le type et la stat n'en dépendent pas,
        // la magnitude si (on garde la plus haute).
        for (const b of buffs.get(id) ?? []) {
          if (b.TargetType !== 'ME' || !b.StatType || b.StatType === 'ST_NONE') continue;
          if (b.Type === 'BT_SWAP_STAT_ATTACK') attackStat = b.StatType;
          else if (SELF_STAT_TYPES.has(b.Type)) {
            const ratio = Number(b.Value) / 1000;
            const skills = skillsOfCaller(b.CallerSkillType);
            if (!(ratio > 0) || (skills && !skills.length)) continue;
            if (ratio <= (found.get(id)?.ratio ?? 0)) continue;
            found.set(id, {
              stat: b.StatType,
              ratio,
              ...(skills ? { skills } : {}),
              ...(level > first ? { from: { col, level } } : {}),
            });
          }
        }
      }
    }
    bonus = mergeForm(bonus, [...found.values()]);
  }

  return { ...(attackStat ? { attackStat } : {}), bonus };
}

/**
 * Une forme REMPLACE le perso : ses buffs et ceux de la base n'agissent jamais
 * ensemble. Pour une stat que les deux portent, on garde donc les entrées d'un
 * seul côté, celui du plus haut ratio.
 */
function mergeForm(base: KitBonus[], form: KitBonus[]): KitBonus[] {
  const top = (list: KitBonus[], stat: string): number =>
    Math.max(0, ...list.filter((b) => b.stat === stat).map((b) => b.ratio));
  return [
    ...base.filter((b) => top(base, b.stat) >= top(form, b.stat)),
    ...form.filter((b) => top(form, b.stat) > top(base, b.stat)),
  ];
}
