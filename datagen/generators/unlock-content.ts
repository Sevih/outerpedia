/**
 * Générateur — CONDITIONS DE DÉBLOCAGE des contenus (`unlock-content.json`).
 *
 * Sert le guide « Unlocking Content » : pour chaque `ContentType` verrouillé
 * (ContentLockTemplet), résout le nom joueur du mode et les stages requis.
 * Port TS de l'ancien script Python (oracle), réduit aux champs consommés.
 *
 *   ContentLockTemplet.UnLockConditionValue → DungeonTemplet (stage + nom)
 *     → AreaTemplet (saison/épisode pour le libellé de stage, marqueur Hard)
 *   TextSystem["SYS_CONTENS_LOCK_<CT>"]     → lockScreenName (nom PRIMAIRE)
 *   ContentLockTemplet.TextID               → officialName   (repli)
 *   ContentLockTemplet.LockTextID           → lockText (texte de l'écran de verrouillage)
 *   IrregularInfiltrate{Node,Floor}Templet  → floor (stage requis = fin d'un Floor)
 *
 * Libellé de stage : « S<saison>[H]-<épisode>-<stage> ». La saison est le
 * numéro JOUEUR : le jeu découpe une saison en plusieurs SeasonID internes à
 * numérotation d'épisodes CONTINUE (S2 = épisodes 1-5 puis 6-10 sur deux ids) ;
 * seule une remise à 1 des épisodes ouvre une nouvelle saison affichée.
 *
 * ⚠ Les IDs de donjons mentent parfois (réorganisés entre saisons au fil des
 * patchs) : toujours passer par AreaID, jamais parser l'ID.
 *
 * ⚠ Depuis le patch 21/07 la campagne est DÉDOUBLÉE (« Story » vs « Origin
 * Story ») : la plupart des verrous listent un stage de chaque, et les deux
 * campagnes réutilisent la même numérotation saison/épisode. D'où `mode` sur
 * chaque prérequis — sinon les deux s'affichent « S1-1-x » sans distinction.
 */
import type { LangDict } from '../lib/lang';
import { isMain } from '../lib/is-main';
import { loadTextIndex, resolveText } from '../lib/text';
import { indexBy, loadTable, num, splitCsv, type Row } from '../lib/tables';

/**
 * Mode d'histoire d'un stage requis. Le patch du 21/07 a dédoublé la campagne :
 * la nouvelle « Story » (areas `AGT_NEW_*`) coexiste avec l'« Origin Story »
 * (areas `AGT_NORMAL`/`AGT_HARD`). Les deux réutilisent LA MÊME numérotation
 * saison/épisode — sans ce champ, « S1-1-3 » est ambigu à l'écran.
 */
export type StoryMode = 'story' | 'origin';

/** Un stage requis pour débloquer un contenu. */
export interface UnlockRequirement {
  /** Libellé joueur « S1H-2-3 » — absent si non dérivable des tables. */
  stage?: string;
  /** Nom localisé du donjon. */
  dungeonName?: LangDict;
  /** Région/chapitre (AreaTemplet), si résolue. */
  areaName?: LangDict;
  /** Campagne d'origine du stage — absent hors story (event, tutoriel). */
  mode?: StoryMode;
  /**
   * Le donjon requis est le nœud final d'un Floor d'Infiltration (son
   * `ClearFloorNodeID`) : la condition se lit « finir ce Floor ». Le nom du
   * donjon y est une coordonnée interne (« Search Coordinates: F01_A01_S14 »).
   * `contentType` désigne l'entrée dont le nom est celui du mode.
   */
  floor?: { contentType: string; name: LangDict };
}

