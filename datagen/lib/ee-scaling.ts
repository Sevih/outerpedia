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
import { indexBy, splitCsv, type Row } from './tables';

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

const SELF_STAT_TYPES = new Set(['BT_DMG_OWNER_STAT', 'BT_DMG_CASTER_STAT']);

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
    throw new Error(`ee-scaling : CallerSkillType ${caller} ne sert qu'une partie des bursts`);
  const served = new Set(callers.map((c) => SKILL_OF_CALLER[c]));
  const skills = ALL_SKILLS.filter((s) => served.has(s));
  return skills.length === ALL_SKILLS.length ? undefined : skills;
}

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
