/** ENCOUNTERS, dictionnaires annexes : passifs de palier, geas, quirks de boss. */
import type { LangDict } from '../lib/lang';
import { loadBuffIndex, skillBuffVars } from '../lib/buff';
import { slugEnum } from '../lib/enums';
import { fillSkillPlaceholders, unsignedValueIds } from '../lib/placeholders';
import { statSlug } from '../lib/stats';
import { bool, groupBy, indexBy, loadTable, num, splitCsv } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import type { DungeonRef, GuildRaidGeas, RankOption } from './encounters';

/**
 * Passifs de PALIER : chaque `OptionID` est un BUFF (BuffTemplet) — résolu
 * ici une fois pour toutes (nom localisé via le tooltip du buff, stat/type
 * bruts sinon) pour que le site affiche les rangs sans lire les tables.
 */
export function rankOptionsOf(
  dungeons: Record<string, DungeonRef>,
  tsys: ReturnType<typeof loadTextIndex>,
  tskill: ReturnType<typeof loadTextIndex>,
): Record<string, RankOption> {
  const rankOptions: Record<string, RankOption> = {};
  const buffs = loadBuffIndex();
  const tooltipById = indexBy(loadTable('BuffToolTipTemplet'));
  for (const d of Object.values(dungeons)) {
    for (const rk of d.ranks ?? []) {
      for (const o of rk.options ?? []) {
        if (rankOptions[o]) continue;
        const row = buffs.get(o)?.[0];
        // GARANTIE : toute clé citée par un `ranks[].options` existe ici —
        // un OptionID sans buff résoluble sort en stub `unknown` plutôt que
        // de manquer silencieusement au glossaire.
        if (!row) {
          rankOptions[o] = { type: 'unknown' };
          continue;
        }
        const opt: RankOption = { type: row.Type ?? '' };
        // Slug de stat (celui de `statScales`) : l'échelle de la valeur s'y lit.
        const stat = statSlug(row.StatType);
        if (stat) opt.stat = stat;
        const v = num(row.Value);
        if (v) opt.value = v;
        if (bool(row.IsIgnoreInterruption)) opt.irremovable = true;
        if (row.ToolTipID) {
          opt.tooltip = row.ToolTipID;
          const nameId = tooltipById.get(row.ToolTipID)?.NameID;
          if (nameId) {
            const name = resolveText(tsys, nameId);
            const named = name.en ? name : resolveText(tskill, nameId);
            if (named.en) opt.name = named;
          }
        }
        rankOptions[o] = opt;
      }
    }
  }
  return rankOptions;
}

/**
 * GEAS du guild raid (phase 2, pas encore ouvert in-game) : tout le
 * catalogue sort (107 — le jeu n'en câble que 103 via BossGeisReward), la
 * description du jeu est ÉMISE RÉSOLUE : les placeholders `[buff_c/v/t_
 * <id>]` (minuscules, format des skills) sont remplis avec les valeurs des
 * buffs geis au niveau 1 — pas de niveaux sur ces buffs, donc pas de vars
 * par palier à transporter.
 */
export function guildRaidGeasOf(
  tskill: ReturnType<typeof loadTextIndex>,
): Record<string, GuildRaidGeas> {
  const buffs = loadBuffIndex();
  const geas: Record<string, GuildRaidGeas> = {};
  const fillGeasPlaceholders = (dict: LangDict): LangDict => {
    const out = { ...dict };
    const unsigned = unsignedValueIds([dict.en]);
    for (const lang of Object.keys(out) as Array<keyof LangDict>) {
      out[lang] = fillSkillPlaceholders(out[lang] ?? '', (bid) =>
        skillBuffVars(buffs, bid, 1, { absolute: unsigned.has(bid) }),
      );
    }
    return out;
  };
  for (const r of loadTable('GuildRaidGeisTemplet')) {
    if (!r.ID) continue;
    const desc = fillGeasPlaceholders(resolveText(tskill, r.NameID));
    const values = splitCsv(r.Value ?? '');
    geas[r.ID] = {
      desc,
      ...(r.IconName ? { icon: r.IconName } : {}),
      positive: r.IsPositive === '1',
      grade: num(r.Grade),
      type: slugEnum(r.GeisType, 0),
      points: num(r.GuildRaidPointIncrease),
      ...(values.length ? { values } : {}),
    };
  }
  return geas;
}

/**
 * Quirks « boss » (système Gift, tables CharacterAwakening*) : nœud → groupe
 * de niveaux → BuffID → BuffTemplet. On retient les MALUS inconditionnels
 * portés par la cible (BT_STAT_PREMIUM, Target=ME, valeur négative) — les
 * nœuds héros sont des BONUS ou des buffs conditionnels (élémentaires).
 * Aujourd'hui : Awakening_Boss_{Avoid,Buff_RESIST}_Down_1/2 → −10 % par
 * nœud, deux nœuds (`_1`, `_2`, que le client ne dédoublonne pas), donc EFF
 * −20 % et RES −20 % au total — sur les BOSS seulement : le client n'applique
 * ces nœuds qu'à un type ≥ `CT_BOSS_MONSTER` (`CCharacterData.CheckNodeApply`),
 * le site les filtre par `monsterQuirkMods` (src/lib/monster-stats.ts).
 */
export function bossQuirkModsOf(): Record<string, number> {
  const buffs = loadBuffIndex();
  const bossQuirkMods: Record<string, number> = {};
  const quirkLevels = groupBy(loadTable('CharacterAwakeningLevelTemplet'), 'AwakeningLevelGroupID');
  for (const n of loadTable('CharacterAwakeningNodeTemplet')) {
    for (const lv of quirkLevels.get(n.AwakeningLevelGroupID ?? '') ?? []) {
      for (const bid of splitCsv(lv.BuffID ?? '')) {
        for (const br of buffs.get(bid) ?? []) {
          if (br.Type !== 'BT_STAT_PREMIUM' || br.TargetType !== 'ME') continue;
          if ((br.BuffConditionType ?? 'NONE') !== 'NONE') continue;
          const v = num(br.Value);
          if (!v || v >= 0) continue;
          const slug = statSlug(br.StatType);
          if (!slug) continue;
          bossQuirkMods[slug] = (bossQuirkMods[slug] ?? 0) + v;
        }
      }
    }
  }
  return bossQuirkMods;
}
