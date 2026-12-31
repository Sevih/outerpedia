import { isVideoPlatform } from '@/lib/admin/video-add';
import {
  characterKitCards,
  characterKitExtras,
  kitEffectCatalog,
  pickKitCards,
} from '@/lib/admin/character-kit';
import { RELEASE_CURATED_PATH } from '@/lib/admin/release-check';
import {
  applyCharacterKitCuration,
  loadCharacterKitSections,
  type CharacterKitPatch,
} from '@/lib/admin/character-skill-curated-store';
import { upsertCharacterCurated } from '@/lib/admin/curated-store';
import { upsertEeCurated, type EeCuratedPatch } from '@/lib/admin/equipment-curated-store';
import { resolveInlineBatch } from '@/lib/admin/inline-preview';
import { buildInlineRefs } from '@/lib/admin/inline-refs';
import { loadCuratedCharacters } from '@/lib/data/curated';
import { loadCuratedJson } from '@/lib/data/disk';
import { getMergedEffects } from '@/lib/data/effects';
import {
  characterDisplayName,
  getAllCharacters,
  getCharacter,
  getCharacterListItems,
  slugForId,
} from '@/lib/data/characters';
import { gearById, getEEViews, loadEquipmentEditorial } from '@/lib/data/equipment';
import { eeEditorChips, eeModelForView, type EeChipMeta } from '@/lib/data/equipment-detail';
import { loadGearReco } from '@/lib/data/gear-reco';
import { loadShortNames } from '@/lib/data/short-names';
import { img } from '@/lib/images';
import { DEFAULT_LANG, LANGS, isValidLang, type Lang } from '@/lib/i18n/config';
import { checkText, type InlineSegment } from '@/lib/parse-text';
import { transcendenceLabel } from '@/lib/transcendence';
import type { EffectOption, KitEditorCard, KitExtras } from '@/lib/admin/character-kit';
import {
  CURATED_ROLES,
  CURATED_STEP_RARITY,
  EE_TIERS,
  HUMAN_TAGS,
  TIERS,
} from '@/components/tierlist/tiers';
import type {
  CharacterCurated,
  GearBuild,
  LocalizedText,
  ProsCons,
  SkillPriority,
  VideoRef,
} from '@contracts';
import { isPvpEligible, type SynergyGroup } from '@datagen/curated/character';
import type { EquipmentCuratedEntry } from '@datagen/curated/equipment';
import { refreshVideoMeta } from '@datagen/video-meta';
import {
  DEV_SITE_BASE_DEFAULT,
  NOTE_LANGS,
  type Outcome,
  type Report,
  journal,
  sameJson,
} from './common';
import { EFFECT_SPRITE } from './effects';
import { mtimeOf, readGeneratedJson } from './extraction';
import { GEAR_RECO_PATH, tagsOf } from './gear-reco';
import { commitPaths } from './git';
import { SHORT_NAMES_PATH } from './names';
import {
  FIELD_LABELS,
  type RankChange,
  type RankDisk,
  type RankField,
  isEe,
  isTable,
  planRankChanges,
  rankDisk,
  rankSteps,
  withField,
} from './ranks';
import { VIDEO_META_PATH, refreshVideoCache } from './videos';

// ------------------------------------------------------------ fiche perso ----

/**
 * Le curé des persos, celui des EE quand un rang ou des chips d'EE partent avec
 * la fiche (sous-onglet EE), et celui des chips de skills (sous-onglet Skills).
 */
const CHARACTERS_PATH = 'data/curated/characters.json';
const EQUIPMENT_PATH = 'data/curated/equipment.json';
const CHARACTER_SKILLS_PATH = 'data/curated/character-skills.json';
/** Les dates de sortie servies au site : dérivées des notes de MAJ, le curé par-dessus. */
const RELEASE_GENERATED_PATH = 'data/generated/character-release.json';

/** Un perso du roster, pour l'en-tête de la fiche et le picker de héros. */
export interface SheetRosterRow {
  id: string;
  /** Nom COMPLET en anglais, comme dans Rangs et Gear reco. */
  name: string;
  element: string;
  class: string;
  subClass: string;
  rarity: number;
}

type RosterItem = ReturnType<typeof getCharacterListItems>[number];

const sheetRosterRow = (c: RosterItem): SheetRosterRow => ({
  id: c.id,
  name: characterDisplayName(c),
  element: c.element,
  class: c.class,
  subClass: c.subClass ?? '',
  rarity: c.rarity,
});

/**
 * Le roster de la « Fiche perso », par nom : ce que le picker de héros montre.
 * Servi à part de l'état d'un perso — lu une fois, pas à chaque perso ouvert.
 */
