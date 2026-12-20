/**
 * Générateur — BONUS +15 d'une pièce éveillée par la Singularity, l'option
 * tirée au dernier palier (arme et accessoire : groupe 30000, les quatre
 * autres pièces : 31000). Sortie : `equipment/singularity-options.json`, même
 * modèle que `chaos-module.json`.
 *
 * Jointures constatées sur les tables (20/12/2026, ressources 1.11.802) :
 *   - `SingularityEquipEnchantTemplet.AddSpecialOptionGroupID` (par type de
 *     pièce, lu par `damage/equipment.ts` › `singularity`) →
 *     `ItemSpecialOptionTemplet` par `GroupID` ; une ligne = un effet à une
 *     valeur, `Rate` = poids de tirage, `BuffID` = un vrai buff de combat
 *     (`damage/buffs.json`), textes `NameID` / `DescID` dans TextSkill ;
 *   - pas de colonne de rang : la lettre affichée (C, B, A, S, S+) ouvre le
 *     texte lui-même. `grade` la porte, `desc` reste le texte du jeu, lettre
 *     comprise.
 *
 * `solver/singularity-options.json` porte les mêmes lignes pour gear-solver
 * (contrat à part, en anglais seulement).
 */
import { loadTable, num, splitCsv, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import type { LangDict } from '../lib/lang';

/** Un effet à une valeur (une ligne d'`ItemSpecialOptionTemplet`). */
export interface SingularityOption {
  id: string;
  /** Clé de l'effet (`DescID` sans la valeur), commune à ses rangs. */
  effect: string;
  /** Rang affiché par le jeu. */
  grade: 'C' | 'B' | 'A' | 'S' | 'S+';
  /** Poids de tirage dans le groupe (`Rate`). */
  weight: number;
  /** Réf `damage/buffs.json`. */
  buffId: string;
  name: LangDict;
  /** Texte du jeu, lettre de rang comprise. */
  desc: LangDict;
}

export interface SingularityOptionsFile {
  groups: Record<string, SingularityOption[]>;
}

/** Groupes de l'option +15, dans l'ordre des tables. */
export function singularityOptionGroups(): Set<string> {
  return new Set(
    loadTable('SingularityEquipEnchantTemplet')
      .flatMap((r) => splitCsv(r.AddSpecialOptionGroupID))
      .filter((g) => g !== '0'),
  );
}

/** Lettre de rang qui ouvre le texte (« <color=…>S+</color> DMG… »). */
export function singularityOptionGradeOf(row: Row, descEn: string): SingularityOption['grade'] {
  const grade = /^<color=#[0-9a-f]{6}>(C|B|A|S\+?)<\/color>/i.exec(descEn)?.[1];
  if (!grade) throw new Error(`singularity-options : option ${row.ID} sans rang (« ${descEn} »)`);
  return grade as SingularityOption['grade'];
}

export function buildSingularityOptions(): SingularityOptionsFile {
  const textSkill = loadTextIndex('TextSkill');
  const wanted = singularityOptionGroups();
  const groups: Record<string, SingularityOption[]> = {};
  for (const s of loadTable('ItemSpecialOptionTemplet')) {
    if (!wanted.has(s.GroupID ?? '')) continue;
    if (s.OptionType !== 'IOT_BUFF' || !s.BuffID)
      throw new Error(`singularity-options : ligne ${s.ID} sans buff (type ${s.OptionType})`);
    const desc = resolveText(textSkill, s.DescID);
    (groups[s.GroupID ?? ''] ??= []).push({
      id: s.ID,
      effect: (s.DescID ?? '').replace(/_\d+$/, ''),
      grade: singularityOptionGradeOf(s, desc.en),
      weight: num(s.Rate),
      buffId: s.BuffID,
      name: resolveText(textSkill, s.NameID),
      desc,
    });
  }
  for (const g of wanted)
    if (!groups[g]) throw new Error(`singularity-options : groupe ${g} absent`);
  for (const g of Object.values(groups)) g.sort((a, b) => num(a.id) - num(b.id));
  return { groups };
}
