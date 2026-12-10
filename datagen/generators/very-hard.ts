/**
 * Générateur — STORY VERY HARD, Regional Resonance (patch 1.4.23). Sortie :
 * `very-hard.json`.
 *
 * `CDungeonScene.CreateAreaBuff` (dump 1.4.23) : à l'entrée en combat, un
 * ennemi dont le type est `CT_BOSS_MONSTER` ou `CT_AREA_BOSS_MONSTER` reçoit les
 * buffs du groupe `AreaTemplet.AreaBuffGroupID` de la zone du donjon
 * (`DungeonTemplet.AreaID` → `AreaBuffTemplet` par `AreaBuffGroupID`). Les boss
 * `CT_NAMED_MONSTER` (role `boss` dans `encounters.json`) n'en reçoivent PAS :
 * `buffed` liste par stage les monstres qui les reçoivent.
 *
 * Seules les zones `AGT_VERY_HARD` portent un groupe en 1.4.23 (1301 à 1310).
 * Les textes « Resonance » par élément ou par classe
 * (`SYS_VERY_HARD_AREA_BUFF_DMG_UP_FIRE`…) ne sont cités par aucune table ni par
 * le code du client : ils ne sortent pas.
 */
import type { LangDict } from '../lib/lang';
import { loadBuffIndex } from '../lib/buff';
import { contentBuffOf, type ContentBuff } from '../lib/content-buffs';
import { groupBy, indexBy, loadTable, num, splitCsv } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';

/** Types de monstre qui reçoivent la Regional Resonance (`CreateAreaBuff`). */
export const AREA_BUFF_TARGETS = ['CT_BOSS_MONSTER', 'CT_AREA_BOSS_MONSTER'] as const;

export interface VeryHardStage {
  /** Donjon (clé d'`encounters.json`). */
  dungeon: string;
  /** Coût en Stamina (`RequireValue` d'un `TICKET_STAMINA`). */
  stamina?: number;
  /** Monstres du stage qui reçoivent la Regional Resonance. */
  buffed: string[];
}

export interface VeryHardArea {
  name: LangDict;
  /** Épisode (`AreaTemplet.EpisodeNum`), ordre d'affichage. */
  episode: number;
  /** `AreaBuffGroupID`. */
  buffGroup: string;
  /** Buffs de la zone (clé de `buffs`) et leur texte du jeu. */
  buffs: { buff: string; desc: LangDict }[];
  stages: VeryHardStage[];
}

export interface VeryHardFile {
  /** « Regional Resonance » (`SYS_VERY_HARD_BOSS_BUFF_TITLE_02`). */
  title: LangDict;
  desc: LangDict;
  targets: string[];
  areas: Record<string, VeryHardArea>;
  buffs: Record<string, ContentBuff>;
}

const byNum = (a: string, b: string): number => num(a) - num(b);

export function buildVeryHard(): VeryHardFile {
  const tsys = loadTextIndex('TextSystem');
  const text = (key: string | undefined): LangDict => {
    const t = resolveText(tsys, key);
    if (!t.en) throw new Error(`very-hard : texte ${key} absent de TextSystem`);
    return t;
  };
  const buffIndex = loadBuffIndex();
  const buffs: Record<string, ContentBuff> = {};
  const areaBuffs = groupBy(loadTable('AreaBuffTemplet'), 'AreaBuffGroupID');
  const monsterById = indexBy(loadTable('MonsterTemplet'));
  const spawnsByGroup = groupBy(loadTable('DungeonSpawnTemplet'), 'GroupID');
  const dungeonsByArea = groupBy(loadTable('DungeonTemplet'), 'AreaID');
  const targets = new Set<string>(AREA_BUFF_TARGETS);

  /** Monstres des groupes de spawn d'un donjon (`GroupID` → ID0..ID3, CSV possibles). */
  const monstersOf = (d: Record<string, string | undefined>): string[] => {
    const ids: string[] = [];
    for (const pos of ['SpawnID_Pos0', 'SpawnID_Pos1', 'SpawnID_Pos2'])
      for (const gid of splitCsv(d[pos])) {
        for (const s of spawnsByGroup.get(gid) ?? [])
          for (const i of [0, 1, 2, 3])
            for (const m of splitCsv(s[`ID${i}`])) if (m !== '0') ids.push(m);
      }
    return ids;
  };

  const areas: Record<string, VeryHardArea> = {};
  for (const a of loadTable('AreaTemplet').sort((x, y) => byNum(x.ID, y.ID))) {
    const group = a.AreaBuffGroupID;
    if (!group || group === '0') continue;
    const rows = (areaBuffs.get(group) ?? []).sort((x, y) => byNum(x.ID, y.ID));
    if (!rows.length) throw new Error(`very-hard : groupe ${group} de la zone ${a.ID} vide`);
    const stages: VeryHardStage[] = [];
    for (const d of (dungeonsByArea.get(a.ID) ?? []).sort((x, y) => byNum(x.ID, y.ID))) {
      const buffed = [
        ...new Set(monstersOf(d).filter((m) => targets.has(monsterById.get(m)?.Type ?? ''))),
      ].sort(byNum);
      const stage: VeryHardStage = { dungeon: d.ID, buffed };
      if (d.RequireTicket === 'TICKET_STAMINA' && num(d.RequireValue))
        stage.stamina = num(d.RequireValue);
      stages.push(stage);
    }
    if (!stages.length) throw new Error(`very-hard : zone ${a.ID} sans donjon`);
    areas[a.ID] = {
      name: resolveText(tsys, a.NameID),
      episode: num(a.EpisodeNum),
      buffGroup: group,
      buffs: rows.map((r) => {
        const id = r.BuffID ?? '';
        buffs[id] ??= contentBuffOf(id, buffIndex.get(id));
        return { buff: id, desc: text(r.BuffDescID) };
      }),
      stages,
    };
  }

  const sortedBuffs: Record<string, ContentBuff> = {};
  for (const k of Object.keys(buffs).sort()) sortedBuffs[k] = buffs[k];
  return {
    title: text('SYS_VERY_HARD_BOSS_BUFF_TITLE_02'),
    desc: text('SYS_VERY_HARD_BOSS_BUFF_TITLE_02_DESC'),
    targets: [...AREA_BUFF_TARGETS],
    areas,
    buffs: sortedBuffs,
  };
}