export function characterRoster(): { roster: SheetRosterRow[] } {
  return {
    roster: getCharacterListItems()
      .map(sheetRosterRow)
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Un champ du récap : ce qui est curé, et les persos à qui il manque. */
export interface CoverageField {
  key: string;
  label: string;
  /**
   * Où le champ se règle : un sous-onglet de la fiche (`fiche`, `pros-cons`,
   * `synergies`, `ee`, `gear`), ou le chemin d'une autre section (`names`,
   * `extractor/character`) — la page y ouvre le perso manquant.
   */
  sub: string;
  /** Ce que le libellé dit au survol, quand il ne se suffit pas. */
  hint?: string;
  done: number;
  /** Par nom. */
  missing: { id: string; name: string }[];
}

/** Le récap de la curation : le roster entier, puis une ligne par champ. */
export interface CharacterCoverage {
  total: number;
  fields: CoverageField[];
}

/**
 * Les lectures du récap de la « Fiche perso » : le roster, le curé des persos,
 * les recos de gear, les noms courts, les dates de sortie posées à la main et
 * celles du fichier généré (dérivées des notes de MAJ), le curé des EE et ceux
 * qui en ont un, ceux que le PvP admet, les Core Fusion — et `stamp`, ce qui date le tout : le
 * récap n'est recalculé que s'il bouge.
 */
export interface CharacterCoverageDisk {
  roster: () => SheetRosterRow[];
  curated: () => Record<string, CharacterCurated>;
  gearReco: () => Record<string, GearBuild[]>;
  shortNames: () => Record<string, LocalizedText>;
  releases: () => Record<string, string>;
  generatedReleases: () => Record<string, string>;
  ee: () => Record<string, EquipmentCuratedEntry>;
  eeOwners: () => ReadonlySet<string>;
  pvpEligible: () => ReadonlySet<string>;
  coreFusions: () => ReadonlySet<string>;
  stamp: () => string;
}

/**
 * Celles de la route : les cinq curés du disque et les dates de sortie
 * générées. L'éligibilité au PvP est la règle du site (`isPvpEligible`, base
 * 3★), jouée sur le roster — pas une liste d'ids tenue ici. `mtimeOf`, pas
 * `fileStamp` : la page relit le récap au retour d'un enregistrement, que les
 * deux secondes de `fileStamp` lui cacheraient.
 */
export const CHARACTER_COVERAGE_DISK: CharacterCoverageDisk = {
  roster: () => characterRoster().roster,
  curated: loadCuratedCharacters,
  gearReco: loadGearReco,
  shortNames: loadShortNames,
  releases: () =>
    loadCuratedJson<{ releases?: Record<string, string> }>('curated/character-release.json', {})
      .releases ?? {},
  generatedReleases: () => readGeneratedJson('character-release.json') as Record<string, string>,
  ee: () => loadEquipmentEditorial().ee,
  eeOwners: () => new Set(getEEViews().map((e) => e.characterId)),
  pvpEligible: () => {
    const items = getCharacterListItems();
    const rarity = new Map(items.map((c) => [c.id, c.rarity]));
    return new Set(items.filter((c) => isPvpEligible(c, (id) => rarity.get(id))).map((c) => c.id));
  },
  coreFusions: () =>
    new Set(
      getAllCharacters()
        .filter((c) => c.fusion)
        .map((c) => c.id),
    ),
  stamp: () =>
    [
      CHARACTERS_PATH,
      GEAR_RECO_PATH,
      SHORT_NAMES_PATH,
      RELEASE_CURATED_PATH,
      RELEASE_GENERATED_PATH,
      EQUIPMENT_PATH,
    ]
      .map(mtimeOf)
      .join('|'),
};

const coverageMemo = new WeakMap<
  CharacterCoverageDisk,
  { stamp: string; coverage: CharacterCoverage }
>();

/**
 * Le récap de la curation, pour l'arrivée sur la « Fiche perso » : par champ,
 * combien de persos le portent et lesquels ne l'ont pas (par nom). Un champ
 * VIDE ne compte pas : des pros / cons sans ligne, un texte sans langue, une
 * liste sans élément. Le récap compte ce qui est DÛ : l'EE ne se compte que
 * parmi les persos qui en ont un, le Rang PvP que parmi ceux que le PvP admet
 * (`disk.pvpEligible()`), la priorité de skills que hors Core Fusion (elles
 * montent tous leurs skills ensemble) — les autres ne sont ni faits ni manquants, `done +
 * missing` y est plus court que `total`. La date de sortie ne manque qu'au
 * perso qui n'en a d'AUCUNE source : ni posée à la main (le curé), ni dans le
 * fichier généré, qui porte celles dérivées des notes de mise à jour. Gardé
 * tant qu'aucun des fichiers lus n'a bougé (`disk.stamp()`), comme
 * `monstersIndex`.
 */
export function characterCoverage(
  disk: CharacterCoverageDisk = CHARACTER_COVERAGE_DISK,
): CharacterCoverage {
  const stamp = disk.stamp();
  const kept = coverageMemo.get(disk);
  if (kept?.stamp === stamp) return kept.coverage;

  const roster = disk.roster();
  const curated = disk.curated();
  const gear = disk.gearReco();
  const short = disk.shortNames();
  const releases = disk.releases();
  const generatedReleases = disk.generatedReleases();
  const ee = disk.ee();
  const eeOwners = disk.eeOwners();
  const pvpEligible = disk.pvpEligible();
  const coreFusions = disk.coreFusions();
  const said = (text: LocalizedText | undefined): boolean =>
    Object.values(text ?? {}).some((v) => Boolean(v?.trim()));

  const field = (
    key: string,
    label: string,
    sub: string,
    has: (id: string) => boolean,
    among: SheetRosterRow[] = roster,
    hint?: string,
  ): CoverageField => ({
    key,
    label,
    sub,
    ...(hint ? { hint } : {}),
    done: among.filter((c) => has(c.id)).length,
    missing: among
      .filter((c) => !has(c.id))
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  });

  const coverage: CharacterCoverage = {
    total: roster.length,
    fields: [
      field('prosCons', 'Pros / Cons', 'pros-cons', (id) => {
        const pc = curated[id]?.prosCons;
        return Boolean(pc?.pros?.length || pc?.cons?.length);
      }),
      field('synergies', 'Synergies', 'synergies', (id) => Boolean(curated[id]?.synergies?.length)),
      field(
        'skillPriority',
        'Priorité de skills',
        'fiche',
        (id) => Object.values(curated[id]?.skillPriority ?? {}).some((v) => v !== undefined),
        roster.filter((c) => !coreFusions.has(c.id)),
        'hors Core Fusion (elles montent tous leurs skills en même temps)',
      ),
      field('tags', 'Tags', 'fiche', (id) => Boolean(curated[id]?.tags?.length)),
      field('rank', 'Rang PvE', 'fiche', (id) => Boolean(curated[id]?.rank)),
      field(
        'rankPvp',
        'Rang PvP',
        'fiche',
        (id) => Boolean(curated[id]?.rankPvp),
        roster.filter((c) => pvpEligible.has(c.id)),
        'parmi les persos de base 3★ (règle du site : pas de rang PvP pour un 1★ ou 2★ natif)',
      ),
      field('gear', 'Gear reco', 'gear', (id) => Boolean(gear[id]?.length)),
      field(
        'ee',
        'Rang de l’EE',
        'fiche',
        (id) => Boolean(ee[id]?.rank || ee[id]?.rank10),
        roster.filter((c) => eeOwners.has(c.id)),
      ),
      field('shortName', 'Nom court', 'fiche', (id) => said(short[id])),
      field(
        'release',
        'Date de sortie',
        'extractor/character',
        (id) => Boolean(releases[id] || generatedReleases[id]),
        roster,
        'curée ou dérivée des notes de MAJ',
      ),
      field('videos', 'Vidéos', 'fiche', (id) => Boolean(curated[id]?.videos?.length)),
    ],
  };
  coverageMemo.set(disk, { stamp, coverage });
  return coverage;
}

/** Les deux sections du curé des chips de skills : cardId → refs. */
export type KitSections = Record<'chipHide' | 'chipAdd', Record<string, string[]>>;

/** Un passif d'EE, en lecture : son palier (1 = au déblocage, 10 = à +10), son nom, ses textes. */
export interface SheetEePassive {
  level: number;
  name: string;
  texts: string[];
}

/**
 * L'EE d'un perso tel que le JEU le donne, sans sa curation : de quoi dessiner
 * sa tuile (`icon` sous `images/equipment`), le second porteur — le pendant
 * core-fusion `27…` d'un `20…`, que le site montre sur la fiche de l'EE —, ses
 * chips AUTO (`eeEditorChips`, celles que la curation peut masquer) et ses
 * passifs.
 */
export interface SheetEeItem {
  itemId: string;
  /** Nom en anglais. */
  name: string;
  icon: string;
  star: number;
  grade: string;
  companion?: { id: string; name: string };
  chips: EeChipMeta[];
  passives: SheetEePassive[];
}

/**
 * Le kit d'un perso tel que l'extraction le donne : ses cartes de skills
 * éditables et, en lecture, ses bursts et ses paliers de transcendance.
 */
export interface KitRead extends KitExtras {
  cards: KitEditorCard[];
}

/**
 * La lecture de la fiche : le disque de Rangs (curé des persos, EE, roster) ;
 * pour le sous-onglet Skills, le kit du perso (`KitRead`, lève s'il n'a pas
 * de kit lisible), le curé des chips et le catalogue des effets ; pour le
 * sous-onglet EE, l'EE du perso (`null` : il n'en a pas) et le catalogue de
 * son « ＋ effet » — celui de Skills, chaque effet avec sa description.
 */
export interface CharacterSheetDisk {
  disk: () => RankDisk;
  kit: (id: string) => Promise<KitRead>;
  kitSections: () => KitSections;
  kitCatalog: () => Record<string, EffectOption>;
  eeItem: (id: string) => SheetEeItem | null;
  eeCatalog: () => Record<string, EffectOption>;
}

/** La lecture et les écritures de `saveCharacterSheet`, injectées : les stores et git. */
export interface CharacterSheetDeps extends CharacterSheetDisk {
  upsertCharacter: (id: string, curated: CharacterCurated) => Promise<string[]>;
  upsertEe: (id: string, patch: EeCuratedPatch) => Promise<string[]>;
  applyKit: (patch: CharacterKitPatch) => Promise<string[]>;
  /** Le cache `video-meta.json`, recalculé du disque : après une liste de vidéos écrite. */
  refreshVideoMeta: () => Promise<void>;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
}

/**
 * L'EE d'un perso pour le sous-onglet EE de la « Fiche perso » : la vue, les
 * chips AUTO, les passifs résolus et le second porteur du modèle de page.
 */
function sheetEeItem(id: string): SheetEeItem | null {
  const view = getEEViews().find((v) => v.characterId === id);
  if (!view) return null;
  const model = eeModelForView(view, DEFAULT_LANG);
  const companion = model.ownerCompanion;
  return {
    itemId: view.itemId,
    name: model.name,
    icon: gearById(view.itemId)?.icon ?? '',
    star: view.star,
    grade: view.grade,
    ...(companion ? { companion: { id: companion.id, name: companion.name } } : {}),
    chips: eeEditorChips(id, DEFAULT_LANG),
    passives: model.passives.map((p) => ({ level: p.unlockLevel, name: p.name, texts: p.texts })),
  };
}

/** Le catalogue de Skills (`kitEffectCatalog`), chaque effet avec sa description : l'aide-mémoire de l'EE. */
function eeEffectCatalog(): Record<string, EffectOption> {
  const effects = getMergedEffects();
  const descs = new Map(effects.map((e) => [e.id, e.desc.en]));
  return Object.fromEntries(
    Object.entries(kitEffectCatalog(effects)).map(([id, o]) => [
      id,
      descs.get(id) ? { ...o, desc: descs.get(id) } : o,
    ]),
  );
}

/**
 * Celles des routes : le disque de Rangs, les stores de l'admin, le vrai
 * `commitPaths`. Les cartes de skills sont celles de l'éditeur de l'admin
 * (`characterKitCards` sur le bundle de l'extraction), aux icônes du site.
 */
export const CHARACTER_SHEET_DEPS: CharacterSheetDeps = {
  disk: rankDisk,
  kit: async (id) => {
    // À la demande : l'extraction pèse, et les autres routes ne la lisent pas.
    // Un seul bundle pour les cartes et la lecture (~180 ms à le charger).
    const { extractedBundle } = await import('@/lib/admin/review-store');
    const bundle = extractedBundle(id);
    if (!bundle) throw new Error('perso absent de l’extraction du jeu');
    return { cards: characterKitCards(bundle, img.skill), ...characterKitExtras(bundle) };
  },
  kitSections: loadCharacterKitSections,
  kitCatalog: () => kitEffectCatalog(),
  eeItem: sheetEeItem,
  eeCatalog: eeEffectCatalog,
  upsertCharacter: upsertCharacterCurated,
  upsertEe: upsertEeCurated,
  applyKit: applyCharacterKitCuration,
  refreshVideoMeta,
  commitPaths,
};

/**
 * Le kit d'un perso, pour le sous-onglet Skills : ses cartes de skills et leurs
 * chips AUTO, ce que le disque masque (`chipHide`) et ajoute (`chipAdd`) sur
 * ces cartes, le catalogue des effets que « ＋ effet » propose et le dossier de
 * leurs icônes ; en LECTURE, hors des cartes éditables (le routage
 * `…/skills/picker/<n>` compte celles-là seules), les bursts du skill
 * burstable et les paliers de transcendance. `error` : le kit est illisible
 * (pas de tables du jeu sur ce poste), cartes et lecture vides — le reste de
 * la fiche se lit quand même.
 */
export interface SheetKit extends KitSections, KitRead {
  catalog: Record<string, EffectOption>;
  sprite: string;
  error?: string;
}

async function sheetKit(id: string, disk: CharacterSheetDisk): Promise<SheetKit> {
  // Tout le kit lu, ou rien : un kit à moitié lu se dit illisible.
  let kit: KitRead = { cards: [], bursts: [], transcend: [] };
  let error = '';
  try {
    kit = await disk.kit(id);
  } catch (e: unknown) {
    error = e instanceof Error ? e.message : String(e);
  }
  const sections = disk.kitSections();
  return {
    ...kit,
    chipHide: pickKitCards(sections.chipHide, kit.cards),
    chipAdd: pickKitCards(sections.chipAdd, kit.cards),
    catalog: disk.kitCatalog(),
    sprite: EFFECT_SPRITE,
    ...(error ? { error } : {}),
  };
}

/** Les quatre champs curés d'un EE, tels que le disque les porte — vides compris. */
export interface EeCuratedState {
  rank: string;
  rank10: string;
  chipHide: string[];
  chipAdd: string[];
}

const eeCuratedState = (entry: EquipmentCuratedEntry | undefined): EeCuratedState => ({
  rank: entry?.rank ?? '',
  rank10: entry?.rank10 ?? '',
  chipHide: entry?.chipHide ?? [],
  chipAdd: entry?.chipAdd ?? [],
});

/**
 * L'EE d'un perso, pour le sous-onglet EE : l'item du jeu (`SheetEeItem`), ce
 * que le disque en cure — ses deux rangs, les chips masquées et ajoutées — et
 * le catalogue des effets que « ＋ effet » propose, descriptions comprises.
 */
export interface SheetEe extends SheetEeItem, EeCuratedState {
  catalog: Record<string, EffectOption>;
}

/**
 * La « Fiche perso » d'un perso : sa ligne du roster (avec sa chaîne et ses tags
 * DÉRIVÉS du jeu, en lecture), son entrée curée du disque ENTIÈRE (les
 * sous-onglets Pros / Cons et Synergies y lisent `prosCons` et `synergies`),
 * ses rangs tels que Rangs les sert — et l'échelle, les rôles, les paliers des
 * menus —, les tags humains que la fiche coche, ses vidéos (la carte Vidéos les
 * édite : `curated.videos` part avec « Enregistrer »). Pour les
 * textes à tags inline : `refs`, ce que ces tags peuvent viser (les listes de
 * l'éditeur assisté de l'admin, `buildInlineRefs`), et `langs`, les langues du
 * site dans l'ordre où l'onglet les range — l'anglais se saisit, les autres se
 * génèrent par « Traduire ». Pour le sous-onglet Skills : `kit` (`SheetKit`).
 * Pour le sous-onglet EE : `ee` (`SheetEe`, `null` si le perso n'a pas d'EE) et
 * `eeTiers`, l'échelle de ses deux rangs. Lu du disque à chaque appel. `error` :
 * le perso n'est pas du roster.
 */
export async function characterSheetState(
  id: string,
  disk: CharacterSheetDisk = CHARACTER_SHEET_DEPS,
) {
  const c = getCharacterListItems().find((x) => x.id === id);
  if (!c) return { error: `perso inconnu : ${id}` };
  const read = disk.disk();
  const curated = read.curated[id] ?? {};
  const slug = slugForId(id);
  const item = disk.eeItem(id);
  const ee: SheetEe | null = item
    ? { ...item, ...eeCuratedState(read.ee[id]), catalog: disk.eeCatalog() }
    : null;
  return {
    char: {
      ...sheetRosterRow(c),
      chain: c.chainType ?? '',
      tags: c.tags ?? [],
      /** Sa page sur le site de dev, comme les liens des guides ; rien sans slug public. */
      site: slug
        ? `${process.env.DEV_SITE_BASE || DEV_SITE_BASE_DEFAULT}/${DEFAULT_LANG}/characters/${slug}`
        : '',
    },
    /** Une Core Fusion n'a pas de priorité de skills : la page ne la propose pas. */
    coreFusion: Boolean(getCharacter(id)?.fusion),
    curated,
    ranks: {
      rank: curated.rank ?? '',
      rankPvp: curated.rankPvp ?? '',
      role: curated.role ?? '',
      rankByTranscend: curated.rankByTranscend ?? {},
      roleByTranscend: curated.roleByTranscend ?? {},
    },
    tiers: TIERS,
    eeTiers: EE_TIERS,
    roles: CURATED_ROLES,
    steps: rankSteps(),
    humanTags: HUMAN_TAGS,
    videos: curated.videos ?? [],
    refs: buildInlineRefs(),
    langs: {
      default: DEFAULT_LANG,
      shown: [...NOTE_LANGS, ...LANGS.filter((l) => !NOTE_LANGS.includes(l))],
    },
    kit: await sheetKit(id, disk),
    ee,
  };
}

/**
 * L'aperçu des textes à tags inline de la fiche (pros, cons, raisons de
 * synergie) : chaque texte en segments, tels que le site les rend dans `lang`
 * — `resolveInlineBatch`, le cœur de l'aperçu des outils de contribution, sans
 * les bornes de leurs server actions (un guide entier passe en un appel ; pas
 * de garde `IS_DEV` : il ne fait que lire). Un tag que le site ne résout pas
 * sort en segment `unknown`. `segments` est aligné sur `texts`. Rien ne
 * s'écrit ; tout refus est RENDU, jamais levé.
 */
export async function previewInline(
  texts: unknown,
  lang: unknown,
  render: (texts: string[], lang: string) => Promise<InlineSegment[][]> = resolveInlineBatch,
): Promise<{ segments: InlineSegment[][] } | { error: string }> {
  if (!Array.isArray(texts) || texts.some((t) => typeof t !== 'string'))
    return { error: 'texts : une liste de textes attendue' };
  try {
    return {
      segments: await render(texts as string[], typeof lang === 'string' ? lang : DEFAULT_LANG),
    };
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Les champs du curé que la fiche écrit hors des rangs, dans l'ordre du fichier. */
const SHEET_KEYS = ['tags', 'skillPriority', 'prosCons', 'videos', 'synergies'] as const;
type SheetKey = (typeof SHEET_KEYS)[number];

const SHEET_LABELS: Record<SheetKey, string> = {
  tags: 'tags',
  skillPriority: 'priorité de skills',
  prosCons: 'pros / cons',
  videos: 'vidéos',
  synergies: 'synergies',
};

/** Les listes de textes de la fiche : où un refus se situe, à la ligne près. */
export type SheetList = 'pros' | 'cons' | 'synergies';

/**
 * Les pros et les cons tels que la page les envoie. Une colonne est une liste
 * de textes PAR RANG ; son identité étant le rang, une ligne anglaise effacée,
 * insérée ou déplacée ne dit pas d'elle-même où sont ses traductions. `from`
 * le dit, par colonne : pour chaque ligne anglaise (les `from.length` premiers
 * textes), le rang DE L'ENVOI qui porte ses traductions — `null` pour une ligne
 * nouvelle. Les textes au-delà ne sont que des traductions à reprendre. Sans
 * `from`, chaque texte est une ligne, à son rang.
 */
export interface SentProsCons extends ProsCons {
  from?: Partial<Record<'pros' | 'cons', (number | null)[]>>;
}

const PRIORITY_KEYS = ['first', 'second', 'ultimate'] as const;

/**
 * Ce que la fiche envoie. `ranks` : des cellules, comme Rangs les envoie (rang
 * PvE, rang PvP, rôle, paliers). `curated` : les champs hors rangs, chacun
 * ENTIER et seulement s'il a bougé — une priorité vide n'y est pas, une liste
 * de tags est celle des tags humains cochés, `prosCons` porte les deux listes
 * (`SentProsCons` : avec, quand l'anglais d'une colonne a bougé, le rang
 * d'origine de chaque ligne), `videos` toutes les vidéos dans l'ordre de la
 * page et `synergies` tous les groupes. `was` : l'entrée que la page avait
 * chargée.
 * `kit` : les chips de skills, par carte modifiée — la liste ENTIÈRE de ses refs
 * masquées, celle de ses effets ajoutés (vide = plus rien sur cette carte) —, et ce
 * que la page en avait chargé (`kit.was`).
 * `ee` : les chips de l'EE, ses deux listes ENTIÈRES, et l'entrée curée de l'EE
 * que la page avait chargée (`was`) — ses RANGS, eux, sont des cellules de
 * `ranks` (`eeRank`, `eeRank10`).
 */
export interface CharacterSheetChanges {
  ranks?: RankChange[];
  curated?: {
    skillPriority?: SkillPriority;
    tags?: string[];
    prosCons?: SentProsCons;
    videos?: VideoRef[];
    synergies?: SynergyGroup[];
  };
  was?: CharacterCurated;
  kit?: CharacterKitPatch & { was?: Partial<KitSections> };
  ee?: { chipHide: string[]; chipAdd: string[]; was: EeCuratedState };
}

/**
 * Un refus situé : la cellule de rang (`field`, `step`), le champ de la fiche,
 * la ligne d'une de ses listes (`list`, `index` — le rang dans la liste
 * ENVOYÉE, à partir de zéro), la carte de skill d'un refus de chips
 * (`field: 'kit'`, `card`), ou les chips de l'EE (`field: 'ee'`).
 */
export interface SheetRefusal {
  field: RankField | SheetKey | 'kit' | 'ee';
  step?: string;
  list?: SheetList;
  index?: number;
  card?: string;
  reason: string;
}

/**
 * Ce que rend `saveCharacterSheet`. `written` : un store a écrit, la page relit
 * le disque. `stale` : refusé parce que le DISQUE avait changé sous un champ de
 * la fiche, ou sous l'entrée curée de l'EE — rien n'a été écrit ; la page garde
 * la saisie et propose de recharger. Renvoyée telle quelle, elle est refusée
 * pareil : elle ne défait jamais l'écriture d'un autre.
 */
export interface CharacterSheetOutcome extends Outcome {
  written: boolean;
  stale: boolean;
  refused: SheetRefusal[];
}

/** Une priorité de skills venue de la page : des entiers, les vides absents. */
function cleanSkillPriority(raw: unknown): SkillPriority | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'forme inattendue';
  const out: SkillPriority = {};
  for (const key of PRIORITY_KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0)
      return `« ${String(v)} » n'est pas un entier`;
    out[key] = v;
  }
  return out;
}

/**
 * Les tags du curé d'après les cases de la fiche : les tags humains cochés,
 * dans l'ordre de `HUMAN_TAGS`. Un tag du disque qui n'en est pas un (hérité)
 * reste, la fiche ne le montre pas.
 */
function cleanSheetTags(raw: unknown, disk: readonly string[]): string[] | string {
  if (!Array.isArray(raw) || raw.some((t) => typeof t !== 'string')) return 'forme inattendue';
  const stray = (raw as string[]).find((t) => !HUMAN_TAGS.includes(t));
  if (stray !== undefined) return `« ${stray} » n'est pas un tag humain`;
  return [
    ...disk.filter((t) => !HUMAN_TAGS.includes(t)),
    ...HUMAN_TAGS.filter((t) => (raw as string[]).includes(t)),
  ];
}

/**
 * Les vidéos d'un perso venues de la page, dans SON ordre, rebâties sur les
 * seules clés du modèle (`VideoRef`) : la plateforme — une de celles que le
 * site rend, gardée telle quelle — et l'id, puis le titre, l'auteur et la date
 * quand ils sont là. Un id en double est refusé — la page le refuse déjà à
 * l'ajout.
 */
function cleanSheetVideos(raw: unknown): VideoRef[] | string {
  if (!Array.isArray(raw)) return 'une liste attendue';
  const out: VideoRef[] = [];
  for (const v of raw) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return 'forme inattendue';
    const r = v as Record<string, unknown>;
    if (typeof r.platform !== 'string' || !r.platform.trim()) return 'une vidéo sans plateforme';
    if (!isVideoPlatform(r.platform)) return `« ${r.platform} » n'est pas une plateforme connue`;
    if (typeof r.id !== 'string' || !r.id.trim()) return 'une vidéo sans id';
    if (out.some((o) => o.platform === r.platform && o.id === r.id))
      return `« ${r.id} » est en double`;
    const video: VideoRef = { platform: r.platform, id: r.id };
    for (const key of ['title', 'author', 'uploadDate'] as const) {
      const text = r[key];
      if (text === undefined || text === null || text === '') continue;
      if (typeof text !== 'string') return `${r.id} · ${key} : une chaîne attendue`;
      video[key] = text;
    }
    out.push(video);
  }
  return out;
}

/** Ce qui cloche dans une ligne d'une liste de la fiche. */
interface ListIssue {
  list: SheetList;
  index: number;
  reason: string;
}

/**
 * Un texte localisé venu de la page : les langues du site, dans l'ordre reçu
 * (celui du fichier pour un texte qui en vient). Une langue vide n'est pas
 * écrite — le rendu se replie sur l'anglais.
 */
function cleanSheetText(raw: unknown): LocalizedText | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'forme inattendue';
  const out: LocalizedText = {};
  for (const [lang, text] of Object.entries(raw)) {
    if (!isValidLang(lang)) return `langue inconnue « ${lang} »`;
    if (typeof text !== 'string') return `${lang} : une chaîne attendue`;
    if (text.trim()) out[lang] = text;
  }
  return out;
}

