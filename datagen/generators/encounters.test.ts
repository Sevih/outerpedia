/**
 * Tests du générateur encounters — les DEUX registres actés (TODO 17/07) :
 *
 *   1. CŒURS PURS en synthétique : la traversée donjon → groupes → unités
 *      (`spawnGroupIds`/`spawnUnits`/`dungeonSpawnedMonsters`) encode des
 *      pièges réels — positions CSV (95 donjons), slots ID1..3 (bug historique
 *      de sources.ts), dédup dans l'ordre des tables. Aucune table requise.
 *
 *   2. INVARIANTS RÉFÉRENTIELS sur `data/generated/` committé (modèle
 *      towers.test.ts / tags.test.ts) : chaque référence croisée d'encounters
 *      (monstre d'un donjon, table de butin, geas, spawn inverse) doit pointer
 *      quelque chose qui existe — une dérive du générateur n'a AUCUN symptôme
 *      visible sinon (page qui rend un trou, jointure qui rate en silence).
 *
 * La suite tourne SANS `.gamedata` (contrainte CI) : rien ici n'appelle
 * `buildEncounters()`, et le seul bloc qui lit des tables du jeu (`loadTable`,
 * contextes de Monad Gate et d'infiltration rejoints au client) se saute
 * quand elles sont absentes.
 */
