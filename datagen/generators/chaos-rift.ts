/**
 * Générateur — CHAOS RIFT (patch 1.4.23). Sortie : `chaos-rift.json`.
 *
 * `encounters.json` garde les 11 donjons `DM_CHAOS_RIFT` (76000101-111) tels
 * que le jeu les déclare (boss seul, niveau 100) ; ce fichier porte ce que le
 * client y SUPERPOSE en combat, lu dans le code (dump 1.4.23) :
 *
 * - Mode (`AdventureChaosTemplet`) : `ACT_CHAOS` (normal) et
 *   `ACT_CHAOS_IN_DEPTH` (Depths). Le pool de groupes d'un mode est
 *   `ChaosDungeonGroupTemplet.ChaosGroupID = AdventureChaosTemplet.ID`
 *   (`GetChaosDungeonGroupTemplets(adventureChaosTemplet.ID)`) ; le SERVEUR y
 *   tire un groupe (`Rate`), le client ne fait que le valider.
 * - Groupe (`ChaosDungeonTemplet` par `ChaosDungeonGroupID`) : les donjons de
 *   chaque vague (`ChaosDungeonWave`), le joueur en choisit un par vague.
 *   `BuffSelectCount1` = nombre d'effets de boss que le serveur tire
 *   (`GetServerBossBuffTemplets` : la liste vient du serveur).
 * - Tier (`ChaosDungeonLevelTemplet`) : `CSpawnData.GetCharacterData` pose les
 *   monstres d'un donjon `DM_CHAOS_RIFT` au niveau `DungeonLevel` avec les
 *   `SpawnAdvantageRate_*` du tier (ils REMPLACENT ceux du donjon) ;
 *   `CDungeonScene.CreateChaosRiftLevelBuff` donne `ChaosDungeonOption` à TOUS
 *   les ennemis (TeamType ENEMY), `CreateChaosRiftBossBuff` les effets tirés aux
 *   seuls boss (`IsBoss` : boss, boss de zone, boss de saison).
 *
 * - Tier dans les DEUX modes : `MaxLevel` vaut 10 en normal comme en Depths et
 *   `CanSelectLevel` ne teste pas le mode ; un tier N se choisit si N ≤ plus haut
 *   tier terminé dans ce mode + 1 (`CChaosRift.CanSelectLevel`). Le serveur ou
 *   l'interface peuvent restreindre davantage : non constaté.
 *
 * Colonnes NON LUES par le client (servent au serveur, sens présumé) :
 * `ChaosDungeonGroupTemplet.Rate`, `BuffSelectCount1`, `CharacterWaveEntryCount`
 * (le client code 2 usages par héros en dur, `GetRemainingCharacterUseCount`),
 * `ChaosClearStaticReward` et `ChaosClearStaticRewardCount`. `LevelSelectCount`
 * ne sort pas : rien n'en établit le sens (revue R-005, 10/12/2026).
 *
 * ÉCARTS CONNUS DES TABLES DU JEU (revue R-004, 10/12/2026), sortis tels quels
 * et figés par `chaos-rift.test.ts` pour qu'une correction du jeu se voie :
 * effet de boss 3 = texte « Boss Damage Dealt +50% » mais buff
 * `chaos_random_dmg_reduce` (DMG Reduction +500 ‰) ; effet 4 = texte « Boss
 * Damage Reduction +50% » mais buff `chaos_random_dmg_up` (Damage Boost
 * +500 ‰) ; effet 5 = texte « Boss Speed +10% » mais buff
 * `chaos_random_speed_up` à 50 ‰ (+5 %). À constater en jeu par sevih.
 *
 * Restrictions d'équipe (`dungeons[id].restrictions`) : dans les tables, comme
 * pour les tours (`towers.ts`) : `DungeonPVEGroupTemplet.TeamConditionGroupID`
 * → lignes de `DungeonTeamConditionTemplet` groupées par `_unknown_0`. Le
 * serveur renvoie au client la condition résolue par donjon
 * (`WSTempletDungeonTeamConditionData`), que `CUIChaosRiftReady.CheckTeamCondition`
 * applique ; un groupe singleton ne laisse rien au tirage. En 1.4.23, chaque
 * donjon a une seule obligation d'élément (Count 2 : au moins 2 héros de cet
 * élément). Un groupe à plusieurs lignes (menu tiré, very hard des tours) lève :
 * la forme serait à revoir avec les lecteurs.
 *
 * Hors tables (côté serveur) : le tirage du groupe et des effets de boss, la
 * montée de la jauge des Depths, le plus haut tier terminé, les taux de butin.
 */
