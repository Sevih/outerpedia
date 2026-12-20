/**
 * Primitive #ee-scaling — STATS DU PORTEUR QUE SON EE CONVERTIT EN DÉGÂTS.
 *
 * Le pendant de `kit-scaling.ts` pour l'équipement exclusif : le kit ne voit
 * pas ces buffs, qui vivent dans les options uniques de l'EE
 * (`ItemTemplet.UniqueOptionID` → `ItemSpecialOptionTemplet` → `BuffTemplet`).
 * Le bonus n'existe que si l'EE est PORTÉ, d'où une liste à part, avec le
 * niveau d'EE requis et les compétences servies.
 *
 * Ce qui compte (docs/specs/damage-formula.md § 9.1) :
 *   - `BT_DMG_OWNER_STAT` : stat du porteur du buff ;
 *   - `BT_DMG_CASTER_STAT` : stat de celui qui l'a posé — le même perso quand
 *     la cible est ME (Fatal, `BID_CEQUIP_2000078`) ;
 *   - `TargetType = ME` seulement ; `BT_DMG_TARGET_STAT` lit la CIBLE, pas une
 *     stat de la fiche (l'autre moitié de l'EE de Fatal, Rin…) : écarté.
 *
 * UNE entrée par buff, jamais de somme ni de maximum : le client plafonne
 * chaque buff à 1000 ‰ séparément. Les anciens buffs (`*_old`) ne sont pas
 * référencés par les options : lire depuis l'ITEM les écarte d'office.
 */
import { expandBuffIds, type BuffGroup } from './buff';
import { SELF_STAT_TYPES, skillsOfCaller, type ScalingSkill } from './kit-scaling';
import { indexBy, splitCsv, type Row } from './tables';

export interface EeScaling {
  /** `ST_*` du porteur. */
  stat: string;
  /** Value / 1000. */
  ratio: number;
  /** Niveau d'EE requis, comme `ee-passives.json` : 1 = dès +0, 10 = à +10. */
  levelThreshold: number;
  /** Compétences servies (absent = toutes). */
  skills?: ScalingSkill[];
}

export interface EeScalingTables {
  items: Row[];
  /** `ItemSpecialOptionTemplet`. */
  options: Row[];
  /** `BuffTemplet` par `BuffID` (une ligne par niveau). */
  buffs: Map<string, Row[]>;
  groups: Map<string, BuffGroup>;
}

/** Id de perso (`CharacterLimit` de l'EE) → scalings portés par son EE. */
export function eeScalings(t: EeScalingTables): Map<string, EeScaling[]> {
  const optionById = indexBy(t.options);
  const out = new Map<string, EeScaling[]>();
  for (const it of t.items) {
    if (it.ItemSubType !== 'ITS_EQUIP_EXCLUSIVE' || !it.CharacterLimit) continue;
    const found: EeScaling[] = [];
    for (const optionId of splitCsv(it.UniqueOptionID)) {
      const option = optionById.get(optionId);
      if (option?.OptionType !== 'IOT_BUFF') continue;
      for (const { id } of expandBuffIds(splitCsv(option.BuffID), t.buffs, t.groups, 1)) {
        const rows = (t.buffs.get(id) ?? []).filter(
          (b) => b.TargetType === 'ME' && SELF_STAT_TYPES.has(b.Type) && Number(b.Value) > 0,
        );
        if (!rows.length) continue;
        // Un buff à plusieurs niveaux demanderait de savoir lequel l'EE pose.
        if (rows.length > 1)
          throw new Error(`ee-scaling : ${id} (EE ${it.ID}) a ${rows.length} niveaux`);
        const [b] = rows;
        const skills = skillsOfCaller(b.CallerSkillType);
        if (skills && !skills.length) continue;
        found.push({
          stat: b.StatType,
          ratio: Number(b.Value) / 1000,
          levelThreshold: Number(option.Level) || 1,
          ...(skills ? { skills } : {}),
        });
      }
    }
    if (found.length) out.set(it.CharacterLimit, [...(out.get(it.CharacterLimit) ?? []), ...found]);
  }
  return out;
}