/**
 * Ce qui cloche dans un texte à tags inline — les trois contrôles des notes de
 * Gear reco (`checkGearBuilds`), parce que l'enregistrement committe sur `main` :
 * l'anglais, langue de repli, est là ; chaque tag de chaque langue se résout
 * (`checkText`, la résolution du rendu) ; un texte écrit dans toutes les
 * langues du site porte partout les mêmes balises (`inline-tag-parity.test.ts`
 * ferait échouer la suite sur le fichier committé).
 */
export function localizedIssues(text: LocalizedText): string[] {
  const note: Partial<Record<string, string>> = text;
  const out: string[] = [];
  if (!note[DEFAULT_LANG]?.trim()) out.push(`pas de texte « ${DEFAULT_LANG} », la langue de repli`);
  for (const [lang, value] of Object.entries(note))
    for (const c of checkText(value ?? ''))
      if (!c.ok)
        out.push(
          `${lang === DEFAULT_LANG ? '' : `${lang} : `}tag inconnu ${c.tag} (${c.reason ?? 'sans correspondance'})`,
        );
  if (LANGS.every((l) => typeof note[l] === 'string')) {
    const ref = tagsOf(note[DEFAULT_LANG] ?? '').join(' ');
    for (const lang of LANGS) {
      const own = tagsOf(note[lang] ?? '').join(' ');
      if (own !== ref)
        out.push(
          `${lang} : balises « ${own || 'aucune'} », « ${DEFAULT_LANG} » porte « ${ref || 'aucune'} »`,
        );
    }
  }
  return out;
}