/** Une entrée de ContentLockTemplet, résolue. */
export interface UnlockEntry {
  contentType: string;
  /** Nom affiché sur l'écran de verrouillage (source la plus fiable). */
  lockScreenName?: LangDict;
  /** Nom officiel (TextID) — repli quand le lock-screen manque. */
  officialName?: LangDict;
  /** Stages requis (conditions `DUNGEON_CLAER` — sic, typo du jeu). */
  requirements: UnlockRequirement[];
  /**
   * Texte de l'écran de verrouillage (`LockTextID`), nettoyé (`cleanLockText`).
   * Le client l'affiche À LA PLACE du stage quand il existe
   * (`CUIContentManager.GetLockText`) : c'est la seule condition lisible quand
   * le stage requis est le scénario de lobby 99999 « Monad Gate: Epilogue 2 »
   * (ADVENTURE_LICENSE).
   */
  lockText?: LangDict;
}

/** `data/generated/unlock-content.json` */
export interface UnlockContentData {
  entries: UnlockEntry[];
}

/**
 * Overrides de clé TextSystem pour le nom lock-screen. Le nom PRIMAIRE est lu
 * par CONVENTION à `SYS_CONTENS_LOCK_<CT>` — une convention qui ROUILLE : elle
 * garde l'ancien libellé à chaque renommage de mode. Ces overrides ne corrigent
 * QUE de la donnée périmée ou absente ; les choix ÉDITORIAUX (un nom valide
 * préféré à un autre) vivent dans le guide (`notes.ts`, champ `modeName`), pas
 * ici — c'est pourquoi AGIT_CUSTOM_CRAFT n'y est plus (« Precise Craft » y est
 * un alignement de site, la convention donne « Precision Crafting », les deux
 * sont valides et à jour).
 *
 * Deux familles :
 *  1. Pas d'entrée `SYS_CONTENS_LOCK_*` exploitable → clé de titre dédiée.
 *  2. Convention PÉRIMÉE (ancien nom) → clé du nom actuel.
 * Les deux IRREGULAR_* sont un cas limite : la convention donne DÉJÀ le bon
 * texte, on épingle juste la clé source explicitement (retirer la ligne ne
 * changerait rien à la sortie — gardé pour la lisibilité, deux modes distincts).
 */
const LOCK_SCREEN_OVERRIDES: Record<string, string> = {
  // 1. Pas d'entrée SYS_CONTENS_LOCK_* exploitable — clés de titre dédiées.
  SINGULARITY: 'SYS_SINGULARITY_MAIN_TITLE', // convention absente, TextID vide
  CHARACTER_FUSION: 'SYS_CHARACTER_FUSION_TITLE', // convention absente, TextID = clé morte
  // 2. Convention SYS_CONTENS_LOCK_* PÉRIMÉE — clé du nom actuel :
  PVE_EXP_DUNGEON: 'SYS_GOLD_DUNGEON', // « Bandit Pursuit » → « Hypnotic Frog Hall »
  PVE_EXPLORATION: 'SYS_RUIN_ISLAND', // « Isle of Ruin Exploration » → « Terminus Isle » (TextID a le suffixe « Exploration »)
  PIECE_DUNGEON: 'SYS_PIECE_DUNGEON', // « Doppelgänger Hunt » → « Defeat the Doppelgänger » (= TextID de la ligne)
  EVENT_DUNGEON: 'SYS_MENU_EVENT_DUNGEON', // « Event Story » → « Event Dungeon » (TextID vaut « Survey Hub »)
  // Épinglage explicite (la convention donne déjà le même texte) :
  IRREGULAR_INFILTRATE: 'SYS_IRR_INFILTREATE_NAME_01', // « Infiltration Operation »
  IRREGULAR_CHASE: 'SYS_IRR_CHASE_NAME_01', // « Pursuit Operation »
};

/**
 * Texte d'écran de verrouillage → texte simple. Certaines langues ouvrent par un
 * titre coloré (« <color=#FED434>[Licence d'aventure]</color>… ») qui
 * redit le nom du mode : retiré. Les autres balises `<color>` sont ôtées, les
 * retours à la ligne (réels, ou barre oblique + n littérale) deviennent des espaces.
 * Exporté pour le test.
 */