import { describe, expect, it } from 'vitest';
import encountersData from '../../data/generated/encounters.json';
import modeTitlesData from '../../data/curated/mode-titles.json';
import glossariesData from '../../data/generated/glossaries.json';
import rewardTablesData from '../../data/generated/reward-tables.json';
import monstersData from '../../data/generated/monsters.json';
import towersData from '../../data/generated/towers.json';
import { loadTable, splitCsv, tablesStamp, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import type { TowersData } from './towers';
import {
  dungeonSpawnedMonsters,
  forcedUnitLevel,
  isFormationPool,
  leagueSpawnedMonsters,
  leagueSpawnGroupIds,
  readRewardRow,
  spawnGroupIds,
  spawnUnits,
  STORY_MODE_BY_AREA_GROUP,
  STORY_MODES,
  storyModeOfArea,
  type DungeonMonster,
  type DungeonRef,
  type GuildRaidGeas,
  type MonsterSpawn,
  type RankOption,
  type RewardTable,
} from './encounters';

// ─── 1. Cœurs purs (synthétique) ─────────────────────────────────────────────

describe('storyModeOfArea — DM_NORMAL éclaté par type de zone (1.4.23)', () => {
  it('les six types connus, Very Hard compris (Origin = zones historiques, Story = AGT_NEW_*)', () => {
    expect(storyModeOfArea('1', 'AGT_NEW_NORMAL')).toBe('normal');
    expect(storyModeOfArea('1', 'AGT_NEW_HARD')).toBe('normal_hard');
    expect(storyModeOfArea('1', 'AGT_NEW_VERY_HARD')).toBe('normal_very_hard');
    expect(storyModeOfArea('1', 'AGT_NORMAL')).toBe('origin');
    expect(storyModeOfArea('1', 'AGT_HARD')).toBe('origin_hard');
    expect(storyModeOfArea('410101', 'AGT_VERY_HARD')).toBe('origin_very_hard');
  });
  it('sans zone : normal ; type inconnu : erreur qui nomme le donjon et le type', () => {
    expect(storyModeOfArea('1', undefined)).toBe('normal');
    expect(() => storyModeOfArea('999', 'AGT_NEW_EXTREME')).toThrow(/999.*AGT_NEW_EXTREME/);
  });
  it('chaque slug de la table est un STORY_MODE, et chaque STORY_MODE a son titre curé', () => {
    const titles = (modeTitlesData as { titles: Record<string, string> }).titles;
    for (const m of Object.values(STORY_MODE_BY_AREA_GROUP))
      expect(STORY_MODES.has(m), m).toBe(true);
    for (const m of STORY_MODES) expect(titles[m], m).toMatch(/^SYS_/);
  });
  it('Chaos Rift : titre curé sur la clé mal orthographiée du jeu', () => {
    expect((modeTitlesData as { titles: Record<string, string> }).titles.chaos_rift).toBe(
      'SYS_CAHOS_RIFT_TITLE',
    );
  });
});

describe('spawnGroupIds — positions CSV', () => {
  it('lit les 3 positions et ÉCLATE les CSV (95 donjons réels en portent)', () => {
    const d: Row = { SpawnID_Pos0: '401010011, 401010012', SpawnID_Pos1: '5', SpawnID_Pos2: '' };
    expect(spawnGroupIds(d)).toEqual(['401010011', '401010012', '5']);
  });

  it('colonnes absentes → aucun groupe (pas de crash)', () => {
    expect(spawnGroupIds({})).toEqual([]);
  });
});

describe('isFormationPool — un groupe multi-lignes est un pool de formations', () => {
  it('une ligne = une vague jouée telle quelle ; plusieurs = formations ALTERNATIVES', () => {
    expect(isFormationPool([])).toBe(false);
    expect(isFormationPool([{ ID0: 'a' }])).toBe(false);
    expect(isFormationPool([{ ID0: 'a' }, { ID0: 'b' }])).toBe(true);
  });
});

describe('spawnUnits — slots ID0..ID3', () => {
  it('lit les QUATRE slots (le bug historique de sources.ts ne lisait qu’ID0)', () => {
    const rows: Row[] = [{ ID0: 'a', ID1: 'b', ID2: 'c', ID3: 'd' }];
    expect(spawnUnits(rows)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('éclate les CSV et dédoublonne dans l’ordre des tables', () => {
    const rows: Row[] = [{ ID0: 'a, b' }, { ID0: 'b', ID1: 'c' }];
    expect(spawnUnits(rows)).toEqual(['a', 'b', 'c']);
  });
});

describe('dungeonSpawnedMonsters — traversée complète', () => {
  const spawnsByGroup = new Map<string, Row[]>([
    ['g1', [{ ID0: 'm1', ID1: 'm2' }]],
    ['g2', [{ ID0: 'm2, m3' }]],
  ]);

  it('donjon → groupes → unités, dédupliqué inter-groupes', () => {
    const d: Row = { SpawnID_Pos0: 'g1', SpawnID_Pos1: 'g2' };
    expect(dungeonSpawnedMonsters(d, spawnsByGroup)).toEqual(['m1', 'm2', 'm3']);
  });

  it('donjon absent → accumulateur rendu tel quel', () => {
    expect(dungeonSpawnedMonsters(undefined, spawnsByGroup)).toEqual([]);
  });

  it('`into` ACCUMULE sur plusieurs donjons (usage content-schedule)', () => {
    const acc: string[] = [];
    dungeonSpawnedMonsters({ SpawnID_Pos0: 'g1' }, spawnsByGroup, acc);
    dungeonSpawnedMonsters({ SpawnID_Pos0: 'g2' }, spawnsByGroup, acc);
    expect(acc).toEqual(['m1', 'm2', 'm3']);
  });

  it('groupe inconnu du donjon → ignoré sans bruit', () => {
    expect(dungeonSpawnedMonsters({ SpawnID_Pos0: 'inconnu' }, spawnsByGroup)).toEqual([]);
  });
});

describe('forcedUnitLevel — niveau imposé par le mode', () => {
  it('tour very hard : `RecommandLevel` du donjon, pour toutes les unités', () => {
    expect(forcedUnitLevel({ DungeonMode: 'DM_TOWER_VERY_HARD', RecommandLevel: '137' })).toBe(137);
  });

  it('tout autre mode, ou un very hard sans niveau : le spawn fait foi', () => {
    expect(forcedUnitLevel({ DungeonMode: 'DM_TOWER_HARD', RecommandLevel: '90' })).toBeUndefined();
    expect(forcedUnitLevel({ DungeonMode: 'DM_TOWER_VERY_HARD' })).toBeUndefined();
  });
});

describe('leagueSpawnGroupIds / leagueSpawnedMonsters — chaîne des world boss', () => {
  const spawnsByGroup = new Map<string, Row[]>([
    ['g1', [{ ID0: 'p1' }]],
    ['g2', [{ ID0: 'p2', ID1: 'p1' }]],
  ]);
  const dungeon: Row = { SpawnID_Pos0: 'g1' };

  it('groupes du donjon, puis la chaîne `ChangeSpawnGroupID` de la ligne, dédupliqués', () => {
    expect(leagueSpawnGroupIds({ ChangeSpawnGroupID: 'g1, g2' }, dungeon)).toEqual(['g1', 'g2']);
    expect(leagueSpawnGroupIds({}, dungeon)).toEqual(['g1']);
  });

  it('les monstres de TOUTE la chaîne, boss de phase 2 compris', () => {
    const acc = leagueSpawnedMonsters({ ChangeSpawnGroupID: 'g2' }, dungeon, spawnsByGroup);
    expect(acc).toEqual(['p1', 'p2']);
    // Le donjon seul ne voit que la phase 1 : c'est ce que content-schedule perdait.
    expect(dungeonSpawnedMonsters(dungeon, spawnsByGroup)).toEqual(['p1']);
  });
});

describe('readRewardRow — relevé des colonnes de RewardTemplet non lues', () => {
  const groups = new Map<string, Row[]>([
    ['s1', [{ Type: 'RT_ITEM', TypeID: 'it1', MinCount: '1', MaxCount: '2' }]],
  ]);

  it('une colonne inconnue non vide est relevée, la table lue reste entière', () => {
    const { table, unread, typeless } = readRewardRow(
      { ID: 'r1', Crystal: '50', StaticGroupID: 's1', ResearchCoin: '5' },
      groups,
    );
    expect(unread).toEqual(['ResearchCoin']);
    expect(typeless).toEqual([]);
    expect(table.crystal).toBe(50);
    expect(table.entries).toHaveLength(1);
  });

  it('une ligne qui ne porte QUE la colonne inconnue : table vide, colonne relevée', () => {
    const { table, unread } = readRewardRow({ ID: 'r2', GuildCoin: '20' }, groups);
    expect(table).toEqual({});
    expect(unread).toEqual(['GuildCoin']);
  });

  it('une ligne entièrement lue ne relève rien (l’ID est la clé, lu par construction)', () => {
    expect(readRewardRow({ ID: 'r3', CreditMin: '1', CreditMax: '3' }, groups).unread).toEqual([]);
  });
});

// ─── 2. Invariants sur la donnée committée ───────────────────────────────────

// Au BUILD, EncountersData est ÉCLATÉ : `dungeons` → encounters.json ;
// modes/rankOptions/geas → glossaries.json ; `rewardTables` → reward-tables.json
// (sorti du glossaire le 2026-07-23, cf. build.ts) ; les spawns inverses
// (MonsterEncounters) sont fusionnés dans chaque monstre de monsters.json.
const dungeons = encountersData as unknown as Record<string, DungeonRef>;
const glossaries = glossariesData as unknown as {
  rankOptions: Record<string, RankOption>;
  geas: Record<string, GuildRaidGeas>;
};
const rewardTables = rewardTablesData as unknown as Record<string, RewardTable>;
const monsters = monstersData as unknown as Record<string, { spawns?: MonsterSpawn[] }>;
const monsterIds = new Set(Object.keys(monsters));
const dungeonEntries = Object.entries(dungeons);

describe('encounters.json — invariants référentiels', () => {
  it('chaque monstre d’un donjon existe dans monsters.json', () => {
    const orphans: string[] = [];
    for (const [id, d] of dungeonEntries) {
      for (const m of d.monsters ?? []) {
        if (!monsterIds.has(m.id)) orphans.push(`${id} → ${m.id}`);
      }
    }
    expect(orphans).toEqual([]);
  });

  it('chaque réf de butin (reward/rewardWin/rewardLose) existe dans rewardTables', () => {
    const missing: string[] = [];
    for (const [id, d] of dungeonEntries) {
      for (const ref of [d.reward, d.rewardWin, d.rewardLose]) {
        if (ref && !rewardTables[ref]) missing.push(`${id} → ${ref}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('chaque geas de récompense (guild raid) existe dans le glossaire geas', () => {
    const missing: string[] = [];
    for (const [id, d] of dungeonEntries) {
      for (const g of d.geasRewards ?? []) {
        if (!glossaries.geas[g]) missing.push(`${id} → ${g}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('chaque option de palier (ranks) existe dans rankOptions', () => {
    const missing: string[] = [];
    for (const [id, d] of dungeonEntries) {
      for (const r of d.ranks ?? []) {
        for (const o of r.options ?? []) {
          if (!glossaries.rankOptions[o]) missing.push(`${id} → ${o}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('chaque récompense de palier (ranks[].reward) existe dans rewardTables', () => {
    const missing: string[] = [];
    for (const [id, d] of dungeonEntries) {
      for (const r of d.ranks ?? []) {
        if (r.reward && !rewardTables[r.reward]) missing.push(`${id} ${r.name} → ${r.reward}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('Dimensional Singularity : une seule échelle de rangs pour tous les donjons', () => {
    // La section « Ranks » de la page de catégorie lit l'échelle sur UN donjon
    // (`singularity-ranks.ts`) : elle n'est juste que si tous la partagent —
    // noms, seuils, niveaux, passifs et récompenses.
    const ladders = new Set(
      dungeonEntries
        .filter(([, d]) => d.mode === 'monad_battle_2' && d.ranks?.length)
        .map(([, d]) =>
          JSON.stringify(
            d.ranks!.map((r) => [r.name, r.damage, r.level, r.options, r.reward] as const),
          ),
        ),
    );
    expect(ladders.size).toBe(1);
  });

  it('vagues : tout-ou-rien par donjon, 1-based, non-décroissantes, counts ≥ 2', () => {
    // Contrat de `DungeonMonster.wave` : ÉMIS SEULEMENT si le donjon a
    // plusieurs groupes (absent = combat en une vague). La dédup est PAR
    // VAGUE (06/08/2026 — les vagues du calculateur) : un monstre répété DANS
    // sa vague porte `count` (≥ 2 quand présent, jamais 1 sérialisé), répété
    // sur plusieurs vagues il a une entrée par vague — un même (id, niveau)
    // ne se répète donc JAMAIS au sein d'une vague. Ce qui doit tenir en
    // plus : pas de mélange avec/sans dans un même donjon, valeurs ≥ 1,
    // ordre du tableau = ordre d'engagement (non-décroissant).
    const bad: string[] = [];
    for (const [id, d] of dungeonEntries) {
      const ms = (d.monsters ?? []) as DungeonMonster[];
      if (!ms.length) continue;
      const withWave = ms.filter((m) => m.wave !== undefined);
      if (withWave.length !== 0 && withWave.length !== ms.length) {
        bad.push(`${id} : mélange avec/sans wave`);
        continue;
      }
      let prev = 1;
      for (const m of withWave) {
        if (m.wave! < 1 || m.wave! < prev) {
          bad.push(`${id} : vague ${prev} → ${m.wave}`);
          break;
        }
        prev = m.wave!;
      }
      const seen = new Set<string>();
      for (const m of ms) {
        if (m.count !== undefined && m.count < 2) bad.push(`${id} : count ${m.count} sérialisé`);
        // Dans un pool, l'unité de dédup est la FORMATION (cf. test suivant).
        const key = `${m.wave ?? 1}|${m.formation ?? 0}|${m.id}|${m.level}`;
        if (seen.has(key)) bad.push(`${id} : doublon intra-vague ${key}`);
        seen.add(key);
      }
    }
    expect(bad).toEqual([]);
  });

  describe('formations alternatives — un pool n’est pas une vague (tour very hard)', () => {
    /** Formations d'un donjon : numéro → unités `id@niveau`, `count` déplié. */
    const formationsOf = (d: DungeonRef): string[][] => {
      const out: string[][] = [];
      for (const m of (d.monsters ?? []) as DungeonMonster[]) {
        if (m.formation === undefined) continue;
        const units = (out[m.formation - 1] ??= []);
        for (let i = 0; i < (m.count ?? 1); i++) units.push(`${m.id}@${m.level}`);
      }
      return out;
    };
    const pooled = dungeonEntries.filter(([, d]) =>
      ((d.monsters ?? []) as DungeonMonster[]).some((m) => m.formation !== undefined),
    );

    it('un pool aligne plusieurs formations, sans vague, un boss chacune', () => {
      // Le cas qui a révélé le défaut (40103001, very hard 1F) : les 12 lignes
      // du groupe sortaient aplaties en UNE vague de 35 entrées, trois adds
      // marqués « ×2 » parce qu'ils servent dans deux formations. La règle vaut
      // pour tout pool ; la composition exacte d'un étage, elle, suit les patchs.
      // (Le `count` DANS une formation est couvert par la parité avec
      // towers.json ci-dessous, qui le déplie.)
      const bad: string[] = [];
      for (const [id, d] of pooled) {
        const ms = d.monsters as DungeonMonster[];
        const formations = formationsOf(d);
        if (formations.length < 2) bad.push(`${id} : ${formations.length} formation(s)`);
        if (ms.some((m) => m.wave !== undefined)) bad.push(`${id} : vague dans un pool`);
        formations.forEach((_, i) => {
          const bosses = ms.filter((m) => m.formation === i + 1 && m.role === 'boss');
          if (bosses.length !== 1) bad.push(`${id} : formation ${i + 1}, ${bosses.length} boss`);
        });
      }
      expect(bad).toEqual([]);
    });

    it('émis sur les seuls étages very hard, tout-ou-rien, numéros 1..N en ordre', () => {
      // Un pool ailleurs que sur la tour very hard = donnée du jeu nouvelle :
      // les lecteurs (`encounterFormations`, picker du calculateur) sont à
      // revoir avant de laisser passer.
      expect(pooled.length).toBeGreaterThan(0);
      const bad: string[] = [];
      for (const [id, d] of pooled) {
        const ms = d.monsters as DungeonMonster[];
        if (d.mode !== 'tower_very_hard') bad.push(`${id} : pool en mode ${d.mode}`);
        if (ms.some((m) => m.formation === undefined)) bad.push(`${id} : mélange avec/sans`);
        let prev = 1;
        for (const m of ms) {
          const n = m.formation ?? 0;
          if (n !== prev && n !== prev + 1) bad.push(`${id} : formation ${prev} → ${n}`);
          prev = n;
        }
      }
      expect(bad).toEqual([]);
    });

    it('niveau des unités = niveau de l’étage (`RecommandLevel`, imposé par le client)', () => {
      // `CSpawnPack.InitializeTowerVeryHard` : le `Level<i>` du spawn ne compte
      // pas. Relation, pas valeur du jour : chaque monstre au `level` de SON étage.
      const floors = (towersData as unknown as TowersData).tower_very_hard.floors;
      const bad: string[] = [];
      for (const f of floors) {
        if (!f.level) bad.push(`${f.dungeon} : étage sans niveau`);
        for (const m of dungeons[f.dungeon]?.monsters ?? [])
          if (m.level !== f.level) bad.push(`${f.dungeon} : ${m.id} Lv${m.level} ≠ ${f.level}`);
      }
      expect(bad).toEqual([]);
    });

    it('mêmes formations que `towers.json` (`encounters`), étage par étage', () => {
      // Deux générateurs, UNE règle (`isFormationPool`) : ils ne peuvent plus
      // raconter deux compositions différentes du même étage.
      const floors = (towersData as unknown as TowersData).tower_very_hard.floors;
      expect(floors.map((f) => f.dungeon).sort()).toEqual(pooled.map(([id]) => id).sort());
      for (const f of floors) {
        const expected = (f.encounters ?? []).map((u) => u.map((x) => `${x.id}@${x.level}`).sort());
        const actual = formationsOf(dungeons[f.dungeon]).map((u) => [...u].sort());
        expect(actual, f.dungeon).toEqual(expected);
      }
    });
  });

  it('spawns inverses : chaque spawn d’un monstre pointe un donjon extrait', () => {
    const orphans: string[] = [];
    for (const [mid, m] of Object.entries(monsters)) {
      for (const s of m.spawns ?? []) {
        if (!dungeons[s.dungeon]) orphans.push(`${mid} → ${s.dungeon}`);
      }
    }
    expect(orphans).toEqual([]);
  });

  it('cohérence aller-retour : un monstre listé par un donjon a le spawn inverse', () => {
    const missing: string[] = [];
    for (const [id, d] of dungeonEntries) {
      // ARCHIVE (`retired`, posé par la rétention de promote) : le jeu a retiré
      // ce donjon, les spawns de ses monstres — recalculés sur le présent — ne
      // pointent légitimement plus vers lui. L'invariant ne vaut que pour le
      // contenu VIVANT.
      if (d.retired) continue;
      for (const m of d.monsters ?? []) {
        const spawns = monsters[m.id]?.spawns ?? [];
        if (!spawns.some((s) => s.dungeon === id)) missing.push(`${id} → ${m.id}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('un `group` est partagé par ≥ 1 donjon et ne mélange pas les modes de contenu', () => {
    // Un même combat à plusieurs difficultés reste dans la même famille de
    // mode (guild_raid_* / tower_* …) : un `group` qui traverserait deux
    // contenus différents casserait BossEncounters (sélecteur de difficulté).
    const byGroup = new Map<string, DungeonRef[]>();
    for (const d of Object.values(dungeons)) {
      if (d.group) byGroup.set(d.group, [...(byGroup.get(d.group) ?? []), d]);
    }
    expect(byGroup.size).toBeGreaterThan(0);
    const mixed: string[] = [];
    for (const [g, refs] of byGroup) {
      const families = new Set(refs.map((r) => r.mode.split('_')[0]));
      if (families.size > 1) mixed.push(`${g} : ${[...families].join(', ')}`);
    }
    expect(mixed).toEqual([]);
  });
});

// ─── 3. Contextes de nœud (Monad Gate, infiltration) ─────────────────────────

/** Clé d'un contexte de combat : niveau + adv (PV, ATK, DEF, VIT). */
const ctxKey = (level: number | undefined, adv: DungeonRef['adv']): string =>
  `${level ?? 0}|${adv?.hp ?? 0}|${adv?.atk ?? 0}|${adv?.def ?? 0}|${adv?.spd ?? 0}`;

describe('encounters.json — paliers de Monad Gate et adv d’infiltration', () => {
  it('un palier de Monad Gate a un niveau, ni nom, ni stage, ni PV, et aucun doublon', () => {
    const bad: string[] = [];
    for (const [id, d] of dungeonEntries) {
      if (d.mode !== 'monad_battle_1' || !d.ranks) continue;
      const keys = d.ranks.map((r) => ctxKey(r.level, r.adv));
      if (new Set(keys).size !== keys.length) bad.push(`${id} : doublon`);
      for (const r of d.ranks)
        if (!r.level || r.name !== undefined || r.stage !== undefined || r.hp !== undefined)
          bad.push(`${id} : ${JSON.stringify(r)}`);
    }
    expect(bad).toEqual([]);
  });

  it('`advLinked` ne se pose que sur un donjon d’infiltration qui a une adv', () => {
    const bad = dungeonEntries
      .filter(([, d]) => d.advLinked && (d.mode !== 'irregular_infiltrate' || !d.adv))
      .map(([id]) => id);
    expect(bad).toEqual([]);
  });
});

describe('encounters.json — Infiltration Operation rangée étage → zone → combat', () => {
  const infil = dungeonEntries.filter(([, d]) => d.mode === 'irregular_infiltrate');

  it('chaque combat porte un étage 1..3, plus de `floor` ; zone et nœud ensemble, l’événement sinon', () => {
    expect(infil.length).toBeGreaterThan(0);
    const bad: string[] = [];
    for (const [id, d] of infil) {
      const i = d.infiltration;
      if (d.floor !== undefined) bad.push(`${id} : floor`);
      if (!i || ![1, 2, 3].includes(i.floor)) {
        bad.push(`${id} : étage`);
        continue;
      }
      if ((i.zone === undefined) !== (i.node === undefined)) bad.push(`${id} : zone/nœud`);
      if ((i.event !== undefined) !== (i.zone === undefined)) bad.push(`${id} : événement`);
    }
    expect(bad).toEqual([]);
  });

  it('45 combats de nœud, 17 combats d’événement ; 3, 5 et 8 zones aux étages 1, 2, 3', () => {
    expect(infil.filter(([, d]) => d.infiltration?.zone !== undefined)).toHaveLength(45);
    expect(infil.filter(([, d]) => d.infiltration?.event !== undefined)).toHaveLength(17);
    const maxZone = new Map<number, number>();
    for (const [, d] of infil) {
      const i = d.infiltration;
      if (i?.zone !== undefined) maxZone.set(i.floor, Math.max(maxZone.get(i.floor) ?? 0, i.zone));
    }
    expect([1, 2, 3].map((f) => maxZone.get(f))).toEqual([3, 5, 8]);
  });
});

const HAS_GAME_TABLES = !tablesStamp([
  'MonadGateNodeTemplet',
  'IrregularInfiltrateNodeTemplet',
  'IrregularInfiltrateAreaTemplet',
  'IrregularInfiltrateEventTemplet',
]).includes('absent');

/** Adv d'une ligne de nœud, au format de `DungeonAdv` (zéros absents). */
const advOfRow = (r: Row): DungeonRef['adv'] => {
  const adv: NonNullable<DungeonRef['adv']> = {};
  const n = (k: string) => Number(r[`SpawnAdvantageRate_${k}`] ?? 0);
  if (n('HP')) adv.hp = n('HP');
  if (n('Atk')) adv.atk = n('Atk');
  if (n('Def')) adv.def = n('Def');
  if (n('Spd')) adv.spd = n('Spd');
  return Object.keys(adv).length ? adv : undefined;
};

describe.skipIf(!HAS_GAME_TABLES)('contextes de nœud — rejoints aux tables du jeu', () => {
  it('Monad Gate : un palier par couple (niveau, adv) distinct des nœuds qui mènent au donjon', () => {
    // Les deux chemins du client : Row1..Row10 → stage → DungeonID, et nœud
    // d'événement → événement MGET_BATTLE (le combat garde le nœud hôte).
    const stages = new Map<string, Row[]>();
    for (const r of loadTable('MonadGateNodeStageTemplet'))
      stages.set(r.GroupID ?? '', [...(stages.get(r.GroupID ?? '') ?? []), r]);
    const events = new Map<string, Row[]>();
    for (const r of loadTable('MonadGateEventTemplet'))
      events.set(r.EventGroupID ?? '', [...(events.get(r.EventGroupID ?? '') ?? []), r]);
    const expected = new Map<string, Set<string>>();
    const add = (did: string | undefined, key: string) => {
      if (!did || dungeons[did]?.mode !== 'monad_battle_1') return;
      expected.set(did, (expected.get(did) ?? new Set()).add(key));
    };
    for (const n of loadTable('MonadGateNodeTemplet')) {
      const key = ctxKey(Number(n.MonadGateStageLevel ?? 0), advOfRow(n));
      for (let i = 1; i <= 10; i++)
        for (const s of stages.get(n[`Row${i}`] ?? '') ?? []) {
          add(s.DungeonID, key);
          if (s.NodeType === 'MGNT_EVENT')
            for (const ev of events.get(s.EventGroupID ?? '') ?? [])
              if (ev.EventType === 'MGET_BATTLE') add(ev.DungeonID, key);
        }
    }
    expect(expected.size).toBeGreaterThan(0);
    const diff: string[] = [];
    for (const [id, d] of dungeonEntries) {
      if (d.mode !== 'monad_battle_1') continue;
      const want = [...(expected.get(id) ?? [])].sort();
      const got = (d.ranks ?? []).map((r) => ctxKey(r.level, r.adv)).sort();
      if (JSON.stringify(want) !== JSON.stringify(got)) diff.push(id);
    }
    expect(diff).toEqual([]);
  });

  it('infiltration : l’adv du nœud seul, `advLinked` si et seulement si un nœud lié a une adv', () => {
    const nodes = loadTable('IrregularInfiltrateNodeTemplet');
    const byId = new Map(nodes.map((n) => [n.ID, n]));
    const node = new Map(nodes.filter((n) => n.NodeDungeonID).map((n) => [n.NodeDungeonID, n]));
    expect(node.size).toBeGreaterThan(0);
    const bad: string[] = [];
    for (const [id, d] of dungeonEntries) {
      if (d.mode !== 'irregular_infiltrate') continue;
      const n = node.get(id);
      if (!n) continue;
      if (ctxKey(0, d.adv) !== ctxKey(0, advOfRow(n))) bad.push(`${id} : adv`);
      const linked = splitCsv(n.LinkNode ?? '').some((l) => {
        const ln = byId.get(l);
        return ln !== undefined && advOfRow(ln) !== undefined;
      });
      if (Boolean(d.advLinked) !== linked) bad.push(`${id} : advLinked`);
    }
    expect(bad).toEqual([]);
  });

  it('Infiltration Operation : étage, zone et nœud d’un combat de nœud, étage et texte d’un événement', () => {
    // Rang de la zone dans son étage, dans l'ordre de la table des zones.
    const rank = new Map<string, number>();
    const count = new Map<string, number>();
    for (const a of loadTable('IrregularInfiltrateAreaTemplet')) {
      const n = (count.get(a.FloorID ?? '') ?? 0) + 1;
      count.set(a.FloorID ?? '', n);
      rank.set(`${a.FloorID}|${a.ID}`, n);
    }
    const node = new Map<string, Row>();
    for (const n of loadTable('IrregularInfiltrateNodeTemplet'))
      if (n.NodeDungeonID && !node.has(n.NodeDungeonID)) node.set(n.NodeDungeonID, n);
    const event = new Map<string, Row>();
    for (const e of loadTable('IrregularInfiltrateEventTemplet'))
      if (e.EventType === 'BATTLE' && e.DungeonID && !event.has(e.DungeonID))
        event.set(e.DungeonID, e);
    const tsys = loadTextIndex('TextSystem');
    const bad: string[] = [];
    let seen = 0;
    for (const [id, d] of dungeonEntries) {
      if (d.mode !== 'irregular_infiltrate') continue;
      seen++;
      const n = node.get(id);
      const e = event.get(id);
      const want = n
        ? {
            floor: Number(n.FloorID),
            zone: rank.get(`${n.FloorID}|${n.AreaID}`),
            node: Number(n.ID),
          }
        : e
          ? { floor: Number(e.FloorID), event: resolveText(tsys, e.NameID).en }
          : undefined;
      const i = d.infiltration;
      const got = i && (i.event ? { floor: i.floor, event: i.event.en } : i);
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(id);
    }
    expect(seen).toBe(62);
    expect(bad).toEqual([]);
  });
});
