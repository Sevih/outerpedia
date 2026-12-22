/** ENCOUNTERS, passes par mode : ce que la table de chaque mode redéfinit d'un donjon. */
import type { LangDict } from '../lib/lang';
import { groupBy, indexBy, loadTable, num, splitCsv } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import type { DungeonAdv, DungeonDifficulty, DungeonRank, DungeonRef } from './encounters';

/** Remplit le placeholder `{0}` d'un titre, dans toutes les langues. */
function fillPlaceholder(dict: LangDict, v: number | string): LangDict {
  const out = { ...dict };
  for (const lang of Object.keys(out) as Array<keyof LangDict>) {
    out[lang] = (out[lang] ?? '').replaceAll('{0}', String(v));
  }
  return out;
}

/** Advantage rates d'une ligne (mêmes colonnes `SpawnAdvantageRate_*` dans
 * `DungeonTemplet` et dans les tables de mode) ; `undefined` si aucun. */
export function advOf(r: Record<string, string | undefined>): DungeonAdv | undefined {
  const adv: DungeonAdv = {};
  if (num(r.SpawnAdvantageRate_Atk)) adv.atk = num(r.SpawnAdvantageRate_Atk);
  if (num(r.SpawnAdvantageRate_Def)) adv.def = num(r.SpawnAdvantageRate_Def);
  if (num(r.SpawnAdvantageRate_HP)) adv.hp = num(r.SpawnAdvantageRate_HP);
  if (num(r.SpawnAdvantageRate_Spd)) adv.spd = num(r.SpawnAdvantageRate_Spd);
  return Object.keys(adv).length ? adv : undefined;
}

/**
 * Les stats du templet ne suffisent pas : chaque mode « spécial » redéfinit la
 * rencontre dans SA table — PV réels, niveau par palier, advantage rates
 * propres, passifs additionnels. Tout est raccroché ici au donjon.
 */