import type { LangDict } from '../lib/lang';
import { loadBuffIndex } from '../lib/buff';
import { contentBuffOf, type ContentBuff } from '../lib/content-buffs';
import { groupBy, indexBy, loadTable, num, splitCsv, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import { teamRestrictionOf, type TowerRestriction } from './towers';

export interface ChaosRiftMode {
  /** `AdventureChaosTemplet.ID` (= `ChaosGroupID` du pool). */
  id: string;
  season: number;
  /** Récompense de fin de parcours (réf `reward-tables.json`). */
  clearReward?: string;
  /** `ChaosClearStaticReward` et son `Count` : non lus par le client (serveur, sens présumé). */
  staticReward?: { reward: string; count: number };
  /** Groupes que le serveur peut tirer, avec leur poids brut (`Rate`, non lu par le client). */
  pool: { group: string; rate: number }[];
}

export interface ChaosRiftChoice {
  /** `ChaosDungeonTemplet.ID`. */
  id: string;
  /** Donjon joué (clé d'`encounters.json`). */
  dungeon: string;
  /** Récompense du donjon (réf `reward-tables.json`). */
  reward?: string;
  /**
   * `BuffSelectCount1` (0 à 2) : non lu par le client ; présumé = nombre d'effets
   * de boss que le serveur tire (la liste tirée arrive du serveur).
   */
  bossBuffCount: number;
  /** Image du bouton (`ChaosDungeonButtonImg`). */
  image?: string;
}

export interface ChaosRiftTier {
  tier: number;
  /** Niveau RÉEL des monstres à ce tier (`DungeonLevel`). */
  monsterLevel: number;
  /** Multiplicateur de récompense, per-mille (1000 = ×1). */
  rewardRatio: number;
  /** Per-mille signés : stat × (1000 + adv) / 1000, à la place de ceux du donjon. */
  adv: { atk?: number; def?: number; hp?: number; spd?: number };
  /** Buffs posés à tous les ennemis (clés de `buffs`). */
  buffs: string[];
  /** Textes du jeu affichés pour le tier (`ChaosDungeonOptionDesc`). */
  desc: LangDict[];
}

export interface ChaosRiftBossBuff {
  /** `ChaosBossBuffTemplet.ID`. */
  id: string;
  /** Buff posé au boss (clé de `buffs`). */
  buff: string;
  icon: string;
  desc: LangDict;
}

/** Ce qui vaut pour un donjon du Rift quel que soit le groupe qui le propose. */
export interface ChaosRiftDungeon {
  /**
   * Restrictions d'équipe fixes (forme de `towers.json`). En 1.4.23 : une
   * obligation d'élément, `count` 2. Toujours présent (`[]` si rien).
   */
  restrictions: TowerRestriction[];
}

export interface ChaosRiftFile {
  title: LangDict;
  depthsTitle: LangDict;
  modes: { normal: ChaosRiftMode; depths: ChaosRiftMode };
  rules: {
    /** Remise à zéro (entrées, usages des héros) : `daily` (`DailyResetTime`). */
    reset: 'daily';
    dailyEntries: number;
    buyableEntries: number;
    /** Monnaie de l'achat d'entrée (id `ASSET_TYPE`) et son nom. */
    buyAsset: string;
    buyAssetName: LangDict;
    buyCost: number;
    /**
     * Combats par héros et par jour : 2, codé en dur par le client
     * (`GetRemainingCharacterUseCount`) ; la colonne `CharacterWaveEntryCount`,
     * non lue, vaut la même chose (vérifié au build).
     */
    characterUses: number;
    /**
     * Un tier N se choisit si N ≤ plus haut tier terminé dans ce mode +
     * `tierUnlockAhead` (`CChaosRift.CanSelectLevel`), en normal comme en Depths.
     */
    tierUnlockAhead: number;
    /** Jauge d'accès aux Depths (GameConfig `IN_DEPTH_ACCESS_GAUGE`). */
    depthsGauge: number;
    /** Relances de la récompense des Depths (`CHAOS_IN_DEPTH_CLEAR_REWARD_REROLL_COUNT`). */
    depthsRerolls: number;
  };
  groups: Record<string, { waves: { wave: number; choices: ChaosRiftChoice[] }[] }>;
  /** Par donjon proposé (clé d'`encounters.json`), trié par id. */
  dungeons: Record<string, ChaosRiftDungeon>;
  /** Les tiers (un seul groupe en 1.4.23 : `ChaosDungeonLevelGroupID` = 1 partout). */
  tiers: ChaosRiftTier[];
  /** Le pool d'effets de boss (un seul groupe : `ChaosBossBuffGroupID` = 1 partout). */
  bossBuffs: ChaosRiftBossBuff[];
  buffs: Record<string, ContentBuff>;
}

/** Ids de récompense cités (pour `reward-tables.json`, résolus par encounters). */
export function chaosRiftRewardIds(): string[] {
  const ids = new Set<string>();
  for (const r of loadTable('ChaosDungeonTemplet'))
    if (r.ChaosDungeonRewardID && r.ChaosDungeonRewardID !== '0') ids.add(r.ChaosDungeonRewardID);
  for (const r of loadTable('AdventureChaosTemplet'))
    for (const c of ['ChaosClearReward', 'ChaosClearStaticReward'])
      if (r[c] && r[c] !== '0') ids.add(r[c]);
  return [...ids].sort((a, b) => num(a) - num(b));
}

/** Monnaies d'achat connues : id `ASSET_TYPE` → clé de nom (`AT_CRYSTAL_FREE`). */
const ASSET_NAME_KEYS: Record<string, string> = { '2': 'SYS_ASSET_FREE_CRYSTAL' };

function gameConfig(id: string): number {
  const row = loadTable('GameConfigTemplet').find((r) => r.ID === id);
  if (!row) throw new Error(`chaos-rift : GameConfig ${id} absent`);
  return num(row.ValueString ?? row.Value);
}

/** Usages par héros et par jour, en dur dans le client (`2 - ChaosRiftPlayCount`). */
const CLIENT_CHARACTER_USES = 2;

const byNum = (a: string, b: string): number => num(a) - num(b);

export function buildChaosRift(): ChaosRiftFile {
  const tsys = loadTextIndex('TextSystem');
  const text = (key: string | undefined): LangDict => {
    const t = resolveText(tsys, key);
    if (!t.en) throw new Error(`chaos-rift : texte ${key} absent de TextSystem`);
    return t;
  };
  const buffIndex = loadBuffIndex();
  const buffs: Record<string, ContentBuff> = {};
  const citeBuff = (id: string): string => {
    buffs[id] ??= contentBuffOf(id, buffIndex.get(id));
    return id;
  };

  // Modes et pools.
  const poolOf = new Map<string, { group: string; rate: number }[]>();
  for (const r of loadTable('ChaosDungeonGroupTemplet')) {
    const k = r.ChaosGroupID ?? '';
    (poolOf.get(k) ?? poolOf.set(k, []).get(k)!).push({
      group: r.ChaosDungeonGroupID ?? '',
      rate: num(r.Rate),
    });
  }
  const modeRows = loadTable('AdventureChaosTemplet');
  const modeOf = (type: string): { mode: ChaosRiftMode; row: Row } => {
    const rows = modeRows.filter((r) => r.AdventureChaosType === type);
    if (rows.length !== 1) throw new Error(`chaos-rift : ${rows.length} ligne(s) ${type}`);
    const row = rows[0];
    const pool = (poolOf.get(row.ID) ?? []).sort((a, b) => byNum(a.group, b.group));
    if (!pool.length) throw new Error(`chaos-rift : pool vide pour ${type}`);
    const mode: ChaosRiftMode = { id: row.ID, season: num(row.SeasonID), pool };
    if (num(row.ChaosClearReward)) mode.clearReward = row.ChaosClearReward;
    if (num(row.ChaosClearStaticReward))
      mode.staticReward = {
        reward: row.ChaosClearStaticReward,
        count: num(row.ChaosClearStaticRewardCount),
      };
    return { mode, row };
  };
  const normal = modeOf('ACT_CHAOS');
  const depths = modeOf('ACT_CHAOS_IN_DEPTH');

  // Groupes : vagues et choix, dans l'ordre du client (vague, puis ID).
  const groups: ChaosRiftFile['groups'] = {};
  const dungeonRows = loadTable('ChaosDungeonTemplet')
    .slice()
    .sort((a, b) => num(a.ChaosDungeonWave) - num(b.ChaosDungeonWave) || byNum(a.ID, b.ID));
  for (const r of dungeonRows) {
    const g = (groups[r.ChaosDungeonGroupID ?? ''] ??= { waves: [] });
    const wave = num(r.ChaosDungeonWave);
    let w = g.waves.find((x) => x.wave === wave);
    if (!w) g.waves.push((w = { wave, choices: [] }));
    const choice: ChaosRiftChoice = {
      id: r.ID,
      dungeon: r.DungeonID ?? '',
      bossBuffCount: num(r.BuffSelectCount1),
    };
    if (num(r.ChaosDungeonRewardID)) choice.reward = r.ChaosDungeonRewardID;
    if (r.ChaosDungeonButtonImg) choice.image = r.ChaosDungeonButtonImg;
    w.choices.push(choice);
  }
  for (const m of [normal.mode, depths.mode])
    for (const p of m.pool)
      if (!groups[p.group]) throw new Error(`chaos-rift : groupe ${p.group} du pool sans donjon`);

  // Restrictions d'équipe, par donjon proposé.
  const pveByDungeon = indexBy(loadTable('DungeonPVEGroupTemplet'), 'DungeonID');
  const condByGroup = groupBy(loadTable('DungeonTeamConditionTemplet'), '_unknown_0');
  const dungeons: ChaosRiftFile['dungeons'] = {};
  for (const id of [...new Set(dungeonRows.map((r) => r.DungeonID ?? ''))].sort(byNum)) {
    const restrictions: TowerRestriction[] = [];
    for (const gid of splitCsv(pveByDungeon.get(id)?.TeamConditionGroupID ?? '')) {
      if (gid === '0') continue;
      const rows = condByGroup.get(gid);
      if (!rows?.length) throw new Error(`chaos-rift : groupe de condition ${gid} absent (${id})`);
      if (rows.length > 1)
        throw new Error(`chaos-rift : groupe de condition ${gid} tiré au hasard (${id})`);
      restrictions.push(teamRestrictionOf(tsys, rows[0]));
    }
    dungeons[id] = { restrictions };
  }

  // Tiers, par groupe.
  const tiers: Record<string, ChaosRiftTier[]> = {};
  for (const r of loadTable('ChaosDungeonLevelTemplet')) {
    const adv: ChaosRiftTier['adv'] = {};
    for (const [k, col] of [
      ['atk', 'Atk'],
      ['def', 'Def'],
      ['hp', 'HP'],
      ['spd', 'Spd'],
    ] as const) {
      const v = num(r[`SpawnAdvantageRate_${col}`]);
      if (v) adv[k] = v;
    }
    (tiers[r.GroupID ?? ''] ??= []).push({
      tier: num(r.Level),
      monsterLevel: num(r.DungeonLevel),
      rewardRatio: num(r.ChaosLevelRewardRatio),
      adv,
      buffs: splitCsv(r.ChaosDungeonOption)
        .filter((b) => b !== '0')
        .map(citeBuff),
      desc: splitCsv(r.ChaosDungeonOptionDesc).map(text),
    });
  }
  for (const list of Object.values(tiers)) list.sort((a, b) => a.tier - b.tier);

  // Effets de boss, par groupe : le client ne garde que BuffTarget ENEMY_BOSS.
  const bossBuffs: Record<string, ChaosRiftBossBuff[]> = {};
  for (const r of loadTable('ChaosBossBuffTemplet')) {
    if (r.BuffTarget !== 'ENEMY_BOSS' || !r.OptionID || r.OptionID === '0') continue;
    (bossBuffs[r.GroupID ?? ''] ??= []).push({
      id: r.ID,
      buff: citeBuff(r.OptionID.trim()),
      icon: r.OptionIcon ?? '',
      desc: text(r.OptionDesc),
    });
  }
  for (const list of Object.values(bossBuffs)) list.sort((a, b) => byNum(a.id, b.id));

  // Un seul groupe de tiers et d'effets de boss en 1.4.23 : la forme est un
  // tableau. Un second groupe lève, pour revoir la forme avec les lecteurs.
  const one = <T>(what: string, rec: Record<string, T[]>, used: Set<string>): T[] => {
    const keys = Object.keys(rec);
    if (keys.length !== 1 || used.size !== 1 || !used.has(keys[0]))
      throw new Error(`chaos-rift : ${what} sur plusieurs groupes (${[...used].join(', ')})`);
    return rec[keys[0]];
  };
  const tierList = one(
    'tiers',
    tiers,
    new Set(dungeonRows.map((r) => r.ChaosDungeonLevelGroupID ?? '')),
  );
  const bossBuffList = one(
    'effets de boss',
    bossBuffs,
    new Set(dungeonRows.map((r) => r.ChaosBossBuffGroupID ?? '')),
  );

  // Règles.
  const entrance = loadTable('AdventureChaosEntranceTemplet').find(
    (r) => r.AdventureChaosType === 'ACT_CHAOS',
  );
  if (!entrance) throw new Error('chaos-rift : AdventureChaosEntranceTemplet ACT_CHAOS absent');
  const buyAsset = entrance.ChaosDailyEntryBuyAsset ?? '';
  const assetKey = ASSET_NAME_KEYS[buyAsset];
  if (!assetKey) throw new Error(`chaos-rift : monnaie d'achat ${buyAsset} sans nom connu`);
  const uses = new Set([normal.row, depths.row].map((r) => num(r.CharacterWaveEntryCount)));
  if (uses.size !== 1 || !uses.has(CLIENT_CHARACTER_USES))
    throw new Error(
      `chaos-rift : CharacterWaveEntryCount (${[...uses].join(', ')}) ≠ ${CLIENT_CHARACTER_USES} codé par le client`,
    );

  const sortedBuffs: Record<string, ContentBuff> = {};
  for (const k of Object.keys(buffs).sort()) sortedBuffs[k] = buffs[k];
  const sortedGroups: ChaosRiftFile['groups'] = {};
  for (const k of Object.keys(groups).sort(byNum)) sortedGroups[k] = groups[k];

  return {
    title: text('SYS_CAHOS_RIFT_TITLE'),
    depthsTitle: text('SYS_CAHOS_RIFT_IN_DEPTH_TITLE'),
    modes: { normal: normal.mode, depths: depths.mode },
    rules: {
      reset: 'daily',
      dailyEntries: num(entrance.ChaosDailyEntryCount),
      buyableEntries: num(entrance.ChaosDailyEntryBuyCount),
      buyAsset,
      buyAssetName: text(assetKey),
      buyCost: num(entrance.ChaosDailyEntryBuyAssetValue),
      characterUses: CLIENT_CHARACTER_USES,
      tierUnlockAhead: 1,
      depthsGauge: gameConfig('IN_DEPTH_ACCESS_GAUGE'),
      depthsRerolls: gameConfig('CHAOS_IN_DEPTH_CLEAR_REWARD_REROLL_COUNT'),
    },
    groups: sortedGroups,
    dungeons,
    tiers: tierList,
    bossBuffs: bossBuffList,
    buffs: sortedBuffs,
  };
}
