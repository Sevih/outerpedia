/**
 * Générateur des COMPÉTENCES DE MONSTRES (MonsterSkillTemplet + …LevelTemplet).
 *
 * MÊME CONTRAT de sortie que les skills persos (`Skill` de ./skills) : desc
 * TEMPLATE aux placeholders `[Buff_C/V/T_<id>]` (mêmes buffs, même BuffTemplet),
 * `vars` scalantes par niveau, réfs glossaire (`BuffToolTip`), effets structurés
 * via le classifier — le front réutilise le rendu tel quel.
 *
 * Catalogue SÉPARÉ (`monster-skills.json`) : les espaces d'ids monstre/perso
 * sont disjoints aujourd'hui mais rien ne le garantit côté jeu.
 *
 * Colonnes purement moteur IGNORÉES (IA/animation, pas de la donnée
 * d'affichage) : TriggerName, FocusType, Approach*, UseJiggleBone, AIType.
 * Pas de RequireAP/GainAP/GainCP côté monstre (pas de jauge joueur), ni
 * d'upgrades de niveau (les lignes de niveau n'ont pas de DescID).
 */
import { loadBuffGroups, loadBuffIndex } from '../lib/buff';
import { loadTextIndex } from '../lib/text';
import type { LangDict } from '../lib/lang';
import { groupBy, loadTable, num, splitCsv, type Row } from '../lib/tables';
import { buildEncounters } from './encounters';
import { assembleSkill, type Skill, type SkillData } from './skills';

/** Entrée de `monster-skills.json` : le contrat `Skill`, plus la marque d'archive. */
export interface MonsterSkill extends Skill {
  /** Posé par la rétention de promote, entité retirée du jeu. */
  retired?: boolean;
}

/** Slots qu'un ennemi joue vraiment (ni chaîne, ni burst, ni transcendance). */
const PLAYED_BY_MONSTER = new Set(['SKT_FIRST', 'SKT_SECOND', 'SKT_ULTIMATE', 'SKT_CLASS_PASSIVE']);

/** Ids cités par un texte alors que la table ne connaît que leur suite (même durée des deux côtés). */
const BUFF_ALIASES: Record<string, string> = { '2000017_2_1': '2000017_2_1_1' };

/** Répare les placeholders que le jeu écrit de travers : crochet oublié, id disparu. PUR. */
export function repairPlaceholders(text: string): string {
  return text
    .replace(/\[(Buff_[CVT]_\w+)(?![\w\]])/gi, '[$1]')
    .replace(/\[(Buff_[CVT]_)(\w+)\]/gi, (all, head: string, id: string) =>
      BUFF_ALIASES[id] ? `[${head}${BUFF_ALIASES[id]}]` : all,
    );
}

/**
 * Une langue demande une donnée que le buff n'a pas (la durée d'un effet
 * instantané) alors que l'anglais en demande une autre pour le même buff : suit
 * l'anglais. PUR.
 */
export function alignPlaceholders(
  text: string,
  en: string,
  vars: Record<string, { c?: string; v?: string; t?: string }>,
): string {
  return text.replace(/\[(Buff_)([CVT])_(\w+)\]/gi, (all, head: string, kind: string, id) => {
    const known = vars[id as string];
    if (!known || known[kind.toLowerCase() as 'c' | 'v' | 't'] !== undefined) return all;
    const other = new RegExp(`\\[Buff_([CVT])_${id}\\]`, 'i').exec(en)?.[1];
    return other && known[other.toLowerCase() as 'c' | 'v' | 't'] !== undefined
      ? `[${head}${other}_${id}]`
      : all;
  });
}

const mapDict = (d: LangDict, f: (text: string) => string): LangDict =>
  Object.fromEntries(Object.entries(d).map(([lang, text]) => [lang, f(text)])) as LangDict;

export function buildMonsterSkills(): SkillData {
  const buffs = loadBuffIndex();
  const groups = loadBuffGroups();
  const tskill = loadTextIndex('TextSkill');
  const tskillOf = (s: Row): [string, LangDict][] =>
    [s.NameID, ...splitCsv(s.DescID ?? '')].flatMap((key) => {
      const text = key ? tskill.get(key) : undefined;
      return text ? [[key, mapDict(text, repairPlaceholders)]] : [];
    });
  const skillRows = loadTable('MonsterSkillTemplet');
  const levelsBySkill = groupBy(loadTable('MonsterSkillLevelTemplet'), 'SkillID');

  // SKILLS DE PERSO portés par un ennemi rencontré (Faenan, Rico, Lyla) : le jeu
  // fusionne les deux tables et joue un monstre au niveau 1, seul niveau émis.
  // Les attaques de chaîne et de burst, qu'un ennemi ne joue pas, restent dehors.
  const own = new Set(skillRows.map((r) => r.ID));
  const spawned = buildEncounters().monsters;
  const cited = new Set(
    loadTable('MonsterTemplet')
      .filter((m) => spawned[m.ID]?.spawns.length)
      .flatMap((m) => Object.keys(m).flatMap((k) => (/^Skill_\d+$/.test(k) ? [m[k]] : []))),
  );
  const borrowed = loadTable('CharacterSkillTemplet').filter(
    (r) =>
      cited.has(r.ID) &&
      !own.has(r.ID) &&
      PLAYED_BY_MONSTER.has(r.SkillType ?? '') &&
      tskill.has(r.NameID ?? ''),
  );
  const borrowedIds = new Set(borrowed.map((r) => r.ID));
  for (const [id, rows] of groupBy(
    loadTable('CharacterSkillLevelTemplet').filter(
      (l) => borrowedIds.has(l.SkillID) && num(l.SkillLevel) <= 1,
    ),
    'SkillID',
  ))
    levelsBySkill.set(id, rows);

  const skills: Record<string, Skill> = {};

  for (const s of [...skillRows, ...borrowed]) {
    const id = s.ID;
    if (!id) continue;
    // Cœur d'assemblage partagé avec les skills persos (cf. `assembleSkill`) ;
    // options par défaut = pas de GainAP/GainCP ni de DescID de niveau côté
    // monstre. Pas non plus de RequireAP, de buffs de chaîne par convention ni
    // de buffs « ambiants » PriorityGroup — spécificités persos.
    const texts = new Map(tskillOf(s));
    const { skill, shapes } = assembleSkill(s, levelsBySkill.get(id) ?? [], buffs, groups, texts);
    const vars = skill.levels[0]?.vars;
    if (skill.desc && vars) {
      const en = skill.desc.en;
      skill.desc = mapDict(skill.desc, (text) => alignPlaceholders(text, en, vars));
    }
    if (shapes.length) skill.effects = shapes;
    skills[id] = skill;
  }

  return { skills };
}