/** Les deux listes d'un `prosCons`, absentes comprises : ce qui se compare. */
const prosConsSides = (pc: ProsCons | undefined): Required<ProsCons> => ({
  pros: pc?.pros ?? [],
  cons: pc?.cons ?? [],
});

/**
 * Les rangs d'origine d'une colonne (`SentProsCons.from`), contrôlés contre ses
 * `sent` textes : un rang de l'envoi, pris une seule fois, ou `null`. Absents :
 * chaque texte est une ligne, à son rang.
 */
function lineOrigins(raw: unknown, sent: number): (number | null)[] | string {
  if (raw === undefined) return Array.from({ length: sent }, (_, i) => i);
  if (!Array.isArray(raw) || raw.length > sent) return 'rangs d’origine : forme inattendue';
  const seen = new Set<number>();
  for (const n of raw as unknown[]) {
    if (n === null) continue;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n >= sent || seen.has(n))
      return `rangs d’origine : « ${String(n)} » inattendu`;
    seen.add(n);
  }
  return raw as (number | null)[];
}

/**
 * Les traductions d'un rang sous l'anglais d'une autre ligne : les langues du
 * rang, dans leur ordre — l'anglais en tête s'il n'en portait pas.
 */
function underEnglish(source: LocalizedText, en: string | undefined): LocalizedText {
  const out: LocalizedText = {};
  if (en !== undefined && !(DEFAULT_LANG in source)) out[DEFAULT_LANG] = en;
  for (const [lang, text] of Object.entries(source) as [Lang, string][])
    if (lang !== DEFAULT_LANG) out[lang] = text;
    else if (en !== undefined) out[lang] = en;
  return out;
}

