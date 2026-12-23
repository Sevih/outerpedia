/**
 * Générateur SOLVER — `team-bosses.json` : les boss des cinq modes de l'écran
 * Teams de gear-solver (mode › boss › teams), et leurs fenêtres d'ouverture pour
 * le badge « Live now ». Ajout du 16/12/2026, `schema` inchangé (fichier
 * facultatif côté gear-solver : sans lui, l'écran n'a pas de boss).
 *
 * Tout vient des tables (un boss sans guide sur le site figure aussi) :
 *   - World Boss : un boss par `WorldBossTemplet.BossID` (id stable : Ragnakeus
 *     revient sept fois avec le même), nom du monstre, bannière
 *     `RollingBannerImage` (celle des guides), une fenêtre par saison
 *     (`StartDate` → `EndDate`, mêmes bornes que `content-schedule.json`) ;
 *   - Guild Raid : un boss par raid, id = clé de titre `TitleStr`
 *     (`SYS_GUILD_RAID_S3`…, stable d'une saison à l'autre), nom = ce titre,
 *     bannière `BannerImage`, une fenêtre par saison (`StartDate` → `EndDate`) ;
 *   - Dimensional Singularity : un boss par monstre (clair et sombre séparés,
 *     même nom en jeu : `element` les distingue), vignette de la table, une
 *     fenêtre par JOUR de combat (`singularityBossWindows`) ;
 *   - Chaos Rift : un boss par donjon (le monstre `*_BOSS_*` qu'il fait
 *     apparaître), image du bouton du donjon ; tirage aléatoire à chaque run,
 *     donc `windows: []` ;
 *   - Pursuit Operation (ajout 20/12/2026) : un boss par groupe de difficultés
 *     (`IrregularChaseTemplet.GroupID`), ouvert à la demande, donc `windows: []`.
 *
 * `lineups` (ajout 20/12/2026) : nomme le boss d'une équipe ENREGISTRÉE en jeu
 * (Lineup Record). Le jeu ne garde qu'un numéro par équipe, propre au mode :
 *   - `singularity` : `SingularBossGroupID` (`WSSingularitySaveDeckData.BossGroupID`) ;
 *   - `worldBoss` : `DungeonID` de la ligue ; son boss se lit par la SAISON
 *     (`WorldBossID` → `WorldBossTemplet.BossID`), pas par la colonne `BossID` de
 *     la ligue : elle porte le monstre de la ligue, et celle du Primordial
 *     Sentinel (55100001…) désigne celui de Harshna sur ses saisons récentes ;
 *   - `guildRaid` : `GuildRaidGradeID` ; le grade dit le raid, le boss affronté
 *     (principal ou secondaire) et son palier ;
 *   - `pursuit` : `IrregularChaseTemplet.ID` ; nom du donjon, difficulté
 *     comprise, comme le titre du jeu. Élément et portrait du monstre que le
 *     donjon fait apparaître : `BossID` de la table est le modèle d'affichage,
 *     d'un autre élément.
 * `boss` = `id` d'un boss du mode ; un numéro sans boss jette.
 *
 * `worldBossSeasons` (ajout 23/12/2026) : les règles d'équipe du World Boss, par
 * saison et par ligue (`WorldBossLeagueTemplet`) — nombre d'équipes, bonus de
 * Combat Power des quatre emplacements de supporters, dégâts de K. Entiers bruts
 * des tables, comme le client les lit (`CWorldBoss.InitSupportTeam`).
 *
 * Images : chemins sous `images/` sans extension (`<R2>/images/<chemin>.webp`).
 * La collecte d'assets lit ce fichier pour les bannières `ui/guides/` (même
 * namespace que les icônes de guides) ; `ui/singularity/` et
 * `ui/chaos-rift/boss/` sont collectés depuis singularity.json et
 * chaos-rift.json, mêmes sprites.
 */