export function applyModeOverrides({
  dungeons,
  nameIdOf,
  difficultyOf,
  chaseDifficulties,
  resolveReward,
  tsys,
}: {
  /** Donjons extraits, MODIFIÉS sur place. */
  dungeons: Record<string, DungeonRef>;
  /** NameID brut par donjon. */
  nameIdOf: Map<string, string>;
  difficultyOf: (key: string, order: number) => DungeonDifficulty;
  chaseDifficulties: Record<string, string>;
  resolveReward: (id: string | undefined) => string | undefined;
  tsys: ReturnType<typeof loadTextIndex>;
}): void {
  /** Ligne de palier (schéma partagé guild dungeon / world boss / singularity /
   * event challenge : MinDamage..MaxDamage → BaseLevel/TransLevel/MaxHP/adv/OptionID). */
  const rankOf = (r: Record<string, string | undefined>): DungeonRank => {
    const rank: DungeonRank = {};
    if (r.RankName) rank.name = r.RankName;
    if (num(r.BaseLevel)) rank.level = num(r.BaseLevel);
    if (num(r.TransLevel)) rank.transLevel = num(r.TransLevel);
    // Barre INCLUSIVE : la colonne stocke largeur−1 (cf. doc DungeonRank.hp).
    if (num(r.MaxHP)) rank.hp = num(r.MaxHP) + 1;
    const dmgMin = num(r.MinDamage);
    const dmgMax = num(r.MaxDamage);
    if (dmgMin || dmgMax) {
      rank.damage = {};
      if (dmgMin) rank.damage.min = dmgMin;
      if (dmgMax) rank.damage.max = dmgMax;
    }
    const adv = advOf(r);
    if (adv) rank.adv = adv;
    const options = splitCsv(r.OptionID ?? '');
    if (options.length) rank.options = options;
    return rank;
  };

  // 1) Event boss (joint challenge…) : `BossMonsterHP` CSV aligné au CSV
  // `DungeonID`. Saisons triées par StartDate, la plus récente l'emporte.
  // Difficulté : suffixe de la clé du nom (SYS_EVENT_BOSS_DUNGEON_0001_HARD),
  // ordre = position dans le CSV ; groupe de combat = base de la clé (les
  // relances d'un boss réutilisent les mêmes donjons).
  const eventBossRows = [...loadTable('EventBossDungeonTemplet')].sort((a, b) =>
    (a.StartDate ?? '').localeCompare(b.StartDate ?? ''),
  );
  for (const r of eventBossRows) {
    const dids = splitCsv(r.DungeonID);
    const hps = splitCsv(r.BossMonsterHP);
    dids.forEach((did, i) => {
      const d = dungeons[did];
      if (!d) return;
      const hp = num(hps[i]);
      if (hp) d.bossHp = hp;
      const nameId = nameIdOf.get(did) ?? '';
      const m = /^(.*?)_(NORMAL|HARD|VERY_HARD)$/.exec(nameId);
      if (m) {
        d.difficulty = difficultyOf(m[2].toLowerCase(), i + 1);
        d.group = `event_boss:${m[1]}`;
      }
    });
  }

  // 2) Guild raid saisonnier : un donjon PAR grade, PV réels sur la ligne.
  // Le titre du donjon est un TEMPLATE (« … (Stage {0}) ») que le jeu formate
  // avec le grade — on le remplit pareil, dans toutes les langues. Difficulté
  // structurée = stage (Grade) ; groupe de combat = base de la clé du nom
  // (SYS_TITLE_GUILD_RAID_SEASON1_MAIN_1 → …_MAIN — les saisons templetées
  // n'ont pas de suffixe, la clé nue est déjà la base).
  for (const r of loadTable('GuildRaidGradeTemplet')) {
    const d = dungeons[r.BossDungeonID ?? ''];
    if (!d) continue;
    if (num(r.BossMonsterHP)) d.bossHp = num(r.BossMonsterHP);
    const grade = num(r.Grade);
    if (grade) {
      d.name = fillPlaceholder(d.name, grade);
      d.difficulty = { key: `stage_${grade}`, order: grade };
      const nameId = nameIdOf.get(r.BossDungeonID ?? '');
      if (nameId) d.group = `guild_raid:${nameId.replace(/_\d+$/, '')}`;
    }
    // Geas offerts par ce donjon (phase 2 — réfs vers le glossaire `geas`).
    const geasIds = splitCsv(r.BossGeisReward ?? '');
    if (geasIds.length) d.geasRewards = geasIds;
  }
  // 2quater) Le MAIN boss continue AU-DELÀ de son dernier stage templeté
  // (overgrade — GameConfig GUILD_RAID_MAIN_BOSS_MAX_GRADE = 100) : le donjon
  // du dernier stage de chaque ligne porte le drapeau, les contextes de spawn
  // s'y prolongent côté site (cf. doc du champ `overgrade`).
  {
    const lastOfLine = new Map<string, DungeonRef>();
    for (const d of Object.values(dungeons)) {
      if (d.mode !== 'guild_raid_main_boss' || !d.group || !d.difficulty) continue;
      const cur = lastOfLine.get(d.group);
      if (!cur || d.difficulty.order > (cur.difficulty?.order ?? 0)) lastOfLine.set(d.group, d);
    }
    for (const d of lastOfLine.values()) d.overgrade = true;
  }

  // 2bis) Poursuite (irregular_chase) : la ligne porte les PV réels du boss,
  // la difficulté (DungeonDifficult 1..3 — slugs curés, les titres du jeu
  // « (Normal)/(Hard)/(Very Hard) » fixent la correspondance), le groupe de
  // combat (GroupID : un boss = 3 difficultés) et le butin victoire/défaite.
  for (const r of loadTable('IrregularChaseTemplet')) {
    const d = dungeons[r.DungeonID ?? ''];
    if (!d) continue;
    if (num(r.BossHP)) d.bossHp = num(r.BossHP);
    const order = num(r.DungeonDifficult);
    if (order)
      d.difficulty = difficultyOf(chaseDifficulties[String(order)] ?? String(order), order);
    if (r.GroupID) d.group = `irregular_chase:${r.GroupID}`;
    const win = resolveReward(r.Reward_Win);
    if (win) d.rewardWin = win;
    const lose = resolveReward(r.Reward_Lose);
    if (lose) d.rewardLose = lose;
  }

  // 2ter) Adventure License (`adventure_mission` = Weekly Conquest,
  // `adventure_challenge` = Promotion Challenge) : le jeu ne groupe RIEN ici, et
  // c'est fidèle au mode — un donjon EST le combat, seul contre lui-même. Son
  // échelle vit dans ses `ranks` (les 15 stages d'origine), pas dans des donjons
  // frères comme la poursuite ou le guild raid.
  //
  // On lui donne quand même son `group` : c'est le SEUL pointeur qu'un guide a
  // vers un combat (`meta.group`), et sans lui la catégorie ne pourrait pas
  // afficher son boss. Un groupe d'une seule rencontre est le cas dégénéré
  // normal — `BossEncounters` masque alors ses onglets de difficulté.
  //
  // À NE PAS FAIRE : regrouper les Promotion Challenge « boostés » (Supreme 4-6)
  // avec leur combat d'origine. Ils rejouent les mêmes kits de boss à des stats
  // plus hautes, mais les PAIRES de monstres diffèrent — ce sont d'autres
  // combats, et la scène partagée (SceneID) est l'arène, pas le combat.
  for (const [id, d] of Object.entries(dungeons)) {
    if (d.mode === 'adventure_mission' || d.mode === 'adventure_challenge')
      d.group = `${d.mode}:${id}`;
  }

  // Challenge d'événement, guild dungeon et exploration : pas de passe ici. Leurs
  // modes sont ignorés à l'extraction (`ignore` de `mode-titles.json`), leurs
  // donjons n'arrivent donc jamais jusqu'ici. Les rouvrir demande d'abord de
  // trouver leurs PV ailleurs : `GuildDungeonLevelTemplet` et
  // `EventRankChallengeTemplet` n'ont pas de `MaxHP`, `EventDungeonTemplet.BossHP`
  // n'est lu par aucun code du client, et les PV d'un custom boss sont sa barre
  // de dégâts (`CCustomBossStatValue`).

  // 5) World boss : la ligue porte le donjon, ses rangs (D…SSS) portent
  // niveau/PV/adv. Ligues croissantes → la plus récente l'emporte par donjon.
  const worldBossRanks = groupBy(loadTable('WorldBossGradeTemplet'), 'WorldBossLeagueID');
  for (const r of [...loadTable('WorldBossLeagueTemplet')].sort((a, b) => num(a.ID) - num(b.ID))) {
    const d = dungeons[r.DungeonID ?? ''];
    const ranks = worldBossRanks.get(r.ID ?? '');
    if (d && ranks?.length) d.ranks = ranks.map(rankOf);
  }

  // 6) Singularity (Monad Gate) : thème → groupe de donjons ; les rangs
  // (E…SSS++ puis EX…EX+++ depuis le patch du 20/11/2026, 34 par thème)
  // s'appliquent à tous les donjons du thème, avec leur récompense d'atteinte.
  const singuRanks = groupBy(loadTable('SingularityGradeTemplet'), 'SingularityID');
  const singuGroups = groupBy(loadTable('SingularityDungeonGroupTemplet'), 'GroupID');
  const singuRankOf = (row: Record<string, string | undefined>): DungeonRank => {
    const rank = rankOf(row);
    const reward = resolveReward(row.RewardID);
    if (reward) rank.reward = reward;
    return rank;
  };
  for (const r of loadTable('SingularityTemplet')) {
    const ranks = singuRanks.get(r.ID ?? '');
    if (!ranks?.length) continue;
    for (const g of singuGroups.get(r.SingularityDungeonGroupID ?? '') ?? []) {
      const d = dungeons[g.DungeonID ?? ''];
      if (d) d.ranks = ranks.map(singuRankOf);
    }
  }

  // 6bis) Monad Gate (`monad_battle_1`) : le client joue le combat au niveau
  // (`MonadGateStageLevel`) et à l'adv du NŒUD de la carte, jamais à ceux du
  // spawn ni du donjon (`CMonadGateBattleSpawnData.GetCharacterData`). Deux
  // chemins mènent d'un nœud à un donjon : ses `Row1..Row10` (un GroupID
  // chacun) → `MonadGateNodeStageTemplet.DungeonID`, et, pour un nœud
  // d'événement, son `EventGroupID` → les événements `MGET_BATTLE` de
  // `MonadGateEventTemplet` (le combat garde le nœud hôte). Le GroupID n'est
  // PAS unique dans la table des stages (le client tire une ligne au hasard
  // dans le groupe) : `groupBy`, pas `indexBy`. Un palier par couple (niveau,
  // adv) distinct ; les combats de cube (`MGCT_BATTLE`) n'y entrent pas, leur
  // lien au nœud vient du serveur.
  {
    const stagesByGroup = groupBy(loadTable('MonadGateNodeStageTemplet'), 'GroupID');
    const eventsByGroup = groupBy(loadTable('MonadGateEventTemplet'), 'EventGroupID');
    const contexts = new Map<string, Map<string, DungeonRank>>();
    const reach = (did: string | undefined, key: string, rank: DungeonRank): void => {
      if (!did || did === '0' || dungeons[did]?.mode !== 'monad_battle_1') return;
      let m = contexts.get(did);
      if (!m) contexts.set(did, (m = new Map()));
      if (!m.has(key)) m.set(key, rank);
    };
    for (const n of loadTable('MonadGateNodeTemplet')) {
      const level = num(n.MonadGateStageLevel);
      const adv = advOf(n);
      const key = `${level}|${adv?.hp ?? 0}|${adv?.atk ?? 0}|${adv?.def ?? 0}|${adv?.spd ?? 0}`;
      const rank: DungeonRank = { level, ...(adv ? { adv } : {}) };
      for (let i = 1; i <= 10; i++) {
        for (const s of stagesByGroup.get(n[`Row${i}`] ?? '') ?? []) {
          reach(s.DungeonID, key, rank);
          if (s.NodeType !== 'MGNT_EVENT' || !s.EventGroupID) continue;
          for (const ev of eventsByGroup.get(s.EventGroupID) ?? [])
            if (ev.EventType === 'MGET_BATTLE') reach(ev.DungeonID, key, rank);
        }
      }
    }
    // Trié par niveau puis par adv (PV, ATK, DEF, VIT) : un diff stable.
    const order = (r: DungeonRank): number[] => [
      r.level ?? 0,
      r.adv?.hp ?? 0,
      r.adv?.atk ?? 0,
      r.adv?.def ?? 0,
      r.adv?.spd ?? 0,
    ];
    for (const [did, m] of contexts) {
      dungeons[did].ranks = [...m.values()]
        .map((r) => ({ ...r }))
        .sort((a, b) => {
          const oa = order(a);
          const ob = order(b);
          const i = oa.findIndex((v, j) => v !== ob[j]);
          return i < 0 ? 0 : oa[i] - ob[i];
        });
    }
  }

  // 6ter) Infiltration (`irregular_infiltrate`) : l'adv vient du NŒUD choisi
  // (`IrregularInfiltrateNodeTemplet.NodeDungeonID`), le `DungeonTemplet` n'en
  // porte pas. On émet l'adv de BASE, celle du nœud seul : le client y ajoute
  // celle de chaque nœud de `LinkNode` pas encore nettoyé (état du joueur) et
  // retire celle d'un objet de sanctuaire de même élément
  // (`CInfiltrate.GetSpawnAdventageRates`) — `advLinked` dit la première.
  {
    const nodes = loadTable('IrregularInfiltrateNodeTemplet');
    const nodeById = indexBy(nodes);
    for (const n of nodes) {
      const d = dungeons[n.NodeDungeonID ?? ''];
      if (d?.mode !== 'irregular_infiltrate') continue;
      const adv = advOf(n);
      if (adv) d.adv = adv;
      const linked = splitCsv(n.LinkNode ?? '').some((id) => {
        const l = nodeById.get(id);
        return l ? advOf(l) !== undefined : false;
      });
      if (linked) d.advLinked = true;
    }
  }

  // 6quater) Infiltration Operation : étage → zone → combat, depuis les tables
  // (le numéro de la clé du nom, `SYS_IRR_INFILTREATE_DUNGEON_<n>`, n'est
  // qu'un index des combats, pas un étage). Les zones d'un étage se
  // numérotent par leur rang dans `IrregularInfiltrateAreaTemplet` (ID 1-3,
  // 11-15, 21-28 : 3, 5 et 8 zones) — ses textes `AreaName` sont des
  // brouillons (« F1_Area 1 », « Zone F1_2 »), jamais affichés. Un combat
  // d'événement n'a pas de zone : il garde le texte de sa ligne BATTLE (la
  // première si plusieurs lignes mènent au même donjon).
  {
    const zoneRank = new Map<string, number>();
    const perFloor = new Map<string, number>();
    for (const a of loadTable('IrregularInfiltrateAreaTemplet')) {
      const f = a.FloorID ?? '';
      const rank = (perFloor.get(f) ?? 0) + 1;
      perFloor.set(f, rank);
      zoneRank.set(`${f}|${a.ID}`, rank);
    }
    for (const n of loadTable('IrregularInfiltrateNodeTemplet')) {
      const d = dungeons[n.NodeDungeonID ?? ''];
      if (d?.mode !== 'irregular_infiltrate' || d.infiltration) continue;
      const zone = zoneRank.get(`${n.FloorID}|${n.AreaID}`);
      if (zone === undefined)
        throw new Error(
          `encounters : nœud d'infiltration ${n.ID} — zone ${n.AreaID} absente de l'étage ${n.FloorID}`,
        );
      d.infiltration = { floor: Number(n.FloorID), zone, node: Number(n.ID) };
    }
    for (const ev of loadTable('IrregularInfiltrateEventTemplet')) {
      if (ev.EventType !== 'BATTLE') continue;
      const d = dungeons[ev.DungeonID ?? ''];
      if (d?.mode !== 'irregular_infiltrate' || d.infiltration) continue;
      d.infiltration = { floor: Number(ev.FloorID), event: resolveText(tsys, ev.NameID) };
    }
    for (const [id, d] of Object.entries(dungeons))
      if (d.mode === 'irregular_infiltrate' && !d.infiltration)
        throw new Error(`encounters : donjon d'infiltration ${id} sans nœud ni événement`);
  }

  // 7) Adventure (licences) : la ligne redéfinit ENTIÈREMENT la rencontre du
  // donjon — niveau réel, PV du boss, adv propres (vérifié : BossHP 518000 =
  // interpolation pure à Lv100, sans adv → les adv du palier remplacent bien
  // ceux du donjon).
  //
  // Le palier EST le STAGE (colonne `Level`, 1-10), et surtout PAS le rang de la
  // ligne : un boss n'entre dans la rotation qu'à partir d'un certain stage
  // (Ziggsaron et Anubis n'existent qu'aux stages 8-9-10 ; Amadeus à partir du 2)
  // et ses stats sont celles de CE stage. Sans le dire, le sélecteur numérote les
  // paliers dans l'ordre et le stage 8 d'Anubis s'affiche « 1 » — ses stats
  // rangées sous un stage où il n'existe même pas.
  //
  // La table REDÉCLARE le même stage sous chaque palier de licence qui le
  // contient (`GroupID`) : 243 lignes pour 175 stages réels, 68 doublons — tous
  // strictement identiques (vérifié : niveau, PV, adv, tour limite). On garde le
  // premier ; sans ça, Masterless afficherait 15 paliers pour 10 stages.
  const seenStage = new Set<string>();
  for (const r of loadTable('AdventureDungeonTemplet')) {
    const d = dungeons[r.DungeonID ?? ''];
    if (!d) continue;
    const stage = num(r.Level);
    const key = `${r.DungeonID}|${stage}`;
    if (seenStage.has(key)) continue;
    seenStage.add(key);
    const rank: DungeonRank = {};
    if (stage) rank.stage = stage;
    if (num(r.DungeonLevel)) rank.level = num(r.DungeonLevel);
    if (num(r.BossHP)) rank.hp = num(r.BossHP);
    const adv = advOf(r);
    if (adv) rank.adv = adv;
    (d.ranks ??= []).push(rank);
  }
  // Du stage le plus BAS au plus HAUT — l'ordre des lignes suit les paliers de
  // licence, pas les stages (Masterless : 1,2,3,2,3,4…).
  for (const id of new Set([...seenStage].map((k) => k.split('|')[0])))
    dungeons[id].ranks?.sort((a, b) => (a.stage ?? 0) - (b.stage ?? 0));

  // 8) Chaos Rift : le TIER choisi redéfinit la rencontre. `CSpawnData.GetCharacterData`
  // pose TOUS les monstres d'un donjon `DM_CHAOS_RIFT` au niveau `DungeonLevel` du
  // tier (201-210) avec les `SpawnAdvantageRate_*` du tier À LA PLACE de ceux du
  // donjon — un tier sans adv remet donc les adv à zéro, d'où un `adv` absent.
  // Un palier par tier (`stage` = n° de tier, pas de `name` : le jeu n'en donne
  // pas). Les buffs de tier et les effets de boss vivent dans `chaos-rift.json`.
  // Normal et Depths citent les MÊMES donjons avec le même groupe de tiers.
  {
    const tierGroups = new Map<string, string>();
    for (const r of loadTable('ChaosDungeonTemplet')) {
      const did = r.DungeonID ?? '';
      const group = r.ChaosDungeonLevelGroupID ?? '';
      if (!dungeons[did]) continue;
      const seen = tierGroups.get(did);
      if (seen !== undefined && seen !== group)
        throw new Error(`encounters : donjon chaos ${did} cité avec deux groupes de tiers`);
      tierGroups.set(did, group);
    }
    const tiers = groupBy(loadTable('ChaosDungeonLevelTemplet'), 'GroupID');
    for (const [did, group] of tierGroups) {
      if (dungeons[did].ranks?.length)
        throw new Error(`encounters : donjon chaos ${did} a déjà des paliers`);
      const rows = tiers.get(group) ?? [];
      if (!rows.length) throw new Error(`encounters : groupe de tiers chaos ${group} vide`);
      dungeons[did].ranks = rows
        .map((r) => {
          const rank: DungeonRank = { stage: num(r.Level), level: num(r.DungeonLevel) };
          const adv = advOf(r);
          if (adv) rank.adv = adv;
          return rank;
        })
        .sort((a, b) => (a.stage ?? 0) - (b.stage ?? 0));
    }
  }
}