/**
 * Les pros et les cons venus de la page, contrôlés ligne à ligne. Une ligne
 * sans aucun texte n'est pas écrite (elle ne compte pas non plus comme un
 * écart) ; `index` reste celui de la liste envoyée.
 *
 * Les traductions sont RÉALIGNÉES sur `from` : une ligne garde celles de son
 * rang d'origine, où qu'elle soit maintenant ; une ligne nouvelle n'a que son
 * anglais (`fresh` les compte) ; les traductions d'un rang que plus aucune
 * ligne ne reprend sont retranchées (`orphans` compte ces rangs).
 */
function cleanProsCons(
  raw: unknown,
): { value: Required<ProsCons>; issues: ListIssue[]; fresh: number; orphans: number } | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'forme inattendue';
  const origins = (raw as Record<string, unknown>).from ?? {};
  if (typeof origins !== 'object' || Array.isArray(origins))
    return 'rangs d’origine : forme inattendue';
  const value: Required<ProsCons> = { pros: [], cons: [] };
  const issues: ListIssue[] = [];
  let fresh = 0;
  let orphans = 0;
  for (const list of ['pros', 'cons'] as const) {
    const sent = (raw as Record<string, unknown>)[list] ?? [];
    if (!Array.isArray(sent)) return `${list} : une liste attendue`;
    const from = lineOrigins((origins as Record<string, unknown>)[list], sent.length);
    if (typeof from === 'string') return `${list} · ${from}`;
    const taken = new Set(from);
    const texts = sent.map((item: unknown) => cleanSheetText(item));
    texts.forEach((own, index) => {
      if (typeof own === 'string') return void issues.push({ list, index, reason: own });
      if (!taken.has(index) && Object.keys(own).some((lang) => lang !== DEFAULT_LANG)) orphans++;
      if (index >= from.length) {
        if (DEFAULT_LANG in own)
          issues.push({ list, index, reason: 'une ligne anglaise sans rang d’origine' });
        return;
      }
      const origin = from[index];
      const source = origin === null ? {} : texts[origin];
      // Un rang d'origine illisible : son refus est dit à SON rang.
      if (typeof source === 'string') return;
      const text = origin === index ? own : underEnglish(source, own[DEFAULT_LANG]);
      if (!Object.keys(text).length) return;
      if (origin === null) fresh++;
      const bad = localizedIssues(text);
      if (bad.length) issues.push({ list, index, reason: bad.join(' ; ') });
      else value[list].push(text);
    });
  }
  return { value, issues, fresh, orphans };
}

/**
 * Les groupes de synergie venus de la page : des héros du roster — un groupe
 * sans héros est un écart, l'admin le retirait sans rien dire —, et une raison
 * contrôlée comme un pro. Une raison sans aucun texte n'est pas écrite.
 */
function cleanSynergies(
  raw: unknown,
  roster: ReadonlySet<string>,
): { value: SynergyGroup[]; issues: ListIssue[] } | string {
  if (!Array.isArray(raw)) return 'forme inattendue';
  const value: SynergyGroup[] = [];
  const issues: ListIssue[] = [];
  raw.forEach((item: unknown, index) => {
    const bad = (reason: string): void => void issues.push({ list: 'synergies', index, reason });
    if (!item || typeof item !== 'object' || Array.isArray(item)) return bad('forme inattendue');
    const { heroes, reason } = item as { heroes?: unknown; reason?: unknown };
    if (!Array.isArray(heroes) || heroes.some((h) => typeof h !== 'string'))
      return bad('héros : une liste d’ids attendue');
    if (!heroes.length) return bad('groupe sans héros');
    const stray = (heroes as string[]).filter((h) => !roster.has(h));
    if (stray.length) return bad(`hors du roster : ${stray.map((h) => `« ${h} »`).join(', ')}`);
    const text = reason === undefined ? {} : cleanSheetText(reason);
    if (typeof text === 'string') return bad(`raison : ${text}`);
    const written = Object.keys(text).length > 0;
    const wrong = written ? localizedIssues(text) : [];
    if (wrong.length) return bad(wrong.join(' ; '));
    value.push({ heroes: heroes as string[], ...(written ? { reason: text } : {}) });
  });
  return { value, issues };
}