export function cleanLockText(s: string): string {
  return s
    .replace(/^\s*<color=[^>]*>\s*\[[^\]]*\]\s*<\/color>/i, '')
    .replace(/<\/?color[^>]*>/gi, '')
    .replace(/\\n|\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDict(d: LangDict): LangDict {
  return Object.fromEntries(
    Object.entries(d).map(([l, s]) => [l, s ? cleanLockText(s) : s]),
  ) as LangDict;
}

/**
 * Contenus RETIRÉS du jeu mais encore présents dans ContentLockTemplet : pas
 * d'entrée. Aucune colonne ne le dit (leur condition pointe le scénario de lobby
 * 99999, l'écran de verrouillage de The Deeps dit « currently unavailable ») :
 * constat de sevih. Adventure License, sur le même 99999, reste au jeu. Exporté pour le test.
 */
export const RETIRED_CONTENT: ReadonlySet<string> = new Set([
  'PVE_REMAINS', // Archdemon's Ruins: The Deeps — retiré (sevih, 16/12/2026 12:02)
  'PVE_REMAINS_LOOP', // Archdemon's Ruins: The Infinite Corridor — idem
  // Monad Gate — idem (« idem pour la monad gate », sevih 16/12 12:02). La
  // Dimensional Singularity reste : verrou à part (`SINGULARITY`, stage 120514).
  'MONADGATE',
]);

/** Dict tout-vide → undefined (donnée absente, pas une valeur). */
function nonEmpty(d: LangDict): LangDict | undefined {
  return Object.values(d).some(Boolean) ? d : undefined;
}

/** SeasonID interne → numéro de saison JOUEUR (cf. en-tête). Exporté pour le test. */
export function buildSeasonDisplayMap(areas: Row[]): Map<number, number> {
  const minEp = new Map<number, number>();
  for (const a of areas) {
    const season = num(a.SeasonID);
    const episode = num(a.EpisodeNum);
    if (!season || !episode) continue;
    const cur = minEp.get(season);
    if (cur === undefined || episode < cur) minEp.set(season, episode);
  }
  const display = new Map<number, number>();
  let counter = 0;
  for (const [i, season] of [...minEp.keys()].sort((a, b) => a - b).entries()) {
    // La première saison ouvre toujours la n°1 ; ensuite seul un redémarrage
    // des épisodes à 1 avance le numéro affiché (sinon = « Part 2 »).
    if (i === 0 || minEp.get(season) === 1) counter++;
    display.set(season, counter);
  }
  return display;
}

export function buildUnlockContent(): UnlockContentData {
  const tsys = loadTextIndex('TextSystem');
  const locks = loadTable('ContentLockTemplet');
  const dungeonById = indexBy(loadTable('DungeonTemplet'));
  const areas = loadTable('AreaTemplet');
  const areaById = indexBy(areas);
  // Difficulté ET campagne se lisent sur `AreaGroupType` (AGT_[NEW_]NORMAL|HARD,
  // AGT_EVENT_*). L'ancienne heuristique sur ShortName `SYS_HARD_AREA*` ratait
  // les zones Hard de la nouvelle Story, qui portent `SYS_AREA*` comme le Normal.
  const groupOf = (areaId: string | undefined): string =>
    areaById.get(areaId ?? '')?.AreaGroupType ?? '';
  const isHard = (areaId: string | undefined): boolean => groupOf(areaId).endsWith('_HARD');
  const storyMode = (areaId: string | undefined): StoryMode | undefined => {
    const g = groupOf(areaId);
    if (g.startsWith('AGT_NEW_')) return 'story';
    if (g === 'AGT_NORMAL' || g === 'AGT_HARD') return 'origin';
    return undefined; // event / tutoriel : hors campagne
  };
  const seasonDisplay = buildSeasonDisplayMap(areas);

  // Donjon → Floor d'Infiltration dont il est le nœud final (ClearFloorNodeID).
  const nodeById = indexBy(loadTable('IrregularInfiltrateNodeTemplet'));
  const floorByClearDungeon = new Map<string, Row>();
  for (const floor of loadTable('IrregularInfiltrateFloorTemplet')) {
    const dungeonId = nodeById.get(floor.ClearFloorNodeID ?? '')?.NodeDungeonID;
    if (dungeonId) floorByClearDungeon.set(dungeonId, floor);
  }

  // Le n° de stage (dans l'épisode) ne vit NULLE PART ailleurs que dans les 2
  // derniers chiffres de l'ID de donjon → SEULE exception à la règle d'en-tête
  // « jamais parser l'ID » : saison/épisode passent bien par AreaID, seul le
  // stage se lit sur l'ID (`slice(-2)` ci-dessous).
  const stageLabel = (dungeonId: string, dungeon: Row): string | undefined => {
    if (!/^\d{2,}$/.test(dungeonId)) return undefined;
    const area = areaById.get(dungeon.AreaID ?? '');
    if (!area) return undefined;
    const season = num(area.SeasonID);
    const episode = num(area.EpisodeNum);
    if (!season || !episode) return undefined;
    const stage = num(dungeonId.slice(-2));
    const hard = isHard(dungeon.AreaID) ? 'H' : '';
    return `S${seasonDisplay.get(season) ?? season}${hard}-${episode}-${stage}`;
  };

  const resolveDungeon = (dungeonId: string): UnlockRequirement => {
    const dungeon = dungeonById.get(dungeonId);
    if (!dungeon) return {};
    const out: UnlockRequirement = {};
    const stage = stageLabel(dungeonId, dungeon);
    if (stage) out.stage = stage;
    const name = nonEmpty(resolveText(tsys, dungeon.NameID));
    if (name) out.dungeonName = name;
    const area = areaById.get(dungeon.AreaID ?? '');
    const areaName = area ? nonEmpty(resolveText(tsys, area.NameID)) : undefined;
    if (areaName) out.areaName = areaName;
    const mode = storyMode(dungeon.AreaID);
    if (mode) out.mode = mode;
    const floor = floorByClearDungeon.get(dungeonId);
    const floorName = floor ? nonEmpty(resolveText(tsys, floor.NameID)) : undefined;
    if (floorName) out.floor = { contentType: 'IRREGULAR_INFILTRATE', name: floorName };
    return out;
  };

  const entries: UnlockEntry[] = [];
  for (const row of locks) {
    const contentType = row.ContentType;
    if (!contentType || RETIRED_CONTENT.has(contentType)) continue;
    const lockScreenKey = LOCK_SCREEN_OVERRIDES[contentType] ?? `SYS_CONTENS_LOCK_${contentType}`;
    const entry: UnlockEntry = { contentType, requirements: [] };
    const lockScreenName = nonEmpty(resolveText(tsys, lockScreenKey));
    if (lockScreenName) entry.lockScreenName = lockScreenName;
    const officialName =
      row.TextID && row.TextID !== '0' ? nonEmpty(resolveText(tsys, row.TextID)) : undefined;
    if (officialName) entry.officialName = officialName;
    const lockText =
      row.LockTextID && row.LockTextID !== '0'
        ? nonEmpty(cleanDict(resolveText(tsys, row.LockTextID)))
        : undefined;
    if (lockText) entry.lockText = lockText;
    // Conditions donjon (CSV possible : « 111007, 121511, 122010 »).
    if (row.UnLockConditionType === 'DUNGEON_CLAER' && row.UnLockConditionValue) {
      entry.requirements = splitCsv(row.UnLockConditionValue).map(resolveDungeon);
    }
    entries.push(entry);
  }

  // Tri stable pour des diffs propres.
  entries.sort((a, b) => a.contentType.localeCompare(b.contentType));
  return { entries };
}

// Exécution directe.
if (isMain(import.meta.url)) {
  console.log(JSON.stringify(buildUnlockContent(), null, 2));
}