import type { ChaosRiftFile } from './chaos-rift';
import type { SingularityData } from './singularity';
import { buildBosses } from './bosses';
import { isoUtc } from './content-schedule';
import { dungeonSpawnedMonsters } from './encounters';
import { groupBy, indexBy, loadTable, num, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';

export interface TeamBossWindow {
  /** ISO UTC. */
  start: string;
  /** ISO UTC, exclusive. */
  end: string;
}

export interface TeamBoss {
  /** Stable, unique DANS le mode. */
  id: string;
  name: string;
  /** Élément du monstre (`light`, `dark`…), absent pour un raid. */
  element?: string;
  /** Chemin sous `images/`, sans extension. */
  image: string;
  /** Fenêtres connues, triées ; `[]` = pas de rotation. */
  windows: TeamBossWindow[];
}

export type TeamBossModeId =
  'world-boss' | 'guild-raid' | 'chaos-rift' | 'dimensional-singularity' | 'pursuit-operation';

export interface TeamBossMode {
  /** Slug de la catégorie de guides du site ; Pursuit Operation n'en est qu'une partie. */
  id: TeamBossModeId;
  name: string;
  /** Chemin sous `images/`, sans extension (icône de catégorie du site). */
  icon: string;
  bosses: TeamBoss[];
}

/** Boss d'une équipe enregistrée en jeu, par numéro du jeu (cf. en-tête). */
export interface TeamBossLineups {
  singularity: Record<string, { boss: string }>;
  /** `league` = nom de la ligue, saison la plus récente. */
  worldBoss: Record<string, { boss: string; league: string }>;
  /** `name` = boss affronté, `boss` = le raid. */
  guildRaid: Record<string, { boss: string; name: string; grade: number }>;
  /** `image` : chemin sous `images/`, sans extension. */
  pursuit: Record<
    string,
    { boss: string; difficulty: string; name: string; element: string; image: string }
  >;
}

/** Emplacement de supporter : `{}` = sans bonus, sinon une classe OU un élément. */
export interface WorldBossSupporterSlot {
  /** `CCT_*` brut. */
  class?: string;
  /** `CET_*` brut. */
  element?: string;
  /** Bonus de Combat Power, en millièmes (800 = ×1,8). */
  rate?: number;
}

export interface WorldBossLeague {
  /** `WorldBossLeagueTemplet.ID` : `WorldBossInfo.LeagueID` du compte. */
  id: string;
  /** 1 = la plus basse. */
  level: number;
  /** Clé de `lineups.worldBoss`. */
  dungeon: string;
  name: string;
  /** Équipes de quatre héros qui se relaient. */
  teams: 1 | 2;
  /** Dégâts de K par étoile possédée, en dix-millièmes (15 = 0,15 %). */
  starRate: number;
  /** Plancher des dégâts de K ; dégâts FIXES dans une ligue sans supporters. */
  minDamage: number;
  /** Les quatre emplacements, dans l'ordre du jeu ; absent = ligue sans supporters. */
  supporters?: WorldBossSupporterSlot[];
}

export interface WorldBossSeason {
  season: number;
  /** `id` d'un boss du mode `world-boss`. */
  boss: string;
  /** ISO UTC. */
  start: string;
  /** Fin des COMBATS (`RewardDate`), exclusive ; `windows` va jusqu'à `EndDate`. */
  end: string;
  leagues: WorldBossLeague[];
}

export interface TeamBossesFile {
  modes: TeamBossMode[];
  lineups: TeamBossLineups;
  worldBossSeasons: WorldBossSeason[];
}

/** Modes de l'écran, icônes de catégorie du site (`GUIDE_CATEGORIES`, pool éditorial). */
const MODES: Record<TeamBossModeId, { name: string; icon: string }> = {
  'world-boss': { name: 'World Boss', icon: 'ui/guides/CM_Adventure_WorldBoss' },
  'guild-raid': { name: 'Guild Raid', icon: 'ui/guides/CM_Lobby_Sub_Guild' },
  'chaos-rift': { name: 'Chaos Rift', icon: 'ui/guides/CM_Irregular_Annihilate' },
  'dimensional-singularity': {
    name: 'Dimensional Singularity',
    icon: 'ui/guides/CM_Gate_Icon_Monad',
  },
  'pursuit-operation': {
    name: 'Pursuit Operation',
    icon: 'ui/guides/CM_Irregular_Infiltrate',
  },
};

/** Nom des difficultés de Pursuit Operation (`DungeonDifficult`). */
const PURSUIT_DIFFICULTY: Record<string, string> = {
  '1': 'SYS_DUNGEON_DIFFICULTY_NORMAL',
  '2': 'SYS_DUNGEON_DIFFICULTY_HARD',
  '3': 'SYS_TAP_DIFFICULTY_VERY_HARD',
};

/** Semaines de rotation Singularity déroulées depuis l'ancre (deux ans). */
export const SINGULARITY_WEEKS = 104;

const DAY_MS = 86_400_000;

/**
 * Boss de chaque jour de combat d'une semaine : MÊME règle que le site
 * (`bossesByDay`, src/lib/data/singularity.ts, décision de sevih du 15/10) —
 * dans l'ordre `order`, le dernier tient les jours restants.
 */
function bossesByDay<T extends { order: number }>(bosses: T[], battleDays: number): T[] {
  const ordered = [...bosses].sort((a, b) => a.order - b.order);
  if (!ordered.length) return [];
  return Array.from({ length: battleDays }, (_, i) => ordered[Math.min(i, ordered.length - 1)]);
}

/**
 * Jours de combat de chaque boss Singularity (clé : id du monstre), sur
 * `weeks` semaines depuis l'ancre (jours UTC, comme le site). Deux jours
 * consécutifs du même boss forment une seule fenêtre. Pur : exporté pour le test.
 */
export function singularityBossWindows(
  data: Pick<SingularityData, 'schedule' | 'groups'>,
  weeks = SINGULARITY_WEEKS,
): Map<string, TeamBossWindow[]> {
  const out = new Map<string, TeamBossWindow[]>();
  const { anchor, battleDays } = data.schedule;
  const groups = data.groups;
  if (!anchor || !groups.length) return out;
  const anchorIndex = groups.findIndex((g) => g.id === anchor.group);
  if (anchorIndex < 0) {
    throw new Error(`team-bosses : l'ancre Singularity désigne le groupe ${anchor.group}, absent`);
  }
  const anchorMs = Date.parse(`${anchor.date}T00:00:00Z`);
  const iso = (ms: number): string => new Date(ms).toISOString().replace('.000Z', 'Z');
  for (let w = 0; w < weeks; w++) {
    const group = groups[(anchorIndex + w) % groups.length];
    bossesByDay(group.bosses, battleDays).forEach((boss, i) => {
      const id = boss.monsters[0];
      if (!id) return;
      const start = anchorMs + (w * 7 + i) * DAY_MS;
      const list = out.get(id) ?? [];
      const last = list[list.length - 1];
      if (last && last.end === iso(start)) last.end = iso(start + DAY_MS);
      else list.push({ start: iso(start), end: iso(start + DAY_MS) });
      out.set(id, list);
    });
  }
  return out;
}

/**
 * Boss et ligue de chaque donjon de World Boss. Un donjon revient d'une saison à
 * l'autre : toujours le même boss, sinon le numéro ne suffit plus à le nommer et
 * le build jette ; la ligue est celle de la saison la plus récente (les ligues
 * ont été renommées). Pur : exporté pour le test.
 */
export function worldBossLineups(
  seasons: Row[],
  leagues: Row[],
  leagueName: (key: string) => string,
): TeamBossLineups['worldBoss'] {
  const seasonById = indexBy(seasons);
  const rows = leagues
    .flatMap((l) => {
      const season = seasonById.get(l.WorldBossID ?? '');
      return season?.BossID && season.StartDate && l.DungeonID
        ? [{ dungeon: l.DungeonID, boss: season.BossID, start: isoUtc(season.StartDate), l }]
        : [];
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  const out: TeamBossLineups['worldBoss'] = {};
  for (const { dungeon, boss, l } of rows) {
    const known = out[dungeon];
    if (known && known.boss !== boss)
      throw new Error(`team-bosses : donjon ${dungeon} partagé par ${known.boss} et ${boss}`);
    out[dungeon] = { boss, league: leagueName(l.LeagueName ?? '') };
  }
  return out;
}

const SUPPORTER_SLOTS = 4;

/** Les emplacements de supporters d'une ligue ; jette sur une règle inconnue. */
function supporterSlots(l: Row): WorldBossSupporterSlot[] {
  const fail = (why: string): never => {
    throw new Error(`team-bosses : ligue de World Boss ${l.ID}, ${why}`);
  };
  const [types, values, rates] = [l.BonusCheckTypePos, l.BonusCheckValuePos, l.BonusRatePos].map(
    (cell) => (cell ?? '').split(',').map((v) => v.trim()),
  );
  if ([types, values, rates].some((list) => list.length !== SUPPORTER_SLOTS))
    fail(`${SUPPORTER_SLOTS} bonus d'emplacement attendus`);
  return types.map((type, i) => {
    if (type === 'NONE') return {};
    const value = values[i];
    const rate = Number(rates[i]);
    if (!Number.isInteger(rate) || rate <= 0) fail(`taux « ${rates[i]} »`);
    if (type === 'CHARACTER_CLASS_TYPE' && /^CCT_(?!NONE)/.test(value))
      return { class: value, rate };
    if (type === 'CHARACTER_ELEMENT_TYPE' && /^CET_(?!NONE)/.test(value))
      return { element: value, rate };
    return fail(`condition ${type} « ${value} »`);
  });
}

/**
 * Saisons de World Boss, triées par début, avec les règles de chaque ligue. Pur :
 * exporté pour le test.
 */
export function worldBossSeasons(
  seasons: Row[],
  leagues: Row[],
  leagueName: (key: string) => string,
): WorldBossSeason[] {
  const leaguesOf = groupBy(leagues, 'WorldBossID');
  return seasons
    .filter((s) => s.ID && s.BossID && s.StartDate)
    .map((s) => ({
      season: num(s.ID),
      boss: s.BossID as string,
      start: isoUtc(s.StartDate),
      end: isoUtc(s.RewardDate),
      leagues: (leaguesOf.get(s.ID as string) ?? [])
        .map((l): WorldBossLeague => ({
          id: l.ID ?? '',
          level: num(l.Level),
          dungeon: l.DungeonID ?? '',
          name: leagueName(l.LeagueName ?? ''),
          teams: l.UseSecondDeck === 'True' ? 2 : 1,
          starRate: num(l.BonusStarRate),
          minDamage: num(l.SupportorDamage),
          ...(l.UseSupportorDeck === 'True' ? { supporters: supporterSlots(l) } : {}),
        }))
        .sort((a, b) => a.level - b.level),
    }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Construit le fichier. `singularity` et `chaosRift` viennent des générateurs
 * du MÊME build (mêmes ancre et groupes que les fichiers du site).
 */
export function buildTeamBosses(inputs: {
  singularity: SingularityData;
  chaosRift: ChaosRiftFile;
}): TeamBossesFile {
  const sys = loadTextIndex('TextSystem');
  const byStart = (a: TeamBossWindow, b: TeamBossWindow): number => a.start.localeCompare(b.start);

  // ---- World Boss ----
  const wbRows = loadTable('WorldBossTemplet').filter((r) => r.BossID && r.StartDate);
  const wbIds = [...new Set(wbRows.map((r) => r.BossID as string))];
  const monsters = buildBosses([
    ...wbIds,
    ...inputs.singularity.groups.flatMap((g) => g.bosses.map((b) => b.monsters[0] ?? '')),
  ]);
  const wb = new Map<string, TeamBoss>();
  for (const r of [...wbRows].sort((a, b) =>
    isoUtc(a.StartDate).localeCompare(isoUtc(b.StartDate)),
  )) {
    const id = r.BossID as string;
    const boss = wb.get(id) ?? {
      id,
      name: monsters[id]?.name.en ?? id,
      ...(monsters[id]?.element ? { element: monsters[id].element } : {}),
      image: '',
      windows: [],
    };
    // La bannière de la saison la plus récente l'emporte.
    if (r.RollingBannerImage) boss.image = `ui/guides/${r.RollingBannerImage}`;
    boss.windows.push({ start: isoUtc(r.StartDate), end: isoUtc(r.EndDate) });
    wb.set(id, boss);
  }

  // ---- Guild Raid ----
  const gr = new Map<string, TeamBoss>();
  const grRows = loadTable('GuildRaidTemplet').filter((r) => r.TitleStr && r.StartDate);
  for (const r of [...grRows].sort((a, b) =>
    isoUtc(a.StartDate).localeCompare(isoUtc(b.StartDate)),
  )) {
    const id = r.TitleStr as string;
    const boss = gr.get(id) ?? { id, name: '', image: '', windows: [] };
    const title = resolveText(sys, id).en;
    if (title) boss.name = title;
    if (r.BannerImage) boss.image = `ui/guides/${r.BannerImage}`;
    boss.windows.push({ start: isoUtc(r.StartDate), end: isoUtc(r.EndDate) });
    gr.set(id, boss);
  }

  // ---- Dimensional Singularity ----
  const dsWindows = singularityBossWindows(inputs.singularity);
  const ds = new Map<string, TeamBoss>();
  for (const g of inputs.singularity.groups) {
    for (const b of g.bosses) {
      const id = b.monsters[0];
      if (!id || ds.has(id)) continue;
      ds.set(id, {
        id,
        name: monsters[id]?.name.en ?? id,
        ...(monsters[id]?.element ? { element: monsters[id].element } : {}),
        image: b.thumbnail ? `ui/singularity/${b.thumbnail}` : '',
        windows: dsWindows.get(id) ?? [],
      });
    }
  }

  // ---- Chaos Rift ----
  const dungeonById = indexBy(loadTable('DungeonTemplet'));
  const spawnsByGroup = groupBy(loadTable('DungeonSpawnTemplet'), 'GroupID');
  const monsterById = indexBy(loadTable('MonsterTemplet'));
  const crImage = new Map<string, string>();
  for (const g of Object.values(inputs.chaosRift.groups))
    for (const w of g.waves)
      for (const c of w.choices)
        if (c.image && !crImage.has(c.dungeon)) crImage.set(c.dungeon, c.image);
  const crBossOf = new Map<string, string>();
  for (const dungeonId of Object.keys(inputs.chaosRift.dungeons)) {
    const spawned = dungeonSpawnedMonsters(dungeonById.get(dungeonId), spawnsByGroup);
    const boss = spawned.find((m) => /BOSS/.test(monsterById.get(m)?.Type ?? ''));
    if (boss) crBossOf.set(dungeonId, boss);
    else console.warn(`⚠ team-bosses : aucun boss dans le donjon du Chaos Rift ${dungeonId}`);
  }
  const crMonsters = buildBosses(crBossOf.values());
  const cr: TeamBoss[] = Object.keys(inputs.chaosRift.dungeons)
    .sort()
    .map((dungeonId) => {
      const m = crMonsters[crBossOf.get(dungeonId) ?? ''];
      const image = crImage.get(dungeonId);
      return {
        id: dungeonId,
        name: m?.name.en ?? dungeonId,
        ...(m?.element ? { element: m.element } : {}),
        image: image ? `ui/chaos-rift/boss/${image}` : '',
        windows: [],
      };
    });

  // ---- Équipes enregistrées en jeu ----
  const bossOfDungeon = (dungeonId: string): string => {
    const spawned = dungeonSpawnedMonsters(dungeonById.get(dungeonId), spawnsByGroup);
    const boss = spawned.find((m) => /BOSS/.test(monsterById.get(m)?.Type ?? ''));
    if (!boss) throw new Error(`team-bosses : aucun boss dans le donjon ${dungeonId}`);
    return boss;
  };
  const raidById = indexBy(loadTable('GuildRaidTemplet'));
  const grades = loadTable('GuildRaidGradeTemplet');
  const chases = loadTable('IrregularChaseTemplet');
  const lineupMonsters = buildBosses(
    [...grades.map((g) => g.BossDungeonID), ...chases.map((c) => c.DungeonID)].map((d) =>
      bossOfDungeon(d ?? ''),
    ),
  );
  const lineups: TeamBossLineups = {
    singularity: {},
    worldBoss: worldBossLineups(
      loadTable('WorldBossTemplet'),
      loadTable('WorldBossLeagueTemplet'),
      (key) => resolveText(sys, key).en,
    ),
    guildRaid: {},
    pursuit: {},
  };
  for (const g of loadTable('SingularityDungeonGroupTemplet')) {
    if (!g.SingularBossGroupID) continue;
    const boss = dungeonSpawnedMonsters(dungeonById.get(g.DungeonID ?? ''), spawnsByGroup)[0] ?? '';
    const known = lineups.singularity[g.SingularBossGroupID];
    if (known && known.boss !== boss)
      throw new Error(`team-bosses : groupe Singularity ${g.SingularBossGroupID} à deux boss`);
    lineups.singularity[g.SingularBossGroupID] = { boss };
  }
  for (const g of grades)
    lineups.guildRaid[g.ID] = {
      boss: raidById.get(g.GuildRaidID ?? '')?.TitleStr ?? '',
      name: lineupMonsters[bossOfDungeon(g.BossDungeonID ?? '')]?.name.en ?? '',
      grade: num(g.Grade),
    };
  const po = new Map<string, TeamBoss>();
  for (const c of chases) {
    const monster = lineupMonsters[bossOfDungeon(c.DungeonID ?? '')];
    const id = c.GroupID ?? '';
    const boss: TeamBoss = {
      id,
      name: monster?.name.en ?? '',
      ...(monster?.element ? { element: monster.element } : {}),
      image: monster ? `ui/boss/MT_${monster.icon}` : '',
      windows: [],
    };
    const known = po.get(id);
    if (known && (known.name !== boss.name || known.element !== boss.element))
      throw new Error(`team-bosses : groupe Pursuit Operation ${id} à deux boss`);
    if (!known) po.set(id, boss);
    lineups.pursuit[c.ID] = {
      boss: id,
      difficulty: resolveText(sys, PURSUIT_DIFFICULTY[c.DungeonDifficult ?? ''] ?? '').en,
      name: resolveText(sys, dungeonById.get(c.DungeonID ?? '')?.NameID ?? '').en,
      element: monster?.element ?? '',
      image: monster ? `ui/boss/MT_${monster.icon}` : '',
    };
  }
  const missing = [...wb.values(), ...gr.values(), ...ds.values(), ...cr, ...po.values()].filter(
    (b) => !b.id || !b.name || !b.image,
  );
  if (missing.length) {
    throw new Error(
      `team-bosses : boss sans nom ou sans image — ${missing.map((b) => b.id).join(', ')}`,
    );
  }
  const orphans = [
    ...Object.entries(lineups.singularity).filter(([, l]) => !ds.has(l.boss)),
    ...Object.entries(lineups.worldBoss).filter(([, l]) => !wb.has(l.boss) || !l.league),
    ...Object.entries(lineups.guildRaid).filter(([, l]) => !gr.has(l.boss) || !l.name || !l.grade),
    ...Object.entries(lineups.pursuit).filter(
      ([, l]) => !l.difficulty || !l.name.endsWith(`(${l.difficulty})`) || !l.element || !l.image,
    ),
  ];
  if (orphans.length)
    throw new Error(
      `team-bosses : équipe enregistrée sans boss ou sans nom — ${orphans.map(([id]) => id).join(', ')}`,
    );

  const mode = (id: TeamBossModeId, bosses: TeamBoss[]): TeamBossMode => ({
    id,
    ...MODES[id],
    bosses: bosses.map((b) => ({ ...b, windows: [...b.windows].sort(byStart) })),
  });
  return {
    modes: [
      mode('world-boss', [...wb.values()]),
      mode('guild-raid', [...gr.values()]),
      mode('chaos-rift', cr),
      mode(
        'dimensional-singularity',
        [...ds.values()].sort((a, b) => a.id.localeCompare(b.id)),
      ),
      mode('pursuit-operation', [...po.values()]),
    ],
    lineups,
    worldBossSeasons: worldBossSeasons(
      loadTable('WorldBossTemplet'),
      loadTable('WorldBossLeagueTemplet'),
      (key) => resolveText(sys, key).en,
    ),
  };
}