/** Ce qui cloche dans les chips envoyées : sur une carte, ou dans la forme entière. */
interface KitIssue {
  card?: string;
  reason: string;
}

export const KIT_SECTIONS = ['chipHide', 'chipAdd'] as const;

/**
 * Les cartes envoyées que le disque ne porte plus comme la page les avait chargées
 * (`kit.was`) — sauf s'il porte déjà la liste envoyée. Le fichier n'est lu que si la
 * page a dit ce qu'elle avait chargé.
 */
function kitMoves(kit: CharacterSheetChanges['kit'], sections: () => KitSections): string[] {
  if (!kit?.was) return [];
  const disk = sections();
  const out = new Set<string>();
  for (const s of KIT_SECTIONS)
    for (const [card, sent] of Object.entries(kit[s] ?? {})) {
      const now = disk[s][card] ?? [];
      if (!sameJson(now, kit.was[s]?.[card] ?? []) && !sameJson(now, sent)) out.add(card);
    }
  return [...out];
}

/**
 * Les chips de skills venues de la page, contrôlées contre les cartes du perso
 * (celles que le SERVEUR calcule), le disque et le catalogue des effets. Une
 * liste que le disque porte déjà n'est pas un changement. Ne s'ajoute à ce que
 * le disque porte qu'une ref que la carte connaît : masquer vise une de ses
 * chips, ajouter un effet du catalogue — une ref héritée du fichier, elle,
 * reste. Une carte en écart n'est pas écrite du tout. `patch` : les seules
 * listes qui bougent, entières ; `said` : une ligne de journal par carte.
 */
function planKit(
  raw: unknown,
  cards: readonly KitEditorCard[],
  disk: KitSections,
  catalog: Record<string, EffectOption>,
): { patch: KitSections; said: string[]; issues: KitIssue[] } | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'forme inattendue';
  const patch: KitSections = { chipHide: {}, chipAdd: {} };
  const issues: KitIssue[] = [];
  for (const section of KIT_SECTIONS) {
    const sent = (raw as Record<string, unknown>)[section] ?? {};
    if (typeof sent !== 'object' || Array.isArray(sent)) return `${section} : forme inattendue`;
    for (const [cid, list] of Object.entries(sent as Record<string, unknown>)) {
      const card = cards.find((c) => c.id === cid);
      if (!card) {
        issues.push({ card: cid, reason: 'pas une carte de ce perso' });
        continue;
      }
      if (!Array.isArray(list) || list.some((v) => typeof v !== 'string')) {
        issues.push({ card: cid, reason: `${section} : une liste de refs attendue` });
        continue;
      }
      const clean = [...new Set((list as string[]).map((v) => v.trim()).filter(Boolean))];
      const before = disk[section][cid] ?? [];
      if (sameJson(clean, before)) continue;
      const known = (ref: string): boolean =>
        section === 'chipHide' ? card.chips.some((c) => c.ref === ref) : ref in catalog;
      const stray = clean.filter((ref) => !before.includes(ref) && !known(ref));
      if (stray.length)
        issues.push({
          card: cid,
          reason: `${stray.map((ref) => `« ${ref} »`).join(', ')} : ${
            section === 'chipHide' ? 'pas une chip de cette carte' : 'effet inconnu du glossaire'
          }`,
        });
      else patch[section][cid] = clean;
    }
  }
  for (const { card } of issues)
    if (card) for (const section of KIT_SECTIONS) delete patch[section][card];

  const said = cards
    .filter((c) => KIT_SECTIONS.some((section) => c.id in patch[section]))
    .map((c) => {
      const n = (section: 'chipHide' | 'chipAdd'): number =>
        (patch[section][c.id] ?? disk[section][c.id] ?? []).length;
      const [hidden, added] = [n('chipHide'), n('chipAdd')];
      return `chips de « ${c.name || c.id} » : ${hidden} masquée${hidden > 1 ? 's' : ''}, ${added} ajoutée${added > 1 ? 's' : ''}`;
    });
  return { patch, said, issues };
}

/**
 * Les chips de l'EE venues de la page, contrôlées comme celles d'une carte de
 * skill (`planKit`) contre les chips AUTO de l'EE (celles que le SERVEUR
 * calcule), le disque et le catalogue des effets : masquer vise une de ses
 * chips, ajouter un effet du catalogue — une ref héritée du fichier qui n'en
 * est plus une reste, sans refus. Les listes sont nettoyées et dédoublonnées.
 * Rendu : les deux listes telles qu'elles s'écriraient et `moved` (le disque
 * ne les porte pas déjà), ou la raison du refus — rien n'est alors écrit des
 * chips.
 */
function planEe(
  raw: unknown,
  item: SheetEeItem,
  disk: EeCuratedState,
  catalog: Record<string, EffectOption>,
): { chipHide: string[]; chipAdd: string[]; moved: boolean } | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'forme inattendue';
  const lists = { chipHide: [] as string[], chipAdd: [] as string[] };
  const issues: string[] = [];
  for (const section of KIT_SECTIONS) {
    const list = (raw as Record<string, unknown>)[section] ?? [];
    if (!Array.isArray(list) || list.some((v) => typeof v !== 'string'))
      return `${section} : une liste de refs attendue`;
    const clean = [...new Set((list as string[]).map((v) => v.trim()).filter(Boolean))];
    const known = (ref: string): boolean =>
      section === 'chipHide' ? item.chips.some((c) => c.ref === ref) : ref in catalog;
    const stray = clean.filter((ref) => !disk[section].includes(ref) && !known(ref));
    if (stray.length)
      issues.push(
        `${stray.map((ref) => `« ${ref} »`).join(', ')} : ${
          section === 'chipHide' ? 'pas une chip de cet EE' : 'effet inconnu du glossaire'
        }`,
      );
    lists[section] = clean;
  }
  if (issues.length) return issues.join(' ; ');
  return { ...lists, moved: KIT_SECTIONS.some((s) => !sameJson(lists[s], disk[s])) };
}

