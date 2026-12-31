/**
 * Contrat de `planRankChanges` — l'onglet « Rangs » de `pnpm quick`.
 *
 * L'enregistrement COMMITTE sur `main`, que « Pousser » envoie : ce qui se
 * perdrait ici partirait en prod avec le commit. Deux pertes possibles,
 * invisibles à l'écran de l'onglet :
 *   - les champs que l'onglet ne montre pas (`tags`, `skillPriority`, `videos`,
 *     `prosCons`, `synergies`, les chips des EE), écrasés par une entrée
 *     reconstruite au lieu d'être reprise ;
 *   - le réglage d'un autre, posé sur le disque depuis le chargement de la page.
 *
 * La fonction est pure : aucun disque ici, l'état est passé en argument.
 *
 * Et contrat de la « Fiche perso » — `characterRoster`, `characterSheetState` et
 * `saveCharacterSheet` : les rangs y passent par le même plan, puis les champs
 * hors rangs (priorité de skills, tags, pros / cons et synergies, leurs tags
 * inline contrôlés par la résolution du site), puis les chips de skills (`kit` :
 * cartes, curation et catalogue FACTICES, `applyCharacterKitCuration` factice).
 * L'EE (`ee` : l'item et le catalogue FACTICES, `upsertEeCurated` factice) : ses
 * rangs et ses chips partent en UNE écriture, sur l'entrée que la page avait lue.
 * Le disque est FACTICE, les stores et git INJECTÉS ; seul le roster est réel
 * (Aer, `2000055`). Et `previewInline`, l'aperçu de ces textes, par un
 * `resolveInlineBatch` factice. Et `characterCoverage`, le récap de la curation
 * montré sans perso : roster et curés FACTICES, gardé sur leur `stamp`.
 *
 * Et contrat de `saveGearReco` — l'onglet « Gear reco ». Lui écrit et committe :
 * ses deux écritures (le store, git) sont INJECTÉES, aucun test n'écrit dans
 * `data/curated/` ni ne lance git. Le fichier des recos est LU (roster, listes
 * des sélecteurs, presets, builds réels), jamais à des coordonnées figées — il
 * bouge à chaque enregistrement de l'onglet.
 *
 * Et contrat de `translateNotes` — « Traduire » du même onglet : le traducteur
 * est INJECTÉ, aucun test n'appelle DeepL ni Anthropic.
 *
 * Et contrat de `composeSetCombos` (`ui/gear-sets.mjs`, que la page charge
 * aussi) — le picker de sets du même onglet : un set principal et des
 * secondaires deviennent les combos du build.
 *
 * Et contrat de `itemTile` (`ui/gear-view.mjs`, idem) — la tuile d'item du même
 * onglet : le cadre de rareté, les étoiles, l'icône d'effet et celle de classe.
 *
 * Et contrat de l'APERÇU du même onglet : les refus de `previewGearBuilds` et
 * `previewHtml` (`ui/gear-view.mjs`), qui fait d'un build résolu ce que la fiche
 * perso montrera. La résolution elle-même est dans `gear-preview.test.ts` : elle
 * exige la garde `IS_DEV` de l'admin, FORCÉE fausse ici (le `NODE_ENV` ambiant
 * ne compte pas : `pnpm commit` lancé depuis l'admin hérite de `development`,
 * que vitest garde).
 *
 * Et contrat de l'onglet « Noms » — `namesState` (le roster et le verdict
 * « déborde » du site), `fitNames` (le même, à la saisie) et `saveNames`. Les
 * deux lectures (noms courts, alias) et les trois écritures (les deux stores,
 * git) sont INJECTÉES : le verdict se joue sur un disque FACTICE — celui du
 * jour n'a aucun perso « à traiter », et il bouge —, et aucun test n'écrit dans
 * `data/curated/`. Seul le roster est réel (les noms complets de `2000085`).
 *
 * Et contrat de l'onglet « Monstres » — `monstersRoster`, `monsterSheetState` et
 * `saveMonsterKit`. Le kit est RÉEL (un boss de `data/generated/`, son id
 * dérivé : la suite tourne sans `.gamedata`), tout le reste est INJECTÉ : le
 * curé des chips, le catalogue, les monstres des guides et ceux du site, les
 * donjons, et les deux écritures (`applyKitCuration`, git).
 *
 * Et contrat de l'onglet « Bannières » — `diffBanners` (ce que la table du jeu
 * sait de plus que `banner.json`, pur), `bannersState` et `saveBannerList`. La
 * table du jeu n'est JAMAIS lue ici (la suite tourne sans `.gamedata`) : ses
 * lignes, le fichier curé et le jour sont INJECTÉS, comme les trois écritures
 * (le store, R2, git). Seul le roster est réel.
 *
 * Et contrat de l'onglet « Journal du site » — `changelogState`,
 * `fillChangelogTemplate` (un gabarit rempli pour la page), `saveChangelogList`
 * et `previewChangelogEntry` (ce que la page `/changelog` montrerait). Le fichier
 * du journal est LU (jamais écrit : le store et git sont INJECTÉS), le roster
 * est réel, et l'aperçu ne dépend pas de la garde `IS_DEV`.
 *
 * Et contrat du « Tableau de bord » — `dashboardState`, l'accueil de quick.
 * Il ne fait que LIRE, et toutes ses lectures sont INJECTÉES : l'inbox de
 * l'admin (son moteur de revue n'est jamais lancé ici), git (un `--porcelain`
 * factice), la version du jeu et celle du client, les dates des fichiers de la
 * proposition, les bannières, les codes promo (R2 n'est pas appelé), le jour.
 *
 * Et contrat de l'onglet « Tables du jeu » — `tableUsage` (qui lit quelle table,
 * pur, sur des sources FACTICES), `gameTablesState` (le catalogue et l'usage,
 * lectures injectées), `queryGameTable` et `gameTableSchema` (le store de
 * l'admin, factice). Ni `.gamedata/parsed/` ni les sources du dépôt ne sont lus.
 *
 * Et contrat de l'onglet « Effets » — `effectsState` (le catalogue rangé comme
 * l'admin), `effectsSearch` et `effectNewId` (la règle de l'admin, jouée au
 * serveur) et `saveEffects`. Le glossaire et le curé sont FACTICES (ceux du
 * jour bougent à chaque patch et à chaque curation), le store et git INJECTÉS :
 * aucun test n'écrit `data/curated/effects.json`.
 *
 * Et contrat de la section « Guides » — `guidesOverview` (par catégorie
 * vivante, les guides et leur combat en clair), `guideDraftState` (l'état d'un
 * guide : son brouillon, ses options, ses pins), `saveGuide` (tout le guide en
 * un geste : `was` contre le disque, les refus SITUÉS, le store, le meta, le
 * stamp sur les seuls fichiers pertinents, UN commit) et
 * `addGuideVersionAction` (écrit, ne committe pas). Les guides, les brouillons,
 * les listes des pickers, les stores, le stamp et git sont FACTICES : aucun
 * test ne lit l'arbre `_contents` ni n'écrit dedans — seule la résolution des
 * tags inline est réelle.
 *
 * Et contrat de l'onglet « Items » — `itemsState` (le catalogue servi sous
 * l'overlay du curé), `itemsSearch` (la règle d'Effets, sur l'id et le nom
 * anglais), `resolveText` et `saveItems`. Le catalogue et le curé sont FACTICES,
 * le store, le rebake et git INJECTÉS : aucun test n'écrit
 * `data/curated/items.json` ni `data/generated/items.json` — le second est LU
 * une fois, pour prouver que la route lit le disque.
 *
 * Et contrat de la section « Extraction » — `extractorOverview` (les dix
 * cibles et leurs comptes), `extractorTarget` (les entités d'une cible,
 * nommées, triées, filtrées, leur diff en arbre), `acceptExtraction` et
 * `integrateItemAction`. Le moteur de revue n'est JAMAIS lancé ici : le diff
 * est calculé par son cœur PUR (`diffRecords`, `core/changes`) sur des
 * dictionnaires FACTICES, et les écritures (`acceptTarget`, `acceptMinor`,
 * `integrateItem`, git) sont injectées et comptées.
 *
 * Et contrat de `addComics` — l'onglet « 4-comics » : plusieurs BD et plusieurs
 * langues, UN envoi, UN commit. Même règle : le pool est un répertoire
 * temporaire, la chaîne (webp, R2, repli) et git sont factices.
 *
 * Et contrat de git lui-même — `commitPaths` (un enregistrement committe ses
 * chemins et eux seuls, et ne pousse jamais), `pushMain` (le bouton
 * « Pousser ») et `gitState` (son compte)
 * — joué pour de bon, mais sur un DÉPÔT JETABLE : un dossier temporaire, son
 * amont `bare` à côté. Le dépôt du projet n'est ni lu ni touché.
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CatalogEntry,
  CharacterCurated,
  DungeonRef,
  Effect,
  EffectCurated,
  GearBuild,
  LangDict,
  LocalizedText,
  Monster,
  Skill,
} from '@contracts';
import type { EffectOption, KitEditorCard, KitExtras } from '@/lib/admin/character-kit';
import { HUMAN_TAGS } from '@/components/tierlist/tiers';
import type { CharacterKitPatch } from '@/lib/admin/character-skill-curated-store';
import { collapseBuild, expandBuild } from '@/lib/admin/gear-preset-resolve';
import type { ItemCurated } from '@/lib/admin/item-curated-store';
import type { GuideDraft } from '@/lib/admin/guide-draft';
import type { RaidTemplateDraft } from '@/lib/admin/guild-raid-draft';
import type {
  CoreFusionData,
  FreeHeroesData,
  PremiumLimitedData,
} from '@/lib/admin/general-guide-store';
import type { ShopPrioritiesEditData } from '@/lib/admin/shop-priorities-store';
import type { InlineRefs } from '@/lib/admin/inline-refs';
import { listGuides, type Guide } from '@/lib/data/guides';
import { GUIDE_CATEGORIES } from '@/lib/data/guide-categories';
import { singularityExCombos } from '@/lib/data/singularity';
import {
  monsterKitCards,
  pickMonsterKit,
  type GuideRef,
  type MonsterKitSections,
} from '@/lib/admin/monster-kit';
import type { KitCurationPatch } from '@/lib/admin/monster-skill-curated-store';
import { committedMonsterSkills, committedMonsters } from '@/lib/admin/monster-store';
import { loadChangelog } from '@/lib/admin/changelog-store';
import { buildInlineRefs } from '@/lib/admin/inline-refs';
import type { ChangelogEntry, UnsavedChangelogEntry } from '@/lib/data/changelog';
import {
  characterDisplayName,
  getAllCharacters,
  getCharacterListItems,
  slugForId,
} from '@/lib/data/characters';
import type { EffectSources } from '@/lib/data/effects';
import { getEEViews } from '@/lib/data/equipment';
import { img } from '@/lib/images';
import en from '@/i18n/locales/en';
import fr from '@/i18n/locales/fr';
import { loadGearPresets, loadGearReco } from '@/lib/data/gear-reco';
import { tagSourceSheet, type InboxItem } from '@/lib/admin/admin-inbox';
import { collectTagOccurrences } from '@/lib/admin/tag-control';
import type { TablePage, TableSchema } from '@/lib/admin/gamedata-store';
import { validateBanners, type Banner, type PromoCode } from '@/lib/data/promo-rules';
import { validateEvents } from '@/lib/admin/events-store';
import type { EventEntry } from '@/lib/data/events';
import { LANGS } from '@/lib/i18n/config';
import type { RecruitWindow } from '@datagen/generators/recruit';
import { emptyDict } from '@datagen/lib/lang';
import {
  addedFields,
  diffRecords,
  isMinorEntity,
  isTypoEntity,
  removedFields,
} from '@datagen/extractor/core/changes';
import type { ReviewEntity } from '@/lib/admin/review-types';
import type { DiffResolvers } from '@/lib/admin/diff-labels';
import type { StageResult } from '@datagen/assets/stage';
import type { Character } from '@datagen/extractor/specs/character';
import { isPvpEligible } from '@datagen/curated/character';
import type { EquipmentData } from '@datagen/generators/equipment';
import type { EncountersData } from '@/lib/admin/monster-store';
import type { MonsterArchiveEntry } from '@contracts';
import { MONSTER_FILES, type FreezeGuide, type PinRef } from '@/lib/admin/monster-freeze';
import type { RepinPlan, RepinResult } from '@/lib/admin/repin-guides';
import {
  DEV_SITE_BASE_DEFAULT,
  BANNER_LOOKBACK_DAYS,
  CHARACTER_COVERAGE_DISK,
  CHARACTER_SHEET_DEPS,
  COUPON_EXPIRY_DAYS,
  ITEMS_DISK,
  NO_GAME_DATA,
  OFF_SITE_STATUS,
  NO_ITEM_BAKE,
  NO_TRANSLATE_KEY,
  addComics,
  addGuideVersionAction,
  badgesState,
  bannersState,
  changelogState,
  characterCoverage,
  characterRoster,
  characterSheetState,
  checkGearBuilds,
  moduleEffectOptions,
  comicLangOf,
  commitPaths,
  gitDirtyFiles,
  dashboardState,
  effectNewId,
  effectsSearch,
  effectsState,
  eventsState,
  acceptExtraction,
  EXTRACTOR_DEPS,
  extractorOverview,
  extractorTarget,
  integrateItemAction,
  diffBanners,
  fillChangelogTemplate,
  fitNames,
  gameTableSchema,
  gameTablesState,
  gearRecoState,
  generalGuideState,
  gitState,
  groupComics,
  guideDraftState,
  customBannerAlert,
  guidesOverview,
  importContributionAction,
  itemsSearch,
  itemsState,
  monsterSheetState,
  monstersRoster,
  namesState,
  planRankChanges,
  previewChangelogEntry,
  previewGearBuilds,
  previewInline,
  pushMain,
  queryGameTable,
  resolveText,
  saveBannerList,
  saveEventList,
  saveChangelogList,
  saveCharacterSheet,
  gearBuildName,
  saveGearReco,
  saveGeneralGuide,
  saveGuide,
  saveEffects,
  saveItems,
  saveMonsterKit,
  saveNames,
  sectionBadges,
  tableUsage,
  translateNotes,
  type BannersDeps,
  type EventsDeps,
  type BannersDisk,
  type ChangelogDeps,
  type ChangelogDisk,
  type CharacterCoverageDisk,
  type CharacterSheetChanges,
  type CharacterSheetDeps,
  type ComicsDeps,
  type ComicUpload,
  type DashboardDisk,
  type EffectChange,
  type EffectsDeps,
  type EffectsDisk,
  extractorEntity,
  freezeMonster,
  freezePlan,
  integrateEntity,
  integrateMode,
  planMode,
  spriteFile,
  type FreezeDeps,
  type CharacterSheet,
  type ExtractorDeps,
  type ExtractorTargetInfo,
  type GearSheetView,
  type MonsterSheet,
  type GameTableDeps,
  type GameTablesDisk,
  type GearCatalog,
  type GearRecoDeps,
  type GeneralGuidesDeps,
  type GuidesDeps,
  type GuidesDisk,
  type ItemChange,
  type ItemsDeps,
  type ItemsDisk,
  type MonstersDeps,
  type NameChange,
  type NamesDeps,
  type NamesDisk,
  type Outcome,
  type RankChange,
  type RankDisk,
  type SheetEeItem,
  type TranslateDeps,
  type UsageSource,
} from './actions';
import type { RemoteCopy } from './actions/runtime-guard';
import { composeSetCombos, splitSetCombos } from './ui/gear-sets.mjs';
import {
  effectTile,
  gameText,
  gradeColor,
  groupCombos,
  itemName,
  itemTile,
  noteHtml,
  previewHtml,
  setGrid,
  setRow,
  shownPieces,
  substatBarHtml,
} from './ui/gear-view.mjs';

/** La garde de l'admin, fausse quel que soit `NODE_ENV` (voir l'en-tête). */
vi.mock('@/lib/admin/guard', () => ({ IS_DEV: false }));

const DIANNE: CharacterCurated = {
  rank: 'S',
  rankPvp: 'A',
  role: 'dps',
  tags: ['free'],
  skillPriority: { first: 3, second: 1, ultimate: 2 },
  rankByTranscend: { '3': 'A', '4': 'A', '6': 'S', '9': 'S' },
  roleByTranscend: { '9': 'dps' },
  videos: [{ platform: 'youtube', id: 'zvgoCGKtIfo', title: 't', author: 'a' }],
  prosCons: { pros: [{ en: 'strong' }], cons: [] },
  synergies: [{ heroes: ['2000001'] }],
};

const disk = (over: Partial<RankDisk> = {}): RankDisk => ({
  curated: { dianne: DIANNE, bare: { rank: 'B', role: 'support' } },
  ee: {
    dianne: { rank: 'A', rank10: 'S', chipHide: ['x'], chipAdd: ['y'], source: { label: 'z' } },
  },
  roster: new Set(['dianne', 'bare', 'fresh', 'no-ee']),
  eeOwners: new Set(['dianne', 'bare', 'fresh']),
  ...over,
});

const change = (
  id: string,
  field: RankChange['field'],
  from: string,
  to: string,
  step?: string,
): RankChange => ({ id, field, from, to, ...(step ? { step } : {}) });

describe('planRankChanges — champs simples', () => {
  it('ne change que le champ réglé et PRÉSERVE tout le reste de l’entrée', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'rank', 'S', 'A')]);

    expect(plan.refused).toEqual([]);
    expect(plan.characters).toEqual({ dianne: { ...DIANNE, rank: 'A' } });
    // Rien côté EE, rien pour les persos non modifiés.
    expect(plan.ee).toEqual({});
  });

  it('cumule plusieurs cellules du même perso dans une seule entrée', () => {
    const plan = planRankChanges(disk(), [
      change('dianne', 'rank', 'S', 'B'),
      change('dianne', 'rankPvp', 'A', 'S'),
      change('dianne', 'role', 'dps', 'sustain'),
    ]);

    expect(plan.characters.dianne).toEqual({
      ...DIANNE,
      rank: 'B',
      rankPvp: 'S',
      role: 'sustain',
    });
    expect(plan.applied).toHaveLength(3);
  });

  it('un rang VIDÉ retire le champ', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'rankPvp', 'A', '')]);

    expect(plan.characters.dianne).not.toHaveProperty('rankPvp');
    expect(plan.characters.dianne.rank).toBe('S');
  });

  it('un champ AJOUTÉ prend sa place dans l’entrée, pas la queue', () => {
    const plan = planRankChanges(disk(), [change('bare', 'rankPvp', '', 'C')]);

    expect(Object.keys(plan.characters.bare)).toEqual(['rank', 'rankPvp', 'role']);
  });

  it('crée l’entrée d’un perso qui n’en avait pas', () => {
    const plan = planRankChanges(disk(), [change('fresh', 'rank', '', 'C')]);

    expect(plan.characters).toEqual({ fresh: { rank: 'C' } });
  });

  it('une entrée vidée de son dernier champ sort VIDE (le store supprime la clé)', () => {
    const plan = planRankChanges(disk(), [
      change('bare', 'rank', 'B', ''),
      change('bare', 'role', 'support', ''),
    ]);

    expect(plan.characters.bare).toEqual({});
  });
});

describe('planRankChanges — refus', () => {
  it('REFUSE la cellule dont le disque ne porte plus la valeur chargée', () => {
    const plan = planRankChanges(disk(), [
      change('dianne', 'rank', 'A', 'B'),
      change('dianne', 'role', 'dps', 'support'),
    ]);

    // La cellule en conflit est écartée et le dit ; sa voisine passe.
    expect(plan.refused).toHaveLength(1);
    expect(plan.refused[0].change.field).toBe('rank');
    expect(plan.refused[0].reason).toContain('« S »');
    expect(plan.characters.dianne).toEqual({ ...DIANNE, role: 'support' });
  });

  it('ne refuse ni n’écrit quand le disque porte DÉJÀ la valeur voulue', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'rank', 'B', 'S')]);

    expect(plan).toEqual({ characters: {}, ee: {}, applied: [], refused: [] });
  });

  it('refuse une valeur hors liste, un perso et une colonne inconnus', () => {
    const plan = planRankChanges(disk(), [
      change('dianne', 'rank', 'S', 'SS'),
      change('dianne', 'eeRank', 'A', 'E'),
      change('dianne', 'role', 'dps', 'tank'),
      change('ghost', 'rank', '', 'S'),
      change('dianne', 'tags' as RankChange['field'], '', 'S'),
    ]);

    expect(plan.refused).toHaveLength(5);
    expect(plan.characters).toEqual({});
    expect(plan.ee).toEqual({});
  });
});

describe('planRankChanges — EE', () => {
  it('reprend les chips du disque dans le patch (le store les effacerait sinon)', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'eeRank', 'A', 'B')]);

    expect(plan.ee).toEqual({
      dianne: { rank: 'B', rank10: 'S', chipHide: ['x'], chipAdd: ['y'] },
    });
    expect(plan.characters).toEqual({});
  });

  it('vide un rang d’EE sans toucher à l’autre', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'eeRank10', 'S', '')]);

    expect(plan.ee.dianne).toMatchObject({ rank: 'A', rank10: '' });
  });

  it('crée l’entrée d’un EE encore jamais noté', () => {
    const plan = planRankChanges(disk(), [
      change('fresh', 'eeRank', '', 'C'),
      change('fresh', 'eeRank10', '', 'B'),
    ]);

    expect(plan.ee.fresh).toMatchObject({ rank: 'C', rank10: 'B' });
  });

  it('REFUSE un rang d’EE pour un perso qui n’a pas d’EE', () => {
    const plan = planRankChanges(disk(), [change('no-ee', 'eeRank', '', 'S')]);

    expect(plan.ee).toEqual({});
    expect(plan.refused[0].reason).toContain('EE');
  });
});

describe('planRankChanges — tables par transcendance', () => {
  it('AJOUTE un palier à une table existante', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'roleByTranscend', '', 'support', '3')]);

    expect(plan.characters.dianne.roleByTranscend).toEqual({ '3': 'support', '9': 'dps' });
    // L'autre table n'a pas bougé.
    expect(plan.characters.dianne.rankByTranscend).toEqual(DIANNE.rankByTranscend);
  });

  it('CHANGE un palier', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'rankByTranscend', 'S', 'A', '6')]);

    expect(plan.characters.dianne.rankByTranscend).toEqual({
      '3': 'A',
      '4': 'A',
      '6': 'A',
      '9': 'S',
    });
  });

  it('VIDE un palier : la clé part, l’escalier hérite du palier du dessous', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'rankByTranscend', 'A', '', '4')]);

    expect(plan.characters.dianne.rankByTranscend).toEqual({ '3': 'A', '6': 'S', '9': 'S' });
  });

  it('la DERNIÈRE entrée retirée supprime le champ', () => {
    const plan = planRankChanges(disk(), [change('dianne', 'roleByTranscend', 'dps', '', '9')]);

    expect(plan.characters.dianne).not.toHaveProperty('roleByTranscend');
    expect(plan.characters.dianne.rankByTranscend).toEqual(DIANNE.rankByTranscend);
  });

  it('crée la table à sa place quand le perso n’en avait pas', () => {
    const plan = planRankChanges(disk(), [change('bare', 'rankByTranscend', '', 'C', '3')]);

    expect(plan.characters.bare).toEqual({
      rank: 'B',
      role: 'support',
      rankByTranscend: { '3': 'C' },
    });
  });

  it('CONSERVE une clé héritée hors des paliers pleins', () => {
    const legacy = { ...DIANNE, rankByTranscend: { '5': 'B', '9': 'S' } };
    const plan = planRankChanges(disk({ curated: { dianne: legacy } }), [
      change('dianne', 'rankByTranscend', 'S', 'A', '9'),
      change('dianne', 'rankByTranscend', '', 'C', '3'),
    ]);

    expect(plan.characters.dianne.rankByTranscend).toEqual({ '3': 'C', '5': 'B', '9': 'A' });
  });

  it('REFUSE un palier qui ne se cure pas, même s’il existe sur le disque', () => {
    const legacy = { ...DIANNE, rankByTranscend: { '5': 'B' } };
    const plan = planRankChanges(disk({ curated: { dianne: legacy } }), [
      change('dianne', 'rankByTranscend', 'B', 'A', '5'),
      change('dianne', 'rankByTranscend', '', 'A'),
    ]);

    expect(plan.refused).toHaveLength(2);
    expect(plan.characters).toEqual({});
  });

  it('un palier en CONFLIT est refusé seul, ses voisins passent', () => {
    const plan = planRankChanges(disk(), [
      change('dianne', 'rankByTranscend', 'B', 'C', '3'),
      change('dianne', 'rankByTranscend', 'A', 'B', '4'),
    ]);

    expect(plan.refused.map((r) => r.change.step)).toEqual(['3']);
    expect(plan.characters.dianne.rankByTranscend).toEqual({
      '3': 'A',
      '4': 'B',
      '6': 'S',
      '9': 'S',
    });
  });

  it('ne modifie pas l’état du disque qu’on lui passe', () => {
    const d = disk();
    const before = structuredClone({ curated: d.curated, ee: d.ee });
    planRankChanges(d, [
      change('dianne', 'rank', 'S', 'A'),
      change('dianne', 'rankByTranscend', 'A', '', '3'),
      change('dianne', 'eeRank', 'A', 'B'),
    ]);

    expect({ curated: d.curated, ee: d.ee }).toEqual(before);
  });
});

// ----------------------------------------------------------- fiche perso -----

/** Le kit d'un perso, factice : trois cartes (un skill, la chaîne, le duo) et leurs chips. */
const KIT_CARDS: KitEditorCard[] = [
  {
    id: '5502',
    name: 'To the Beach?',
    type: 'second',
    desc: 'Removes <color=#28d9ed>all</color> buffs.',
    iconSrc: '/images/characters/skills/Skill_Second_2000055.webp',
    chips: [
      { ref: 'SYS_BUFF_REMOVE_BUFF', name: 'Buff Removal', icon: 'IG_Buff_Remove', isDebuff: true },
      { ref: '11', name: 'Increased Crit Hit Chance', isDebuff: false },
    ],
  },
  {
    id: '5504',
    name: 'Chain Passive',
    type: 'chain_passive',
    chips: [{ ref: '7', name: 'Increased Attack', isDebuff: false }],
  },
  { id: '5504::dual', name: 'Dual', type: 'dual', chips: [] },
];
/** Ce que la fiche en montre en lecture, factice : un burst, un palier de transcendance. */
const KIT_EXTRAS: KitExtras = {
  bursts: [
    {
      level: 1,
      id: '5519',
      cost: 100,
      desc: 'Extra Turn',
      chips: [{ ref: 'SYS_BUFF_ADDITIVE_TURN', name: 'Extra Turn', isDebuff: false }],
    },
  ],
  transcend: [
    { label: '4+', atkPct: 19, defPct: 19, hpPct: 19, passives: ['+100% Effectiveness'] },
  ],
};
const KIT_CATALOG: Record<string, EffectOption> = {
  '1': { id: '1', name: 'Burned', icon: 'IG_Buff_Dot_Burn', isDebuff: true },
  '7': { id: '7', name: 'Increased Attack', isDebuff: false },
};
/** L'EE d'un perso, factice : une chip AUTO, ses deux passifs. */
const EE_ITEM: SheetEeItem = {
  itemId: '2000055',
  name: 'Super Board',
  icon: 'TI_Equipment_EX_2000055',
  star: 6,
  grade: 'unique',
  chips: [
    {
      ref: 'SYS_BUFF_ACTION_GAUGE_UP',
      name: 'Priority Increase',
      icon: 'IG_Buff_Action_Gauge_Up',
      isDebuff: false,
      desc: 'Increases the target’s Priority.',
    },
  ],
  passives: [
    { level: 1, name: 'Aer’s Exclusive Equipment', texts: ['Penetration +20%'] },
    { level: 10, name: 'Aer’s Exclusive Equipment', texts: ['Penetration +40%'] },
  ],
};
/** Le catalogue de « ＋ effet » de l'EE : celui de Skills, descriptions comprises. */
const EE_CATALOG: Record<string, EffectOption> = {
  '1': { ...KIT_CATALOG['1'], desc: 'Takes damage every turn.' },
  '7': KIT_CATALOG['7'],
};

describe('characterCoverage — le récap de la curation, stores factices', () => {
  const row = (id: string, name: string) => ({
    id,
    name,
    element: 'fire',
    class: 'striker',
    subClass: 'attacker',
    rarity: 3,
  });
  /** Quatre persos, dans le désordre : Zed seul n'a pas d'EE, et le PvP ne l'admet pas. */
  const ROSTER = [row('4', 'Zed'), row('1', 'Anna'), row('3', 'Carla'), row('2', 'Bob')];
  const fake = (over: Partial<CharacterCoverageDisk> = {}) => {
    const state = { stamp: 's1' };
    const calls = { roster: 0, curated: 0 };
    const disk: CharacterCoverageDisk = {
      roster: () => {
        calls.roster++;
        return ROSTER;
      },
      curated: () => {
        calls.curated++;
        return {
          '1': {
            rank: 'S',
            rankPvp: 'A',
            tags: ['free'],
            skillPriority: { first: 1 },
            prosCons: { pros: [{ en: 'strong' }] },
            synergies: [{ heroes: ['2'] }],
            videos: [{ platform: 'youtube', id: 'abc' }],
          },
          // Des champs présents mais VIDES : aucun ne compte.
          '2': {
            rank: '',
            tags: [],
            skillPriority: {},
            prosCons: { pros: [], cons: [] },
            synergies: [],
            videos: [],
          },
          '3': { rank: 'B', prosCons: { cons: [{ en: 'slow' }] } },
        } as Record<string, CharacterCurated>;
      },
      gearReco: () => ({ '1': [{ tags: ['dps'] }], '2': [] }) as Record<string, GearBuild[]>,
      shortNames: () => ({ '3': { en: 'Car' }, '2': { en: ' ' } }),
      // Anna : posée à la main (et reprise par le généré). Carla : dérivée seulement.
      releases: () => ({ '1': '2023-04-19' }),
      generatedReleases: () => ({ '1': '2023-04-19', '3': '2024-02-06' }),
      ee: () => ({
        '1': { rank: 'S', rank10: 'S' },
        '2': { chipAdd: ['7'] },
        '3': { rank10: 'A' },
      }),
      eeOwners: () => new Set(['1', '2', '3']),
      pvpEligible: () => new Set(['1', '2', '3']),
      coreFusions: () => new Set<string>(),
      stamp: () => state.stamp,
      ...over,
    };
    return { disk, state, calls };
  };
  const line = (key: string, disk: CharacterCoverageDisk) => {
    const f = characterCoverage(disk).fields.find((x) => x.key === key)!;
    return [f.done, f.missing.map((m) => m.name)];
  };

  it('les onze champs, dans l’ordre, chacun avec le sous-onglet ou la section où il se règle', () => {
    const { disk } = fake();
    const out = characterCoverage(disk);
    expect(out.total).toBe(4);
    expect(out.fields.map((f) => [f.key, f.label, f.sub])).toEqual([
      ['prosCons', 'Pros / Cons', 'pros-cons'],
      ['synergies', 'Synergies', 'synergies'],
      ['skillPriority', 'Priorité de skills', 'fiche'],
      ['tags', 'Tags', 'fiche'],
      ['rank', 'Rang PvE', 'fiche'],
      ['rankPvp', 'Rang PvP', 'fiche'],
      ['gear', 'Gear reco', 'gear'],
      ['ee', 'Rang de l’EE', 'fiche'],
      ['shortName', 'Nom court', 'fiche'],
      ['release', 'Date de sortie', 'extractor/character'],
      ['videos', 'Vidéos', 'fiche'],
    ]);
    // Trois libellés ont besoin d'un survol : les deux dont le dénominateur n'est
    // pas le roster sans que rien ne le dise, et celui qui compte deux sources.
    expect(out.fields.filter((f) => f.hint).map((f) => [f.key, f.hint])).toEqual([
      ['skillPriority', 'hors Core Fusion (elles montent tous leurs skills en même temps)'],
      [
        'rankPvp',
        'parmi les persos de base 3★ (règle du site : pas de rang PvP pour un 1★ ou 2★ natif)',
      ],
      ['release', 'curée ou dérivée des notes de MAJ'],
    ]);
  });

  it('les comptes, et les manquants PAR NOM — un champ vide ne compte pas', () => {
    const { disk } = fake();
    expect(line('prosCons', disk)).toEqual([2, ['Bob', 'Zed']]);
    expect(line('synergies', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
    expect(line('skillPriority', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
    expect(line('tags', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
    expect(line('rank', disk)).toEqual([2, ['Bob', 'Zed']]);
    expect(line('rankPvp', disk)).toEqual([1, ['Bob', 'Carla']]);
    expect(line('gear', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
    // Un nom court tout en blancs n'en est pas un.
    expect(line('shortName', disk)).toEqual([1, ['Anna', 'Bob', 'Zed']]);
    expect(line('release', disk)).toEqual([2, ['Bob', 'Zed']]);
    expect(line('videos', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
    // Un manquant : son id et son nom, rien d'autre.
    expect(characterCoverage(disk).fields[0].missing).toEqual([
      { id: '2', name: 'Bob' },
      { id: '4', name: 'Zed' },
    ]);
  });

  it('l’EE ne se compte que parmi ceux qui en ont un : un rang suffit, des chips seules non', () => {
    const { disk } = fake();
    // Zed n'a pas d'EE : ni fait, ni manquant. Bob n'a que des chips : manquant.
    expect(line('ee', disk)).toEqual([2, ['Bob']]);
  });

  it('la date de sortie ne manque qu’au perso sans date d’AUCUNE source', () => {
    // Dérivée seulement (Carla), posée seulement (Bob, pas encore régénéré) : aucune ne manque.
    const { disk } = fake({
      releases: () => ({ '2': '2023-04-19' }),
      generatedReleases: () => ({ '3': '2024-02-06' }),
    });
    expect(line('release', disk)).toEqual([2, ['Anna', 'Zed']]);
    // Aucune source lisible : tout le roster manque, rien n'est inventé.
    const none = fake({ releases: () => ({}), generatedReleases: () => ({}) }).disk;
    expect(line('release', none)).toEqual([0, ['Anna', 'Bob', 'Carla', 'Zed']]);
  });

  it('le Rang PvP ne se compte que parmi ceux que le PvP admet : un inéligible n’est ni compté ni listé', () => {
    // Zed, sans rang PvP : pas un manquant. Le compte se lit sur trois persos.
    const { disk } = fake();
    const pvp = characterCoverage(disk).fields.find((f) => f.key === 'rankPvp')!;
    expect(pvp.done + pvp.missing.length).toBe(3);
    expect(pvp.missing.map((m) => m.id)).not.toContain('4');
    // Anna, rangée « A » mais hors du PvP : son rang ne fait pas un « fait ».
    const out = fake({ pvpEligible: () => new Set(['2', '3']) }).disk;
    expect(line('rankPvp', out)).toEqual([0, ['Bob', 'Carla']]);
    // Le Rang PvE, lui, reste dû à tout le roster.
    expect(line('rank', out)).toEqual([2, ['Bob', 'Zed']]);
  });

  it('la priorité de skills ne se compte pas pour une Core Fusion : ni faite, ni manquante', () => {
    // Zed (sans priorité) et Anna (qui en porte une) en Core Fusion : tous deux hors du compte.
    const { disk } = fake({ coreFusions: () => new Set(['1', '4']) });
    expect(line('skillPriority', disk)).toEqual([0, ['Bob', 'Carla']]);
    // Les autres champs leur restent dus.
    expect(line('tags', disk)).toEqual([1, ['Bob', 'Carla', 'Zed']]);
  });

  it('`isPvpEligible` — la base est 3★ : la rareté du perso, ou celle de sa base pour une Core Fusion', () => {
    const rarity = new Map([
      ['base2', 2],
      ['base3', 3],
    ]);
    const of = (id: string) => rarity.get(id);
    expect(isPvpEligible({ rarity: 3 }, of)).toBe(true);
    expect(isPvpEligible({ rarity: 2 }, of)).toBe(false);
    expect(isPvpEligible({ rarity: 1 }, of)).toBe(false);
    // Une Core Fusion porte 3 quelle que soit sa base : c'est la base qui tranche.
    expect(isPvpEligible({ rarity: 3, originalCharacter: 'base3' }, of)).toBe(true);
    expect(isPvpEligible({ rarity: 3, originalCharacter: 'base2' }, of)).toBe(false);
    // Une base inconnue ne prouve rien.
    expect(isPvpEligible({ rarity: 3, originalCharacter: 'absente' }, of)).toBe(true);
  });

  it('gardé tant que rien ne bouge (`stamp`), recalculé ensuite', () => {
    const { disk, state, calls } = fake();
    const first = characterCoverage(disk);
    expect(characterCoverage(disk)).toBe(first);
    expect(calls).toEqual({ roster: 1, curated: 1 });
    state.stamp = 's2';
    expect(characterCoverage(disk)).not.toBe(first);
    expect(calls).toEqual({ roster: 2, curated: 2 });
  });

  it('sur le vrai disque : le roster entier, et des comptes qui tombent juste', () => {
    const out = characterCoverage();
    expect(out.total).toBe(getCharacterListItems().length);
    const eeOwners = new Set(getEEViews().map((e) => e.characterId));
    // Le PvP n'admet que les persos dont la BASE est 3★ — recompté ici sans `isPvpEligible`.
    const items = getCharacterListItems();
    const rarityOf = new Map(items.map((c) => [c.id, c.rarity]));
    const pvp = items.filter(
      (c) => (c.originalCharacter ? rarityOf.get(c.originalCharacter) : c.rarity) === 3,
    );
    const fusions = getAllCharacters().filter((c) => c.fusion);
    expect(fusions.length).toBeGreaterThan(0);
    const sized: Record<string, number> = {
      ee: eeOwners.size,
      rankPvp: pvp.length,
      skillPriority: out.total - fusions.length,
    };
    for (const f of out.fields) {
      const among = sized[f.key] ?? out.total;
      expect([f.key, f.done + f.missing.length]).toEqual([f.key, among]);
      expect(f.missing.map((m) => m.name)).toEqual(
        [...f.missing.map((m) => m.name)].sort((a, b) => a.localeCompare(b)),
      );
    }
    // Snow et Lisha fusionnés (base 2★), K (2★) : pas des manquants du PvP ;
    // Veronica fusionnée (base 3★) en est, elle : comptée.
    const eligible = CHARACTER_COVERAGE_DISK.pvpEligible();
    expect(['2700003', '2700005', '2000001'].filter((id) => eligible.has(id))).toEqual([]);
    expect(eligible.has('2700037')).toBe(true);
    const missingPvp = out.fields.find((f) => f.key === 'rankPvp')!.missing.map((m) => m.id);
    expect(missingPvp.filter((id) => !eligible.has(id))).toEqual([]);
    // Une date dérivée suffit : le curé seul en laisserait des dizaines dehors.
    const dated = CHARACTER_COVERAGE_DISK.generatedReleases();
    const release = out.fields.find((f) => f.key === 'release')!;
    expect(release.missing.filter((m) => dated[m.id])).toEqual([]);
    expect(release.done).toBeGreaterThan(Object.keys(CHARACTER_COVERAGE_DISK.releases()).length);
  });
});

describe('characterRoster, characterSheetState — la fiche lue, disque injecté', () => {
  const AER = '2000055';
  const aer = getCharacterListItems().find((c) => c.id === AER)!;
  const sheetDisk = (
    curated: Record<string, CharacterCurated> = { [AER]: DIANNE },
    kit: Partial<Pick<CharacterSheetDeps, 'disk' | 'kit' | 'kitSections' | 'eeItem'>> = {},
  ) => ({
    disk: () => disk({ curated, roster: new Set([AER]), eeOwners: new Set([AER]) }),
    kit: async () => ({ cards: KIT_CARDS, ...KIT_EXTRAS }),
    kitSections: () => ({ chipHide: {}, chipAdd: {} }),
    kitCatalog: () => KIT_CATALOG,
    eeItem: (): SheetEeItem | null => EE_ITEM,
    eeCatalog: () => EE_CATALOG,
    ...kit,
  });

  it('le roster : tout le monde, par nom, avec de quoi dessiner une tuile et l’en-tête', () => {
    const { roster } = characterRoster();
    expect(roster).toHaveLength(getCharacterListItems().length);
    expect(roster.map((c) => c.name)).toEqual(
      [...roster.map((c) => c.name)].sort((a, b) => a.localeCompare(b)),
    );
    expect(roster.find((c) => c.id === AER)).toEqual({
      id: AER,
      name: characterDisplayName(aer),
      element: aer.element,
      class: aer.class,
      subClass: aer.subClass ?? '',
      rarity: aer.rarity,
    });
  });

  it('l’état : la ligne du roster, sa chaîne, ses tags dérivés, et le curé du disque ENTIER', async () => {
    const state = await characterSheetState(AER, sheetDisk());
    if ('error' in state) throw new Error(state.error);
    expect(state.char).toEqual({
      id: AER,
      name: characterDisplayName(aer),
      element: aer.element,
      class: aer.class,
      subClass: aer.subClass ?? '',
      rarity: aer.rarity,
      chain: aer.chainType ?? '',
      tags: aer.tags ?? [],
      site: expect.stringMatching(/\/en\/characters\/aer$/),
    });
    // Entier : les sous-onglets suivants y liront `prosCons` et `synergies`.
    expect(state.curated).toEqual(DIANNE);
    expect(state.videos).toEqual(DIANNE.videos);
  });

  it('les rangs tels que Rangs les sert, avec l’échelle, les rôles et les paliers', async () => {
    const state = await characterSheetState(AER, sheetDisk());
    if ('error' in state) throw new Error(state.error);
    expect(state.ranks).toEqual({
      rank: 'S',
      rankPvp: 'A',
      role: 'dps',
      rankByTranscend: DIANNE.rankByTranscend,
      roleByTranscend: DIANNE.roleByTranscend,
    });
    expect(state.tiers).toEqual(['S', 'A', 'B', 'C', 'D', 'E']);
    expect(state.roles).toEqual(['dps', 'support', 'sustain']);
    expect(state.steps).toEqual([
      { key: '3', label: '3★' },
      { key: '4', label: '4★' },
      { key: '6', label: '5★' },
      { key: '9', label: '6★' },
    ]);
  });

  it('sert les tags humains que la fiche coche : la liste de l’éditeur de l’admin', async () => {
    const state = await characterSheetState(AER, sheetDisk());
    if ('error' in state) throw new Error(state.error);
    expect(state.humanTags).toBe(HUMAN_TAGS);
    expect(HUMAN_TAGS).toEqual(['free']);
  });

  it('`refs` : ce que les tags inline peuvent viser, et les langues dans l’ordre de l’onglet', async () => {
    const state = await characterSheetState(AER, sheetDisk());
    if ('error' in state) throw new Error(state.error);
    // Les listes de l'éditeur assisté de l'admin, telles quelles.
    expect(state.refs).toEqual(buildInlineRefs());
    expect(state.refs.character).toContainEqual({
      value: characterDisplayName(aer),
      label: characterDisplayName(aer),
    });
    expect(state.refs.element.map((e) => e.value)).toContain('Earth');
    expect(state.refs.stat.map((e) => e.value)).toContain('RES');
    // Une liste de SAISIE, pas un contrôle : à apparence égale elle ne garde
    // qu'une clé d'effet, et `{B/BT_ADDITIVE_TURN}`, que le site résout, n'y
    // est pas — l'enregistrement contrôle par `checkText`, pas par elle.
    expect(state.refs.effectBuff.length).toBeGreaterThan(0);
    expect(state.refs.effectBuff.map((e) => e.value)).not.toContain('BT_ADDITIVE_TURN');
    // L'anglais se saisit ; les autres langues du site suivent, toutes.
    expect(state.langs.default).toBe('en');
    expect(state.langs.shown).toEqual(['en', 'fr', 'es', 'jp', 'kr', 'zh']);
    expect([...state.langs.shown].sort()).toEqual([...LANGS].sort());
  });

  it('`coreFusion` suit le champ `fusion` du jeu, pas l’id : 2700019 n’en est pas une', async () => {
    const flag = async (id: string) => {
      const state = await characterSheetState(id, sheetDisk({}));
      if ('error' in state) throw new Error(state.error);
      return state.coreFusion;
    };
    expect(await flag('2700003')).toBe(true);
    expect(await flag('2700019')).toBe(false);
    expect(await flag(AER)).toBe(false);
  });

  it('un perso sans entrée curée : tout vide, rien d’absent', async () => {
    const state = await characterSheetState(AER, sheetDisk({}));
    if ('error' in state) throw new Error(state.error);
    expect(state.curated).toEqual({});
    expect(state.ranks).toEqual({
      rank: '',
      rankPvp: '',
      role: '',
      rankByTranscend: {},
      roleByTranscend: {},
    });
    expect(state.videos).toEqual([]);
  });

  it('`kit` : les cartes de skills, la curation du disque sur CES cartes, le catalogue des effets ; bursts et transcendance à part', async () => {
    const state = await characterSheetState(
      AER,
      sheetDisk(undefined, {
        // Le fichier est global : il porte aussi les cartes d'autres persos.
        kitSections: () => ({
          chipHide: { '5502': ['SYS_BUFF_REMOVE_BUFF'], '12102': ['1037'] },
          chipAdd: { '5504::dual': ['7'], '999': ['1'] },
        }),
      }),
    );
    if ('error' in state) throw new Error(state.error);
    expect(state.kit).toEqual({
      cards: KIT_CARDS,
      // En lecture, hors de `cards` : le routage `…/skills/picker/<n>` compte les cartes éditables.
      bursts: KIT_EXTRAS.bursts,
      transcend: KIT_EXTRAS.transcend,
      chipHide: { '5502': ['SYS_BUFF_REMOVE_BUFF'] },
      chipAdd: { '5504::dual': ['7'] },
      catalog: KIT_CATALOG,
      sprite: 'images/ui/effect',
    });
  });

  it('des cartes illisibles (pas de tables du jeu) : `kit.error`, et le reste de la fiche quand même', async () => {
    const state = await characterSheetState(
      AER,
      sheetDisk(undefined, {
        kit: async () => {
          throw new Error('tables du jeu absentes');
        },
        kitSections: () => ({ chipHide: { '5502': ['x'] }, chipAdd: {} }),
      }),
    );
    if ('error' in state) throw new Error(state.error);
    expect(state.kit).toEqual({
      cards: [],
      bursts: [],
      transcend: [],
      chipHide: {},
      chipAdd: {},
      catalog: KIT_CATALOG,
      sprite: 'images/ui/effect',
      error: 'tables du jeu absentes',
    });
    expect(state.curated).toEqual(DIANNE);
  });

  it('le kit lu une seule fois par lecture : cartes, bursts et paliers du même bundle', async () => {
    const reads: string[] = [];
    const state = await characterSheetState(
      AER,
      sheetDisk(undefined, {
        kit: async (id) => {
          reads.push(id);
          return { cards: KIT_CARDS, ...KIT_EXTRAS };
        },
      }),
    );
    if ('error' in state) throw new Error(state.error);
    expect(reads).toEqual([AER]);
    expect(state.kit).toMatchObject({ cards: KIT_CARDS, ...KIT_EXTRAS });
  });

  it('`ee` : l’item du jeu, ce que le disque en cure — vides compris —, le catalogue ; l’échelle à part', async () => {
    const eeDisk = (ee: RankDisk['ee']) => () =>
      disk({ curated: { [AER]: DIANNE }, ee, roster: new Set([AER]), eeOwners: new Set([AER]) });
    const state = await characterSheetState(
      AER,
      sheetDisk(undefined, {
        disk: eeDisk({
          [AER]: { rank: 'A', rank10: 'S', chipHide: ['x'], source: { label: 'z' } },
        }),
      }),
    );
    if ('error' in state) throw new Error(state.error);
    expect(state.ee).toEqual({
      ...EE_ITEM,
      rank: 'A',
      rank10: 'S',
      chipHide: ['x'],
      chipAdd: [],
      catalog: EE_CATALOG,
    });
    expect(state.eeTiers).toEqual(['S', 'A', 'B', 'C', 'D']);

    // Un EE sans entrée curée (Lambda aujourd'hui) : la fiche vide, rien d'absent.
    const bare = await characterSheetState(AER, sheetDisk(undefined, { disk: eeDisk({}) }));
    if ('error' in bare) throw new Error(bare.error);
    expect(bare.ee).toMatchObject({ rank: '', rank10: '', chipHide: [], chipAdd: [] });
  });

  it('un perso sans EE : `ee` est `null`, le reste de la fiche se lit', async () => {
    const state = await characterSheetState(AER, sheetDisk(undefined, { eeItem: () => null }));
    if ('error' in state) throw new Error(state.error);
    expect(state.ee).toBeNull();
    expect(state.curated).toEqual(DIANNE);
  });

  it('l’EE tel que la route le lit : sa tuile, ses passifs, et le second porteur d’un `20…`', () => {
    const { eeItem, eeCatalog, kitCatalog } = CHARACTER_SHEET_DEPS;
    const snow = eeItem('2000003')!;
    expect(snow).toMatchObject({
      itemId: '2000003',
      icon: 'TI_Equipment_EX_2000003',
      star: 6,
      grade: 'unique',
      // Le pendant core-fusion, que le site montre comme second porteur.
      companion: { id: '2700003', name: 'Core Fusion Snow' },
    });
    expect(snow.name).toBe(getEEViews().find((v) => v.characterId === '2000003')?.name.en);
    expect(snow.passives.map((p) => p.level)).toEqual([1, 10]);
    expect(snow.passives.every((p) => p.name && p.texts.length)).toBe(true);
    expect(snow.chips.map((c) => c.ref)).toContain('SYS_BUFF_ACTION_GAUGE_UP');
    // Le core-fusion a son PROPRE EE, sans second porteur ; Aer n'a pas de pendant.
    expect(eeItem('2700003')).toMatchObject({ itemId: '2700003' });
    expect(eeItem('2700003')).not.toHaveProperty('companion');
    expect(eeItem(AER)).not.toHaveProperty('companion');
    expect(eeItem('nope')).toBeNull();

    // Le catalogue : celui de Skills, chaque effet décrit par le jeu avec sa description.
    const [plain, described] = [kitCatalog(), eeCatalog()];
    expect(Object.keys(described)).toEqual(Object.keys(plain));
    expect(Object.values(described).some((o) => o.desc)).toBe(true);
    expect(Object.values(plain).some((o) => o.desc)).toBe(false);
    const withDesc = Object.values(described).find((o) => o.desc)!;
    expect(withDesc).toEqual({ ...plain[withDesc.id], desc: withDesc.desc });
  });

  it('un id hors du roster : une erreur, pas une fiche vide', async () => {
    expect(await characterSheetState('nope', sheetDisk())).toEqual({
      error: 'perso inconnu : nope',
    });
  });
});

describe('previewInline — l’aperçu des textes de la fiche, par un `resolveInlineBatch` factice', () => {
  it('rend les segments du moteur, alignés sur les textes, dans la langue demandée', async () => {
    const calls: [string[], string][] = [];
    const out = await previewInline(['a {B/X}', ''], 'fr', async (texts, lang) => {
      calls.push([texts, lang]);
      return texts.map((text) => (text ? [{ t: 'text', s: text }] : []));
    });
    expect(out).toEqual({ segments: [[{ t: 'text', s: 'a {B/X}' }], []] });
    expect(calls).toEqual([[['a {B/X}', ''], 'fr']]);
  });

  it('sans langue : l’anglais ; une forme fausse ou un moteur qui lève : rendus, jamais levés', async () => {
    const langs: string[] = [];
    await previewInline([], undefined, async (_, lang) => (langs.push(lang), []));
    expect(langs).toEqual(['en']);

    const never = vi.fn(async () => []);
    expect(await previewInline('texte', 'en', never)).toEqual({
      error: 'texts : une liste de textes attendue',
    });
    expect(await previewInline(['a', 1], 'en', never)).toEqual({
      error: 'texts : une liste de textes attendue',
    });
    expect(never).not.toHaveBeenCalled();
    expect(
      await previewInline(['a'], 'en', async () => {
        throw new Error('glossaire illisible');
      }),
    ).toEqual({ error: 'glossaire illisible' });
  });

  it('par le vrai moteur : un tag résolu, et un tag inconnu en segment `unknown`', async () => {
    const out = await previewInline(['vs {E/Earth} and {B/Foo}'], 'en');
    if ('error' in out) throw new Error(out.error);
    expect(out.segments[0].map((seg) => seg.t)).toEqual(['text', 'icon', 'text', 'unknown']);
    expect(out.segments[0][3]).toEqual({ t: 'unknown', s: '{B/Foo}' });
  });
});

describe('saveCharacterSheet — disque, stores et git injectés', () => {
  const AER = '2000055';
  const name = characterDisplayName(getCharacterListItems().find((c) => c.id === AER)!);
  /** L'entrée du disque : les clés dans l'ordre d'un vrai fichier, vidéos en tête. */
  const ENTRY: CharacterCurated = {
    videos: [{ platform: 'youtube', id: 'zvgoCGKtIfo', title: 't', author: 'a' }],
    prosCons: { pros: [{ en: 'strong' }], cons: [] },
    rank: 'A',
    rankPvp: 'C',
    role: 'dps',
    tags: ['free'],
    skillPriority: { first: 3, second: 2, ultimate: 1 },
    rankByTranscend: { '6': 'S' },
  };

  /** Le disque et les quatre écritures, factices : elles notent leurs appels. */
  function deps(
    over: {
      entry?: CharacterCurated;
      errors?: (curated: CharacterCurated) => string[];
      git?: Outcome;
      /** Les autres persos du roster : les héros qu'une synergie peut citer. */
      others?: string[];
      /** Le curé des chips de skills, tel que le disque le porte. */
      kit?: Partial<Record<'chipHide' | 'chipAdd', Record<string, string[]>>>;
      kitErrors?: (patch: CharacterKitPatch) => string[];
      kitRead?: CharacterSheetDeps['kit'];
      /** Un perso sans EE, et les refus du store des EE. */
      noEe?: boolean;
      eeErrors?: string[];
      /** Le rafraîchissement du cache des vidéos échoue (YouTube injoignable). */
      videoMetaError?: string;
    } = {},
  ) {
    const calls = {
      character: [] as [string, CharacterCurated][],
      ee: [] as [string, unknown][],
      kit: [] as CharacterKitPatch[],
      git: [] as [string[], string][],
    };
    /** Les rafraîchissements du cache des vidéos : hors de `calls`, que des tests comparent en entier. */
    const refreshed = { n: 0 };
    const fake: CharacterSheetDeps = {
      disk: () =>
        disk({
          curated: { [AER]: over.entry ?? ENTRY },
          ee: { [AER]: { rank: 'A', rank10: 'S', chipHide: ['x'] } },
          roster: new Set([AER, ...(over.others ?? [])]),
          eeOwners: new Set([AER]),
        }),
      kit: over.kitRead ?? (async () => ({ cards: KIT_CARDS, ...KIT_EXTRAS })),
      kitSections: () => ({ chipHide: {}, chipAdd: {}, ...over.kit }),
      kitCatalog: () => KIT_CATALOG,
      eeItem: () => (over.noEe ? null : EE_ITEM),
      eeCatalog: () => EE_CATALOG,
      upsertCharacter: async (id, curated) => {
        calls.character.push([id, curated]);
        return over.errors?.(curated) ?? [];
      },
      upsertEe: async (id, patch) => {
        calls.ee.push([id, patch]);
        return over.eeErrors ?? [];
      },
      applyKit: async (patch) => {
        calls.kit.push(patch);
        return over.kitErrors?.(patch) ?? [];
      },
      refreshVideoMeta: async () => {
        refreshed.n++;
        if (over.videoMetaError) throw new Error(over.videoMetaError);
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake, refreshed };
  }
  const cell = (field: RankChange['field'], from: string, to: string, step?: string): RankChange =>
    change(AER, field, from, to, step);
  const save = (changes: CharacterSheetChanges, fake: CharacterSheetDeps) =>
    saveCharacterSheet(AER, { was: ENTRY, ...changes }, fake);

  it('des rangs seuls : le plan de Rangs, une écriture, UN commit au nom du perso', async () => {
    const { calls, fake } = deps();
    const out = await save(
      { ranks: [cell('rank', 'A', 'S'), cell('rankByTranscend', '', 'A', '4')] },
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: ['PvE : A → S', 'PvE à 4★ : vide → A', 'git : fait'],
      written: true,
      stale: false,
      refused: [],
    });
    // L'entrée EXISTANTE est reprise : vidéos, pros / cons, tags, priorités intacts.
    expect(calls.character).toEqual([
      [AER, { ...ENTRY, rank: 'S', rankByTranscend: { '4': 'A', '6': 'S' } }],
    ]);
    expect(Object.keys(calls.character[0][1])).toEqual(Object.keys(ENTRY));
    expect(calls.ee).toEqual([]);
    expect(calls.git).toEqual([[['data/curated/characters.json'], `chore(characters): ${name}`]]);
  });

  it('une cellule que le disque ne porte plus comme la page : refusée, située, le reste part', async () => {
    const { calls, fake } = deps();
    const out = await save(
      { ranks: [cell('rank', 'B', 'S'), cell('role', 'dps', 'support')] },
      fake,
    );

    expect(out.ok).toBe(false);
    expect(out.written).toBe(true);
    expect(out.stale).toBe(false);
    expect(out.refused).toEqual([
      { field: 'rank', step: undefined, reason: 'la page avait « B », le disque porte « A »' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — ${name} · PvE : la page avait « B », le disque porte « A ».`,
      'rôle : dps → support',
      'git : fait',
    ]);
    expect(calls.character).toEqual([[AER, { ...ENTRY, role: 'support' }]]);
    expect(calls.git).toHaveLength(1);
  });

  it('priorité de skills et tags : par le store, sur l’entrée du disque, à leur place', async () => {
    const { calls, fake } = deps({ entry: { rank: 'A', videos: ENTRY.videos } });
    const out = await saveCharacterSheet(
      AER,
      {
        curated: { skillPriority: { first: 2, ultimate: 3 }, tags: ['free'] },
        was: { rank: 'A', videos: ENTRY.videos },
      },
      fake,
    );

    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(out.log).toEqual(['priorité de skills : 2 · — · 3', 'tags : free', 'git : fait']);
    expect(calls.character).toEqual([
      [
        AER,
        {
          rank: 'A',
          tags: ['free'],
          skillPriority: { first: 2, ultimate: 3 },
          videos: ENTRY.videos,
        },
      ],
    ]);
    // Un champ nouveau prend sa place dans l'entrée, pas la queue après les vidéos.
    expect(Object.keys(calls.character[0][1])).toEqual(['rank', 'tags', 'skillPriority', 'videos']);
  });

  const SURF = {
    platform: 'youtube',
    id: 'aaaaaaaaaaa',
    title: 'Slacking Surfer, Aer',
    author: 'OUTERPLANE',
    uploadDate: '2025-09-22T10:00:00Z',
  };

  it('des vidéos : la liste de la page, nettoyée, écrite à sa place ; le cache rafraîchi part dans le MÊME commit', async () => {
    const { calls, fake, refreshed } = deps();
    const out = await save(
      {
        curated: {
          // Une clé hors du modèle et un champ vide ne s'écrivent pas.
          videos: [
            ...ENTRY.videos!,
            { ...SURF, thumbnail: 'https://i.ytimg.com/x.jpg', label: '' } as never,
            { platform: 'youtube', id: 'bbbbbbbbbbb', title: '' },
          ],
        },
      },
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: ['vidéos : 3', 'cache video-meta rafraîchi.', 'git : fait'],
      written: true,
      stale: false,
      refused: [],
    });
    expect(calls.character).toEqual([
      [
        AER,
        { ...ENTRY, videos: [...ENTRY.videos!, SURF, { platform: 'youtube', id: 'bbbbbbbbbbb' }] },
      ],
    ]);
    expect(Object.keys(calls.character[0][1])).toEqual(Object.keys(ENTRY));
    expect(Object.keys(calls.character[0][1].videos![1])).toEqual([
      'platform',
      'id',
      'title',
      'author',
      'uploadDate',
    ]);
    expect(refreshed.n).toBe(1);
    expect(calls.git).toEqual([
      [
        ['data/curated/characters.json', 'data/generated/video-meta.json'],
        `chore(characters): ${name}`,
      ],
    ]);
  });

  it('des vidéos : la dernière retirée retire la clé ; une entrée d’une autre plateforme repart telle quelle', async () => {
    const { calls, fake, refreshed } = deps();
    const out = await save({ curated: { videos: [] } }, fake);
    expect(out.log).toEqual(['vidéos retirées', 'cache video-meta rafraîchi.', 'git : fait']);
    expect(calls.character[0][1]).not.toHaveProperty('videos');
    expect(refreshed.n).toBe(1);

    const twitch = { platform: 'twitch', id: '2222222222', title: 'VOD' };
    const other = deps({ entry: { rank: 'A', videos: [twitch] } });
    await saveCharacterSheet(
      AER,
      { curated: { videos: [twitch, SURF] }, was: { rank: 'A', videos: [twitch] } },
      other.fake,
    );
    expect(other.calls.character[0][1].videos).toEqual([twitch, SURF]);
  });

  it('des vidéos : les trois plateformes du site s’écrivent telles quelles, sans auteur ni date pour Twitch et Bilibili', async () => {
    const { calls, fake } = deps();
    const twitch = { platform: 'twitch', id: '2222222222', title: 'VOD' };
    const bilibili = { platform: 'bilibili', id: 'BV11EXHBNEt2', title: '异域战记' };
    const out = await save({ curated: { videos: [SURF, twitch, bilibili] } }, fake);
    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(calls.character[0][1].videos).toEqual([SURF, twitch, bilibili]);
    expect(calls.character[0][1].videos!.slice(1).map((v) => Object.keys(v))).toEqual([
      ['platform', 'id', 'title'],
      ['platform', 'id', 'title'],
    ]);
  });

  it('des vidéos : `was` contrôlé — le disque en a changé : `stale`, rien n’est écrit ni rafraîchi', async () => {
    const { calls, fake, refreshed } = deps();
    const out = await saveCharacterSheet(
      AER,
      { curated: { videos: [SURF] }, was: { ...ENTRY, videos: [] } },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: false, stale: true });
    expect(out.refused).toEqual([
      { field: 'videos', reason: 'le disque a changé depuis le chargement' },
    ]);
    expect(out.log[0]).toBe(`REFUSÉ — ${name} · vidéos : le disque a changé depuis le chargement.`);
    expect(calls.character).toEqual([]);
    expect(refreshed.n).toBe(0);
    expect(calls.git).toEqual([]);
  });

  it('des vidéos : une forme fausse ou un doublon est refusé au champ, sans écriture ; la liste du disque renvoyée ne rafraîchit rien', async () => {
    for (const [videos, reason] of [
      ['abc', 'une liste attendue'],
      [['abc'], 'forme inattendue'],
      [[{ id: 'aaaaaaaaaaa' }], 'une vidéo sans plateforme'],
      [[{ platform: 'youtube', id: ' ' }], 'une vidéo sans id'],
      // Une quatrième plateforme : le site ne saurait pas la rendre.
      [[SURF, { platform: 'vimeo', id: '123456' }], "« vimeo » n'est pas une plateforme connue"],
      [[{ ...SURF, platform: 'YouTube' }], "« YouTube » n'est pas une plateforme connue"],
      [[SURF, { platform: 'youtube', id: SURF.id }], `« ${SURF.id} » est en double`],
      [[{ ...SURF, title: 42 }], `${SURF.id} · title : une chaîne attendue`],
    ] as const) {
      const { calls, fake, refreshed } = deps();
      const out = await save({ curated: { videos: videos as never } }, fake);
      expect(out).toMatchObject({ ok: false, written: false, stale: false });
      expect(out.refused).toEqual([{ field: 'videos', reason }]);
      expect(calls.character).toEqual([]);
      expect(refreshed.n).toBe(0);
      expect(calls.git).toEqual([]);
    }

    const same = deps();
    const out = await save({ curated: { videos: ENTRY.videos } }, same.fake);
    expect(out).toMatchObject({ ok: true, written: false });
    expect(same.refreshed.n).toBe(0);
  });

  it('des vidéos : le store refuse — ni cache ni commit ; le cache en échec n’arrête pas le commit du curé', async () => {
    const refusing = deps({ errors: () => ['videos[1].id : vide'] });
    const r1 = await save({ curated: { videos: [...ENTRY.videos!, SURF] } }, refusing.fake);
    expect(r1.refused).toEqual([{ field: 'videos', reason: 'videos[1].id : vide' }]);
    expect(refusing.refreshed.n).toBe(0);
    expect(refusing.calls.git).toEqual([]);

    const down = deps({ videoMetaError: 'YouTube API : HTTP 403' });
    const r2 = await save({ curated: { videos: [...ENTRY.videos!, SURF] } }, down.fake);
    expect(r2).toMatchObject({ ok: true, written: true, refused: [] });
    expect(r2.log).toEqual([
      'vidéos : 2',
      'cache video-meta NON rafraîchi (YouTube API : HTTP 403) — `pnpm datagen:video-meta` le rattrapera.',
      'git : fait',
    ]);
    // Le cache n'a pas été réécrit : il ne part pas.
    expect(down.calls.git).toEqual([
      [['data/curated/characters.json'], `chore(characters): ${name}`],
    ]);
  });

  it('une priorité vidée et un tag décoché retirent leur clé', async () => {
    const { calls, fake } = deps();
    const out = await save({ curated: { skillPriority: {}, tags: [] } }, fake);

    expect(out.log).toEqual(['priorité de skills retirée', 'tags retirés', 'git : fait']);
    const written = calls.character[0][1];
    expect(written).not.toHaveProperty('skillPriority');
    expect(written).not.toHaveProperty('tags');
    expect(written.videos).toEqual(ENTRY.videos);
  });

  it('une Core Fusion n’a pas de priorité de skills : refusée, rien d’écrit ; la vider passe', async () => {
    const CF = getAllCharacters().find((c) => c.fusion)!.id;
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      CF,
      { was: {}, curated: { skillPriority: { first: 1, second: 2 } } },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: false, stale: false });
    expect(out.refused).toEqual([
      {
        field: 'skillPriority',
        reason: 'une Core Fusion monte tous ses skills en même temps, sans ordre',
      },
    ]);
    expect(calls.character).toEqual([]);
    expect(calls.git).toEqual([]);

    const left = { skillPriority: { first: 1 }, tags: ['free'] };
    const kept = deps();
    const base = kept.fake.disk();
    kept.fake.disk = () => ({ ...base, curated: { ...base.curated, [CF]: left } });
    const emptied = await saveCharacterSheet(
      CF,
      { was: left, curated: { skillPriority: {} } },
      kept.fake,
    );
    expect(emptied.refused).toEqual([]);
    expect(kept.calls.character).toEqual([[CF, { tags: ['free'] }]]);
  });

  it('rangs PUIS champs hors rangs : la seconde écriture repart de la première, UN commit', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('rankPvp', 'C', 'B')],
        curated: { skillPriority: { first: 1, second: 2, ultimate: 3 } },
      },
      fake,
    );

    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(calls.character).toEqual([
      [AER, { ...ENTRY, rankPvp: 'B' }],
      [AER, { ...ENTRY, rankPvp: 'B', skillPriority: { first: 1, second: 2, ultimate: 3 } }],
    ]);
    expect(calls.git).toEqual([[['data/curated/characters.json'], `chore(characters): ${name}`]]);
    expect(out.log).toEqual(['PvP : C → B', 'priorité de skills : 1 · 2 · 3', 'git : fait']);
  });

  it('`stale` : le disque a changé sous un champ de la fiche — refus SANS écriture, rangs compris', async () => {
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      AER,
      {
        ranks: [cell('rank', 'A', 'S')],
        curated: { skillPriority: { first: 1 } },
        // La page avait chargé d'autres priorités que celles du disque.
        was: { ...ENTRY, skillPriority: { first: 1, second: 2, ultimate: 3 } },
      },
      fake,
    );

    expect(out).toEqual({
      ok: false,
      log: [
        `REFUSÉ — ${name} · priorité de skills : le disque a changé depuis le chargement.`,
        'Rien à enregistrer.',
      ],
      written: false,
      stale: true,
      refused: [{ field: 'skillPriority', reason: 'le disque a changé depuis le chargement' }],
    });
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('le disque a bougé AILLEURS (une vidéo ajoutée) : la fiche n’est pas `stale` pour autant', async () => {
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      AER,
      { curated: { tags: [] }, was: { ...ENTRY, videos: [] } },
      fake,
    );
    expect(out).toMatchObject({ ok: true, stale: false, written: true });
    // La vidéo du disque est reprise : c'est lui qui est réécrit, pas `was`.
    expect(calls.character[0][1].videos).toEqual(ENTRY.videos);
  });

  it('un tag qui n’est pas humain, une priorité qui n’est pas un entier : refusés, situés', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('rank', 'A', 'B')],
        curated: {
          tags: ['premium'],
          skillPriority: { first: 1.5 },
        },
      },
      fake,
    );

    expect(out.ok).toBe(false);
    expect(out.refused).toEqual([
      { field: 'skillPriority', reason: "« 1.5 » n'est pas un entier" },
      { field: 'tags', reason: "« premium » n'est pas un tag humain" },
    ]);
    // Le rang, lui, est parti.
    expect(calls.character).toEqual([[AER, { ...ENTRY, rank: 'B' }]]);
    expect(calls.git).toHaveLength(1);
  });

  it('un tag hérité du disque qui n’est pas humain reste, la fiche ne le montre pas', async () => {
    const entry = { ...ENTRY, tags: ['legacy', 'free'] };
    const { calls, fake } = deps({ entry });
    await saveCharacterSheet(AER, { curated: { tags: [] }, was: entry }, fake);
    expect(calls.character[0][1].tags).toEqual(['legacy']);
  });

  it('un refus de schéma du store : rendu tel quel, les champs marqués, rien de committé', async () => {
    const { calls, fake } = deps({ errors: () => ['curated[2000055].tags — attendu un tableau'] });
    const out = await save({ curated: { tags: [] } }, fake);

    expect(out).toMatchObject({ ok: false, written: false, stale: false });
    expect(out.refused).toEqual([
      { field: 'tags', reason: 'curated[2000055].tags — attendu un tableau' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — ${name} : curated[2000055].tags — attendu un tableau`,
      'Rien à enregistrer.',
    ]);
    expect(calls.git).toEqual([]);
  });

  it('un rang d’EE dans le lot : le store des EE, et son fichier dans le même commit', async () => {
    const { calls, fake } = deps();
    const out = await save({ ranks: [cell('eeRank', 'A', 'B'), cell('rank', 'A', 'S')] }, fake);

    expect(out.ok).toBe(true);
    expect(calls.ee).toEqual([
      [AER, { rank: 'B', rank10: 'S', chipHide: ['x'], chipAdd: undefined }],
    ]);
    expect(calls.git).toEqual([
      [
        ['data/curated/characters.json', 'data/curated/equipment.json'],
        `chore(characters): ${name}`,
      ],
    ]);
  });

  it('une cellule d’un autre perso n’est pas de la fiche', async () => {
    const { calls, fake } = deps();
    const out = await save({ ranks: [change('dianne', 'rank', 'S', 'A')] }, fake);
    expect(out).toMatchObject({ ok: false, written: false });
    expect(out.refused).toEqual([
      { field: 'rank', step: undefined, reason: 'cette cellule n’est pas de ce perso' },
    ]);
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('le disque porte déjà tout : ni écriture, ni commit, ni refus', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('rank', 'B', 'A')],
        curated: { tags: ['free'], skillPriority: ENTRY.skillPriority },
      },
      fake,
    );
    expect(out).toEqual({
      ok: true,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
      written: false,
      stale: false,
      refused: [],
    });
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('sans changement, ou pour un perso hors du roster : refusé avant toute lecture', async () => {
    const { calls, fake } = deps();
    expect(await saveCharacterSheet(AER, { was: ENTRY }, fake)).toMatchObject({
      ok: false,
      log: ['Aucune modification à enregistrer.'],
    });
    expect(await saveCharacterSheet(AER, undefined, fake)).toMatchObject({ ok: false });
    expect(
      await saveCharacterSheet('nope', { ranks: [change('nope', 'rank', '', 'S')] }, fake),
    ).toMatchObject({ ok: false, log: ['perso inconnu : nope.'], written: false });
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('un commit qui échoue : la fiche est écrite, le geste est en échec', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué : x'] } });
    const out = await save({ ranks: [cell('rank', 'A', 'S')] }, fake);
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.log.at(-1)).toBe('git commit a échoué : x');
  });

  // ------------------------------------------- pros / cons et synergies
  const PRO = { en: 'Gains an {B/BT_ADDITIVE_TURN}', fr: 'Gagne un {B/BT_ADDITIVE_TURN}' };
  const CON = { en: 'Weak against {E/Earth}' };
  const ALLY = '2000096';

  it('pros et cons : contrôlés, écrits à leur place dans l’entrée, une ligne vide retirée', async () => {
    const { calls, fake } = deps();
    const out = await save(
      { curated: { prosCons: { pros: [PRO, { en: '  ', fr: '' }], cons: [CON] } } },
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: ['pros / cons : 1 pro, 1 con', 'git : fait'],
      written: true,
      stale: false,
      refused: [],
    });
    expect(calls.character).toEqual([[AER, { ...ENTRY, prosCons: { pros: [PRO], cons: [CON] } }]]);
    expect(Object.keys(calls.character[0][1])).toEqual(Object.keys(ENTRY));
    expect(calls.git).toEqual([[['data/curated/characters.json'], `chore(characters): ${name}`]]);
  });

  // Trois pros traduits, et ce que la page envoie quand leur anglais a bougé :
  // les textes PAR RANG, et `from`, le rang qui porte les traductions de chaque ligne.
  const pro = (word: string) => ({ en: word, fr: `fr:${word}`, es: `es:${word}` });
  const THREE = { ...ENTRY, prosCons: { pros: [pro('a'), pro('b'), pro('c')], cons: [] } };
  const realign = async (
    pros: Partial<Record<'en' | 'fr' | 'es', string>>[],
    from: (number | null)[],
  ) => {
    const { calls, fake } = deps({ entry: THREE });
    const out = await save(
      { curated: { prosCons: { pros, cons: [], from: { pros: from } } }, was: THREE },
      fake,
    );
    return { out, written: calls.character[0]?.[1].prosCons?.pros };
  };

  it('`from` : la 2e ligne de trois effacée — la 3e garde ses traductions, celles de la 2e sont retranchées et dites', async () => {
    // « c » est monté au rang 2, où les traductions de « b » sont restées.
    const { out, written } = await realign(
      [pro('a'), { ...pro('b'), en: 'c' }, { fr: 'fr:c', es: 'es:c' }],
      [0, 2],
    );
    expect(written).toEqual([pro('a'), pro('c')]);
    expect(Object.keys(written?.[1] ?? {})).toEqual(['en', 'fr', 'es']);
    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(out.log[0]).toBe('pros / cons : 2 pros, 0 con — 1 traduction orpheline retranchée');
  });

  it('`from` : une ligne insérée au milieu n’a que son anglais, les suivantes gardent leurs traductions', async () => {
    const { out, written } = await realign(
      [pro('a'), { ...pro('b'), en: 'new' }, { ...pro('c'), en: 'b' }, { en: 'c' }],
      [0, null, 1, 2],
    );
    expect(written).toEqual([pro('a'), { en: 'new' }, pro('b'), pro('c')]);
    expect(out.log[0]).toBe('pros / cons : 4 pros, 0 con — 1 ligne nouvelle sans traduction');
  });

  it('`from` : deux lignes réordonnées — leurs traductions suivent ; une ligne retouchée perd les siennes', async () => {
    const swapped = await realign(
      [{ ...pro('a'), en: 'b' }, { ...pro('b'), en: 'a' }, pro('c')],
      [1, 0, 2],
    );
    expect(swapped.written).toEqual([pro('b'), pro('a'), pro('c')]);
    expect(swapped.out.log[0]).toBe('pros / cons : 3 pros, 0 con');

    const retyped = await realign([pro('a'), { ...pro('b'), en: 'b!' }, pro('c')], [0, null, 2]);
    expect(retyped.written).toEqual([pro('a'), { en: 'b!' }, pro('c')]);
    expect(retyped.out.log[0]).toBe(
      'pros / cons : 3 pros, 0 con — 1 ligne nouvelle sans traduction, 1 traduction orpheline retranchée',
    );
  });

  it('`from` : seules les traductions bougent — chaque ligne à son rang, rien ne change', async () => {
    const pros = [pro('a'), { ...pro('b'), fr: 'fr:B' }, pro('c')];
    const { out, written } = await realign(pros, [0, 1, 2]);
    expect(written).toEqual(pros);
    expect(out.log[0]).toBe('pros / cons : 3 pros, 0 con');
    // Le contrôle des tags vaut pour le texte RÉALIGNÉ, situé au rang de la ligne.
    const bad = await realign([{ en: 'x' }, { en: 'y', fr: '{B/Foo}' }, { fr: 'ok' }], [1, 2]);
    expect(bad.out.refused).toEqual([
      {
        field: 'prosCons',
        list: 'pros',
        index: 0,
        reason: 'fr : tag inconnu {B/Foo} (effet inconnu)',
      },
    ]);
    expect(bad.written).toBeUndefined();
  });

  it('`from` mal formé : un rang hors de l’envoi, pris deux fois, ou une ligne anglaise sans rang — refusé, rien n’est écrit', async () => {
    for (const from of [[0, 3], [1, 1], [0, 1, 2, 2], ['0'], 'x'] as unknown[]) {
      const { out, written } = await realign(
        [pro('a'), pro('b'), pro('c')],
        from as (number | null)[],
      );
      expect(written, JSON.stringify(from)).toBeUndefined();
      expect(
        out.refused.map((r) => [r.field, r.list]),
        JSON.stringify(from),
      ).toEqual([['prosCons', undefined]]);
      expect(out.refused[0].reason).toContain('pros · rangs d’origine');
    }
    const { out, written } = await realign([pro('a'), pro('b'), pro('c')], [0, 1]);
    expect(written).toBeUndefined();
    expect(out.refused).toEqual([
      {
        field: 'prosCons',
        list: 'pros',
        index: 2,
        reason: 'une ligne anglaise sans rang d’origine',
      },
    ]);
  });

  it('un tag inconnu : refus SITUÉ à la ligne, rien n’est écrit ni committé', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        curated: {
          prosCons: {
            pros: [PRO, CON, { en: 'Grants {B/Foo}' }],
            cons: [{ en: 'ok', fr: 'voir {P/Personne}' }],
          },
        },
      },
      fake,
    );

    expect(out).toEqual({
      ok: false,
      log: [
        `REFUSÉ — ${name} · pros[2] : tag inconnu {B/Foo} (effet inconnu).`,
        `REFUSÉ — ${name} · cons[0] : fr : tag inconnu {P/Personne} (perso inconnu).`,
        'Rien à enregistrer.',
      ],
      written: false,
      stale: false,
      refused: [
        {
          field: 'prosCons',
          list: 'pros',
          index: 2,
          reason: 'tag inconnu {B/Foo} (effet inconnu)',
        },
        {
          field: 'prosCons',
          list: 'cons',
          index: 0,
          reason: 'fr : tag inconnu {P/Personne} (perso inconnu)',
        },
      ],
    });
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('une ligne sans anglais, ou écrite partout avec d’autres balises : refusée comme une note de Gear reco', async () => {
    const { calls, fake } = deps();
    const everywhere = Object.fromEntries(LANGS.map((l) => [l, 'no tag']));
    const out = await save(
      {
        curated: {
          prosCons: {
            pros: [{ fr: 'sans anglais' }, { ...everywhere, en: 'vs {E/Earth}' }],
          },
        },
      },
      fake,
    );

    expect(out.refused.map((r) => [r.list, r.index])).toEqual([
      ['pros', 0],
      ['pros', 1],
    ]);
    expect(out.refused[0].reason).toBe('pas de texte « en », la langue de repli');
    expect(out.refused[1].reason).toContain('fr : balises « aucune », « en » porte « {E/Earth} »');
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('une langue inconnue, une forme fausse : refusées, situées', async () => {
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      AER,
      {
        curated: {
          prosCons: { pros: [{ en: 'a', de: 'b' }, 'texte'] },
          synergies: 'x',
        } as unknown as CharacterSheetChanges['curated'],
        was: ENTRY,
      },
      fake,
    );
    expect(out.refused).toEqual([
      { field: 'prosCons', list: 'pros', index: 0, reason: 'langue inconnue « de »' },
      { field: 'prosCons', list: 'pros', index: 1, reason: 'forme inattendue' },
      { field: 'synergies', reason: 'forme inattendue' },
    ]);
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('synergies : des héros du roster, une raison contrôlée ; sans texte, la raison n’est pas écrite', async () => {
    const { calls, fake } = deps({ others: [ALLY, '2000014'] });
    const out = await save(
      {
        curated: {
          synergies: [
            { heroes: [ALLY, '2000014'], reason: { en: 'More {B/BT_ADDITIVE_TURN}' } },
            { heroes: [ALLY], reason: { en: ' ' } },
          ],
        },
      },
      fake,
    );

    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(out.log).toEqual(['synergies : 2 groupes', 'git : fait']);
    const written = calls.character[0][1];
    expect(written.synergies).toEqual([
      { heroes: [ALLY, '2000014'], reason: { en: 'More {B/BT_ADDITIVE_TURN}' } },
      { heroes: [ALLY] },
    ]);
    // Un champ nouveau se range en queue d'entrée, après les vidéos : sa place dans le fichier.
    expect(Object.keys(written).at(-1)).toBe('synergies');
    expect(Object.keys(written).slice(0, -1)).toEqual(Object.keys(ENTRY));
  });

  it('un héros hors du roster, un groupe sans héros, une raison au tag inconnu : refusés, situés, rien d’écrit', async () => {
    const { calls, fake } = deps({ others: [ALLY] });
    const out = await save(
      {
        curated: {
          synergies: [
            { heroes: [ALLY] },
            { heroes: [ALLY, 'nope'] },
            { heroes: [], reason: { en: 'alone' } },
            { heroes: [ALLY], reason: { en: 'with {D/Foo}' } },
          ],
        },
      },
      fake,
    );

    expect(out.ok).toBe(false);
    expect(out.written).toBe(false);
    expect(out.refused).toEqual([
      { field: 'synergies', list: 'synergies', index: 1, reason: 'hors du roster : « nope »' },
      { field: 'synergies', list: 'synergies', index: 2, reason: 'groupe sans héros' },
      {
        field: 'synergies',
        list: 'synergies',
        index: 3,
        reason: 'tag inconnu {D/Foo} (effet inconnu)',
      },
    ]);
    expect(out.log[0]).toBe(`REFUSÉ — ${name} · synergies[1] : hors du roster : « nope ».`);
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('pros + rangs : deux écritures, la seconde sur la première, UN commit', async () => {
    const { calls, fake } = deps({ others: [ALLY] });
    const out = await save(
      {
        ranks: [cell('rank', 'A', 'S')],
        curated: { prosCons: { pros: [PRO], cons: [] }, synergies: [{ heroes: [ALLY] }] },
      },
      fake,
    );

    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(out.log).toEqual([
      'PvE : A → S',
      'pros / cons : 1 pro, 0 con',
      'synergies : 1 groupe',
      'git : fait',
    ]);
    expect(calls.character).toHaveLength(2);
    expect(calls.character[0]).toEqual([AER, { ...ENTRY, rank: 'S' }]);
    expect(calls.character[1][1]).toEqual({
      ...ENTRY,
      rank: 'S',
      prosCons: { pros: [PRO], cons: [] },
      synergies: [{ heroes: [ALLY] }],
    });
    expect(calls.git).toEqual([[['data/curated/characters.json'], `chore(characters): ${name}`]]);
  });

  it('des pros refusés n’arrêtent pas un rang : il part, eux gardent leur refus', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('rank', 'A', 'S')],
        curated: { prosCons: { pros: [{ en: '{B/Foo}' }] } },
      },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.refused.map((r) => [r.field, r.list, r.index])).toEqual([['prosCons', 'pros', 0]]);
    expect(calls.character).toEqual([[AER, { ...ENTRY, rank: 'S' }]]);
    expect(calls.git).toHaveLength(1);
  });

  it('listes vidées : la clé s’en va ; listes que le disque porte déjà : rien', async () => {
    const entry = { ...ENTRY, synergies: [{ heroes: [ALLY] }] };
    const emptied = deps({ entry, others: [ALLY] });
    const out = await saveCharacterSheet(
      AER,
      { curated: { prosCons: { pros: [], cons: [] }, synergies: [] }, was: entry },
      emptied.fake,
    );
    expect(out.log).toEqual(['pros / cons retirés', 'synergies retirées', 'git : fait']);
    expect(emptied.calls.character[0][1]).not.toHaveProperty('prosCons');
    expect(emptied.calls.character[0][1]).not.toHaveProperty('synergies');

    const same = deps({ entry, others: [ALLY] });
    expect(
      await saveCharacterSheet(
        AER,
        // `cons` absent du disque comme de l'envoi, ou vide : la même liste.
        {
          curated: { prosCons: { pros: [{ en: 'strong' }] }, synergies: entry.synergies },
          was: entry,
        },
        same.fake,
      ),
    ).toMatchObject({
      ok: true,
      written: false,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
    });
    expect(same.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('`stale` : le disque a changé sous les pros ou les synergies — refus sans écriture', async () => {
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      AER,
      {
        curated: { prosCons: { pros: [PRO] }, synergies: [] },
        // La page avait chargé d'autres pros ; les synergies, elles, n'ont pas bougé.
        was: { ...ENTRY, prosCons: { pros: [{ en: 'older' }], cons: [] } },
      },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: false, stale: true });
    expect(out.refused).toEqual([
      { field: 'prosCons', reason: 'le disque a changé depuis le chargement' },
    ]);
    expect(out.log[0]).toBe(
      `REFUSÉ — ${name} · pros / cons : le disque a changé depuis le chargement.`,
    );
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  // ------------------------------------------------- les chips de skills (`kit`)
  const KIT_FILE = 'data/curated/character-skills.json';
  const CARD_IDS = ['5502', '5504', '5504::dual'];
  const kit = (
    chipHide: Record<string, string[]> = {},
    chipAdd: Record<string, string[]> = {},
  ): CharacterKitPatch => ({ cardIds: CARD_IDS, chipHide, chipAdd });

  it('un `kit` seul : `applyCharacterKitCuration`, puis UN commit qui porte character-skills.json', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        kit: kit({ '5502': [' SYS_BUFF_REMOVE_BUFF ', 'SYS_BUFF_REMOVE_BUFF'] }, { '5504': ['1'] }),
      },
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: [
        'chips de « To the Beach? » : 1 masquée, 0 ajoutée',
        'chips de « Chain Passive » : 0 masquée, 1 ajoutée',
        'git : fait',
      ],
      written: true,
      stale: false,
      refused: [],
    });
    // Les cartes sont celles que le SERVEUR calcule ; les listes, nettoyées.
    expect(calls.kit).toEqual([
      {
        cardIds: CARD_IDS,
        chipHide: { '5502': ['SYS_BUFF_REMOVE_BUFF'] },
        chipAdd: { '5504': ['1'] },
      },
    ]);
    expect(calls.character).toEqual([]);
    expect(calls.git).toEqual([[[KIT_FILE], `chore(characters): ${name}`]]);
  });

  it('un rang ET des chips : deux fichiers, toujours UN commit', async () => {
    const { calls, fake } = deps();
    const out = await save({ ranks: [cell('rank', 'A', 'S')], kit: kit({ '5504': ['7'] }) }, fake);
    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(calls.git).toEqual([
      [['data/curated/characters.json', KIT_FILE], `chore(characters): ${name}`],
    ]);
  });

  it('des chips que le disque porte déjà : le store n’est pas appelé, le fichier n’est pas du commit', async () => {
    const onDisk = { kit: { chipHide: { '5502': ['11'] }, chipAdd: { '5504': ['1'] } } };
    // Chargée vide, elle a été écrite ailleurs entre-temps : tout est refusé, sans écriture.
    const late = deps(onDisk);
    const stale = await save(
      {
        ranks: [cell('rank', 'A', 'S')],
        kit: { ...kit({ '5502': ['7'] }), was: { chipHide: {}, chipAdd: {} } },
      },
      late.fake,
    );
    expect(stale).toMatchObject({
      ok: false,
      written: false,
      stale: true,
      refused: [{ field: 'kit', card: '5502' }],
    });
    expect(late.calls).toEqual({ character: [], ee: [], kit: [], git: [] });

    const withRank = deps(onDisk);
    const sent = kit({ '5502': ['11'], '5504': [] }, { '5504': ['1'], '5502': [] });
    await save({ ranks: [cell('rank', 'A', 'S')], kit: sent }, withRank.fake);
    expect(withRank.calls.kit).toEqual([]);
    expect(withRank.calls.git).toEqual([
      [['data/curated/characters.json'], `chore(characters): ${name}`],
    ]);

    const alone = deps(onDisk);
    expect(await save({ kit: sent }, alone.fake)).toMatchObject({
      ok: true,
      written: false,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
    });
    expect(alone.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('une liste vidée part vide : le store retire la clé ; seules les listes qui bougent partent', async () => {
    const { calls, fake } = deps({
      kit: { chipHide: { '5502': ['11'], '5504': ['7'] }, chipAdd: { '5502': ['1'] } },
    });
    const out = await save({ kit: kit({ '5502': [], '5504': ['7'] }, { '5502': ['1'] }) }, fake);
    expect(calls.kit).toEqual([{ cardIds: CARD_IDS, chipHide: { '5502': [] }, chipAdd: {} }]);
    // La ligne du journal : ce que la carte porte après l'écriture.
    expect(out.log[0]).toBe('chips de « To the Beach? » : 0 masquée, 1 ajoutée');
  });

  it('un écart est un refus SITUÉ à sa carte, qui n’est pas écrite ; les autres le sont', async () => {
    const { calls, fake } = deps({ kit: { chipHide: { '5504': ['legacy'] } } });
    const out = await save(
      {
        kit: kit(
          // Une ref qui n'est pas une chip de la carte ; une ref héritée du disque reste.
          { '5502': ['nope'], '5504': ['legacy', '7'], '999': ['x'] },
          // Un effet hors du catalogue ; la même carte que le masquage valide.
          { '5504::dual': ['404'], '5502': ['1'] },
        ),
      },
      fake,
    );

    expect(out).toMatchObject({ ok: false, written: true, stale: false });
    expect(out.refused).toEqual([
      // Dans l'ordre des clés reçues : JS range d'abord celles qui sont des entiers.
      { field: 'kit', card: '999', reason: 'pas une carte de ce perso' },
      { field: 'kit', card: '5502', reason: '« nope » : pas une chip de cette carte' },
      { field: 'kit', card: '5504::dual', reason: '« 404 » : effet inconnu du glossaire' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — ${name} · chips de « 999 » : pas une carte de ce perso.`,
      `REFUSÉ — ${name} · chips de « To the Beach? » : « nope » : pas une chip de cette carte.`,
      `REFUSÉ — ${name} · chips de « Dual » : « 404 » : effet inconnu du glossaire.`,
      'chips de « Chain Passive » : 2 masquées, 0 ajoutée',
      'git : fait',
    ]);
    // La carte en écart n'est écrite pour AUCUNE de ses deux listes.
    expect(calls.kit).toEqual([
      { cardIds: CARD_IDS, chipHide: { '5504': ['legacy', '7'] }, chipAdd: {} },
    ]);
    expect(calls.git).toEqual([[[KIT_FILE], `chore(characters): ${name}`]]);
  });

  it('un refus du store est situé à la carte qu’il nomme ; rien n’est committé', async () => {
    const { calls, fake } = deps({
      kitErrors: () => ['chipAdd[5504::dual] : string list expected', 'cardIds missing'],
    });
    const out = await save({ kit: kit({}, { '5504::dual': ['7'] }) }, fake);
    expect(out).toMatchObject({ ok: false, written: false });
    expect(out.refused).toEqual([
      { field: 'kit', card: '5504::dual', reason: 'string list expected' },
      { field: 'kit', reason: 'cardIds missing' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — ${name} · chips de « Dual » : string list expected.`,
      `REFUSÉ — ${name} · chips : cardIds missing.`,
      'Rien à enregistrer.',
    ]);
    expect(calls.git).toEqual([]);
  });

  it('une forme fausse, ou des cartes illisibles : un refus du champ, le reste part', async () => {
    const shape = deps();
    for (const bad of [[], 'x', { chipHide: [] }] as unknown[]) {
      const out = await save({ kit: bad as CharacterKitPatch }, shape.fake);
      expect(out.refused.map((r) => [r.field, r.card])).toEqual([['kit', undefined]]);
    }
    expect(shape.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
    expect(
      (await save({ kit: { cardIds: [], chipAdd: { '5502': [1] } } as never }, shape.fake)).refused,
    ).toEqual([{ field: 'kit', card: '5502', reason: 'chipAdd : une liste de refs attendue' }]);

    const blind = deps({
      kitRead: async () => {
        throw new Error('tables du jeu absentes');
      },
    });
    const out = await save(
      { ranks: [cell('rank', 'A', 'S')], kit: kit({ '5502': ['11'] }) },
      blind.fake,
    );
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.refused).toEqual([
      { field: 'kit', reason: 'kit illisible (tables du jeu absentes)' },
    ]);
    expect(blind.calls.kit).toEqual([]);
    expect(blind.calls.git).toEqual([
      [['data/curated/characters.json'], `chore(characters): ${name}`],
    ]);
  });

  it('`stale` sur un champ de la fiche : les chips ne partent pas non plus', async () => {
    const { calls, fake } = deps();
    const out = await saveCharacterSheet(
      AER,
      { curated: { tags: [] }, was: { ...ENTRY, tags: [] }, kit: kit({ '5502': ['11'] }) },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: false, stale: true });
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  // ------------------------------------------------------ les chips de l'EE (`ee`)
  const EE_FILE = 'data/curated/equipment.json';
  /** L'entrée curée de l'EE que la page avait chargée : celle du disque factice. */
  const EE_WAS = { rank: 'A', rank10: 'S', chipHide: ['x'], chipAdd: [] as string[] };
  const eeChips = (
    chipHide: string[],
    chipAdd: string[] = [],
    was = EE_WAS,
  ): NonNullable<CharacterSheetChanges['ee']> => ({ chipHide, chipAdd, was });
  const AUTO = 'SYS_BUFF_ACTION_GAUGE_UP';

  it('un rang d’EE ET ses chips : UN `upsertEe`, les quatre champs fusionnés, UN commit', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('eeRank10', 'S', 'A')],
        // Nettoyées et dédoublonnées ; `x`, héritée du disque sans être une chip, reste.
        ee: eeChips(['x', ` ${AUTO} `, AUTO], ['7', '7']),
      },
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: ['EE +10 : S → A', "chips de l'EE : 2 masquées, 1 ajoutée", 'git : fait'],
      written: true,
      stale: false,
      refused: [],
    });
    // Deux écritures bâties sur le disque d'avant s'écraseraient : il n'y en a qu'une.
    expect(calls.ee).toEqual([
      [AER, { rank: 'A', rank10: 'A', chipHide: ['x', AUTO], chipAdd: ['7'] }],
    ]);
    expect(calls.character).toEqual([]);
    expect(calls.git).toEqual([[[EE_FILE], `chore(characters): ${name}`]]);
  });

  it('des chips seules : les rangs du disque repartent avec elles ; une liste vidée part vide', async () => {
    const { calls, fake } = deps();
    const out = await save({ ee: eeChips([], ['1']) }, fake);
    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(out.log).toEqual(["chips de l'EE : 0 masquée, 1 ajoutée", 'git : fait']);
    expect(calls.ee).toEqual([[AER, { rank: 'A', rank10: 'S', chipHide: [], chipAdd: ['1'] }]]);
  });

  it('une chip hors des AUTO, un effet hors du catalogue : un refus SITUÉ, les chips ne partent pas — le rang, si', async () => {
    const { calls, fake } = deps();
    const out = await save(
      { ranks: [cell('eeRank', 'A', 'B')], ee: eeChips(['x', 'nope'], ['404', '7']) },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: true, stale: false });
    expect(out.refused).toEqual([
      {
        field: 'ee',
        reason: '« nope » : pas une chip de cet EE ; « 404 » : effet inconnu du glossaire',
      },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — ${name} · chips de l'EE : « nope » : pas une chip de cet EE ; « 404 » : effet inconnu du glossaire.`,
      'EE base : A → B',
      'git : fait',
    ]);
    // Le rang part sur les chips du DISQUE, pas sur celles de la page.
    expect(calls.ee).toEqual([
      [AER, { rank: 'B', rank10: 'S', chipHide: ['x'], chipAdd: undefined }],
    ]);

    const alone = deps();
    expect(await save({ ee: eeChips(['x'], ['404']) }, alone.fake)).toMatchObject({
      ok: false,
      written: false,
      refused: [{ field: 'ee', reason: '« 404 » : effet inconnu du glossaire' }],
    });
    expect(alone.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('`stale` : l’entrée curée de l’EE a changé depuis le chargement — refus SANS écriture, rangs compris', async () => {
    const { calls, fake } = deps();
    const out = await save(
      {
        ranks: [cell('rank', 'A', 'S'), cell('eeRank', 'A', 'B')],
        // La page avait chargé un autre rang +10 : l'onglet Rangs a écrit entre-temps.
        ee: eeChips(['x', AUTO], [], { ...EE_WAS, rank10: 'A' }),
      },
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: false, stale: true });
    expect(out.refused).toEqual([
      { field: 'ee', reason: 'le disque a changé depuis le chargement' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — EE de ${name} : le disque a changé depuis le chargement.`,
      'Rien à enregistrer.',
    ]);
    expect(calls).toEqual({ character: [], ee: [], kit: [], git: [] });
    // Des chips que la page n'avait pas : périmé aussi.
    const chips = deps();
    expect(
      await save({ ee: eeChips([AUTO], [], { ...EE_WAS, chipHide: [] }) }, chips.fake),
    ).toMatchObject({ stale: true, written: false });
    expect(chips.calls.ee).toEqual([]);
  });

  it('des chips que le disque porte déjà : le store n’est pas appelé, equipment.json n’est pas du commit', async () => {
    const withRank = deps();
    await save({ ranks: [cell('rank', 'A', 'S')], ee: eeChips(['x']) }, withRank.fake);
    expect(withRank.calls.ee).toEqual([]);
    expect(withRank.calls.git).toEqual([
      [['data/curated/characters.json'], `chore(characters): ${name}`],
    ]);

    const alone = deps();
    expect(await save({ ee: eeChips(['x']) }, alone.fake)).toMatchObject({
      ok: true,
      written: false,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
    });
    expect(alone.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('un rang, des chips d’EE et des chips de skill : trois fichiers, toujours UN commit', async () => {
    const { calls, fake } = deps();
    const out = await save(
      { ranks: [cell('rank', 'A', 'S')], ee: eeChips(['x'], ['7']), kit: kit({ '5504': ['7'] }) },
      fake,
    );
    expect(out).toMatchObject({ ok: true, written: true, refused: [] });
    expect(calls.git).toEqual([
      [['data/curated/characters.json', EE_FILE, KIT_FILE], `chore(characters): ${name}`],
    ]);
  });

  it('un perso sans EE, une forme fausse : un refus du champ, rien n’est écrit', async () => {
    const none = deps({ noEe: true });
    expect((await save({ ee: eeChips(['x'], ['7']) }, none.fake)).refused).toEqual([
      { field: 'ee', reason: "ce perso n'a pas d'EE" },
    ]);
    expect(none.calls.ee).toEqual([]);

    const shape = deps();
    for (const bad of [
      { chipHide: 'x', was: EE_WAS },
      { chipAdd: [1], was: EE_WAS },
    ] as unknown[]) {
      const out = await save({ ee: bad as never }, shape.fake);
      expect(out.refused.map((r) => [r.field, r.reason])).toEqual([
        ['ee', expect.stringContaining('une liste de refs attendue')],
      ]);
    }
    expect(shape.calls).toEqual({ character: [], ee: [], kit: [], git: [] });
  });

  it('un refus du store des EE : le rang et les chips sont refusés, rien n’est committé', async () => {
    const { calls, fake } = deps({ eeErrors: ['ee[2000055].rank — attendu une chaîne'] });
    const out = await save({ ranks: [cell('eeRank', 'A', 'B')], ee: eeChips(['x'], ['7']) }, fake);
    expect(out).toMatchObject({ ok: false, written: false });
    expect(out.refused).toEqual([
      { field: 'ee', reason: 'ee[2000055].rank — attendu une chaîne' },
      { field: 'eeRank', step: undefined, reason: 'refusé par le store' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — EE de ${name} : ee[2000055].rank — attendu une chaîne`,
      'Rien à enregistrer.',
    ]);
    expect(calls.ee).toHaveLength(1);
    expect(calls.git).toEqual([]);
  });
});

// ------------------------------------------------------------- gear reco -----

const CATALOG: GearCatalog = {
  weapons: new Set(['w1', 'w2']),
  amulets: new Set(['a1']),
  talismans: new Set(['t1', 't2']),
  sets: new Set(['s1', 's2']),
  presets: {
    talismans: { duo: ['t1', 't2'] },
    sets: { four: [{ set: 's1', count: 4 }] },
    substats: { dps: 'ATK>CHC>SPD' },
  },
  moduleEffects: new Map([
    ['UO_MODULE_ATTACKER_01', 'striker'],
    ['UO_MODULE_ATTACKER_02', 'striker'],
    ['UO_MODULE_PRIEST_01', 'healer'],
  ]),
};

const BUILD: GearBuild = {
  weapons: [{ id: 'w1', mainStat: 'ATK%' }],
  amulets: [{ id: 'a1', mainStat: 'PEN%/CHD' }],
  talismans: ['$duo'],
  sets: [
    { preset: 'four' },
    {
      pieces: [
        { set: 's1', count: 2 },
        { set: 's2', count: 2 },
      ],
    },
  ],
  substats: '$dps',
  note: { en: 'Plain note.', fr: 'Note simple.', es: 'Nota simple.' },
};

describe('checkGearBuilds — références', () => {
  it('laisse passer un build dont tout existe, presets et pièces', () => {
    expect(checkGearBuilds([BUILD, { tags: ['dps'] }], CATALOG)).toEqual([]);
  });

  it('situe chaque référence fautive : build, slot, rang', () => {
    const issues = checkGearBuilds(
      [
        BUILD,
        {
          weapons: [{ id: 'w1' }, { id: '' }, { id: 'ghost' }],
          talismans: ['t1', '', '$nope'],
          sets: [{ preset: 'nope' }, { pieces: [] }, { pieces: [{ set: '', count: 2 }] }],
          substats: '$nope',
        },
      ],
      CATALOG,
    );

    expect(issues.map(({ build, slot, index }) => [build, slot, index])).toEqual([
      [1, 'tags', undefined],
      [1, 'weapons', 1],
      [1, 'weapons', 2],
      [1, 'talismans', 1],
      [1, 'talismans', 2],
      [1, 'sets', 0],
      [1, 'sets', 1],
      [1, 'sets', 2],
      [1, 'substats', undefined],
    ]);
  });

  it('Réacteur et Module : lignes du Réacteur, effets de la classe du perso', () => {
    const chaos = {
      ...BUILD,
      reactor: 'ELEM DMG UP%>ATK%=CHD>DMG UP%',
      module: ['UO_MODULE_ATTACKER_02', 'UO_MODULE_ATTACKER_01'],
    };
    expect(checkGearBuilds([chaos], CATALOG, 'striker')).toEqual([]);

    const issues = checkGearBuilds(
      [
        {
          tags: ['pve'],
          reactor: 'ATK%>SPD>>ATK%',
          module: [
            'UO_MODULE_PRIEST_01',
            '',
            'UO_MODULE_NOPE',
            'UO_MODULE_ATTACKER_01',
            'UO_MODULE_ATTACKER_01',
          ],
        },
        { tags: ['pvp'], reactor: '$dps' },
      ],
      CATALOG,
      'striker',
    );
    expect(issues.map(({ build, slot, index, message }) => [build, slot, index, message])).toEqual([
      [0, 'reactor', undefined, expect.stringContaining('ligne inconnue « SPD »')],
      [0, 'reactor', undefined, expect.stringContaining('jeton vide')],
      [0, 'reactor', undefined, '« ATK% » cité deux fois'],
      [0, 'module', 0, expect.stringContaining('module healer, le perso est striker')],
      [0, 'module', 1, 'effet non choisi'],
      [0, 'module', 2, 'effet inconnu « UO_MODULE_NOPE »'],
      [0, 'module', 4, '« UO_MODULE_ATTACKER_01 » cité deux fois'],
      [1, 'reactor', undefined, 'pas de preset de Réacteur'],
    ]);
  });

  it('les effets de Module : un par id, sa classe, son libellé anglais au plus fort', () => {
    const opts = moduleEffectOptions();
    expect(opts).toHaveLength(20);
    expect(new Set(opts.map((o) => o.class))).toEqual(
      new Set(['striker', 'defender', 'ranger', 'mage', 'healer']),
    );
    expect(opts.find((o) => o.id === 'UO_MODULE_ATTACKER_01')).toEqual({
      id: 'UO_MODULE_ATTACKER_01',
      class: 'striker',
      label: 'Increases Ultimate Skill damage by 50%.',
    });
  });

  it('ne refuse PAS une stat principale hors du pool (le fichier en porte)', () => {
    const odd = { ...BUILD, weapons: [{ id: 'w1', mainStat: 'WHATEVER' }] };
    expect(checkGearBuilds([odd], CATALOG)).toEqual([]);
  });
});

describe('checkGearBuilds — notes', () => {
  const noted = (note: GearBuild['note']): GearBuild[] => [{ ...BUILD, note }];

  it('refuse un tag sans correspondance, dans la langue qui le porte', () => {
    const issues = checkGearBuilds(
      noted({ en: 'Use {I-T/No Such Charm}.', fr: 'Sans balise.' }),
      CATALOG,
    );

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ build: 0, slot: 'note' });
    expect(issues[0].message).toContain('en : {I-T/No Such Charm}');
  });

  it('refuse un type de tag que le rendu ne connaît pas', () => {
    expect(checkGearBuilds(noted({ en: 'Bad {ZZ/x}.' }), CATALOG)).toHaveLength(1);
  });

  it('refuse une note sans anglais, la langue de repli', () => {
    const issues = checkGearBuilds(noted({ fr: 'Seulement en français.' }), CATALOG);
    expect(issues.map((i) => i.slot)).toEqual(['note']);
  });

  it('exige les MÊMES balises partout quand la note est écrite dans toutes les langues', () => {
    const all = {
      en: '{E/fire} team',
      fr: '{E/fire}',
      es: '{E/fire}',
      jp: '{E/fire}',
      kr: '{E/fire}',
    };

    expect(checkGearBuilds(noted({ ...all, zh: '{E/fire}' }), CATALOG)).toEqual([]);
    const issues = checkGearBuilds(noted({ ...all, zh: 'fire' }), CATALOG);
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('zh');
    // Une note partielle n'est pas un bloc pour le test de parité : pas contrôlée.
    expect(checkGearBuilds(noted({ en: '{E/fire}', fr: 'feu' }), CATALOG)).toEqual([]);
  });
});

describe('recos du fichier — lues, jamais écrites', () => {
  const reco = loadGearReco();
  const presets = loadGearPresets();
  const state = gearRecoState();
  const ids = (list: { id: string }[]): Set<string> => new Set(list.map((o) => o.id));
  const catalog: GearCatalog = {
    weapons: ids(state.options.weapons),
    amulets: ids(state.options.amulets),
    talismans: ids(state.options.talismans),
    sets: ids(state.options.sets),
    presets,
    moduleEffects: new Map(state.chaos.modules.map((o) => [o.id, o.class])),
  };

  it('le contrôle ne refuse AUCUN build existant (sinon son perso ne s’enregistre plus)', () => {
    const refused = Object.entries(reco).flatMap(([id, builds]) =>
      checkGearBuilds(builds, catalog).map((i) => `${id}[${i.build}] ${i.slot} — ${i.message}`),
    );
    expect(refused).toEqual([]);
  });

  it('déplier puis replier trois builds réels ne perd rien', () => {
    const all = Object.values(reco).flat();
    // Trois formes : tout en presets, plusieurs combos de sets, une note.
    const sample = [
      all.find((b) => b.talismans?.[0]?.startsWith('$') && b.substats?.startsWith('$')),
      all.find((b) => (b.sets?.length ?? 0) > 1),
      all.find((b) => b.note),
      ...all,
    ]
      .filter((b): b is GearBuild => Boolean(b))
      .filter((b, i, list) => list.indexOf(b) === i)
      .slice(0, 3);
    expect(sample).toHaveLength(3);

    for (const disk of sample) {
      const pieces = expandBuild(disk, presets);
      // Déplié : plus aucun `$slug`, que des pièces.
      expect(JSON.stringify([pieces.talismans, pieces.sets, pieces.substats])).not.toContain('$');
      expect(pieces.sets?.every((c) => !c.preset)).toBe(true);

      const back = collapseBuild(pieces, presets);
      // Replié : les MÊMES pièces une fois redépliées (deux presets de même
      // contenu se valent, d'où la comparaison en pièces et non en slugs)…
      expect(expandBuild(back, presets)).toEqual(pieces);
      // …sous forme de presets partout où le disque en citait…
      if (disk.talismans?.[0]?.startsWith('$')) expect(back.talismans?.[0]).toMatch(/^\$/);
      expect(back.sets?.map((c) => Boolean(c.preset))).toEqual(
        disk.sets?.map((c) => Boolean(c.preset)),
      );
      if (disk.substats?.startsWith('$')) expect(back.substats).toBe(disk.substats);
      // …et le reste intact.
      expect([back.tags, back.weapons, back.amulets, back.note]).toEqual([
        disk.tags,
        disk.weapons,
        disk.amulets,
        disk.note,
      ]);
    }
  });

  it('l’état d’un perso porte ses builds deux fois : en pièces et tels que le disque', () => {
    const id = Object.keys(reco)[0];
    const one = gearRecoState(id);

    expect(one.disk).toEqual(reco[id]);
    expect(one.builds).toEqual(reco[id].map((b) => expandBuild(b, presets)));
    expect(gearRecoState()).not.toHaveProperty('builds');
  });

  it('les listes portent leur icône : c’est l’image des tuiles des pickers', () => {
    for (const slot of ['weapons', 'amulets', 'talismans', 'sets'] as const) {
      expect(state.options[slot].length, slot).toBeGreaterThan(0);
      expect(
        state.options[slot].filter((o) => !o.icon).map((o) => o.label),
        slot,
      ).toEqual([]);
    }
  });

  it('une pièce porte ce que sa tuile montre : grade, étoiles, icône d’effet', () => {
    const { weapons, amulets, talismans } = state.options;
    for (const o of [...weapons, ...amulets, ...talismans]) {
      expect(['normal', 'magic', 'rare', 'unique'], o.label).toContain(o.grade);
      expect(o.star, o.label).toBeGreaterThan(0);
    }

    // Une arme unique 6★ à passif : l'icône d'effet de son premier palier.
    const sword = weapons.find((o) => o.label === 'Surefire Greatsword');
    expect(sword).toMatchObject({ grade: 'unique', star: 6, classLimits: ['striker'] });
    expect(sword?.overlayIcon).toMatch(/^TI_Icon_UO_Weapon_/);
    expect(sword?.mode).toBeUndefined();
    // Sans passif : pas d'icône d'effet.
    const steel = weapons.find((o) => o.label === 'Steel Sword');
    expect(steel).toMatchObject({ grade: 'rare', star: 6 });
    expect(steel?.overlayIcon).toBeUndefined();
    // Une variante de classe porte SON passif, sous son id à elle.
    const briareos = weapons.filter((o) => /^Briareos's Recklessness \[/.test(o.label));
    expect(briareos).toHaveLength(5);
    expect(new Set(briareos.map((o) => o.id)).size).toBe(5);
    for (const o of briareos) {
      expect(o.classLimits, o.label).toHaveLength(1);
      expect(o.overlayIcon, o.label).toBeTruthy();
    }
  });

  it('un talisman dit son type de points', () => {
    const { talismans } = state.options;
    expect(talismans.filter((o) => o.mode !== 'AP' && o.mode !== 'CP')).toEqual([]);
    const ap = talismans.find((o) => o.mode === 'AP');
    expect(ap).toMatchObject({ grade: 'unique', star: 6 });
    expect(ap?.overlayIcon).toMatch(/^TI_Icon_UO_Talisman_/);
    expect(talismans.some((o) => o.mode === 'CP')).toBe(true);
  });

  it('un set porte son icône, ses quatre pièces et ses bonus — Revenge et Patience sans 2 pièces', () => {
    const { sets } = state.options;
    for (const o of sets) {
      expect(o.setIcon, o.label).toMatch(/^TI_Icon_Set_/);
      expect(o.setIcon, o.label).toBe(o.icon);
      expect(o.pieceIcons, o.label).toHaveLength(4);
      // helmet, armor, gloves, shoes : l'ordre des tuiles d'un combo.
      for (const [i, part] of ['Helmet', 'Armor', 'Gloves', 'Shoes'].entries())
        expect(o.pieceIcons?.[i], o.label).toContain(part);
      expect(o.has2P, o.label).toBe(Boolean(o.p2));
    }

    // Le bonus 2 pièces de Speed n'existe qu'au dernier palier : c'est lui qui est servi.
    const speed = sets.find((o) => o.label === 'Speed Set');
    expect(speed).toMatchObject({ has2P: true });
    expect(speed?.p2).toMatch(/^Speed \+\d+%$/);
    expect(speed?.p4).toMatch(/^Speed \+\d+%$/);

    const alone = sets.filter((o) => !o.has2P).map((o) => o.label);
    expect(alone).toEqual(['Patience Set', 'Revenge Set']);
    for (const o of sets.filter((x) => !x.has2P)) {
      expect(o.p2, o.label).toBeUndefined();
      expect(o.p4, o.label).toContain('proportional to missing Health');
    }
  });

  it('l’état porte les icônes de stat : les puces de l’aperçu', () => {
    expect(state.statIcons['ATK%']).toBe(state.statIcons.ATK);
    for (const sprite of Object.values(state.statIcons)) expect(sprite).toMatch(/^CM_Stat_Icon_/);
  });
});

describe('previewGearBuilds — les refus de l’aperçu', () => {
  it('une forme fausse est RENDUE, jamais levée : la route en fait un 400', async () => {
    for (const bad of [undefined, null, 'x', {}, [null], [{ weapons: 'y' }]]) {
      const out = await previewGearBuilds(bad, 'en');
      expect(out, JSON.stringify(bad)).toEqual({ error: expect.any(String) });
    }
    expect(await previewGearBuilds([{ tags: 'pve' }], 'en')).toEqual({
      error: expect.stringMatching(/^build 1 · nom : /),
    });
    expect(await previewGearBuilds([{}, { sets: 3 }], 'en')).toEqual({
      error: expect.stringMatching(/^build 2 · sets : /),
    });
  });

  it('coupé par la garde IS_DEV (forcée fausse ici) : une erreur, pas zéro build en silence', async () => {
    expect(await previewGearBuilds([{}], 'en')).toEqual({
      error: expect.stringContaining('IS_DEV'),
    });
  });
});

describe('itemTile — la tuile d’item de gear-view', () => {
  const env = {
    imgBase: 'https://img.test',
    esc: (v: unknown) =>
      String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
  };
  const count = (html: string, needle: string) => html.split(needle).length - 1;

  it('unique 6★ à effet, d’une seule classe : son cadre, six étoiles, les deux overlays', () => {
    const html = itemTile(
      env,
      {
        icon: 'TI_Equipment_Weapon_06',
        grade: 'unique',
        star: 6,
        overlayIcon: 'TI_Icon_UO_Weapon_11',
        classLimits: ['striker'],
      },
      64,
    );
    expect(html).toContain('style="width:64px;height:64px"');
    expect(html).toContain('src="https://img.test/images/ui/bg/TI_Slot_Unique.webp"');
    expect(html).toContain('src="https://img.test/images/equipment/TI_Equipment_Weapon_06.webp"');
    expect(count(html, 'images/ui/star/CM_icon_star_y.webp')).toBe(6);
    // 18 % de 64 px, arrondi ; chevauchement de 30 %, sauf la première.
    expect(count(html, 'width="12" height="12"')).toBe(6);
    expect(count(html, 'margin-left:-3.6px')).toBe(5);
    expect(html).toContain(
      'class="gv-fx" src="https://img.test/images/equipment/TI_Icon_UO_Weapon_11.webp"',
    );
    expect(html).toContain(
      'class="gv-cls" src="https://img.test/images/ui/class/IG_Turn_Class_Striker.webp"',
    );
    expect(count(html, '<img')).toBe(10);
  });

  it('normale sans passif : ni overlay, ni étoile en trop', () => {
    const html = itemTile(env, { icon: 'TI_Equipment_Weapon_01', grade: 'normal', star: 1 }, 44);
    expect(html).toContain('images/ui/bg/TI_Slot_Normal.webp');
    expect(count(html, 'CM_icon_star_y')).toBe(1);
    // 18 % de 44 px : 8 px, le plancher.
    expect(html).toContain('width="8" height="8"');
    expect(html).not.toContain('margin-left');
    expect(html).not.toContain('gv-fx');
    expect(html).not.toContain('gv-cls');
    expect(count(html, '<img')).toBe(3);
  });

  it('`dir` : le sprite d’un item du catalogue est sous `images/items`, pas `equipment`', () => {
    const html = itemTile(env, { icon: 'TI_GEM_ATK_1', grade: 'rare', star: 2, dir: 'items' }, 32);
    expect(html).toContain('class="gv-icon" src="https://img.test/images/items/TI_GEM_ATK_1.webp"');
    expect(html).not.toContain('images/equipment/');
    expect(html).toContain('images/ui/bg/TI_Slot_Rare.webp');
    expect(count(html, 'CM_icon_star_y')).toBe(2);
  });

  it('pas d’icône de classe sur une pièce libre ou ouverte à plusieurs classes', () => {
    const tile = (classLimits: string[]) =>
      itemTile(env, { icon: 'x', grade: 'rare', star: 6, classLimits }, 64);
    expect(tile([])).not.toContain('gv-cls');
    expect(tile(['striker', 'mage'])).not.toContain('gv-cls');
    expect(tile(['healer'])).toContain('IG_Turn_Class_Healer.webp');
    expect(tile([])).toContain('TI_Slot_Rare.webp');
  });

  it('une pièce inconnue : sa place vide, à la taille ; un grade inconnu : le cadre normal', () => {
    for (const none of [undefined, {}, { grade: 'unique', star: 6 }]) {
      const html = itemTile(env, none, 44);
      expect(html).toContain('class="gv-tile none" style="width:44px;height:44px"');
      expect(html).not.toContain('<img');
    }
    expect(itemTile(env, { icon: 'x', grade: 'mythic' }, 44)).toContain('TI_Slot_Normal.webp');
    expect(itemTile(env, { icon: 'x', grade: 'unique' }, 44)).not.toContain('gv-stars');
  });

  it('échappe ce qu’il pose dans le HTML', () => {
    const html = itemTile({ ...env, imgBase: 'https://a"b' }, { icon: '"><i>' }, 44);
    expect(html).not.toContain('"><i>');
    expect(html).toContain('https://a&quot;b/images/equipment/&quot;>&lt;i>.webp');
    expect(itemName(env, '<b>Sword</b>', 'unique')).toBe(
      '<span class="gv-name" style="color:var(--item-legendary)">&lt;b>Sword&lt;/b></span>',
    );
  });

  it('le nom prend le jeton de son grade (`GRADE_TEXT` du site)', () => {
    expect(['normal', 'magic', 'rare', 'unique', 'mythic', undefined].map(gradeColor)).toEqual([
      'var(--item-normal)',
      'var(--item-superior)',
      'var(--item-epic)',
      'var(--item-legendary)',
      '',
      '',
    ]);
    expect(itemName(env, 'Sword', undefined, 'g-n')).toBe('<span class="g-n">Sword</span>');
  });

  it('un set : quatre pièces en cadre unique, l’icône du set sur chacune', () => {
    const set = {
      setIcon: 'TI_Icon_Set_Enchant_15',
      pieceIcons: ['Helmet_06', 'Armor_06', 'Gloves_06', 'Shoes_06'],
    };
    const grid = setGrid(env, set);
    expect(grid.startsWith('<span class="gv-set">')).toBe(true);
    expect(count(grid, 'TI_Slot_Unique.webp')).toBe(4);
    expect(
      count(
        grid,
        'class="gv-fx" src="https://img.test/images/equipment/TI_Icon_Set_Enchant_15.webp"',
      ),
    ).toBe(4);
    expect(count(grid, 'width:34px;height:34px')).toBe(4);
    expect(grid).not.toContain('gv-stars');
    const order = set.pieceIcons.map((icon) => grid.indexOf(`equipment/${icon}.webp`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((at) => at > 0)).toBe(true);

    // Dans un combo : helmet + armor pour le premier set, gloves + shoes ensuite ;
    // joué à 4, les quatre.
    expect([shownPieces(4, 0), shownPieces(2, 0), shownPieces(2, 1), shownPieces(2, 2)]).toEqual([
      [0, 1, 2, 3],
      [0, 1],
      [2, 3],
      [2, 3],
    ]);
    const head = setRow(env, set, { count: 2, idx: 0 });
    expect(count(head, 'width:32px;height:32px')).toBe(2);
    expect(head).toContain('Helmet_06');
    expect(head).toContain('Armor_06');
    expect(head).not.toContain('Gloves_06');
    const tail = setRow(env, set, { count: 2, idx: 1 });
    expect(tail).toContain('Gloves_06');
    expect(tail).toContain('Shoes_06');
    expect(tail).not.toContain('Helmet_06');
    expect(count(setRow(env, set, { count: 4, idx: 0 }), 'TI_Slot_Unique.webp')).toBe(4);
    // Un set que les listes ne connaissent pas : une place vide.
    expect(setRow(env, undefined, { count: 2, idx: 0 })).toBe(
      `<span class="gv-row">${itemTile(env, undefined, 32)}</span>`,
    );
  });
});

describe('previewHtml — l’aperçu d’un build de gear-view', () => {
  const env = {
    imgBase: 'https://img.test',
    esc: (v: unknown) =>
      String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
  };
  const count = (html: string, needle: string) => html.split(needle).length - 1;
  const labels = {
    weapon: 'Weapon',
    amulet: 'Accessory',
    talisman: 'Talisman',
    set: 'Armor Set',
    substatPrio: 'Substat Priority',
    note: 'Notes',
    piece2: '2 pieces',
    piece4: '4 pieces',
  };
  const statIcons = { 'ATK%': 'CM_Stat_Icon_ATK', CHD: 'CM_Stat_Icon_CRITICAL_DMG' };
  const empty = {
    weapons: [],
    amulets: [],
    talismans: [],
    sets: [],
    setEffects: [],
    noteSegments: [],
  };
  const set = (id: string, name: string, n: number) => ({
    id,
    name,
    icon: `Enchant_${id}`,
    pieceIcons: ['Helmet', 'Armor', 'Gloves', 'Shoes'],
    count: n,
  });

  it('une balise morte (`unknown`) sort dans un élément rouge, son texte échappé', () => {
    expect(noteHtml(env, [{ t: 'unknown', s: '{B/<nope>}' }])).toBe(
      '<span class="pv-unknown">{B/&lt;nope>}</span>',
    );
    // Un type de segment que le module ne connaît pas : rouge aussi, jamais muet.
    expect(noteHtml(env, [{ t: 'later' }])).toBe('<span class="pv-unknown">{later}</span>');
  });

  it('le texte tel quel, un `br` en `<br>`', () => {
    expect(noteHtml(env, [{ t: 'text', s: 'a <b> & c' }, { t: 'br' }, { t: 'text', s: 'd' }])).toBe(
      'a &lt;b> &amp; c<br>d',
    );
    expect(noteHtml(env, [])).toBe('');
  });

  it('un `item` : son cadre, son icône et son nom dans la classe du grade ; nom et desc en `title`', () => {
    // Tel que le site le rend : avec le lien que l'aperçu ne pose pas.
    const segment = {
      t: 'item',
      name: 'Surefire Greatsword',
      iconSrc: '/images/equipment/TI_Equipment_Weapon_06.webp',
      grade: 'unique',
      color: 'text-item-legendary',
      href: '/equipment/surefire-greatsword',
      desc: 'Deals <color=#28d9ed>2%</color> more\\nto "one" target',
    };
    const html = noteHtml(env, [segment]);
    // L'écart d'`ItemInline` (`wide`) ; le tooltip du site : « nom — description ».
    expect(html.startsWith('<span class="pv-seg wide text-item-legendary" title="')).toBe(true);
    expect(html).toContain(
      'title="Surefire Greatsword — Deals 2% more\nto &quot;one&quot; target"',
    );
    expect(html).toContain('src="https://img.test/images/ui/bg/TI_Slot_Unique.webp"');
    // Une adresse relative du site passe sous `imgBase`.
    expect(html).toContain('src="https://img.test/images/equipment/TI_Equipment_Weapon_06.webp"');
    expect(html).toContain('<span class="pv-u">Surefire Greatsword</span>');
    // Rien de cliquable dans l'aperçu.
    expect(html).not.toContain('href');
    expect(html).not.toContain('<a');
    // Sans description : pas de `title`, le nom est déjà à côté.
    expect(noteHtml(env, [{ ...segment, desc: undefined }])).not.toContain('title=');
    // Un item `singularity` a son cadre, comme sur le site ; un grade inconnu, le cadre normal.
    expect(noteHtml(env, [{ ...segment, grade: 'singularity' }])).toContain(
      'src="https://img.test/images/ui/bg/TI_Slot_Singularity.webp"',
    );
    expect(noteHtml(env, [{ ...segment, grade: 'mythic' }])).toContain(
      'src="https://img.test/images/ui/bg/TI_Slot_Normal.webp"',
    );
  });

  it('`icon`, `effect`, `stat` : icône + libellé dans la couleur du site, l’effet sur sa tuile teintée', () => {
    const fire = noteHtml(env, [
      { t: 'icon', label: 'Fire', color: 'text-fire', icon: 'https://cdn.test/f.webp' },
    ]);
    expect(fire).toBe(
      '<span class="pv-seg text-fire"><img class="pv-ico" src="https://cdn.test/f.webp" alt="" width="18" height="18" />Fire</span>',
    );
    // Sans icône (un perso, un lien) : le libellé, souligné comme sur le site.
    expect(noteHtml(env, [{ t: 'icon', label: 'Aer', color: 'text-buff', underline: true }])).toBe(
      '<span class="pv-seg text-buff"><span class="pv-u">Aer</span></span>',
    );

    // Un effet : la tuile du site (l'icône en masque teinté, trois couches), le nom souligné.
    const stunned = { t: 'effect', label: 'Stunned', color: 'text-debuff', icon: 'IG_Stun' };
    expect(noteHtml(env, [{ ...stunned, isDebuff: true }])).toBe(
      '<span class="pv-seg text-debuff"><span class="pv-fx debuff" style="--x-src:url(\'https://img.test/images/ui/effect/IG_Stun.webp\')" aria-hidden="true"><i></i><i></i><i></i></span><span class="pv-u">Stunned</span></span>',
    );
    expect(
      noteHtml(env, [{ t: 'effect', label: 'Up', color: 'text-buff', icon: 'x', isDebuff: false }]),
    ).toContain(
      '<span class="pv-fx buff" style="--x-src:url(\'https://img.test/images/ui/effect/x.webp\')"',
    );
    // Une « Interruption » garde ses couleurs : l'image brute dans la même tuile, sans teinte.
    const kept = noteHtml(env, [
      { ...stunned, icon: 'IG_Buff_Immune_Interruption', color: 'text-buff', isDebuff: false },
    ]);
    expect(kept).toContain(
      '<span class="pv-fx" aria-hidden="true"><img src="https://img.test/images/ui/effect/IG_Buff_Immune_Interruption.webp" alt="" loading="lazy" /></span>',
    );
    expect(kept).not.toContain('--x-src');
    expect(kept).not.toContain('<i>');
    // Sans icône : le nom seul, comme sur le site.
    expect(noteHtml(env, [{ ...stunned, icon: undefined, isDebuff: true }])).toBe(
      '<span class="pv-seg text-debuff"><span class="pv-u">Stunned</span></span>',
    );
    // Le tooltip du site en `title` : « nom — description », sans les balises de couleur.
    expect(
      noteHtml(env, [
        {
          ...stunned,
          isDebuff: true,
          desc: 'Cannot act for <color=#ff0000>1</color> turn\\nor more',
        },
      ]),
    ).toContain(
      '<span class="pv-seg text-debuff" title="Stunned — Cannot act for 1 turn\nor more">',
    );

    // Une stat : l'écart de `StatInline` (`wide`), son nom et sa description en `title`.
    const attack = { t: 'stat', name: 'Attack', iconSrc: '/images/ui/stat/CM_Stat_Icon_ATK.webp' };
    const atk = noteHtml(env, [attack]);
    expect(atk).toContain('<span class="pv-seg wide text-stat">');
    expect(atk).toContain('src="https://img.test/images/ui/stat/CM_Stat_Icon_ATK.webp"');
    expect(noteHtml(env, [{ ...attack, desc: 'Raises damage' }])).toContain(
      '<span class="pv-seg wide text-stat" title="Attack — Raises damage">',
    );
    // Une icône qui porte une description (un skill) : son libellé devant, comme le tooltip du site.
    expect(
      noteHtml(env, [{ t: 'icon', label: 'Slash', color: 'text-highlight', desc: 'Hits once' }]),
    ).toBe('<span class="pv-seg text-highlight" title="Slash — Hits once">Slash</span>');

    // Une classe de couleur qui n'en est pas une n'entre pas dans le HTML.
    expect(noteHtml(env, [{ t: 'icon', label: 'x', color: 'a" onclick="b' }])).toBe(
      '<span class="pv-seg">x</span>',
    );
  });

  it('`effectTile` : UNE tuile pour l’aperçu, les chips et l’onglet Effets — son côté, son cadre vide, son adresse encodée', () => {
    // Dans un texte : 18 px, posés par `pv.css` ; ailleurs le module pose le côté.
    expect(effectTile(env, 'IG_Stun', true)).toBe(
      '<span class="pv-fx debuff" style="--x-src:url(\'https://img.test/images/ui/effect/IG_Stun.webp\')" aria-hidden="true"><i></i><i></i><i></i></span>',
    );
    expect(effectTile(env, 'IG_Stun', false, 22)).toBe(
      '<span class="pv-fx buff" style="width:22px;height:22px;--x-src:url(\'https://img.test/images/ui/effect/IG_Stun.webp\')" aria-hidden="true"><i></i><i></i><i></i></span>',
    );
    // Une nature inconnue vaut buff, comme `isDebuff` absent d'un segment.
    expect(effectTile(env, 'IG_Stun', undefined)).toContain('class="pv-fx buff"');
    // Sans icône : un cadre vide, à sa taille.
    expect(effectTile(env, '', true)).toBe('<span class="pv-fx none" aria-hidden="true"></span>');
    expect(effectTile(env, undefined, false, 48)).toBe(
      '<span class="pv-fx none" style="width:48px;height:48px" aria-hidden="true"></span>',
    );
    // « Interruption » : l'image, ni teinte ni nature, à sa taille.
    expect(effectTile(env, 'IG_Buff_Stat_Speed_Interruption_D', true, 28)).toBe(
      '<span class="pv-fx" style="width:28px;height:28px" aria-hidden="true"><img src="https://img.test/images/ui/effect/IG_Buff_Stat_Speed_Interruption_D.webp" alt="" loading="lazy" /></span>',
    );
    // Le nom du sprite est encodé — avec ce qu'`encodeURIComponent` laisse et qu'un `url('…')` lirait.
    expect(effectTile(env, 'IG It\'s(new)&"x"', false)).toContain(
      "--x-src:url('https://img.test/images/ui/effect/IG%20It%27s%28new%29%26%22x%22.webp')",
    );
  });

  it('un texte du jeu : `<color=#…>` en span coloré, `\\n` littéraux en sauts de ligne', () => {
    expect(gameText(env, 'a <color=#ff0000>x</color> b')).toBe(
      'a <span style="color:#ff0000">x</span> b',
    );
    expect(gameText(env, 'a\\nb\n<Color=#28d9ed>c\\nd</Color> <e>')).toBe(
      'a<br>b<br><span style="color:#28d9ed">c<br>d</span> &lt;e>',
    );
    // Une couleur qui n'est pas un `#hex` reste du texte.
    expect(gameText(env, '<color=red>x</color>')).toBe('&lt;color=red>x&lt;/color>');
  });

  it('une pièce : sa tuile de 44 px, son nom au grade, ses stats en puces', () => {
    const html = previewHtml(
      env,
      {
        ...empty,
        weapons: [
          {
            id: '4',
            name: 'Surefire Greatsword',
            icon: 'TI_Equipment_Weapon_06',
            grade: 'unique',
            star: 6,
            overlayIcon: 'TI_Icon_UO_Weapon_11',
            classType: 'striker',
            mainStat: 'ATK%/CHD/WG',
          },
        ],
      },
      labels,
      statIcons,
    );
    expect(html.startsWith('<div class="pv-row"><span class="pv-lbl">Weapon</span>')).toBe(true);
    expect(html).toContain('class="gv-tile" style="width:44px;height:44px"');
    expect(html).toContain('images/ui/bg/TI_Slot_Unique.webp');
    expect(html).toContain('images/ui/class/IG_Turn_Class_Striker.webp');
    expect(count(html, 'CM_icon_star_y')).toBe(6);
    expect(html).toContain(
      '<span class="pv-name" style="color:var(--item-legendary)">Surefire Greatsword</span>',
    );
    expect(count(html, 'class="pv-chip"')).toBe(3);
    expect(html).toContain(
      '<img src="https://img.test/images/ui/stat/CM_Stat_Icon_ATK.webp" alt="" width="14" height="14" />ATK%',
    );
    // Une stat sans icône (la WG) : son abréviation seule.
    expect(html).toContain('<span class="pv-chip">WG</span>');
    // Que la rangée des armes : rien d'autre n'a de contenu.
    expect(count(html, 'class="pv-row')).toBe(1);
  });

  it('une pièce `unresolved` : son id en rouge, sans tuile', () => {
    const html = previewHtml(
      env,
      {
        ...empty,
        amulets: [{ id: 'nope', name: 'nope', mainStat: 'PEN%', unresolved: true }],
        talismans: [{ id: '$zz', name: '', unresolved: true }],
      },
      labels,
      statIcons,
    );
    expect(html).toContain('<span class="pv-lbl">Accessory</span>');
    expect(html).toContain('<p class="pv-bad">nope</p>');
    expect(html).toContain('<p class="pv-bad">$zz</p>');
    expect(html).not.toContain('gv-tile');
    expect(html).not.toContain('pv-chip');
  });

  it('les combos en lignes, comme la fiche : un set partagé regroupe ses seconds', () => {
    const [pen, spd, atk, crit] = [
      set('p', 'Penetration Set', 2),
      set('s', 'Speed Set', 2),
      set('a', 'Attack Set', 2),
      set('c', 'Critical Strike Set', 4),
    ];
    // Le set le plus partagé passe en tête, même cité second ; un 4 pièces fait sa ligne.
    const lines = groupCombos([[spd, pen], [pen, atk], [crit], []]);
    expect(lines.map((l) => [l.head.id, l.tails.map((t) => t.id)])).toEqual([
      ['p', ['s', 'a']],
      ['c', []],
    ]);

    const html = previewHtml(
      env,
      {
        ...empty,
        sets: [[spd, pen], [pen, atk], [crit]],
        setEffects: [
          { id: 'p', name: 'Penetration Set', maxCount: 2, effect2: 'Pen +11%', effect4: 'no' },
          {
            id: 'c',
            name: 'Critical Strike Set',
            maxCount: 4,
            effect2: 'Crit +<color=#ff0000>x</color>',
            effect4: 'Crit DMG\\n+33%',
          },
        ],
      },
      labels,
      statIcons,
    );
    expect(html).toContain('<div class="pv-row pv-sets"><span class="pv-lbl">Armor Set</span>');
    expect(count(html, 'class="pv-combo"')).toBe(2);
    // Ligne 1 : helmet + armor du premier set, gloves + shoes UNE fois, sans
    // l'icône d'un set en overlay (deux seconds), leurs noms avec la leur.
    const [, first, second] = html.split('class="pv-combo"');
    expect(count(first, 'width:32px;height:32px')).toBe(4);
    expect(count(first, 'equipment/Enchant_p.webp')).toBe(2);
    expect(first).not.toContain('equipment/Enchant_s.webp');
    expect(first).toContain('images/ui/effect/Enchant_s.webp');
    expect(first).toContain('images/ui/effect/Enchant_a.webp');
    expect(first).not.toContain('4 pieces');
    // Ligne 2 : les quatre pièces, « · 4 pieces ».
    expect(count(second.split('pv-legend')[0], 'width:32px;height:32px')).toBe(4);
    expect(second).toContain('<span class="pv-dim">· 4 pieces</span>');
    // La légende : le 4 pièces seulement pour le set joué à 4 ; un bonus coloré.
    expect(html).toContain('<span class="pv-count text-buff">2 pieces</span> Pen +11%');
    expect(html).not.toContain('>no<');
    expect(html).toContain('Crit +<span style="color:#ff0000">x</span>');
    expect(html).toContain('<span class="pv-count text-buff">4 pieces</span> Crit DMG<br>+33%');
  });

  it('un build tout en 2 pièces : la légende sans le préfixe « 2 pieces »', () => {
    const html = previewHtml(
      env,
      {
        ...empty,
        sets: [[set('p', 'Penetration Set', 2), set('s', 'Speed Set', 2)]],
        setEffects: [{ id: 'p', name: 'Penetration Set', maxCount: 2, effect2: 'Pen +11%' }],
      },
      labels,
      statIcons,
    );
    expect(html).toContain('<p>Pen +11%</p>');
    expect(html).not.toContain('pv-count');
    // Un seul second set : ses tuiles gardent son icône, son nom n'en a pas.
    expect(count(html, 'equipment/Enchant_s.webp')).toBe(2);
    expect(html).not.toContain('images/ui/effect/');
  });

  // Ce qu'une barre montre : chaque stat, dans l'ordre, et ses segments pleins.
  const filled = (prio: string) =>
    substatBarHtml(env, prio, statIcons)
      .split('class="pv-bar-line"')
      .slice(1)
      .map((line) => [
        /<span class="pv-bar-stat">(?:<img[^>]*>)?([^<]*)<\/span>/.exec(line)?.[1],
        count(line, 'class="pv-bar-seg on"'),
      ]);

  it('la barre des substats : un segment de moins à chaque rang, `=` au même rang', () => {
    expect(filled('ATK>CHC=CHD>SPD')).toEqual([
      ['ATK', 6],
      ['CHC', 5],
      ['CHD', 5],
      ['SPD', 4],
    ]);
    // Les espaces autour des séparateurs ne comptent pas.
    expect(filled(' ATK > CHC = CHD ')).toEqual([
      ['ATK', 6],
      ['CHC', 5],
      ['CHD', 5],
    ]);
  });

  it('la barre des substats : un `>>` descend d’un rang de plus', () => {
    expect(filled('SPD>>HP')).toEqual([
      ['SPD', 6],
      ['HP', 4],
    ]);
  });

  it('la barre des substats : passé six rangs, il reste un segment plein', () => {
    expect(filled('A>B>C>D>E>F>G')).toEqual([
      ['A', 6],
      ['B', 5],
      ['C', 4],
      ['D', 3],
      ['E', 2],
      ['F', 1],
      ['G', 1],
    ]);
  });

  it('la barre des substats : par stat, son icône et son nom, puis six segments', () => {
    const html = substatBarHtml(env, 'ATK%>CHD=A&B', statIcons);
    const [on, off] = ['<span class="pv-bar-seg on"></span>', '<span class="pv-bar-seg"></span>'];
    expect(html).toBe(
      '<div class="pv-bar">' +
        '<div class="pv-bar-line"><span class="pv-bar-stat">' +
        '<img src="https://img.test/images/ui/stat/CM_Stat_Icon_ATK.webp" alt="" width="14" height="14" />ATK%</span>' +
        `<div class="pv-bar-segs">${on.repeat(6)}</div></div>` +
        '<div class="pv-bar-line"><span class="pv-bar-stat">' +
        '<img src="https://img.test/images/ui/stat/CM_Stat_Icon_CRITICAL_DMG.webp" alt="" width="14" height="14" />CHD</span>' +
        `<div class="pv-bar-segs">${on.repeat(5)}${off}</div></div>` +
        // Une stat sans icône : son nom seul, échappé.
        `<div class="pv-bar-line"><span class="pv-bar-stat">A&amp;B</span><div class="pv-bar-segs">${on.repeat(5)}${off}</div></div>` +
        '</div>',
    );
    expect(count(html, 'class="pv-bar-seg on"')).toBe(16);
    expect(count(html, '<span class="pv-bar-seg')).toBe(18);
  });

  it('les substats en barre, la note en segments ; un build vide ne rend rien', () => {
    const html = previewHtml(
      env,
      { ...empty, substats: 'ATK>CHC', noteSegments: [{ t: 'unknown', s: '{B/nope}' }] },
      labels,
      statIcons,
    );
    expect(html).toBe(
      `<div class="pv-row"><span class="pv-lbl">Substat Priority</span><div class="pv-cell">${substatBarHtml(env, 'ATK>CHC', statIcons)}</div></div>` +
        '<div class="pv-row"><span class="pv-lbl">Notes</span><div class="pv-cell"><p class="pv-note"><span class="pv-unknown">{B/nope}</span></p></div></div>',
    );
    // La barre, plus la chaîne : deux lignes, onze segments pleins.
    expect(html).not.toContain('pv-sub');
    expect(count(html, 'class="pv-bar-line"')).toBe(2);
    expect(count(html, 'class="pv-bar-seg on"')).toBe(11);
    expect(previewHtml(env, empty, labels, statIcons)).toBe('');
  });
});

describe('composeSetCombos — le mix du picker de sets', () => {
  it('principal seul : un combo, ses 4 pièces', () => {
    expect(composeSetCombos('speed', [])).toEqual({
      combos: [[{ set: 'speed', count: 4 }]],
      error: '',
    });
  });

  it('principal et deux secondaires : deux combos 2 + 2, dans l’ordre des secondaires', () => {
    expect(composeSetCombos('speed', ['pen', 'atk'])).toEqual({
      combos: [
        [
          { set: 'speed', count: 2 },
          { set: 'pen', count: 2 },
        ],
        [
          { set: 'speed', count: 2 },
          { set: 'atk', count: 2 },
        ],
      ],
      error: '',
    });
    // Un secondaire cité deux fois ne fait pas deux combos.
    expect(composeSetCombos('speed', ['pen', 'pen']).combos).toHaveLength(1);
  });

  it('refuse un secondaire qui est le principal, et un mix sans principal', () => {
    const twice = composeSetCombos('speed', ['pen', 'speed']);
    expect(twice.combos).toEqual([]);
    expect(twice.error).toContain('principal');
    expect(composeSetCombos('', ['pen'])).toEqual({ combos: [], error: 'pas de set principal' });
  });

  it('se relit : les combos composés redonnent le principal et les secondaires', () => {
    for (const [main, secondaries] of [
      ['speed', []],
      ['speed', ['pen']],
      ['speed', ['pen', 'atk', 'crit']],
    ] as const)
      expect(splitSetCombos(composeSetCombos(main, secondaries).combos)).toEqual({
        main,
        secondaries: [...secondaries],
      });
  });

  it('ne lit pas comme un mix ce qui n’en est pas un', () => {
    const none = { main: '', secondaries: [] };
    const two = (a: string, b: string) => [
      { set: a, count: 2 },
      { set: b, count: 2 },
    ];
    expect(splitSetCombos([])).toEqual(none);
    expect(splitSetCombos([[]])).toEqual(none);
    expect(splitSetCombos([[{ set: 'speed', count: 2 }]])).toEqual(none);
    // Deux combos sans set commun, puis un 4 pièces à côté d'un 2 + 2.
    expect(splitSetCombos([two('speed', 'pen'), two('atk', 'crit')])).toEqual(none);
    expect(splitSetCombos([[{ set: 'speed', count: 4 }], two('speed', 'pen')])).toEqual(none);
    // Le set commun n'est pas forcément cité en premier.
    expect(splitSetCombos([two('pen', 'speed'), two('speed', 'atk')])).toEqual({
      main: 'speed',
      secondaries: ['pen', 'atk'],
    });
  });

  it('un preset de sets du fichier, relu puis recomposé, est replié sous un preset', () => {
    const presets = loadGearPresets();
    const key = (pieces: { set: string; count: number }[]) =>
      pieces
        .map((p) => `${p.set}:${p.count}`)
        .sort()
        .join('|');
    const mixes = Object.entries(presets.sets)
      .map(([slug, pieces]) => ({ slug, pieces, ...splitSetCombos([pieces]) }))
      .filter((m) => m.main);
    expect(mixes.length).toBeGreaterThan(0);

    for (const { slug, pieces, main, secondaries } of mixes) {
      const { combos } = composeSetCombos(main, secondaries);
      expect(combos.map(key), slug).toEqual([key(pieces)]);
      // Le store le range sous un preset de même contenu (pas forcément ce slug :
      // deux presets peuvent se valoir).
      const back = collapseBuild({ sets: [{ pieces: combos[0] }] }, presets);
      expect(key(presets.sets[back.sets?.[0].preset ?? ''] ?? []), slug).toBe(key(pieces));
    }
  });
});

describe('saveGearReco — écritures injectées', () => {
  const state = gearRecoState();
  const who = characterRoster().roster[0];
  // Un build valide tiré des listes réelles, pas d'un build du fichier.
  const valid: GearBuild = {
    tags: ['pve'],
    weapons: [{ id: state.options.weapons[0].id }],
    talismans: [`$${Object.keys(state.presets.talismans)[0]}`],
    sets: [{ preset: Object.keys(state.presets.sets)[0] }],
    substats: 'ATK>SPD',
    note: { en: 'Plain note.' },
  };

  /** Les deux écritures, factices : elles notent leurs appels et rien d'autre. */
  function deps(
    over: { errors?: string[]; git?: Outcome; disk?: Record<string, GearBuild[]> } = {},
  ) {
    const calls = {
      upsert: [] as [string, GearBuild[]][],
      git: [] as [string[], string][],
    };
    const fake: GearRecoDeps = {
      load: () => over.disk ?? {},
      upsert: async (id, builds) => {
        calls.upsert.push([id, builds]);
        return over.errors ?? [];
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  it('succès : UN commit, le seul fichier des recos, le message au nom du perso', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco(who.id, [valid], fake);

    expect(out).toMatchObject({ ok: true, issues: [], written: true });
    expect(calls.upsert).toEqual([[who.id, [valid]]]);
    expect(calls.git).toEqual([[['data/curated/gear-reco.json'], `chore(gear-reco): ${who.name}`]]);
    expect(out.log.at(-1)).toBe('git : fait');
  });

  it('le disque a changé depuis le chargement : rien n’est écrit ; déjà à jour, ça passe', async () => {
    const other = { ...valid, tags: ['dps'] } satisfies GearBuild;
    const { calls, fake } = deps({ disk: { [who.id]: [other] } });
    const out = await saveGearReco(who.id, [valid], fake, undefined, []);
    expect(out).toMatchObject({ ok: false, stale: true, written: false, issues: [] });
    expect(calls).toEqual({ upsert: [], git: [] });

    expect((await saveGearReco(who.id, [valid], fake, undefined, [other])).ok).toBe(true);
    expect((await saveGearReco(who.id, [other], fake, undefined, [])).ok).toBe(true);
  });

  it('erreurs de validation du store : AUCUN commit, et l’erreur est située', async () => {
    const { calls, fake } = deps({
      errors: [`gearReco[${who.id}][0].weapons[0].id — attendu string, reçu number`],
    });
    const out = await saveGearReco(who.id, [valid], fake);

    expect(out.ok).toBe(false);
    expect(out.written).toBe(false);
    expect(calls.git).toEqual([]);
    expect(out.issues).toEqual([
      { build: 0, slot: 'weapons', index: 0, message: 'attendu string, reçu number' },
    ]);
    expect(out.log).toEqual([
      `REFUSÉ — build 1 « ${gearBuildName(valid, loadGearPresets())} » · armes 1 : attendu string, reçu number`,
    ]);
  });

  it('forme invalide : refusée avant le store', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco(who.id, [{ tags: 3 } as unknown as GearBuild], fake);

    expect(out.ok).toBe(false);
    expect(out.issues).toMatchObject([{ build: 0, slot: 'tags' }]);
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('tag inconnu dans une note : refus AVANT écriture', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco(
      who.id,
      [valid, { ...valid, tags: ['pvp'], note: { en: 'Use {I-T/No Such Charm}.' } }],
      fake,
    );

    expect(out.ok).toBe(false);
    expect(calls).toEqual({ upsert: [], git: [] });
    expect(out.issues).toMatchObject([{ build: 1, slot: 'note' }]);
    expect(out.log[0]).toMatch(/^REFUSÉ — build 2 « .+ \(PvP\) » · note/);
    expect(out.log[0]).toContain('{I-T/No Such Charm}');
  });

  it('pièce inconnue : refus avant écriture', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco(who.id, [{ ...valid, weapons: [{ id: '' }] }], fake);

    expect(out.ok).toBe(false);
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('perso inconnu : rien n’est écrit', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco('ghost', [valid], fake);

    expect(out.ok).toBe(false);
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('liste vide : le store reçoit `[]` (il retire la clé), puis le commit', async () => {
    const { calls, fake } = deps();
    const out = await saveGearReco(who.id, [], fake);

    expect(out.ok).toBe(true);
    expect(calls.upsert).toEqual([[who.id, []]]);
    expect(calls.git).toHaveLength(1);
    expect(out.log[0]).toBe(`gear-reco : ${who.name} retiré du fichier.`);
  });

  it('commit refusé : `written` dit que le disque porte déjà les builds', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué'] } });
    const out = await saveGearReco(who.id, [valid], fake);

    expect(out).toMatchObject({ ok: false, written: true, issues: [] });
    expect(out.log.at(-1)).toBe('git commit a échoué');
  });
});

describe('translateNotes — traducteur injecté', () => {
  /** Un faux moteur : chaque texte rendu tel quel derrière le code de sa langue. */
  function deps(over: Partial<TranslateDeps> = {}) {
    const calls: [string[], string[]][] = [];
    const fake: TranslateDeps = {
      autoTranslate: async (texts, targets) => {
        calls.push([texts, targets]);
        return {
          results: texts.map((text) =>
            Object.fromEntries(targets.map((lang) => [lang, `${lang}: ${text}`])),
          ),
          provider: 'deepl',
        };
      },
      hasKey: () => true,
      ...over,
    };
    return { calls, fake };
  }

  it('rend les cinq autres langues du site et relaie le moteur', async () => {
    const { calls, fake } = deps();
    const out = await translateNotes(['Plain note.'], fake);

    expect(calls).toEqual([[['Plain note.'], ['jp', 'kr', 'zh', 'fr', 'es']]]);
    expect(out).toEqual({
      results: [
        {
          jp: 'jp: Plain note.',
          kr: 'kr: Plain note.',
          zh: 'zh: Plain note.',
          fr: 'fr: Plain note.',
          es: 'es: Plain note.',
        },
      ],
      provider: 'deepl',
    });
  });

  it('relaie Haiku quand c’est lui qui a servi', async () => {
    const { fake } = deps({
      autoTranslate: async (texts) => ({ results: texts.map(() => ({})), provider: 'haiku' }),
    });
    expect(await translateNotes(['Plain note.'], fake)).toMatchObject({ provider: 'haiku' });
  });

  it('n’envoie pas les textes vides, et garde les résultats alignés sur l’envoi', async () => {
    const { calls, fake } = deps();
    const out = await translateNotes(['First.', '', '  \n', 'Last.'], fake);

    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toEqual(['First.', 'Last.']);
    expect(out).toMatchObject({
      results: [{ fr: 'fr: First.' }, {}, {}, { fr: 'fr: Last.' }],
    });
  });

  it('rien que du vide : aucun appel', async () => {
    const { calls, fake } = deps();
    expect(await translateNotes(['', ' '], fake)).toEqual({ results: [{}, {}], provider: 'none' });
    expect(calls).toEqual([]);
  });

  it('pas de clé : l’erreur est rendue SANS appeler le moteur', async () => {
    const { calls, fake } = deps({ hasKey: () => false });
    const out = await translateNotes(['Plain note.'], fake);

    expect(out).toEqual({ error: NO_TRANSLATE_KEY });
    expect(NO_TRANSLATE_KEY).toContain('DEEPL_API_KEY');
    expect(NO_TRANSLATE_KEY).toContain('ANTHROPIC_API_KEY');
    expect(calls).toEqual([]);
  });

  it('ne touche pas aux tags inline : ce que le moteur garde revient intact', async () => {
    const { calls, fake } = deps();
    const out = await translateNotes(['Use {I-T/ATK} here.'], fake);

    expect(calls[0][0]).toEqual(['Use {I-T/ATK} here.']);
    expect(out).toMatchObject({ results: [{ fr: 'fr: Use {I-T/ATK} here.' }] });
  });

  it('un moteur qui ne traduit rien (garde IS_DEV) est une erreur, pas un silence', async () => {
    const { fake } = deps({
      autoTranslate: async (texts) => ({ results: texts.map(() => ({})), provider: 'none' }),
    });
    const out = await translateNotes(['Plain note.'], fake);

    expect(out).toHaveProperty('error');
    expect(out).not.toHaveProperty('results');
  });

  it('un refus du moteur est rendu, pas levé', async () => {
    const { fake } = deps({
      autoTranslate: async () => {
        throw new Error('DeepL 403 : forbidden');
      },
    });
    expect(await translateNotes(['Plain note.'], fake)).toEqual({ error: 'DeepL 403 : forbidden' });
  });
});

// ---------------------------------------------------------------- comics -----

const page = (name: string): ComicUpload => ({
  name,
  data: Buffer.from(name).toString('base64'),
});

/** Pool Party Regina : un nom complet qui déborde en 80 px dans cinq langues. */
const REGINA = '2000085';

/** Le disque de l'onglet « Noms », factice : ce que rendraient les deux curés. */
const namesDisk = (
  short: Record<string, LocalizedText> = {},
  aliases: Record<string, string[]> = {},
): NamesDisk => ({ loadShortNames: () => short, loadSearchAliases: () => aliases });

describe('namesState — le roster et le verdict « déborde » du site', () => {
  const regina = (disk: NamesDisk) => {
    const row = namesState(disk).rows.find((r) => r.id === REGINA);
    if (!row) throw new Error(`${REGINA} absent du roster`);
    return row;
  };

  it('rend tout le roster, les six langues et la largeur du libellé', () => {
    const state = namesState(namesDisk());
    expect(state.rows.map((r) => r.id).sort()).toEqual(
      getCharacterListItems()
        .map((c) => c.id)
        .sort(),
    );
    expect(state.langs).toEqual(LANGS);
    expect(state.width).toBe(80);
    expect(Object.keys(regina(namesDisk()).full)).toEqual(LANGS);
  });

  it('SANS nom court : le nom complet déborde, le perso est « à traiter »', () => {
    const row = regina(namesDisk());
    expect(row.fits.full.en).toBe(false);
    // `null`, pas `false` : il n'y a pas de nom court à juger.
    expect(row.fits.short).toEqual(Object.fromEntries(LANGS.map((l) => [l, null])));
    expect(row.short).toEqual({});
    expect(row.todo).toBe(true);
  });

  it('AVEC « S.Regina » : il ne l’est plus, et `fr` sans valeur replie sur `en`', () => {
    const row = regina(namesDisk({ [REGINA]: { en: 'S.Regina' } }));
    expect(row.short).toEqual({ en: 'S.Regina' });
    expect(row.fits.full.fr).toBe(false);
    expect(row.fits.short).toEqual(Object.fromEntries(LANGS.map((l) => [l, true])));
    expect(row.todo).toBe(false);
  });

  it('un nom court anglais trop long déborde partout où la langue n’a pas le sien', () => {
    const row = regina(
      namesDisk({ [REGINA]: { en: 'Poolside Trickster Regina', jp: 'レジーナ' } }),
    );
    expect(row.fits.short.en).toBe(false);
    expect(row.fits.short.fr).toBe(false);
    expect(row.fits.short.jp).toBe(true);
    // Le nom complet déborde en anglais et son nom court aussi : toujours à traiter.
    expect(row.todo).toBe(true);
  });

  it('`base` est ce qui se cherche déjà, SANS les alias', () => {
    const row = regina(namesDisk({}, { [REGINA]: ['Sregina', 'pool regina'] }));
    expect(row.aliases).toEqual(['Sregina', 'pool regina']);
    expect(row.base).toContain('regina');
    expect(row.base).toContain(REGINA);
    expect(row.base).not.toContain('sregina');
    expect(row.base).toEqual(regina(namesDisk()).base);
  });
});

describe('fitNames — le verdict d’une saisie', () => {
  it('rend un booléen par texte, dans l’ordre', () => {
    const full = namesState(namesDisk()).rows.find((r) => r.id === REGINA)?.full.en;
    expect(fitNames(['S.Regina', full, '', 'レジーナ'])).toEqual({
      fits: [true, false, true, true],
    });
  });

  it('ne lève pas sur autre chose qu’une liste de chaînes', () => {
    expect(fitNames(undefined)).toEqual({ fits: [] });
    expect(fitNames('S.Regina')).toEqual({ fits: [] });
    expect(fitNames([3, null])).toEqual({ fits: [true, true] });
  });
});

describe('saveNames — lectures et écritures injectées', () => {
  // Deux persos réels du roster : le journal et le commit portent leur nom.
  const [one, two] = namesState(namesDisk()).rows;

  /** Le disque et les trois écritures, factices : elles notent leurs appels. */
  function deps(
    over: {
      short?: Record<string, LocalizedText>;
      aliases?: Record<string, string[]>;
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      short: [] as [string, LocalizedText][],
      aliases: [] as [string, string[]][],
      git: [] as [string[], string][],
    };
    const fake: NamesDeps = {
      ...namesDisk(over.short, over.aliases),
      upsertShortName: async (id, name) => {
        calls.short.push([id, name]);
        return [];
      },
      upsertSearchAliases: async (id, aliases) => {
        calls.aliases.push([id, aliases]);
        return [];
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  const change = (id: string, over: Partial<Omit<NameChange, 'id'>> = {}): NameChange => ({
    id,
    short: {},
    aliases: [],
    was: { short: {}, aliases: [] },
    ...over,
  });

  it('un perso, nom court ET alias : UN commit, les deux fichiers, le message à son nom', async () => {
    const { calls, fake } = deps();
    const out = await saveNames(
      [change(one.id, { short: { en: 'Short' }, aliases: ['alt', 'other'] })],
      fake,
    );

    expect(out).toMatchObject({ ok: true, refused: [], saved: [one.id] });
    expect(calls.short).toEqual([[one.id, { en: 'Short' }]]);
    expect(calls.aliases).toEqual([[one.id, ['alt', 'other']]]);
    expect(calls.git).toEqual([
      [
        ['data/curated/short-names.json', 'data/curated/search-aliases.json'],
        `chore(names): ${one.name}`,
      ],
    ]);
    expect(out.log).toEqual([
      `${one.name} : nom court en « Short » ; alias alt, other.`,
      'git : fait',
    ]);
  });

  it('un seul des deux a changé : son store seul, son fichier seul', async () => {
    const disk = { short: { [one.id]: { en: 'Short' } }, aliases: { [one.id]: ['alt'] } };
    const was = { short: { en: 'Short' }, aliases: ['alt'] };

    const short = deps(disk);
    await saveNames(
      [change(one.id, { short: { en: 'Shorter' }, aliases: ['alt'], was })],
      short.fake,
    );
    expect(short.calls.short).toEqual([[one.id, { en: 'Shorter' }]]);
    expect(short.calls.aliases).toEqual([]);
    expect(short.calls.git).toEqual([
      [['data/curated/short-names.json'], `chore(names): ${one.name}`],
    ]);

    const aliases = deps(disk);
    await saveNames(
      [change(one.id, { short: { en: 'Short' }, aliases: ['alt', 'new'], was })],
      aliases.fake,
    );
    expect(aliases.calls.short).toEqual([]);
    expect(aliases.calls.aliases).toEqual([[one.id, ['alt', 'new']]]);
    expect(aliases.calls.git).toEqual([
      [['data/curated/search-aliases.json'], `chore(names): ${one.name}`],
    ]);
  });

  it('deux persos : UN commit, « 2 persos »', async () => {
    const { calls, fake } = deps();
    const out = await saveNames(
      [change(one.id, { short: { en: 'A' } }), change(two.id, { aliases: ['b'] })],
      fake,
    );

    expect(out).toMatchObject({ ok: true, saved: [one.id, two.id] });
    expect(calls.git).toEqual([
      [
        ['data/curated/short-names.json', 'data/curated/search-aliases.json'],
        'chore(names): 2 persos',
      ],
    ]);
  });

  it('disque changé depuis le chargement : refus situé, sans écrire, les autres passent', async () => {
    // Le nom court de `one` a été posé d'ailleurs : la page le croyait vide.
    const { calls, fake } = deps({ short: { [one.id]: { en: 'Elsewhere' } } });
    const out = await saveNames(
      [change(one.id, { short: { en: 'Mine' } }), change(two.id, { short: { en: 'B' } })],
      fake,
    );

    expect(out.ok).toBe(false);
    expect(out.refused).toEqual([one.id]);
    expect(out.saved).toEqual([two.id]);
    expect(out.log[0]).toBe(`REFUSÉ — ${one.name} : le disque a changé depuis le chargement.`);
    expect(calls.short).toEqual([[two.id, { en: 'B' }]]);
    // Le reste du lot est committé, au nom du seul perso écrit.
    expect(calls.git).toEqual([[['data/curated/short-names.json'], `chore(names): ${two.name}`]]);
  });

  it('des alias changés d’ailleurs refusent aussi un perso dont seul le nom court bouge', async () => {
    const { calls, fake } = deps({ aliases: { [one.id]: ['elsewhere'] } });
    const out = await saveNames([change(one.id, { short: { en: 'Mine' } })], fake);

    expect(out).toMatchObject({ ok: false, refused: [one.id], saved: [] });
    expect(out.stale).toEqual([one.id]);
    expect(out.reasons).toEqual({ [one.id]: 'le disque avait changé' });
    expect(out.log.at(-1)).toBe('Rien à enregistrer.');
    expect(calls).toEqual({ short: [], aliases: [], git: [] });
  });

  it('un refus du store : sa raison, et le perso n’est pas `stale`', async () => {
    const { fake } = deps();
    const out = await saveNames([change(one.id, { short: { en: 'X' } })], {
      ...fake,
      upsertShortName: async () => ['trop long'],
    });
    expect(out).toMatchObject({ stale: [], saved: [], reasons: { [one.id]: 'trop long' } });
  });

  it('liste d’alias vide : le store reçoit `[]` (il retire la clé)', async () => {
    const { calls, fake } = deps({ aliases: { [one.id]: ['alt'] } });
    const out = await saveNames(
      [change(one.id, { aliases: [], was: { short: {}, aliases: ['alt'] } })],
      fake,
    );

    expect(out.ok).toBe(true);
    expect(calls.aliases).toEqual([[one.id, []]]);
    expect(out.log[0]).toBe(`${one.name} : alias retirés.`);
  });

  it('nom court vidé : le store reçoit `{}` (il retire la clé)', async () => {
    const { calls, fake } = deps({ short: { [one.id]: { en: 'Short' } } });
    const out = await saveNames(
      [change(one.id, { short: {}, was: { short: { en: 'Short' }, aliases: [] } })],
      fake,
    );

    expect(out.ok).toBe(true);
    expect(calls.short).toEqual([[one.id, {}]]);
    expect(out.log[0]).toBe(`${one.name} : nom court retiré.`);
  });

  it('rien ne change : ni écriture ni commit', async () => {
    const { calls, fake } = deps({ short: { [one.id]: { en: 'Short' } } });
    const out = await saveNames(
      [change(one.id, { short: { en: 'Short' }, was: { short: { en: 'Short' }, aliases: [] } })],
      fake,
    );

    expect(out).toEqual({
      ok: true,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
      refused: [],
      stale: [],
      reasons: {},
      saved: [],
    });
    expect(calls).toEqual({ short: [], aliases: [], git: [] });
  });

  it('perso inconnu, lot vide : rien n’est écrit', async () => {
    const ghost = deps();
    const out = await saveNames([change('ghost', { short: { en: 'Boo' } })], ghost.fake);
    expect(out).toMatchObject({ ok: false, refused: ['ghost'], saved: [] });
    expect(ghost.calls).toEqual({ short: [], aliases: [], git: [] });

    const empty = deps();
    expect((await saveNames([], empty.fake)).ok).toBe(false);
    expect(empty.calls).toEqual({ short: [], aliases: [], git: [] });
  });

  it('commit refusé : le perso est écrit, l’échec est dit', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué'] } });
    const out = await saveNames([change(one.id, { short: { en: 'A' } })], fake);

    expect(out).toMatchObject({ ok: false, refused: [], saved: [one.id] });
    expect(out.log.at(-1)).toBe('git commit a échoué');
  });
});

describe('diffBanners — ce que la table du jeu sait de plus que banner.json', () => {
  const TODAY = '2026-10-08';
  const banner = (id: string, start: string, end: string, name = id): Banner => ({
    id,
    name,
    start,
    end,
  });
  const win = (
    characterId: string,
    start: string,
    end: string,
    type = 'pickup',
  ): RecruitWindow => ({ characterId, type, start, end });

  it('`missing` : une fenêtre du jeu dont (perso, début) n’est dans aucune bannière', () => {
    const game = [win('1', '2026-09-22', '2026-10-20'), win('2', '2026-10-20', '2026-11-17')];
    expect(diffBanners([banner('1', '2026-09-22', '2026-10-20')], game, TODAY)).toEqual({
      missing: [win('2', '2026-10-20', '2026-11-17')],
      drift: [],
    });
  });

  it('pas `missing` quand (perso, début) existe — même perso, autre début : un rerun, proposé', () => {
    const curated = [banner('1', '2026-09-22', '2026-10-20')];
    expect(diffBanners(curated, [win('1', '2026-09-22', '2026-10-20')], TODAY).missing).toEqual([]);
    expect(
      diffBanners(curated, [win('1', '2026-10-01', '2026-10-29')], TODAY).missing.map(
        (w) => w.start,
      ),
    ).toEqual(['2026-10-01']);
  });

  it('`drift` : même (perso, début), fins différentes — le nom est celui du fichier', () => {
    const curated = [
      banner('2000122', '2026-09-08', '2026-10-05', 'Titia'),
      banner('2000118', '2026-07-28', '2026-09-07', 'Lambda'),
      banner('2700019', '2026-09-22', '2026-10-20', 'Resonance Rin'),
    ];
    const game = [
      win('2000118', '2026-07-28', '2026-09-08'),
      win('2000122', '2026-09-08', '2026-10-06'),
      win('2700019', '2026-09-22', '2026-10-20'),
    ];
    expect(diffBanners(curated, game, TODAY)).toEqual({
      missing: [],
      drift: [
        {
          id: '2000122',
          name: 'Titia',
          start: '2026-09-08',
          curated: '2026-10-05',
          game: '2026-10-06',
          type: 'pickup',
        },
        {
          id: '2000118',
          name: 'Lambda',
          start: '2026-07-28',
          curated: '2026-09-07',
          game: '2026-09-08',
          type: 'pickup',
        },
      ],
    });
  });

  it('une bannière curée absente de la table n’est pas un écart : les tables purgent', () => {
    expect(diffBanners([banner('9', '2024-01-02', '2024-01-30')], [], TODAY)).toEqual({
      missing: [],
      drift: [],
    });
  });

  it(`le seuil : finie depuis plus de ${BANNER_LOOKBACK_DAYS} jours, une fenêtre n’est plus proposée`, () => {
    expect(BANNER_LOOKBACK_DAYS).toBe(60);
    // 2026-10-08 − 60 jours = 2026-08-09.
    const game = [
      win('old', '2026-07-12', '2026-08-08'),
      win('edge', '2026-07-13', '2026-08-09'),
      win('live', '2026-09-22', '2026-10-20'),
      win('soon', '2026-10-20', '2026-11-17'),
    ];
    // Récentes d'abord, comme la liste curée.
    expect(diffBanners([], game, TODAY).missing.map((w) => w.characterId)).toEqual([
      'soon',
      'live',
      'edge',
    ]);
    // Le seuil ne vaut que pour l'insertion : une dérive ancienne reste dite.
    expect(
      diffBanners([banner('old', '2026-07-12', '2026-08-07')], game, TODAY).drift.map((d) => d.id),
    ).toEqual(['old']);
  });

  it('une fenêtre sans dates lisibles ne se compare pas : ni proposée, ni une dérive', () => {
    const game = [
      // DEMIURGE : ni début ni fin. SEASONAL_SELECTION : pas de fin.
      win('1', '0', '0', 'demiurge'),
      win('2', '2026-02-24', '0', 'seasonal_selection'),
      win('3', '2026-09-30', '0', 'seasonal_selection'),
    ];
    expect(diffBanners([banner('2', '2026-02-24', '2026-03-26')], game, TODAY)).toEqual({
      missing: [],
      drift: [],
    });
  });

  it('deux groupes pour le même (perso, début) : une proposition, la fin la plus tardive', () => {
    const game = [win('1', '2026-09-22', '2026-10-06'), win('1', '2026-09-22', '2026-10-20')];
    expect(diffBanners([], game, TODAY).missing).toEqual([win('1', '2026-09-22', '2026-10-20')]);
    // Une fin qui est celle d'UN des deux groupes n'est pas une dérive.
    expect(diffBanners([banner('1', '2026-09-22', '2026-10-06')], game, TODAY).drift).toEqual([]);
    expect(
      diffBanners([banner('1', '2026-09-22', '2026-10-01')], game, TODAY).drift.map((d) => d.game),
    ).toEqual(['2026-10-20']);
  });
});

describe('bannersState — le fichier curé, le roster, la table du jeu injectée', () => {
  // Deux persos réels : le roster du site dit qui est « connu ».
  const [one, two] = getCharacterListItems();
  const CURATED: Banner[] = [
    { id: one.id, name: 'Curated name', start: '2026-09-08', end: '2026-10-05' },
  ];
  const group = (PickupID: string, StartDate: string, EndDate: string, RecruitType = 'PICKUP') => ({
    ID: `${RecruitType}-${PickupID}`,
    RecruitType,
    PickupID,
    StartDate,
    EndDate,
  });
  const disk = (recruitGroups: BannersDisk['recruitGroups']): BannersDisk => ({
    loadBanners: () => CURATED,
    recruitGroups,
    today: () => '2026-10-08',
  });

  it('rend le fichier tel quel, le jour, le roster par nom, et le diff contre la table', () => {
    const state = bannersState(
      disk(() => [
        group(one.id, '2026-09-08  00:00:00', '2026-10-06  00:00:00'),
        group(two.id, '2026-10-20  00:00:00', '2026-11-17  00:00:00', 'SEASONAL'),
        group('2999999', '2026-10-20  00:00:00', '2026-11-17  00:00:00'),
        { ID: '1', RecruitType: 'CUSTOM', StartDate: '2023-05-23', EndDate: '0' },
      ]),
    );
    expect(state.banners).toBe(CURATED);
    expect(state.today).toBe('2026-10-08');
    expect(state.roster).toHaveLength(getCharacterListItems().length);
    expect(state.roster.map((c) => c.name)).toEqual(
      state.roster.map((c) => c.name).sort((a, b) => a.localeCompare(b)),
    );
    expect(Object.keys(state.roster[0])).toEqual(['id', 'name']);
    expect(state).not.toHaveProperty('gameError');

    // Trois fenêtres (le CUSTOM n'a pas de vedette), l'inconnu du roster marqué.
    expect(state.game?.map((w) => [w.characterId, w.type, w.unknown ?? false])).toEqual([
      [one.id, 'pickup', false],
      [two.id, 'seasonal', false],
      ['2999999', 'pickup', true],
    ]);
    expect(state.missing.map((w) => w.characterId)).toEqual([two.id, '2999999']);
    expect(state.drift).toEqual([
      {
        id: one.id,
        name: 'Curated name',
        start: '2026-09-08',
        curated: '2026-10-05',
        game: '2026-10-06',
        type: 'pickup',
      },
    ]);
  });

  it('`game: null` et `gameError` quand la table manque — jamais une erreur', () => {
    const state = bannersState(disk(() => null));
    expect(state.game).toBeNull();
    expect(state.gameError).toBe(NO_GAME_DATA);
    expect(state.gameError).toBe('Pas de données du jeu : lancer un patch (pull) d’abord.');
    expect(state.missing).toEqual([]);
    expect(state.drift).toEqual([]);
    // La liste curée s'édite quand même.
    expect(state.banners).toBe(CURATED);
    expect(state.roster.length).toBeGreaterThan(0);
  });

  it('une table illisible est dite, pas levée', () => {
    const state = bannersState(
      disk(() => {
        throw new Error('Unexpected end of JSON input');
      }),
    );
    expect(state.game).toBeNull();
    expect(state.gameError).toBe('RecruitGroupTemplet illisible : Unexpected end of JSON input');
  });
});

describe('dashboardState — l’accueil de quick, toutes lectures injectées', () => {
  afterEach(() => vi.unstubAllEnvs());

  const TODAY = '2026-10-08';
  /** Un poste sans rien à signaler : chaque test n'y change que sa lecture. */
  const disk = (over: Partial<DashboardDisk> = {}): DashboardDisk => ({
    inbox: () => [],
    gitState: () => ({ branch: 'main', ahead: 0, behind: 0 }),
    lastCommit: () => 'f1b28e5\tfeat(quick): tableau de bord\til y a 3 heures',
    porcelain: () => '',
    siteVersion: () => '1.11.404',
    clientVersion: () => '1.11.404',
    banners: () => ({ banners: [], missing: [], drift: [] }),
    coupons: async () => ({ list: [] }),
    today: () => TODAY,
    ...over,
  });

  const item = (over: Partial<InboxItem> = {}): InboxItem => ({
    key: 'extract:character',
    label: 'Character',
    detail: '1 new',
    tab: 'extractor/character',
    tone: 'warn',
    rank: 2,
    count: 1,
    ...over,
  });

  it('un poste sans rien à signaler : cinq blocs servis, aucune erreur, le jour UTC', async () => {
    expect(await dashboardState(disk())).toEqual({
      today: TODAY,
      inbox: [],
      git: {
        branch: 'main',
        ahead: 0,
        behind: 0,
        last: { hash: 'f1b28e5', subject: 'feat(quick): tableau de bord', when: 'il y a 3 heures' },
        dirty: 0,
      },
      game: { site: '1.11.404', version: '1.11.404', client: 'same' },
      banners: { active: [], upcoming: [], missing: 0, drift: 0 },
      coupons: { total: 0, active: 0, within: COUPON_EXPIRY_DAYS, expiring: [] },
      errors: {},
    });
  });

  it('inbox : la liste telle quelle, dans son ordre, chaque item à son adresse dans quick', async () => {
    // Des tags morts que rien ne situe (`tab` nul), une cible d'Extraction,
    // les assets aux Tables du jeu : rien n'est traduit ni ajouté.
    const tags = item({
      key: 'tags',
      label: 'Dead inline tags',
      detail: '2 tag(s) resolve to nothing — gear-presets.json.substats.dps',
      tab: null,
      tone: 'danger',
      rank: 0,
      count: 2,
    });
    const assets = item({ key: 'assets', label: 'Assets', tab: 'gamedata', rank: 3, count: 40 });
    const { inbox } = await dashboardState(disk({ inbox: async () => [tags, item(), assets] }));
    expect(inbox).toEqual([tags, item(), assets]);
    // Plus aucune adresse de l'admin dans ce que le tableau de bord sert.
    expect(JSON.stringify(inbox)).not.toContain('admin');
  });

  it('inbox : les tags morts d’UN perso, adressés à sa fiche, portent `sheet` — eux seuls', async () => {
    const tags = item({
      key: 'tags',
      tab: 'character/2000012/pros-cons',
      tone: 'danger',
      rank: 0,
    });
    const { inbox } = await dashboardState(disk({ inbox: () => [tags, item()] }));
    // La même adresse, dite FICHE : la page l'ouvre dans un nouvel onglet.
    expect(inbox).toEqual([{ ...tags, sheet: 'character/2000012/pros-cons' }, item()]);
    // Un chemin d'une autre section n'est pas une fiche ; des tags morts sans
    // adresse non plus.
    const others = await dashboardState(
      disk({ inbox: () => [item({ tab: 'extractor/character/2000012' }), { ...tags, tab: null }] }),
    );
    expect(others.inbox?.map((i) => i.sheet)).toEqual([undefined, undefined]);
    // Les tags morts d'UN guide : son adresse dans Guides, « Ouvrir » — pas une fiche.
    const guide = await dashboardState(
      disk({ inbox: () => [{ ...tags, tab: 'guides/joint-challenge/annihilator' }] }),
    );
    expect(guide.inbox?.map((i) => [i.tab, i.sheet])).toEqual([
      ['guides/joint-challenge/annihilator', undefined],
    ]);
  });

  it('`tagSourceSheet` lit les provenances RÉELLES de `collectTagOccurrences`', () => {
    // Le format de `source` est celui de `tag-control.ts` : s'il change, c'est
    // ici que ça se voit. Chaque texte d'un perso mène à un perso du roster.
    const ids = new Set(getCharacterListItems().map((c) => c.id));
    const guides = new Set(listGuides().map((g) => `guides/${g.category}/${g.slug}`));
    const seen = new Set<string>();
    for (const { source } of collectTagOccurrences()) {
      const where = tagSourceSheet(source);
      const kind = /^(curated pros-cons|synergies|gear-reco\.json|guides)\b/.exec(source)?.[1];
      if (!kind) {
        expect(where, source).toBeNull();
        continue;
      }
      seen.add(kind);
      if (kind === 'guides') {
        // Un texte de guide mène à un guide servi, l'adresse que Guides ouvre.
        expect(where && guides.has(where.place), source).toBe(true);
        expect(where?.tab, source).toBe(where?.place);
        continue;
      }
      const [, id, sub] = where?.tab.split('/') ?? [];
      expect(where?.place, source).toBe(`character/${id}`);
      expect(ids.has(id), source).toBe(true);
      expect(sub, source).toBe(
        { 'curated pros-cons': 'pros-cons', synergies: 'synergies', 'gear-reco.json': 'gear' }[
          kind
        ],
      );
    }
    expect([...seen].sort()).toEqual([
      'curated pros-cons',
      'gear-reco.json',
      'guides',
      'synergies',
    ]);
    // Un perso hors du roster n'a pas de nom dans sa provenance : pas de fiche.
    expect(tagSourceSheet('curated pros-cons · 2999999.pros[0].en')).toBeNull();
    // Un guide versionné : le guide, pas sa version.
    expect(
      tagSourceSheet(
        'guides · joint-challenge/annihilator · versions/2026-10/content.json.tips[0].en',
      ),
    ).toEqual({
      place: 'guides/joint-challenge/annihilator',
      tab: 'guides/joint-challenge/annihilator',
    });
    // Un preset : quick ne l'édite pas.
    expect(tagSourceSheet('gear-presets.json.substats.dps')).toBeNull();
  });

  it('`DEV_SITE_BASE_DEFAULT` : le site de dev de Caddy', () => {
    expect(DEV_SITE_BASE_DEFAULT).toBe('https://outerpedia.local');
  });

  it('git : l’état de « Pousser », le dernier commit, les fichiers modifiés ou non suivis comptés', async () => {
    const { git } = await dashboardState(
      disk({
        gitState: () => ({ branch: 'main', ahead: 3, behind: 1 }),
        lastCommit: () => 'cfd7ae96\tfeat(quick): onglet « Bannières » (B35)\til y a 2 jours',
        porcelain: () => ' M scripts/quick/actions.ts\nA  docs/DONE.md\n?? scripts/quick/ui/tabs/',
      }),
    );
    expect(git).toEqual({
      branch: 'main',
      ahead: 3,
      behind: 1,
      last: {
        hash: 'cfd7ae96',
        subject: 'feat(quick): onglet « Bannières » (B35)',
        when: 'il y a 2 jours',
      },
      dirty: 3,
    });
  });

  it('git : sans amont ni commit, le bloc le dit sans lever', async () => {
    const { git, errors } = await dashboardState(
      disk({
        gitState: () => ({ branch: 'essai', ahead: null, behind: 0 }),
        lastCommit: () => '',
      }),
    );
    expect(git).toEqual({ branch: 'essai', ahead: null, behind: 0, last: null, dirty: 0 });
    expect(errors).toEqual({});
  });

  it('game : le client égal, en avance, en retard — comparés segment par segment', async () => {
    const client = async (version: string | null, site = '1.11.404') =>
      (await dashboardState(disk({ siteVersion: () => site, clientVersion: () => version }))).game;
    expect(await client('1.11.404')).toEqual({
      site: '1.11.404',
      version: '1.11.404',
      client: 'same',
    });
    expect((await client('1.11.405'))?.client).toBe('ahead');
    expect((await client('1.12.0'))?.client).toBe('ahead');
    // Pas une comparaison de texte : 1000 est après 404.
    expect((await client('1.11.1000'))?.client).toBe('ahead');
    expect((await client('1.11.99'))?.client).toBe('behind');
    expect((await client('1.10.503'))?.client).toBe('behind');
  });

  it('game : pas de client sur ce poste — `absent`, pas une erreur', async () => {
    const { game, errors } = await dashboardState(disk({ clientVersion: () => null }));
    expect(game).toEqual({ site: '1.11.404', version: null, client: 'absent' });
    expect(errors).toEqual({});
  });

  it('bannières : les actives par fin, les à venir par début, les expirées tues, la détection comptée', async () => {
    const banner = (id: string, start: string, end: string): Banner => ({
      id,
      name: `Perso ${id}`,
      start,
      end,
    });
    const window = (characterId: string) => ({
      characterId,
      type: 'pickup',
      start: '2026-10-20',
      end: '2026-11-17',
    });
    const { banners } = await dashboardState(
      disk({
        banners: () => ({
          banners: [
            banner('5', '2026-10-21', '2026-11-18'),
            banner('4', '2026-10-13', '2026-11-10'),
            banner('1', '2026-09-22', '2026-10-20'),
            // `end` exclusif : finie à minuit (le jour de sa fin), et le
            // premier jour qui est aussi le dernier (1 j restant).
            banner('2', '2026-09-10', TODAY),
            banner('6', TODAY, '2026-10-09'),
            // Finie hier.
            banner('3', '2026-09-08', '2026-10-07'),
          ],
          missing: [window('7'), window('8')],
          drift: [
            {
              id: '1',
              name: 'Perso 1',
              start: '2026-09-22',
              curated: '2026-10-20',
              game: '2026-10-21',
              type: 'pickup',
            },
          ],
        }),
      }),
    );
    expect(banners).toEqual({
      active: [
        { id: '6', name: 'Perso 6', daysLeft: 1 },
        { id: '1', name: 'Perso 1', daysLeft: 12 },
      ],
      upcoming: [
        { id: '4', name: 'Perso 4', inDays: 5 },
        { id: '5', name: 'Perso 5', inDays: 13 },
      ],
      missing: 2,
      drift: 1,
    });
  });

  it('bannières : sans table du jeu, la raison passe — la liste est servie quand même', async () => {
    const { banners, errors } = await dashboardState(
      disk({ banners: () => ({ banners: [], missing: [], drift: [], gameError: NO_GAME_DATA }) }),
    );
    expect(banners).toEqual({
      active: [],
      upcoming: [],
      missing: 0,
      drift: 0,
      gameError: NO_GAME_DATA,
    });
    expect(errors).toEqual({});
  });

  it(`codes promo : les actifs, et ceux qui expirent sous ${COUPON_EXPIRY_DAYS} jours, au jour près`, async () => {
    const coupon = (code: string, start: string, end: string): PromoCode => ({
      code,
      start,
      end,
      description: { GOLD: '1' },
    });
    const { coupons } = await dashboardState(
      disk({
        coupons: async () => ({
          list: [
            coupon('FAR', '2026-09-01', '2026-12-31'),
            // Sept jours : dedans. Huit : dehors.
            coupon('SEVEN', '2026-10-01', '2026-10-15'),
            coupon('EIGHT', '2026-10-01', '2026-10-16'),
            coupon('SOON', '2026-10-01', '2026-10-11'),
            coupon('LASTDAY', '2026-10-01', TODAY),
            // Fini hier, et pas encore commencé : ni actifs ni à échéance.
            coupon('GONE', '2026-09-01', '2026-10-07'),
            coupon('NEXT', '2026-10-09', '2026-10-12'),
          ],
        }),
      }),
    );
    expect(COUPON_EXPIRY_DAYS).toBe(7);
    expect(coupons).toEqual({
      total: 7,
      active: 5,
      within: 7,
      expiring: [
        { code: 'LASTDAY', daysLeft: 0 },
        { code: 'SOON', daysLeft: 3 },
        { code: 'SEVEN', daysLeft: 7 },
      ],
    });
  });

  it('codes promo : R2 injoignable — l’instantané local est compté, et la raison jointe', async () => {
    const { coupons, errors } = await dashboardState(
      disk({
        coupons: async () => ({
          list: [{ code: 'LOCAL', start: '2026-10-01', end: '2026-10-31', description: {} }],
          error: 'R2 unreadable: timeout',
        }),
      }),
    );
    expect(coupons).toEqual({
      total: 1,
      active: 1,
      within: 7,
      expiring: [],
      error: 'R2 unreadable: timeout',
    });
    expect(errors).toEqual({});
  });

  it('un bloc qui lève rend `null` et sa raison ; les autres sont servis', async () => {
    const state = await dashboardState(
      disk({
        inbox: () => {
          throw new Error('extraction indisponible');
        },
        clientVersion: () => {
          throw new Error('manifest.dat illisible');
        },
        coupons: () => Promise.reject(new Error('fetch failed')),
        gitState: () => ({ branch: 'main', ahead: 1, behind: 0 }),
      }),
    );
    expect(state.inbox).toBeNull();
    expect(state.game).toBeNull();
    expect(state.coupons).toBeNull();
    expect(state.errors).toEqual({
      inbox: 'extraction indisponible',
      game: 'manifest.dat illisible',
      coupons: 'fetch failed',
    });
    expect(state.git?.ahead).toBe(1);
    expect(state.banners).toEqual({ active: [], upcoming: [], missing: 0, drift: 0 });
    expect(state.today).toBe(TODAY);

    // Chacun des cinq, seul : jamais un rejet de `dashboardState`.
    const boom = () => {
      throw new Error('boom');
    };
    for (const [name, over] of [
      ['inbox', { inbox: boom }],
      ['git', { porcelain: boom }],
      ['git', { gitState: boom }],
      ['game', { siteVersion: boom }],
      ['game', { clientVersion: boom }],
      ['banners', { banners: boom }],
      ['coupons', { coupons: boom }],
    ] as const) {
      const one = await dashboardState(disk(over));
      expect(one.errors, name).toEqual({ [name]: 'boom' });
      expect(one[name], name).toBeNull();
    }
  });

  describe('les pastilles du menu — l’inbox comptée par section de quick', () => {
    it('`sectionBadges` : le premier segment de l’adresse, les comptes sommés, la pire teinte', () => {
      // Deux cibles d'Extraction : une seule pastille, celle de la section.
      expect(
        sectionBadges([
          { tab: 'extractor/x', count: 1, tone: 'warn' },
          { tab: 'extractor/y', count: 1, tone: 'warn' },
        ]),
      ).toEqual({ extractor: { count: 2, tone: 'warn' } });
      // Les tags morts d'un perso : sa fiche l'emporte sur l'onglet absent.
      expect(
        sectionBadges([
          { tab: null, sheet: 'character/2000012/pros-cons', count: 4, tone: 'danger' },
        ]),
      ).toEqual({ character: { count: 4, tone: 'danger' } });
      // Ce que rien ne situe n'a pas de pastille.
      expect(sectionBadges([{ tab: null, count: 7, tone: 'warn' }])).toEqual({});
      expect(sectionBadges([])).toEqual({});
    });

    it('`sectionBadges` : la pire teinte de la section, dans un ordre comme dans l’autre', () => {
      const soft = { tab: 'extractor/item', count: 3, tone: 'muted' } as const;
      const warn = { tab: 'extractor/character', count: 2, tone: 'warn' } as const;
      const severe = { tab: 'extractor/monster', count: 5, tone: 'danger' } as const;
      for (const items of [
        [soft, warn, severe],
        [severe, warn, soft],
        [warn, severe, soft],
      ])
        expect(sectionBadges(items)).toEqual({ extractor: { count: 10, tone: 'danger' } });
      expect(sectionBadges([soft, warn])).toEqual({ extractor: { count: 5, tone: 'warn' } });
      expect(sectionBadges([soft])).toEqual({ extractor: { count: 3, tone: 'muted' } });
      // Une section n'emprunte pas la teinte d'une autre.
      expect(sectionBadges([severe, { tab: 'guides', count: 1, tone: 'muted' }])).toEqual({
        extractor: { count: 5, tone: 'danger' },
        guides: { count: 1, tone: 'muted' },
      });
    });

    it('`sectionBadges` : un item sans volume compte pour un', () => {
      expect(
        sectionBadges([
          { tab: 'effects', count: 0, tone: 'warn' },
          { tab: 'effects', count: 2, tone: 'warn' },
        ]),
      ).toEqual({ effects: { count: 3, tone: 'warn' } });
    });

    it('`badgesState` : l’inbox du tableau de bord, par l’adresse de chaque item', async () => {
      const tags = item({
        key: 'tags',
        tab: 'character/2000012/pros-cons',
        tone: 'danger',
        rank: 0,
        count: 2,
      });
      const rest = [
        item({ key: 'extract:monster', tab: 'extractor/monster', tone: 'danger', count: 5 }),
        item({ count: 3 }),
        item({ key: 'assets', tab: 'gamedata', rank: 3, count: 40 }),
        item({ key: 'extract:item', tab: 'extractor/item', tone: 'muted', count: 9 }),
      ];
      // L'inbox et les deux versions du jeu (à jour ici), sans git ni R2.
      const reads = {
        inbox: () => [tags, ...rest],
        siteVersion: () => '1.11.404',
        clientVersion: () => '1.11.404',
      };
      const { sections, at } = await badgesState(reads);
      expect(sections).toEqual({
        character: { count: 2, tone: 'danger' },
        extractor: { count: 17, tone: 'danger' },
        gamedata: { count: 40, tone: 'warn' },
      });
      expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      // Des tags morts de deux persos : aucune section ne les réunit, pas de pastille.
      const spread = await badgesState({
        ...reads,
        inbox: () => [{ ...tags, tab: null }, ...rest],
      });
      expect(spread.sections).toEqual({
        extractor: { count: 17, tone: 'danger' },
        gamedata: { count: 40, tone: 'warn' },
      });

      // Les mêmes items que le tableau de bord : une section par item situé.
      const { inbox: served } = await dashboardState(disk({ ...reads }));
      expect(sectionBadges(served ?? [])).toEqual(sections);
    });

    it('`badgesState` : rien à faire, aucune pastille ; une inbox illisible lève', async () => {
      expect((await badgesState(disk())).sections).toEqual({});
      await expect(
        badgesState(
          disk({
            inbox: () => {
              throw new Error('extraction indisponible');
            },
          }),
        ),
      ).rejects.toThrow('extraction indisponible');
    });

    it('`badgesState` : une pastille « Patch » quand le client installé est en avance sur le site, et dans ce cas seulement', async () => {
      const patchOf = async (client: string | null) =>
        (await badgesState(disk({ siteVersion: () => '1.11.404', clientVersion: () => client })))
          .sections.patch;
      // `ahead` : comparaison NUMÉRIQUE, « 1.11.1000 » dépasse « 1.11.404 ».
      expect(await patchOf('1.11.1000')).toEqual({ count: 1, tone: 'warn' });
      expect(await patchOf('1.12.0')).toEqual({ count: 1, tone: 'warn' });
      // `same`, `behind`, `absent` : rien.
      expect(await patchOf('1.11.404')).toBeUndefined();
      expect(await patchOf('1.11.99')).toBeUndefined();
      expect(await patchOf(null)).toBeUndefined();
      // La même règle que le bloc `game` du tableau de bord.
      const ahead = disk({ clientVersion: () => '1.11.405' });
      expect((await dashboardState(ahead)).game?.client).toBe('ahead');
      // Les autres pastilles restent celles de l'inbox.
      const both = await badgesState({ ...ahead, inbox: () => [item({ count: 2 })] });
      expect(both.sections).toEqual({
        extractor: { count: 2, tone: 'warn' },
        patch: { count: 1, tone: 'warn' },
      });
    });

    it('`badgesState` : une version illisible ôte la pastille « Patch », pas la route', async () => {
      const broken = (over: Partial<DashboardDisk>) =>
        badgesState(disk({ inbox: () => [item()], clientVersion: () => '1.12.0', ...over }));
      for (const over of [
        {
          siteVersion: () => {
            throw new Error('game-version.json illisible');
          },
        },
        {
          clientVersion: () => {
            throw new Error('client illisible');
          },
        },
      ])
        expect((await broken(over)).sections).toEqual({ extractor: { count: 1, tone: 'warn' } });
    });
  });
});

describe('saveBannerList — écritures injectées', () => {
  const RIN: Banner = {
    id: '2700019',
    name: 'Resonance Rin',
    start: '2026-09-22',
    end: '2026-10-20',
  };
  const TITIA: Banner = { id: '2000122', name: 'Titia', start: '2026-09-08', end: '2026-10-06' };

  /** Ce que le disque porte, et que la page a chargé. */
  const DISK: Banner[] = [RIN];

  /**
   * Les trois écritures, factices : elles notent leur ordre. `saveBanners` tient
   * le contrat du store — la VRAIE validation, et rien d'écrit si elle refuse.
   */
  function deps(
    over: {
      remote?: RemoteCopy;
      publish?: Awaited<ReturnType<BannersDeps['publishBanners']>>;
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      order: [] as string[],
      written: [] as Banner[][],
      git: [] as [string[], string][],
    };
    const fake: BannersDeps = {
      loadBanners: () => DISK,
      saveBanners: async (list) => {
        const errors = validateBanners(list);
        if (errors.length) return errors;
        calls.order.push('fichier');
        calls.written.push(list);
        return [];
      },
      remote: async () => over.remote ?? { etag: 'v1' },
      publishBanners: async (etag) => {
        expect(etag).toBe('v1');
        calls.order.push('R2');
        return over.publish ?? { ok: true, purged: true };
      },
      commitPaths: (paths, message) => {
        calls.order.push('commit');
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  it('fichier → R2 → commit, sur le seul banner.json, la liste entière', async () => {
    const { calls, fake } = deps();
    const steps: string[] = [];
    const out = await saveBannerList([RIN, TITIA], DISK, ['Titia'], fake, (line, doing) =>
      steps.push(`${doing ? '… ' : ''}${line}`),
    );

    expect(out).toEqual({
      ok: true,
      log: [
        '2 bannières écrites dans data/curated/banner.json.',
        'publié sur R2 + edge purgé — en ligne en ≤ 10 min.',
        'git : fait',
      ],
      issues: [],
      written: true,
      stale: false,
    });
    expect(calls.order).toEqual(['fichier', 'R2', 'commit']);
    expect(calls.written).toEqual([[RIN, TITIA]]);
    expect(calls.git).toEqual([[['data/curated/banner.json'], 'chore(banner): Titia']]);
    // Le journal suit au fil de l'eau, l'étape lente annoncée avant de finir.
    expect(steps).toEqual([
      '2 bannières écrites dans data/curated/banner.json.',
      '… publication sur R2, puis purge de l’edge',
      'publié sur R2 + edge purgé — en ligne en ≤ 10 min.',
    ]);
  });

  it('n’écrit que les quatre champs du fichier : les clés de la page restent à la page', async () => {
    const { calls, fake } = deps();
    await saveBannerList([{ ...RIN, key: 7, was: null } as Banner], DISK, ['Resonance Rin'], fake);
    expect(calls.written).toEqual([[RIN]]);
  });

  it('R2 en échec : une ligne du journal, le commit est fait — et le résultat le dit', async () => {
    const { calls, fake } = deps({
      publish: { ok: false, purged: false, error: 'R2_* absents de .env.local' },
    });
    const out = await saveBannerList([RIN], DISK, ['Resonance Rin'], fake);

    expect(calls.order).toEqual(['fichier', 'R2', 'commit']);
    expect(out).toMatchObject({ ok: false, written: true, issues: [] });
    expect(out.log).toEqual([
      '1 bannière écrite dans data/curated/banner.json.',
      'R2 NON PUBLIÉ : R2_* absents de .env.local',
      'git : fait',
      'R2 non publié : la home ne suivra qu’au prochain enregistrement, ou à `pnpm commit`.',
    ]);
  });

  it('R2 publié sans purge de l’edge : dit, et ce n’est pas un échec', async () => {
    const { fake } = deps({ publish: { ok: true, purged: false, error: 'jeton absent' } });
    const out = await saveBannerList([RIN], DISK, ['Resonance Rin'], fake);
    expect(out.ok).toBe(true);
    expect(out.log[1]).toBe('publié sur R2 (jeton absent) — en ligne en ≤ 10 min.');
  });

  it('validation en échec : rien d’écrit, ni publié, ni committé — l’erreur située', async () => {
    const { calls, fake } = deps();
    const draft: Banner = { id: '2000122', name: 'Titia', start: '', end: '' };
    const out = await saveBannerList([RIN, draft, { ...RIN, id: '' }], DISK, ['Titia'], fake);

    expect(calls.order).toEqual([]);
    expect(out).toEqual({
      ok: false,
      log: [
        'REFUSÉ — Banner 2 (Titia): invalid start date (YYYY-MM-DD expected).',
        'REFUSÉ — Banner 2 (Titia): invalid end date (YYYY-MM-DD expected).',
        'REFUSÉ — Banner 3 (Resonance Rin): character id is required.',
      ],
      issues: [
        { index: 1, message: 'Banner 2 (Titia): invalid start date (YYYY-MM-DD expected).' },
        { index: 1, message: 'Banner 2 (Titia): invalid end date (YYYY-MM-DD expected).' },
        { index: 2, message: 'Banner 3 (Resonance Rin): character id is required.' },
      ],
      written: false,
      stale: false,
    });
  });

  it('le disque a changé depuis le chargement : `stale`, rien d’écrit, ni publié, ni committé', async () => {
    const { calls, fake } = deps();
    for (const was of [[RIN, TITIA], [{ ...RIN, end: '2026-10-21' }], [], undefined]) {
      const out = await saveBannerList([RIN, TITIA], was, ['Titia'], fake);
      expect(out).toMatchObject({ ok: false, written: false, stale: true, issues: [] });
      expect(out.log[0]).toContain('le disque a changé depuis le chargement');
    }
    expect(calls.order).toEqual([]);
    // Le même contenu, ses clés dans un autre ordre : ce n'est pas un changement.
    const { id, name, start, end } = RIN;
    const same = await saveBannerList([RIN, TITIA], [{ end, start, name, id }], ['Titia'], fake);
    expect(same).toMatchObject({ ok: true, written: true, stale: false });
  });

  it('R2 porte une version de l’autre PC : `stale`, rien d’écrit, ni publié, ni committé', async () => {
    const { calls, fake } = deps({ remote: { foreign: 'REFUSÉ — l’autre PC' } });
    const out = await saveBannerList([RIN, TITIA], DISK, ['Titia'], fake);
    expect(out).toMatchObject({ ok: false, written: false, stale: true, issues: [] });
    expect(out.log).toEqual(['REFUSÉ — l’autre PC']);
    expect(calls.order).toEqual([]);
  });

  it('R2 illisible : écrit et committé ici, rien de publié à l’aveugle', async () => {
    const { calls, fake } = deps({ remote: { unread: 'R2 illisible : HTTP 500' } });
    const out = await saveBannerList([RIN, TITIA], DISK, ['Titia'], fake);
    expect(calls.order).toEqual(['fichier', 'commit']);
    expect(out).toMatchObject({ ok: false, written: true, stale: false });
    expect(out.log[1]).toBe('R2 NON PUBLIÉ : R2 illisible : HTTP 500');
  });

  it('une liste qui n’en est pas une : refusée avant le store', async () => {
    const { calls, fake } = deps();
    const out = await saveBannerList(undefined as unknown as Banner[], DISK, [], fake);
    expect(out).toEqual({
      ok: false,
      log: ['Liste de bannières attendue.'],
      issues: [],
      written: false,
      stale: false,
    });
    expect(calls.order).toEqual([]);
  });

  it('le message de commit : un nom, trois noms, puis le compte', async () => {
    const message = async (changed: string[]) => {
      const { calls, fake } = deps();
      await saveBannerList([RIN], DISK, changed, fake);
      return calls.git[0][1];
    };
    expect(await message(['Titia'])).toBe('chore(banner): Titia');
    expect(await message(['Lambda', 'Titia', 'Resonance Rin'])).toBe(
      'chore(banner): Lambda, Titia, Resonance Rin',
    );
    expect(await message(['Lambda', 'Titia', 'Resonance Rin', 'Caren'])).toBe(
      'chore(banner): 4 bannières',
    );
    // Deux fenêtres du même perso : nommé une fois.
    expect(await message(['Resonance Rin', 'Resonance Rin'])).toBe('chore(banner): Resonance Rin');
    // La page ne nomme rien : le message reste lisible.
    expect(await message([])).toBe('chore(banner): mise à jour des bannières');
  });

  it('un commit refusé est un échec d’après écriture : le disque porte la liste', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué'] } });
    const out = await saveBannerList([RIN], DISK, ['Resonance Rin'], fake);
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.log.at(-1)).toBe('git commit a échoué');
  });
});

describe('eventsState — le fichier, les statuts à l’instant du serveur, les squelettes', () => {
  const VIDEO: EventEntry = {
    slug: '20260324-video',
    type: 'contest',
    title: { en: 'Hero Video Event', fr: 'Événement vidéo' },
    start: '2026-03-24T00:00:00Z',
    end: '2026-05-05T00:00:00Z',
    blocks: [{ kind: 'prose', text: { en: 'Hello' } }],
  };
  const SOON: EventEntry = {
    slug: 'soon',
    type: 'tournament',
    title: { en: 'Soon' },
    start: '2026-11-01T00:00:00Z',
    end: '2026-11-08T00:00:00Z',
    blocks: [{ kind: 'timeline' }],
  };
  const DRAFT: EventEntry = { ...SOON, slug: '_draft', type: 'community', draft: true };
  const NOW = Date.parse('2026-10-12T13:00:00Z');

  const deps = (events: EventEntry[], now = NOW): EventsDeps => ({
    loadEvents: () => events,
    validateEvents,
    saveEvents: async () => [],
    remote: async () => ({ etag: 'v1' }),
    publishEvents: async () => ({ ok: true, purged: true }),
    commitPaths: () => ({ ok: true, log: [] }),
    now: () => now,
  });

  it('les événements dans l’ordre du fichier, leur statut à `now` — pas à l’horloge —, l’instant servi', () => {
    const state = eventsState(deps([VIDEO, SOON, DRAFT]));
    expect(state.events).toEqual([VIDEO, SOON, DRAFT]);
    expect(state.status).toEqual(['ended', 'upcoming', 'upcoming']);
    expect(state.now).toBe('2026-10-12T13:00:00.000Z');
    // Le même fichier, un autre instant : d'autres statuts.
    expect(eventsState(deps([VIDEO, SOON], Date.parse('2026-04-01T00:00:00Z'))).status).toEqual([
      'ongoing',
      'upcoming',
    ]);
    expect(state.siteBase).toBe('https://outerpedia.local/en/event');
    expect(state.langs).toEqual({ default: 'en', shown: ['en', 'jp', 'kr', 'zh', 'fr', 'es'] });
  });

  it('les libellés, les genres, les plateformes et les squelettes : la page n’en recopie aucun', () => {
    const state = eventsState(deps([]));
    expect(state.labels.type).toEqual({
      tournament: 'Tournoi',
      contest: 'Concours',
      community: 'Communauté',
    });
    expect(state.kinds).toEqual([
      'prose',
      'list',
      'sections',
      'timeline',
      'callout',
      'cta',
      'videos',
      'image',
    ]);
    expect(state.types).toEqual(['tournament', 'contest', 'community']);
    expect(state.platforms).toEqual(['youtube', 'twitch', 'bilibili']);
    // Le squelette d'un événement neuf : du jour UTC du serveur.
    expect(state.skeleton.event).toEqual({
      slug: '',
      type: 'community',
      title: {},
      start: '2026-10-12T00:00:00Z',
      end: '2026-10-12T23:59:00Z',
      blocks: [{ kind: 'prose', title: {}, text: {} }],
      draft: true,
    });
    // Un bloc neuf porte son titre (le bug de l'admin).
    expect(state.skeleton.block.list).toEqual({ kind: 'list', title: {}, items: [{}] });
    expect(state.skeleton.block.cta).toEqual({ kind: 'cta', label: {}, href: '' });
  });
});

describe('saveEventList — écritures injectées', () => {
  const VIDEO: EventEntry = {
    slug: '20260324-video',
    type: 'contest',
    title: { en: 'Hero Video Event' },
    start: '2026-03-24T00:00:00Z',
    end: '2026-05-05T00:00:00Z',
    blocks: [{ kind: 'prose', text: { en: 'Hello' } }],
  };
  const PEEK: EventEntry = {
    slug: '_no-peaking',
    type: 'community',
    title: { en: 'Get out' },
    start: '2025-10-09T00:00:00Z',
    end: '2025-10-15T23:59:59Z',
    draft: true,
    blocks: [{ kind: 'callout', text: { en: 'Nothing here' } }],
  };
  const DISK = [VIDEO, PEEK];

  /**
   * Les écritures, factices : elles notent leur ordre. `validateEvents` est la
   * VRAIE validation du store ; `saveEvents` ne revalide pas (le vrai le fait,
   * à l'identique).
   */
  function deps(
    over: {
      disk?: EventEntry[];
      remote?: RemoteCopy;
      publish?: Awaited<ReturnType<EventsDeps['publishEvents']>>;
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      order: [] as string[],
      written: [] as EventEntry[][],
      git: [] as [string[], string][],
    };
    const fake: EventsDeps = {
      loadEvents: () => over.disk ?? DISK,
      validateEvents,
      saveEvents: async (list) => {
        calls.order.push('fichier');
        calls.written.push(list);
        return [];
      },
      remote: async () => over.remote ?? { etag: 'v1' },
      publishEvents: async (etag) => {
        expect(etag).toBe('v1');
        calls.order.push('R2');
        return over.publish ?? { ok: true, purged: true };
      },
      commitPaths: (paths, message) => {
        calls.order.push('commit');
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
      now: () => 0,
    };
    return { calls, fake };
  }

  it('validation → fichier → R2 → commit, sur le seul events.json, la liste entière ; le slug qui a bougé nomme le commit', async () => {
    const { calls, fake } = deps();
    const edited = { ...VIDEO, title: { en: 'Hero Video Event — results' } };
    const steps: string[] = [];
    const out = await saveEventList([edited, PEEK], DISK, fake, (line, doing) =>
      steps.push(`${doing ? '… ' : ''}${line}`),
    );

    expect(out).toEqual({
      ok: true,
      log: [
        '2 événements écrits dans data/curated/events.json.',
        'publié sur R2 + edge purgé — en ligne en ≤ 10 min, sans déploiement.',
        'git : fait',
      ],
      issues: [],
      written: true,
      stale: false,
    });
    expect(calls.order).toEqual(['fichier', 'R2', 'commit']);
    expect(calls.written).toEqual([[edited, PEEK]]);
    expect(calls.git).toEqual([[['data/curated/events.json'], 'chore(events): 20260324-video']]);
    expect(steps).toEqual([
      '2 événements écrits dans data/curated/events.json.',
      '… publication sur R2, puis purge de l’edge',
      'publié sur R2 + edge purgé — en ligne en ≤ 10 min, sans déploiement.',
    ]);
  });

  it('le message de commit : un slug ajouté, retiré ou retouché ; leur compte à plusieurs ; l’ordre des clés ne compte pas', async () => {
    const message = async (list: EventEntry[]) => {
      const { calls, fake } = deps();
      await saveEventList(list, DISK, fake);
      return calls.git[0][1];
    };
    const NEW: EventEntry = { ...VIDEO, slug: 'new-one' };
    expect(await message([VIDEO, PEEK, NEW])).toBe('chore(events): new-one');
    expect(await message([VIDEO])).toBe('chore(events): _no-peaking');
    expect(
      await message([
        { ...VIDEO, draft: true },
        { ...PEEK, draft: false },
      ]),
    ).toBe('chore(events): 2 événements');
    // Les mêmes événements, les clés dans un autre ordre : rien n'a bougé.
    const { blocks, ...rest } = VIDEO;
    expect(await message([{ blocks, ...rest } as EventEntry, PEEK])).toBe(
      'chore(events): mise à jour des événements',
    );
  });

  it('n’écrit que les clés du modèle : celles de la page restent à la page', async () => {
    const { calls, fake } = deps();
    await saveEventList([{ ...VIDEO, key: 3, was: null } as EventEntry, PEEK], DISK, fake);
    expect(calls.written).toEqual([[VIDEO, PEEK]]);
  });

  it('R2 en échec : une ligne du journal, le commit est fait — et le résultat le dit', async () => {
    const { calls, fake } = deps({
      publish: { ok: false, purged: false, error: 'R2_* absents de .env.local' },
    });
    const out = await saveEventList([VIDEO], DISK, fake);

    expect(calls.order).toEqual(['fichier', 'R2', 'commit']);
    expect(out).toMatchObject({ ok: false, written: true, stale: false, issues: [] });
    expect(out.log).toEqual([
      '1 événement écrit dans data/curated/events.json.',
      'R2 NON PUBLIÉ : R2_* absents de .env.local',
      'git : fait',
      'R2 non publié : le site ne suivra qu’au prochain enregistrement, ou à `pnpm commit`.',
    ]);
  });

  it('`was` différent du disque : `stale`, rien d’écrit, ni publié, ni committé', async () => {
    const { calls, fake } = deps();
    const out = await saveEventList([VIDEO, PEEK], [VIDEO], fake);
    expect(out).toEqual({
      ok: false,
      log: [
        'REFUSÉ — le disque a changé depuis le chargement : rien n’est écrit, la saisie reste à la page.',
      ],
      issues: [],
      written: false,
      stale: true,
    });
    expect(calls.order).toEqual([]);
  });

  it('un refus de validation : rien d’écrit, chaque refus SITUÉ — événement, onglet, bloc, entrée', async () => {
    const { calls, fake } = deps();
    const out = await saveEventList(
      [
        VIDEO,
        { ...PEEK, title: { fr: 'sans anglais' } },
        {
          ...VIDEO, // le slug en double
          blocks: [
            { kind: 'prose', text: {} },
            { kind: 'cta', label: { en: 'Go' }, href: 'pas une url' },
          ],
        },
      ],
      DISK,
      fake,
    );
    expect(calls.order).toEqual([]);
    expect(out).toMatchObject({ ok: false, written: false, stale: false });
    expect(out.log).toEqual([
      'REFUSÉ — Événement 2 (_no-peaking) : titre EN requis.',
      'REFUSÉ — Événement 3 (20260324-video) : slug en double.',
      'REFUSÉ — Événement 3 (20260324-video), bloc 1 (prose) : texte EN requis.',
      'REFUSÉ — Événement 3 (20260324-video), bloc 2 (cta) : URL http(s) requise.',
    ]);
    expect(out.issues).toEqual([
      { index: 1, tab: 'meta', message: 'Événement 2 (_no-peaking) : titre EN requis.' },
      { index: 2, tab: 'meta', message: 'Événement 3 (20260324-video) : slug en double.' },
      {
        index: 2,
        tab: 'blocks',
        block: 0,
        message: 'Événement 3 (20260324-video), bloc 1 (prose) : texte EN requis.',
      },
      {
        index: 2,
        tab: 'blocks',
        block: 1,
        message: 'Événement 3 (20260324-video), bloc 2 (cta) : URL http(s) requise.',
      },
    ]);
  });

  it('R2 porte une version de l’autre PC : `stale`, rien d’écrit, ni publié, ni committé', async () => {
    const { calls, fake } = deps({ remote: { foreign: 'REFUSÉ — l’autre PC' } });
    const out = await saveEventList([VIDEO], DISK, fake);
    expect(out).toMatchObject({ ok: false, written: false, stale: true, issues: [] });
    expect(out.log).toEqual(['REFUSÉ — l’autre PC']);
    expect(calls.order).toEqual([]);
  });

  it('R2 illisible : écrit et committé ici, rien de publié à l’aveugle', async () => {
    const { calls, fake } = deps({ remote: { unread: 'R2 illisible : HTTP 500' } });
    const out = await saveEventList([VIDEO], DISK, fake);
    expect(calls.order).toEqual(['fichier', 'commit']);
    expect(out).toMatchObject({ ok: false, written: true, stale: false });
    expect(out.log[1]).toBe('R2 NON PUBLIÉ : R2 illisible : HTTP 500');
  });

  it('une liste qui n’en est pas une : refusée avant tout', async () => {
    const { calls, fake } = deps();
    const out = await saveEventList(undefined, DISK, fake);
    expect(out).toEqual({
      ok: false,
      log: ['Liste d’événements attendue.'],
      issues: [],
      written: false,
      stale: false,
    });
    expect(calls.order).toEqual([]);
  });

  it('un commit refusé est un échec d’après écriture : le disque porte la liste', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué'] } });
    const out = await saveEventList([VIDEO], DISK, fake);
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.log.at(-1)).toBe('git commit a échoué');
  });
});

describe('changelogState — le fichier, le roster, les gabarits et les libellés servis', () => {
  const ENTRIES: ChangelogEntry[] = [
    {
      id: '0a1b2c3d',
      date: '2026-10-06',
      type: 'character',
      title: { en: 'Demiurge Lambda' },
      content: { en: ['Added.'] },
      link: { kind: 'character', slug: 'demiurge-lambda' },
    },
    { id: '4e5f6a7b', date: '2026-09-23', type: 'news', title: { en: 'Old news' }, content: {} },
  ];
  const disk: ChangelogDisk = { loadChangelog: () => ENTRIES, today: () => '2026-10-08' };

  it('les entrées telles que le disque, dans son ordre, et le jour', () => {
    const state = changelogState(disk);
    expect(state.entries).toBe(ENTRIES);
    expect(state.today).toBe('2026-10-08');
  });

  it('le roster : id, nom complet anglais et slug, par nom', () => {
    const { roster } = changelogState(disk);
    expect(roster).toHaveLength(getCharacterListItems().length);
    expect(roster.map((c) => c.name)).toEqual(
      [...roster.map((c) => c.name)].sort((a, b) => a.localeCompare(b)),
    );
    expect(roster.find((c) => c.slug === 'demiurge-lambda')).toEqual({
      id: expect.stringMatching(/^\d+$/),
      name: 'Demiurge Lambda',
      slug: 'demiurge-lambda',
    });
    expect(roster.filter((c) => !c.slug)).toEqual([]);
  });

  it('les gabarits et leurs champs préremplis au jour : la page n’en recopie aucun', () => {
    const { templates } = changelogState(disk);
    expect(templates.map((t) => [t.id, t.label, t.type, t.fields.map((f) => f.key)])).toEqual([
      ['character', 'Perso', 'character', ['name', 'scope']],
      ['guide', 'Guide', 'guide', ['category', 'guide', 'slug']],
      ['update', 'Mise à jour', 'update', ['guide', 'mode', 'month', 'slug']],
      ['feature', 'Page / outil', 'feature', []],
      ['news', 'News', 'news', []],
      ['fix', 'Correctif', 'fix', []],
      ['manual', 'Manuel', 'guide', []],
    ]);
    const update = templates.find((t) => t.id === 'update');
    expect(update?.fields).toEqual([
      // Saisi, ou pris parmi `guides` : la page propose sous lui.
      {
        key: 'guide',
        label: 'Guide',
        kind: 'guide',
        value: '',
        placeholder: 'Annihilator',
        options: [],
      },
      {
        key: 'mode',
        label: 'Mode',
        kind: 'choice',
        value: 'Joint Challenge',
        placeholder: '',
        options: [
          { value: 'Joint Challenge', label: 'Joint Challenge' },
          { value: 'Guild Raid', label: 'Guild Raid' },
          { value: 'World Boss', label: 'World Boss' },
        ],
      },
      // Le mois courant, au jour du serveur.
      {
        key: 'month',
        label: 'Mois',
        kind: 'month',
        value: 'October 2026',
        placeholder: '',
        options: [],
      },
      {
        key: 'slug',
        label: 'Slug du guide',
        kind: 'text',
        value: '',
        placeholder: 'annihilator',
        options: [],
      },
    ]);
    expect(
      changelogState({ ...disk, today: () => '2027-01-02' })
        .templates.find((t) => t.id === 'update')
        ?.fields.find((f) => f.key === 'month')?.value,
    ).toBe('January 2027');
  });

  it('les guides du gabarit « Guide » : tous ceux du site, par catégorie de la landing puis par nom, cachés compris', () => {
    const { catalog } = changelogState(disk);
    const all = listGuides();
    expect(catalog).toHaveLength(all.length);
    const order = (c: string) => GUIDE_CATEGORIES[c as keyof typeof GUIDE_CATEGORIES].order;
    const orders = catalog.map((g) => order(g.category));
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    for (const c of new Set(catalog.map((g) => g.category))) {
      const names = catalog.filter((g) => g.category === c).map((g) => g.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
    expect(
      catalog.find((g) => g.slug === 'chimera' && g.category === 'dimensional-singularity'),
    ).toEqual({
      name: 'Chimera',
      category: 'dimensional-singularity',
      slug: 'chimera',
      hidden: false,
    });
    expect(catalog.filter((g) => g.hidden).length).toBe(all.filter((g) => g.hidden).length);
  });

  it('le gabarit « Guide » : la catégorie d’abord, vide d’office, puis le guide et son slug', () => {
    const guide = changelogState(disk).templates.find((t) => t.id === 'guide');
    const category = guide?.fields.find((f) => f.key === 'category');
    expect(category?.kind).toBe('choice');
    expect(category?.value).toBe('');
    expect(category?.options[0]).toEqual({ value: '', label: '— choisir —' });
    expect(category?.options.map((o) => o.value)).toContain('dimensional-singularity');
    expect(guide?.fields.find((f) => f.key === 'guide')?.kind).toBe('guide');
  });

  it('les guides du gabarit « Mise à jour » : ceux des trois modes, nom sans le suffixe, cachés compris', () => {
    const { guides } = changelogState(disk);
    const served = listGuides().filter((g) =>
      ['joint-challenge', 'guild-raid', 'world-boss'].includes(g.category),
    );
    expect(guides).toHaveLength(served.length);
    expect(guides.length).toBeGreaterThanOrEqual(16); // 5 + 5 + 6 au 18/10
    // Dans l'ordre du champ Mode, puis par nom.
    expect([...new Set(guides.map((g) => g.mode))]).toEqual([
      'Joint Challenge',
      'Guild Raid',
      'World Boss',
    ]);
    for (const mode of ['Joint Challenge', 'Guild Raid', 'World Boss']) {
      const names = guides.filter((g) => g.mode === mode).map((g) => g.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    }
    expect(guides.find((g) => g.slug === 'frost-legion')).toEqual({
      name: 'Frost Legion',
      mode: 'Guild Raid',
      category: 'guild-raid',
      slug: 'frost-legion',
      hidden: false,
    });
    expect(guides.find((g) => g.slug === 'annihilator')?.name).toBe('Annihilator');
    expect(guides.find((g) => g.slug === 'dahlia')?.name).toBe('Dahlia');
    // Aucun nom ne garde le suffixe d'un mode ; un guide caché est servi, marqué.
    expect(guides.filter((g) => /(Challenge|Raid|Boss) Guide$/.test(g.name))).toEqual([]);
    expect(
      guides
        .filter((g) => g.hidden)
        .map((g) => g.slug)
        .sort(),
    ).toEqual(
      served
        .filter((g) => g.hidden)
        .map((g) => g.slug)
        .sort(),
    );
  });

  it('les libellés des types et des sortes de lien, et les langues dans leurs deux ordres', () => {
    const state = changelogState(disk);
    expect(state.types).toEqual([
      { value: 'guide', label: 'Guide' },
      { value: 'update', label: 'Mise à jour' },
      { value: 'feature', label: 'Page / outil' },
      { value: 'character', label: 'Perso' },
      { value: 'news', label: 'News' },
      { value: 'fix', label: 'Correctif' },
    ]);
    expect(state.linkKinds.map((k) => [k.value, k.label])).toEqual([
      ['', 'aucun lien'],
      ['character', 'perso (slug)'],
      ['guide', 'guide (chemin)'],
      ['tool', 'outil (chemin)'],
      ['page', 'page (chemin)'],
    ]);
    // `file` : l'ordre des langues dans le fichier ; `shown` : celui de l'écran.
    expect(state.langs).toEqual({
      default: 'en',
      file: LANGS,
      shown: ['en', 'fr', 'es', 'jp', 'kr', 'zh'],
    });
  });

  it('le disque réel se lit : des entrées, toutes datées et typées', () => {
    const { entries, types } = changelogState();
    expect(entries.length).toBeGreaterThan(100);
    const known = new Set<string>(types.map((t) => t.value));
    expect(
      entries.filter((e) => !known.has(e.type) || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)),
    ).toEqual([]);
  });
});

describe('fillChangelogTemplate — un gabarit rempli par le serveur', () => {
  const TODAY = '2026-10-08';
  const lambda = getCharacterListItems().find((c) => slugForId(c.id) === 'demiurge-lambda');
  const filled = (template: unknown, values: unknown) => {
    const out = fillChangelogTemplate(template, values, TODAY);
    if ('error' in out) throw new Error(out.error);
    return out;
  };

  it('Perso : le titre dans les six langues depuis le roster, le slug, la date du jour', () => {
    expect(lambda).toBeTruthy();
    const out = filled('character', { character: lambda?.id });
    expect(out.type).toBe('character');
    expect(out.date).toBe(TODAY);
    expect(out.link).toEqual({ kind: 'character', value: 'demiurge-lambda' });
    expect(Object.keys(out.title).sort()).toEqual([...LANGS].sort());
    for (const lang of LANGS)
      expect(out.title[lang], lang).toBe(lambda && characterDisplayName(lambda, lang));
    expect(out.title.en).toBe('Demiurge Lambda');
    // Le nom du jeu dans chaque langue, pas l'anglais recopié.
    expect(new Set(Object.values(out.title)).size).toBeGreaterThan(1);
  });

  it('Perso : la variante « exclusive equipment » quand le jeu lui connaît un EE, sinon l’autre', () => {
    const owners = new Set(getEEViews().map((e) => e.characterId));
    const roster = getCharacterListItems();
    const withEe = roster.find((c) => owners.has(c.id));
    expect(withEe).toBeTruthy();
    const name = withEe ? characterDisplayName(withEe) : '';
    expect(filled('character', { character: withEe?.id }).content).toEqual([
      `${name} has been added to the database with full skills, stats and exclusive equipment.`,
    ]);
    const without = roster.find((c) => !owners.has(c.id));
    if (without)
      expect(filled('character', { character: without.id }).content).toEqual([
        `${characterDisplayName(without)} has been added to the database with full skills and stats.`,
      ]);
    // Une variante donnée l'emporte sur la déduction.
    expect(
      filled('character', { character: withEe?.id, scope: 'skills and stats' }).content,
    ).toEqual([`${name} has been added to the database with full skills and stats.`]);
  });

  it('Perso : un nom saisi ne remplace pas celui du roster', () => {
    expect(
      filled('character', { character: lambda?.id, name: 'Intrus', slug: 'intrus' }),
    ).toMatchObject({ title: { en: 'Demiurge Lambda' }, link: { value: 'demiurge-lambda' } });
  });

  it('Mise à jour : les valeurs d’office (mode, mois courant) quand rien n’est saisi', () => {
    expect(filled('update', { guide: 'Annihilator', slug: 'annihilator' })).toEqual({
      type: 'update',
      title: { en: 'Annihilator' },
      content: ['Annihilator Joint Challenge Guide updated for October 2026 version.'],
      link: { kind: 'guide', value: '/guides/joint-challenge/annihilator' },
      date: TODAY,
    });
  });

  it('un champ laissé vide n’est pas une erreur : il reste écrit dans l’entrée', () => {
    expect(filled('update', { guide: '', mode: 'Guild Raid', slug: '' })).toMatchObject({
      title: { en: '{guide}' },
      content: ['{guide} Guild Raid Guide updated for October 2026 version.'],
      link: { kind: 'guide', value: '/guides/guild-raid/{slug}' },
    });
    // Ce qui n'est pas une chaîne est ignoré, pas écrit « [object Object] ».
    expect(filled('update', { guide: { en: 'x' }, slug: 7 }).title).toEqual({ en: '{guide}' });
    expect(filled('update', null).title).toEqual({ en: '{guide}' });
  });

  it('Guide : la catégorie choisie bâtit le chemin ; sans elle, le lien garde {category}', () => {
    expect(
      filled('guide', {
        category: 'adventure',
        guide: 'S1 Very Hard 1-5 : Gustav',
        slug: 's1vh-1-5',
      }),
    ).toMatchObject({
      type: 'guide',
      title: { en: 'S1 Very Hard 1-5 : Gustav' },
      link: { kind: 'guide', value: '/guides/adventure/s1vh-1-5' },
      date: TODAY,
    });
    expect(filled('guide', { guide: 'Chimera', slug: 'chimera' }).link).toEqual({
      kind: 'guide',
      value: '/guides/{category}/chimera',
    });
  });

  it('Manuel : une entrée vierge, datée du jour', () => {
    expect(filled('manual', {})).toEqual({
      type: 'guide',
      title: {},
      content: [],
      link: { kind: '', value: '' },
      date: TODAY,
    });
  });

  it('un gabarit ou un perso inconnu est rendu en erreur, pas levé', () => {
    expect(fillChangelogTemplate('nope', {}, TODAY)).toEqual({ error: 'gabarit inconnu : nope' });
    expect(fillChangelogTemplate(undefined, {}, TODAY)).toEqual({ error: 'gabarit inconnu : ' });
    expect(fillChangelogTemplate('character', { character: 'nope' }, TODAY)).toEqual({
      error: 'perso inconnu : nope',
    });
    expect(fillChangelogTemplate('character', {}, TODAY)).toEqual({
      error: 'perso inconnu : (aucun)',
    });
  });
});

describe('saveChangelogList — écritures injectées', () => {
  /** Une entrée du disque : elle porte son id. */
  const LAMBDA: ChangelogEntry = {
    id: '0a1b2c3d',
    date: '2026-10-06',
    type: 'character',
    title: { en: 'Demiurge Lambda', fr: 'Démiurge Lambda' },
    content: { en: ['Demiurge Lambda has been added.'], fr: ['Démiurge Lambda est là.'] },
    link: { kind: 'character', slug: 'demiurge-lambda' },
  };
  /** Une entrée posée par un gabarit : pas encore d'id, le store l'attribue. */
  const NEWS: UnsavedChangelogEntry = {
    date: '2026-09-23',
    type: 'news',
    title: { en: 'Outerpedia in French and Spanish' },
    content: { en: ['First.', 'Second.'] },
  };

  /** Ce que le disque porte, et que la page a chargé. */
  const DISK: ChangelogEntry[] = [LAMBDA];

  /**
   * Les deux écritures, factices : elles notent leur ordre. `saveChangelog` tient
   * le contrat du store — sa règle du titre anglais, et rien d'écrit s'il refuse.
   */
  function deps(over: { git?: Outcome } = {}) {
    const calls = {
      order: [] as string[],
      asked: 0,
      written: [] as UnsavedChangelogEntry[][],
      git: [] as [string[], string][],
    };
    const fake: ChangelogDeps = {
      loadChangelog: () => DISK,
      saveChangelog: async (list) => {
        calls.asked += 1;
        const errors = list.flatMap((e, i) =>
          e.title?.en?.trim() ? [] : [`Entrée ${i + 1} : titre EN requis.`],
        );
        if (errors.length) return errors;
        calls.order.push('fichier');
        calls.written.push(list);
        return [];
      },
      commitPaths: (paths, message) => {
        calls.order.push('commit');
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  it('fichier → commit, sur le seul changelog.json, la liste entière — pas de R2', async () => {
    const { calls, fake } = deps();
    const steps: string[] = [];
    const out = await saveChangelogList([LAMBDA, NEWS], DISK, ['Demiurge Lambda'], fake, (line) =>
      steps.push(line),
    );

    expect(out).toEqual({
      ok: true,
      log: [
        '2 entrées écrites dans data/curated/changelog.json — lu au build : en ligne après « Pousser » et la CI.',
        'git : fait',
      ],
      issues: [],
      written: true,
      stale: false,
    });
    expect(calls.order).toEqual(['fichier', 'commit']);
    expect(calls.written).toEqual([[LAMBDA, NEWS]]);
    expect(calls.git).toEqual([
      [['data/curated/changelog.json'], 'chore(changelog): Demiurge Lambda'],
    ]);
    expect(steps).toEqual([out.log[0]]);
  });

  it('n’écrit que la forme du fichier : les clés de la page, les vides et les espaces restent dehors', async () => {
    const { calls, fake } = deps();
    await saveChangelogList(
      [
        {
          key: 12,
          was: null,
          date: '2026-10-08',
          type: 'update',
          draft: false,
          title: { en: '  Annihilator ', fr: '', xx: 'langue inconnue', jp: 7 },
          content: { en: [' One. ', '', '   ', 'Two.'], fr: [], kr: 'pas une liste' },
          link: { kind: 'guide', href: ' /guides/joint-challenge/annihilator ', slug: 'ignoré' },
          image: '   ',
        },
        // Un lien sans valeur, ou d'une sorte inconnue, n'en est pas un.
        { ...NEWS, link: { kind: 'page', href: '  ' }, draft: true, image: ' /images/a.webp ' },
        { ...NEWS, link: { kind: 'video', href: '/x' }, draft: 'oui' },
        { ...NEWS, link: { kind: 'character', slug: ' titia ', href: '/ignoré' } },
      ],
      DISK,
      ['Annihilator'],
      fake,
    );
    expect(calls.written[0]).toEqual([
      {
        date: '2026-10-08',
        type: 'update',
        title: { en: 'Annihilator' },
        content: { en: ['One.', 'Two.'] },
        link: { kind: 'guide', href: '/guides/joint-challenge/annihilator' },
      },
      { ...NEWS, image: '/images/a.webp', draft: true },
      NEWS,
      { ...NEWS, link: { kind: 'character', slug: 'titia' } },
    ]);
    // L'ordre des clés est celui du fichier : date, type, titre, contenu, lien, image, brouillon.
    expect(Object.keys(calls.written[0][1])).toEqual([
      'date',
      'type',
      'title',
      'content',
      'image',
      'draft',
    ]);
  });

  it('l’id : celui du disque part intact, en tête ; un id mal formé est retiré ; une entrée de gabarit part sans', async () => {
    const { calls, fake } = deps();
    await saveChangelogList(
      [
        { ...LAMBDA, title: { en: 'Lambda, renamed' } },
        NEWS,
        { ...NEWS, id: 'PAS-UN-ID' },
        { ...NEWS, id: 12 },
      ],
      DISK,
      [],
      fake,
    );
    expect(calls.written[0]).toEqual([
      { ...LAMBDA, title: { en: 'Lambda, renamed' } },
      NEWS,
      NEWS,
      NEWS,
    ]);
    expect(Object.keys(calls.written[0][0])[0]).toBe('id');
    expect(calls.written[0].slice(1).map((e) => 'id' in e)).toEqual([false, false, false]);
  });

  it('le fichier réel, renvoyé intact, se réécrit à l’identique — id, clés et langues dans leur ordre', async () => {
    const real = loadChangelog();
    expect(real.length).toBeGreaterThan(100);
    expect(real.every((e) => /^[0-9a-f]{8}$/.test(e.id))).toBe(true);
    const { calls, fake } = deps();
    const out = await saveChangelogList(structuredClone(real), DISK, [], fake);
    expect(out.ok).toBe(true);
    expect(JSON.stringify(calls.written[0])).toBe(JSON.stringify(real));
    expect(calls.git[0][1]).toBe('chore(changelog): mise à jour du journal');
  });

  it('une validation en échec n’écrit ni ne committe rien, et situe l’entrée', async () => {
    const { calls, fake } = deps();
    const out = await saveChangelogList(
      [LAMBDA, { ...NEWS, title: { fr: 'Sans anglais' } }, { ...NEWS, title: { en: '  ' } }],
      DISK,
      ['x'],
      fake,
    );
    expect(out).toEqual({
      ok: false,
      log: ['REFUSÉ — Entrée 2 : titre EN requis.', 'REFUSÉ — Entrée 3 : titre EN requis.'],
      issues: [
        { index: 1, message: 'Entrée 2 : titre EN requis.' },
        { index: 2, message: 'Entrée 3 : titre EN requis.' },
      ],
      written: false,
      stale: false,
    });
    expect(calls.order).toEqual([]);
    expect(calls.written).toEqual([]);
    expect(calls.git).toEqual([]);
  });

  it('un champ de gabarit non rempli est refusé AVANT le store, situé et nommé', async () => {
    const { calls, fake } = deps();
    const out = await saveChangelogList(
      [
        LAMBDA,
        {
          date: '2026-10-08',
          type: 'update',
          title: { en: '{guide}' },
          content: { en: ['{guide} Joint Challenge Guide updated for October 2026 version.'] },
          link: { kind: 'guide', href: '/guides/joint-challenge/{slug}' },
        },
        { ...NEWS, content: { en: ['Released in {month}.'] } },
      ],
      DISK,
      ['{guide}'],
      fake,
    );
    expect(out).toEqual({
      ok: false,
      log: [
        'REFUSÉ — Entrée 2 : champs de gabarit non remplis — {guide}, {slug}.',
        'REFUSÉ — Entrée 3 : champ de gabarit non rempli — {month}.',
      ],
      issues: [
        { index: 1, message: 'Entrée 2 : champs de gabarit non remplis — {guide}, {slug}.' },
        { index: 2, message: 'Entrée 3 : champ de gabarit non rempli — {month}.' },
      ],
      written: false,
      stale: false,
    });
    // Le store n'a même pas été sollicité : il aurait écrit, lui ne connaît pas les gabarits.
    expect(calls.asked).toBe(0);
    expect(calls.git).toEqual([]);
  });

  it('le message de commit : un titre, jusqu’à trois, leur nombre au-delà', async () => {
    const message = async (changed: string[]) => {
      const { calls, fake } = deps();
      await saveChangelogList([LAMBDA], DISK, changed, fake);
      return calls.git[0][1];
    };
    expect(await message(['Demiurge Lambda'])).toBe('chore(changelog): Demiurge Lambda');
    expect(await message(['Demiurge Lambda', ' Annihilator ', 'Universal Tower'])).toBe(
      'chore(changelog): Demiurge Lambda, Annihilator, Universal Tower',
    );
    expect(await message(['A', 'B', 'C', 'D'])).toBe('chore(changelog): 4 entrées');
    // Une entrée sans titre anglais (retirée telle quelle) ne laisse pas de virgule orpheline.
    expect(await message(['', 'Annihilator'])).toBe('chore(changelog): Annihilator');
    expect(await message([])).toBe('chore(changelog): mise à jour du journal');
  });

  it('le disque a changé depuis le chargement : `stale`, ni validé, ni écrit, ni committé', async () => {
    const { calls, fake } = deps();
    const corrected = { ...LAMBDA, title: { en: 'Demiurge Lambda (fixed)' } };
    for (const was of [[corrected], [], undefined]) {
      const out = await saveChangelogList([NEWS, LAMBDA], was, ['News'], fake);
      expect(out).toMatchObject({ ok: false, written: false, stale: true, issues: [] });
      expect(out.log[0]).toContain('le disque a changé depuis le chargement');
    }
    expect(calls.asked).toBe(0);
    expect(calls.order).toEqual([]);
  });

  it('refuse ce qui n’est pas une liste, sans rien écrire', async () => {
    const { calls, fake } = deps();
    expect(await saveChangelogList({ list: [LAMBDA] }, DISK, [], fake)).toEqual({
      ok: false,
      log: ['Liste d’entrées attendue.'],
      issues: [],
      written: false,
      stale: false,
    });
    expect(calls.asked).toBe(0);
  });

  it('un commit refusé est un échec d’après écriture : le disque porte la liste', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué'] } });
    const out = await saveChangelogList([LAMBDA], DISK, ['Demiurge Lambda'], fake);
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.log.at(-1)).toBe('git commit a échoué');
  });
});

describe('previewChangelogEntry — ce que la page /changelog montrerait', () => {
  const lambda = getCharacterListItems().find((c) => slugForId(c.id) === 'demiurge-lambda');
  const ENTRY = {
    date: '2026-10-06',
    type: 'character',
    title: { en: 'Demiurge Lambda', fr: 'Démiurge Lambda' },
    content: {
      en: ['Added the **Universal Tower** guide: floor by floor.', 'Plain bullet.'],
      fr: ['Ajout du guide de la **Tour aux Mille Formes**.'],
    },
    link: { kind: 'character', slug: 'demiurge-lambda' },
  };
  const ok = async (entry: unknown, lang: unknown) => {
    const out = await previewChangelogEntry(entry, lang);
    if ('error' in out) throw new Error(out.error);
    return out;
  };

  it('le gras en segments, le lien du perso (href et libellé), son portrait sans image explicite', async () => {
    const out = await ok(ENTRY, 'en');
    expect(out).toEqual({
      type: 'character',
      badge: en['changelog.type.character'],
      icon: '🛡️',
      date: 'Oct 6, 2026',
      title: 'Demiurge Lambda',
      bullets: [
        [
          { text: 'Added the ' },
          { text: 'Universal Tower', bold: true },
          { text: ' guide: floor by floor.' },
        ],
        [{ text: 'Plain bullet.' }],
      ],
      link: {
        kind: 'character',
        label: en['changelog.goto.character'],
        href: '/characters/demiurge-lambda',
      },
      image: expect.stringMatching(
        new RegExp(`/images/characters/faceicon/FI_${lambda?.id}\\.png$`),
      ),
    });
  });

  it('dans la langue demandée : le titre, les puces, les libellés et la date', async () => {
    const out = await ok(ENTRY, 'fr');
    expect(out.title).toBe('Démiurge Lambda');
    expect(out.bullets).toEqual([
      [
        { text: 'Ajout du guide de la ' },
        { text: 'Tour aux Mille Formes', bold: true },
        { text: '.' },
      ],
    ]);
    expect(out.badge).toBe(fr['changelog.type.character']);
    expect(out.link?.label).toBe(fr['changelog.goto.character']);
    expect(out.date).toBe('6 oct. 2026');
  });

  it('une langue sans texte se replie sur l’anglais, comme la page', async () => {
    const out = await ok(ENTRY, 'jp');
    expect(out.title).toBe('Demiurge Lambda');
    expect(out.bullets).toHaveLength(2);
    // Une langue inconnue, ou absente : l'anglais.
    expect((await ok(ENTRY, 'xx')).badge).toBe(en['changelog.type.character']);
    expect((await ok(ENTRY, undefined)).title).toBe('Demiurge Lambda');
  });

  it('les liens markdown des puces en segments (B77), ceux que la carte du site rend', async () => {
    const out = await ok(
      {
        ...ENTRY,
        content: {
          en: ['🔗 [Survey (Global)](https://t.co/KxxijqwJ0f) · see **[the guide](/guides/x)**'],
        },
      },
      'en',
    );
    expect(out.bullets).toEqual([
      [
        { text: '🔗 ' },
        { href: 'https://t.co/KxxijqwJ0f', external: true, label: [{ text: 'Survey (Global)' }] },
        { text: ' · see ' },
        { href: '/guides/x', label: [{ text: 'the guide', bold: true }] },
      ],
    ]);
  });

  it('une image explicite l’emporte ; sans lien ni image, l’icône du type', async () => {
    const withImage = await ok({ ...ENTRY, image: '/images/ui/custom.webp' }, 'en');
    expect(withImage.image).toMatch(/\/images\/ui\/custom\.webp$/);
    const bare = await ok({ date: '2026-09-23', type: 'news', title: { en: 'News' } }, 'en');
    expect(bare).toMatchObject({ icon: '📣', image: null, link: null, bullets: [] });
    // Un outil ou une page : un lien, pas de vignette.
    const tool = await ok(
      { ...ENTRY, type: 'feature', link: { kind: 'tool', href: '/team-planner' } },
      'en',
    );
    expect(tool.link).toEqual({
      kind: 'tool',
      label: en['changelog.goto.tool'],
      href: '/team-planner',
    });
    expect(tool.image).toBeNull();
  });

  it('un aperçu n’est pas un contrôle : sans titre, sans date lisible, un slug inconnu passent', async () => {
    const out = await ok(
      { date: 'bientôt', type: 'character', link: { kind: 'character', slug: 'nope' } },
      'en',
    );
    expect(out).toMatchObject({ title: '', date: 'bientôt', bullets: [], image: null });
    expect(out.link?.href).toBe('/characters/nope');
    expect((await ok({ date: '2026-13-45', type: 'fix' }, 'en')).date).toBe('2026-13-45');
  });

  it('un type inconnu, ou ce qui n’est pas une entrée, est rendu en erreur', async () => {
    expect(await previewChangelogEntry({ ...ENTRY, type: 'annonce' }, 'en')).toEqual({
      error: 'type inconnu : annonce',
    });
    expect(await previewChangelogEntry({}, 'en')).toEqual({ error: 'type inconnu : (vide)' });
    for (const bad of [null, undefined, 'x', [ENTRY]])
      expect(await previewChangelogEntry(bad, 'en')).toEqual({
        error: 'entry : une entrée du journal attendue',
      });
  });
});

describe('POST /api/translate — « Traduire » générique, par translateTexts', () => {
  it('le titre et les puces d’une entrée : un texte chacun, les résultats alignés', async () => {
    const calls: string[][] = [];
    const fake: TranslateDeps = {
      autoTranslate: async (texts, targets) => {
        calls.push(texts);
        return {
          results: texts.map((text) =>
            Object.fromEntries(targets.map((lang) => [lang, `${lang}: ${text}`])),
          ),
          provider: 'deepl',
        };
      },
      hasKey: () => true,
    };
    // Une entrée sans titre : sa case reste, vide, et les puces gardent leur rang.
    const out = await translateNotes(['', 'First **bold** bullet.', 'Second bullet.'], fake);
    expect(calls).toEqual([['First **bold** bullet.', 'Second bullet.']]);
    expect(out).toMatchObject({
      results: [{}, { fr: 'fr: First **bold** bullet.' }, { es: 'es: Second bullet.' }],
      provider: 'deepl',
    });
  });

  it('la route générique et celle de Gear reco sont la même : une seule fonction derrière', () => {
    const server = readFileSync(join(import.meta.dirname, 'server.ts'), 'utf8');
    expect(server).toContain(
      "(url.pathname === '/api/translate' || url.pathname === '/api/gear-reco/translate')",
    );
    expect(server.match(/translateTexts\(/g)).toHaveLength(1);
  });
});

// ------------------------------------------------------------ tables du jeu ---

/** Des sources FACTICES : deux lecteurs à docblock, un sans, un fichier qui ne lit rien. */
const USAGE_SOURCES: UsageSource[] = [
  {
    path: 'datagen/generators/recruit.ts',
    text: [
      '/**',
      ' * Générateur — DOMAINE RECRUTEMENT (`recruit.json`).',
      ' *',
      ' * Sert les guides de la catégorie general-guides.',
      ' */',
      "import { loadTable } from '../lib/tables';",
      "const groups = loadTable('RecruitGroupTemplet');",
      'const rates = loadTable( "RecruitTemplet" );',
      "const again = loadTable('RecruitGroupTemplet');",
      // Ni un nom en variable, ni un nom composé : aucune table n'y est nommée.
      'for (const name of names) loadTable(name);',
      'const text = loadTable(`Text${suffix}`);',
    ].join('\n'),
  },
  {
    path: 'datagen/extractor/specs/character.ts',
    text: [
      '/**',
      " * Spec d'extraction — PERSONNAGES (CharacterTemplet), entité",
      ' * qui relie tout.',
      ' */',
      "for (const r of loadTable('RecruitGroupTemplet')) seen.add(r.PickupID);",
      'const columns = loadColumns(`CharacterTemplet`);',
      "const names = loadTextIndex('TextCharacter');",
    ].join('\n'),
  },
  {
    path: 'scripts/quick/actions.ts',
    text: "import './env';\nconst has = existsSync(tablePath('RecruitGroupTemplet'));\n",
  },
  { path: 'datagen/lib/idle.ts', text: '/** Ne lit rien. */\nexport const n = 1;\n' },
  {
    // Une lecture CITÉE dans un commentaire n'en est pas une.
    path: 'datagen/lib/text.ts',
    text: [
      '/**',
      ' * Primitive #2 — résolution de texte localisé.',
      " * Un build appelle `loadTextIndex('TextSystem')` depuis quinze générateurs.",
      ' */',
      "// const rows = loadTable('ItemTemplet');",
      "export const DOC = 'https://example.test/doc';",
    ].join('\n'),
  },
];

describe('tableUsage — qui lit quelle table, d’après les sources', () => {
  const usage = tableUsage(USAGE_SOURCES);

  it('une table = son nom écrit en dur dans un appel de lecture ; un appel par variable est ignoré', () => {
    expect([...usage.keys()].sort()).toEqual([
      'CharacterTemplet',
      'RecruitGroupTemplet',
      'RecruitTemplet',
      'TextCharacter',
    ]);
    // Une table lue par personne n'a pas d'entrée — ni celle qu'un commentaire cite.
    expect(usage.get('ItemTemplet')).toBeUndefined();
    expect(usage.get('TextSystem')).toBeUndefined();
    // Le `//` d'une adresse n'ouvre pas un commentaire : la lecture qui la suit compte.
    expect(
      tableUsage([
        { path: 'datagen/a.ts', text: "const u = 'https://x.test'; loadTable('AreaTemplet');" },
      ]).get('AreaTemplet')?.usedBy,
    ).toEqual([{ name: 'a', path: 'datagen/a.ts' }]);
  });

  it('un générateur qui lit deux tables est le lecteur des deux, une fois chacune', () => {
    const recruit = { name: 'generators/recruit', path: 'datagen/generators/recruit.ts' };
    expect(usage.get('RecruitTemplet')?.usedBy).toEqual([recruit]);
    // Lue deux fois par le même fichier : un seul lecteur.
    expect(usage.get('RecruitGroupTemplet')?.usedBy.filter((r) => r.path === recruit.path)).toEqual(
      [recruit],
    );
  });

  it('les lecteurs par chemin : sans extension, sans `datagen/` en tête, le chemin complet à côté', () => {
    expect(usage.get('RecruitGroupTemplet')?.usedBy).toEqual([
      { name: 'extractor/specs/character', path: 'datagen/extractor/specs/character.ts' },
      { name: 'generators/recruit', path: 'datagen/generators/recruit.ts' },
      { name: 'scripts/quick/actions', path: 'scripts/quick/actions.ts' },
    ]);
    // L'ordre des sources ne compte pas.
    expect(tableUsage([...USAGE_SOURCES].reverse()).get('RecruitGroupTemplet')).toEqual(
      usage.get('RecruitGroupTemplet'),
    );
  });

  it('la note : la première ligne du docblock de chaque lecteur, une par ligne — `…` si la phrase continue', () => {
    expect(usage.get('RecruitTemplet')?.note).toBe(
      'Générateur — DOMAINE RECRUTEMENT (`recruit.json`).',
    );
    // Un lecteur sans docblock en tête ne dit rien.
    expect(usage.get('RecruitGroupTemplet')?.note).toBe(
      "Spec d'extraction — PERSONNAGES (CharacterTemplet), entité…\nGénérateur — DOMAINE RECRUTEMENT (`recruit.json`).",
    );
    expect(tableUsage([USAGE_SOURCES[2]]).get('RecruitGroupTemplet')?.note).toBe('');
  });

  it('deux lecteurs au même docblock ne le disent qu’une fois ; un docblock d’une ligne se lit', () => {
    const twin = (path: string): UsageSource => ({
      path,
      text: "/** Extracteur DAMAGE — cibles. */\nloadTable('MonsterTemplet');",
    });
    const out = tableUsage([twin('datagen/damage/a.ts'), twin('datagen/damage/b.ts')]);
    expect(out.get('MonsterTemplet')).toEqual({
      usedBy: [
        { name: 'damage/a', path: 'datagen/damage/a.ts' },
        { name: 'damage/b', path: 'datagen/damage/b.ts' },
      ],
      note: 'Extracteur DAMAGE — cibles.',
    });
  });
});

describe('gameTablesState — le catalogue et l’usage, lectures injectées', () => {
  const info = (name: string, bytes = 1000) => ({ name, bytes, mtimeMs: 1_700_000_000_000 });
  const disk = (over: Partial<GameTablesDisk> = {}): GameTablesDisk => ({
    // L'ordre du disque : alphabétique.
    listTables: () => [
      info('AreaTemplet'),
      info('CharacterTemplet', 2_400_000),
      info('RecruitGroupTemplet', 180_167),
      info('RecruitTemplet'),
      info('ZoneTemplet'),
    ],
    sources: () => USAGE_SOURCES,
    ...over,
  });

  it('les tables lues d’abord, par nombre de lecteurs puis par nom ; les autres ensuite', () => {
    const state = gameTablesState(disk());
    expect(state.tables.map((t) => [t.name, t.usedBy.length])).toEqual([
      ['RecruitGroupTemplet', 3],
      ['CharacterTemplet', 1],
      ['RecruitTemplet', 1],
      ['AreaTemplet', 0],
      ['ZoneTemplet', 0],
    ]);
    expect(state.tables[0]).toEqual({
      ...info('RecruitGroupTemplet', 180_167),
      usedBy: [
        { name: 'extractor/specs/character', path: 'datagen/extractor/specs/character.ts' },
        { name: 'generators/recruit', path: 'datagen/generators/recruit.ts' },
        { name: 'scripts/quick/actions', path: 'scripts/quick/actions.ts' },
      ],
      note: "Spec d'extraction — PERSONNAGES (CharacterTemplet), entité…\nGénérateur — DOMAINE RECRUTEMENT (`recruit.json`).",
    });
    expect(state.tables[3]).toEqual({ ...info('AreaTemplet'), usedBy: [], note: '' });
    // Trois tables du disque sont lues, par trois fichiers — `TextCharacter`,
    // lue mais absente du disque, ne se compte pas.
    expect(state.used).toBe(3);
    expect(state.readers).toBe(3);
    expect('error' in state).toBe(false);
  });

  it('les colonnes de langue masquées : la règle de l’admin, l’anglais reste', () => {
    const { hiddenColumns } = gameTablesState(disk());
    expect(hiddenColumns).toEqual(
      expect.arrayContaining(['Japanese', 'Korean', 'French', 'Spanish', 'China_Traditional']),
    );
    expect(hiddenColumns).not.toContain('English');
  });

  it('sans `.gamedata/parsed/` : liste vide et `error`, pas une levée', () => {
    expect(gameTablesState(disk({ listTables: () => [] }))).toEqual({
      tables: [],
      used: 0,
      readers: 0,
      hiddenColumns: expect.any(Array),
      error: NO_GAME_DATA,
    });
    expect(NO_GAME_DATA).toBe('Pas de données du jeu : lancer un patch (pull) d’abord.');
  });

  it('l’usage est calculé UNE fois par jeu de lectures ; `recompute` relit les sources', () => {
    const sources = vi.fn(() => USAGE_SOURCES);
    const listTables = vi.fn(() => [info('RecruitTemplet')]);
    const d = disk({ sources, listTables });
    gameTablesState(d);
    gameTablesState(d);
    expect(sources).toHaveBeenCalledTimes(1);
    // Le catalogue, lui, est relu à chaque appel : un pull le change.
    expect(listTables).toHaveBeenCalledTimes(2);

    sources.mockReturnValue([]);
    expect(gameTablesState(d).used).toBe(1);
    expect(gameTablesState(d, true).used).toBe(0);
    expect(sources).toHaveBeenCalledTimes(2);
    // Le recalcul remplace le mémo.
    expect(gameTablesState(d).used).toBe(0);
    expect(sources).toHaveBeenCalledTimes(2);
  });
});

describe('queryGameTable, gameTableSchema — le store de l’admin, factice', () => {
  const schema: TableSchema = {
    table: 'CItemTemplet',
    columns: ['ID', 'NameID', 'DissolveRewardID', 'Dead'],
    filled: ['ID', 'NameID', 'DissolveRewardID'],
    rowCount: 2,
  };
  const page: TablePage = {
    ...schema,
    rows: [{ ID: '1', NameID: 'NAME_ITEM_1' }],
    matched: 1,
    page: 1,
    pageSize: 50,
    texts: {},
    links: { DissolveRewardID: 'RewardTemplet' },
  };
  const deps = () => {
    const d = {
      listTables: vi.fn(() => [{ name: 'ItemTemplet', bytes: 10, mtimeMs: 1 }]),
      queryTable: vi.fn(() => page),
      describeTable: vi.fn(() => schema),
      linkTargets: vi.fn(() => ({ DissolveRewardID: 'RewardTemplet' })),
    };
    return d satisfies GameTableDeps;
  };

  it('un nom qui n’est pas un basename : 400, rien n’est lu', () => {
    for (const name of ['', '../etc/passwd', 'a/b', 'Item.json', 'a b']) {
      const d = deps();
      expect(queryGameTable(name, {}, d), name).toEqual({
        error: 'nom de table invalide',
        status: 400,
      });
      expect(gameTableSchema(name, d), name).toEqual({
        error: 'nom de table invalide',
        status: 400,
      });
      expect(d.listTables).not.toHaveBeenCalled();
      expect(d.queryTable).not.toHaveBeenCalled();
      expect(d.describeTable).not.toHaveBeenCalled();
    }
  });

  it('une table que le disque n’a pas : 404, en la nommant', () => {
    const d = deps();
    expect(queryGameTable('NopeTemplet', { q: 'x' }, d)).toEqual({
      error: 'table inconnue : NopeTemplet',
      status: 404,
    });
    expect(gameTableSchema('NopeTemplet', d)).toEqual({
      error: 'table inconnue : NopeTemplet',
      status: 404,
    });
    expect(d.queryTable).not.toHaveBeenCalled();
    expect(d.describeTable).not.toHaveBeenCalled();
  });

  it('les paramètres de la route de l’admin : sous-chaîne, colonne, `exact=1`, page, `resolve=1`', () => {
    const d = deps();
    expect(
      queryGameTable(
        'ItemTemplet',
        { q: 'gold', col: 'ID', exact: '1', page: '3', resolve: '1' },
        d,
      ),
    ).toBe(page);
    expect(d.queryTable).toHaveBeenLastCalledWith('ItemTemplet', {
      q: 'gold',
      col: 'ID',
      exact: true,
      page: 3,
      pageSize: 50,
      resolve: true,
    });

    // Sans rien : la première page, en sous-chaîne, sans résolution. Une page
    // illisible vaut la première ; `exact` et `resolve` ne valent que `1`.
    queryGameTable('ItemTemplet', {}, d);
    queryGameTable('ItemTemplet', { page: 'deux', exact: 'true', resolve: '0' }, d);
    const first = { q: '', col: '', exact: false, page: 1, pageSize: 50, resolve: false };
    expect(d.queryTable.mock.calls.slice(1)).toEqual([
      ['ItemTemplet', first],
      ['ItemTemplet', first],
    ]);
  });

  it('le schéma : `describeTable` et ses liens croisés, sans une ligne', () => {
    const d = deps();
    expect(gameTableSchema('ItemTemplet', d)).toEqual({
      ...schema,
      links: { DissolveRewardID: 'RewardTemplet' },
    });
    expect(d.describeTable).toHaveBeenCalledWith('ItemTemplet');
    expect(d.linkTargets).toHaveBeenCalledWith('ItemTemplet', schema.columns);
    expect(d.queryTable).not.toHaveBeenCalled();
  });
});

/**
 * Un glossaire FACTICE pour l'onglet « Effets » : six statuts (une paire, sa
 * paire irremovable, deux sans miroir), une mécanique sans nom d'icône ni
 * description, et le curé qui va avec — un nom français et une famille, une
 * description, un effet masqué, une création.
 */
const fxEffect = (id: string, en: string, over: Partial<Effect> = {}): Effect => ({
  id,
  name: { ...emptyDict(), en },
  desc: { ...emptyDict(), en: `${en}.` },
  icon: '',
  isDebuff: false,
  origin: 'tooltip',
  tooltips: [id],
  ...over,
});
const EFFECT_CURATED: Record<string, EffectCurated> = {
  '15': { name: { fr: 'Hâte' }, keys: ['HASTE'], tag: 'statBoosts' },
  '27': { desc: { en: 'Cannot take damage.' } },
  '1': { tag: 'utility', hidden: true },
  UNCOUNTERABLE: {
    name: { en: 'Uncounterable' },
    desc: { en: 'Negates reactive strikes.' },
    icon: 'IG_Buff_Seal_Counter',
    keys: ['BT_SEAL_COUNTER', 'UNCOUNTERABLE'],
    tag: 'utility',
  },
};
const effectsDisk = (curated: Record<string, EffectCurated> = EFFECT_CURATED): EffectsDisk => ({
  sources: (): EffectSources => ({
    effects: Object.fromEntries(
      [
        fxEffect('15', 'Increased Speed', {
          name: { ...emptyDict(), en: 'Increased Speed', jp: 'スピードUP', fr: 'Vitesse accrue' },
          icon: 'IG_Buff_Stat_Speed',
          tooltips: ['15', '2015'],
        }),
        fxEffect('26', 'Reduced Speed', {
          name: { ...emptyDict(), en: 'Reduced Speed', fr: 'VIT réduite' },
          icon: 'IG_Buff_Stat_Speed',
          isDebuff: true,
        }),
        fxEffect('1015', 'Increased Speed', {
          icon: 'IG_Buff_Stat_Speed_Interruption',
          irremovable: true,
        }),
        fxEffect('1026', 'Reduced Speed', {
          icon: 'IG_Buff_Stat_Speed_Interruption',
          isDebuff: true,
          irremovable: true,
        }),
        fxEffect('27', 'Invulnerability', { icon: 'IG_Buff_Invincible', desc: emptyDict() }),
        fxEffect('1', 'Burned', { icon: 'IG_Buff_Dot_Burn', isDebuff: true }),
        fxEffect('900', 'Zap', {
          desc: emptyDict(),
          isDebuff: true,
          origin: 'type',
          tooltips: [],
        }),
      ].map((e) => [e.id, e]),
    ),
    byTooltip: {},
    byLabel: {},
    byKey: {
      buff: { 'BT_STAT|ST_SPEED': '15', INCREASED_SPEED: '15', 'BT_STAT|ST_SPEED_IR': '1015' },
      debuff: { 'BT_STAT|ST_SPEED': '26', 'BT_STAT|ST_SPEED_IR': '1026', BT_DOT_BURN: '1' },
    },
    curated,
  }),
});

describe('effectsState — le catalogue des effets, sources injectées', () => {
  it('range comme l’admin : paires miroir, orphelins par nom, la création à sa place', () => {
    const { catalog } = effectsState(effectsDisk());
    expect(catalog.pairs.map((p) => [p.buff.id, p.debuff.id])).toEqual([
      ['15', '26'],
      ['1015', '1026'],
    ]);
    expect(catalog.orphanBuffs.map((e) => e.id)).toEqual(['27', 'UNCOUNTERABLE']);
    expect(catalog.orphanDebuffs.map((e) => e.id)).toEqual(['1', '900']);
  });

  it('une ligne : le nom fusionné, l’origine, la famille et son libellé, les clés des deux index', () => {
    const { catalog } = effectsState(effectsDisk());
    const speed = catalog.pairs[0].buff;
    expect(speed).toMatchObject({
      id: '15',
      name: 'Increased Speed',
      icon: 'IG_Buff_Stat_Speed',
      isDebuff: false,
      origin: 'tooltip',
      iconEditorial: false,
      irremovable: false,
      tag: 'statBoosts',
      family: 'Stat Boosts',
      overridden: true,
      hidden: false,
      noDesc: false,
      keys: ['BT_STAT|ST_SPEED', 'INCREASED_SPEED', 'HASTE'],
    });
    // L'extrait SANS la curation d'un côté, l'entrée du disque de l'autre.
    expect(speed.extracted?.name.en).toBe('Increased Speed');
    expect(speed.extracted?.tooltips).toEqual(['15', '2015']);
    expect(speed.curated).toEqual(EFFECT_CURATED['15']);
    // Sans curation : une entrée vide, pas de famille.
    expect(catalog.pairs[0].debuff).toMatchObject({
      curated: {},
      tag: null,
      family: null,
      overridden: false,
    });
  });

  it('une création n’a pas d’extrait ; un debuff prend le libellé de SON côté', () => {
    const { catalog } = effectsState(effectsDisk());
    const made = catalog.orphanBuffs.find((e) => e.id === 'UNCOUNTERABLE');
    expect(made).toMatchObject({
      name: 'Uncounterable',
      origin: 'curated',
      extracted: null,
      iconEditorial: true,
      keys: ['BT_SEAL_COUNTER', 'UNCOUNTERABLE'],
    });
    const burn = catalog.orphanDebuffs.find((e) => e.id === '1');
    expect(burn).toMatchObject({ tag: 'utility', family: 'Utility Debuffs', hidden: true });
    expect(made?.family).toBe('Utility');
  });

  it('compte les « sans description », curation comprise, et sert ce que la page ne recopie pas', () => {
    const state = effectsState(effectsDisk());
    // 900 n'a ni description extraite ni curée ; 27 n'en a que par le curé.
    expect(state.catalog.orphanDebuffs.find((e) => e.id === '900')?.noDesc).toBe(true);
    expect(state.catalog.orphanBuffs.find((e) => e.id === '27')?.noDesc).toBe(false);
    expect(state.counts).toEqual({
      total: 8,
      statuses: 6,
      mechanics: 1,
      creations: 1,
      curated: 4,
      noDesc: 1,
      hidden: 1,
    });
    expect(state.families.buff).toEqual([
      { value: 'statBoosts', label: 'Stat Boosts' },
      { value: 'supporting', label: 'Supporting' },
      { value: 'utility', label: 'Utility' },
      { value: 'unique', label: 'Unique Buffs' },
    ]);
    expect(state.families.debuff.map((f) => f.label)).toContain('Control Effects (CC)');
    expect(state.origins).toEqual({ tooltip: 'statut', type: 'mécanique', curated: 'création' });
    expect(state.langs).toEqual(LANGS);
    expect(state.sprite).toBe('images/ui/effect');
    // Les icônes déjà portées, une fois chacune, triées : les suggestions du champ.
    expect(state.icons).toEqual([
      'IG_Buff_Dot_Burn',
      'IG_Buff_Invincible',
      'IG_Buff_Seal_Counter',
      'IG_Buff_Stat_Speed',
      'IG_Buff_Stat_Speed_Interruption',
    ]);
  });

  it('les sources du jour se lisent : un catalogue non vide, chaque effet une fois', () => {
    const { catalog, counts } = effectsState();
    const ids = [
      ...catalog.pairs.flatMap((p) => [p.buff.id, p.debuff.id]),
      ...catalog.orphanBuffs.map((e) => e.id),
      ...catalog.orphanDebuffs.map((e) => e.id),
    ];
    expect(ids.length).toBeGreaterThan(100);
    expect(new Set(ids).size).toBe(ids.length);
    expect(counts.total).toBe(ids.length);
  });
});

describe('effectsSearch, effectNewId — la règle de l’admin, jouée au serveur', () => {
  it('rend, par effet qui répond, le champ qui a répondu', () => {
    // « tes » : le milieu de « Vitesse accrue » ne répond plus.
    expect(effectsSearch('tes', effectsDisk())).toEqual({ q: 'tes', matches: {} });
    expect(effectsSearch('spe', effectsDisk()).matches).toEqual({
      '15': { field: 'name.en', value: 'Increased Speed' },
      '26': { field: 'name.en', value: 'Reduced Speed' },
      '1015': { field: 'name.en', value: 'Increased Speed' },
      '1026': { field: 'name.en', value: 'Reduced Speed' },
    });
    expect(effectsSearch('BT_SP', effectsDisk()).matches?.['26']).toEqual({
      field: 'key',
      value: 'BT_STAT|ST_SPEED',
    });
    expect(effectsSearch('スピ', effectsDisk()).matches?.['15']).toEqual({
      field: 'name.jp',
      value: 'スピードUP',
    });
    // Le nom curé se cherche (accent replié), la clé curée aussi.
    expect(effectsSearch('hate', effectsDisk()).matches).toEqual({
      '15': { field: 'name.fr', value: 'Hâte' },
    });
    expect(effectsSearch('haste', effectsDisk()).matches).toEqual({
      '15': { field: 'key', value: 'HASTE' },
    });
    expect(effectsSearch('seal', effectsDisk()).matches).toEqual({
      UNCOUNTERABLE: { field: 'key', value: 'BT_SEAL_COUNTER' },
    });
  });

  it('une saisie vide, ou qui n’est pas un texte : `null`, tout le catalogue reste', () => {
    expect(effectsSearch('  ', effectsDisk())).toEqual({ q: '  ', matches: null });
    expect(effectsSearch(null, effectsDisk())).toEqual({ q: '', matches: null });
  });

  it('forge l’id d’une création comme l’admin, et dit s’il est pris', () => {
    expect(effectNewId(' fixed damage ', effectsDisk())).toEqual({
      id: 'FIXED_DAMAGE',
      exists: false,
    });
    // Pris par une création curée, ou par un effet extrait.
    expect(effectNewId('uncounterable', effectsDisk())).toEqual({
      id: 'UNCOUNTERABLE',
      exists: true,
    });
    expect(effectNewId('15', effectsDisk())).toEqual({ id: '15', exists: true });
    expect(effectNewId('   ', effectsDisk())).toEqual({ id: '', exists: false });
    expect(effectNewId(undefined, effectsDisk())).toEqual({ id: '', exists: false });
  });
});

describe('saveEffects — store et git injectés', () => {
  /** Le disque et les deux écritures, factices : elles notent leurs appels. */
  function deps(
    over: {
      curated?: Record<string, EffectCurated>;
      errors?: Record<string, string[]>;
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      upsert: [] as [string, EffectCurated][],
      git: [] as [string[], string][],
    };
    const fake: EffectsDeps = {
      ...effectsDisk(over.curated),
      upsert: async (id, curated) => {
        calls.upsert.push([id, curated]);
        return over.errors?.[id] ?? [];
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  const change = (
    id: string,
    curated: EffectCurated,
    over: Partial<Omit<EffectChange, 'id' | 'curated'>> = {},
  ): EffectChange => ({ id, curated, was: EFFECT_CURATED[id] ?? {}, ...over });

  it('un effet : le store de l’admin, UN commit du fichier curé, à son nom anglais', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects([change('26', { tag: 'statReduction', note: 'famille' })], fake);

    expect(out).toEqual({
      ok: true,
      log: ['Reduced Speed (26) : entrée curée écrite.', 'git : fait'],
      refused: [],
      stale: [],
      saved: ['26'],
      reasons: {},
    });
    expect(calls.upsert).toEqual([['26', { tag: 'statReduction', note: 'famille' }]]);
    expect(calls.git).toEqual([[['data/curated/effects.json'], 'chore(effects): Reduced Speed']]);
  });

  it('un lot : un appel au store par effet, UN commit « N effets »', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects(
      [
        change('26', { hidden: true }),
        change('15', { ...EFFECT_CURATED['15'], name: { en: 'Hasted' } }),
      ],
      fake,
    );
    expect(out).toMatchObject({ ok: true, saved: ['26', '15'], refused: [] });
    expect(calls.upsert.map(([id]) => id)).toEqual(['26', '15']);
    expect(calls.git).toEqual([[['data/curated/effects.json'], 'chore(effects): 2 effets']]);
    // Le commit et le journal portent le nom d'APRÈS l'enregistrement.
    expect(out.log).toContain('Hasted (15) : entrée curée écrite.');
  });

  it('ramène l’entrée à son contrat : blancs retirés, vides et champs inconnus absents', async () => {
    const { calls, fake } = deps();
    await saveEffects(
      [
        change('26', {
          name: { en: '  Slowed ', fr: '   ', xx: 'hors langues' },
          desc: {},
          icon: ' IG_Buff_Slow ',
          keys: [' SLOW ', '', 'SLOWED'],
          tag: ' ',
          hidden: false,
          note: '',
          intrus: 1,
        } as unknown as EffectCurated),
      ],
      fake,
    );
    expect(calls.upsert).toEqual([
      ['26', { name: { en: 'Slowed' }, icon: 'IG_Buff_Slow', keys: ['SLOW', 'SLOWED'] }],
    ]);
  });

  it('tout vider retire l’entrée curée d’un effet extrait', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects([change('15', {})], fake);
    expect(calls.upsert).toEqual([['15', {}]]);
    expect(out.log[0]).toBe('Increased Speed (15) : entrée curée retirée, l’extrait fait foi.');
    expect(calls.git[0][1]).toBe('chore(effects): Increased Speed');
  });

  it('le disque porte déjà l’entrée : ni store ni commit, et ce n’est pas un échec', async () => {
    const { calls, fake } = deps();
    // La même entrée, ses langues dans un autre ordre.
    const out = await saveEffects(
      [change('15', { tag: 'statBoosts', keys: ['HASTE'], name: { fr: 'Hâte' } })],
      fake,
    );
    expect(out).toMatchObject({
      ok: true,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
      saved: [],
      refused: [],
    });
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('le disque a changé depuis le chargement : refusé et `stale`, les autres partent', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects(
      [
        change('15', { tag: 'utility' }, { was: { tag: 'statBoosts' } }),
        change('26', { tag: 'cc' }),
      ],
      fake,
    );
    expect(out.ok).toBe(false);
    expect(out.saved).toEqual(['26']);
    expect(out.refused).toEqual(['15']);
    expect(out.stale).toEqual(['15']);
    expect(out.reasons).toEqual({
      '15': 'Increased Speed (15) : le disque a changé depuis le chargement.',
    });
    expect(calls.upsert.map(([id]) => id)).toEqual(['26']);
    expect(calls.git).toEqual([[['data/curated/effects.json'], 'chore(effects): Reduced Speed']]);
  });

  it('les refus du store sont rendus tels quels, sans commit', async () => {
    const { calls, fake } = deps({ errors: { '26': ['effectCurated[26].tag — attendu string'] } });
    const out = await saveEffects([change('26', { tag: 'cc' })], fake);
    expect(out).toEqual({
      ok: false,
      log: [
        'REFUSÉ — Reduced Speed (26) : effectCurated[26].tag — attendu string',
        'Rien à enregistrer.',
      ],
      refused: ['26'],
      stale: [],
      saved: [],
      reasons: { '26': 'Reduced Speed (26) : effectCurated[26].tag — attendu string' },
    });
    expect(calls.git).toEqual([]);
  });

  it('une création : un id nouveau, forgé comme l’admin, un nom anglais', async () => {
    const { calls, fake } = deps();
    const made = { name: { en: 'Fixed Damage' }, keys: ['FIXED_DAMAGE'], isDebuff: false };
    const out = await saveEffects([change('FIXED_DAMAGE', made, { create: true })], fake);
    expect(out).toMatchObject({ ok: true, saved: ['FIXED_DAMAGE'], refused: [] });
    expect(out.log[0]).toBe('Fixed Damage (FIXED_DAMAGE) : effet créé.');
    expect(calls.upsert).toEqual([['FIXED_DAMAGE', made]]);
    expect(calls.git[0][1]).toBe('chore(effects): Fixed Damage');
  });

  it('une création en doublon est refusée : l’id d’un effet extrait, ou d’une création', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects(
      [
        change('15', { name: { en: 'Mine' } }, { create: true, was: {} }),
        change('UNCOUNTERABLE', { name: { en: 'Mine' } }, { create: true, was: {} }),
      ],
      fake,
    );
    expect(out.ok).toBe(false);
    expect(out.refused).toEqual(['15', 'UNCOUNTERABLE']);
    expect(out.stale).toEqual([]);
    expect(out.reasons['15']).toBe('15 existe déjà : l’ouvrir pour l’éditer, pas le créer.');
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('une création sans nom anglais, ou sous un id que l’admin n’aurait pas forgé : refusée', async () => {
    const { calls, fake } = deps();
    const out = await saveEffects(
      [
        change('NO_NAME', { desc: { en: 'x' } }, { create: true }),
        change('bad id', { name: { en: 'Bad' } }, { create: true }),
        change('', { name: { en: 'Empty' } }, { create: true }),
        // Une création du disque ne se vide pas non plus.
        change('UNCOUNTERABLE', {}),
      ],
      fake,
    );
    expect(out.refused).toEqual(['NO_NAME', 'bad id', '', 'UNCOUNTERABLE']);
    expect(out.reasons).toEqual({
      NO_NAME: 'NO_NAME (NO_NAME) : une création porte au moins un nom anglais.',
      'bad id': 'id de création invalide : « bad id » (attendu BAD_ID).',
      '': 'id de création invalide : «  » (attendu un id).',
      UNCOUNTERABLE: 'Uncounterable (UNCOUNTERABLE) : une création porte au moins un nom anglais.',
    });
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('un effet inconnu sans `create`, un lot vide : rien ne s’écrit', async () => {
    const { calls, fake } = deps();
    const ghost = await saveEffects([change('GHOST', { name: { en: 'Ghost' } })], fake);
    expect(ghost).toMatchObject({ ok: false, refused: ['GHOST'] });
    expect(ghost.reasons.GHOST).toBe('effet inconnu : GHOST.');
    for (const none of [[], null as unknown as EffectChange[]])
      expect(await saveEffects(none, fake)).toMatchObject({
        ok: false,
        log: ['Aucune modification à enregistrer.'],
      });
    expect(calls).toEqual({ upsert: [], git: [] });
  });

  it('un commit qui échoue : l’échec est rendu, l’effet reste « enregistré » sur le disque', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué : hook'] } });
    const out = await saveEffects([change('26', { hidden: true })], fake);
    expect(out).toMatchObject({ ok: false, saved: ['26'], refused: [] });
    expect(out.log.at(-1)).toBe('git commit a échoué : hook');
  });
});

/**
 * Un petit catalogue servi pour l'onglet « Items » : une gemme du jeu, un
 * matériau sans description ni icône, une monnaie, un costume masqué, une
 * création bakée dont l'id est LITTÉRALEMENT encodé — et le curé qui va avec,
 * plus une création que le catalogue ne porte pas encore.
 */
const itemLang = (dict: Record<string, string>): LangDict => dict as LangDict;
const catalogEntry = (en: string, over: Partial<CatalogEntry> = {}): CatalogEntry => ({
  kind: 'item',
  name: { ...emptyDict(), en },
  desc: { ...emptyDict(), en: `${en}.` },
  icon: 'TI_Item',
  grade: 'normal',
  type: 'material',
  star: 0,
  ...over,
});
const ITEM_CATALOG: Record<string, CatalogEntry> = {
  '15001': catalogEntry('Stage 1 Attack Gem', { type: 'gem', star: 1, icon: 'TI_GEM_ATK_1' }),
  '20001': catalogEntry('Mystery Dust', { desc: undefined, icon: '', grade: 'rare' }),
  SYS_ASSET_GOLD: catalogEntry('Gold', { kind: 'goods', type: 'goods', icon: 'CM_TopMenu_Gold' }),
  COSTUME_1: catalogEntry('Shutendouji Rin', {
    kind: 'costume',
    type: 'costume',
    grade: 'rare',
    hidden: true,
  }),
  'Hero%20Piece': catalogEntry('Hero Piece', {
    kind: 'custom',
    type: 'custom',
    icon: 'CM_Piece_Frame',
  }),
};
const ITEM_CURATED: Record<string, ItemCurated> = {
  SYS_ASSET_GOLD: { icon: 'CM_TopMenu_Gold', note: 'icône du menu' },
  COSTUME_1: { hidden: true },
  'Hero%20Piece': {
    name: itemLang({ en: 'Hero Piece', fr: 'Fragment de Héros' }),
    icon: 'CM_Piece_Frame',
  },
  TI_Item_Stamina: { name: itemLang({ en: 'Stamina' }), icon: 'TI_Item_Stamina' },
};
const itemsDisk = (
  over: {
    catalog?: Record<string, CatalogEntry>;
    curated?: Record<string, ItemCurated>;
    sprites?: string[];
    hasSprites?: boolean;
    tables?: string[];
  } = {},
): ItemsDisk => ({
  catalog: () => over.catalog ?? ITEM_CATALOG,
  curated: () => over.curated ?? ITEM_CURATED,
  unusedIcons: () => over.sprites ?? ['TI_Class_Mage', 'TI_Item_New'],
  hasSprites: () => over.hasSprites ?? true,
  tables: () => over.tables ?? ['ItemTemplet', 'TextItem', 'TextSystem'],
});

describe('itemsState — le catalogue servi sous l’overlay du curé, lectures injectées', () => {
  it('les lignes : l’overlay de l’admin, la création pas encore bakée en queue', () => {
    const { items } = itemsState(itemsDisk());
    expect(items.map((r) => r.id)).toEqual([
      '15001',
      '20001',
      'SYS_ASSET_GOLD',
      'COSTUME_1',
      'Hero%20Piece',
      'TI_Item_Stamina',
    ]);
    const row = (id: string) => items.find((r) => r.id === id);

    expect(row('15001')).toEqual({
      id: '15001',
      name: 'Stage 1 Attack Gem',
      type: 'gem',
      kind: 'item',
      grade: 'normal',
      star: 1,
      icon: 'TI_GEM_ATK_1',
      hasDesc: true,
      hidden: false,
      overridden: false,
      base: {
        name: ITEM_CATALOG['15001'].name,
        desc: ITEM_CATALOG['15001'].desc,
        icon: 'TI_GEM_ATK_1',
      },
      curated: {},
    });
    // Ni description ni icône : ce que les filtres « sans … » liront.
    expect(row('20001')).toMatchObject({ hasDesc: false, icon: '', overridden: false });
    expect(row('COSTUME_1')).toMatchObject({ hidden: true, overridden: true });
    // L'id littéralement encodé, tel quel ; l'entrée curée est celle du disque.
    expect(row('Hero%20Piece')).toMatchObject({ name: 'Hero Piece', kind: 'custom' });
    expect(row('Hero%20Piece')?.curated).toBe(ITEM_CURATED['Hero%20Piece']);
    // Une création que le catalogue ne porte pas : pas de base, tout vient du curé.
    expect(row('TI_Item_Stamina')).toEqual({
      id: 'TI_Item_Stamina',
      name: 'Stamina',
      type: 'custom',
      kind: 'custom',
      grade: 'normal',
      star: 0,
      icon: 'TI_Item_Stamina',
      hasDesc: false,
      hidden: false,
      overridden: true,
      base: null,
      curated: ITEM_CURATED.TI_Item_Stamina,
    });
  });

  it('le curé prime sur le catalogue : nom, icône, masquage', () => {
    const { items } = itemsState(
      itemsDisk({
        curated: {
          '20001': {
            name: itemLang({ en: 'Dust' }),
            desc: itemLang({ en: 'Fine dust.' }),
            icon: 'TI_Dust',
            hidden: true,
          },
        },
      }),
    );
    expect(items.find((r) => r.id === '20001')).toMatchObject({
      name: 'Dust',
      icon: 'TI_Dust',
      hasDesc: true,
      hidden: true,
      overridden: true,
      // Le placeholder reste ce que le catalogue servi porte.
      base: { name: ITEM_CATALOG['20001'].name, icon: '' },
    });
  });

  it('les comptes de l’en-tête, les types présents, les langues du jeu, le dossier des icônes', () => {
    const s = itemsState(itemsDisk());
    expect(s.counts).toEqual({ items: 5, currencies: 1, noDesc: 2, unused: 2, curated: 4 });
    expect(s.types).toEqual(['costume', 'custom', 'gem', 'goods', 'material']);
    expect(s.langs).toEqual(['en', 'jp', 'kr', 'zh', 'fr', 'es']);
    expect(s.sprite).toBe('images/items');
    expect(s.unused).toEqual(['TI_Class_Mage', 'TI_Item_New']);
    expect(s.hasSprites).toBe(true);
  });

  it('`canBake` : les deux tables que le rebake relit sont là — sinon l’état se lit quand même', () => {
    expect(itemsState(itemsDisk()).canBake).toBe(true);
    for (const tables of [[], ['ItemTemplet'], ['TextSystem', 'TextItem']]) {
      const s = itemsState(itemsDisk({ tables }));
      expect(s.canBake, tables.join()).toBe(false);
      expect(s.items).toHaveLength(6);
      expect(s.noBake).toBe(NO_ITEM_BAKE);
    }
  });

  it('sans images du jeu : aucun sprite, et l’état le dit', () => {
    const s = itemsState(itemsDisk({ sprites: [], hasSprites: false }));
    expect(s.unused).toEqual([]);
    expect(s.hasSprites).toBe(false);
    expect(s.counts.unused).toBe(0);
  });

  it('relit le DISQUE à chaque appel : un rebake se voit sans relancer quick', () => {
    let catalog = ITEM_CATALOG;
    const disk = { ...itemsDisk(), catalog: () => catalog };
    expect(itemsState(disk).items.find((r) => r.id === '20001')?.name).toBe('Mystery Dust');
    catalog = { ...ITEM_CATALOG, '20001': catalogEntry('Stardust') };
    expect(itemsState(disk).items.find((r) => r.id === '20001')?.name).toBe('Stardust');
    // Et la lecture de la route est le fichier du dépôt, pas l'import statique.
    const real = ITEMS_DISK.catalog();
    expect(Object.keys(real).length).toBeGreaterThan(1000);
    expect(real['Hero%20Piece']?.kind).toBe('custom');
    expect(ITEMS_DISK.catalog()).not.toBe(real);
  });
});

describe('itemsSearch, resolveText — la règle d’Effets et les textes du jeu', () => {
  it('par début de mot, sur le nom anglais : `Hero` trouve `Hero%20Piece`, son id intact', () => {
    expect(itemsSearch('Hero', itemsDisk())).toEqual({
      q: 'Hero',
      matches: { 'Hero%20Piece': { field: 'name.en', value: 'Hero Piece' } },
    });
    expect(itemsSearch('pie', itemsDisk()).matches).toEqual({
      'Hero%20Piece': { field: 'name.en', value: 'Hero Piece' },
    });
    // Jamais par le milieu d'un mot.
    expect(itemsSearch('ero', itemsDisk()).matches).toEqual({});
  });

  it('par l’id, exact ou par ses mots — et les sprites à intégrer par leur nom', () => {
    expect(itemsSearch('15001', itemsDisk()).matches).toEqual({
      '15001': { field: 'id', value: '15001' },
    });
    expect(itemsSearch('sys_asset', itemsDisk()).matches).toEqual({
      SYS_ASSET_GOLD: { field: 'id', value: 'SYS_ASSET_GOLD' },
    });
    expect(itemsSearch('ti_class', itemsDisk()).matches).toEqual({
      TI_Class_Mage: { field: 'id', value: 'TI_Class_Mage' },
    });
    // Le nom effectif : le curé prime.
    expect(Object.keys(itemsSearch('stamina', itemsDisk()).matches ?? {})).toEqual([
      'TI_Item_Stamina',
    ]);
  });

  it('une saisie vide ne filtre rien', () => {
    expect(itemsSearch('  ', itemsDisk())).toEqual({ q: '  ', matches: null });
    expect(itemsSearch(null, itemsDisk())).toEqual({ q: '', matches: null });
  });

  it('`resolveText` : la clé sans blancs, le texte du résolveur, `null` sans clé', () => {
    const asked: string[] = [];
    const resolveKey = (key: string) => {
      asked.push(key);
      return key === 'SYS_STAMINA' ? itemLang({ en: 'Stamina', fr: 'Endurance' }) : null;
    };
    expect(resolveText(' SYS_STAMINA ', resolveKey)).toEqual({
      key: 'SYS_STAMINA',
      text: { en: 'Stamina', fr: 'Endurance' },
    });
    expect(resolveText('NOPE', resolveKey)).toEqual({ key: 'NOPE', text: null });
    expect(resolveText('  ', resolveKey)).toEqual({ key: '', text: null });
    expect(resolveText(null, resolveKey)).toEqual({ key: '', text: null });
    expect(asked).toEqual(['SYS_STAMINA', 'NOPE']);
  });
});

describe('saveItems — store, bake et git factices', () => {
  /** Le disque et les trois écritures, factices : elles notent leurs appels, dans l'ordre. */
  function deps(
    over: {
      curated?: Record<string, ItemCurated>;
      tables?: string[];
      errors?: Record<string, string[]>;
      bakeFails?: Record<string, string>;
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      order: [] as string[],
      upsert: [] as [string, ItemCurated][],
      bake: [] as string[],
      git: [] as [string[], string][],
    };
    const fake: ItemsDeps = {
      ...itemsDisk({ curated: over.curated, tables: over.tables }),
      upsert: async (id, curated) => {
        calls.order.push(`upsert ${id}`);
        calls.upsert.push([id, curated]);
        return over.errors?.[id] ?? [];
      },
      bake: async (id) => {
        calls.order.push(`bake ${id}`);
        calls.bake.push(id);
        if (over.bakeFails?.[id]) throw new Error(over.bakeFails[id]);
      },
      commitPaths: (paths, message) => {
        calls.order.push('git');
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  const change = (
    id: string,
    curated: ItemCurated,
    over: Partial<Omit<ItemChange, 'id' | 'curated'>> = {},
  ): ItemChange => ({ id, curated, was: ITEM_CURATED[id] ?? {}, ...over });
  const BOTH = ['data/curated/items.json', 'data/generated/items.json'];

  it('un item : le store PUIS le rebake, UN commit des DEUX fichiers, à son nom anglais', async () => {
    const { calls, fake } = deps();
    const out = await saveItems([change('20001', { desc: itemLang({ en: 'Dust.' }) })], fake);

    expect(out).toEqual({
      ok: true,
      log: ['Mystery Dust (20001) : entrée curée écrite, catalogue rebaké.', 'git : fait'],
      refused: [],
      stale: [],
      saved: ['20001'],
      reasons: {},
    });
    expect(calls.upsert).toEqual([['20001', { desc: { en: 'Dust.' } }]]);
    expect(calls.order).toEqual(['upsert 20001', 'bake 20001', 'git']);
    expect(calls.git).toEqual([[BOTH, 'chore(items): Mystery Dust']]);
  });

  it('un lot : store et rebake PAR item, UN commit « N items »', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [
        change('20001', { name: itemLang({ en: 'Dust' }) }),
        change('15001', { note: 'la première gemme' }),
      ],
      fake,
    );
    expect(out).toMatchObject({ ok: true, saved: ['20001', '15001'], refused: [] });
    expect(calls.order).toEqual([
      'upsert 20001',
      'bake 20001',
      'upsert 15001',
      'bake 15001',
      'git',
    ]);
    expect(calls.git).toEqual([[BOTH, 'chore(items): 2 items']]);
    // Le journal porte le nom d'APRÈS l'enregistrement.
    expect(out.log).toContain('Dust (20001) : entrée curée écrite, catalogue rebaké.');
  });

  it('sans tables du jeu : refusé AVANT toute écriture — pas de curé en avance sur le catalogue', async () => {
    for (const tables of [[], ['ItemTemplet'], ['TextSystem']]) {
      const { calls, fake } = deps({ tables });
      const out = await saveItems([change('20001', { note: 'x' })], fake);
      expect(out).toEqual({
        ok: false,
        log: [`Rien n’est écrit — ${NO_ITEM_BAKE}.`],
        refused: [],
        stale: [],
        saved: [],
        reasons: {},
      });
      expect(calls.order, tables.join()).toEqual([]);
    }
    expect(NO_ITEM_BAKE).toContain('tables du jeu absentes');
  });

  it('`stale` : le disque ne porte plus l’entrée que la page avait chargée, rien n’est écrit', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [change('SYS_ASSET_GOLD', { icon: 'TI_Gold' }, { was: { icon: 'CM_Old' } })],
      fake,
    );
    expect(out).toMatchObject({ ok: false, stale: ['SYS_ASSET_GOLD'], saved: [] });
    expect(out.refused).toEqual(['SYS_ASSET_GOLD']);
    expect(out.reasons.SYS_ASSET_GOLD).toBe(
      'Gold (SYS_ASSET_GOLD) : le disque a changé depuis le chargement.',
    );
    expect(calls.order).toEqual([]);
    // Un item sans entrée, que la page croyait curé : périmé aussi.
    const other = deps();
    expect(
      (await saveItems([change('15001', { note: 'x' }, { was: { hidden: true } })], other.fake))
        .stale,
    ).toEqual(['15001']);
  });

  it('compacte comme l’éditeur de l’admin : langues vides et blancs retirés, `hidden` seulement vrai', async () => {
    const { calls, fake } = deps();
    await saveItems(
      [
        change('20001', {
          name: { en: '  Dust ', fr: '   ', xx: 'hors langues' },
          desc: {},
          icon: ' TI_Dust ',
          hidden: false,
          note: '  à revoir ',
          intrus: 1,
        } as unknown as ItemCurated),
        change('15001', { hidden: true, note: '   ' }),
      ],
      fake,
    );
    expect(calls.upsert).toEqual([
      ['20001', { name: { en: 'Dust' }, icon: 'TI_Dust', note: 'à revoir' }],
      ['15001', { hidden: true }],
    ]);
  });

  it('une entrée vide supprime l’override — et une création sort alors du catalogue', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [
        change('SYS_ASSET_GOLD', { name: itemLang({ en: ' ' }), icon: '', note: '' }),
        change('Hero%20Piece', {}),
      ],
      fake,
    );
    expect(calls.upsert).toEqual([
      ['SYS_ASSET_GOLD', {}],
      ['Hero%20Piece', {}],
    ]);
    expect(calls.bake).toEqual(['SYS_ASSET_GOLD', 'Hero%20Piece']);
    expect(out.log.slice(0, 2)).toEqual([
      'Gold (SYS_ASSET_GOLD) : entrée curée retirée, le jeu fait foi.',
      'Hero Piece (Hero%20Piece) : entrée curée retirée — une création, elle sort du catalogue.',
    ]);
  });

  it('`Hero%20Piece` passe TEL QUEL au store et au rebake : ni décodé, ni ré-encodé', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [change('Hero%20Piece', { ...ITEM_CURATED['Hero%20Piece'], note: 'fragments' })],
      fake,
    );
    expect(out).toMatchObject({ ok: true, saved: ['Hero%20Piece'] });
    expect(calls.upsert[0][0]).toBe('Hero%20Piece');
    expect(calls.bake).toEqual(['Hero%20Piece']);
    expect(calls.git).toEqual([[BOTH, 'chore(items): Hero Piece']]);
  });

  it('une création : un id nouveau, un nom anglais — l’item est créé', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [
        change(
          'TI_Item_New',
          { name: itemLang({ en: 'New Thing' }), icon: 'TI_Item_New' },
          { create: true },
        ),
      ],
      fake,
    );
    expect(out).toMatchObject({ ok: true, saved: ['TI_Item_New'], refused: [] });
    expect(out.log[0]).toBe('New Thing (TI_Item_New) : item créé, catalogue rebaké.');
    expect(calls.order).toEqual(['upsert TI_Item_New', 'bake TI_Item_New', 'git']);
    expect(calls.git).toEqual([[BOTH, 'chore(items): New Thing']]);
  });

  it('une création sans nom anglais est refusée, rien n’est écrit', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [
        change(
          'TI_Item_New',
          { name: itemLang({ fr: 'Chose' }), icon: 'TI_Item_New' },
          { create: true },
        ),
      ],
      fake,
    );
    expect(out).toMatchObject({ ok: false, refused: ['TI_Item_New'], saved: [] });
    expect(out.reasons.TI_Item_New).toBe(
      'TI_Item_New (TI_Item_New) : une création porte au moins un nom anglais.',
    );
    expect(calls.order).toEqual([]);
    // Et une création que le catalogue ne porte pas encore ne se vide pas non plus.
    const live = deps();
    const emptied = await saveItems([change('TI_Item_Stamina', {})], live.fake);
    expect(emptied.reasons.TI_Item_Stamina).toMatch(/une création porte au moins un nom anglais/);
    expect(live.calls.order).toEqual([]);
  });

  it('l’id d’une création : ni espace, ni %, ni /, ni vide', async () => {
    for (const id of ['My Item', 'A%20B', 'a/b', '', 'tab\tbed']) {
      const { calls, fake } = deps();
      const out = await saveItems(
        [change(id, { name: itemLang({ en: 'X' }) }, { create: true })],
        fake,
      );
      expect(out.reasons[id], id).toBe(
        `id de création invalide : « ${id} » (ni espace, ni %, ni /).`,
      );
      expect(out.ok).toBe(false);
      expect(calls.order, id).toEqual([]);
    }
  });

  it('une création sur un id qui existe — au catalogue ou au curé — est refusée', async () => {
    for (const id of ['15001', 'Hero%20Piece', 'TI_Item_Stamina']) {
      const { calls, fake } = deps();
      const out = await saveItems(
        [change(id, { name: itemLang({ en: 'X' }) }, { create: true, was: {} })],
        fake,
      );
      expect(out.reasons[id], id).toBe(`${id} existe déjà : l’ouvrir pour l’éditer, pas le créer.`);
      expect(calls.order, id).toEqual([]);
    }
  });

  it('un id inconnu, hors création, est refusé', async () => {
    const { calls, fake } = deps();
    const out = await saveItems([change('99999', { note: 'x' })], fake);
    expect(out.reasons['99999']).toBe('item inconnu : 99999.');
    expect(calls.order).toEqual([]);
  });

  it('les refus du store sont rendus tels quels : ni rebake, ni commit', async () => {
    const { calls, fake } = deps({
      errors: { '20001': ['itemCurated[20001].icon — attendu string'] },
    });
    const out = await saveItems([change('20001', { icon: 'TI_Dust' })], fake);
    expect(out).toMatchObject({ ok: false, refused: ['20001'], saved: [] });
    expect(out.reasons['20001']).toBe(
      'Mystery Dust (20001) : itemCurated[20001].icon — attendu string',
    );
    expect(calls.order).toEqual(['upsert 20001']);
    expect(out.log.at(-1)).toBe('Rien à enregistrer.');
  });

  it('un item refusé n’arrête pas le lot : les autres partent, le résultat est en échec', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [
        change('99999', { note: 'x' }),
        change('20001', { note: 'gardé' }),
        change('SYS_ASSET_GOLD', { icon: 'X' }, { was: {} }),
      ],
      fake,
    );
    expect(out).toMatchObject({
      ok: false,
      saved: ['20001'],
      refused: ['99999', 'SYS_ASSET_GOLD'],
      stale: ['SYS_ASSET_GOLD'],
    });
    expect(calls.order).toEqual(['upsert 20001', 'bake 20001', 'git']);
    expect(calls.git).toEqual([[BOTH, 'chore(items): Mystery Dust']]);
  });

  it('un rebake qui lève malgré les tables : l’item est refusé avec sa raison, le curé écrit est committé', async () => {
    const { calls, fake } = deps({ bakeFails: { '20001': 'ItemTemplet illisible' } });
    const out = await saveItems(
      [change('20001', { note: 'x' }), change('15001', { note: 'y' })],
      fake,
    );
    expect(out).toMatchObject({ ok: false, saved: ['15001'], refused: ['20001'], stale: [] });
    expect(out.reasons['20001']).toBe(
      'Mystery Dust (20001) : curé enregistré, mais rebake de items.json échoué : ItemTemplet illisible',
    );
    // Le fichier curé est modifié : il ne reste pas derrière, hors commit.
    expect(calls.order).toEqual([
      'upsert 20001',
      'bake 20001',
      'upsert 15001',
      'bake 15001',
      'git',
    ]);
    expect(calls.git).toEqual([[BOTH, 'chore(items): 2 items']]);
  });

  it('rien à écrire : le disque porte déjà ces valeurs, ni store ni commit', async () => {
    const { calls, fake } = deps();
    const out = await saveItems(
      [change('SYS_ASSET_GOLD', { icon: ' CM_TopMenu_Gold ', note: 'icône du menu' })],
      fake,
    );
    expect(out).toEqual({
      ok: true,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
      refused: [],
      stale: [],
      saved: [],
      reasons: {},
    });
    expect(calls.order).toEqual([]);
    expect((await saveItems([], fake)).log).toEqual(['Aucune modification à enregistrer.']);
  });

  it('un commit qui échoue rend le lot en échec, son journal joint', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué : verrou'] } });
    const out = await saveItems([change('20001', { note: 'x' })], fake);
    expect(out.ok).toBe(false);
    expect(out.saved).toEqual(['20001']);
    expect(out.log.at(-1)).toBe('git commit a échoué : verrou');
  });
});

describe('comicLangOf — la langue que dit le nom', () => {
  it('lit les trois suffixes, en capitales comme en minuscules', () => {
    expect(comicLangOf('outerplane_comic08_EN.png')).toBe('EN');
    expect(comicLangOf('outerplane_comic08_JP.png')).toBe('JP');
    expect(comicLangOf('outerplane_comic08_KR.png')).toBe('KR');
    expect(comicLangOf('outerplane_comic04_en.jpg')).toBe('EN');
    expect(comicLangOf('outerplane_comic04_jp.png')).toBe('JP');
    expect(comicLangOf('outerplane_comic04_kr.webp')).toBe('KR');
  });

  it('rend `null` sans suffixe, ou quand il n’est pas juste avant l’extension', () => {
    expect(comicLangOf('comic01.jpg')).toBeNull();
    expect(comicLangOf('20260710_121053.jpg')).toBeNull();
    expect(comicLangOf('yami_EN_.png')).toBeNull();
    expect(comicLangOf('comic_EN_final.png')).toBeNull();
    expect(comicLangOf('comicEN.png')).toBeNull();
    expect(comicLangOf('comic_FR.png')).toBeNull();
  });
});

describe('groupComics — une ligne par BD, une case par langue', () => {
  it('trois fichiers d’une BD : une ligne à trois cases', () => {
    const [en, jp, kr] = ['c08_EN.png', 'c08_JP.png', 'c08_kr.png'].map(page);

    expect(groupComics([kr, en, jp])).toEqual([{ stem: 'c08', slots: { EN: en, JP: jp, KR: kr } }]);
  });

  it('deux BD mélangées : deux lignes, dans l’ordre d’arrivée', () => {
    const [a, b, c, d, e] = ['c08_EN.png', 'c07_JP.png', 'c08_KR.png', 'c07_EN.png', 'c08_JP.png'];

    expect(groupComics([a, b, c, d, e].map(page))).toEqual([
      { stem: 'c08', slots: { EN: page(a), KR: page(c), JP: page(e) } },
      { stem: 'c07', slots: { JP: page(b), EN: page(d) } },
    ]);
  });

  it('un fichier sans suffixe reste seul, dans la langue par défaut', () => {
    const files = ['c08_EN.png', 'c08.jpg', 'comic01.jpg'].map(page);

    expect(groupComics(files, 'JP')).toEqual([
      { stem: 'c08', slots: { EN: files[0], JP: files[1] } },
      { stem: 'comic01', slots: { JP: files[2] } },
    ]);
    expect(groupComics([page('comic01.jpg')])).toEqual([
      { stem: 'comic01', slots: { EN: page('comic01.jpg') } },
    ]);
  });

  it('une langue donnée à la main passe avant celle du nom', () => {
    const fixed = { ...page('c08_EN.png'), lang: 'KR' as const };

    expect(groupComics([fixed])).toEqual([{ stem: 'c08', slots: { KR: fixed } }]);
  });

  it('deux planches pour la même case : la seconde ouvre une ligne, rien n’est écrasé', () => {
    const [png, jpg] = ['c08_EN.png', 'c08_EN.jpg'].map(page);

    expect(groupComics([png, jpg])).toEqual([
      { stem: 'c08', slots: { EN: png } },
      { stem: 'c08', slots: { EN: jpg } },
    ]);
  });
});

describe('addComics — écritures injectées', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** Un pool temporaire, et la chaîne factice : elle note ses appels, rien d'autre. */
  function deps(over: Partial<ComicsDeps> = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'quick-comics-'));
    dirs.push(dir);
    const calls = { chain: [] as string[], git: [] as [string[], string][] };
    const fake: ComicsDeps = {
      dir,
      behind: async () => null,
      collect: async () => {
        calls.chain.push('collect');
        return { made: 4, skipped: 0 };
      },
      pushEditorial: async () => void calls.chain.push('editorial'),
      pushAssets: async (only) => {
        expect(only).toBe('images/4-comics/');
        calls.chain.push('assets');
        return { ok: true, error: '' };
      },
      syncSeed: () => {
        calls.chain.push('seed');
        return 'mis à jour';
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return { ok: true, log: ['git : fait'] };
      },
      ...over,
    };
    return { dir, calls, fake };
  }

  it('deux langues : chaque fichier dans SON dossier, la chaîne UNE fois, UN commit', async () => {
    const { dir, calls, fake } = deps();
    const out = await addComics(
      [
        {
          lang: 'EN',
          files: [page('outerplane_comic08_EN.png'), page('outerplane_comic07_EN.png')],
        },
        { lang: 'KR', files: [page('outerplane_comic08_KR.png')] },
      ],
      undefined,
      fake,
    );

    expect(out.ok).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(['EN', 'KR']);
    expect(readdirSync(join(dir, 'EN')).sort()).toEqual([
      'outerplane_comic07_EN.png',
      'outerplane_comic08_EN.png',
    ]);
    expect(readdirSync(join(dir, 'KR'))).toEqual(['outerplane_comic08_KR.png']);
    // Le contenu est celui envoyé, décodé.
    expect(readFileSync(join(dir, 'KR', 'outerplane_comic08_KR.png'), 'utf8')).toBe(
      'outerplane_comic08_KR.png',
    );
    expect(calls.chain).toEqual(['collect', 'editorial', 'assets', 'seed']);
    expect(calls.git).toEqual([
      [
        [
          'data/generated/comics.json',
          'datagen/assets/pushed.json',
          'datagen/assets/pushed-version.json',
        ],
        'chore(assets): 4-comics comic08, comic07 (EN, KR)',
      ],
    ]);
    expect(out.log).toEqual([
      'déposé : EN/outerplane_comic08_EN.png',
      'déposé : EN/outerplane_comic07_EN.png',
      'déposé : KR/outerplane_comic08_KR.png',
      'conversion webp : 4 produites, 0 déjà à jour.',
      'originaux sauvegardés sur R2 (editorial:push).',
      'poussé sur R2 — la galerie lit le manifeste à la requête.',
      'repli committé : mis à jour.',
      'git : fait',
    ]);
  });

  it('le message nomme les BD sans suffixe, les langues dans leur ordre, et abrège au-delà de trois', async () => {
    const { calls, fake } = deps();
    await addComics(
      [
        { lang: 'KR', files: ['a_KR.png', 'b.png'].map(page) },
        { lang: 'JP', files: ['a_jp.png', 'c_JP.png', 'd_JP.png', 'e_JP.png'].map(page) },
      ],
      undefined,
      fake,
    );

    expect(calls.git[0][1]).toBe('chore(assets): 4-comics a, b, c et 2 autres (JP, KR)');
  });

  it('nom refusé : AUCUN fichier écrit, pas même ceux d’avant, ni chaîne ni commit', async () => {
    const { dir, calls, fake } = deps();
    const out = await addComics(
      [
        { lang: 'EN', files: [page('ok_EN.png')] },
        { lang: 'JP', files: [page('ok_JP.png'), page('유마님_JP.png')] },
      ],
      undefined,
      fake,
    );

    expect(out).toEqual({ ok: false, log: ['Nom de fichier refusé : 유마님_JP.png'] });
    expect(readdirSync(dir)).toEqual([]);
    expect(calls).toEqual({ chain: [], git: [] });
  });

  it('langue inconnue, envoi vide : rien n’est écrit', async () => {
    const { dir, calls, fake } = deps();
    const unknown = await addComics(
      [
        { lang: 'EN', files: [page('ok_EN.png')] },
        { lang: 'FR' as 'EN', files: [page('ok_FR.png')] },
      ],
      undefined,
      fake,
    );
    const empty = await addComics([{ lang: 'EN', files: [] }], undefined, fake);

    expect(unknown).toEqual({ ok: false, log: ['Langue inconnue : FR'] });
    expect(empty).toEqual({ ok: false, log: ['Aucun fichier.'] });
    expect(readdirSync(dir)).toEqual([]);
    expect(calls).toEqual({ chain: [], git: [] });
  });

  it('un nom à chemin est ramené à son basename, dans le dossier de sa langue', async () => {
    const { dir, fake } = deps();
    await addComics([{ lang: 'JP', files: [page('../../evil_JP.png')] }], undefined, fake);

    expect(readdirSync(join(dir, 'JP'))).toEqual(['evil_JP.png']);
    expect(existsSync(join(dir, '..', 'evil_JP.png'))).toBe(false);
  });

  it('poste en retard : rien n’est déposé ni envoyé', async () => {
    const { dir, calls, fake } = deps({ behind: async () => 'la branche main a du retard' });
    const out = await addComics([{ lang: 'EN', files: [page('a_EN.png')] }], undefined, fake);

    expect(out).toMatchObject({
      ok: false,
      log: ['la branche main a du retard', expect.any(String)],
    });
    expect(readdirSync(dir)).toEqual([]);
    expect(calls).toEqual({ chain: [], git: [] });
  });

  it('push R2 en échec : les originaux sont déposés, mais ni repli ni commit', async () => {
    const { calls, fake } = deps({ pushAssets: async () => ({ ok: false, error: 'R2 muet' }) });
    const out = await addComics([{ lang: 'EN', files: [page('a_EN.png')] }], undefined, fake);

    expect(out.ok).toBe(false);
    expect(out.log.at(-1)).toBe('assets:push a échoué : R2 muet');
    expect(calls).toEqual({ chain: ['collect', 'editorial'], git: [] });
  });
});

describe('monstersRoster, monsterSheetState, saveMonsterKit — l’onglet « Monstres », tout injecté', () => {
  // Un VRAI kit, lu du committé (la suite tourne sans les tables du jeu) : le
  // premier boss dont deux cartes au moins portent des chips — de quoi en
  // déplacer une. Son id est dérivé, jamais écrit ici ; le reste est factice.
  const SKILLS = committedMonsterSkills();
  const none: MonsterKitSections = { chipOwner: {}, chipHide: {}, chipAdd: {} };
  /** Ce qu'une page a chargé d'un kit que le disque ne cure pas : son `was`. */
  const empty = pickMonsterKit(none, []);
  const REAL = Object.values(committedMonsters()).find((m) => {
    if (m.type !== 'boss' || !m.name.en) return false;
    const { cards } = monsterKitCards(m, SKILLS, none);
    const [from, to] = cards.filter((c) => c.chips.length);
    return Boolean(to) && !to.chips.includes(from.chips[0]);
  })!;
  const named = (id: string, en: string, over: Partial<Monster> = {}): Monster => ({
    ...REAL,
    id,
    name: { ...REAL.name, en },
    spawns: [],
    ...over,
  });
  const BOSS = named(REAL.id, 'Mega Boss');
  // Son jumeau : les mêmes skills, sous un autre id.
  const TWIN = named('twin', 'Twin Boss');
  // Un monstre du site, sans guide ; et un autre, ni l'un ni l'autre.
  const MOB = named('mob', 'Aaa Mob', {
    type: 'monster',
    skills: [],
    spawns: [{ dungeon: 'd1' }] as Monster['spawns'],
  });
  const LONE = named('lone', 'Zed Lone', { skills: [] });

  const KIT = monsterKitCards(BOSS, SKILLS, none);
  const KIT_IDS = KIT.cards.map((c) => c.id);
  /** Deux cartes qui portent des chips, et la première chip de la première. */
  const [FROM, TO] = KIT.cards.filter((c) => c.chips.length);
  const CHIP = KIT.chips.find((c) => c.buff === FROM.chips[0])!;
  const OTHER = KIT.chips.find((c) => c.buff === TO.chips[0])!;

  const GUIDE: GuideRef = { category: 'joint-challenge', slug: 'mega', title: 'Mega Boss Guide' };
  const GUIDE2: GuideRef = { category: 'adventure', slug: 'S1-1-1', title: 'S1 : Mega Boss' };
  const CATALOG: Record<string, EffectOption> = {
    '48': { id: '48', name: 'Stunned', icon: 'IG_Buff_Stun', isDebuff: true },
    '7': { id: '7', name: 'Increased Attack', icon: 'IG_Buff_Atk', isDebuff: false },
  };
  const PATH = 'data/curated/monster-skills.json';
  const row = (
    m: Monster,
    guides: GuideRef[],
    place = '',
    modes: string[] = [],
    zones: string[] = [],
    otherModes = false,
  ) => ({
    id: m.id,
    name: m.name.en,
    type: m.type,
    icon: img.monster(m.icon),
    place,
    modes,
    otherModes,
    zones,
    guides,
  });
  /** Un donjon PEUPLÉ : seul celui-là fait un mode de jeu. */
  const dungeon = (mode: string, en: string, over: Partial<DungeonRef> = {}) =>
    ({ mode, name: { en }, monsters: [{ id: 'mob' }], ...over }) as DungeonRef;

  /** Les lectures et les deux écritures, factices : elles notent leurs appels. */
  function deps(
    over: {
      sections?: MonsterKitSections;
      siteError?: string;
      errors?: string[];
      git?: Outcome;
    } = {},
  ) {
    const calls = {
      apply: [] as KitCurationPatch[],
      git: [] as [string[], string][],
      guideIds: 0,
      siteIds: 0,
    };
    const state = { stamp: 's1', sections: over.sections ?? none };
    const fake: MonstersDeps = {
      monsters: () => ({ [BOSS.id]: BOSS, twin: TWIN, mob: MOB, lone: LONE }),
      skills: () => SKILLS,
      sections: () => state.sections,
      catalog: () => CATALOG,
      guideIds: () => {
        calls.guideIds++;
        return new Map([
          [BOSS.id, [GUIDE, GUIDE2]],
          ['twin', [GUIDE]],
          ['hors-committe', [GUIDE]],
        ]);
      },
      siteIds: () => {
        calls.siteIds++;
        if (over.siteError) throw new Error(over.siteError);
        return new Set([BOSS.id, 'mob', 'hors-committe']);
      },
      dungeons: () => ({ d1: dungeon('mode_inconnu', 'Stage 1') }),
      stamp: () => state.stamp,
      applyKit: async (patch) => {
        calls.apply.push(patch);
        return over.errors ?? [];
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake, state };
  }

  it('le kit de travail : deux cartes à chips, la chip de l’une absente de l’autre', () => {
    expect(TO.chips).not.toContain(CHIP.buff);
    expect(CHIP.defaultCards).toEqual([FROM.id]);
  });

  it('roster : les monstres des GUIDES d’abord, avec leurs guides, puis ceux du site — chaque groupe par nom', () => {
    const { fake } = deps();
    expect(monstersRoster(fake)).toEqual({
      roster: [
        row(BOSS, [GUIDE, GUIDE2]),
        row(TWIN, [GUIDE]),
        // Du site, sans guide : après les guides, quel que soit son nom. Son
        // `place` : le titre de son mode de jeu (sans titre du jeu, le groupe
        // porte son slug) ; le stage est dans `zones`.
        row(MOB, [], 'mode_inconnu', ['mode-inconnu'], ['Stage 1']),
      ],
      // `site` compte les deux ; un id que le committé n'a pas n'a pas de ligne.
      counts: { guides: 2, site: 3 },
      modeGroups: [{ key: 'mode-inconnu', label: 'mode_inconnu', count: 1 }],
    });
  });

  it('roster : `modes` — les modes de jeu de chaque monstre par ses spawns — et `modeGroups`, dans l’ordre du damage calc, avec leur compte', () => {
    const { fake } = deps();
    const at = (...ids: string[]) => ids.map((id) => ({ dungeon: id })) as Monster['spawns'];
    const out = monstersRoster({
      ...fake,
      monsters: () => ({
        [BOSS.id]: { ...BOSS, spawns: at('jc', 'hard', 'gate') },
        twin: { ...TWIN, spawns: at('t2', 't1', 'old') },
        mob: MOB,
      }),
      dungeons: () => ({
        t1: dungeon('tower', '1F'),
        t2: dungeon('tower_hard', '2F'),
        // Écartés de la liste, comme au damage calc : les skirmish, un donjon retiré.
        gate: dungeon('monad_battle_1', 'Gate'),
        old: dungeon('world_boss', 'Old', { retired: true }),
        chase: dungeon('irregular_chase', 'Chase'),
        jc: dungeon('event_boss', 'Defeat'),
        hard: dungeon('normal_hard', 'Stage 2'),
        d1: dungeon('mode_inconnu', 'Stage 1'),
      }),
    });
    // Story en tête, puis l'ordre des donjons ; les deux tours n'en font qu'une ;
    // un mode que le roster n'affronte pas est là, à zéro.
    expect(out.modeGroups).toEqual([
      { key: 'story', label: 'Story', count: 1 },
      { key: 'skyward-tower', label: 'Skyward Tower', count: 1 },
      { key: 'pursuit-operation', label: 'Pursuit Operation', count: 0 },
      { key: 'joint-challenge', label: 'Joint Challenge', count: 1 },
      { key: 'mode-inconnu', label: 'mode_inconnu', count: 1 },
    ]);
    // Les clés d'un monstre : dans l'ordre des groupes, sans les modes écartés ;
    // ses zones, les deux premières.
    expect(out.roster.map((r) => [r.id, r.modes, r.zones])).toEqual([
      [BOSS.id, ['story', 'joint-challenge'], ['Defeat', 'Stage 2']],
      ['twin', ['skyward-tower'], ['2F', '1F']],
      ['mob', ['mode-inconnu'], ['Stage 1']],
    ]);
    // `place` : les titres de ces groupes, pas ceux des slugs — les deux tours
    // n'en font qu'un ; le skirmish et le donjon retiré, qu'aucun groupe ne
    // range, ferment la ligne sous « Autres » (`modeLabelsOf`, comme l'admin).
    expect(out.roster.map((r) => r.place)).toEqual([
      'Story · Joint Challenge +1',
      'Skyward Tower · Autres',
      'mode_inconnu',
    ]);
  });

  it('roster : `place` nomme deux modes de jeu au plus, puis « +n » ; un mode hors groupes, « Autres » ; sans spawn, rien', () => {
    const { fake } = deps();
    const at = (...ids: string[]) => ids.map((id) => ({ dungeon: id })) as Monster['spawns'];
    const out = monstersRoster({
      ...fake,
      monsters: () => ({
        [BOSS.id]: { ...BOSS, spawns: at('chase', 't1', 'jc', 'hard') },
        twin: { ...TWIN, spawns: at('jc', 't1', 'hard') },
        mob: { ...MOB, spawns: at('gate') },
        'hors-committe': named('hors-committe', 'Zzz Add'),
      }),
      dungeons: () => ({
        t1: dungeon('tower', '1F'),
        gate: dungeon('monad_battle_1', 'Gate'),
        chase: dungeon('irregular_chase', 'Chase'),
        jc: dungeon('event_boss', 'Defeat'),
        hard: dungeon('normal_hard', 'Stage 2'),
      }),
    });
    expect(out.roster.map((r) => [r.id, r.place, r.modes.length])).toEqual([
      [BOSS.id, 'Story · Skyward Tower +2', 4],
      ['twin', 'Story · Skyward Tower +1', 3],
      // Aucun spawn : ni mode ni « Autres ».
      ['hors-committe', '', 0],
      // Le seul skirmish (`monad_battle_1`), que la liste écarte : pas de clé
      // de mode, mais « Autres » — le mot du select de l'Extraction et de l'admin.
      ['mob', 'Autres', 0],
    ]);
    expect(out.roster[3].zones).toEqual(['Gate']);
    // `otherModes` sépare les deux lignes sans clé de mode : le skirmish va sous
    // « Autres » dans le picker, le monstre sans spawn sous « sans mode ».
    expect(out.roster.map((r) => [r.id, r.otherModes])).toEqual([
      [BOSS.id, false],
      ['twin', false],
      ['hors-committe', false],
      ['mob', true],
    ]);
  });

  it('roster : gardé tant que rien ne bouge (`stamp`), recalculé ensuite', () => {
    const { calls, fake, state } = deps();
    const first = monstersRoster(fake);
    expect(monstersRoster(fake).roster).toBe(first.roster);
    expect(calls).toMatchObject({ guideIds: 1, siteIds: 1 });
    state.stamp = 's2';
    expect(monstersRoster(fake).roster).not.toBe(first.roster);
    expect(calls).toMatchObject({ guideIds: 2, siteIds: 2 });
  });

  it('roster sans tables du jeu : les monstres des guides sont servis, la raison dite — et rien n’est gardé', () => {
    const { calls, fake } = deps({ siteError: 'table MonsterTemplet introuvable' });
    const out = monstersRoster(fake);
    expect(out.roster.map((r) => r.id)).toEqual([BOSS.id, 'twin']);
    expect(out.counts).toEqual({ guides: 2, site: 2 });
    expect(out.siteError).toBe('table MonsterTemplet introuvable');
    monstersRoster(fake);
    expect(calls.siteIds).toBe(2);
  });

  it('état : la ligne et ses guides, les cartes à l’adresse de leur icône, les chips, le catalogue', () => {
    const { fake } = deps();
    const state = monsterSheetState(BOSS.id, fake);
    if ('error' in state) throw new Error(state.error);
    expect(state.monster).toEqual(row(BOSS, [GUIDE, GUIDE2]));
    expect(state.kit.cards.map((c) => c.id)).toEqual(KIT_IDS);
    // Le sprite du skill est devenu l'adresse de son icône sur le site.
    for (const [i, card] of state.kit.cards.entries()) {
      expect(card).not.toHaveProperty('icon');
      expect(card.iconSrc).toBe(KIT.cards[i].icon ? img.skill(KIT.cards[i].icon!) : undefined);
      expect(card.chips).toEqual(KIT.cards[i].chips);
    }
    expect(state.kit.chips).toEqual(KIT.chips);
    expect(state.disk).toEqual(none);
    expect(state.catalog).toBe(CATALOG);
    // Le dossier des icônes d'effets n'est plus servi : `effectTile` le porte.
    expect(state).not.toHaveProperty('sprite');
    expect(state.guideBase).toBe(`${process.env.DEV_SITE_BASE || DEV_SITE_BASE_DEFAULT}/en/guides`);
  });

  it('état : `shared` — les skills que d’autres monstres portent, leur nombre et leurs noms', () => {
    const { fake } = deps();
    const state = monsterSheetState(BOSS.id, fake);
    if ('error' in state) throw new Error(state.error);
    // Le jumeau porte tout le kit : chaque carte est partagée par deux monstres.
    expect(state.shared).toEqual(
      Object.fromEntries(
        KIT_IDS.map((id) => [id, { count: 2, names: ['Mega Boss', 'Twin Boss'] }]),
      ),
    );
    // Un monstre seul sur ses skills : rien de partagé.
    const alone = monsterSheetState('mob', fake);
    expect('error' in alone ? null : alone.shared).toEqual({});
  });

  it('état : `disk` — le curé restreint à CE kit, celui d’un autre kit écarté', () => {
    const { fake } = deps({
      sections: {
        chipOwner: { [CHIP.buff]: ['skill-d-un-jumeau', TO.id], ailleurs: 'zz' },
        chipHide: { [FROM.id]: ['ref-heritee'], zz: ['x'] },
        chipAdd: { [TO.id]: ['48'], zz: ['7'] },
      },
    });
    const state = monsterSheetState(BOSS.id, fake);
    if ('error' in state) throw new Error(state.error);
    expect(state.disk).toEqual({
      chipOwner: { [CHIP.buff]: TO.id },
      chipHide: { [FROM.id]: ['ref-heritee'] },
      chipAdd: { [TO.id]: ['48'] },
    });
    // Et les cartes le montrent : la chip est sur sa carte cible.
    expect(state.kit.cards.find((c) => c.id === TO.id)?.chips).toContain(CHIP.buff);
    expect(state.kit.cards.find((c) => c.id === TO.id)?.added).toEqual(['48']);
  });

  it('état : un monstre hors des guides et du site se lit quand même ; un inconnu est dit', () => {
    const { fake } = deps();
    const state = monsterSheetState('lone', fake);
    expect('error' in state ? null : state.monster).toEqual(row(LONE, []));
    expect(monsterSheetState('nope', fake)).toEqual({ error: 'monstre inconnu : nope' });
  });

  it('enregistrer : une chip déplacée, une masquée, un effet ajouté — le store, `kitSkillIds` COMPLET, UN commit au nom du monstre', async () => {
    const { calls, fake } = deps();
    const changes = {
      chipOwner: { [CHIP.buff]: TO.id },
      chipHide: { [TO.id]: [OTHER.buff] },
      chipAdd: { [FROM.id]: [' 48 ', '48'] },
    };
    const out = await saveMonsterKit(BOSS.id, changes, empty, fake);

    expect(out).toEqual({
      ok: true,
      log: [
        `« ${CHIP.name} » : déplacée sur « ${TO.name} »`,
        `chips de « ${FROM.name} » : 0 masquée, 1 ajoutée`,
        `chips de « ${TO.name} » : 1 masquée, 0 ajoutée`,
        'git : fait',
      ],
      written: true,
      stale: false,
      refused: [],
    });
    expect(calls.apply).toEqual([
      {
        kitSkillIds: KIT_IDS,
        chipOwner: { [CHIP.buff]: TO.id },
        chipHide: { [TO.id]: [OTHER.buff] },
        chipAdd: { [FROM.id]: ['48'] },
      },
    ]);
    expect(calls.git).toEqual([[[PATH], `chore(monsters): Mega Boss (${BOSS.id})`]]);
  });

  it('enregistrer : « par défaut » retire le porteur curé (`null`) ; ce que le disque porte déjà ne part pas', async () => {
    const sections = { ...none, chipOwner: { [CHIP.buff]: TO.id }, chipAdd: { [FROM.id]: ['48'] } };
    const { calls, fake } = deps({ sections });
    const was = pickMonsterKit(sections, KIT_IDS);
    const out = await saveMonsterKit(
      BOSS.id,
      { chipOwner: { [CHIP.buff]: null, [OTHER.buff]: null }, chipAdd: { [FROM.id]: ['48'] } },
      was,
      fake,
    );
    expect(out.log[0]).toBe(`« ${CHIP.name} » : remise à sa place par défaut`);
    expect(calls.apply).toEqual([
      { kitSkillIds: KIT_IDS, chipOwner: { [CHIP.buff]: null }, chipHide: {}, chipAdd: {} },
    ]);

    // Rien ne bouge : ni store, ni commit, et ce n'est pas une erreur.
    const idle = deps({ sections });
    expect(
      await saveMonsterKit(BOSS.id, { chipOwner: { [CHIP.buff]: TO.id } }, was, idle.fake),
    ).toEqual({
      ok: true,
      log: ['Rien à enregistrer : le disque porte déjà ces valeurs.'],
      written: false,
      stale: false,
      refused: [],
    });
    expect(idle.calls).toMatchObject({ apply: [], git: [] });
  });

  it('refus : une carte hors du kit — située, rien n’est écrit', async () => {
    const { calls, fake } = deps();
    const out = await saveMonsterKit(BOSS.id, { chipHide: { zz: [CHIP.buff] } }, empty, fake);
    expect(out).toMatchObject({ ok: false, written: false, stale: false });
    expect(out.refused).toEqual([{ card: 'zz', reason: 'pas une carte de ce monstre' }]);
    expect(out.log).toEqual([
      'REFUSÉ — Mega Boss · chips de « zz » : pas une carte de ce monstre.',
      'Rien à enregistrer.',
    ]);
    expect(calls).toMatchObject({ apply: [], git: [] });
  });

  it('refus : une ref masquée qui n’est pas une chip de la carte — sauf si l’envoi l’y déplace', async () => {
    const { calls, fake } = deps();
    const out = await saveMonsterKit(BOSS.id, { chipHide: { [TO.id]: [CHIP.buff] } }, empty, fake);
    expect(out.refused).toEqual([
      { card: TO.id, reason: `« ${CHIP.buff} » : pas une chip de cette carte` },
    ]);
    expect(calls.apply).toEqual([]);

    const moved = deps();
    const ok = await saveMonsterKit(
      BOSS.id,
      { chipOwner: { [CHIP.buff]: TO.id }, chipHide: { [TO.id]: [CHIP.buff] } },
      empty,
      moved.fake,
    );
    expect(ok.refused).toEqual([]);
    expect(moved.calls.apply[0].chipHide).toEqual({ [TO.id]: [CHIP.buff] });
  });

  it('refus : un effet ajouté hors du catalogue', async () => {
    const { calls, fake } = deps();
    const out = await saveMonsterKit(
      BOSS.id,
      { chipAdd: { [FROM.id]: ['48', 'nope'] } },
      empty,
      fake,
    );
    expect(out.refused).toEqual([
      { card: FROM.id, reason: '« nope » : effet inconnu du glossaire' },
    ]);
    expect(calls.apply).toEqual([]);
  });

  it('refus : `chipOwner` vers un skill hors du kit, situé à la carte de la chip ; un buff inconnu, à l’envoi', async () => {
    const { calls, fake } = deps();
    const out = await saveMonsterKit(
      BOSS.id,
      { chipOwner: { [CHIP.buff]: 'zz', fantome: TO.id } },
      empty,
      fake,
    );
    expect(out.refused).toEqual([
      { card: FROM.id, reason: `« ${CHIP.name} » : « zz » n’est pas une carte de ce kit` },
      { reason: '« fantome » : pas une chip de ce kit' },
    ]);
    expect(calls).toMatchObject({ apply: [], git: [] });
  });

  it('une ref HÉRITÉE du fichier est conservée : elle n’est ni refusée ni effacée', async () => {
    const sections = {
      ...none,
      chipHide: { [FROM.id]: ['buff-disparu'] },
      chipAdd: { [FROM.id]: ['effet-retire'] },
    };
    const { calls, fake } = deps({ sections });
    const out = await saveMonsterKit(
      BOSS.id,
      {
        chipHide: { [FROM.id]: ['buff-disparu', CHIP.buff] },
        chipAdd: { [FROM.id]: ['effet-retire', '7'] },
      },
      pickMonsterKit(sections, KIT_IDS),
      fake,
    );
    expect(out).toMatchObject({ ok: true, refused: [] });
    expect(calls.apply[0]).toMatchObject({
      chipHide: { [FROM.id]: ['buff-disparu', CHIP.buff] },
      chipAdd: { [FROM.id]: ['effet-retire', '7'] },
    });
  });

  it('`was` périmé : `stale`, sans écriture — le curé d’un AUTRE kit, lui, n’y fait rien', async () => {
    const { calls, fake } = deps({ sections: { ...none, chipAdd: { [FROM.id]: ['7'] } } });
    const out = await saveMonsterKit(BOSS.id, { chipAdd: { [FROM.id]: ['48'] } }, empty, fake);
    expect(out).toEqual({
      ok: false,
      log: [
        'REFUSÉ — Mega Boss · chips : le disque a changé depuis le chargement.',
        'Rien à enregistrer.',
      ],
      written: false,
      stale: true,
      refused: [{ reason: 'le disque a changé depuis le chargement' }],
    });
    expect(calls).toMatchObject({ apply: [], git: [] });

    const elsewhere = deps({ sections: { ...none, chipAdd: { zz: ['7'] } } });
    const ok = await saveMonsterKit(
      BOSS.id,
      { chipAdd: { [FROM.id]: ['48'] } },
      empty,
      elsewhere.fake,
    );
    expect(ok).toMatchObject({ ok: true, stale: false, written: true });
  });

  it('une carte en écart n’est pas écrite, les autres le sont : UN commit, et l’issue le dit', async () => {
    const { calls, fake } = deps();
    const out = await saveMonsterKit(
      BOSS.id,
      {
        chipHide: { [FROM.id]: ['pas-une-chip'] },
        chipAdd: { [FROM.id]: ['48'], [TO.id]: ['7'] },
      },
      empty,
      fake,
    );
    expect(out).toMatchObject({ ok: false, written: true, stale: false });
    expect(out.refused).toEqual([
      { card: FROM.id, reason: '« pas-une-chip » : pas une chip de cette carte' },
    ]);
    expect(calls.apply).toEqual([
      { kitSkillIds: KIT_IDS, chipOwner: {}, chipHide: {}, chipAdd: { [TO.id]: ['7'] } },
    ]);
    expect(calls.git).toHaveLength(1);
  });

  it('un refus du store est situé à sa carte — ou à celle de la chip pour `chipOwner` — et rien n’est committé', async () => {
    const { calls, fake } = deps({
      errors: [
        `chipHide[${TO.id}] : string list expected`,
        `chipOwner[${CHIP.buff}] : zz is not a skill of the kit`,
        'kitSkillIds missing',
      ],
    });
    const out = await saveMonsterKit(BOSS.id, { chipAdd: { [FROM.id]: ['48'] } }, empty, fake);
    expect(out).toMatchObject({ ok: false, written: false });
    expect(out.refused).toEqual([
      { card: TO.id, reason: 'string list expected' },
      { card: FROM.id, reason: 'zz is not a skill of the kit' },
      { reason: 'kitSkillIds missing' },
    ]);
    expect(calls.apply).toHaveLength(1);
    expect(calls.git).toEqual([]);
  });

  it('un monstre inconnu, une forme fausse : refusés sans rien lire de plus', async () => {
    const { calls, fake } = deps();
    expect(await saveMonsterKit('nope', {}, empty, fake)).toMatchObject({
      ok: false,
      log: ['monstre inconnu : nope.'],
    });
    for (const bad of ['x', null, [], { chipHide: [] }, { chipOwner: 'x' }])
      expect((await saveMonsterKit(BOSS.id, bad, empty, fake)).refused).toHaveLength(1);
    const lists = await saveMonsterKit(BOSS.id, { chipAdd: { [FROM.id]: 'x' } }, empty, fake);
    expect(lists.refused).toEqual([
      { card: FROM.id, reason: 'chipAdd : une liste de refs attendue' },
    ]);
    expect(calls).toMatchObject({ apply: [], git: [] });
  });

  it('un commit en échec : l’écriture est faite, l’issue est un échec', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué : hook'] } });
    const out = await saveMonsterKit(BOSS.id, { chipAdd: { [FROM.id]: ['48'] } }, empty, fake);
    expect(out).toMatchObject({ ok: false, written: true });
    expect(out.log.at(-1)).toBe('git commit a échoué : hook');
  });
});

describe('commitPaths, pushMain, gitState — sur un dépôt jetable', () => {
  const dirs: string[] = [];

  // Les fonctions lancent `git` avec l'environnement du processus : rien de
  // celui d'un hook (`GIT_DIR`, `GIT_INDEX_FILE`… qui viseraient le dépôt du
  // projet malgré le `cwd`) ni de la configuration du poste (signature des
  // commits, hooks globaux) ne doit y entrer.
  beforeEach(() => {
    for (const key of Object.keys(process.env))
      if (key.startsWith('GIT_')) vi.stubEnv(key, undefined);
    const home = mkdtempSync(join(tmpdir(), 'quick-git-home-'));
    dirs.push(home);
    writeFileSync(join(home, 'gitconfig'), '');
    vi.stubEnv('GIT_CONFIG_GLOBAL', join(home, 'gitconfig'));
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** `git` dans `cwd`, pour monter la scène et la relire ; lève s'il échoue. */
  const sh = (cwd: string, ...args: string[]): string => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} : ${r.stderr}`);
    return r.stdout.trim();
  };
  const identity = (cwd: string): void => {
    sh(cwd, 'config', 'user.name', 'quick test');
    sh(cwd, 'config', 'user.email', 'quick@test.invalid');
  };
  /** Écrit `name` dans le dépôt `cwd` (pas indexé : c'est le rôle de `commitPaths`). */
  const write = (cwd: string, name: string, content: string): void => {
    mkdirSync(dirname(join(cwd, name)), { recursive: true });
    writeFileSync(join(cwd, name), content);
  };

  /** Un dépôt de travail sur `main`, sans amont. */
  function lone() {
    const root = mkdtempSync(join(tmpdir(), 'quick-git-'));
    dirs.push(root);
    const work = join(root, 'work');
    sh(root, 'init', '-b', 'main', work);
    identity(work);
    write(work, 'data.json', '{}\n');
    sh(work, 'add', '--', 'data.json');
    sh(work, 'commit', '-m', 'chore: depart');
    return { root, work };
  }

  /** Le même, avec son amont `bare` à côté et le commit de départ poussé. */
  function repo() {
    const { root, work } = lone();
    const bare = join(root, 'origin.git');
    sh(root, 'init', '--bare', '-b', 'main', bare);
    sh(work, 'remote', 'add', 'origin', bare);
    sh(work, 'push', '-u', 'origin', 'main');
    return { root, work, bare };
  }

  /** Un AUTRE clone pousse un commit dans l'amont : `work` est en retard. */
  function pushFromElsewhere(root: string, bare: string): void {
    const other = join(root, 'other');
    sh(root, 'clone', bare, other);
    identity(other);
    write(other, 'ailleurs.json', '{}\n');
    sh(other, 'add', '--', 'ailleurs.json');
    sh(other, 'commit', '-m', 'chore: ailleurs');
    sh(other, 'push');
  }

  const head = (cwd: string): string => sh(cwd, 'rev-parse', 'main');

  it('un enregistrement committe, compte ce qui attend, et ne pousse pas', () => {
    const { work, bare } = repo();
    const start = head(bare);
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 0, behind: 0 });

    write(work, 'data.json', '{"a":1}\n');
    const steps: string[] = [];
    const out = commitPaths(['data.json'], 'chore(coupons): essai', (l) => steps.push(l), work);

    expect(out).toEqual({
      ok: true,
      log: ['git : chore(coupons): essai', 'committé — 1 commit à pousser (bouton « Pousser »).'],
    });
    expect(steps).toEqual(out.log);
    expect(sh(work, 'log', '-1', '--format=%s')).toBe('chore(coupons): essai');
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 1, behind: 0 });
    // L'amont n'a PAS bougé.
    expect(head(bare)).toBe(start);

    write(work, 'data.json', '{"a":2}\n');
    expect(commitPaths(['data.json'], 'chore(coupons): encore', undefined, work).log.at(-1)).toBe(
      'committé — 2 commits à pousser (bouton « Pousser »).',
    );
    expect(head(bare)).toBe(start);
  });

  it('les chemins modifiés d’un dossier gardent leur premier caractère (` M` en tête)', () => {
    const { work } = repo();
    mkdirSync(join(work, 'src', 'guide'), { recursive: true });
    write(work, 'src/guide/content.json', '{"a":1}\n');
    sh(work, 'add', '--', 'src/guide/content.json');
    sh(work, 'commit', '-q', '-m', 'guide');
    // Suivi et modifié, non indexé : `git status -z` le rend en ` M src/…`, en tête.
    write(work, 'src/guide/content.json', '{"a":2}\n');
    write(work, 'src/guide/neuf.json', '{}\n');
    expect(gitDirtyFiles('src/guide', work).sort()).toEqual([
      'src/guide/content.json',
      'src/guide/neuf.json',
    ]);
  });

  it('ne committe que les chemins donnés, et rien quand ils n’ont pas changé', () => {
    const { work } = repo();
    write(work, 'voisin.json', '{}\n');

    expect(commitPaths(['data.json'], 'chore: rien', undefined, work)).toEqual({
      ok: true,
      log: ['git : rien à committer.'],
    });
    expect(gitState(work).ahead).toBe(0);

    write(work, 'data.json', '{"a":1}\n');
    expect(commitPaths(['data.json'], 'chore: un seul', undefined, work).ok).toBe(true);
    expect(sh(work, 'show', '--name-only', '--format=', 'HEAD')).toBe('data.json');
    // Le travail d'à côté reste où il est : ni indexé, ni committé.
    expect(sh(work, 'status', '--porcelain')).toBe('?? voisin.json');
  });

  it('un fichier indexé à côté ne part pas avec l’enregistrement, et reste indexé', () => {
    const { work } = repo();
    // Indexé au terminal pendant que quick tourne.
    write(work, 'autre.txt', 'au terminal\n');
    sh(work, 'add', '--', 'autre.txt');

    // Un chemin suivi qui change, un fichier NOUVEAU : les deux entrent.
    write(work, 'data.json', '{"a":1}\n');
    write(work, 'neuf.json', '{}\n');
    expect(commitPaths(['data.json', 'neuf.json'], 'chore: les miens', undefined, work)).toEqual({
      ok: true,
      log: ['git : chore: les miens', 'committé — 1 commit à pousser (bouton « Pousser »).'],
    });
    const stat = sh(work, 'show', '--stat', '--format=%s', 'HEAD');
    expect(stat).toMatch(/^chore: les miens\n/);
    expect(stat).toContain('data.json');
    expect(stat).toContain('neuf.json');
    expect(stat).not.toContain('autre.txt');
    expect(sh(work, 'diff', '--cached', '--name-only')).toBe('autre.txt');
    expect(sh(work, 'status', '--porcelain')).toBe('A  autre.txt');

    // La re-sauvegarde à l'identique ne prend pas l'index d'à côté pour du neuf.
    const saved = head(work);
    expect(commitPaths(['data.json', 'neuf.json'], 'chore: rien', undefined, work)).toEqual({
      ok: true,
      log: ['git : rien à committer.'],
    });
    // Sans chemin non plus : `git commit --` prendrait l'index entier.
    expect(commitPaths([], 'chore: vide', undefined, work)).toEqual({
      ok: true,
      log: ['git : rien à committer.'],
    });
    expect(head(work)).toBe(saved);
    expect(sh(work, 'diff', '--cached', '--name-only')).toBe('autre.txt');
  });

  it('les hooks tournent dès qu’un chemin n’est pas du JSON, sur ces chemins seuls', () => {
    const { work } = repo();
    // Un pre-commit à la manière de lefthook (`stage_fixed`) : il note ce qu'il
    // voit d'indexé, « formate » les `.ts` et les ré-indexe.
    const seen = join(work, '.git', 'hook-seen');
    mkdirSync(join(work, '.git', 'hooks'), { recursive: true });
    writeFileSync(
      join(work, '.git', 'hooks', 'pre-commit'),
      [
        '#!/bin/sh',
        'git diff --cached --name-only >> .git/hook-seen',
        'for f in $(git diff --cached --name-only); do',
        '  case "$f" in *.ts) echo "// formate" >> "$f"; git add -- "$f";; esac',
        'done',
        '',
      ].join('\n'),
      { mode: 0o755 },
    );
    write(work, 'autre.txt', 'au terminal\n');
    sh(work, 'add', '--', 'autre.txt');

    // Que du `.json` : `--no-verify`, le hook ne tourne pas.
    write(work, 'data.json', '{"a":1}\n');
    expect(commitPaths(['data.json'], 'chore: donnee', undefined, work).ok).toBe(true);
    expect(existsSync(seen)).toBe(false);

    // Un `.ts` dans le lot : il tourne, et ne voit pas le fichier d'à côté.
    write(work, 'data.json', '{"a":2}\n');
    write(work, 'code.ts', 'export {};\n');
    expect(commitPaths(['data.json', 'code.ts'], 'feat: code', undefined, work).ok).toBe(true);
    expect(readFileSync(seen, 'utf8')).toBe('code.ts\ndata.json\n');
    // Ce qu'il a ré-indexé est dans le commit, et ne traîne pas dans l'index.
    expect(sh(work, 'show', 'HEAD:code.ts')).toBe('export {};\n// formate');
    expect(sh(work, 'status', '--porcelain')).toBe('A  autre.txt');
  });

  it('l’index pris un instant : le commit attend ; pris pour de bon : la commande à taper est donnée', () => {
    const { work } = lone();
    write(work, 'data.json', '{"a":1}\n');
    const lock = join(work, '.git', 'index.lock');
    writeFileSync(lock, '');
    const stuck = commitPaths(['data.json'], 'chore: un', undefined, work);
    expect(stuck.ok).toBe(false);
    expect(stuck.log[0]).toMatch(/index\.lock/);
    expect(stuck.log[1]).toBe(
      'écrit sur le disque, pas committé — au terminal : git add data.json && git commit -m "chore: un" -- data.json',
    );
    // Un autre processus le tient un court instant.
    const free = 'setTimeout(() => require("node:fs").rmSync(process.argv[1]), 300)';
    spawn(process.execPath, ['-e', free, lock], { stdio: 'ignore' });
    expect(commitPaths(['data.json'], 'chore: un', undefined, work).ok).toBe(true);
  });

  it('« Pousser » envoie ce qui attend ; rien à pousser n’est pas une erreur', async () => {
    const { work, bare } = repo();
    expect(await pushMain(undefined, work)).toEqual({ ok: true, log: ['rien à pousser.'] });

    write(work, 'data.json', '{"a":1}\n');
    commitPaths(['data.json'], 'chore: un', undefined, work);
    write(work, 'data.json', '{"a":2}\n');
    commitPaths(['data.json'], 'chore: deux', undefined, work);

    const steps: [string, boolean | undefined][] = [];
    const out = await pushMain((line, doing) => steps.push([line, doing]), work);

    expect(out).toEqual({ ok: true, log: ['poussé — la CI build et déploie.'] });
    // Que du `.json` dans ce qui part : le pre-push est sauté, rien à annoncer.
    expect(steps).toEqual([
      ['git fetch', true],
      ['git push', true],
      ['poussé — la CI build et déploie.', undefined],
    ]);
    expect(head(bare)).toBe(head(work));
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 0, behind: 0 });
    expect(await pushMain(undefined, work)).toEqual({ ok: true, log: ['rien à pousser.'] });
  });

  it('annonce le pre-push AVANT, dès qu’un commit en attente porte autre chose que du JSON', async () => {
    const { work, bare } = repo();
    write(work, 'data.json', '{"a":1}\n');
    commitPaths(['data.json'], 'chore: donnee', undefined, work);
    write(work, 'code.ts', 'export {};\n');
    commitPaths(['code.ts'], 'feat: code', undefined, work);

    const doing: string[] = [];
    const out = await pushMain((line, d) => void (d && doing.push(line)), work);

    expect(doing).toEqual(['git fetch', 'pre-push : typecheck… (une minute), puis git push']);
    expect(out.ok).toBe(true);
    expect(head(bare)).toBe(head(work));
  });

  it('branche en retard : le push est refusé, les commits restent, le conseil est donné', async () => {
    const { root, work, bare } = repo();
    pushFromElsewhere(root, bare);
    write(work, 'data.json', '{"a":1}\n');
    commitPaths(['data.json'], 'chore: local', undefined, work);
    // Sans `git fetch`, le dépôt ne sait rien de ce retard.
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 1, behind: 0 });

    const refused = await pushMain(undefined, work);
    expect(refused.ok).toBe(false);
    expect(refused.log).toHaveLength(2);
    expect(refused.log[0]).toBe(
      'la branche main a 1 commit de retard sur l’amont : rien n’est parti (1 commit en local).',
    );
    expect(refused.log[1]).toBe('Corriger avec `git pull --rebase` puis « Pousser » de nouveau.');
    expect(sh(work, 'log', '-1', '--format=%s')).toBe('chore: local');

    // L'amont relu, le retard se compte — et le push reste refusé tant que le
    // `pull --rebase` n'est pas fait.
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 1, behind: 1 });
    expect((await pushMain(undefined, work)).log.at(-1)).toContain('git pull --rebase');

    sh(work, 'pull', '--rebase');
    expect(gitState(work)).toEqual({ branch: 'main', ahead: 1, behind: 0 });
    expect((await pushMain(undefined, work)).ok).toBe(true);
    expect(head(bare)).toBe(head(work));
  });

  it('GitHub injoignable : rien ne part, pas même les images', async () => {
    const { work } = repo();
    write(work, 'data.json', '{"a":1}\n');
    commitPaths(['data.json'], 'chore: un', undefined, work);
    sh(work, 'remote', 'set-url', 'origin', join(work, 'absent.git'));
    const out = await pushMain(undefined, work, async () => {
      throw new Error('aucun envoi attendu');
    });
    expect(out.ok).toBe(false);
    expect(out.log[0]).toContain('GitHub injoignable');
  });

  it('des notes de patch en attente : leurs images partent AVANT le push ; leur échec l’arrête', async () => {
    const { work, bare } = repo();
    const note = (...keys: string[]) =>
      JSON.stringify({
        posts: keys.map((k) => ({ content: `<img src="/images/patch-notes/${k}">` })),
      });
    const staged = '.assets-staging/images/patch-notes/neuve.webp';
    write(work, 'data/patch-notes/posts.json', note('neuve.webp', 'connue.webp', 'perdue.webp'));
    write(work, 'datagen/assets/pushed.json', '{"images/patch-notes/connue.webp":"x"}\n');
    write(work, staged, 'webp');
    commitPaths(
      ['data/patch-notes/posts.json', 'datagen/assets/pushed.json'],
      'chore(news): notes de patch',
      undefined,
      work,
    );
    const before = head(bare);

    const down = await pushMain(undefined, work, async () => ({ ok: false, error: 'R2 muet' }));
    expect(down.ok).toBe(false);
    expect(down.log.at(-1)).toBe(
      'images des notes de patch non envoyées, rien n’est poussé : R2 muet',
    );
    expect(head(bare)).toBe(before);

    const sent: string[] = [];
    const out = await pushMain(undefined, work, async (only) => {
      expect(only).toBe('images/patch-notes/');
      sent.push(head(bare));
      write(
        work,
        'datagen/assets/pushed.json',
        '{"images/patch-notes/connue.webp":"x","images/patch-notes/neuve.webp":"y","images/ui/a.webp":"z"}\n',
      );
      return { ok: true, error: '' };
    });
    expect(sent).toEqual([before]); // rien n'était encore en ligne
    expect(out).toEqual({
      ok: true,
      log: [
        'attention : 1 image(s) de notes de patch ni sur R2 ni sur ce poste — elles manqueront en ligne.',
        'parti sur R2 : images/patch-notes 1, images/ui 1.',
        'poussé — la CI build et déploie.',
      ],
    });
    // L'état des envois part avec.
    expect(head(bare)).toBe(head(work));
    expect(sh(work, 'show', 'HEAD:datagen/assets/pushed.json')).toContain('neuve.webp');
  });

  it('sans amont : `ahead` est `null`, le commit passe et rien ne se pousse', async () => {
    const { work } = lone();
    expect(gitState(work)).toEqual({ branch: 'main', ahead: null, behind: 0 });

    write(work, 'data.json', '{"a":1}\n');
    expect(commitPaths(['data.json'], 'chore: seul', undefined, work)).toEqual({
      ok: true,
      log: [
        'git : chore: seul',
        'committé — la branche main n’a pas d’amont : rien à pousser d’ici.',
      ],
    });
    expect(await pushMain(undefined, work)).toEqual({
      ok: false,
      log: ['la branche main n’a pas d’amont : rien à pousser d’ici.'],
    });
  });
});

describe('guidesOverview, guideDraftState, saveGuide, addGuideVersionAction — la section « Guides », tout injecté', () => {
  const guide = (category: string, slug: string, over: Partial<Guide> = {}): Guide =>
    ({
      category,
      slug,
      title: { en: `${slug} title` },
      description: { en: `${slug} desc` },
      icon: 'I',
      author: 'A',
      updated: '2026-10-01',
      versions: [],
      ...over,
    }) as Guide;
  const JC = guide('joint-challenge', 'annihilator', {
    versions: [{ key: '2026-10' }, { key: '2026-05' }],
    bossId: '4318062',
    updated: '2026-10-07',
  });
  const SR = guide('special-request', 'amadeus', { group: 'raid_2:X', order: 5 });
  const SR2 = guide('special-request', 'ars-nova', { group: 'raid_2:Y', order: 1 });
  const AL = guide('adventure-license', 'al-1', { hidden: true, group: 'adventure_challenge:Z' });
  const GR = guide('guild-raid', 'frost-legion', {
    versions: [{ key: '2026-09' }, { key: '2025-11' }, { key: '2025-05' }],
  });
  const ADV = guide('adventure', 'S1-8-5', { dungeons: ['100805', '100806'], order: 108 });
  const MG = guide('monad-gate', 'depth1', { hidden: true, depth: 1, route: 1 });

  const BASE = 'src/app/[lang]/guides/_contents/joint-challenge/annihilator/';
  const version = (key: string, over: Partial<GuideDraft['versions'][number]> = {}) => ({
    key,
    group: 'event_boss:A',
    pinned: [] as string[],
    tipSections: [],
    notes: [],
    recommended: [],
    recoSections: [],
    teams: [],
    videos: [],
    ...over,
  });
  const JC_DRAFT: GuideDraft = {
    intro: { en: 'Intro' },
    versions: [
      version('2026-10', {
        pinned: ['4318062@1'],
        tipSections: [
          {
            title: { en: 'Phase 1' },
            tips: [{ en: 'Go fast {B/BT_STAT|ST_SPEED}', fr: 'Vite {B/BT_STAT|ST_SPEED}' }],
          },
        ],
        notes: [{ en: 'Note' }],
        recommended: [{ characters: ['Aer'], reason: { en: 'Fast' } }],
        teams: [{ slots: [['Aer', 'Alice']], note: { en: 'n' } }],
        videos: [{ platform: 'youtube', id: 'abc', title: 'T', author: 'Au', label: 'Legacy' }],
      }),
      version('2026-05'),
    ],
  };
  const SR_DRAFT: GuideDraft = {
    intro: { en: 'Intro' },
    versions: [
      {
        key: '',
        group: 'raid_2:X',
        tipSections: [{ tips: [{ en: 'one' }, { en: 'two' }] }],
        notes: [],
        recommended: [],
        recoSections: [],
        teams: [{ stages: [1, 5], slots: [['Aer']] }],
        videos: [],
      },
    ],
  };
  const ADV_DRAFT: GuideDraft = {
    intro: { en: 'Intro' },
    versions: [
      {
        key: '',
        dungeons: ['100805', '100806'],
        tipSections: [],
        notes: [{ en: 'Before' }],
        recommended: [],
        recoSections: [],
        teams: [],
        videos: [],
      },
    ],
  };
  /** Une version de guild raid au gabarit : ses trois combats, un sous-boss, une équipe. */
  const raidVersion = (): RaidTemplateDraft => ({
    subA: 'guild_raid:A',
    subB: 'guild_raid:B',
    main: 'guild_raid:G',
    bossA: {
      // Un texte du disque dont les balises divergent de l'anglais (une
      // exception nommée d'`inline-tag-parity.test.ts`, comme Frost Legion).
      notes: [{ en: 'Use {P/Aer}', fr: 'x', es: 'x', jp: 'x', kr: 'x', zh: 'x' }],
      recommended: [{ characters: ['Aer'], reason: { en: 'Fast {S/SPD}' } }],
      slots: [['Aer']],
    },
    bossB: { notes: [], recommended: [], slots: [] },
    teams: [
      {
        title: { en: 'Burn' },
        element: 'fire',
        slots: [['Aer'], ['Alice']],
        geas: { bonus: ['1'], malus: ['3'] },
        builds: [{ character: 'Aer', stats: { spd: '166' }, equipment: { set: ['{AS/Revenge}'] } }],
        notes: [{ p: { en: 'Sacrifice' } }],
      },
    ],
  });
  const raidDraftVersion = (key: string, raid: GuideDraft['versions'][number]['raid']) => ({
    key,
    pinned: [] as string[],
    tipSections: [],
    notes: [],
    recommended: [],
    recoSections: [],
    teams: [],
    videos: [],
    raid,
  });
  // Trois versions : la courante au gabarit ; une ancienne au gabarit elle
  // aussi, mais qui active un geas (9) que ses sous-boss ne débloquent pas —
  // un écart d'avant quick ; une à l'ancien format, en lecture.
  const GR_DRAFT: GuideDraft = {
    intro: { en: 'Intro' },
    versions: [
      raidDraftVersion('2026-09', raidVersion()),
      raidDraftVersion('2025-11', {
        ...raidVersion(),
        teams: [{ ...raidVersion().teams[0], geas: { bonus: ['9'], malus: [] } }],
      }),
      raidDraftVersion('2025-05', {
        legacy: ['config.json : sans combat « subA » (saison archivée)'],
        files: { config: {}, main: { teams: [{ title: { en: 'Old' }, slots: [['Aer']] }] } },
      }),
    ],
  };
  const DRAFTS: Record<string, GuideDraft> = {
    'guild-raid/frost-legion': GR_DRAFT,
    'joint-challenge/annihilator': JC_DRAFT,
    'special-request/amadeus': SR_DRAFT,
    'special-request/ars-nova': SR_DRAFT,
    'adventure/S1-8-5': ADV_DRAFT,
  };
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const metaOf = (g: Guide) => ({
    title: g.title,
    description: g.description,
    hidden: Boolean(g.hidden),
    updating: Boolean(g.updating),
  });
  const wasOf = (g: Guide) => ({
    draft: clone(DRAFTS[`${g.category}/${g.slug}`]),
    meta: metaOf(g),
  });

  /** Les lectures et les écritures, factices : elles notent leurs appels. */
  function deps(
    over: {
      dirty?: string[];
      saveErrors?: string[];
      metaOk?: boolean;
      addErrors?: string[];
      stamped?: boolean;
      git?: Outcome;
      /** Le rafraîchissement du cache des vidéos échoue (YouTube injoignable). */
      videoMetaError?: string;
    } = {},
  ) {
    const calls = {
      groups: [] as (readonly string[] | undefined)[],
      dungeons: [] as (readonly string[] | undefined)[],
      pins: 0,
      save: [] as GuideDraft[],
      meta: [] as unknown[],
      add: [] as unknown[][],
      translate: [] as string[][],
      dirty: [] as string[],
      stamp: [] as [string, string][],
      git: [] as [string[], string][],
    };
    /** Les rafraîchissements du cache des vidéos : hors de `calls`, que des tests comparent en entier. */
    const refreshed = { n: 0 };
    const fake: GuidesDeps = {
      guides: () => [JC, SR, SR2, AL, GR, ADV, MG],
      draft: (c, s) => {
        const d = DRAFTS[`${c}/${s}`];
        if (!d) throw new Error(`pas de brouillon : ${c}/${s}`);
        return clone(d);
      },
      config: (g, key) =>
        g.category === 'guild-raid' && key === '2026-09'
          ? ({ main: 'guild_raid:G' } as never)
          : { group: 'event_boss:A' },
      groups: (modes) => {
        calls.groups.push(modes);
        return [
          { group: 'event_boss:A', label: 'Annihilator · Joint Challenge', icon: '/images/a.webp' },
          { group: 'raid_2:X', label: 'Amadeus · Special Request' },
          { group: 'raid_2:Y', label: 'Ars Nova · Special Request' },
          { group: 'guild_raid:G', label: 'Golden Guardian · Guild Raid' },
          { group: 'adventure_challenge:Z', label: 'Z · Weekly Mission' },
          ...(modes?.[0] === 'guild_raid_sub_boss'
            ? [
                { group: 'guild_raid:A', label: 'Sub A · Guild Raid' },
                { group: 'guild_raid:B', label: 'Sub B · Guild Raid' },
              ]
            : []),
        ];
      },
      geas: (group) =>
        (({ 'guild_raid:A': ['1', '2'], 'guild_raid:B': ['3'] })[group] ?? []).map((id) => ({
          id,
          kill: Number(id),
          text: `geas ${id}`,
          frame: '/images/ui/geas/GD_Slot_Bg_01.webp',
          points: id === '1' ? -250 : 200,
          bonus: id !== '1',
          positive: id === '1',
        })),
      dungeons: (modes) => {
        calls.dungeons.push(modes);
        return [
          { id: '100805', label: 'S1 8-5 · Normal' },
          { id: '100806', label: 'S1 8-5 · Hard' },
        ];
      },
      monsters: () => [{ id: '4318062', label: 'Annihilator' }],
      roster: () => [
        { id: '2000055', name: 'Aer', element: 'fire', class: 'striker', subClass: '', rarity: 3 },
        { id: '2000002', name: 'Alice', element: 'earth', class: 'mage', subClass: '', rarity: 3 },
      ],
      refs: () => ({}) as InlineRefs,
      pins: async () => {
        calls.pins++;
        return [{ id: '4318062', name: 'Annihilator', where: ['Very Hard'], archives: [] }];
      },
      saveDraft: async (_c, _s, d) => {
        calls.save.push(d);
        return over.saveErrors ?? [];
      },
      patchMeta: async (_c, _s, p) => {
        calls.meta.push(p);
        return over.metaOk ?? true;
      },
      translate: async (texts) => {
        calls.translate.push(texts);
        return { results: [{ fr: 'Traduit' }], provider: 'deepl' };
      },
      addVersion: async (_c, _s, k, f, labelOf) => {
        if (over.addErrors?.length) return over.addErrors;
        const label = await labelOf?.();
        calls.add.push(label === undefined ? [k, f] : [k, f, label]);
        return [];
      },
      dirty: (dir) => {
        calls.dirty.push(dir);
        return over.dirty ?? [];
      },
      stamp: async (path, date) => {
        calls.stamp.push([path, date]);
        return over.stamped ?? true;
      },
      today: () => '2026-10-11',
      refreshVideoMeta: async () => {
        refreshed.n++;
        if (over.videoMetaError) throw new Error(over.videoMetaError);
      },
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake, refreshed };
  }

  describe('guidesOverview', () => {
    it('par catégorie VIVANTE, dans l’ordre du site : ni Adventure License ni Monad Gate, tous cachés', () => {
      const { fake } = deps();
      const out = guidesOverview(fake);
      expect(out.categories.map((c) => c.slug)).toEqual([
        'adventure',
        'guild-raid',
        'joint-challenge',
        'special-request',
      ]);
      expect(out.withHidden).toBe(false);
      expect(out.counts).toEqual({ guides: 5, hidden: 2, categories: 4 });
      expect(out.siteBase).toMatch(/\/en\/guides$/);
    });

    it('chaque ligne : le titre, la date, les versions, le combat en clair ; éditable ou « contenu en code »', () => {
      const { fake } = deps();
      const by = Object.fromEntries(guidesOverview(fake).categories.map((c) => [c.slug, c]));
      expect(by['joint-challenge']).toMatchObject({ editable: true, versioned: true, hidden: 0 });
      expect(by['joint-challenge'].guides).toEqual([
        {
          slug: 'annihilator',
          title: 'annihilator title',
          updated: '2026-10-07',
          versions: 2,
          newest: '2026-10',
          hiddenVersions: 0,
          hidden: false,
          updating: false,
          battle: 'Annihilator', // `bossId` : le nom du monstre
          editable: true,
        },
      ]);
      // Un guild raid : éditable (F33), versionné, son combat lu du `config.json` de sa version récente.
      expect(by['guild-raid']).toMatchObject({ editable: true, versioned: true });
      expect(by['guild-raid'].guides[0]).toMatchObject({ editable: true, versions: 3 });
      expect(by['guild-raid'].guides[0].battle).toBe('Golden Guardian · Guild Raid');
      // Adventure : ses donjons, le premier nommé, les autres comptés.
      expect(by['adventure'].guides[0].battle).toBe('S1 8-5 · Normal (+1)');
      // Special Request : triés par `order`, le combat de `meta.group`.
      expect(by['special-request'].guides.map((g) => [g.slug, g.battle])).toEqual([
        ['ars-nova', 'Ars Nova · Special Request'],
        ['amadeus', 'Amadeus · Special Request'],
      ]);
    });

    it('« cachés » : toutes les catégories, les guides cachés marqués et comptés', () => {
      const { fake } = deps();
      const out = guidesOverview(fake, true);
      expect(out.withHidden).toBe(true);
      expect(out.categories.map((c) => c.slug)).toEqual([
        'adventure',
        'adventure-license',
        'guild-raid',
        'joint-challenge',
        'special-request',
        'monad-gate',
      ]);
      const al = out.categories.find((c) => c.slug === 'adventure-license')!;
      expect(al).toMatchObject({ editable: true, hidden: 1 });
      expect(al.guides).toEqual([
        expect.objectContaining({ slug: 'al-1', hidden: true, battle: 'Z · Weekly Mission' }),
      ]);
      expect(out.counts.categories).toBe(6);
      // Monad Gate : son contenu est en code, quick ne l'édite pas.
      expect(out.categories.find((c) => c.slug === 'monad-gate')).toMatchObject({
        editable: false,
        versioned: false,
      });
    });

    it('le palier d’un guide général sur sa ligne, et la liste des paliers dans l’ordre de lecture du site', () => {
      const { fake } = deps();
      const general = [
        guide('general-guides', 'gear', { tier: 'heroes-gear', order: 2 }),
        guide('general-guides', 'premium-limited', { tier: 'pulls', order: 2 }),
        guide('general-guides', 'beginner-faq', { tier: 'first-steps', order: 1 }),
      ];
      const out = guidesOverview({ ...fake, guides: () => [...general, JC] });
      expect(out.tiers).toEqual([
        { key: 'first-steps', label: 'First Steps' },
        { key: 'pulls', label: 'Banners & Pulls' },
        { key: 'economy', label: 'Resources & Daily Loop' },
        { key: 'heroes-gear', label: 'Heroes & Gear' },
      ]);
      const by = Object.fromEntries(out.categories.map((c) => [c.slug, c]));
      // L'ordre des lignes reste celui du site (`order`, tous paliers mêlés) : c'est la page qui range.
      expect(by['general-guides'].guides.map((g) => [g.slug, g.tier, g.editable])).toEqual([
        ['beginner-faq', 'first-steps', false],
        ['gear', 'heroes-gear', false],
        ['premium-limited', 'pulls', true],
      ]);
      expect(by['joint-challenge'].guides[0]).not.toHaveProperty('tier');
    });

    it('l’alerte d’un guide (`alert` du disque) sur sa ligne, absente sinon', () => {
      const { fake } = deps();
      const general = [
        guide('general-guides', 'free-heroes-start-banner'),
        guide('general-guides', 'premium-limited'),
      ];
      const out = guidesOverview({
        ...fake,
        guides: () => general,
        alert: (cat, slug) => (slug === 'free-heroes-start-banner' ? `${cat} à trier` : undefined),
      });
      const rows = out.categories.find((c) => c.slug === 'general-guides')?.guides ?? [];
      expect(rows.map((g) => [g.slug, g.alert])).toEqual([
        ['free-heroes-start-banner', 'general-guides à trier'],
        ['premium-limited', undefined],
      ]);
      expect(rows[1]).not.toHaveProperty('alert');
    });

    it('customBannerAlert : les 3★ du pool non traités et les noms hors pool ; rien quand tout est trié', () => {
      const pool = () => [
        { name: 'Aer', rarity: 3 },
        { name: 'Alice', rarity: 3 },
        { name: 'Beth', rarity: 3 },
        { name: 'Mene', rarity: 2 },
      ];
      const free = (picks: string[][], notRecommended: string[]) => () => ({
        sources: [],
        custom: { picks: picks.map((names) => ({ names, reason: { en: 'x' } })), notRecommended },
      });
      // Mene (2★) ne sonne pas ; Rin, recommandé, n'est plus dans le pool.
      expect(customBannerAlert(pool, free([['Aer', 'Rin']], []))).toBe(
        '2 héros 3★ du pool Custom non traités · 1 nom hors du pool',
      );
      expect(customBannerAlert(pool, free([['Aer']], ['Alice']))).toBe(
        '1 héros 3★ du pool Custom non traité',
      );
      expect(customBannerAlert(pool, free([['Aer', 'Alice']], ['Beth']))).toBeUndefined();
      expect(
        customBannerAlert(pool, () => {
          throw new Error('JSON cassé');
        }),
      ).toBe('Custom Banner illisible : JSON cassé');
    });

    it('B66 : `updating` et le compte des versions cachées, par ligne', () => {
      const { fake } = deps();
      fake.guides = () => [
        { ...JC, updating: true, versions: [{ key: '2026-10', hidden: true }, { key: '2026-05' }] },
      ];
      const jc = guidesOverview(fake).categories.find((c) => c.slug === 'joint-challenge');
      expect(jc?.guides[0]).toMatchObject({
        versions: 2,
        newest: '2026-10',
        hiddenVersions: 1,
        updating: true,
        hidden: false,
      });
    });
  });

  describe('guideDraftState', () => {
    it('un guide inconnu, ou dont le contenu est en code : `error`', async () => {
      const { fake } = deps();
      expect(await guideDraftState('joint-challenge', 'nope', fake)).toEqual({
        error: 'guide inconnu : joint-challenge/nope',
      });
      expect(await guideDraftState('monad-gate', 'depth1', fake)).toEqual({
        error: 'catégorie non éditable, contenu en code : monad-gate',
      });
    });

    it('F33 — un guild raid : ses versions (au gabarit, ou en lecture), ses combats par rôle, le pool de geas de chaque sous-boss', async () => {
      const { calls, fake } = deps();
      const out = await guideDraftState('guild-raid', 'frost-legion', fake);
      if ('error' in out) throw new Error(out.error);
      expect(out.spec).toMatchObject({ versioned: true, raid: true, teams: 'none' });
      expect(out.draft).toEqual(GR_DRAFT);
      expect(out.draft.versions.map((v) => Boolean(v.raid && 'legacy' in v.raid))).toEqual([
        false,
        false,
        true,
      ]);
      // Pas de combat unique : les sous-boss et les boss principaux, chacun de son mode.
      expect(out.options.groups).toEqual([]);
      expect(calls.groups).toEqual([['guild_raid_sub_boss'], ['guild_raid_main_boss']]);
      const raid = out.options.raid!;
      expect(raid.subs.map((g) => g.group)).toContain('guild_raid:A');
      expect(raid.mains.map((g) => g.group)).toContain('guild_raid:G');
      expect(raid.geas['guild_raid:A'].map((c) => c.id)).toEqual(['1', '2']);
      expect(raid.geas['guild_raid:B'].map((c) => c.id)).toEqual(['3']);
      expect(raid.geas['guild_raid:A'][0]).toMatchObject({ text: 'geas 1', points: -250 });
      expect(raid.elements).toEqual(['fire', 'water', 'earth', 'light', 'dark']);
      expect(raid.stats).toEqual(['spd', 'eff', 'atk', 'def', 'hp', 'chc', 'chd', 'trans']);
      expect(raid.equipment).toEqual(['weapon', 'amulet', 'talisman', 'set', 'ee']);
      expect(raid.maxSlots).toBe(4);
      expect(calls.pins).toBe(1);
      // Les autres catégories n'en portent pas.
      const jc = await guideDraftState('joint-challenge', 'annihilator', fake);
      if ('error' in jc) throw new Error(jc.error);
      expect(jc.options).not.toHaveProperty('raid');
    });

    it('un versionné : le brouillon, le meta, les combats DU MODE, les pins, le roster, les langues', async () => {
      const { calls, fake } = deps();
      const out = await guideDraftState('joint-challenge', 'annihilator', fake);
      if ('error' in out) throw new Error(out.error);
      expect(out.guide).toMatchObject({
        category: 'joint-challenge',
        slug: 'annihilator',
        label: 'Joint Challenge',
        title: 'annihilator title',
        updated: '2026-10-07',
        hidden: false,
        versions: [{ key: '2026-10' }, { key: '2026-05' }],
      });
      expect(out.spec.versioned).toBe(true);
      expect(out.draft).toEqual(JC_DRAFT);
      expect(out.meta).toEqual({
        title: JC.title,
        description: JC.description,
        hidden: false,
        updating: false,
      });
      expect(calls.groups).toEqual([['event_boss']]);
      expect(out.options.groups.length).toBe(5);
      expect(out.options.dungeons).toEqual([]);
      expect(calls.dungeons).toEqual([]);
      expect(out.options.monsters).toEqual([]);
      expect(out.options.roster.map((c) => c.name)).toEqual(['Aer', 'Alice']);
      expect(calls.pins).toBe(1);
      expect(out.pins[0].id).toBe('4318062');
      expect(out.langs.default).toBe('en');
      expect(out.langs.shown.slice(0, 3)).toEqual(['en', 'fr', 'es']);
      expect(out.langs.shown).toHaveLength(6);
      expect(out.siteBase).toMatch(/\/en\/guides$/);
    });

    it('un plat : pas de pins, les combats de SES modes ; adventure : les donjons, pas de combat', async () => {
      const { calls, fake } = deps();
      const sr = await guideDraftState('special-request', 'amadeus', fake);
      if ('error' in sr) throw new Error(sr.error);
      expect(sr.pins).toEqual([]);
      expect(calls.pins).toBe(0);
      expect(calls.groups).toEqual([['raid_1', 'raid_2']]);
      const adv = await guideDraftState('adventure', 'S1-8-5', fake);
      if ('error' in adv) throw new Error(adv.error);
      expect(adv.options.groups).toEqual([]);
      expect(adv.options.dungeons.map((d) => d.id)).toEqual(['100805', '100806']);
      // Les donjons de SES modes (Origin Story), pas les 2 428 du jeu.
      expect(calls.dungeons).toEqual([['origin', 'origin_hard', 'origin_very_hard']]);
      expect(adv.guide.hidden).toBe(false);
    });

    it('B66 : sert `meta.updating` et `versions[].hidden` — le scan et le brouillon', async () => {
      const { fake } = deps();
      fake.guides = () => [
        { ...JC, updating: true, versions: [{ key: '2026-10', hidden: true }, { key: '2026-05' }] },
      ];
      const d = clone(JC_DRAFT);
      d.versions[0].hidden = true;
      fake.draft = () => clone(d);
      const out = await guideDraftState('joint-challenge', 'annihilator', fake);
      if ('error' in out) throw new Error(out.error);
      expect(out.meta.updating).toBe(true);
      expect(out.guide.versions).toEqual([{ key: '2026-10', hidden: true }, { key: '2026-05' }]);
      expect(out.draft.versions.map((v) => v.hidden)).toEqual([true, undefined]);
    });
  });

  describe('saveGuide', () => {
    const CAT = 'joint-challenge';
    const SLUG = 'annihilator';

    it('`was` différent du disque : `stale`, rien n’est écrit ni committé', async () => {
      const { calls, fake } = deps();
      const was = wasOf(JC);
      was.draft.intro.en = 'autre';
      const r = await saveGuide(CAT, SLUG, { draft: clone(JC_DRAFT), meta: metaOf(JC), was }, fake);
      expect(r).toMatchObject({ ok: false, stale: true, written: false });
      expect(r.refused).toEqual([
        { tab: 'guide', reason: 'le disque a changé depuis le chargement' },
      ]);
      expect(calls.save).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('les refus sont SITUÉS — version, onglet, ligne, champ — et rien n’est écrit', async () => {
      const { calls, fake } = deps();
      const draft = clone(JC_DRAFT);
      draft.intro = { en: '' }; // requise pour un joint challenge
      draft.versions[0].tipSections[0].tips[0] = { en: 'Bad {B/NOPE_TAG}' };
      draft.versions[0].teams[0].slots[0] = ['Aer', 'Nobody'];
      draft.versions[1].key = '2026-5';
      const meta = { ...metaOf(JC), title: { en: '', fr: 'Sans anglais' } };
      const r = await saveGuide(CAT, SLUG, { draft, meta, was: wasOf(JC) }, fake);
      expect(r.ok).toBe(false);
      expect(r.refused).toEqual([
        { tab: 'meta', field: 'title', reason: 'pas de texte « en », la langue de repli' },
        { tab: 'intro', reason: 'l’intro (anglais) est requise' },
        {
          version: '2026-10',
          tab: 'tips',
          index: 0,
          reason: expect.stringMatching(/tag inconnu \{B\/NOPE_TAG\}/),
        },
        { version: '2026-10', tab: 'team', index: 0, reason: 'hors du roster : « Nobody »' },
        {
          version: '2026-5',
          tab: 'guide',
          reason: 'clé de version attendue YYYY-MM (« 2026-5 »)',
        },
      ]);
      expect(r.log.filter((l) => l.startsWith('REFUSÉ'))).toHaveLength(5);
      expect(calls.save).toEqual([]);
      expect(calls.meta).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('une équipe ou une section rédigée mais sans contenu : refusée en la désignant, pas retirée en silence', async () => {
      const { calls, fake } = deps();
      const draft = clone(JC_DRAFT);
      draft.versions[0].tipSections.push({ title: { en: 'Phase 2' }, tips: [] });
      draft.versions[0].teams[0].slots = [];
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r.refused).toEqual([
        {
          version: '2026-10',
          tab: 'tips',
          index: 1,
          reason: expect.stringContaining('section titrée sans conseil'),
        },
        {
          version: '2026-10',
          tab: 'team',
          index: 0,
          reason: expect.stringContaining('équipe sans perso'),
        },
      ]);
      expect(calls.save).toEqual([]);
    });

    it('un guide plat sans combat, adventure sans donjon : refusés à l’onglet Combat', async () => {
      const { fake } = deps();
      const sr = clone(SR_DRAFT);
      delete sr.versions[0].group;
      const r1 = await saveGuide(
        'special-request',
        'amadeus',
        { draft: sr, meta: metaOf(SR), was: wasOf(SR) },
        fake,
      );
      expect(r1.refused).toEqual([
        { version: '', tab: 'battle', reason: 'un combat (monstre) est requis' },
      ]);
      const adv = clone(ADV_DRAFT);
      adv.versions[0].dungeons = [];
      const r2 = await saveGuide(
        'adventure',
        'S1-8-5',
        { draft: adv, meta: metaOf(ADV), was: wasOf(ADV) },
        fake,
      );
      expect(r2.refused).toEqual([
        { version: '', tab: 'battle', reason: 'au moins un donjon est requis' },
      ]);
    });

    it('les blancs du bord d’un texte ne s’écrivent pas, les sauts de ligne intérieurs restent (R-032)', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-10/tips.json`] });
      const draft = clone(JC_DRAFT);
      draft.intro = { ...draft.intro, en: '  Intro line.\n\nSecond paragraph.\n\n' };
      draft.versions[0].tipSections[0].tips[0] = {
        en: 'Other DPS options.\n\n',
        kr: '기타 DPS 옵션.\n\n',
      };
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r).toMatchObject({ ok: true, written: true, refused: [] });
      expect(calls.save[0].intro.en).toBe('Intro line.\n\nSecond paragraph.');
      expect(calls.save[0].versions[0].tipSections[0].tips[0]).toEqual({
        en: 'Other DPS options.',
        kr: '기타 DPS 옵션.',
      });
    });

    it('écrit par le store, re-date le meta, et committe les fichiers qui ont bougé PLUS le meta', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-10/tips.json`] });
      const draft = clone(JC_DRAFT);
      draft.versions[0].tipSections[0].tips[0].en = 'Go faster {B/BT_STAT|ST_SPEED}';
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r).toMatchObject({ ok: true, written: true, stale: false, refused: [] });
      expect(calls.save).toHaveLength(1);
      expect(calls.save[0].versions[0].tipSections[0].tips[0].en).toBe(
        'Go faster {B/BT_STAT|ST_SPEED}',
      );
      // Le meta n'a pas bougé : pas de patch ; le dossier du guide est lu de git.
      expect(calls.meta).toEqual([]);
      expect(calls.dirty).toEqual([BASE.slice(0, -1)]);
      expect(calls.stamp).toEqual([[`${BASE}meta.json`, '2026-10-11']]);
      expect(calls.git).toEqual([
        [
          [`${BASE}versions/2026-10/tips.json`, `${BASE}meta.json`],
          'chore(guides): joint-challenge/annihilator',
        ],
      ]);
      expect(r.log).toContain('meta.updated : 2026-10-11');
    });

    it('`pinned` OMIS par la page : le store ne le reçoit pas ; envoyé vide : il le reçoit vide', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}strings.json`] });
      const draft = clone(JC_DRAFT);
      draft.intro.en = 'Intro, retouchée';
      for (const v of draft.versions) delete v.pinned;
      await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(calls.save[0].versions.map((v) => 'pinned' in v)).toEqual([false, false]);

      const unpinned = clone(JC_DRAFT);
      unpinned.versions[0].pinned = [];
      delete unpinned.versions[1].pinned;
      await saveGuide(CAT, SLUG, { draft: unpinned, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(calls.save[1].versions.map((v) => v.pinned)).toEqual([[], undefined]);
    });

    it('les vidéos repartent telles quelles, `label` compris', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-10/config.json`] });
      const draft = clone(JC_DRAFT);
      draft.versions[0].videos.push({ platform: 'youtube', id: 'def', title: 'T2', author: 'Au' });
      await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(calls.save[0].versions[0].videos).toEqual([
        { platform: 'youtube', id: 'abc', title: 'T', author: 'Au', label: 'Legacy' },
        { platform: 'youtube', id: 'def', title: 'T2', author: 'Au' },
      ]);
    });

    it('une vidéo Twitch ou Bilibili repart avec sa plateforme ; une quatrième est refusée à l’onglet Vidéos, rien n’est écrit', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-10/config.json`] });
      const draft = clone(JC_DRAFT);
      const twitch = { platform: 'twitch' as const, id: '2222222222', title: 'VOD' };
      const bilibili = {
        platform: 'bilibili' as const,
        id: 'BV11EXHBNEt2',
        title: 'B',
        label: 'CN',
      };
      draft.versions[0].videos.push(twitch, bilibili);
      await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(calls.save[0].versions[0].videos.slice(1)).toEqual([twitch, bilibili]);

      for (const platform of ['vimeo', undefined]) {
        const bad = deps();
        const odd = clone(JC_DRAFT);
        odd.versions[0].videos.push({ platform, id: 'def', title: 'T2' } as never);
        const r = await saveGuide(
          CAT,
          SLUG,
          { draft: odd, meta: metaOf(JC), was: wasOf(JC) },
          bad.fake,
        );
        expect(r).toMatchObject({ ok: false, written: false });
        expect(r.refused).toEqual([
          {
            version: '2026-10',
            tab: 'videos',
            reason: `videos : « ${platform} » n'est pas une plateforme connue`,
          },
        ]);
        expect(bad.calls.save).toEqual([]);
        expect(bad.calls.git).toEqual([]);
      }
    });

    it('une vidéo ajoutée à une version ANCIENNE : le cache rafraîchi part dans le commit du guide', async () => {
      const { calls, fake, refreshed } = deps({ dirty: [`${BASE}versions/2026-05/config.json`] });
      const draft = clone(JC_DRAFT);
      draft.versions[1].videos.push({ platform: 'youtube', id: 'def', title: 'T2', author: 'Au' });
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r).toMatchObject({ ok: true, written: true, refused: [] });
      expect(calls.save[0].versions[1].videos).toEqual([
        { platform: 'youtube', id: 'def', title: 'T2', author: 'Au' },
      ]);
      expect(refreshed.n).toBe(1);
      expect(calls.git).toEqual([
        [
          [`${BASE}versions/2026-05/config.json`, 'data/generated/video-meta.json'],
          'chore(guides): joint-challenge/annihilator',
        ],
      ]);
      expect(r.log).toContain('cache video-meta rafraîchi.');
    });

    it('une vidéo RETIRÉE rafraîchit le cache aussi ; sans vidéo qui bouge, il n’est ni recalculé ni committé', async () => {
      const gone = deps({ dirty: [`${BASE}versions/2026-10/config.json`] });
      const draft = clone(JC_DRAFT);
      draft.versions[0].videos = [];
      await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, gone.fake);
      expect(gone.refreshed.n).toBe(1);
      expect(gone.calls.git[0][0]).toContain('data/generated/video-meta.json');

      const tips = deps({ dirty: [`${BASE}versions/2026-10/tips.json`] });
      const other = clone(JC_DRAFT);
      other.versions[0].tipSections[0].tips[0].en = 'Go faster {B/BT_STAT|ST_SPEED}';
      await saveGuide(CAT, SLUG, { draft: other, meta: metaOf(JC), was: wasOf(JC) }, tips.fake);
      expect(tips.refreshed.n).toBe(0);
      expect(tips.calls.git[0][0]).not.toContain('data/generated/video-meta.json');
    });

    it('le cache des vidéos en échec n’arrête pas le commit du guide ; un store qui refuse ne le recalcule pas', async () => {
      const down = deps({
        dirty: [`${BASE}versions/2026-10/config.json`],
        videoMetaError: 'YouTube API : HTTP 403',
      });
      const draft = clone(JC_DRAFT);
      draft.versions[0].videos.push({ platform: 'youtube', id: 'def', title: 'T2', author: 'Au' });
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, down.fake);
      expect(r).toMatchObject({ ok: true, written: true });
      expect(r.log).toContain(
        'cache video-meta NON rafraîchi (YouTube API : HTTP 403) — `pnpm datagen:video-meta` le rattrapera.',
      );
      expect(down.calls.git[0][0]).not.toContain('data/generated/video-meta.json');

      const refusing = deps({ saveErrors: ['Invalid version key : “2026-99” (YYYY-MM).'] });
      await saveGuide(
        CAT,
        SLUG,
        { draft: clone(draft), meta: metaOf(JC), was: wasOf(JC) },
        refusing.fake,
      );
      expect(refusing.refreshed.n).toBe(0);
    });

    it('une ARCHIVE seule qui bouge : committée, mais le guide n’est pas re-daté', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-05/tips.json`] });
      const draft = clone(JC_DRAFT);
      draft.versions[1].tipSections = [{ tips: [{ en: 'old tip' }] }];
      const r = await saveGuide(CAT, SLUG, { draft, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r.ok).toBe(true);
      expect(calls.stamp).toEqual([]);
      expect(calls.git).toEqual([
        [[`${BASE}versions/2026-05/tips.json`], 'chore(guides): joint-challenge/annihilator'],
      ]);
      expect(r.log).toContain('archives seules : la date du guide ne bouge pas');
    });

    it('rien n’a bougé sur le disque : ni stamp, ni commit — et ce n’est pas une erreur', async () => {
      const { calls, fake } = deps();
      const r = await saveGuide(
        CAT,
        SLUG,
        { draft: clone(JC_DRAFT), meta: metaOf(JC), was: wasOf(JC) },
        fake,
      );
      expect(r).toMatchObject({ ok: true, written: false });
      expect(r.log).toContain('Rien à enregistrer : le disque porte déjà ces valeurs.');
      expect(calls.save).toHaveLength(1);
      expect(calls.stamp).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('le meta : titre, description et `hidden` en UNE écriture, les langues vides retirées', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}meta.json`] });
      const meta = {
        title: { en: 'Annihilator', fr: 'Annihilateur', jp: '   ' },
        description: JC.description,
        hidden: true,
      };
      const r = await saveGuide(CAT, SLUG, { draft: clone(JC_DRAFT), meta, was: wasOf(JC) }, fake);
      expect(r.ok).toBe(true);
      expect(calls.meta).toEqual([
        {
          title: { en: 'Annihilator', fr: 'Annihilateur' },
          description: JC.description,
          hidden: true,
          updating: false,
        },
      ]);
      // Le meta est pertinent : re-daté ; déjà dans les fichiers qui bougent, il ne part qu'une fois.
      expect(calls.stamp).toHaveLength(1);
      expect(calls.git[0][0]).toEqual([`${BASE}meta.json`]);
    });

    it('un refus du store est rendu situé, sans stamp ni commit ; un meta refusé aussi', async () => {
      const { calls, fake } = deps({
        saveErrors: ['Invalid version key : “2026-99” (YYYY-MM).'],
        dirty: [`${BASE}meta.json`],
      });
      const r = await saveGuide(
        CAT,
        SLUG,
        { draft: clone(JC_DRAFT), meta: metaOf(JC), was: wasOf(JC) },
        fake,
      );
      expect(r.ok).toBe(false);
      expect(r.refused).toEqual([
        { version: '2026-99', tab: 'guide', reason: 'Invalid version key : “2026-99” (YYYY-MM).' },
      ]);
      expect(calls.stamp).toEqual([]);
      expect(calls.git).toEqual([]);

      const bad = deps({ metaOk: false });
      const r2 = await saveGuide(
        CAT,
        SLUG,
        { draft: clone(JC_DRAFT), meta: { ...metaOf(JC), hidden: true }, was: wasOf(JC) },
        bad.fake,
      );
      expect(r2.refused).toEqual([{ tab: 'meta', reason: 'meta.json refusé par le store' }]);
      expect(bad.calls.git).toEqual([]);
    });

    it('B66 : `meta.updating` part au store — posé, puis retiré quand la page le décoche', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}meta.json`] });
      const r = await saveGuide(
        CAT,
        SLUG,
        { draft: clone(JC_DRAFT), meta: { ...metaOf(JC), updating: true }, was: wasOf(JC) },
        fake,
      );
      expect(r.ok).toBe(true);
      expect(calls.meta).toEqual([
        { title: JC.title, description: JC.description, hidden: false, updating: true },
      ]);

      // Le disque le porte : décoché, le store reçoit `false` et retire la clé
      // (`emptyMetaValue`, cf. guide-store.meta.test.ts).
      const on = { ...JC, updating: true };
      const off = deps({ dirty: [`${BASE}meta.json`] });
      off.fake.guides = () => [on];
      const r2 = await saveGuide(
        CAT,
        SLUG,
        { draft: clone(JC_DRAFT), meta: metaOf(JC), was: wasOf(on) },
        off.fake,
      );
      expect(r2.ok).toBe(true);
      expect(off.calls.meta).toEqual([
        { title: JC.title, description: JC.description, hidden: false, updating: false },
      ]);
    });

    it('B66 : une version cochée « cachée » part au store avec `hidden` ; la récente re-date, une archive non', async () => {
      const { calls, fake } = deps({ dirty: [`${BASE}versions/2026-10/version.json`] });
      const d = clone(JC_DRAFT);
      d.versions[0].hidden = true;
      const r = await saveGuide(CAT, SLUG, { draft: d, meta: metaOf(JC), was: wasOf(JC) }, fake);
      expect(r.ok).toBe(true);
      expect(calls.save[0].versions.map((v) => v.hidden)).toEqual([true, undefined]);
      expect(calls.meta).toEqual([]); // le meta n'a pas bougé
      // `version.json` de la version la plus récente : pertinent (la règle du stamp).
      expect(calls.stamp).toHaveLength(1);

      // Une ARCHIVE cachée : écrite et committée, le guide n'est pas re-daté.
      const old = deps({ dirty: [`${BASE}versions/2026-05/version.json`] });
      const d2 = clone(JC_DRAFT);
      d2.versions[1].hidden = true;
      const r2 = await saveGuide(
        CAT,
        SLUG,
        { draft: d2, meta: metaOf(JC), was: wasOf(JC) },
        old.fake,
      );
      expect(r2.ok).toBe(true);
      expect(old.calls.save[0].versions.map((v) => v.hidden)).toEqual([undefined, true]);
      expect(old.calls.stamp).toEqual([]);
      expect(old.calls.git[0][0]).toEqual([`${BASE}versions/2026-05/version.json`]);

      // Autre chose que `true` : la version reste visible.
      const loose = deps();
      const d3 = clone(JC_DRAFT) as unknown as { versions: Record<string, unknown>[] };
      d3.versions[0].hidden = 'yes';
      await saveGuide(CAT, SLUG, { draft: d3, meta: metaOf(JC), was: wasOf(JC) }, loose.fake);
      expect(loose.calls.save[0].versions[0]).not.toHaveProperty('hidden');
    });

    describe('F33 — un guild raid', () => {
      const G = 'guild-raid';
      const S = 'frost-legion';
      const RBASE = 'src/app/[lang]/guides/_contents/guild-raid/frost-legion/';
      const send = (draft: GuideDraft, fake: GuidesDeps) =>
        saveGuide(G, S, { draft, meta: metaOf(GR), was: wasOf(GR) }, fake);
      const current = (d: GuideDraft) => d.versions[0].raid as RaidTemplateDraft;

      it('la version retouchée part au store, contrôlée ; les autres sont celles du disque ; un commit', async () => {
        const { calls, fake } = deps({ dirty: [`${RBASE}versions/2026-09/main.json`] });
        const draft = clone(GR_DRAFT);
        current(draft).teams[0].builds[0].stats = { spd: '170', trans: '6' };
        current(draft).teams[0].geas.malus = ['3', '2'];
        // Ce que la page renvoie d'une version en lecture ne compte pas.
        draft.versions[2].raid = { legacy: [], files: {} };
        const r = await send(draft, fake);
        expect(r).toMatchObject({ ok: true, written: true, refused: [] });
        const sent = calls.save[0];
        expect((sent.versions[0].raid as RaidTemplateDraft).teams[0]).toMatchObject({
          geas: { bonus: ['1'], malus: ['3', '2'] },
          builds: [{ character: 'Aer', stats: { spd: '170', trans: '6' } }],
        });
        // 2025-11 n'a pas bougé : celle du disque, son geas hors pool compris, sans refus.
        expect(sent.versions[1].raid).toEqual(GR_DRAFT.versions[1].raid);
        // 2025-05, ancien format : celle du disque, pas celle de la page.
        expect(sent.versions[2].raid).toEqual(GR_DRAFT.versions[2].raid);
        expect(calls.stamp).toEqual([[`${RBASE}meta.json`, '2026-10-11']]);
        expect(calls.git).toEqual([
          [
            [`${RBASE}versions/2026-09/main.json`, `${RBASE}meta.json`],
            'chore(guides): guild-raid/frost-legion',
          ],
        ]);
      });

      it('les refus sont situés à la version, à la phase, à l’équipe, au champ — et rien n’est écrit', async () => {
        const { calls, fake } = deps();
        const draft = clone(GR_DRAFT);
        const raid = current(draft);
        raid.main = 'guild_raid:NOPE';
        raid.bossA.recommended[0].characters = ['Nobody'];
        raid.bossB.slots = [['Aer'], []];
        raid.teams[0].title = { en: ' ' };
        raid.teams[0].slots = [['Aer'], ['Alice'], ['Aer'], ['Alice'], ['Aer']];
        raid.teams[0].geas.bonus = ['1', '9'];
        raid.teams[0].builds[0].equipment = { weapon: ['{I-W/No Such Blade}'] };
        raid.teams[0].notes = [
          { p: { en: 'Bad {B/NOPE_TAG}' } },
          { turnOrder: [{ character: 'Aer', speed: 166 }] } as never,
        ];
        const r = await send(draft, fake);
        expect(r.ok).toBe(false);
        expect(r.refused.map((x) => [x.version, x.tab, x.index, x.field, x.reason])).toEqual([
          ['2026-09', 'battle', undefined, 'main', 'combat inconnu : « guild_raid:NOPE »'],
          ['2026-09', 'phase1', 0, 'recommended', 'hors du roster : « Nobody »'],
          ['2026-09', 'phase1', 1, 'slots', 'poste 2 vide'],
          ['2026-09', 'phase2', 0, 'title', 'équipe sans titre'],
          [
            '2026-09',
            'phase2',
            0,
            'geas',
            'geas 9 hors du pool déblocable des sous-boss de la version',
          ],
          [
            '2026-09',
            'phase2',
            0,
            'build.0',
            expect.stringMatching(/^weapon : tag inconnu \{I-W\/No Such Blade\}/),
          ],
          ['2026-09', 'phase2', 0, 'note.0', expect.stringMatching(/tag inconnu \{B\/NOPE_TAG\}/)],
          [
            '2026-09',
            'phase2',
            0,
            'note.1',
            'bloc turnOrder : l’ordre de jeu se lit dans les builds',
          ],
          ['2026-09', 'phase2', 0, 'slots', 'plus de 4 postes'],
        ]);
        expect(calls.save).toEqual([]);
        expect(calls.git).toEqual([]);
      });

      it('une ancienne version au gabarit, retouchée, est contrôlée à son tour : son geas hors pool se refuse', async () => {
        const { calls, fake } = deps();
        const draft = clone(GR_DRAFT);
        (draft.versions[1].raid as RaidTemplateDraft).teams[0].title = { en: 'Burn v2' };
        const r = await send(draft, fake);
        expect(r.refused).toEqual([
          {
            version: '2025-11',
            tab: 'phase2',
            index: 0,
            field: 'geas',
            reason: 'geas 9 hors du pool déblocable des sous-boss de la version',
          },
        ]);
        expect(calls.save).toEqual([]);
      });

      it('un texte déjà sur le disque n’est pas recontrôlé ; retouché, il l’est', async () => {
        const { calls, fake } = deps({ dirty: [`${RBASE}versions/2026-09/subA.json`] });
        const draft = clone(GR_DRAFT);
        // La version bouge ailleurs : la note aux balises divergentes passe telle quelle.
        current(draft).bossA.slots = [['Alice']];
        expect((await send(draft, fake)).refused).toEqual([]);
        expect(calls.save).toHaveLength(1);
        // La même note retouchée : la parité des balises se contrôle.
        current(draft).bossA.notes[0].fr = 'y';
        const r = await send(draft, fake);
        expect(r.refused).toEqual([
          {
            version: '2026-09',
            tab: 'phase1',
            index: 0,
            field: 'notes',
            reason: expect.stringMatching(/fr : balises « aucune », « en » porte « \{P\/Aer\} »/),
          },
        ]);
        expect(calls.save).toHaveLength(1);
      });

      it('rien n’a bougé : rien à committer, et la version à l’ancien format ne se refuse jamais', async () => {
        const { calls, fake } = deps({ dirty: [] });
        const r = await send(clone(GR_DRAFT), fake);
        expect(r).toMatchObject({ ok: true, written: false, refused: [] });
        expect(calls.save[0]).toEqual(GR_DRAFT);
        expect(calls.git).toEqual([]);
      });

      it('une vidéo d’équipe ajoutée rafraîchit le cache des métadonnées', async () => {
        const { fake, refreshed } = deps({ dirty: [`${RBASE}versions/2026-09/main.json`] });
        const draft = clone(GR_DRAFT);
        current(draft).teams[0].video = { platform: 'youtube', id: 'abc', title: 'T', author: 'A' };
        expect((await send(draft, fake)).ok).toBe(true);
        expect(refreshed.n).toBe(1);
      });
    });

    it('un guide inconnu ou une catégorie non éditable : refusés sans rien lire', async () => {
      const { calls, fake } = deps();
      expect((await saveGuide('monad-gate', 'depth1', {}, fake)).log).toEqual([
        'catégorie non éditable : monad-gate.',
      ]);
      expect((await saveGuide(CAT, 'nope', {}, fake)).log).toEqual([
        'guide inconnu : joint-challenge/nope.',
      ]);
      expect(calls.save).toEqual([]);
    });
  });

  describe('addGuideVersionAction', () => {
    it('écrit la version et rend le brouillon relu — SANS committer', async () => {
      const { calls, fake } = deps();
      const r = await addGuideVersionAction(
        'joint-challenge',
        'annihilator',
        ' 2026-11 ',
        '2026-10',
        undefined,
        fake,
      );
      expect(r.ok).toBe(true);
      expect(r.version).toBe('2026-11');
      expect(r.draft).toEqual(JC_DRAFT);
      expect(r.log[0]).toMatch(/pas committée/);
      expect(calls.add).toEqual([['2026-11', '2026-10']]);
      expect(calls.git).toEqual([]);
      expect(calls.stamp).toEqual([]);
    });

    it('le nom : celui de la source gardé, un autre traduit, vide retiré', async () => {
      const { calls, fake } = deps();
      const label = { en: 'Legacy', fr: 'Ancienne' };
      const named = { ...fake, draft: () => ({ ...JC_DRAFT, versions: [{ ...JC_DRAFT.versions[0], key: '2026-10', labelOverride: label }] }) }; // prettier-ignore
      const add = (name: string, d = named) =>
        addGuideVersionAction('joint-challenge', 'annihilator', '2026-11', '2026-10', name, d);
      await add(' Legacy ');
      await add('');
      expect(calls.translate).toEqual([]);
      expect((await add('Winter')).log[1]).toBe('nom : en « Winter », fr « Traduit »');
      const failed = { ...named, translate: async () => ({ error: 'pas de clé' }) };
      expect((await add('Winter', failed)).log[1]).toContain('en anglais seulement : pas de clé');
      expect(calls.translate).toEqual([['Winter']]);
      expect(calls.add).toEqual([
        ['2026-11', '2026-10'],
        ['2026-11', '2026-10', null],
        ['2026-11', '2026-10', { en: 'Winter', fr: 'Traduit' }],
        ['2026-11', '2026-10', { en: 'Winter' }],
      ]);
    });

    it('les refus du store sont rendus tels quels', async () => {
      const { calls, fake } = deps({ addErrors: ['Version 2026-10 already exists.'] });
      const r = await addGuideVersionAction(
        'joint-challenge',
        'annihilator',
        '2026-10',
        '',
        'Winter',
        fake,
      );
      expect(r).toEqual({ ok: false, log: ['Version 2026-10 already exists.'] });
      // Refusée, elle n'a rien coûté au traducteur (R-576).
      expect(calls.translate).toEqual([]);
    });
  });

  describe('Dimensional Singularity — vidéos par combinaison boss × EX Buff (C29)', () => {
    const DS = guide('dimensional-singularity', 'verdandi-light', { bossId: '60000011' });
    const COMBOS = singularityExCombos('60000011').map((c) => c.target.id);
    type V = GuideDraft['versions'][number]['videos'][number];
    const dsVersion = (videos: V[]) => ({
      key: '',
      bossId: '60000011',
      tipSections: [],
      notes: [],
      recommended: [],
      recoSections: [],
      teams: [],
      videos,
    });
    const PRE: V = { platform: 'youtube', id: 'pre', title: 'Old run' };
    const DS_DRAFT: GuideDraft = { intro: { en: 'Intro' }, versions: [dsVersion([PRE])] };
    const dsDeps = (over: Parameters<typeof deps>[0] = {}) => {
      const d = deps({
        dirty: [
          'src/app/[lang]/guides/_contents/dimensional-singularity/verdandi-light/content.json',
        ],
        ...over,
      });
      d.fake = {
        ...d.fake,
        guides: () => [DS],
        draft: () => clone(DS_DRAFT),
        monsters: () => [{ id: '60000011', label: 'Verdandi' }],
      };
      return d;
    };
    const save = (videos: V[], fake: GuidesDeps) =>
      saveGuide(
        'dimensional-singularity',
        'verdandi-light',
        {
          draft: { intro: { en: 'Intro' }, versions: [dsVersion(videos)] },
          meta: metaOf(DS),
          was: { draft: clone(DS_DRAFT), meta: metaOf(DS) },
        },
        fake,
      );
    const yt = (id: string, ex?: string): V => ({
      platform: 'youtube',
      id,
      title: id,
      ...(ex ? { ex } : {}),
    });

    it('la donnée : Verdandi porte une combinaison, Striker (l’EX de son donjon) ; `healer` n’en est pas une', () => {
      expect(COMBOS).toEqual(['striker']);
      expect(COMBOS).not.toContain('healer');
    });

    it('un `ex` qui n’est pas une cible connue : refusé, situé, rien n’est écrit', async () => {
      const { calls, fake } = dsDeps();
      const r = await save([PRE, yt('a', 'banana')], fake);
      expect(r.ok).toBe(false);
      expect(r.refused).toEqual([
        {
          version: '',
          tab: 'videos',
          index: 1,
          field: 'ex',
          reason: expect.stringContaining("« banana » n'est pas une cible d'EX Buff connue"),
        },
      ]);
      expect(calls.save).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('plusieurs vidéos d’une même combinaison : permises, écrites avec leur `ex`', async () => {
      const { calls, fake, refreshed } = dsDeps();
      // `ranger` : cible connue, plus une combinaison de Verdandi depuis le 09/12 (gardée).
      const videos = [PRE, yt('a', COMBOS[0]), yt('b', COMBOS[0]), yt('c', 'ranger')];
      const r = await save(videos, fake);
      expect(r.refused).toEqual([]);
      expect(r.ok).toBe(true);
      expect(calls.save[0].versions[0].videos).toEqual(videos);
      // Le reste du flux ne change pas : le cache des vidéos, UN commit `chore(guides): …`.
      expect(refreshed.n).toBe(1);
      expect(calls.git.map(([, m]) => m)).toEqual([
        'chore(guides): dimensional-singularity/verdandi-light',
      ]);
    });

    it('la même vidéo deux fois (même plateforme, même id) : refusée', async () => {
      const { calls, fake } = dsDeps();
      const r = await save([PRE, yt('a', COMBOS[0]), yt('a', 'ranger')], fake);
      expect(r.refused).toEqual([
        {
          version: '',
          tab: 'videos',
          index: 2,
          reason: 'vidéo en double : youtube a (déjà en position 2)',
        },
      ]);
      expect(calls.save).toEqual([]);
    });

    it('une cible connue sortie de la rotation du boss : GARDÉE', async () => {
      const { calls, fake } = dsDeps();
      const r = await save([PRE, yt('g', 'healer')], fake);
      expect(r.ok).toBe(true);
      expect(calls.save[0].versions[0].videos[1]).toEqual(yt('g', 'healer'));
    });

    it('`ex` hors d’une catégorie DS : refusé', async () => {
      const { calls, fake } = deps();
      const draft = clone(JC_DRAFT);
      (draft.versions[0].videos[0] as V).ex = 'fire';
      const r = await saveGuide(
        'joint-challenge',
        'annihilator',
        { draft, meta: metaOf(JC), was: wasOf(JC) },
        fake,
      );
      expect(r.refused).toEqual([
        {
          version: '2026-10',
          tab: 'videos',
          index: 0,
          field: 'ex',
          reason: 'ex : réservé aux guides Dimensional Singularity',
        },
      ]);
      expect(calls.save).toEqual([]);
    });

    it('guideDraftState : les combinaisons de chaque boss de la rotation, dérivées de la donnée', async () => {
      const { fake } = dsDeps();
      const s = (await guideDraftState('dimensional-singularity', 'verdandi-light', fake)) as {
        options: {
          exSlots: Record<string, { target: string; label: string; icon: string }[]>;
          exTargets: string[];
        };
      };
      expect(s.options.exSlots['60000011'].map((x) => x.target)).toEqual(COMBOS);
      expect(s.options.exSlots['60000011'][0].icon).toMatch(
        /^\/images\/ui\/(elem|class)\/IG_Turn_/,
      );
      expect(s.options.exTargets).toContain('healer');
    });

    it('guidesOverview : la couverture par boss, une combinaison couverte dès une vidéo', () => {
      const { fake } = dsDeps();
      fake.draft = () => ({
        intro: { en: 'Intro' },
        versions: [dsVersion([PRE, yt('a', COMBOS[0]), yt('b', COMBOS[0]), yt('g', 'healer')])],
      });
      const row = guidesOverview(fake).categories[0].guides[0];
      expect(row.ex).toMatchObject({ covered: 1, total: COMBOS.length });
      expect(row.ex!.slots.map((x) => [x.target, x.videos])).toEqual(
        COMBOS.map((t, i) => [t, i === 0 ? 2 : 0]),
      );
      // Hors DS, pas de couverture.
      expect(
        guidesOverview(deps().fake).categories.every((c) => c.guides.every((g) => !g.ex)),
      ).toBe(true);
    });
  });
});

describe('generalGuideState, saveGeneralGuide, importContributionAction — les guides généraux, tout injecté', () => {
  const guide = (slug: string, over: Partial<Guide> = {}): Guide =>
    ({
      category: 'general-guides',
      slug,
      title: { en: `${slug} title` },
      description: { en: `${slug} desc` },
      icon: 'I',
      author: 'Shiraen',
      updated: '2026-10-01',
      versions: [],
      ...over,
    }) as Guide;
  const PL = guide('premium-limited', { updated: '2026-10-07' });
  const FREE = guide('free-heroes-start-banner');
  const SHOP = guide('shop-purchase-priorities');
  const CF = guide('core-fusion');
  const FAQ = guide('beginner-faq');
  const JC = guide('annihilator', {
    category: 'joint-challenge',
    bossId: '4318062',
  } as Partial<Guide>);
  const ROSTER = [
    { id: '2000055', name: 'Aer', element: 'fire', class: 'striker', subClass: '', rarity: 3 },
    { id: '2000002', name: 'Alice', element: 'earth', class: 'mage', subClass: '', rarity: 3 },
    { id: '2000009', name: 'Mene', element: 'water', class: 'healer', subClass: '', rarity: 2 },
  ];
  const STEPS: Record<number, { value: number; label: string }[]> = {
    3: [
      { value: 3, label: '3★' },
      { value: 4, label: '4★' },
      { value: 6, label: '5★' },
      { value: 9, label: '6★' },
    ],
    2: [
      { value: 2, label: '2★' },
      { value: 3, label: '3★' },
      { value: 4, label: '4★' },
      { value: 6, label: '5★' },
      { value: 9, label: '6★' },
    ],
  };
  const impact = () =>
    Object.fromEntries(['3', '4', '5', '6'].map((s) => [s, { pve: '', pvp: '' }])) as Record<
      '3' | '4' | '5' | '6',
      { pve: string; pvp: string }
    >;
  const emptyOrder = () => ({ first: [], second: [], third: [], transcend: [] });
  const PL_DATA: PremiumLimitedData = {
    reviews: {
      premium: [
        {
          name: 'Aer',
          review: { en: 'Fast {B/BT_STAT|ST_SPEED}', fr: 'Vite' },
          recommendedPve: '4 to 5',
          recommendedPvp: 'Any',
          impact: { ...impact(), '5': { pve: '4', pvp: '3' } },
        },
      ],
      limited: [],
    },
    priorities: {
      premium: { ...emptyOrder(), first: [{ name: 'Aer', stars: 3 }] },
      limited: emptyOrder(),
    },
  };
  const FREE_DATA: FreeHeroesData = {
    sources: [
      {
        source: { en: 'Start Dash' },
        entries: [
          { names: ['Aer', 'Alice'], pickType: 'one' as const, reason: { en: 'Pick one' } },
        ],
      },
    ],
    custom: { picks: [{ names: ['Aer'], reason: { en: 'Fast' } }], notRecommended: ['Mene'] },
  };
  const SHOP_DATA: ShopPrioritiesEditData = {
    derived: [
      {
        key: 'guild',
        currency: { name: { en: 'Guild Coin' }, icon: 'TI_Guild' },
        rows: [
          {
            key: 'guild/gold-10000/daily',
            name: { en: '10,000 Gold' },
            icon: 'CM_TopMenu_Gold',
            iconKind: 'item' as const,
            grade: 'normal',
            gives: 10000,
            cost: 20,
            limit: { count: 5, period: 'daily' },
            priority: 'A' as const,
          },
          {
            key: 'guild/item-20001/daily',
            name: { en: 'Sandwich' },
            icon: 'TI_Item_Growth_Potion_01',
            iconKind: 'item' as const,
            grade: 'normal',
            gives: 1,
            cost: 10,
            limit: { count: 0, period: 'daily' },
          },
        ],
      },
    ],
    editorial: {
      shopNotes: { joint: { en: 'Save purchases' } },
      textShops: { supply: { paragraphs: [{ en: 'Buy the module' }] } },
      eventItems: [{ name: 'Cosmetic', priority: 'S' as const, label: { en: 'Cosmetic' } }],
      resourceItems: [],
    },
  };
  // Core Fusion : dans ce faux, Aer et Alice sont les fusions du jeu (niveaux 1 à 5).
  const FUSIONS = [
    { name: 'Aer', id: '2000055', levels: [1, 2, 3, 4, 5] },
    { name: 'Alice', id: '2000002', levels: [1, 2, 3, 4, 5] },
  ];
  const CF_DATA: CoreFusionData = {
    reviews: [
      {
        name: 'Aer',
        review: { en: 'Full rework {B/BT_STAT|ST_SPEED}', fr: 'Refonte' },
        recommendedLevels: [3, 5],
        changes: { s1: { en: 'New S1' }, passive: { en: 'New passive' } },
      },
    ],
    priorities: {
      first: [
        { name: 'Aer', stars: 3, op: '>' },
        { name: 'Alice', stars: 3, op: null },
      ],
      second: [],
      third: [],
    },
  };
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
  const CF_DIR = 'src/app/[lang]/guides/_contents/general-guides/core-fusion';
  const PL_DIR = 'src/app/[lang]/guides/_contents/general-guides/premium-limited';
  const SHOP_DIR = 'src/app/[lang]/guides/_contents/general-guides/shop-purchase-priorities';

  function deps(
    over: {
      dirty?: Record<string, string[]>;
      errors?: string[];
      imported?: { ok: true; summary: string } | { ok: false; errors: string[] };
      stamped?: boolean;
      loadThrows?: boolean;
    } = {},
  ) {
    const calls = {
      savePL: [] as unknown[],
      saveFree: [] as unknown[],
      saveShop: [] as unknown[],
      saveCF: [] as unknown[],
      imports: [] as unknown[],
      dirty: [] as string[],
      stamp: [] as [string, string][],
      git: [] as [string[], string][],
    };
    const fake: GeneralGuidesDeps = {
      guides: () => [PL, FREE, SHOP, CF, FAQ, JC],
      roster: () => ROSTER,
      refs: () => ({}) as InlineRefs,
      steps: (rarity) => STEPS[rarity] ?? [],
      buckets: () => ({ premium: ['Aer', 'Mene'], limited: ['Alice'] }),
      fusions: () => FUSIONS,
      customPool: () => [
        { name: 'Aer', rarity: 3 },
        { name: 'Alice', rarity: 3 },
        { name: 'Mene', rarity: 3 },
      ],
      loadPremiumLimited: () => {
        if (over.loadThrows) throw new Error('premium-reviews.json illisible');
        return clone(PL_DATA);
      },
      loadFreeHeroes: () => clone(FREE_DATA),
      loadShopPriorities: () => clone(SHOP_DATA),
      loadCoreFusion: () => clone(CF_DATA),
      saveCoreFusion: async (d) => {
        calls.saveCF.push(d);
        return over.errors ?? [];
      },
      savePremiumLimited: async (d) => {
        calls.savePL.push(d);
        return over.errors ?? [];
      },
      saveFreeHeroes: async (d) => {
        calls.saveFree.push(d);
        return over.errors ?? [];
      },
      saveShopPriorities: async (d) => {
        calls.saveShop.push(d);
        return over.errors ?? [];
      },
      importContribution: async (raw) => {
        calls.imports.push(raw);
        return (
          over.imported ?? {
            ok: true,
            summary: 'Premium & Limited — review › premium › Aer: edited.',
          }
        );
      },
      dirty: (path) => {
        calls.dirty.push(path);
        return over.dirty?.[path] ?? [];
      },
      stamp: async (path, date) => {
        calls.stamp.push([path, date]);
        return over.stamped ?? true;
      },
      today: () => '2026-10-11',
      commitPaths: (paths, message) => {
        calls.git.push([paths, message]);
        return { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, fake };
  }

  describe('generalGuideState', () => {
    it('un slug inconnu, un général dont le contenu est en code, des données illisibles : `error`', () => {
      const { fake } = deps();
      expect(generalGuideState('nope', fake)).toEqual({
        error: 'guide général non éditable, contenu en code : nope',
      });
      expect(generalGuideState('beginner-faq', fake)).toEqual({
        error: 'guide général non éditable, contenu en code : beginner-faq',
      });
      const gone = deps();
      gone.fake.guides = () => [FREE];
      expect(generalGuideState('premium-limited', gone.fake)).toEqual({
        error: 'guide inconnu : general-guides/premium-limited',
      });
      expect(generalGuideState('premium-limited', deps({ loadThrows: true }).fake)).toEqual({
        error: 'données illisibles : premium-reviews.json illisible',
      });
    });

    it('Premium & Limited : ce que le scan en sait, la forme, les données du store, les paliers de chaque perso, les persos attendus par bucket', () => {
      const out = generalGuideState('premium-limited', deps().fake);
      if ('error' in out) throw new Error(out.error);
      expect(out.guide).toEqual({
        category: 'general-guides',
        slug: 'premium-limited',
        label: 'General Guides',
        title: 'premium-limited title',
        updated: '2026-10-07',
        icon: 'I',
        author: 'Shiraen',
        hidden: false,
        versions: [],
      });
      expect(out.spec.kind).toBe('premium-limited');
      expect(out.spec.versioned).toBe(false);
      expect(out.spec.tabs.map((t) => t.id)).toEqual([
        'premium-reviews',
        'premium-priorities',
        'limited-reviews',
        'limited-priorities',
      ]);
      expect(out.data).toEqual(PL_DATA);
      expect(out.options.rosters).toEqual({ premium: ['Aer', 'Mene'], limited: ['Alice'] });
      expect(out.options.roster.map((c) => c.name)).toEqual(['Aer', 'Alice', 'Mene']);
      expect(out.options.steps['2000055'].map((s) => s.label)).toEqual(['3★', '4★', '5★', '6★']);
      expect(out.options.steps['2000009']).toHaveLength(5);
      expect(out.langs.shown).toHaveLength(6);
      expect(out.siteBase).toMatch(/\/en\/guides$/);
    });

    it('Free Heroes et Shop : leur forme sur leurs données ; pas de paliers', () => {
      const free = generalGuideState('free-heroes-start-banner', deps().fake);
      if ('error' in free) throw new Error(free.error);
      expect(free.spec.tabs.map((t) => t.id)).toEqual(['sources', 'custom']);
      expect(free.data).toEqual(FREE_DATA);
      expect(free.options.steps).toEqual({});
      expect(free.options.rosters).toEqual({});
      expect(free.options.levels).toEqual({});
      // Le pool à trier de l'onglet Custom Banner (`pool` du bloc `heroes`).
      expect(free.options.pools.custom?.map((h) => h.name)).toEqual(['Aer', 'Alice', 'Mene']);
      const shop = generalGuideState('shop-purchase-priorities', deps().fake);
      if ('error' in shop) throw new Error(shop.error);
      // La note de `joint` : son shop n'est pas dans les dérivés, elle a son onglet.
      expect(shop.spec.tabs.map((t) => t.id)).toEqual([
        'guild',
        'event',
        'resource',
        'supply',
        'joint',
      ]);
      expect(shop.data).toEqual(SHOP_DATA);
    });

    it('Core Fusion : la forme de Premium & Limited sans bucket — Reviews et Priorités —, les fusions du jeu attendues, leurs niveaux de fusion, les paliers', () => {
      const out = generalGuideState('core-fusion', deps().fake);
      if ('error' in out) throw new Error(out.error);
      expect(out.spec.kind).toBe('core-fusion');
      expect(out.spec.tabs.map((t) => t.id)).toEqual(['reviews', 'priorities']);
      expect(out.data).toEqual(CF_DATA);
      expect(out.options.rosters).toEqual({ 'core-fusion': ['Aer', 'Alice'] });
      expect(out.options.levels).toEqual({
        '2000055': [1, 2, 3, 4, 5],
        '2000002': [1, 2, 3, 4, 5],
      });
      expect(out.options.steps['2000055'].map((s) => s.value)).toEqual([3, 4, 6, 9]);
    });

    it('la vue d’ensemble : un général à fragment éditable a un bouton — Core Fusion compris —, les dix autres sont « contenu en code »', () => {
      const disk: GuidesDisk = {
        guides: () => [PL, CF, FAQ, JC],
        draft: () => ({ intro: { en: '' }, versions: [] }),
        config: () => undefined,
        groups: () => [],
        dungeons: () => [],
        monsters: () => [{ id: '4318062', label: 'Annihilator' }],
        roster: () => ROSTER,
        refs: () => ({}) as InlineRefs,
        pins: async () => [],
        geas: () => [],
      };
      const by = Object.fromEntries(guidesOverview(disk).categories.map((c) => [c.slug, c]));
      expect(by['general-guides'].editable).toBe(true);
      expect(
        Object.fromEntries(by['general-guides'].guides.map((g) => [g.slug, g.editable])),
      ).toEqual({ 'premium-limited': true, 'core-fusion': true, 'beginner-faq': false });
      expect(by['joint-challenge'].guides[0].editable).toBe(true);
    });
  });

  describe('saveGeneralGuide', () => {
    it('`was` différent du disque : `stale`, rien n’est écrit ni committé', async () => {
      const { calls, fake } = deps();
      const was = clone(PL_DATA);
      was.reviews.premium[0].review.en = 'autre';
      const r = await saveGeneralGuide('premium-limited', { data: clone(PL_DATA), was }, fake);
      expect(r).toMatchObject({ ok: false, stale: true, written: false });
      expect(r.refused).toEqual([
        { tab: 'guide', reason: 'le disque a changé depuis le chargement' },
      ]);
      expect(calls.savePL).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('les refus sont SITUÉS à l’onglet et à la clé du champ — et rien n’est écrit', async () => {
      const { calls, fake } = deps();
      const data = clone(PL_DATA);
      data.reviews.premium[0].review = { en: 'Bad {B/NOPE_TAG}' };
      data.reviews.premium[0].impact['4'].pve = '7';
      data.reviews.limited.push({
        name: 'Nobody',
        review: { en: 'Unknown hero' },
        recommendedPve: '',
        recommendedPvp: '',
        impact: impact(),
      });
      data.priorities.premium.first[0].stars = 5;
      data.priorities.limited.transcend.push({ name: 'Alice', stars: 9 });
      const r = await saveGeneralGuide('premium-limited', { data, was: clone(PL_DATA) }, fake);
      expect(r.ok).toBe(false);
      expect(r.refused).toEqual([
        {
          tab: 'premium-reviews',
          key: 'reviews.premium.0.review',
          reason: expect.stringMatching(/tag inconnu \{B\/NOPE_TAG\}/),
        },
        {
          tab: 'premium-reviews',
          key: 'reviews.premium.0.impact',
          reason: 'impact 4★ : une note de 1 à 5, ou rien',
        },
        {
          tab: 'premium-priorities',
          key: 'priorities.premium.first.0.stars',
          reason: '« 5 » n’est pas un palier plein — attendu 3 (3★), 4 (4★), 6 (5★), 9 (6★)',
        },
        {
          tab: 'limited-reviews',
          key: 'reviews.limited.0.name',
          reason: 'hors du roster : « Nobody »',
        },
      ]);
      expect(r.log.filter((l) => l.startsWith('REFUSÉ'))).toHaveLength(4);
      expect(calls.savePL).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('un perso « pas encore sorti » passe sans le roster ; la review anglaise reste requise', async () => {
      const { calls, fake } = deps({ dirty: { [PL_DIR]: [`${PL_DIR}/premium-reviews.json`] } });
      const data = clone(PL_DATA);
      data.reviews.limited.push({
        name: 'Future Hero',
        unreleased: true,
        review: { en: 'Soon' },
        recommendedPve: '',
        recommendedPvp: '',
        impact: impact(),
      } as never);
      const r = await saveGeneralGuide('premium-limited', { data, was: clone(PL_DATA) }, fake);
      expect(r.refused).toEqual([]);
      expect(r.ok).toBe(true);
      const sent = calls.savePL[0] as typeof PL_DATA & {
        reviews: { limited: { name: string; unreleased?: boolean }[] };
      };
      expect(sent.reviews.limited[0]).toMatchObject({ name: 'Future Hero', unreleased: true });
      // Les reviews partent normalisées (la grille d'impact entière), les priorités telles quelles.
      expect(Object.keys(sent.reviews.limited[0].impact)).toEqual(['3', '4', '5', '6']);
      expect(sent.priorities).toEqual(PL_DATA.priorities);

      const noEn = clone(PL_DATA);
      noEn.reviews.premium[0].review = { fr: 'Sans anglais' };
      const r2 = await saveGeneralGuide(
        'premium-limited',
        { data: noEn, was: clone(PL_DATA) },
        fake,
      );
      expect(r2.refused[0]).toMatchObject({
        tab: 'premium-reviews',
        key: 'reviews.premium.0.review',
      });
    });

    it('écrit par le store, re-date le meta, et committe les fichiers qui ont bougé PLUS le meta — un commit', async () => {
      const { calls, fake } = deps({
        dirty: {
          [PL_DIR]: [`${PL_DIR}/premium-reviews.json`, `${PL_DIR}/premium-priorities.json`],
        },
      });
      const data = clone(PL_DATA);
      data.reviews.premium[0].review.en = 'Faster {B/BT_STAT|ST_SPEED}';
      const r = await saveGeneralGuide('premium-limited', { data, was: clone(PL_DATA) }, fake);
      expect(r).toMatchObject({ ok: true, written: true, stale: false, refused: [] });
      expect(calls.dirty).toEqual([PL_DIR]);
      expect(calls.stamp).toEqual([[`${PL_DIR}/meta.json`, '2026-10-11']]);
      expect(calls.git).toEqual([
        [
          [
            `${PL_DIR}/premium-reviews.json`,
            `${PL_DIR}/premium-priorities.json`,
            `${PL_DIR}/meta.json`,
          ],
          'chore(guides): general-guides/premium-limited',
        ],
      ]);
      expect(r.log).toContain('meta.updated : 2026-10-11');
    });

    it('rien n’a bougé sur le disque : ni stamp, ni commit — et ce n’est pas une erreur', async () => {
      const { calls, fake } = deps();
      const r = await saveGeneralGuide(
        'premium-limited',
        { data: clone(PL_DATA), was: clone(PL_DATA) },
        fake,
      );
      expect(r).toMatchObject({ ok: true, written: false });
      expect(r.log).toContain('Rien à enregistrer : le disque porte déjà ces valeurs.');
      expect(calls.savePL).toHaveLength(1);
      expect(calls.stamp).toEqual([]);
      expect(calls.git).toEqual([]);
    });

    it('Free Heroes : les sources contrôlées (libellé anglais, au moins un héros du roster, le type de choix), la raison vide écrite vide', async () => {
      const { calls, fake } = deps();
      const data = clone(FREE_DATA);
      data.sources.push({
        source: { fr: 'Sans anglais' },
        entries: [{ names: ['Aer', 'Nobody'], pickType: 'deux' as never, reason: { en: '' } }],
      });
      const r = await saveGeneralGuide(
        'free-heroes-start-banner',
        { data, was: clone(FREE_DATA) },
        fake,
      );
      expect(r.refused).toEqual([
        {
          tab: 'sources',
          key: 'sources.1.source',
          reason: 'pas de texte « en », la langue de repli',
        },
        { tab: 'sources', key: 'sources.1.entries.0.names', reason: 'hors du roster : « Nobody »' },
        { tab: 'sources', key: 'sources.1.entries.0.pickType', reason: 'choix inconnu : « deux »' },
      ]);
      expect(calls.saveFree).toEqual([]);

      const ok = deps({
        dirty: {
          'src/app/[lang]/guides/_contents/general-guides/free-heroes-start-banner': ['x.json'],
        },
      });
      const good = clone(FREE_DATA);
      good.sources[0].entries.push({ names: ['Mene'], pickType: 'all', reason: { en: '' } });
      const r2 = await saveGeneralGuide(
        'free-heroes-start-banner',
        { data: good, was: clone(FREE_DATA) },
        ok.fake,
      );
      expect(r2.ok).toBe(true);
      expect(ok.calls.saveFree[0]).toEqual({
        sources: [
          {
            source: { en: 'Start Dash' },
            entries: [
              { names: ['Aer', 'Alice'], pickType: 'one', reason: { en: 'Pick one' } },
              { names: ['Mene'], pickType: 'all', reason: { en: '' } },
            ],
          },
        ],
        custom: FREE_DATA.custom,
      });
    });

    it('Free Heroes, Custom Banner : groupes et écartés contrôlés, les refus du store situés', async () => {
      const { calls, fake } = deps();
      const data = clone(FREE_DATA);
      data.custom.picks.push({ names: [], reason: { en: '' } });
      data.custom.notRecommended.push('Nobody', 'Mene');
      const r = await saveGeneralGuide(
        'free-heroes-start-banner',
        { data, was: clone(FREE_DATA) },
        fake,
      );
      expect(r.refused).toEqual([
        { tab: 'custom', key: 'custom.picks.1.names', reason: 'au moins un héros est requis' },
        { tab: 'custom', key: 'custom.picks.1.reason', reason: 'Raison (anglais) : requis' },
        { tab: 'custom', key: 'custom.notRecommended', reason: 'hors du roster : « Nobody »' },
      ]);
      expect(calls.saveFree).toEqual([]);

      // Un doublon d'écarté ne s'écrit qu'une fois ; le refus du store revient à son groupe.
      const store = deps({ errors: ['Custom group 1: unknown hero “Aer”.'] });
      const good = clone(FREE_DATA);
      good.custom.notRecommended.push('Mene', 'Alice');
      const r2 = await saveGeneralGuide(
        'free-heroes-start-banner',
        { data: good, was: clone(FREE_DATA) },
        store.fake,
      );
      expect((store.calls.saveFree[0] as FreeHeroesData).custom.notRecommended).toEqual([
        'Mene',
        'Alice',
      ]);
      expect(r2.refused).toEqual([
        { tab: 'custom', key: 'custom.picks.0', reason: 'Custom group 1: unknown hero “Aer”.' },
      ]);
    });

    it('Shop : l’overlay tiré des lignes (une ligne sans priorité ni note en sort), l’éditorial contrôlé, les TROIS fichiers dans le commit', async () => {
      const { calls, fake } = deps({
        dirty: {
          [SHOP_DIR]: [`${SHOP_DIR}/shop-editorial.json`],
          'data/curated/shop-priorities.json': ['data/curated/shop-priorities.json'],
          'data/generated/shop-priorities.json': ['data/generated/shop-priorities.json'],
        },
      });
      const data = clone(SHOP_DATA);
      data.derived[0].rows[0].priority = undefined;
      data.derived[0].rows[1] = {
        ...data.derived[0].rows[1],
        priority: 'S',
        notes: { en: 'Daily' },
      };
      data.editorial.shopNotes.guild = { en: 'Guild note' };
      data.editorial.eventItems.push({
        name: 'Manual',
        priority: 'A',
        gives: 2,
        cost: { currency: 'Event Coin', amount: 300 },
        limit: { count: 1, period: 'one-time' },
      } as never);
      const r = await saveGeneralGuide(
        'shop-purchase-priorities',
        { data, was: clone(SHOP_DATA) },
        fake,
      );
      expect(r).toMatchObject({ ok: true, written: true, refused: [] });
      expect(calls.saveShop).toEqual([
        {
          overlay: { 'guild/item-20001/daily': { priority: 'S', notes: { en: 'Daily' } } },
          editorial: {
            shopNotes: { joint: { en: 'Save purchases' }, guild: { en: 'Guild note' } },
            textShops: { supply: { paragraphs: [{ en: 'Buy the module' }] } },
            eventItems: [
              { name: 'Cosmetic', priority: 'S', label: { en: 'Cosmetic' } },
              {
                name: 'Manual',
                priority: 'A',
                gives: 2,
                cost: { currency: 'Event Coin', amount: 300 },
                limit: { count: 1, period: 'one-time' },
              },
            ],
            resourceItems: [],
          },
        },
      ]);
      expect(calls.dirty).toEqual([
        SHOP_DIR,
        'data/curated/shop-priorities.json',
        'data/generated/shop-priorities.json',
      ]);
      expect(calls.git).toEqual([
        [
          [
            `${SHOP_DIR}/shop-editorial.json`,
            'data/curated/shop-priorities.json',
            'data/generated/shop-priorities.json',
            `${SHOP_DIR}/meta.json`,
          ],
          'chore(guides): general-guides/shop-purchase-priorities',
        ],
      ]);

      const bad = clone(SHOP_DATA);
      bad.derived[0].rows[0].priority = 'Z' as never;
      bad.editorial.eventItems[0] = {
        ...bad.editorial.eventItems[0],
        limit: { count: 1, period: 'yearly' },
      } as never;
      bad.editorial.textShops.supply.paragraphs[0] = { fr: 'Sans anglais' };
      const r2 = await saveGeneralGuide(
        'shop-purchase-priorities',
        { data: bad, was: clone(SHOP_DATA) },
        fake,
      );
      expect(r2.refused).toEqual([
        {
          tab: 'guild',
          key: 'derived.0.rows.0.priority',
          reason: 'priorité inconnue : « Z » (S, A, B, C)',
        },
        {
          tab: 'event',
          key: 'editorial.eventItems.0.limit',
          reason: 'limite : période inconnue (daily, weekly, monthly, one-time)',
        },
        {
          tab: 'supply',
          key: 'editorial.textShops.supply.paragraphs.0',
          reason: 'pas de texte « en », la langue de repli',
        },
      ]);
      expect(calls.saveShop).toHaveLength(1);
    });

    it('Core Fusion : les reviews normalisées (un `changes` vidé absent), les trois paliers avec leur `op`, les deux fichiers et le meta dans UN commit', async () => {
      const { calls, fake } = deps({
        dirty: { [CF_DIR]: [`${CF_DIR}/reviews.json`, `${CF_DIR}/priorities.json`] },
      });
      const data = clone(CF_DATA) as unknown as {
        reviews: Record<string, unknown>[];
        priorities: Record<string, Record<string, unknown>[]>;
      };
      // Ce que la page envoie : des niveaux cochés dans le désordre, un changement
      // vidé, un `op` remis à « — » (la valeur vide du sélecteur), une clé hors forme.
      data.reviews[0].recommendedLevels = [5, 3, 4, 3];
      data.reviews[0].changes = {
        s1: { en: '  ' },
        passive: { en: 'New passive' },
        s9: { en: 'x' },
      };
      data.reviews.push({
        name: 'Alice',
        review: { en: 'Solid' },
        recommendedLevels: [],
        changes: { s2: { en: '' } },
      });
      data.priorities.first[0].op = '';
      data.priorities.first[1].op = '>=';
      data.priorities.third.push({ name: 'Aer', stars: 9 });
      const r = await saveGeneralGuide('core-fusion', { data, was: clone(CF_DATA) }, fake);
      expect(r.refused).toEqual([]);
      expect(r).toMatchObject({ ok: true, written: true, stale: false });
      expect(calls.saveCF).toEqual([
        {
          reviews: [
            {
              name: 'Aer',
              review: { en: 'Full rework {B/BT_STAT|ST_SPEED}', fr: 'Refonte' },
              recommendedLevels: [3, 4, 5],
              changes: { passive: { en: 'New passive' } },
            },
            { name: 'Alice', review: { en: 'Solid' }, recommendedLevels: [] },
          ],
          priorities: {
            first: [
              { name: 'Aer', stars: 3, op: null },
              { name: 'Alice', stars: 3, op: '>=' },
            ],
            second: [],
            third: [{ name: 'Aer', stars: 9, op: null }],
          },
        },
      ]);
      expect(calls.savePL).toEqual([]);
      expect(calls.dirty).toEqual([CF_DIR]);
      expect(calls.stamp).toEqual([[`${CF_DIR}/meta.json`, '2026-10-11']]);
      expect(calls.git).toEqual([
        [
          [`${CF_DIR}/reviews.json`, `${CF_DIR}/priorities.json`, `${CF_DIR}/meta.json`],
          'chore(guides): general-guides/core-fusion',
        ],
      ]);
    });

    it('Core Fusion : une fusion du jeu sans review est ÉCRITE et dite — un avertissement en dernière ligne du journal, pas un refus ; toutes reviewées, ou un autre guide : aucune ligne (A46)', async () => {
      const one = 'le build du site refusera tant qu’elle n’en a pas.';
      // Alice est une fusion du jeu (FUSIONS) sans review ; seule une relation bouge.
      const { calls, fake } = deps({ dirty: { [CF_DIR]: [`${CF_DIR}/priorities.json`] } });
      const data = clone(CF_DATA);
      data.priorities.first[1].op = '>=';
      const r = await saveGeneralGuide('core-fusion', { data, was: clone(CF_DATA) }, fake);
      expect(r).toMatchObject({ ok: true, written: true, stale: false, refused: [] });
      expect(calls.saveCF).toHaveLength(1);
      expect((calls.saveCF[0] as CoreFusionData).reviews.map((x) => x.name)).toEqual(['Aer']);
      expect(calls.git).toHaveLength(1);
      expect(r.log.slice(-2)).toEqual(['git : fait', `1 fusion sans review (Alice) : ${one}`]);

      // Rien n'a bougé : dit quand même, au pluriel quand elles sont deux.
      const none = deps();
      const bare: CoreFusionData = { ...clone(CF_DATA), reviews: [] };
      none.fake.loadCoreFusion = () => clone(bare);
      const r2 = await saveGeneralGuide(
        'core-fusion',
        { data: clone(bare), was: clone(bare) },
        none.fake,
      );
      expect(r2).toMatchObject({ ok: true, written: false, refused: [] });
      expect(none.calls.saveCF).toHaveLength(1);
      expect(r2.log.slice(-2)).toEqual([
        'Rien à enregistrer : le disque porte déjà ces valeurs.',
        '2 fusions sans review (Aer, Alice) : le build du site refusera tant qu’elles n’en ont pas.',
      ]);

      // Un commit raté garde SA ligne en dernier (celle que le journal montre en rouge).
      const ko = deps({ dirty: { [CF_DIR]: [`${CF_DIR}/priorities.json`] } });
      ko.fake.commitPaths = () => ({ ok: false, log: ['git commit a échoué : x'] });
      const r3 = await saveGeneralGuide('core-fusion', { data, was: clone(CF_DATA) }, ko.fake);
      expect(r3.ok).toBe(false);
      expect(r3.log.slice(-2)).toEqual([
        `1 fusion sans review (Alice) : ${one}`,
        'git commit a échoué : x',
      ]);

      // Un refus : rien n'est écrit, donc rien à dire du build.
      const refused = deps({ errors: ['Reviews #1 (Aer): EN review is required.'] });
      const r4 = await saveGeneralGuide(
        'core-fusion',
        { data: clone(CF_DATA), was: clone(CF_DATA) },
        refused.fake,
      );
      expect(r4.ok).toBe(false);
      expect(r4.log.join('\n')).not.toMatch(/sans review/);

      // Toutes les fusions reviewées : aucune ligne.
      const full = deps({ dirty: { [CF_DIR]: [`${CF_DIR}/reviews.json`] } });
      const all = clone(CF_DATA);
      all.reviews.push({ name: 'Alice', review: { en: 'Solid' }, recommendedLevels: [] });
      const r5 = await saveGeneralGuide(
        'core-fusion',
        { data: all, was: clone(CF_DATA) },
        full.fake,
      );
      expect(r5).toMatchObject({ ok: true, written: true });
      expect(r5.log.at(-1)).toBe('git : fait');
      // Premium & Limited a ses manquants lui aussi (Mene, Alice) : le build ne les refuse pas, rien n'est dit.
      const pl = deps({ dirty: { [PL_DIR]: [`${PL_DIR}/priorities.json`] } });
      const r6 = await saveGeneralGuide(
        'premium-limited',
        { data: clone(PL_DATA), was: clone(PL_DATA) },
        pl.fake,
      );
      expect(r6.ok).toBe(true);
      expect(r6.log.join('\n')).not.toMatch(/sans review/);
    });

    it('Core Fusion : les refus situés — un niveau hors de la table du jeu, une relation inconnue, un tag dans un changement, un palier, un héros hors roster ; ceux du store aussi', async () => {
      const { calls, fake } = deps();
      const data = clone(CF_DATA) as unknown as {
        reviews: Record<string, unknown>[];
        priorities: Record<string, Record<string, unknown>[]>;
      };
      data.reviews[0].recommendedLevels = [3, 6];
      data.reviews[0].changes = { s1: { en: 'Bad {B/NOPE_TAG}' } };
      data.reviews.push({
        name: 'Nobody',
        review: { fr: 'Sans anglais' },
        recommendedLevels: [1.5],
      });
      data.priorities.first[0].op = '=>';
      data.priorities.first[1].stars = 5;
      const r = await saveGeneralGuide('core-fusion', { data, was: clone(CF_DATA) }, fake);
      expect(r.ok).toBe(false);
      expect(r.refused).toEqual([
        {
          tab: 'reviews',
          key: 'reviews.0.recommendedLevels',
          reason: '« 6 » n’est pas un niveau de fusion — attendu 1, 2, 3, 4, 5',
        },
        {
          tab: 'reviews',
          key: 'reviews.0.changes.s1',
          reason: expect.stringMatching(/tag inconnu \{B\/NOPE_TAG\}/),
        },
        { tab: 'reviews', key: 'reviews.1.name', reason: 'hors du roster : « Nobody »' },
        {
          tab: 'reviews',
          key: 'reviews.1.review',
          reason: 'pas de texte « en », la langue de repli',
        },
        {
          tab: 'reviews',
          key: 'reviews.1.recommendedLevels',
          reason: 'des niveaux (entiers) attendus',
        },
        {
          tab: 'priorities',
          key: 'priorities.first.0.op',
          reason: 'relation inconnue : « => » (>, >=, ou rien)',
        },
        {
          tab: 'priorities',
          key: 'priorities.first.1.stars',
          reason: '« 5 » n’est pas un palier plein — attendu 3 (3★), 4 (4★), 6 (5★), 9 (6★)',
        },
      ]);
      expect(calls.saveCF).toEqual([]);
      expect(calls.git).toEqual([]);

      // Un refus du store : une review à son index, une priorité à son palier, le reste au guide.
      const store = deps({
        errors: [
          'Reviews #2 (Mene): “Mene” is not a core fusion.',
          'Priorities/second #1: unknown hero “X”.',
          'autre',
        ],
      });
      const r2 = await saveGeneralGuide(
        'core-fusion',
        { data: clone(CF_DATA), was: clone(CF_DATA) },
        store.fake,
      );
      expect(r2.refused.map((x) => [x.tab, x.key])).toEqual([
        ['reviews', 'reviews.1'],
        ['priorities', 'priorities.second.0'],
        ['guide', undefined],
      ]);
      expect(store.calls.stamp).toEqual([]);
      expect(store.calls.git).toEqual([]);
    });

    it('un refus du store est rendu situé, sans stamp ni commit', async () => {
      const pl = deps({ errors: ['Limited/second #2: unknown hero “X”.'] });
      const r = await saveGeneralGuide(
        'premium-limited',
        { data: clone(PL_DATA), was: clone(PL_DATA) },
        pl.fake,
      );
      expect(r.refused).toEqual([
        {
          tab: 'limited-priorities',
          key: 'priorities.limited.second.1',
          reason: 'Limited/second #2: unknown hero “X”.',
        },
      ]);
      expect(pl.calls.git).toEqual([]);
      // Une review refusée par le store : l'onglet des reviews du bucket.
      const rv = deps({ errors: ['Premium #1: review text is required.'] });
      const r1 = await saveGeneralGuide(
        'premium-limited',
        { data: clone(PL_DATA), was: clone(PL_DATA) },
        rv.fake,
      );
      expect(r1.refused[0]).toMatchObject({ tab: 'premium-reviews', key: 'reviews.premium.0' });
      const free = deps({ errors: ['Source 2, entry 1: at least one hero is required.'] });
      const r2 = await saveGeneralGuide(
        'free-heroes-start-banner',
        { data: clone(FREE_DATA), was: clone(FREE_DATA) },
        free.fake,
      );
      expect(r2.refused[0]).toMatchObject({ tab: 'sources', key: 'sources.1.entries.0' });
      const shop = deps({
        errors: ['Text shop “supply”, paragraph 1: EN text is required.', 'autre'],
      });
      const r3 = await saveGeneralGuide(
        'shop-purchase-priorities',
        { data: clone(SHOP_DATA), was: clone(SHOP_DATA) },
        shop.fake,
      );
      expect(r3.refused).toEqual([
        {
          tab: 'supply',
          key: 'editorial.textShops.supply.paragraphs.0',
          reason: 'Text shop “supply”, paragraph 1: EN text is required.',
        },
        { tab: 'guide', reason: 'autre' },
      ]);
      expect(shop.calls.stamp).toEqual([]);
    });

    it('un slug inconnu ou dont le contenu est en code : refusé sans rien lire', async () => {
      const { calls, fake } = deps();
      expect((await saveGeneralGuide('beginner-faq', {}, fake)).log).toEqual([
        'guide général non éditable, contenu en code : beginner-faq.',
      ]);
      const gone = deps();
      gone.fake.guides = () => [];
      expect((await saveGeneralGuide('premium-limited', {}, gone.fake)).log).toEqual([
        'guide inconnu : general-guides/premium-limited.',
      ]);
      expect(calls.savePL).toEqual([]);
    });
  });

  describe('importContributionAction', () => {
    const REVIEW = {
      contributionVersion: 1,
      kind: 'premium-limited-review',
      mode: 'edit',
      payload: { bucket: 'premium', entry: { name: 'Aer', review: { en: 'Edited' } } },
    };

    it('une contribution illisible : refusée sans appeler l’import', async () => {
      const { calls, fake } = deps();
      const r = await importContributionAction({ nope: true }, fake);
      expect(r.ok).toBe(false);
      expect(r.imported).toBe(false);
      expect(r.log[0]).toMatch(/^Contribution illisible : unrecognized JSON/);
      expect(calls.imports).toEqual([]);
    });

    it('les refus de l’import sont rendus tels quels, rien n’est committé', async () => {
      const { calls, fake } = deps({
        imported: { ok: false, errors: ['review has no hero name.'] },
      });
      const r = await importContributionAction(REVIEW, fake);
      expect(r).toMatchObject({
        ok: false,
        imported: false,
        kind: 'premium-limited-review',
        errors: ['review has no hero name.'],
      });
      expect(r.log).toContain('REFUSÉ — review has no hero name.');
      expect(calls.imports).toEqual([REVIEW]);
      expect(calls.git).toEqual([]);
    });

    it('une review : l’import TEL QUEL, le dossier du guide lu de git, le meta re-daté, UN commit `chore(guides): import <kind>`', async () => {
      const { calls, fake } = deps({ dirty: { [PL_DIR]: [`${PL_DIR}/premium-reviews.json`] } });
      const r = await importContributionAction(REVIEW, fake);
      expect(r).toMatchObject({ ok: true, imported: true, kind: 'premium-limited-review' });
      expect(r.summary).toMatch(/Aer: edited/);
      expect(calls.dirty).toEqual([PL_DIR]);
      expect(calls.stamp).toEqual([[`${PL_DIR}/meta.json`, '2026-10-11']]);
      expect(calls.git).toEqual([
        [
          [`${PL_DIR}/premium-reviews.json`, `${PL_DIR}/meta.json`],
          'chore(guides): import premium-limited-review',
        ],
      ]);
    });

    it('des pros / cons : le curé des persos lu de git, pas de stamp, le commit', async () => {
      const { calls, fake } = deps({
        dirty: { 'data/curated/characters.json': ['data/curated/characters.json'] },
        imported: { ok: true, summary: 'Character — pros/cons › Aer: 2 pro(s), 1 con(s).' },
      });
      const r = await importContributionAction(
        {
          kind: 'character-pros-cons',
          payload: { id: '2000055', prosCons: { pros: [], cons: [] } },
        },
        fake,
      );
      expect(r.ok).toBe(true);
      expect(calls.stamp).toEqual([]);
      expect(calls.git).toEqual([
        [['data/curated/characters.json'], 'chore(guides): import character-pros-cons'],
      ]);
    });

    it('rien n’a bougé après l’import : rien à committer, et ce n’est pas une erreur', async () => {
      const { calls, fake } = deps();
      const r = await importContributionAction(REVIEW, fake);
      expect(r).toMatchObject({ ok: true, imported: true });
      expect(r.log).toContain('Rien à committer : le disque portait déjà cette contribution.');
      expect(calls.git).toEqual([]);
    });
  });
});

describe('Extraction — extractorOverview, extractorTarget, acceptExtraction, integrateItemAction : moteur et écritures injectés', () => {
  const TARGETS: ExtractorTargetInfo[] = [
    { id: 'character', label: 'Personnages', file: 'characters.json' },
    { id: 'effect', label: 'Effets', file: 'glossaries.json', subKey: 'effects' },
    { id: 'monster', label: 'Monstres', file: 'monsters.json' },
    { id: 'item', label: 'Items', file: 'items.json' },
    { id: 'weapon', label: 'Armes', file: 'equipment/weapon.json' },
  ];
  /** La cible en lecture du registre, que `deps({ readOnly: true })` range sous les monstres. */
  const SKILL_TARGET: ExtractorTargetInfo = {
    id: 'monster-skill',
    label: 'Skills de monstres',
    file: 'monster-skills.json',
    readOnly: true,
  };
  type Dict = Record<string, unknown>;
  const COMMITTED: Record<string, Dict> = {
    character: {
      '2000001': {
        id: '2000001',
        name: { en: 'Aer' },
        skills: ['101', '102'],
        costumes: [{ id: '1', name: { en: 'Base' }, sort: 1 }],
        profile: { height: '170 cm' },
      },
      '2000002': { id: '2000002', name: { en: 'Old Hero' }, skills: [] },
      '2000004': { id: '2000004', name: { en: 'Rin' }, costumes: [] },
      '2000005': { id: '2000005', name: { en: 'Hello, world' } },
    },
    effect: {},
    monster: {
      '400101': { id: '400101', name: { en: 'Slime' }, stats: { hp: { min: 1, max: 1 } } },
      '400102': { id: '400102', name: { en: 'Off-site mob' }, stats: {} },
    },
    item: { '15001': { name: { en: 'Gem' } }, '15002': { name: { en: 'Gone Gem' } } },
    weapon: { '1001': { name: { en: 'Steel Sword' }, star: 5 } },
    'monster-skill': { m1: { id: 'm1', name: { en: 'Bite' }, type: 'monster_1', maxLevel: 1 } },
  };
  const FRESH: Record<string, Dict> = {
    character: {
      '2000001': {
        id: '2000001',
        name: { en: 'Aer' },
        skills: ['101', '103'],
        costumes: [
          { id: '1', name: { en: 'Base' }, sort: 1 },
          { id: '9', model: '2010009', name: { en: 'Summer' }, sort: 2, source: 'shop' },
        ],
        profile: { height: '171 cm' },
      },
      '2000003': {
        id: '2000003',
        name: { en: 'Lambda' },
        nickname: { en: 'Demiurge' },
        showNickName: true,
        skills: ['101'],
      },
      '2000004': {
        id: '2000004',
        name: { en: 'Rin' },
        costumes: [{ id: '5', model: 'm5', name: { en: 'X' }, sort: 1 }],
      },
      '2000005': { id: '2000005', name: { en: 'Hello，world' } },
    },
    effect: {},
    monster: {
      '400101': { id: '400101', name: { en: 'Slime' }, stats: { hp: { min: 1, max: 2 } } },
      '400102': { id: '400102', name: { en: 'Off-site mob' }, stats: { hp: {} } },
    },
    item: { '15001': { name: { en: 'Gem' } }, '15003': { name: { en: 'Stamina' } } },
    weapon: {
      '1001': { name: { en: 'Steel Sword' }, star: 5 },
      '1002': { name: { en: 'Steel Sword' }, star: 6 },
    },
    'monster-skill': {
      m1: { id: 'm1', name: { en: 'Bite' }, type: 'monster_1', maxLevel: 2 },
      m2: { id: 'm2', name: { en: '' }, type: 'rage_enter1', maxLevel: 1 },
    },
  };
  const SKILLS: Record<string, string> = { '101': 'S1 · first', '103': 'Fire Strike · second' };

  // --- les fiches (F21) : ce que le moteur rend pour un perso, un monstre, une arme ---
  const CHAR_BASE = {
    rarity: 3,
    element: 'fire',
    class: 'striker',
    race: 'human',
    icon: '2000003',
    skills: ['101'],
    stats: { atk: { min: 100, max: 1000 }, hp: { min: 50, max: 50 } },
    tags: ['festival'],
    costumes: [{ id: '1', name: { en: 'Base' }, sort: 1 }],
  };
  const CHAR_SKILLS: Record<string, Skill> = {
    '101': {
      id: '101',
      name: { en: 'S1' },
      desc: { en: 'Deal dmg' },
      type: 'first',
      icon: 'IC_101',
      maxLevel: 1,
      levels: [{ level: 1, vars: {} }],
      effects: [],
    } as unknown as Skill,
  };
  const MON_BASE = {
    type: 'boss',
    race: 'beast',
    class: 'striker',
    element: 'fire',
    rarity: 3,
    icon: '1',
    skills: ['m1'],
    spawns: [{ dungeon: 'd1', level: 90 }],
  };
  const MON_SKILLS: Record<string, Skill> = {
    m1: {
      id: 'm1',
      name: { en: 'Bite' },
      type: 'monster_1',
      icon: 'IC_m1',
      maxLevel: 1,
      levels: [{ level: 1, vars: {} }],
      effects: [],
    } as unknown as Skill,
  };
  const ENCOUNTERS = {
    modes: { joint_challenge: { en: 'Joint Challenge' } },
    dungeons: {
      d1: {
        mode: 'joint_challenge',
        name: { en: 'Annihilator VH' },
        adv: { atk: 100 },
        monsters: [{ id: '400101' }],
      },
    },
    rankOptions: {},
    bossQuirkMods: {},
  } as unknown as EncountersData;
  const EQUIPMENT = {
    weapon: {
      '1001': {
        name: { en: 'Steel Sword' },
        grade: 'rare',
        star: 5,
        icon: 'TI_W_1001',
        craftable: false,
        classLimit: null,
        main: ['p_roll'],
        sub: null,
        passives: [{ id: 'pa', level: 1, isAdd: false }],
        breakLimit: null,
      },
      '1002': {
        name: { en: 'Steel Sword' },
        grade: 'unique',
        star: 6,
        icon: 'TI_W_1002',
        craftable: true,
        classLimit: null,
        main: ['p_roll'],
        sub: null,
        passives: [{ id: 'pa', level: 1, isAdd: false }],
        breakLimit: null,
      },
    },
    accessory: {},
    helmet: {},
    armor: {},
    gloves: {},
    shoes: {},
    talisman: {},
    ee: {},
    families: {
      weapon: [
        {
          id: '1001',
          topId: '1002',
          ids: ['1001', '1002'],
          stars: [5, 6],
          classLimits: [],
          wiki: true,
        },
      ],
      accessory: [],
      talisman: [],
    },
    pools: { p_roll: [{ stat: 'atk', mode: 'rate', value: 10, weight: 100 }] },
    passives: {
      pa: {
        name: { en: 'Fury' },
        desc: { en: 'ATK +[Value]' },
        values: [{ value: '10%' }],
        levels: [1],
        icon: 'IC_pa',
        buff: 'B',
      },
    },
    breakLimits: {},
    sets: {},
    grades: {},
    classes: {},
    statNames: {},
    statDescs: {},
  } as unknown as EquipmentData;
  const ARCHIVES = [
    {
      id: '400101',
      version: 1,
      ref: 'abc1234',
      committedAt: '2026-10-01T10:00:00+02:00',
      gameVersion: '1.4.14',
      label: 'avant la refonte',
      monster: {},
      skills: { m1: {} },
    },
  ] as unknown as MonsterArchiveEntry[];
  const DERIVED = ['data/generated/damage/roster.json', 'data/generated/solver/version.json'];
  /** La réponse d'une fiche est une union par cible : ses trois membres, nommés. */
  const sheetOf = (out: unknown) =>
    out as {
      character?: CharacterSheet | null;
      monster?: MonsterSheet | null;
      gear?: GearSheetView | null;
    };
  const NO_ASSETS: StageResult = { staged: 0, restaged: 0, present: 0, missing: [] };
  const EMPTY = { new: 0, diff: 0, minor: 0, typo: 0, removed: 0 };
  const ASSETS: StageResult = {
    staged: 2,
    restaged: 1,
    present: 3,
    missing: [{ key: 'images/x.webp', reason: 'absente du jeu' }],
  };

  /** `reviewEntities` du moteur, rejoué sur son cœur pur. */
  const classify = (diff: ReturnType<typeof diffRecords>): ReviewEntity[] => [
    ...diff.added.map((key): ReviewEntity => ({ key, status: 'new', fields: [] })),
    ...diff.changed.map((e): ReviewEntity => ({
      key: e.key,
      status: isTypoEntity(e) ? 'typo' : isMinorEntity(e) ? 'minor' : 'diff',
      fields: e.fields,
    })),
    ...diff.removed.map((key): ReviewEntity => ({ key, status: 'removed', fields: [] })),
  ];

  function deps(
    over: {
      tables?: boolean;
      buckets?: Record<string, typeof EMPTY>;
      site?: string[];
      sig?: string;
      typo?: number;
      minor?: number;
      assets?: StageResult;
      git?: Outcome;
      /** Le perso nouveau n'a pas de date de sortie. */
      missing?: boolean;
      /** L'index inverse des pins : par clé d'archive, qui l'épingle. */
      pinners?: Record<string, PinRef[]>;
      /** « Skills de monstres », la cible en lecture, rangée sous les monstres. */
      readOnly?: boolean;
      /** Toute revue lève : l'extraction ne se lit pas. */
      broken?: boolean;
    } = {},
  ) {
    const calls: string[] = [];
    const git: [string[], string][] = [];
    const targets = over.readOnly
      ? TARGETS.flatMap((t) => (t.id === 'monster' ? [t, SKILL_TARGET] : [t]))
      : TARGETS;
    const fake: ExtractorDeps = {
      tables: () => over.tables ?? true,
      targets: async () => targets,
      bucketsOf: async (id) => {
        calls.push(`buckets ${id}`);
        return over.buckets?.[id] ?? EMPTY;
      },
      // `offSiteOf` de l'inbox, rejoué sur les mêmes tables : ce que le diff
      // complet porte et que le périmètre ne garde pas — sans passer par `review`.
      offSiteOf: async (id) => {
        calls.push(`offSite ${id}`);
        if (id !== 'monster' || !over.site) return 0;
        const diff = diffRecords(COMMITTED[id], FRESH[id]);
        const site = new Set(over.site);
        return [...diff.added, ...diff.removed, ...diff.changed.map((c) => c.key)].filter(
          (k) => !site.has(k),
        ).length;
      },
      review: async (id) => {
        calls.push(`review ${id}`);
        const t = targets.find((x) => x.id === id);
        if (!t) throw new Error(`cible inconnue : ${id}`);
        if (over.broken) throw new Error('extraction illisible');
        return { ...t, diff: diffRecords(COMMITTED[id], FRESH[id]) };
      },
      entities: async (diff) => classify(diff),
      actionable: async (id, diff) => {
        if (id !== 'monster' || !over.site) return diff;
        const site = new Set(over.site);
        return {
          ...diff,
          added: diff.added.filter((k) => site.has(k)),
          removed: diff.removed.filter((k) => site.has(k)),
          changed: diff.changed.filter((c) => site.has(c.key)),
        };
      },
      fresh: async (id) =>
        id === 'monster'
          ? Object.fromEntries(
              Object.entries(FRESH.monster).map(([k, m]) => [k, { ...MON_BASE, ...(m as Dict) }]),
            )
          : FRESH[id],
      committed: (t) => COMMITTED[t.id],
      resolvers: async (id): Promise<DiffResolvers> =>
        id === 'character' ? { skills: (s) => SKILLS[s] } : {},
      signature: (t) => `sig:${t.id}:${over.sig ?? 'v1'}`,
      acceptTarget: async (id) => {
        calls.push(`acceptTarget ${id}`);
        return { assets: over.assets };
      },
      acceptMinor: async (id) => {
        calls.push(`acceptMinor ${id}`);
        return { typo: over.typo ?? 0, minor: over.minor ?? 0, assets: over.assets };
      },
      integrateItem: async (key) => {
        calls.push(`integrateItem ${key}`);
        return {
          id: key,
          files: ['items.json'],
          assets: { staged: 1, restaged: 0, present: 0, missing: [] },
        };
      },
      commitPaths: (paths, message) => {
        calls.push('git');
        git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
      entityReview: async (id, key) => {
        const diff = diffRecords(COMMITTED[id] ?? {}, FRESH[id] ?? {});
        if (diff.added.includes(key))
          return { status: 'added', fields: addedFields(FRESH[id][key]) };
        if (diff.removed.includes(key))
          return { status: 'removed', fields: removedFields(COMMITTED[id][key]) };
        const c = diff.changed.find((x) => x.key === key);
        return c ? { status: 'changed', fields: c.fields } : { status: 'same', fields: [] };
      },
      characterBundle: async (id) => {
        const char = FRESH.character[id] as Dict | undefined;
        return char
          ? { char: { ...CHAR_BASE, ...char } as unknown as Character, skills: CHAR_SKILLS }
          : undefined;
      },
      monsterBundle: async (id) => {
        const monster = FRESH.monster[id] as Dict | undefined;
        return monster
          ? { monster: { ...MON_BASE, ...monster } as unknown as Monster, skills: MON_SKILLS }
          : undefined;
      },
      committedMonsterSkills: () => ({}),
      equipment: async () => EQUIPMENT,
      encounters: async () => ENCOUNTERS,
      committedDungeons: () => ({}),
      statScales: () => ({}),
      rankOptionLabels: async () => ({}),
      immunities: async () => ({ chips: [], unresolved: [] }),
      referencedEffects: async () => [],
      archives: async (id) => (id === '400101' ? ARCHIVES : []),
      pinners: () => new Map(Object.entries(over.pinners ?? {})),
      missingReleases: async (char) =>
        over.missing && char.id === '2000003' ? [{ id: '2000003', label: 'Lambda' }] : [],
      integrateCharacter: async (id) => {
        calls.push(`integrateCharacter ${id}`);
        return {
          id,
          files: [
            'characters.json',
            'skills.json',
            'characters-slug-to-id.json',
            'character-release.json',
          ],
          assets: over.assets ?? NO_ASSETS,
        };
      },
      integrateEquipment: async (kind, id) => {
        calls.push(`integrateEquipment ${kind} ${id}`);
        return {
          id,
          files: ['equipment/weapon.json', 'equipment/families.json'],
          assets: NO_ASSETS,
        };
      },
      integrateMonster: async (id) => {
        calls.push(`integrateMonster ${id}`);
        return { id, files: ['monsters.json', 'monster-skills.json', 'encounters.json'] };
      },
      integrateMode: async (mode) => {
        calls.push(`integrateMode ${mode}`);
        return {
          mode,
          ids: ['400101', '400102'],
          files: ['monsters.json', 'monster-skills.json', 'encounters.json'],
        };
      },
      derivedFiles: () => DERIVED,
      spriteIndex: () => new Map([['mt_1', '/game/MT_1.png']]),
    };
    return { calls, git, fake };
  }

  it('la vue d’ensemble : les cibles dans l’ordre de l’admin, leurs comptes, le fichier, le committé', async () => {
    const { calls, fake } = deps({
      buckets: { character: { new: 1, diff: 1, minor: 1, typo: 1, removed: 1 } },
    });
    const out = await extractorOverview(fake);
    expect(out.tables).toBe(true);
    expect(out).not.toHaveProperty('reason');
    expect(out.targets.map((t) => [t.id, t.label, t.file, t.site, t.committed])).toEqual([
      ['character', 'Personnages', 'characters.json', false, 4],
      ['effect', 'Effets', 'glossaries.json', false, 0],
      ['monster', 'Monstres', 'monsters.json', true, 2],
      ['item', 'Items', 'items.json', false, 2],
      ['weapon', 'Armes', 'equipment/weapon.json', false, 1],
    ]);
    expect(out.targets[0]).toMatchObject({
      buckets: { new: 1, diff: 1, minor: 1, typo: 1, removed: 1 },
      actionable: 3,
      soft: 2,
    });
    expect(out.targets[1]).toMatchObject({ buckets: EMPTY, actionable: 0, soft: 0 });
    // Les comptes viennent de l'inbox (mémoïsés), le « hors site » des monstres
    // aussi : la vue d'ensemble ne lance aucune revue, ni au premier appel ni
    // au second (le mémo lui-même est tenu par `admin-inbox.test.ts`).
    const asked = [
      'buckets character',
      'buckets effect',
      'buckets monster',
      'offSite monster',
      'buckets item',
      'buckets weapon',
    ];
    expect(calls).toEqual(asked);
    await extractorOverview(fake);
    expect(calls).toEqual([...asked, ...asked]);
    expect(calls.filter((c) => c.startsWith('review'))).toEqual([]);
  });

  it('sans tables du jeu : des zéros, la raison, et le moteur n’est pas appelé', async () => {
    const { calls, fake } = deps({ tables: false });
    const out = await extractorOverview(fake);
    expect(out.tables).toBe(false);
    expect(out.reason).toBe(NO_GAME_DATA);
    expect(out.targets.map((t) => t.buckets)).toEqual([EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
    expect(out.targets[0].committed).toBe(4);
    expect(calls).toEqual([]);
  });

  it('une cible : les entités nommées et classées, triées comme la sidebar, la signature', async () => {
    const { fake } = deps();
    const out = await extractorTarget('character', {}, fake);
    if (!('entities' in out)) throw new Error('cible attendue');
    expect(out).toMatchObject({
      id: 'character',
      label: 'Personnages',
      file: 'characters.json',
      site: false,
      tables: true,
      total: 5,
      shown: 5,
      was: 'sig:character:v1',
      buckets: { new: 1, diff: 1, minor: 1, typo: 1, removed: 1 },
    });
    // Vrais écarts, nouvelles, disparues, puis les retouches ; un nom résolu
    // des deux côtés (la disparue n'a de nom que dans le committé, la
    // nouvelle que dans le frais — surnom compris).
    expect(out.entities.map((e) => [e.key, e.status, e.name, e.fields])).toEqual([
      ['2000001', 'diff', 'Aer', 3],
      ['2000003', 'new', 'Demiurge Lambda', 0],
      ['2000002', 'removed', 'Old Hero', 0],
      ['2000004', 'minor', 'Rin', 1],
      // Le nom FRAIS prime (l'écran montre ce que le jeu dit aujourd'hui).
      ['2000005', 'typo', 'Hello，world', 1],
    ]);
  });

  it('une nouvelle, une disparue : le dépliant montre toutes leurs feuilles, libellés compris ; ni les comptes ni le tri ne bougent', async () => {
    const { fake } = deps();
    const out = await extractorTarget('character', {}, fake);
    if (!('entities' in out)) throw new Error('cible attendue');
    // Une seule nouvelle, en `new` ; rien de plus en `diff` ni en `minor`.
    expect(out.buckets).toEqual({ new: 1, diff: 1, minor: 1, typo: 1, removed: 1 });
    const lambda = out.entities.find((e) => e.key === '2000003');
    const gone = out.entities.find((e) => e.key === '2000002');
    if (!lambda || !gone) throw new Error('entités attendues');
    expect([lambda.fields, gone.fields]).toEqual([0, 0]);
    expect(lambda.diff.map((g) => [g.title, g.fields.map((f) => `${f.name}:${f.kind}`)])).toEqual([
      ['id', ['(entier):tree']],
      ['name', ['en:tree']],
      ['nickname', ['en:tree']],
      ['showNickName', ['(entier):tree']],
      ['skills', ['0:tree']],
    ]);
    // Chaque feuille est « ajoutée » : absente du committé, l'id de skill résolu.
    const skill = lambda.diff[4].fields[0];
    if (skill.kind !== 'tree') throw new Error('arbre attendu');
    expect(skill.existing).toEqual([
      { depth: 0, key: '', value: [{ kind: 'same', text: '(absent)' }], absent: true },
    ]);
    expect(skill.extracted).toEqual([
      { depth: 0, key: '', value: [{ kind: 'same', text: '101' }], label: 'S1 · first' },
    ]);
    // La disparue, en miroir : tout retiré (`skills: []` n'a pas de feuille).
    expect(gone.diff.map((g) => g.title)).toEqual(['id', 'name']);
    const name = gone.diff[1].fields[0];
    if (name.kind !== 'tree') throw new Error('arbre attendu');
    expect(name.extracted[0]).toMatchObject({ absent: true });
  });

  it('le diff d’une entité en arbre : les skills résolus, un costume ajouté, un texte en mots', async () => {
    const { fake } = deps();
    const out = await extractorTarget('character', {}, fake);
    if (!('entities' in out)) throw new Error('cible attendue');
    const aer = out.entities[0];
    expect(
      aer.diff.map((g) => [g.key, g.title, g.fields.map((f) => `${f.name}:${f.kind}`)]),
    ).toEqual([
      ['costumes[#9]', 'costumes › #9', ['(entier):tree']],
      ['profile', 'profile', ['height:text']],
      ['skills', 'skills', ['1:tree']],
    ]);
    const [costume] = aer.diff[0].fields;
    if (costume.kind !== 'tree') throw new Error('arbre attendu');
    expect(costume.existing.map((l) => l.value?.map((s) => s.text).join(''))).toEqual(['(absent)']);
    expect(costume.extracted.map((l) => `${'  '.repeat(l.depth)}${l.key}`)).toEqual([
      'id',
      'model',
      'name',
      '  en',
      'sort',
      'source',
    ]);
    const [height] = aer.diff[1].fields;
    if (height.kind !== 'text') throw new Error('texte attendu');
    expect(height.existing.map((s) => `${s.kind === 'removed' ? '-' : ''}${s.text}`)).toEqual([
      '-170',
      ' cm',
    ]);
    const [skill] = aer.diff[2].fields;
    if (skill.kind !== 'tree') throw new Error('arbre attendu');
    // L'id qui disparaît n'a pas de libellé (le résolveur ne le connaît pas), celui qui arrive si.
    expect(skill.existing[0]).toMatchObject({ value: [{ text: '102' }] });
    expect(skill.existing[0].label).toBeUndefined();
    expect(skill.extracted[0]).toMatchObject({
      value: [{ text: '103' }],
      label: 'Fire Strike · second',
    });
    // Un costume ajouté est mineur : son arbre complet est là, en une feuille.
    const rin = out.entities[3];
    expect(rin.diff.map((g) => g.title)).toEqual(['costumes › #5']);
  });

  it('filtrée par statut, puis par la recherche — début de mot sur le nom, ou la clé', async () => {
    const { fake } = deps();
    const minor = await extractorTarget('character', { status: 'minor' }, fake);
    if (!('entities' in minor)) throw new Error('cible attendue');
    expect(minor.entities.map((e) => e.key)).toEqual(['2000004']);
    expect([minor.total, minor.shown]).toEqual([5, 1]);
    // Un statut inconnu ne filtre pas.
    const all = await extractorTarget('character', { status: 'nope' }, fake);
    if (!('entities' in all)) throw new Error('cible attendue');
    expect(all.shown).toBe(5);
    const byName = await extractorTarget('character', { q: 'lam' }, fake);
    if (!('entities' in byName)) throw new Error('cible attendue');
    expect(byName.entities.map((e) => e.key)).toEqual(['2000003']);
    const byKey = await extractorTarget('character', { q: '2000002' }, fake);
    if (!('entities' in byKey)) throw new Error('cible attendue');
    expect(byKey.entities.map((e) => e.key)).toEqual(['2000002']);
    const none = await extractorTarget('character', { q: 'er' }, fake);
    if (!('entities' in none)) throw new Error('cible attendue');
    expect(none.entities).toEqual([]);
  });

  it('les monstres au périmètre du site : le hors-site n’est ni compté ni listé', async () => {
    const { fake } = deps({ site: ['400101'] });
    const out = await extractorTarget('monster', {}, fake);
    if (!('entities' in out)) throw new Error('cible attendue');
    expect(out.site).toBe(true);
    expect(out.entities.map((e) => [e.key, e.status])).toEqual([['400101', 'diff']]);
    expect(out.buckets).toEqual({ ...EMPTY, diff: 1 });
    const [group] = out.entities[0].diff;
    expect(group.title).toBe('stats');
    expect(group.fields.map((f) => `${f.name}:${f.kind}`)).toEqual(['hp › max:tree']);
  });

  it('la vue d’ensemble dit les monstres hors du site : les comptes du site inchangés, `offSite` en plus', async () => {
    // Deux monstres diffèrent, un seul est servi par le site.
    const siteBuckets = { ...EMPTY, diff: 1 };
    const { fake } = deps({ site: ['400101'], buckets: { monster: siteBuckets } });
    const out = await extractorOverview(fake);
    const monster = out.targets.find((t) => t.id === 'monster');
    expect(monster).toMatchObject({
      site: true,
      buckets: siteBuckets,
      actionable: 1,
      soft: 0,
      offSite: 1,
    });
    // Les autres cibles n'ont pas de périmètre : pas de compte « hors site ».
    expect(out.targets.filter((t) => 'offSite' in t).map((t) => t.id)).toEqual(['monster']);

    // Tout le diff est au site (ou le périmètre ne se calcule pas) : zéro.
    const whole = await extractorOverview(deps().fake);
    expect(whole.targets.find((t) => t.id === 'monster')?.offSite).toBe(0);
    // Une extraction qui ne se lit pas : la vue d'ensemble tient, elle ne lance
    // pas la revue qui lèverait (le zéro de ce cas est celui d'`offSiteOf`).
    const broken = deps({ site: ['400101'], broken: true });
    await expect(extractorOverview(broken.fake)).resolves.toMatchObject({ tables: true });
    expect(broken.calls.filter((c) => c.startsWith('review'))).toEqual([]);
    // Sans tables du jeu : zéro, sans lancer la revue.
    const none = deps({ site: ['400101'], tables: false });
    const off = await extractorOverview(none.fake);
    expect(off.targets.find((t) => t.id === 'monster')?.offSite).toBe(0);
    expect(none.calls).toEqual([]);
  });

  it('la bascule « hors site » de la cible monster : CES entités, leur diff, les comptes du site inchangés', async () => {
    const { fake } = deps({ site: ['400101'] });
    const site = await extractorTarget('monster', {}, fake);
    if (!('entities' in site)) throw new Error('cible attendue');
    expect(site).toMatchObject({ total: 1, shown: 1, offSite: 1 });
    expect(site.entities.map((e) => [e.key, 'offSite' in e])).toEqual([['400101', false]]);

    const off = await extractorTarget('monster', { status: OFF_SITE_STATUS }, fake);
    if (!('entities' in off)) throw new Error('cible attendue');
    // Les comptes et le total restent ceux du site : la bascule ne les déplace pas.
    expect(off).toMatchObject({
      site: true,
      buckets: { ...EMPTY, diff: 1 },
      total: 1,
      shown: 1,
      offSite: 1,
      was: 'sig:monster:v1',
    });
    expect(off.entities.map((e) => [e.key, e.name, e.status, e.fields, e.offSite])).toEqual([
      ['400102', 'Off-site mob', 'diff', 1, true],
    ]);
    // Le diff se déplie comme celui d'une entité du site.
    expect(off.entities[0].diff.map((g) => g.title)).toEqual(['stats']);

    // La recherche joue dans la bascule, sur ces entités-là.
    const hit = await extractorTarget('monster', { status: OFF_SITE_STATUS, q: 'off' }, fake);
    if (!('entities' in hit)) throw new Error('cible attendue');
    expect(hit.entities.map((e) => e.key)).toEqual(['400102']);
    const miss = await extractorTarget('monster', { status: OFF_SITE_STATUS, q: 'slime' }, fake);
    if (!('entities' in miss)) throw new Error('cible attendue');
    expect([miss.shown, miss.offSite]).toEqual([0, 1]);

    // Sans tables : zéro, comme le reste.
    const none = await extractorTarget('monster', {}, deps({ tables: false }).fake);
    expect(none).toMatchObject({ tables: false, offSite: 0 });
    // Une cible sans périmètre ignore la bascule : un statut inconnu ne filtre pas.
    const other = await extractorTarget('character', { status: OFF_SITE_STATUS }, fake);
    if (!('entities' in other)) throw new Error('cible attendue');
    expect(other.shown).toBe(5);
    expect(other).not.toHaveProperty('offSite');
  });

  it('« Skills de monstres », la cible en lecture : rangée sous les monstres, lue comme une autre', async () => {
    const { fake } = deps({
      readOnly: true,
      buckets: { 'monster-skill': { ...EMPTY, new: 1, diff: 1 } },
    });
    const out = await extractorOverview(fake);
    expect(out.targets.map((t) => t.id)).toEqual([
      'character',
      'effect',
      'monster',
      'monster-skill',
      'item',
      'weapon',
    ]);
    expect(out.targets.filter((t) => 'readOnly' in t).map((t) => t.id)).toEqual(['monster-skill']);
    expect(out.targets[3]).toMatchObject({
      label: 'Skills de monstres',
      file: 'monster-skills.json',
      site: false,
      readOnly: true,
      sheet: false,
      committed: 1,
      buckets: { ...EMPTY, new: 1, diff: 1 },
    });

    const target = await extractorTarget('monster-skill', {}, fake);
    if (!('entities' in target)) throw new Error('cible attendue');
    expect(target).toMatchObject({ readOnly: true, site: false, sheet: false, total: 2 });
    expect(target).not.toHaveProperty('offSite');
    // Un skill sans nom localisé se lit par son type.
    expect(target.entities.map((e) => [e.key, e.status, e.name])).toEqual([
      ['m1', 'diff', 'Bite · monster_1'],
      ['m2', 'new', 'rage_enter1'],
    ]);
    // Les cibles qui s'écrivent ne portent pas la marque.
    expect(await extractorTarget('monster', {}, fake)).not.toHaveProperty('readOnly');
  });

  it('une cible en lecture refuse « Confirmer » et les retouches mineures : rien n’est écrit ni committé', async () => {
    for (const mode of ['all', 'minor']) {
      const { calls, git, fake } = deps({ readOnly: true, typo: 1, minor: 1 });
      const out = await acceptExtraction(
        'monster-skill',
        { mode, was: 'sig:monster-skill:v1' },
        fake,
      );
      expect(out, mode).toEqual({
        ok: false,
        log: [
          'Rien n’est écrit — Skills de monstres est une cible en lecture : data/generated/monster-skills.json part avec ses monstres (« Promouvoir » de la section Patch, ou « Intégrer » d’un monstre), jamais d’ici.',
        ],
      });
      expect(calls, mode).toEqual([]);
      expect(git, mode).toEqual([]);
    }
  });

  it('les cibles de la route : les treize de l’admin dans leur ordre, « Skills de monstres » en lecture sous les monstres', async () => {
    const targets = await EXTRACTOR_DEPS.targets();
    expect(targets.map((t) => t.id)).toEqual([
      'character',
      'effect',
      'ee',
      'weapon',
      'amulet',
      'armor',
      'helmet',
      'gloves',
      'shoes',
      'talisman',
      'set',
      'monster',
      'monster-skill',
      'item',
    ]);
    expect(targets.filter((t) => t.readOnly)).toEqual([SKILL_TARGET]);
  });

  it('sans tables du jeu, une cible se lit vide avec sa raison ; une cible inconnue est un 404', async () => {
    const { calls, fake } = deps({ tables: false });
    const out = await extractorTarget('character', {}, fake);
    expect(out).toEqual({
      id: 'character',
      label: 'Personnages',
      file: 'characters.json',
      site: false,
      sheet: true,
      whole: false,
      tables: false,
      reason: NO_GAME_DATA,
      buckets: EMPTY,
      total: 0,
      shown: 0,
      entities: [],
      was: '',
    });
    expect(calls).toEqual([]);
    expect(await extractorTarget('nope', {}, deps().fake)).toEqual({
      error: 'cible inconnue : nope',
      status: 404,
    });
  });

  it('« Confirmer l’extraction » : `acceptTarget` puis UN commit du fichier, le bilan d’images au journal', async () => {
    const { calls, git, fake } = deps({ assets: ASSETS });
    const out = await acceptExtraction('item', { mode: 'all', was: 'sig:item:v1' }, fake);
    expect(out.ok).toBe(true);
    expect(out.assets).toEqual(ASSETS);
    expect(out.log).toEqual([
      'Items : extraction confirmée — data/generated/items.json réécrit en entier.',
      'images : 2 produites, 1 refaite, 3 déjà là, 1 manquante — le staging part avec « Committer » de la section Patch.',
      'image manquante : images/x.webp — absente du jeu',
      'git : fait',
    ]);
    expect(calls).toEqual(['acceptTarget item', 'git']);
    expect(git).toEqual([
      [['data/generated/items.json'], 'chore(extractor): item — extraction confirmee'],
    ]);
  });

  it('« Confirmer l’extraction » refusé sur Personnages et Monstres AVANT d’écrire ; leurs retouches mineures passent, la cible sert `whole`', async () => {
    const refusals = {
      character:
        'Rien n’est écrit — Personnages : « Confirmer l’extraction » réécrirait le fichier entier, persos non intégrés compris. Intègre entité par entité (« Fiche », puis « Intégrer ») ou passe par la section Patch.',
      monster:
        'Rien n’est écrit — Monstres : « Confirmer l’extraction » réécrirait le fichier entier, sans la rétention des monstres que le jeu a retirés. Intègre entité par entité (« Fiche », puis « Intégrer ») ou passe par la section Patch.',
    };
    for (const [id, log] of Object.entries(refusals)) {
      // Un `mode` absent ou inconnu vaut « tout » : refusé de même.
      for (const mode of ['all', undefined, 'weird']) {
        const { calls, git, fake } = deps({ assets: ASSETS });
        const out = await acceptExtraction(id, { mode, was: `sig:${id}:v1` }, fake);
        expect(out, `${id} ${mode}`).toEqual({ ok: false, log: [log] });
        expect(calls, `${id} ${mode}`).toEqual([]);
        expect(git, `${id} ${mode}`).toEqual([]);
      }
      // « Appliquer les retouches mineures » reste permis : seules les validées fusionnent.
      const soft = deps({ minor: 1 });
      const minor = await acceptExtraction(id, { mode: 'minor', was: `sig:${id}:v1` }, soft.fake);
      expect(minor.ok, id).toBe(true);
      expect(soft.calls, id).toEqual([`acceptMinor ${id}`, 'git']);
    }
    // Ce que la page lit pour proposer le bouton, ou non.
    const { fake } = deps();
    const whole = async (id: string) => {
      const t = await extractorTarget(id, {}, fake);
      if ('error' in t) throw new Error(t.error);
      return t.whole;
    };
    expect(await whole('character')).toBe(false);
    expect(await whole('monster')).toBe(false);
    expect(await whole('item')).toBe(true);
    expect(await whole('weapon')).toBe(true);
    expect(await extractorTarget('monster-skill', {}, deps({ readOnly: true }).fake)).toMatchObject(
      { whole: false },
    );
  });

  it('« Appliquer les retouches mineures » : `acceptMinor`, le compte au commit ; rien à appliquer = pas de commit', async () => {
    const { calls, git, fake } = deps({ typo: 1, minor: 2 });
    const out = await acceptExtraction('monster', { mode: 'minor', was: 'sig:monster:v1' }, fake);
    expect(out).toMatchObject({ ok: true, typo: 1, minor: 2, assets: null });
    expect(out.log[0]).toBe(
      'Monstres : 2 retouches mineures et 1 coquille appliquées dans data/generated/monsters.json.',
    );
    expect(calls).toEqual(['acceptMinor monster', 'git']);
    expect(git).toEqual([
      [['data/generated/monsters.json'], 'chore(extractor): monster — 3 retouches mineures'],
    ]);

    const none = deps();
    const quiet = await acceptExtraction(
      'monster',
      { mode: 'minor', was: 'sig:monster:v1' },
      none.fake,
    );
    expect(quiet).toEqual({
      ok: true,
      log: ['Monstres : aucune retouche mineure à appliquer.'],
      assets: null,
      typo: 0,
      minor: 0,
    });
    expect(none.calls).toEqual(['acceptMinor monster']);
    // Une seule retouche : au singulier.
    const one = deps({ minor: 1 });
    await acceptExtraction('item', { mode: 'minor', was: 'sig:item:v1' }, one.fake);
    expect(one.git[0][1]).toBe('chore(extractor): item — 1 retouche mineure');
  });

  it('refuse AVANT d’écrire : `was` qui a bougé (`stale`), tables absentes, cible inconnue', async () => {
    const stale = deps({ sig: 'v2' });
    const out = await acceptExtraction('item', { mode: 'all', was: 'sig:item:v1' }, stale.fake);
    expect(out.ok).toBe(false);
    expect(out.stale).toBe(true);
    expect(out.log[0]).toMatch(
      /^Rien n’est écrit — Items : les tables du jeu ou data\/generated\/items\.json ont changé/,
    );
    expect(stale.calls).toEqual([]);

    const noTables = deps({ tables: false });
    const refused = await acceptExtraction(
      'character',
      { mode: 'minor', was: 'sig:character:v1' },
      noTables.fake,
    );
    expect(refused).toEqual({ ok: false, log: [`Rien n’est écrit — ${NO_GAME_DATA}`] });
    expect(noTables.calls).toEqual([]);

    expect(await acceptExtraction('nope', { was: 'x' }, deps().fake)).toEqual({
      ok: false,
      log: ['cible inconnue : nope'],
    });
    // Un `mode` inconnu vaut « tout » : la porte s'applique de la même façon.
    const bad = deps({ sig: 'v2' });
    expect((await acceptExtraction('item', { mode: 'weird', was: 'old' }, bad.fake)).stale).toBe(
      true,
    );
  });

  it('un item intégré, un item retiré, un item inconnu — UN commit à son nom', async () => {
    const added = deps();
    const out = await integrateItemAction('15003', 'sig:item:v1', added.fake);
    expect(out).toMatchObject({ ok: true, removed: false });
    expect(out.log).toEqual([
      'Stamina (15003) : intégré dans data/generated/items.json.',
      'images : 1 produite, 0 refaite, 0 déjà là — le staging part avec « Committer » de la section Patch.',
      'git : fait',
    ]);
    expect(added.calls).toEqual(['integrateItem 15003', 'git']);
    expect(added.git).toEqual([
      [['data/generated/items.json'], 'chore(extractor): item Stamina (15003)'],
    ]);

    const gone = deps();
    const rm = await integrateItemAction('15002', 'sig:item:v1', gone.fake);
    expect(rm).toMatchObject({ ok: true, removed: true });
    expect(rm.log[0]).toBe('Gone Gem (15002) : retiré de data/generated/items.json.');
    expect(gone.git[0][1]).toBe('chore(extractor): item Gone Gem (15002)');

    const unknown = deps();
    expect(await integrateItemAction('nope', 'sig:item:v1', unknown.fake)).toEqual({
      ok: false,
      log: ['item inconnu : nope'],
    });
    expect(unknown.calls).toEqual([]);
    expect(await integrateItemAction('', 'sig:item:v1', unknown.fake)).toEqual({
      ok: false,
      log: ['Aucun item.'],
    });
  });

  it('un item passe par la même porte : `stale` et tables absentes refusent sans rien écrire', async () => {
    const stale = deps({ sig: 'v2' });
    const out = await integrateItemAction('15003', 'sig:item:v1', stale.fake);
    expect(out.stale).toBe(true);
    expect(stale.calls).toEqual([]);
    const noTables = deps({ tables: false });
    expect((await integrateItemAction('15003', 'sig:item:v1', noTables.fake)).ok).toBe(false);
    expect(noTables.calls).toEqual([]);
  });

  it('un commit qui échoue : le geste est fait, l’issue le dit', async () => {
    const { fake } = deps({ git: { ok: false, log: ['git commit a échoué : x'] } });
    const out = await acceptExtraction('item', { mode: 'all', was: 'sig:item:v1' }, fake);
    expect(out.ok).toBe(false);
    expect(out.log.at(-1)).toBe('git commit a échoué : x');
  });
  // --- les fiches (F21) ---
  it('la vue d’ensemble et une cible disent quelles cibles ont une fiche', async () => {
    const { fake } = deps();
    const ov = await extractorOverview(fake);
    expect(ov.targets.map((t) => [t.id, t.sheet])).toEqual([
      ['character', true],
      ['effect', false],
      ['monster', true],
      ['item', false],
      ['weapon', true],
    ]);
    const target = async (id: string) => {
      const t = await extractorTarget(id, {}, fake);
      if ('error' in t || !t.tables) throw new Error('error' in t ? t.error : 'sans tables');
      return t;
    };
    expect((await target('item')).sheet).toBe(false);
    const monster = await target('monster');
    expect(monster.sheet).toBe(true);
    // La cible monster porte le select d'« Intégrer un mode ».
    expect(monster.modes).toEqual([{ value: 'joint_challenge', label: 'Joint Challenge' }]);
    expect((await target('character')).modes).toBeUndefined();
  });

  it('le select d’« Intégrer un mode » : une option par slug où un monstre frais spawne, dans l’ordre et sous les titres de `gameModeGroups`', async () => {
    const { fake } = deps();
    const at = (...ids: string[]) => ids.map((dungeon) => ({ dungeon, level: 1 }));
    const dungeon = (mode: string) => ({ mode, name: { en: mode }, monsters: [{ id: 'a' }] });
    const t = await extractorTarget(
      'monster',
      {},
      {
        ...fake,
        fresh: async () => ({
          a: { ...MON_BASE, id: 'a', name: { en: 'A' }, spawns: at('gate', 't2', 'jc') },
          b: { ...MON_BASE, id: 'b', name: { en: 'B' }, spawns: at('t1', 'hard', 'r1', 'nope') },
        }),
        encounters: async () =>
          ({
            modes: {
              tower: { en: 'Skyward Tower' },
              tower_hard: { en: 'Skyward Tower' },
              event_boss: { en: 'Joint Challenge' },
              raid_1: { en: 'Special Request: Ecology Study' },
              irregular_chase: { en: 'Pursuit Operation' },
              monad_battle_1: { en: 'Monad Gate' },
            },
            modeFamilies: {
              story: { en: 'Story' },
              special_request: { en: 'Special Request' },
            },
            dungeons: {
              t1: dungeon('tower'),
              gate: dungeon('monad_battle_1'),
              // Un mode où aucun monstre frais ne spawne : pas d'option.
              chase: dungeon('irregular_chase'),
              jc: dungeon('event_boss'),
              t2: dungeon('tower_hard'),
              r1: dungeon('raid_1'),
              hard: dungeon('normal_hard'),
            },
          }) as unknown as EncountersData,
      },
    );
    if ('error' in t || !t.tables) throw new Error('error' in t ? t.error : 'sans tables');
    // Story en tête, puis la première apparition au fil des donjons ; le titre
    // de la famille (« Special Request »), pas celui du slug ; les deux tours
    // sous le même titre, suffixé ; le skirmish, hors groupes, sous « Autres ».
    expect(t.modes).toEqual([
      { value: 'normal_hard', label: 'Story' },
      { value: 'tower', label: 'Skyward Tower (tower)' },
      { value: 'tower_hard', label: 'Skyward Tower (tower_hard)' },
      { value: 'event_boss', label: 'Joint Challenge' },
      { value: 'raid_1', label: 'Special Request' },
      { value: 'monad_battle_1', label: 'Autres (monad_battle_1)' },
    ]);
  });

  it('la fiche d’un perso NOUVEAU : le frais, ses cartes aux sprites du jeu, le plan, le lien vers la Fiche perso', async () => {
    const out = await extractorEntity('character', '2000003', deps().fake);
    if ('error' in out || !out.tables) throw new Error('error' in out ? out.error : 'sans tables');
    expect(out).toMatchObject({
      target: 'character',
      label: 'Personnages',
      key: '2000003',
      tables: true,
      review: 'added',
      fields: 5,
      was: 'sig:character:v1',
      links: { sheet: 'character/2000003' },
    });
    // Pas de diff à montrer : toutes ses feuilles, en ajout, rendues comme un diff.
    expect(out.diff.map((g) => g.title)).toEqual([
      'id',
      'name',
      'nickname',
      'showNickName',
      'skills',
    ]);
    // Le dossier des icônes d'effets n'est plus servi : `effectTile` le porte.
    expect(out).not.toHaveProperty('effectSprite');
    const c = sheetOf(out).character;
    if (!c) throw new Error('pas de perso');
    expect(c).toMatchObject({
      id: '2000003',
      name: 'Demiurge Lambda',
      element: 'fire',
      class: 'striker',
      rarity: 3,
      portrait: '/api/sprite/CT_2000003',
      costumes: ['Base'],
      missing: [],
    });
    expect(c.stats).toEqual([
      { slug: 'atk', abbr: 'ATK', value: '100 – 1000' },
      { slug: 'hp', abbr: 'HP', value: '50' },
    ]);
    expect(c.tags.map((t) => t.slug)).toEqual(['festival']);
    expect(c.cards.map((k) => [k.id, k.name, k.typeLabel, k.iconSrc, k.desc])).toEqual([
      ['101', 'S1', 'first', '/api/sprite/IC_101', 'Deal dmg'],
    ]);
    expect(out.plan).toEqual({
      files: [
        'characters.json',
        'skills.json',
        'characters-slug-to-id.json',
        'character-release.json',
        'data/generated/damage/* et data/generated/solver/* (re-dérivés)',
        'les images du perso et de ses skills, stagées',
      ],
      commit: 'chore(extractor): character Demiurge Lambda (2000003) integre',
    });
    // Sans date de sortie : la fiche le dit, le geste sera refusé.
    const refused = await extractorEntity('character', '2000003', deps({ missing: true }).fake);
    expect(sheetOf(refused).character?.missing).toEqual([{ id: '2000003', label: 'Lambda' }]);
  });

  it('la fiche d’un perso MODIFIÉ porte le diff de la cible ; un disparu n’a pas de frais', async () => {
    const out = await extractorEntity('character', '2000001', deps().fake);
    if ('error' in out || !out.tables) throw new Error('error' in out ? out.error : 'sans tables');
    expect(out).toMatchObject({ review: 'changed', fields: 3 });
    expect(out.diff.map((g) => g.title)).toEqual(['costumes › #9', 'profile', 'skills']);
    expect(sheetOf(out).character?.name).toBe('Aer');
    const gone = await extractorEntity('character', '2000002', deps().fake);
    if ('error' in gone || !gone.tables)
      throw new Error('error' in gone ? gone.error : 'sans tables');
    expect(gone).toMatchObject({ review: 'removed', character: null, plan: null, links: {} });
    // Le disparu, en miroir : ses feuilles committées, en retrait.
    expect(gone.diff.map((g) => g.title)).toEqual(['id', 'name']);
  });

  it('la fiche d’un monstre : l’en-tête aux sprites, les stats par rencontre, les rencontres, les skills, les archives, le lien vers Monstres', async () => {
    const out = await extractorEntity('monster', '400101', deps().fake);
    if ('error' in out || !out.tables) throw new Error('error' in out ? out.error : 'sans tables');
    expect(out).toMatchObject({
      review: 'changed',
      fields: 1,
      links: { chips: 'monsters/400101' },
    });
    const m = sheetOf(out).monster;
    if (!m) throw new Error('pas de monstre');
    expect(m).toMatchObject({
      id: '400101',
      name: 'Slime',
      type: 'boss',
      iconSrc: '/api/sprite/MT_1',
      slotSrc: '/api/sprite/GD_Slot_Bg_03',
      badgeSrc: '/api/sprite/CT_Slot_Boss',
      committedOnly: false,
      immunities: { chips: [], unresolved: [] },
    });
    expect(m.stats.template).toBe(false);
    expect(m.stats.options.map((o) => [o.label, o.where])).toEqual([
      ['Lv 90', 'Joint Challenge · Annihilator VH'],
    ]);
    // Lv 90, ATK +10 % sur le templet 1..2 : 1 + floor(1 × 89 / 99) = 1 → 1.
    expect(m.stats.options[0].cells).toEqual([{ slug: 'hp', abbr: 'HP', value: '1' }]);
    expect(m.encounters).toEqual({
      rows: [{ mode: 'Joint Challenge', name: 'Annihilator VH', level: 90 }],
      more: 0,
      total: 1,
    });
    expect(m.relations).toEqual({ summonedBy: [], linkedTo: [], summons: [] });
    expect(m.cards.map((k) => [k.id, k.name, k.typeLabel, k.iconSrc])).toEqual([
      ['m1', 'Bite', 'monster_1', '/api/sprite/IC_m1'],
    ]);
    expect(m.archives).toEqual([
      {
        key: '400101@1',
        version: 1,
        ref: 'abc1234',
        committedAt: '2026-10-01T10:00:00+02:00',
        gameVersion: '1.4.14',
        label: 'avant la refonte',
        skills: 1,
        // Personne ne l'épingle : orpheline.
        pinnedBy: [],
      },
    ]);
    // L'index inverse : la même archive, épinglée par une version de guide.
    const pin: PinRef = {
      guide: 'joint-challenge/annihilator',
      field: 'version.pinned',
      version: '2026-08',
    };
    const pinned = sheetOf(
      await extractorEntity('monster', '400101', deps({ pinners: { '400101@1': [pin] } }).fake),
    ).monster;
    expect(pinned?.archives.map((a) => [a.key, a.pinnedBy])).toEqual([['400101@1', [pin]]]);
    expect(out.plan).toEqual({
      files: [
        'monsters.json',
        'monster-skills.json',
        'encounters.json (ses donjons)',
        'data/generated/damage/* et data/generated/solver/* (re-dérivés)',
      ],
      commit: 'chore(extractor): monster Slime (400101) integre',
    });
    // Un monstre inconnu du frais et du committé.
    const none = await extractorEntity('monster', '999', deps().fake);
    if ('error' in none || !none.tables)
      throw new Error('error' in none ? none.error : 'sans tables');
    expect(none).toMatchObject({ review: 'same', monster: null, plan: null });
  });

  it('la fiche d’une arme par l’id d’un MEMBRE : la famille depuis le frais, ses sprites, le plan à l’id de la famille', async () => {
    const out = await extractorEntity('weapon', '1002', deps().fake);
    if ('error' in out || !out.tables) throw new Error('error' in out ? out.error : 'sans tables');
    expect(out).toMatchObject({ review: 'added', key: '1002', links: {} });
    const gear = sheetOf(out).gear;
    expect(gear).toMatchObject({
      kind: 'family',
      id: '1001',
      name: { en: 'Steel Sword' },
      icon: 'TI_W_1002',
      iconSrc: '/api/sprite/TI_W_1002',
      frame: '/images/ui/bg/TI_Slot_Unique.webp',
      grade: 'unique',
      stars: [5, 6],
      mainStats: ['ATK%'],
      members: ['1001', '1002'],
    });
    if (!gear) throw new Error('pas d’équipement');
    expect(gear.passives.map((p) => [p.name, p.iconSrc, p.first])).toEqual([
      ['Fury', '/api/sprite/IC_pa', 'ATK +<color=#28d9ed>10%</color>'],
    ]);
    expect(out.plan).toEqual({
      files: [
        'equipment/weapon.json (toute la famille)',
        'equipment/families.json',
        'equipment/pools.json, passives.json, breakLimits.json (les records référencés)',
        'les icônes de la famille et de ses passifs, stagées',
      ],
      commit: 'chore(extractor): weapon Steel Sword (1001) integre',
    });
    const none = await extractorEntity('weapon', '9999', deps().fake);
    if ('error' in none || !none.tables)
      throw new Error('error' in none ? none.error : 'sans tables');
    expect(none).toMatchObject({ gear: null, plan: null });
  });

  it('pas de fiche : une cible sans fiche ou inconnue est un 404 ; sans tables, la raison', async () => {
    expect(await extractorEntity('effect', 'x', deps().fake)).toEqual({
      error: 'pas de fiche pour la cible effect',
      status: 404,
    });
    expect(await extractorEntity('nope', 'x', deps().fake)).toEqual({
      error: 'cible inconnue : nope',
      status: 404,
    });
    expect(await extractorEntity('character', '2000003', deps({ tables: false }).fake)).toEqual({
      target: 'character',
      label: 'Personnages',
      file: 'characters.json',
      key: '2000003',
      tables: false,
      reason: NO_GAME_DATA,
      was: '',
    });
  });

  it('« Intégrer » un perso : le moteur (sync compris), ses fichiers ET ceux de damage/solver dans UN commit, le bilan d’images', async () => {
    const { calls, git, fake } = deps({ assets: ASSETS });
    const out = await integrateEntity('character', '2000003', 'sig:character:v1', fake);
    expect(out.ok).toBe(true);
    expect(out.assets).toEqual(ASSETS);
    expect(out.log).toEqual([
      'Demiurge Lambda (2000003) : intégré — characters.json, skills.json, characters-slug-to-id.json, character-release.json ; damage et solver re-dérivés.',
      'images : 2 produites, 1 refaite, 3 déjà là, 1 manquante — le staging part avec « Committer » de la section Patch.',
      'image manquante : images/x.webp — absente du jeu',
      'git : fait',
    ]);
    expect(calls).toEqual(['integrateCharacter 2000003', 'git']);
    expect(git).toEqual([
      [
        [
          'data/generated/characters.json',
          'data/generated/skills.json',
          'data/generated/characters-slug-to-id.json',
          'data/generated/character-release.json',
          ...DERIVED,
        ],
        'chore(extractor): character Demiurge Lambda (2000003) integre',
      ],
    ]);
  });

  it('un perso sans date de sortie est REFUSÉ avant d’écrire : la clé à ajouter au curé, rien d’appelé', async () => {
    const { calls, fake } = deps({ missing: true });
    const out = await integrateEntity('character', '2000003', 'sig:character:v1', fake);
    expect(out.ok).toBe(false);
    expect(out.missing).toEqual([{ id: '2000003', label: 'Lambda' }]);
    expect(out.log[0]).toBe(
      'Rien n’est écrit — Lambda (2000003) n’a de date de sortie d’aucune source : ajouter « 2000003 » à data/curated/character-release.json (à la main, « id » : « AAAA-MM-JJ »), puis relire la fiche.',
    );
    expect(calls).toEqual([]);
  });

  it('« Intégrer » un monstre : pas d’images, damage et solver dans le commit ; une arme : la famille, sans re-dérivation', async () => {
    const m = deps();
    const out = await integrateEntity('monster', '400101', 'sig:monster:v1', m.fake);
    expect(out).toMatchObject({ ok: true, assets: null });
    expect(out.log[0]).toBe(
      'Slime (400101) : intégré — monsters.json, monster-skills.json, encounters.json ; damage et solver re-dérivés.',
    );
    expect(m.calls).toEqual(['integrateMonster 400101', 'git']);
    expect(m.git).toEqual([
      [
        [
          'data/generated/monsters.json',
          'data/generated/monster-skills.json',
          'data/generated/encounters.json',
          ...DERIVED,
        ],
        'chore(extractor): monster Slime (400101) integre',
      ],
    ]);

    const w = deps();
    const gear = await integrateEntity('weapon', '1002', 'sig:weapon:v1', w.fake);
    expect(gear.ok).toBe(true);
    expect(gear.log[0]).toBe(
      'Steel Sword (1001) : intégré — equipment/weapon.json, equipment/families.json.',
    );
    // Le kind d'intégration et l'id de la FAMILLE, pas le membre cliqué.
    expect(w.calls).toEqual(['integrateEquipment weapon 1001', 'git']);
    expect(w.git).toEqual([
      [
        ['data/generated/equipment/weapon.json', 'data/generated/equipment/families.json'],
        'chore(extractor): weapon Steel Sword (1001) integre',
      ],
    ]);
  });

  it('« Intégrer » passe par la même porte : `stale`, tables absentes, cible sans fiche, clé vide, entité absente du frais', async () => {
    const stale = deps({ sig: 'v2' });
    const out = await integrateEntity('character', '2000003', 'sig:character:v1', stale.fake);
    expect(out).toMatchObject({ ok: false, stale: true });
    expect(stale.calls).toEqual([]);
    const noTables = deps({ tables: false });
    expect(await integrateEntity('monster', '400101', 'x', noTables.fake)).toEqual({
      ok: false,
      log: [`Rien n’est écrit — ${NO_GAME_DATA}`],
    });
    expect(await integrateEntity('item', '15003', 'sig:item:v1', deps().fake)).toEqual({
      ok: false,
      log: ['pas de fiche pour la cible item'],
    });
    expect(await integrateEntity('character', '', 'x', deps().fake)).toEqual({
      ok: false,
      log: ['Aucune entité.'],
    });
    const gone = deps();
    expect(await integrateEntity('character', '2000002', 'sig:character:v1', gone.fake)).toEqual({
      ok: false,
      log: ['perso 2000002 absent de l’extraction fraîche'],
    });
    expect(gone.calls).toEqual([]);
    expect(await integrateEntity('weapon', '9999', 'sig:weapon:v1', deps().fake)).toEqual({
      ok: false,
      log: ['weapon 9999 absent de l’extraction fraîche'],
    });
  });

  it('le PLAN d’un mode : les spawnés puis leurs adds, le compte, le message, `was` ; un mode vide le dit', async () => {
    const plan = await planMode('joint_challenge', deps().fake);
    expect(plan).toEqual({
      mode: 'joint_challenge',
      label: 'Joint Challenge',
      ids: [
        { id: '400101', name: 'Slime', add: false },
        { id: '400102', name: 'Off-site mob', add: false },
      ],
      count: 2,
      commit: 'chore(extractor): mode joint_challenge — 2 monstres integres',
      was: 'sig:monster:v1',
    });
    expect(await planMode('nope', deps().fake)).toMatchObject({
      mode: 'nope',
      label: 'nope',
      ids: [],
      count: 0,
    });
    expect(await planMode('', deps().fake)).toEqual({ error: 'mode manquant', status: 400 });
    expect(await planMode('joint_challenge', deps({ tables: false }).fake)).toEqual({
      error: NO_GAME_DATA,
      status: 409,
    });
  });

  it('« Intégrer un mode » : le moteur, les trois fichiers et damage/solver dans UN commit au compte écrit ; un mode vide est refusé avant', async () => {
    const { calls, git, fake } = deps();
    const out = await integrateMode('joint_challenge', 'sig:monster:v1', fake);
    expect(out).toMatchObject({ ok: true, assets: null, ids: ['400101', '400102'] });
    expect(out.log[0]).toBe(
      'mode Joint Challenge : 2 monstres intégrés — monsters.json, monster-skills.json, encounters.json ; damage et solver re-dérivés.',
    );
    expect(calls).toEqual(['integrateMode joint_challenge', 'git']);
    expect(git).toEqual([
      [
        [
          'data/generated/monsters.json',
          'data/generated/monster-skills.json',
          'data/generated/encounters.json',
          ...DERIVED,
        ],
        'chore(extractor): mode joint_challenge — 2 monstres integres',
      ],
    ]);
    const empty = deps();
    expect(await integrateMode('nope', 'sig:monster:v1', empty.fake)).toEqual({
      ok: false,
      log: ['Rien n’est écrit — aucun monstre ne spawne dans le mode « nope ».'],
    });
    expect(empty.calls).toEqual([]);
    expect((await integrateMode('joint_challenge', 'old', deps().fake)).stale).toBe(true);
    expect(await integrateMode('', 'x', deps().fake)).toEqual({ ok: false, log: ['Aucun mode.'] });
  });

  it('un sprite : par basename, insensible à la casse, extension tolérée ; 404 sinon, et jamais un chemin', () => {
    const index = deps().fake.spriteIndex();
    expect(spriteFile('MT_1', index)).toEqual({ file: '/game/MT_1.png', type: 'image/png' });
    expect(spriteFile('mt_1.png', index)).toEqual({ file: '/game/MT_1.png', type: 'image/png' });
    expect(spriteFile('MT_2', index)).toBeNull();
    expect(spriteFile('../MT_1', index)).toBeNull();
    expect(spriteFile('', index)).toBeNull();
  });
});

describe('Extraction — freezePlan, freezeMonster : « Figer et ré-épingler », moteur, guides et git injectés', () => {
  const CONTENTS = 'src/app/[lang]/guides/_contents';
  const ID = '4318062';
  /** Un plat qui NOMME le boss, un plat qui l'atteint par un combat, un versionné à deux versions. */
  const GUIDES: FreezeGuide[] = [
    { category: 'special-request', slug: 'flat-boss', bossId: ID, versions: [] },
    { category: 'adventure', slug: 'flat-group', versions: [] },
    {
      category: 'joint-challenge',
      slug: 'annihilator',
      bossId: ID,
      versions: [{ key: '2026-10' }, { key: '2026-08' }],
    },
  ];
  /** Ce que `planRepin` rendrait pour chacun, la clé posée. */
  const FLAT = (key: string): Pick<RepinPlan, 'edits' | 'pending' | 'kept'> => ({
    edits: [
      {
        guide: 'special-request/flat-boss',
        file: 'special-request/flat-boss/meta.json',
        field: 'meta.bossId',
        before: ID,
        after: key,
      },
    ],
    pending: [{ guide: 'adventure/flat-group', origin: 'meta.group', group: 'g-flat' }],
    kept: [],
  });
  const VERSIONED = (): Pick<RepinPlan, 'edits' | 'pending' | 'kept'> => ({
    edits: [],
    pending: [
      {
        guide: 'joint-challenge/annihilator',
        origin: 'version.config',
        version: '2026-10',
        group: 'jc-annihilator',
      },
    ],
    kept: [
      {
        guide: 'joint-challenge/annihilator',
        field: 'meta.bossId',
        reason: 'a versioned guide’s meta.bossId carries its portrait and heading',
      },
      {
        guide: 'joint-challenge/annihilator',
        field: 'version.pinned',
        version: '2026-08',
        reason: 'already frozen on this monster',
      },
    ],
  });
  type Scenario = 'flat' | 'versioned' | 'both' | 'none';

  function deps(
    over: {
      scenario?: Scenario;
      archives?: number[];
      dirty?: string[];
      /** Ce que le disque porte pour le monstre quand `monsters.json` est sale. */
      diskMonster?: unknown;
      head?: string;
      git?: Outcome;
      /** `versionMonster` lève. */
      throws?: string;
      /** Le `meta.json` de ce guide porte déjà la date du jour. */
      alreadyStamped?: string[];
    } = {},
  ) {
    const calls: string[] = [];
    const git: [string[], string][] = [];
    const scenario = over.scenario ?? 'both';
    const archives = [...(over.archives ?? [1])];
    const committed = { id: ID, name: { en: 'Annihilator' }, skills: ['s1'] };
    const fake: FreezeDeps = {
      monster: (id) => (id === ID ? (committed as unknown as Monster) : undefined),
      archives: async () => archives.map((version) => ({ version })),
      head: () => ({
        ref: over.head ?? 'abc1234',
        committedAt: '2026-10-12T09:00:00+02:00',
        gameVersion: '1.4.14',
      }),
      dirty: (paths) => {
        expect([...paths]).toEqual(Object.values(MONSTER_FILES));
        return over.dirty ?? [];
      },
      headJson: (path) => (path === MONSTER_FILES.monsters ? { [ID]: committed } : {}),
      diskJson: (path) =>
        path === MONSTER_FILES.monsters ? { [ID]: over.diskMonster ?? committed } : {},
      guides: () => GUIDES,
      planRepin: (id, key) => {
        calls.push(`planRepin ${id} ${key}`);
        const flat = scenario === 'flat' || scenario === 'both' ? FLAT(key) : null;
        const versioned = scenario === 'versioned' || scenario === 'both' ? VERSIONED() : null;
        return {
          id,
          key,
          edits: [...(flat?.edits ?? []), ...(versioned?.edits ?? [])],
          pending: [...(flat?.pending ?? []), ...(versioned?.pending ?? [])],
          kept: [...(flat?.kept ?? []), ...(versioned?.kept ?? [])],
        };
      },
      applyRepin: async (plan): Promise<RepinResult> => {
        calls.push(`applyRepin ${plan.key}`);
        return {
          files: [...new Set(plan.edits.map((e) => e.file))],
          applied: plan.edits,
          skipped: [],
          pinnedVersions: plan.pending
            .filter((x) => x.origin === 'version.config')
            .map((x) => `${x.guide}@${x.version}`),
          pending: plan.pending.filter((x) => x.origin !== 'version.config'),
          kept: plan.kept,
        };
      },
      versionMonster: async (id, opts) => {
        calls.push(`versionMonster ${id} ${opts.ref} ${opts.label ?? '(sans note)'}`);
        if (over.throws) throw new Error(over.throws);
        const version = Math.max(0, ...archives) + 1;
        archives.push(version);
        return {
          key: `${id}@${version}`,
          id,
          version,
          name: 'Annihilator',
          skills: 6,
          ref: 'abc1234',
          gameVersion: '1.4.14',
          file: `data/generated/monster-archive/${id}@${version}.json`,
        };
      },
      stamp: async (meta, date) => {
        calls.push(`stamp ${meta.slice(CONTENTS.length + 1)} ${date}`);
        return !(over.alreadyStamped ?? []).some((g) => meta.includes(`/${g}/`));
      },
      today: () => '2026-10-12',
      commitPaths: (paths, message) => {
        calls.push('git');
        git.push([paths, message]);
        return over.git ?? { ok: true, log: ['git : fait'] };
      },
    };
    return { calls, git, fake };
  }

  /** Le plan, ou une levée si la route a répondu par une erreur. */
  async function planOf(fake: FreezeDeps, id = ID) {
    const out = await freezePlan(id, fake);
    if ('error' in out) throw new Error(out.error);
    return out;
  }

  it('le plan d’un monstre qu’un guide PLAT nomme : l’édition du bossId, le combat du plat en attente', async () => {
    const { calls, fake } = deps({ scenario: 'flat', archives: [] });
    const p = await planOf(fake);
    expect(p).toMatchObject({
      id: ID,
      name: 'Annihilator',
      key: `${ID}@1`,
      version: 1,
      file: `data/generated/monster-archive/${ID}@1.json`,
      head: { ref: 'abc1234', committedAt: '2026-10-12T09:00:00+02:00', gameVersion: '1.4.14' },
      guides: 1,
      dirty: [],
      commit: `chore(monsters): Annihilator (${ID}) fige en v1, 1 guide re-epingle`,
    });
    expect(p.edits).toEqual([
      { guide: 'special-request/flat-boss', field: 'meta.bossId', before: ID, after: `${ID}@1` },
    ]);
    expect(p.pins).toEqual([]);
    expect(p.kept).toEqual([]);
    // Le guide plat qui passe par un combat : rien d'automatique, un lien vers Guides.
    expect(p.pending).toEqual([
      { guide: 'adventure/flat-group', group: 'g-flat', go: 'guides/adventure/flat-group' },
    ]);
    expect(p.stamps).toEqual(['special-request/flat-boss']);
    // Rien n'est écrit : le plan seul a été demandé, pour la clé à venir.
    expect(calls).toEqual([`planRepin ${ID} ${ID}@1`]);
  });

  it('le plan d’un monstre qu’un guide VERSIONNÉ désigne : la version épinglée, le bossId gardé, la version déjà figée gardée', async () => {
    const p = await planOf(deps({ scenario: 'versioned' }).fake);
    expect(p.key).toBe(`${ID}@2`);
    expect(p.edits).toEqual([]);
    expect(p.pins).toEqual([
      { guide: 'joint-challenge/annihilator', version: '2026-10', group: 'jc-annihilator' },
    ]);
    // Les `kept`, en français : le bossId d'un versionné n'est JAMAIS épinglé.
    expect(p.kept.map((k) => [k.field, k.version])).toEqual([
      ['meta.bossId', undefined],
      ['version.pinned', '2026-08'],
    ]);
    expect(p.kept[0].why).toContain('jamais épinglé');
    expect(p.kept[1].why).toContain('garde l’archive');
    expect(p.pending).toEqual([]);
    // La version épinglée est la plus récente : le guide sera re-daté.
    expect(p.stamps).toEqual(['joint-challenge/annihilator']);
    expect(p.commit).toBe(`chore(monsters): Annihilator (${ID}) fige en v2, 1 guide re-epingle`);
  });

  it('le plan par les deux : deux guides ré-épinglés, comptés par guide', async () => {
    const p = await planOf(deps().fake);
    expect([p.edits.length, p.pins.length, p.kept.length, p.pending.length]).toEqual([1, 1, 2, 1]);
    expect(p.guides).toBe(2);
    expect(p.stamps).toEqual(['special-request/flat-boss', 'joint-challenge/annihilator']);
    expect(p.commit).toBe(`chore(monsters): Annihilator (${ID}) fige en v2, 2 guides re-epingles`);
  });

  it('un monstre que personne ne désigne : un plan vide ; absent du committé ou sans id : une erreur', async () => {
    const p = await planOf(deps({ scenario: 'none', archives: [] }).fake);
    expect([p.edits, p.pins, p.kept, p.pending, p.stamps, p.guides]).toEqual([
      [],
      [],
      [],
      [],
      [],
      0,
    ]);
    expect(await freezePlan('999', deps().fake)).toEqual({
      error: 'monstre 999 absent du committé : rien à figer',
      status: 404,
    });
    expect(await freezePlan('', deps().fake)).toEqual({ error: 'monstre manquant', status: 400 });
    expect(await freezePlan(undefined, deps().fake)).toMatchObject({ status: 400 });
  });

  it('le disque diffère de HEAD : le plan le dit, « Figer » passe et le journal avertit AVANT l’archive', async () => {
    const dirty = {
      dirty: [MONSTER_FILES.monsters],
      diskMonster: { id: ID, skills: ['s1', 's2'] },
    };
    const p = await planOf(deps(dirty).fake);
    expect(p.dirty).toEqual([MONSTER_FILES.monsters]);
    // `was` ne signe pas `dirty` : le plan d'un monstre propre porte le même.
    expect(p.was).toBe((await planOf(deps().fake)).was);
    const { calls, git, fake } = deps(dirty);
    const lines: string[] = [];
    const out = await freezeMonster(ID, { was: p.was }, fake, (line, doing) =>
      lines.push(`${doing ? '…' : '✓'} ${line}`),
    );
    expect(out.ok).toBe(true);
    expect(out).not.toHaveProperty('dirty');
    const warning =
      'le disque diffère de HEAD pour ce monstre (data/generated/monsters.json) : l’archive fige l’état COMMITTÉ abc1234 du 2026-10-12, pas celui du disque';
    expect(out.log[0]).toBe(warning);
    // L'avertissement précède l'annonce de l'archive, et c'est bien HEAD qui est figé.
    expect(lines.slice(0, 2)).toEqual([
      `✓ ${warning}`,
      `… Annihilator (${ID}) : état de abc1234 figé sous ${ID}@2`,
    ]);
    expect(calls.slice(0, 3)).toEqual([
      `planRepin ${ID} ${ID}@2`,
      `versionMonster ${ID} HEAD (sans note)`,
      `applyRepin ${ID}@2`,
    ]);
    // Le commit ne porte que l'archive et les guides : rien de `data/generated/` hors l'archive.
    expect(git).toHaveLength(1);
    expect(git[0][0].filter((f) => Object.values(MONSTER_FILES).includes(f as never))).toEqual([]);
    expect(out.report?.key).toBe(`${ID}@2`);
    // Un monstre propre : pas de ligne d'avertissement.
    const clean = deps();
    const quiet = await freezeMonster(ID, { was: p.was }, clean.fake);
    expect(quiet.log.some((l) => l.startsWith('le disque diffère de HEAD'))).toBe(false);
    // Le moteur qui lève sur un monstre sale : l'avertissement reste devant le refus.
    const thrown = deps({ ...dirty, throws: 'monstre 4318062 introuvable à `HEAD`' });
    expect((await freezeMonster(ID, { was: p.was }, thrown.fake)).log).toEqual([
      warning,
      'Rien n’est figé — monstre 4318062 introuvable à `HEAD`',
    ]);
    // Le fichier est sale pour un AUTRE monstre : rien à dire de celui-ci.
    const other = deps({ dirty: [MONSTER_FILES.monsters] });
    expect((await planOf(other.fake)).dirty).toEqual([]);
  });

  it('`was` périmé : le plan recalculé n’est plus celui montré — refus, relecture, rien d’écrit', async () => {
    const was = (await planOf(deps().fake)).was;
    // Une archive de plus (la CLI), un commit passé, un guide épinglé à la main entre-temps.
    for (const over of [{ archives: [1, 2] }, { head: 'def5678' }, { scenario: 'flat' as const }]) {
      const { calls, git, fake } = deps(over);
      const out = await freezeMonster(ID, { was }, fake);
      expect(out).toMatchObject({ ok: false, stale: true });
      expect(out.log[0]).toMatch(/^Rien n’est figé — le plan de Annihilator/);
      expect(calls.filter((c) => !c.startsWith('planRepin'))).toEqual([]);
      expect(git).toEqual([]);
    }
    // Sans `was` du tout : même refus.
    expect((await freezeMonster(ID, {}, deps().fake)).stale).toBe(true);
  });

  it('« Figer » : l’archive de HEAD avec sa note, le ré-épinglage, le stamp des SEULS guides touchés, UN commit', async () => {
    const { calls, git, fake } = deps();
    const was = (await planOf(fake)).was;
    calls.length = 0;
    const lines: string[] = [];
    const out = await freezeMonster(
      ID,
      { was, label: '  avant la   refonte 1.11 ' },
      fake,
      (line, doing) => lines.push(`${doing ? '…' : '✓'} ${line}`),
    );
    expect(out.ok).toBe(true);
    // L'ordre : le plan recalculé, l'archive, le ré-épinglage, le stamp, le commit.
    expect(calls).toEqual([
      `planRepin ${ID} ${ID}@2`,
      `versionMonster ${ID} HEAD avant la refonte 1.11`,
      `applyRepin ${ID}@2`,
      'stamp special-request/flat-boss/meta.json 2026-10-12',
      'stamp joint-challenge/annihilator/meta.json 2026-10-12',
      'git',
    ]);
    // UN commit : l'archive, le meta.json du plat, le config.json de la version
    // épinglée, et le meta.json re-daté du versionné — pas le guide en attente.
    expect(git).toEqual([
      [
        [
          `data/generated/monster-archive/${ID}@2.json`,
          `${CONTENTS}/special-request/flat-boss/meta.json`,
          `${CONTENTS}/joint-challenge/annihilator/versions/2026-10/config.json`,
          `${CONTENTS}/joint-challenge/annihilator/meta.json`,
        ],
        `chore(monsters): Annihilator (${ID}) fige en v2, 2 guides re-epingles`,
      ],
    ]);
    expect(out.report).toMatchObject({
      key: `${ID}@2`,
      version: 2,
      skills: 6,
      edits: [
        { guide: 'special-request/flat-boss', field: 'meta.bossId', before: ID, after: `${ID}@2` },
      ],
      pinned: [{ guide: 'joint-challenge/annihilator', version: '2026-10' }],
      pending: [
        { guide: 'adventure/flat-group', group: 'g-flat', go: 'guides/adventure/flat-group' },
      ],
      skipped: [],
      stamped: ['special-request/flat-boss', 'joint-challenge/annihilator'],
    });
    expect(out.report?.kept).toHaveLength(2);
    expect(out.log).toEqual([
      `${ID}@2 figé : data/generated/monster-archive/${ID}@2.json — 6 skills, source abc1234, jeu 1.4.14, note « avant la refonte 1.11 ».`,
      `special-request/flat-boss : meta.bossId → ${ID}@2`,
      `joint-challenge/annihilator : version 2026-10 épinglée sur ${ID}@2`,
      'meta.updated : 2026-10-12 — special-request/flat-boss, joint-challenge/annihilator',
      'git : fait',
    ]);
    expect(lines[0]).toBe(`… Annihilator (${ID}) : état de abc1234 figé sous ${ID}@2`);
  });

  it('« Figer » sans guide à ré-épingler : l’archive seule, orpheline, ni stamp ni note', async () => {
    const { calls, git, fake } = deps({ scenario: 'none', archives: [] });
    const was = (await planOf(fake)).was;
    calls.length = 0;
    const out = await freezeMonster(ID, { was, label: 42 }, fake);
    expect(out.ok).toBe(true);
    expect(calls).toEqual([
      `planRepin ${ID} ${ID}@1`,
      `versionMonster ${ID} HEAD (sans note)`,
      `applyRepin ${ID}@1`,
      'git',
    ]);
    expect(git).toEqual([
      [
        [`data/generated/monster-archive/${ID}@1.json`],
        `chore(monsters): Annihilator (${ID}) fige en v1, 0 guide re-epingle`,
      ],
    ]);
    expect(out.log).toContain('aucun guide à ré-épingler : l’archive naît orpheline.');
  });

  it('un meta.json déjà à la date du jour n’est pas dit re-daté, mais part quand même s’il a été ré-épinglé', async () => {
    const { git, fake } = deps({ alreadyStamped: ['flat-boss', 'annihilator'] });
    const out = await freezeMonster(ID, { was: (await planOf(fake)).was }, fake);
    expect(out.report?.stamped).toEqual([]);
    expect(git[0][0]).toEqual([
      `data/generated/monster-archive/${ID}@2.json`,
      `${CONTENTS}/special-request/flat-boss/meta.json`,
      `${CONTENTS}/joint-challenge/annihilator/versions/2026-10/config.json`,
    ]);
  });

  it('le moteur qui lève, un commit refusé, un monstre inconnu : dits, sans rien de plus', async () => {
    const thrown = deps({ throws: 'monstre 4318062 introuvable à `HEAD`' });
    const out = await freezeMonster(ID, { was: (await planOf(thrown.fake)).was }, thrown.fake);
    expect(out).toEqual({
      ok: false,
      log: ['Rien n’est figé — monstre 4318062 introuvable à `HEAD`'],
    });
    expect(thrown.git).toEqual([]);
    const refused = deps({ git: { ok: false, log: ['git commit a échoué : x'] } });
    const r = await freezeMonster(ID, { was: (await planOf(refused.fake)).was }, refused.fake);
    expect(r.ok).toBe(false);
    expect(r.log.at(-1)).toBe('git commit a échoué : x');
    expect(r.report?.key).toBe(`${ID}@2`);
    expect(await freezeMonster('999', {}, deps().fake)).toEqual({
      ok: false,
      log: ['Rien n’est figé — monstre 999 absent du committé.'],
    });
    expect(await freezeMonster(undefined, {}, deps().fake)).toEqual({
      ok: false,
      log: ['Aucun monstre.'],
    });
  });
});