/**
 * Enregistre la « Fiche perso » d'UN perso, en un geste et un commit.
 *
 * Dans l'ordre :
 *   - les champs hors rangs (`changes.curated`) exigent que le disque porte
 *     encore, pour eux, l'entrée que la page avait chargée (`was`) : sinon tout
 *     est refusé `stale`, SANS écriture — les rangs non plus. De même les chips
 *     de l'EE (`changes.ee`) : l'entrée curée de l'EE doit être celle que la
 *     page avait chargée (`ee.was`, rangs compris — l'onglet Rangs ou l'admin a
 *     pu écrire entre-temps), et les chips de skills (`changes.kit`), carte par
 *     carte (`kit.was`) ;
 *   - les rangs (`changes.ranks`) passent par le modèle de Rangs
 *     (`planRankChanges` sur le disque relu) : une cellule que le disque ne
 *     porte plus comme la page l'avait est refusée, située, et n'empêche pas le
 *     reste ; l'écriture est celle de Rangs (`upsertCharacterCurated`) ;
 *   - l'EE s'écrit par UN SEUL `upsertEeCurated`, qui prend l'état COMPLET de
 *     ses quatre champs : le rang venu des cellules (`plan.ee`) ET les chips
 *     de `changes.ee`, contrôlées par `planEe`, FUSIONNÉS sur l'entrée du
 *     disque — deux écritures bâties chacune sur le disque d'avant
 *     s'écraseraient. Un écart de chips est un refus situé (`field: 'ee'`), le
 *     rang part quand même ;
 *   - puis les champs hors rangs, posés SUR l'entrée que les rangs viennent
 *     d'écrire — le store remplace l'entrée entière —, par
 *     `upsertCharacterCurated` : ses refus de schéma sont rendus tels quels.
 *     Les pros, les cons et les raisons de synergie sont CONTRÔLÉS avant
 *     (`localizedIssues` : tags inline, langue de repli, parité), les héros
 *     d'une synergie aussi : un écart est un refus situé à la ligne
 *     (`list`, `index`), et la liste entière n'est pas écrite. Les traductions
 *     des pros et des cons sont réalignées sur le rang d'origine de chaque
 *     ligne (`SentProsCons.from`, `cleanProsCons`) : le journal dit les lignes
 *     nouvelles sans traduction et les traductions orphelines retranchées. Les
 *     vidéos (`cleanSheetVideos`) partent dans l'ordre de la page ; écrites, le cache
 *     `video-meta.json` est rafraîchi (`deps.refreshVideoMeta`) et part dans
 *     le commit ;
 *   - puis les chips de skills (`changes.kit`), contrôlées par `planKit` contre
 *     les cartes que le serveur calcule pour CE perso, et écrites par
 *     `applyCharacterKitCuration` dans `character-skills.json` — seulement si
 *     une liste bouge ; un écart, ou un refus du store, est situé à sa carte
 *     (`card`) ;
 *   - puis UN commit des fichiers réellement touchés, au nom du perso.
 *
 * Les deux écritures passent par le verrou du store (`withStoreLock`), celui de
 * Rangs. Un champ refusé n'arrête pas les autres. Rien d'écrit : rien de committé.
 */
export async function saveCharacterSheet(
  id: string,
  changes: CharacterSheetChanges | undefined,
  deps: CharacterSheetDeps,
  report?: Report,
): Promise<CharacterSheetOutcome> {
  const refused: SheetRefusal[] = [];
  const out = (
    ok: boolean,
    lines: string[],
    more: { written?: boolean; stale?: boolean } = {},
  ) => ({
    ok,
    log: lines,
    written: more.written ?? false,
    stale: more.stale ?? false,
    refused,
  });

  const c = getCharacterListItems().find((x) => x.id === id);
  if (!c) return out(false, [`perso inconnu : ${id}.`]);
  const name = characterDisplayName(c);

  const ranks = Array.isArray(changes?.ranks) ? changes.ranks : [];
  const sent = (
    changes?.curated && typeof changes.curated === 'object' ? changes.curated : {}
  ) as Record<string, unknown>;
  const keys = SHEET_KEYS.filter((k) => k in sent);
  const hasKit = changes?.kit !== undefined;
  const hasEe = changes?.ee !== undefined;
  if (!ranks.length && !keys.length && !hasKit && !hasEe)
    return out(false, ['Aucune modification à enregistrer.']);

  const j = journal(report);
  const refuse = (r: SheetRefusal, said: string): void => {
    refused.push(r);
    j.done(`REFUSÉ — ${said} : ${r.reason}.`);
  };

  // Le disque, relu : une valeur posée d'ailleurs (Rangs, l'admin, l'autre
  // poste) depuis le chargement de la fiche ne doit pas être écrasée.
  const disk = deps.disk();
  const entry = disk.curated[id] ?? {};
  const moved = keys.filter((k) => !sameJson(entry[k], changes?.was?.[k]));
  for (const k of moved)
    refuse(
      { field: k, reason: 'le disque a changé depuis le chargement' },
      `${name} · ${SHEET_LABELS[k]}`,
    );
  // L'entrée curée de l'EE de même : le store prend ses quatre champs d'un
  // coup, des chips posées sur une entrée périmée déferaient l'écriture d'un autre.
  const eeDisk = eeCuratedState(disk.ee[id]);
  const eeMoved = hasEe && !sameJson(changes?.ee?.was, eeDisk);
  if (eeMoved)
    refuse({ field: 'ee', reason: 'le disque a changé depuis le chargement' }, `EE de ${name}`);
  const kitMoved = kitMoves(changes?.kit, deps.kitSections);
  for (const card of kitMoved)
    refuse(
      { field: 'kit', card, reason: 'le disque a changé depuis le chargement' },
      `${name} · chips de la carte ${card}`,
    );
  if (moved.length || eeMoved || kitMoved.length)
    return out(false, [...j.lines, 'Rien à enregistrer.'], { stale: true });

  // 1. Les rangs, par le plan de Rangs. Une cellule d'un autre perso n'est pas de la fiche.
  const rankLabel = (r: Pick<RankChange, 'field' | 'step'>): string =>
    `${FIELD_LABELS[r.field] ?? r.field}${
      isTable(r.field) ? ` à ${transcendenceLabel(CURATED_STEP_RARITY, Number(r.step))}` : ''
    }`;
  const own = ranks.filter((r) => r?.id === id);
  for (const r of ranks)
    if (r?.id !== id)
      refuse(
        { field: r?.field, step: r?.step, reason: 'cette cellule n’est pas de ce perso' },
        `${String(r?.id ?? '')} · ${String(r?.field ?? '')}`,
      );
  const plan = planRankChanges(disk, own);
  for (const { change, reason } of plan.refused)
    refuse({ field: change.field, step: change.step, reason }, `${name} · ${rankLabel(change)}`);

  const touched = new Set<string>();
  // L'entrée sur laquelle se posent les champs hors rangs : celle que les rangs
  // viennent d'écrire, sinon celle du disque.
  let current = entry;
  const failed = new Set<'character' | 'ee'>();
  if (plan.characters[id]) {
    j.doing('écriture des rangs');
    const errors = await deps.upsertCharacter(id, plan.characters[id]);
    if (errors.length) failed.add('character');
    else {
      current = plan.characters[id];
      touched.add(CHARACTERS_PATH);
    }
    for (const e of errors) j.done(`REFUSÉ — ${name} : ${e}`);
  }
  // L'EE : le rang des cellules et les chips de `changes.ee`, en UNE écriture.
  let eeChips: Exclude<ReturnType<typeof planEe>, string> | null = null;
  if (hasEe) {
    const item = deps.eeItem(id);
    const checked = item
      ? planEe(changes?.ee, item, eeDisk, deps.eeCatalog())
      : "ce perso n'a pas d'EE";
    if (typeof checked === 'string')
      refuse({ field: 'ee', reason: checked }, `${name} · chips de l'EE`);
    else if (checked.moved) eeChips = checked;
  }
  const eePatch: EeCuratedPatch | undefined =
    plan.ee[id] ?? (eeChips ? { rank: eeDisk.rank, rank10: eeDisk.rank10 } : undefined);
  if (eePatch) {
    if (eeChips) Object.assign(eePatch, { chipHide: eeChips.chipHide, chipAdd: eeChips.chipAdd });
    j.doing('écriture de l’EE');
    const errors = await deps.upsertEe(id, eePatch);
    if (errors.length) failed.add('ee');
    else touched.add(EQUIPMENT_PATH);
    for (const e of errors) j.done(`REFUSÉ — EE de ${name} : ${e}`);
    if (errors.length && eeChips) refused.push({ field: 'ee', reason: errors[0] });
  }
  for (const r of plan.applied) {
    if (failed.has(isEe(r.field) ? 'ee' : 'character'))
      refused.push({ field: r.field, step: r.step, reason: 'refusé par le store' });
    else j.done(`${rankLabel(r)} : ${r.from || 'vide'} → ${r.to || 'vide'}`);
  }
  if (eeChips && !failed.has('ee')) {
    const [hidden, added] = [eeChips.chipHide.length, eeChips.chipAdd.length];
    j.done(
      `chips de l'EE : ${hidden} masquée${hidden > 1 ? 's' : ''}, ${added} ajoutée${added > 1 ? 's' : ''}`,
    );
  }

  // 2. Les champs hors rangs, sur l'entrée d'après les rangs.
  let next = current;
  const said: string[] = [];
  if (keys.includes('skillPriority')) {
    const clean = cleanSkillPriority(sent.skillPriority);
    // Vidée, elle passe : c'est ce qui retire une valeur restée sur le disque.
    const sp =
      typeof clean !== 'string' && Object.keys(clean).length && getCharacter(id)?.fusion
        ? 'une Core Fusion monte tous ses skills en même temps, sans ordre'
        : clean;
    if (typeof sp === 'string')
      refuse({ field: 'skillPriority', reason: sp }, `${name} · ${SHEET_LABELS.skillPriority}`);
    else if (!sameJson(sp, current.skillPriority ?? {})) {
      next = withField(next, 'skillPriority', Object.keys(sp).length ? sp : undefined);
      said.push(
        Object.keys(sp).length
          ? `${SHEET_LABELS.skillPriority} : ${PRIORITY_KEYS.map((k) => sp[k] ?? '—').join(' · ')}`
          : `${SHEET_LABELS.skillPriority} retirée`,
      );
    }
  }
  if (keys.includes('tags')) {
    const tags = cleanSheetTags(sent.tags, current.tags ?? []);
    if (typeof tags === 'string')
      refuse({ field: 'tags', reason: tags }, `${name} · ${SHEET_LABELS.tags}`);
    else if (!sameJson(tags, current.tags ?? [])) {
      next = withField(next, 'tags', tags.length ? tags : undefined);
      said.push(tags.length ? `tags : ${tags.join(', ')}` : 'tags retirés');
    }
  }
  if (keys.includes('prosCons')) {
    const pc = cleanProsCons(sent.prosCons);
    if (typeof pc === 'string')
      refuse({ field: 'prosCons', reason: pc }, `${name} · ${SHEET_LABELS.prosCons}`);
    else if (pc.issues.length)
      for (const { list, index, reason } of pc.issues)
        refuse({ field: 'prosCons', list, index, reason }, `${name} · ${list}[${index}]`);
    else if (!sameJson(pc.value, prosConsSides(current.prosCons))) {
      const { pros, cons } = pc.value;
      const empty = !pros.length && !cons.length;
      next = withField(next, 'prosCons', empty ? undefined : pc.value);
      // Ce que le réalignement a fait des traductions, comme la page l'annonçait.
      const s = (n: number): string => (n > 1 ? 's' : '');
      const shifted = [
        pc.fresh ? `${pc.fresh} ligne${s(pc.fresh)} nouvelle${s(pc.fresh)} sans traduction` : '',
        pc.orphans
          ? `${pc.orphans} traduction${s(pc.orphans)} orpheline${s(pc.orphans)} retranchée${s(pc.orphans)}`
          : '',
      ].filter(Boolean);
      said.push(
        empty
          ? `${SHEET_LABELS.prosCons} retirés`
          : `${SHEET_LABELS.prosCons} : ${pros.length} pro${s(pros.length)}, ${cons.length} con${s(cons.length)}${
              shifted.length ? ` — ${shifted.join(', ')}` : ''
            }`,
      );
    }
  }
  let videosMoved = false;
  if (keys.includes('videos')) {
    const videos = cleanSheetVideos(sent.videos);
    if (typeof videos === 'string')
      refuse({ field: 'videos', reason: videos }, `${name} · ${SHEET_LABELS.videos}`);
    else if (!sameJson(videos, current.videos ?? [])) {
      const n = videos.length;
      next = withField(next, 'videos', n ? videos : undefined);
      said.push(n ? `${SHEET_LABELS.videos} : ${n}` : `${SHEET_LABELS.videos} retirées`);
      videosMoved = true;
    }
  }
  if (keys.includes('synergies')) {
    const syn = cleanSynergies(sent.synergies, disk.roster);
    if (typeof syn === 'string')
      refuse({ field: 'synergies', reason: syn }, `${name} · ${SHEET_LABELS.synergies}`);
    else if (syn.issues.length)
      for (const { list, index, reason } of syn.issues)
        refuse({ field: 'synergies', list, index, reason }, `${name} · ${list}[${index}]`);
    else if (!sameJson(syn.value, current.synergies ?? [])) {
      const n = syn.value.length;
      next = withField(next, 'synergies', n ? syn.value : undefined);
      said.push(
        n
          ? `${SHEET_LABELS.synergies} : ${n} groupe${n > 1 ? 's' : ''}`
          : `${SHEET_LABELS.synergies} retirées`,
      );
    }
  }
  if (said.length) {
    j.doing('écriture de la fiche');
    const errors = await deps.upsertCharacter(id, next);
    if (errors.length) {
      // Le store ne dit pas lequel des champs il refuse : tous sont marqués.
      for (const k of keys)
        if (!refused.some((r) => r.field === k)) refused.push({ field: k, reason: errors[0] });
      for (const e of errors) j.done(`REFUSÉ — ${name} : ${e}`);
    } else {
      touched.add(CHARACTERS_PATH);
      for (const line of said) j.done(line);
      // Le cache des métadonnées suit la liste écrite : une vidéo ajoutée y
      // entre, une vidéo retirée de partout en sort.
      if (videosMoved && (await refreshVideoCache(deps.refreshVideoMeta, j)))
        touched.add(VIDEO_META_PATH);
    }
  }

  // 3. Les chips de skills, sur les cartes que le serveur calcule pour ce perso.
  if (hasKit) {
    let cards: KitEditorCard[] = [];
    const kitRefuse = (card: string | undefined, reason: string): void =>
      refuse(
        { field: 'kit', ...(card ? { card } : {}), reason },
        `${name} · chips${card ? ` de « ${cards.find((c) => c.id === card)?.name || card} »` : ''}`,
      );
    let plan: ReturnType<typeof planKit> | null = null;
    try {
      ({ cards } = await deps.kit(id));
      plan = planKit(changes?.kit, cards, deps.kitSections(), deps.kitCatalog());
    } catch (e: unknown) {
      kitRefuse(undefined, `kit illisible (${e instanceof Error ? e.message : String(e)})`);
    }
    if (typeof plan === 'string') kitRefuse(undefined, plan);
    else if (plan) {
      for (const { card, reason } of plan.issues) kitRefuse(card, reason);
      if (plan.said.length) {
        j.doing('écriture des chips de skills');
        const errors = await deps.applyKit({ cardIds: cards.map((c) => c.id), ...plan.patch });
        // Le store nomme la carte en tête de son refus : `chipHide[<id>] : …`.
        for (const e of errors) {
          const m = /^chip(?:Hide|Add)\[(.+?)\] : (.*)$/.exec(e);
          kitRefuse(m?.[1], m?.[2] ?? e);
        }
        if (!errors.length) {
          touched.add(CHARACTER_SKILLS_PATH);
          for (const line of plan.said) j.done(line);
        }
      }
    }
  }

  if (!touched.size)
    return refused.length
      ? out(false, [...j.lines, 'Rien à enregistrer.'])
      : out(true, ['Rien à enregistrer : le disque porte déjà ces valeurs.']);

  const commit = deps.commitPaths([...touched], `chore(characters): ${name}`, report);
  return out(commit.ok && !refused.length, [...j.lines, ...commit.log], { written: true });
}
