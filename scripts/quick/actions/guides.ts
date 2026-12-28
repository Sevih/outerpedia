import { isVideoPlatform } from '@/lib/admin/video-add';
import {
  SINGULARITY_EX_TARGETS,
  isSingularityExTarget,
  singularityExCombos,
  singularityGroups,
} from '@/lib/data/singularity';
import { buildInlineRefs } from '@/lib/admin/inline-refs';
import {
  RAID_ELEMENTS,
  RAID_EQUIP_KEYS,
  RAID_MAX_SLOTS,
  RAID_STAT_KEYS,
  cleanRaidVersion,
  fromRaidDraft,
  isRaidLegacy,
  raidVideos,
  type RaidCheckContext,
  type RaidVersionDraft,
} from '@/lib/admin/guild-raid-draft';
import { raidGeasChoices, type RaidGeasChoice } from '@/lib/admin/guild-raid-geas';
import {
  addGuideVersion,
  loadGuideDraft,
  patchGuideMetaFields,
  saveGuideDraft,
  type GuideMetaPatch,
} from '@/lib/admin/guide-store';
import { categoriesWithVisibleGuide } from '@/lib/admin/guide-nav';
import { buildPinTargets, type PinTarget } from '@/lib/admin/guide-pin-targets';
import {
  GUIDES_CONTENTS_SUBDIR,
  archivePrefixes,
  hasRelevantChange,
  stampMeta,
  todayLocal,
} from '@/lib/admin/guide-stamp';
import { generalGuideKind } from '@/lib/admin/general-guide-form';
import {
  customPoolHeroes,
  loadFreeHeroes,
  type FreeHeroesData,
} from '@/lib/admin/general-guide-store';
import {
  CUSTOM_POOL_ALERT_RARITY,
  triageCustomPool,
  type PoolHero,
} from '@/lib/admin/custom-banner';
import {
  GUIDE_CATEGORIES,
  GUIDE_CATEGORY_SLUGS,
  GUIDE_TIER_KEYS,
  GUIDE_TIERS,
} from '@/lib/data/guide-categories';
import type { SectionTitle } from '@/lib/data/guide-sections';
import type { InlineRefs } from '@/lib/admin/inline-refs';
import type { VideoItem } from '@/components/ui/MultiVideoEmbed';
import { getEncounters, listDungeons, listGroups, type GroupChoice } from '@/lib/data/encounters';
import { guideUpdatedDate, listGuides, readGuideVersionFile, type Guide } from '@/lib/data/guides';
import { listMonsters } from '@/lib/data/monsters';
import {
  guideSpec,
  type CatSpec,
  type GuideDraft,
  type RawConfig,
  type VersionDraft,
} from '@/lib/admin/guide-draft';
import { DEFAULT_LANG, LANGS, isValidLang } from '@/lib/i18n/config';
import { checkText } from '@/lib/parse-text';
import type { LocalizedText } from '@contracts';
import { refreshVideoMeta } from '@datagen/video-meta';
import { type SheetRosterRow, characterRoster, localizedIssues } from './character';
import {
  DEV_SITE_BASE_DEFAULT,
  NOTE_LANGS,
  type Outcome,
  type Report,
  journal,
  sameJson,
} from './common';
import { TRANSLATE_DEPS, translateNotes } from './gear-reco';
import { commitPaths, gitRaw } from './git';
import { VIDEO_META_PATH, refreshVideoCache } from './videos';

// ----------------------------------------------------------------- guides ----

/** Le dossier des guides, relatif au dépôt, et le dossier d'UN guide. */
export const guideDirOf = (category: string, slug: string): string =>
  `${GUIDES_CONTENTS_SUBDIR}/${category}/${slug}`;

/**
 * Les fichiers d'un dossier qui diffèrent de `HEAD` — modifiés, nouveaux
 * (non suivis) ou supprimés —, chemins POSIX relatifs au dépôt. C'est ce qu'un
 * enregistrement de guide committe, et ce sur quoi la règle de datation joue :
 * `git status` du dossier, comme `scripts/stamp-guides.ts` le lit du dépôt
 * entier. Les renommages sortent en deux chemins (cf. le script).
 */
export function gitDirtyFiles(dir: string, cwd?: string): string[] {
  const r = gitRaw(['status', '--porcelain', '-z', '--untracked-files=all', '--', dir], cwd);
  if (!r.ok) return [];
  const files: string[] = [];
  const recs = r.out.split('\0');
  for (let i = 0; i < recs.length; i++) {
    const rec = recs[i];
    if (rec.length < 4) continue;
    files.push(rec.slice(3).replace(/\\/g, '/'));
    if (/[RC]/.test(rec.slice(0, 2))) {
      const orig = recs[++i];
      if (orig) files.push(orig.replace(/\\/g, '/'));
    }
  }
  return files;
}

/** Une ligne de la vue d'ensemble : un guide, ce qu'on en lit sans l'ouvrir. */
export interface GuideOverviewRow {
  slug: string;
  /** Titre anglais. */
  title: string;
  /** `meta.updated`, ou dérivée de la version la plus récente. */
  updated: string;
  versions: number;
  /** La version la plus récente (`YYYY-MM`), pour un guide versionné. */
  newest?: string;
  /** Les versions cachées (`version.json { hidden }`), comptées dans `versions`. */
  hiddenVersions: number;
  hidden: boolean;
  /** « En cours de mise à jour » (`meta.updating`). */
  updating: boolean;
  /** Le boss ou le combat, en clair ; vide quand le guide n'en désigne pas. */
  battle: string;
  /**
   * Éditable dans quick : sa catégorie est de `GUIDE_SPECS`, ou c'est l'un des
   * guides généraux à fragment éditable (`GENERAL_GUIDE_KINDS`) ; sinon son
   * contenu est en code (`index.tsx`).
   */
  editable: boolean;
  /** Son palier (`meta.tier`, les guides généraux) : la page les range sous lui. */
  tier?: string;
  /** Ce que la ligne signale (badge ambre) : les héros du pool Custom que Free Heroes ne traite pas. */
  alert?: string;
  /**
   * La couverture vidéo d'un guide dimensional-singularity : ses combinaisons
   * boss × EX Buff (`GuideExSlot`) et, pour chacune, son nombre de vidéos — une
   * combinaison est couverte dès qu'elle en a une.
   */
  ex?: { slots: (GuideExSlot & { videos: number })[]; covered: number; total: number };
}

/**
 * Une combinaison boss × EX Buff telle que la page la montre : la cible (la
 * valeur du `ex` d'une vidéo), son nom anglais, son icône (chemin relatif à
 * `imgBase`) et le texte du jeu (anglais).
 */
export interface GuideExSlot {
  target: string;
  kind: 'element' | 'class';
  label: string;
  icon: string;
  desc: string;
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Les combinaisons boss × EX Buff d'un monstre (`singularityExCombos`), pour la page. */
export function guideExSlots(bossId: string | undefined): GuideExSlot[] {
  if (!bossId) return [];
  return singularityExCombos(bossId.split('@')[0]).map(({ target, buff }) => ({
    target: target.id,
    kind: target.kind,
    label: capitalize(target.id),
    icon:
      target.kind === 'element'
        ? `/images/ui/elem/IG_Turn_Element_${capitalize(target.id)}.webp`
        : `/images/ui/class/IG_Turn_Class_${capitalize(target.id)}.webp`,
    desc: buff.desc.en ?? '',
  }));
}

/** La couverture d'un brouillon de guide DS : chaque combinaison du boss, ses vidéos comptées. */
function guideExCoverage(draft: GuideDraft): NonNullable<GuideOverviewRow['ex']> {
  const v = draft.versions[0];
  const slots = guideExSlots(v?.bossId).map((slot) => ({
    ...slot,
    videos: (v?.videos ?? []).filter((x) => x.ex === slot.target).length,
  }));
  return { slots, covered: slots.filter((x) => x.videos > 0).length, total: slots.length };
}

/** Une catégorie de la vue d'ensemble, ses guides triés comme sur le site. */
export interface GuideOverviewCategory {
  slug: string;
  /** Libellé anglais de la catégorie. */
  label: string;
  /** Au moins un guide éditable dans quick (`GUIDE_SPECS`, ou un général à fragment éditable). */
  editable: boolean;
  versioned: boolean;
  /** Guides cachés de la catégorie, montrés ou non. */
  hidden: number;
  guides: GuideOverviewRow[];
}

/** Les champs éditables de `meta.json` : le titre, la description, `hidden`, `updating`. */
export interface GuideMetaState {
  title: LocalizedText & { en: string };
  description: LocalizedText & { en: string };
  hidden: boolean;
  updating: boolean;
}

/** Les lectures de la section « Guides » : le scan, les stores, les listes des pickers. */
export interface GuidesDisk {
  guides: () => Guide[];
  draft: (category: string, slug: string) => GuideDraft;
  /** Le `config.json` d'une version — son combat, pour la vue d'ensemble. */
  config: (guide: Guide, version: string) => RawConfig | undefined;
  groups: (modes?: readonly string[]) => GroupChoice[];
  /** Les donjons d'un sélecteur ; `modes` restreint à ceux-là (`CatSpec.dungeonModes`). */
  dungeons: (modes?: readonly string[]) => { id: string; label: string }[];
  monsters: () => { id: string; label: string }[];
  roster: () => SheetRosterRow[];
  refs: () => InlineRefs;
  pins: (draft: GuideDraft) => Promise<PinTarget[]>;
  /** Les geas qu'un sous-boss de guild raid débloque (son combat) ; vide sans table. */
  geas: (group: string) => RaidGeasChoice[];
  /** Ce que la ligne d'un guide doit signaler (badge ambre de la vue d'ensemble) ; absent : rien. */
  alert?: (category: string, slug: string) => string | undefined;
}

/** Les écritures de `saveGuide` et d'« ＋ version », injectées : les stores, le stamp, git. */
export interface GuidesDeps extends GuidesDisk {
  saveDraft: (category: string, slug: string, draft: GuideDraft) => Promise<string[]>;
  patchMeta: (category: string, slug: string, patch: GuideMetaPatch) => Promise<boolean>;
  addVersion: (
    category: string,
    slug: string,
    newKey: string,
    fromKey: string,
    labelOf?: () => Promise<LocalizedText | null | undefined>,
  ) => Promise<string[]>;
  /** Le nom d'une version nouvelle, vers les autres langues. */
  translate: (texts: string[]) => ReturnType<typeof translateNotes>;
  /** Les fichiers de `dir` (relatif au dépôt) qui diffèrent de `HEAD`. */
  dirty: (dir: string) => string[];
  /** Re-date un `meta.json` ; `false` s'il portait déjà cette date. */
  stamp: (metaPath: string, date: string) => Promise<boolean>;
  today: () => string;
  /** Le cache `video-meta.json`, recalculé du disque : après des vidéos écrites. */
  refreshVideoMeta: () => Promise<void>;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
}

/** Celles des routes : le scan du site, les stores de l'admin, le stamp partagé, le vrai git. */
export const GUIDES_DEPS: GuidesDeps = {
  guides: listGuides,
  draft: loadGuideDraft,
  config: (guide, version) => readGuideVersionFile<RawConfig>(guide, version, 'config.json'),
  groups: (modes) => listGroups(DEFAULT_LANG, modes),
  dungeons: (modes) => {
    const all = listDungeons(DEFAULT_LANG);
    if (!modes?.length) return all;
    const keep = new Set(modes);
    const enc = getEncounters();
    return all.filter((d) => keep.has(enc[d.id]?.mode ?? ''));
  },
  monsters: () => listMonsters(DEFAULT_LANG),
  roster: () => characterRoster().roster,
  refs: buildInlineRefs,
  pins: buildPinTargets,
  geas: raidGeasChoices,
  alert: (category, slug) =>
    category === GENERAL_CATEGORY && slug === CUSTOM_BANNER_GUIDE ? customBannerAlert() : undefined,
  saveDraft: saveGuideDraft,
  patchMeta: patchGuideMetaFields,
  addVersion: addGuideVersion,
  translate: (texts) => translateNotes(texts, TRANSLATE_DEPS),
  dirty: (dir) => gitDirtyFiles(dir),
  stamp: stampMeta,
  today: todayLocal,
  refreshVideoMeta,
  commitPaths,
};

/** Les modes de donjon des combats de guild raid, par rôle (`DungeonRef.mode`). */
const RAID_SUB_MODES = ['guild_raid_sub_boss'] as const;
const RAID_MAIN_MODES = ['guild_raid_main_boss'] as const;

/** Le site de dev du poste, où « ouvrir sur le site » mène (cf. `guideBase` des monstres). */
export const guidesSiteBase = (): string =>
  `${process.env.DEV_SITE_BASE || DEV_SITE_BASE_DEFAULT}/${DEFAULT_LANG}/guides`;

/** Les guides d'une catégorie, triés comme `listGuidesByCategory` : `order`, puis récent, puis slug. */
const byGuideOrder = (a: Guide, b: Guide): number =>
  (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
  guideUpdatedDate(b).localeCompare(guideUpdatedDate(a)) ||
  a.slug.localeCompare(b.slug);

/**
 * La vue d'ensemble de la section « Guides » : par catégorie du site (dans son
 * ordre), ses guides — slug, titre anglais, date, versions, caché, le boss ou
 * le combat en clair — et si quick l'édite (`GUIDE_SPECS`, ou l'un des quatre
 * guides généraux à fragment éditable) ou si son contenu est en code, et le
 * palier d'un guide général (`tier`, avec la liste `tiers`). Une
 * catégorie dont TOUS les guides sont cachés n'y est pas (la
 * règle de `visibleCategorySlugs` du site : c'est ainsi qu'Adventure License
 * et Monad Gate, morts, quittent la liste), sauf `withHidden` — la case
 * « cachés » — qui montre tout, badge « caché » à l'appui. Lu du disque à
 * chaque appel.
 */
const withAlert = (alert: string | undefined) => (alert ? { alert } : {});

/** Le guide dont l'onglet Custom Banner trie le pool du Custom Recruit. */
const CUSTOM_BANNER_GUIDE = 'free-heroes-start-banner';

/**
 * Le badge de Free Heroes dans la vue d'ensemble : les 3★ du pool Custom
 * qu'aucun groupe recommandé ni la liste « vus, pas recommandés » ne nomme, et
 * les noms de ces listes sortis du pool. Données illisibles : dit tel quel.
 */
export function customBannerAlert(
  pool: () => PoolHero[] = customPoolHeroes,
  load: () => FreeHeroesData = loadFreeHeroes,
): string | undefined {
  let triage: ReturnType<typeof triageCustomPool>;
  try {
    triage = triageCustomPool(pool(), load().custom);
  } catch (e: unknown) {
    return `Custom Banner illisible : ${e instanceof Error ? e.message : String(e)}`;
  }
  const parts = [
    triage.alert.length
      ? `${triage.alert.length} héros ${CUSTOM_POOL_ALERT_RARITY}★ du pool Custom non traité${triage.alert.length > 1 ? 's' : ''}`
      : '',
    triage.stray.length
      ? `${triage.stray.length} nom${triage.stray.length > 1 ? 's' : ''} hors du pool`
      : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

export function guidesOverview(disk: GuidesDisk = GUIDES_DEPS, withHidden = false) {
  const all = disk.guides();
  const groupLabel = new Map(disk.groups().map((g) => [g.group, g.label]));
  const monsterLabel = new Map(disk.monsters().map((m) => [m.id, m.label]));
  const dungeonLabel = new Map(disk.dungeons().map((d) => [d.id, d.label]));
  const battleOf = (g: Guide): string => {
    if (g.group) return groupLabel.get(g.group) ?? g.group;
    if (g.bossId) return monsterLabel.get(g.bossId.split('@')[0]) ?? g.bossId;
    if (g.dungeons?.length) {
      const first = dungeonLabel.get(g.dungeons[0]) ?? g.dungeons[0];
      return g.dungeons.length > 1 ? `${first} (+${g.dungeons.length - 1})` : first;
    }
    const newest = g.versions[0];
    if (newest) {
      const cfg = disk.config(g, newest.key) as Record<string, unknown> | undefined;
      const group = [cfg?.group, cfg?.main].find((k) => typeof k === 'string');
      if (typeof group === 'string') return groupLabel.get(group) ?? group;
    }
    return '';
  };
  const editableRow = (g: Guide): boolean =>
    Boolean(guideSpec(g.category)) ||
    (g.category === GENERAL_CATEGORY && generalGuideKind(g.slug) !== undefined);
  const row = (g: Guide): GuideOverviewRow => ({
    slug: g.slug,
    title: g.title.en,
    updated: guideUpdatedDate(g),
    versions: g.versions.length,
    ...(g.versions[0] ? { newest: g.versions[0].key } : {}),
    hiddenVersions: g.versions.filter((v) => v.hidden).length,
    hidden: Boolean(g.hidden),
    updating: Boolean(g.updating),
    battle: battleOf(g),
    editable: editableRow(g),
    ...(g.tier ? { tier: g.tier } : {}),
    ...withAlert(disk.alert?.(g.category, g.slug)),
    ...(guideSpec(g.category)?.exVideos
      ? { ex: guideExCoverage(disk.draft(g.category, g.slug)) }
      : {}),
  });
  const alive = new Set(categoriesWithVisibleGuide(GUIDE_CATEGORY_SLUGS, all));
  const categories: GuideOverviewCategory[] = [];
  for (const slug of GUIDE_CATEGORY_SLUGS) {
    const mine = all.filter((g) => g.category === slug);
    if (!mine.length || (!withHidden && !alive.has(slug))) continue;
    const shown = (withHidden ? mine : mine.filter((g) => !g.hidden)).sort(byGuideOrder);
    const spec = guideSpec(slug);
    categories.push({
      slug,
      label: GUIDE_CATEGORIES[slug].label.en,
      editable: Boolean(spec) || mine.some(editableRow),
      versioned: Boolean(spec?.versioned),
      hidden: mine.filter((g) => g.hidden).length,
      guides: shown.map(row),
    });
  }
  return {
    categories,
    withHidden,
    counts: {
      guides: all.filter((g) => !g.hidden).length,
      hidden: all.filter((g) => g.hidden).length,
      categories: categories.length,
    },
    // Les paliers des guides généraux, dans l'ordre de lecture du site, libellés en anglais.
    tiers: GUIDE_TIER_KEYS.map((key) => ({ key, label: GUIDE_TIERS[key].label.en })),
    siteBase: guidesSiteBase(),
  };
}

/** Les textes de `meta.json` que la page édite, tels que le disque les porte. */
const guideMetaState = (g: Guide): GuideMetaState => ({
  title: g.title,
  description: g.description,
  hidden: Boolean(g.hidden),
  updating: Boolean(g.updating),
});

/**
 * L'état d'UN guide pour la section « Guides » : ce que le scan en sait (sa
 * catégorie et son libellé, son titre anglais, sa date, son icône, son auteur,
 * ses versions), sa `spec` — ce que l'écran doit montrer —, son brouillon
 * (`loadGuideDraft`, le même que l'admin), ses textes de meta éditables, les
 * options des pickers selon la spec (les combats du mode, avec leur libellé et
 * leur icône ; les donjons ; les monstres ; le roster par nom d'affichage
 * anglais — ce que les équipes et les recos désignent), les `refs` des tags
 * inline, les cibles de pin d'un versionné (en lecture), les langues, et où
 * « ouvrir sur le site » mène. Lu du disque à chaque appel. `error` : guide
 * inconnu, ou catégorie dont le contenu est en code.
 */
export async function guideDraftState(
  category: string,
  slug: string,
  disk: GuidesDisk = GUIDES_DEPS,
) {
  const guide = disk.guides().find((g) => g.category === category && g.slug === slug);
  if (!guide) return { error: `guide inconnu : ${category}/${slug}` };
  const spec = guideSpec(category);
  if (!spec) return { error: `catégorie non éditable, contenu en code : ${category}` };
  const draft = disk.draft(category, slug);
  const usesGroup = spec.monster === 'group-config' || spec.monster === 'group-meta';
  // Guild raid : ses combats rangés par rôle (deux sous-boss, un boss
  // principal), et pour chaque sous-boss les geas qu'il débloque — le pool
  // d'une équipe est celui des deux sous-boss de SA version.
  const raidSubs = spec.raid ? disk.groups(RAID_SUB_MODES) : [];
  const raid = spec.raid
    ? {
        subs: raidSubs,
        mains: disk.groups(RAID_MAIN_MODES),
        geas: Object.fromEntries(raidSubs.map((g) => [g.group, disk.geas(g.group)])),
        elements: [...RAID_ELEMENTS],
        stats: [...RAID_STAT_KEYS],
        equipment: [...RAID_EQUIP_KEYS],
        maxSlots: RAID_MAX_SLOTS,
      }
    : undefined;
  return {
    guide: {
      category,
      slug,
      label: GUIDE_CATEGORIES[guide.category].label.en,
      title: guide.title.en,
      updated: guideUpdatedDate(guide),
      icon: guide.icon,
      author: guide.author,
      hidden: Boolean(guide.hidden),
      versions: guide.versions,
    },
    spec,
    draft,
    meta: guideMetaState(guide),
    options: {
      groups: usesGroup ? disk.groups(spec.groupModes) : [],
      dungeons: spec.monster === 'dungeons-meta' ? disk.dungeons(spec.dungeonModes) : [],
      monsters: spec.monster === 'bossId-meta' ? disk.monsters() : [],
      // Les combinaisons boss × EX Buff de chaque boss de la rotation : la page
      // suit le boss choisi au Combat sans relire le serveur.
      ...(spec.exVideos
        ? {
            exSlots: Object.fromEntries(
              [
                ...new Set(singularityGroups().flatMap((g) => g.bosses.map((b) => b.monsters[0]))),
              ].map((id) => [id, guideExSlots(id)]),
            ),
            exTargets: [...SINGULARITY_EX_TARGETS],
          }
        : {}),
      roster: disk.roster(),
      ...(raid ? { raid } : {}),
    },
    refs: disk.refs(),
    pins: spec.versioned ? await disk.pins(draft) : [],
    langs: {
      default: DEFAULT_LANG,
      shown: [...NOTE_LANGS, ...LANGS.filter((l) => !NOTE_LANGS.includes(l))],
    },
    siteBase: guidesSiteBase(),
  };
}

/**
 * Un refus SITUÉ d'un enregistrement de guide : la version (`''` pour un guide
 * plat, absente pour ce qui vaut pour tout le guide), l'onglet de la page
 * (`guide`, `meta`, `battle`, `intro`, `tips`, `notes`, `reco`, `team`,
 * `videos` ; `phase1` et `phase2` d'un guild raid — le rang y est celui du
 * sous-boss ou de l'équipe, le champ `slots`, `geas`, `build.<n>`,
 * `note.<n>`…), le rang dans la liste de l'onglet, le champ.
 */
export interface GuideRefusal {
  version?: string;
  tab: string;
  index?: number;
  field?: string;
  reason: string;
}

export interface GuideSaveOutcome extends Outcome {
  written: boolean;
  stale: boolean;
  refused: GuideRefusal[];
}

export type LTextOut = LocalizedText & { en: string };

/**
 * Un texte localisé venu de la page, réduit aux langues écrites (une langue
 * vidée ne s'écrit pas), ou `undefined` s'il n'en a aucune ; une forme
 * inattendue, un texte sans anglais ou un tag que le site ne résout pas rend
 * la raison du refus.
 */
export function cleanGuideText(raw: unknown): LTextOut | undefined | string {
  if (raw === undefined || raw === null) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'texte : forme inattendue';
  const out: Record<string, string> = {};
  for (const [lang, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidLang(lang)) return `langue inconnue : ${lang}`;
    if (typeof value !== 'string') return `${lang} : une chaîne attendue`;
    // Les blancs du bord (un `\n\n` final saisi) ne s'écrivent pas : le site
    // les rendrait en lignes vides, et la traduction les recopierait (R-032).
    if (value.trim()) out[lang] = value.trim();
  }
  if (!Object.keys(out).length) return undefined;
  const bad = localizedIssues(out as LocalizedText);
  return bad.length ? bad.join(' ; ') : (out as LTextOut);
}

/** Une liste de noms (persos d'un slot, d'un groupe) : des chaînes non vides, sans blancs autour. */
export function cleanNames(raw: unknown): string[] | string {
  if (!Array.isArray(raw) || raw.some((n) => typeof n !== 'string'))
    return 'une liste de noms attendue';
  return (raw as string[]).map((n) => n.trim()).filter(Boolean);
}

/** Une liste de clés d'archive `<id>@<n>` (le `pinned` d'une version), telle quelle. */
function cleanPins(raw: unknown): string[] | string {
  if (!Array.isArray(raw) || raw.some((k) => typeof k !== 'string' || !/^\d+@\d+$/.test(k)))
    return 'pinned : des clés « <id>@<n> » attendues';
  return [...(raw as string[])];
}

/**
 * Les vidéos d'une version, telles que la page les a reçues : `label` et le
 * reste préservés. La plateforme est une de celles que le site rend.
 */
function cleanVideos(raw: unknown): VideoItem[] | string {
  if (!Array.isArray(raw)) return 'videos : une liste attendue';
  for (const v of raw) {
    if (!v || typeof v !== 'object' || typeof (v as { id?: unknown }).id !== 'string')
      return 'videos : chaque vidéo porte un id';
    const { platform } = v as { platform?: unknown };
    if (!isVideoPlatform(platform))
      return `videos : « ${String(platform)} » n'est pas une plateforme connue`;
  }
  return raw as VideoItem[];
}

/**
 * Les écarts du champ `ex` des vidéos d'une version (la cible de l'EX Buff,
 * cf. `SingularityVideos`) : hors d'une catégorie `exVideos`, il n'a pas de
 * sens ; dedans, c'est une cible connue (`SINGULARITY_EX_TARGETS`) — une cible
 * qui a quitté la rotation du boss reste VALIDE (la vidéo est gardée, le site la
 * range à part). Plusieurs vidéos d'une même cible sont permises (plusieurs
 * stratégies) ; la même vidéo deux fois (même plateforme, même id) ne l'est pas.
 */
function videoExIssues(
  videos: readonly (VideoItem & { ex?: unknown })[],
  spec: CatSpec,
): { index: number; field?: string; reason: string }[] {
  const out: { index: number; field?: string; reason: string }[] = [];
  const seen = new Map<string, number>();
  videos.forEach((v, i) => {
    if (v.ex !== undefined) {
      if (!spec.exVideos)
        out.push({
          index: i,
          field: 'ex',
          reason: 'ex : réservé aux guides Dimensional Singularity',
        });
      else if (!isSingularityExTarget(v.ex))
        out.push({
          index: i,
          field: 'ex',
          reason: `ex : « ${String(v.ex)} » n'est pas une cible d'EX Buff connue (${SINGULARITY_EX_TARGETS.join(', ')})`,
        });
    }
    if (!spec.exVideos) return;
    const key = `${v.platform} ${v.id}`;
    const first = seen.get(key);
    if (first !== undefined)
      out.push({
        index: i,
        reason: `vidéo en double : ${key} (déjà en position ${first + 1})`,
      });
    else seen.set(key, i);
  });
  return out;
}

/** Vrai si une valeur porte quelque chose d'écrit, à toute profondeur : un texte, un nom, un nombre. */
const hasWriting = (value: unknown): boolean =>
  typeof value === 'string'
    ? Boolean(value.trim())
    : value !== null && typeof value === 'object'
      ? Object.values(value).some(hasWriting)
      : value !== undefined && value !== null;

/**
 * Une version venue de la page, rebâtie sur les SEULES clés du modèle
 * (`VersionDraft`) : les textes nettoyés et contrôlés, les noms de persos
 * contre le roster, les pins et les vidéos tels quels. Chaque écart est un
 * refus situé — onglet et rang — et la version n'est pas rendue.
 */
function cleanGuideVersion(
  raw: unknown,
  spec: CatSpec,
  names: ReadonlySet<string>,
  refuse: (r: Omit<GuideRefusal, 'version'>) => void,
  raid?: RaidCheck,
): VersionDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    refuse({ tab: 'guide', reason: 'version : forme inattendue' });
    return null;
  }
  const v = raw as Record<string, unknown>;
  let ok = true;
  const text = (value: unknown, where: Omit<GuideRefusal, 'version' | 'reason'>) => {
    const out = cleanGuideText(value);
    if (typeof out === 'string') {
      refuse({ ...where, reason: out });
      ok = false;
      return undefined;
    }
    return out;
  };
  const texts = (value: unknown, where: Omit<GuideRefusal, 'version' | 'reason'>): LTextOut[] => {
    if (!Array.isArray(value)) {
      refuse({ ...where, reason: 'une liste de textes attendue' });
      ok = false;
      return [];
    }
    return value.flatMap((t, i) => {
      const out = text(t, { ...where, index: where.index ?? i });
      return out ? [out] : [];
    });
  };
  const heroes = (value: unknown, where: Omit<GuideRefusal, 'version' | 'reason'>): string[] => {
    const out = cleanNames(value);
    if (typeof out === 'string') {
      refuse({ ...where, reason: out });
      ok = false;
      return [];
    }
    const stray = out.filter((n) => !names.has(n));
    if (stray.length) {
      refuse({ ...where, reason: `hors du roster : ${stray.map((n) => `« ${n} »`).join(', ')}` });
      ok = false;
    }
    return out;
  };
  const list = (value: unknown, what: string, where: Omit<GuideRefusal, 'version' | 'reason'>) => {
    if (Array.isArray(value)) return value as unknown[];
    refuse({ ...where, reason: `${what} : une liste attendue` });
    ok = false;
    return [];
  };
  /**
   * Une ligne qui n'a pas son contenu (`content`), mais porte du texte (`said` :
   * son titre, sa note) : le store la retirerait, et ce texte avec, sans un mot.
   */
  const refuseBare = (
    content: unknown,
    said: unknown[],
    empty: Omit<GuideRefusal, 'version'>,
  ): void => {
    if (hasWriting(content) || !hasWriting(said)) return;
    refuse(empty);
    ok = false;
  };
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const rawTitle = (value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? { rawTitle: value as SectionTitle }
      : {};

  const out: VersionDraft = {
    key: typeof v.key === 'string' ? v.key : '',
    ...(v.labelOverride && typeof v.labelOverride === 'object'
      ? { labelOverride: v.labelOverride as LocalizedText }
      : {}),
    ...(v.hidden === true ? { hidden: true } : {}),
    ...(typeof v.group === 'string' && v.group ? { group: v.group } : {}),
    ...(typeof v.bossId === 'string' && v.bossId ? { bossId: v.bossId } : {}),
    tipSections: list(v.tipSections, 'tips', { tab: 'tips' }).map((s, i) => {
      const r = record(s);
      const title = text(r.title, { tab: 'tips', index: i, field: 'title' });
      refuseBare(r.tips, [r.title], {
        tab: 'tips',
        index: i,
        reason:
          'une section titrée sans conseil ne s’enregistre pas : ajoute un conseil, ou retire-la',
      });
      return {
        ...(title ? { title } : {}),
        ...rawTitle(r.rawTitle),
        tips: texts(r.tips, { tab: 'tips', index: i }),
      };
    }),
    notes: texts(v.notes, { tab: 'notes' }),
    recommended: list(v.recommended, 'recommended', { tab: 'reco' }).map((g, i) => {
      const r = record(g);
      const reason = text(r.reason, { tab: 'reco', index: i, field: 'reason' });
      return {
        characters: heroes(r.characters, { tab: 'reco', index: i }),
        ...(reason ? { reason } : {}),
      };
    }),
    recoSections: list(v.recoSections, 'recoSections', { tab: 'reco' }).map((s, i) => {
      const r = record(s);
      const title = text(r.title, { tab: 'reco', index: i, field: 'title' });
      refuseBare(r.groups, [r.title], {
        tab: 'reco',
        index: i,
        reason:
          'une section titrée sans perso ne s’enregistre pas : ajoute un groupe, ou retire-la',
      });
      return {
        ...(title ? { title } : {}),
        ...rawTitle(r.rawTitle),
        groups: list(r.groups, 'groups', { tab: 'reco', index: i }).map((g) => {
          const gr = record(g);
          const reason = text(gr.reason, { tab: 'reco', index: i, field: 'reason' });
          return {
            characters: heroes(gr.characters, { tab: 'reco', index: i }),
            ...(reason ? { reason } : {}),
          };
        }),
      };
    }),
    teams: list(v.teams, 'teams', { tab: 'team' }).map((t, i) => {
      const r = record(t);
      const title = text(r.title, { tab: 'team', index: i, field: 'title' });
      const note = text(r.note, { tab: 'team', index: i, field: 'note' });
      refuseBare(r.slots, [r.title, r.note, r.notes], {
        tab: 'team',
        index: i,
        reason: 'une équipe sans perso ne s’enregistre pas : ajoute ses persos, ou retire-la',
      });
      const stages = Array.isArray(r.stages) ? r.stages.map(Number) : undefined;
      if (stages && (stages.length !== 2 || stages.some((n) => !Number.isInteger(n) || n < 1))) {
        refuse({
          tab: 'team',
          index: i,
          field: 'stages',
          reason: 'plage de stages : deux entiers',
        });
        ok = false;
      }
      return {
        ...(stages ? { stages: [stages[0], stages[1]] as [number, number] } : {}),
        ...rawTitle(r.rawTitle),
        ...(title ? { title } : {}),
        slots: list(r.slots, 'slots', { tab: 'team', index: i }).map((slot) =>
          heroes(slot, { tab: 'team', index: i }),
        ),
        ...(note ? { note } : {}),
        ...(r.notes !== undefined ? { notes: texts(r.notes, { tab: 'team', index: i }) } : {}),
      };
    }),
    videos: [],
  };
  if (v.dungeons !== undefined) {
    const d = cleanNames(v.dungeons);
    if (typeof d === 'string') {
      refuse({ tab: 'battle', reason: `donjons : ${d}` });
      ok = false;
    } else if (d.length) out.dungeons = d;
  }
  // `pinned` : PRÉSENT seulement quand la page a touché aux pins — absent, le
  // store garde ceux du disque (cf. `VersionDraft.pinned`).
  if (v.pinned !== undefined) {
    const p = cleanPins(v.pinned);
    if (typeof p === 'string') {
      refuse({ tab: 'battle', reason: p });
      ok = false;
    } else out.pinned = p;
  }
  const videos = cleanVideos(v.videos ?? []);
  if (typeof videos === 'string') {
    refuse({ tab: 'videos', reason: videos });
    ok = false;
  } else {
    out.videos = videos;
    for (const issue of videoExIssues(videos, spec)) {
      refuse({ tab: 'videos', ...issue });
      ok = false;
    }
  }
  if (spec.notes === false && out.notes.length) out.notes = [];
  if (spec.raid && raid) {
    const onDisk = raid.disk(out.key);
    const kept = cleanGuideRaid(v.raid, onDisk, raid.ctx(onDisk), (r) => {
      refuse(r);
      ok = false;
    });
    if (kept) out.raid = kept;
  }
  return ok ? out : null;
}

/**
 * Les textes localisés d'une valeur, à toute profondeur : ce qui porte un `en`
 * et rien que des chaînes. Chacun sérialisé — la clé d'un « déjà sur le disque ».
 */
function localizedKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const x of value) localizedKeys(x, out);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.en === 'string' && Object.values(o).every((s) => typeof s === 'string'))
      out.add(JSON.stringify(o));
    else for (const x of Object.values(o)) localizedKeys(x, out);
  }
  return out;
}

/**
 * Un texte d'une version de guild raid venu de la page : réduit aux langues
 * écrites, et contrôlé (`localizedIssues`) — SAUF s'il est déjà sur le disque
 * tel quel (`known`). Deux blocs de Frost Legion divergent de l'anglais par
 * leurs balises, exceptions nommées d'`inline-tag-parity.test.ts` : les
 * recontrôler refuserait tout enregistrement de ces versions tant qu'on ne
 * les réécrit pas.
 */
function raidText(raw: unknown, known: ReadonlySet<string>): { text?: LTextOut; issue?: string } {
  if (raw === undefined || raw === null) return {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { issue: 'texte : forme inattendue' };
  const out: Record<string, string> = {};
  for (const [lang, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidLang(lang)) return { issue: `langue inconnue : ${lang}` };
    if (typeof value !== 'string') return { issue: `${lang} : une chaîne attendue` };
    if (value.trim()) out[lang] = value;
  }
  if (!Object.keys(out).length) return {};
  // Exception connue : reconnue telle que le disque la porte, blancs compris,
  // puis écrite sans ses blancs du bord comme les autres (cf. `cleanGuideText`).
  const asOnDisk = JSON.stringify(out);
  for (const lang of Object.keys(out)) out[lang] = out[lang].trim();
  const text = out as LTextOut;
  if (known.has(asOnDisk) || known.has(JSON.stringify(text))) return { text };
  const bad = localizedIssues(text);
  return { text, ...(bad.length ? { issue: bad.join(' ; ') } : {}) };
}

/** Ce que le contrôle d'une version de guild raid lit : la donnée, et la version du disque. */
interface RaidCheck {
  /** Le contexte du contrôle, pour UNE version : les textes que son disque porte déjà passent. */
  ctx: (disk: RaidVersionDraft | undefined) => RaidCheckContext;
  /** La version de cette clé telle que le disque la porte (`loadGuideDraft`). */
  disk: (key: string) => RaidVersionDraft | undefined;
}

/**
 * La version de guild raid venue de la page, contre celle du disque :
 *   - le disque porte l'ANCIEN FORMAT : la version du disque est rendue telle
 *     quelle, quoi que dise la page — le store ne l'écrira pas ;
 *   - la page rend ce que le disque porte déjà (mêmes fichiers à l'écriture) :
 *     la version du disque est rendue SANS contrôle — une version qu'on n'a
 *     pas touchée ne bloque pas l'enregistrement des autres, même si elle
 *     porte un écart d'avant quick (un geas hors du pool) ;
 *   - sinon elle est contrôlée (`cleanRaidVersion`), chaque écart situé.
 */
function cleanGuideRaid(
  raw: unknown,
  disk: RaidVersionDraft | undefined,
  ctx: RaidCheckContext,
  refuse: (r: Omit<GuideRefusal, 'version'>) => void,
): RaidVersionDraft | undefined {
  if (disk && isRaidLegacy(disk)) return disk;
  const { raid, issues } = cleanRaidVersion(raw, ctx);
  if (raid && disk && sameJson(fromRaidDraft(raid), fromRaidDraft(disk))) return disk;
  for (const issue of issues) refuse(issue);
  return raid ?? undefined;
}

/**
 * Les textes de meta venus de la page : le titre et la description (l'anglais
 * requis, les autres langues écrites gardées), `hidden`, `updating`. Un écart
 * est un refus situé à l'onglet Méta.
 */
function cleanGuideMeta(raw: unknown, refuse: (r: GuideRefusal) => void): GuideMetaPatch | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    refuse({ tab: 'meta', reason: 'meta : forme inattendue' });
    return null;
  }
  const m = raw as Record<string, unknown>;
  const out: GuideMetaPatch = {};
  let ok = true;
  for (const key of ['title', 'description'] as const) {
    const text = cleanGuideText(m[key]);
    if (typeof text === 'string') {
      refuse({ tab: 'meta', field: key, reason: text });
      ok = false;
    } else if (!text?.en?.trim()) {
      refuse({ tab: 'meta', field: key, reason: 'l’anglais est requis' });
      ok = false;
    } else out[key] = text;
  }
  out.hidden = m.hidden === true;
  out.updating = m.updating === true;
  return ok ? out : null;
}

/**
 * « Enregistrer » d'un guide : TOUT le guide en un geste — le brouillon entier
 * (`saveGuideDraft` réécrit toutes les versions, c'est sa règle) et ses textes
 * de meta —, puis le stamp, puis UN commit.
 *
 * Dans l'ordre : `was` doit être ce que le disque porte (sinon `stale`, rien
 * n'est écrit — l'admin ou l'autre poste a écrit entre-temps) ; le brouillon
 * et le meta sont CONTRÔLÉS avant toute écriture (textes, tags inline par la
 * résolution du site, noms de persos dans le roster, ce que le store exigerait
 * — l'intro, le combat, les clés de version), chaque écart SITUÉ à sa
 * version, son onglet, sa ligne ; puis le store écrit le brouillon (le
 * `hidden` d'une version dans son `version.json` compris), ses refus rendus
 * situés eux aussi ; puis `patchGuideMetaFields` (titre, description,
 * `hidden`, `updating`) en une écriture ; puis ce qui a BOUGÉ dans le dossier du guide se
 * lit de git — rien : rien à committer, ni stamp — et, si un fichier PERTINENT
 * a bougé (hors archives de version : la règle de `scripts/stamp-guides.ts`,
 * partagée), `meta.updated` passe à aujourd'hui, le `meta.json` re-daté
 * partant dans le même commit, `chore(guides): <catégorie>/<slug>`. Les
 * `.json` de quick partent en `--no-verify` : sans ce stamp, une édition par
 * quick ne re-daterait jamais le guide. Les vidéos d'une version ont bougé
 * (une ajoutée, une retirée) : le cache `video-meta.json` est rafraîchi
 * (`deps.refreshVideoMeta`) et part dans ce commit.
 */
export async function saveGuide(
  category: string,
  slug: string,
  body: unknown,
  deps: GuidesDeps = GUIDES_DEPS,
  report?: Report,
): Promise<GuideSaveOutcome> {
  const refused: GuideRefusal[] = [];
  const out = (
    ok: boolean,
    lines: string[],
    more: { written?: boolean; stale?: boolean } = {},
  ): GuideSaveOutcome => ({
    ok,
    log: lines,
    written: more.written ?? false,
    stale: more.stale ?? false,
    refused,
  });
  const name = `${category}/${slug}`;
  const spec = guideSpec(category);
  if (!spec) return out(false, [`catégorie non éditable : ${category}.`]);
  const guide = deps.guides().find((g) => g.category === category && g.slug === slug);
  if (!guide) return out(false, [`guide inconnu : ${name}.`]);
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const j = journal(report);
  const where = (r: GuideRefusal): string =>
    [
      r.version ? `version ${r.version}` : '',
      r.tab,
      r.index !== undefined ? `[${r.index}]` : '',
      r.field ? `· ${r.field}` : '',
    ]
      .filter(Boolean)
      .join(' ');
  const refuse = (r: GuideRefusal): void => {
    refused.push(r);
    j.done(`REFUSÉ — ${name} · ${where(r)} : ${r.reason}.`);
  };

  // Le disque, relu : ce que la page avait chargé doit être ce qu'il porte encore.
  const disk = { draft: deps.draft(category, slug), meta: guideMetaState(guide) };
  if (!sameJson(b.was, disk)) {
    refuse({ tab: 'guide', reason: 'le disque a changé depuis le chargement' });
    return out(false, [...j.lines, 'Rien à enregistrer.'], { stale: true });
  }

  const meta = cleanGuideMeta(b.meta, refuse);

  const raw = (b.draft && typeof b.draft === 'object' ? b.draft : null) as Record<
    string,
    unknown
  > | null;
  if (!raw || !Array.isArray(raw.versions)) {
    refuse({ tab: 'guide', reason: 'brouillon : forme inattendue' });
    return out(false, [...j.lines, 'Rien à enregistrer.']);
  }
  const intro = cleanGuideText(raw.intro);
  if (typeof intro === 'string') refuse({ tab: 'intro', reason: intro });
  else if (spec.introRequired && !intro?.en?.trim())
    refuse({ tab: 'intro', reason: 'l’intro (anglais) est requise' });
  const names = new Set(deps.roster().map((c) => c.name));
  const raid: RaidCheck | undefined = spec.raid
    ? {
        ctx: (onDisk) => ({
          text: (
            (known) => (value: unknown) =>
              raidText(value, known)
          )(localizedKeys(onDisk)),
          token: (value) =>
            checkText(value)
              .filter((c) => !c.ok)
              .map((c) => `tag inconnu ${c.tag} (${c.reason ?? 'sans correspondance'})`),
          names,
          groups: new Set(
            [...deps.groups(RAID_SUB_MODES), ...deps.groups(RAID_MAIN_MODES)].map((g) => g.group),
          ),
          geas: (group) => deps.geas(group).map((c) => c.id),
          platform: isVideoPlatform,
        }),
        disk: (key) => disk.draft.versions.find((v) => v.key === key)?.raid,
      }
    : undefined;
  const versions = raw.versions.map((v) => {
    const key = v && typeof v === 'object' ? String((v as { key?: unknown }).key ?? '') : '';
    return cleanGuideVersion(v, spec, names, (r) => refuse({ ...r, version: key }), raid);
  });
  for (const v of versions) {
    if (!v) continue;
    if (spec.versioned && !/^\d{4}-(0[1-9]|1[0-2])$/.test(v.key))
      refuse({
        version: v.key,
        tab: 'guide',
        reason: `clé de version attendue YYYY-MM (« ${v.key} »)`,
      });
    if (spec.monster === 'dungeons-meta' && !v.dungeons?.length)
      refuse({ version: v.key, tab: 'battle', reason: 'au moins un donjon est requis' });
    if (spec.monster === 'bossId-meta' && !v.bossId)
      refuse({ version: v.key, tab: 'battle', reason: 'un boss (monstre) est requis' });
    if (spec.monster === 'group-meta' && !v.group)
      refuse({ version: v.key, tab: 'battle', reason: 'un combat (monstre) est requis' });
  }
  if (refused.length || !meta) return out(false, [...j.lines, 'Rien à enregistrer.']);
  const draft: GuideDraft = {
    intro: (typeof intro === 'object' ? intro : undefined) ?? { en: '' },
    versions: versions.filter((v): v is VersionDraft => v !== null),
  };

  j.doing('écriture du guide');
  const errors = await deps.saveDraft(category, slug, draft);
  for (const e of errors) {
    const key = /version key : “([^”]+)”/.exec(e)?.[1];
    refuse({
      ...(key ? { version: key } : {}),
      tab: /intro/i.test(e) ? 'intro' : /dungeon|boss|battle/i.test(e) ? 'battle' : 'guide',
      reason: e,
    });
  }
  if (errors.length) return out(false, [...j.lines, 'Rien à enregistrer.']);
  if (!sameJson(meta, { ...disk.meta, hidden: disk.meta.hidden })) {
    const wrote = await deps.patchMeta(category, slug, meta);
    if (!wrote) {
      refuse({ tab: 'meta', reason: 'meta.json refusé par le store' });
      return out(false, [...j.lines, 'Rien à enregistrer.']);
    }
  }

  // Ce qui a bougé, lu de git : les fichiers du guide qui diffèrent de HEAD —
  // y compris une version posée par « ＋ version » et pas encore committée.
  const dir = guideDirOf(category, slug);
  const base = `${dir}/`;
  const changed = deps.dirty(dir);
  if (!changed.length)
    return out(true, [...j.lines, 'Rien à enregistrer : le disque porte déjà ces valeurs.']);
  j.done(
    `${changed.length} fichier${changed.length > 1 ? 's' : ''} du guide ${changed.length > 1 ? 'ont' : 'a'} bougé`,
  );

  const keys = guide.versions.map((v) => v.key);
  let stamped = false;
  if (hasRelevantChange(base, changed, archivePrefixes(base, keys))) {
    const today = deps.today();
    stamped = await deps.stamp(`${base}meta.json`, today);
    if (stamped) j.done(`meta.updated : ${today}`);
  } else j.done('archives seules : la date du guide ne bouge pas');
  // Le cache des métadonnées suit les vidéos écrites, version par version.
  const videosOf = (d: GuideDraft) => d.versions.map((v) => [v.key, v.videos, raidVideos(v.raid)]);
  const cached =
    !sameJson(videosOf(draft), videosOf(disk.draft)) &&
    (await refreshVideoCache(deps.refreshVideoMeta, j));
  const paths = [
    ...new Set([
      ...changed,
      ...(stamped ? [`${base}meta.json`] : []),
      ...(cached ? [VIDEO_META_PATH] : []),
    ]),
  ];
  const commit = deps.commitPaths(paths, `chore(guides): ${name}`, report);
  return out(commit.ok, [...j.lines, ...commit.log], { written: true });
}

/**
 * « ＋ version » : une version nouvelle d'un guide versionné (`addGuideVersion`
 * : la clé `YYYY-MM`, dupliquée de `fromKey` ou vierge — sans hériter du pin).
 * Un geste qui ÉCRIT SANS COMMITTER : la copie est une BASE à réécrire, pas
 * un contenu à publier — committée telle quelle, elle deviendrait la version
 * par défaut du site, copie conforme de la précédente sous une autre date. Le
 * prochain « Enregistrer » l'emporte avec ses retouches, dans son commit ; la
 * page le dit. Rend le brouillon relu, la version nouvelle découverte.
 *
 * `name` : son nom affiché, en anglais. Celui de la source garde ses traductions,
 * un autre est traduit ici (nulle part ailleurs quick ne l'édite), vide n'en pose
 * aucun ; absent, la version garde celui de la source.
 */
export async function addGuideVersionAction(
  category: string,
  slug: string,
  newKey: unknown,
  fromKey: unknown,
  name?: unknown,
  deps: GuidesDeps = GUIDES_DEPS,
): Promise<Outcome & { draft?: GuideDraft; version?: string }> {
  const key = String(newKey ?? '').trim();
  const from = String(fromKey ?? '').trim();
  let note: string[] = [];
  // Demandé par le store, ses contrôles passés : une date refusée ne traduit rien.
  const errors = await deps.addVersion(category, slug, key, from, async () => {
    const named = await versionLabel(category, slug, from, name, deps);
    note = named.note;
    return named.label;
  });
  if (errors.length) return { ok: false, log: errors };
  return {
    ok: true,
    log: [
      `version ${key} créée sur le disque${from ? ` (copie de ${from}, sans son épinglage, visible)` : ' (vierge)'} — pas committée : « Enregistrer » l’emportera.`,
      ...note,
    ],
    draft: deps.draft(category, slug),
    version: key,
  };
}

/** Le nom à poser sur une version nouvelle (cf. `addGuideVersionAction`), et ce qu'il y a à en dire. */
async function versionLabel(
  category: string,
  slug: string,
  from: string,
  name: unknown,
  deps: GuidesDeps,
): Promise<{ label?: LocalizedText | null; note: string[] }> {
  if (typeof name !== 'string') return { note: [] };
  const en = name.trim();
  if (!en) return { label: null, note: [] };
  const source = from
    ? deps.draft(category, slug).versions.find((v) => v.key === from)?.labelOverride
    : undefined;
  if (source?.en === en) return { note: [] };
  const out = await deps.translate([en]);
  if ('error' in out)
    return { label: { en }, note: [`nom « ${en} » en anglais seulement : ${out.error}`] };
  const label = { en, ...out.results[0] };
  return {
    label,
    note: [
      `nom : ${Object.entries(label)
        .map(([l, x]) => `${l} « ${x} »`)
        .join(', ')}`,
    ],
  };
}

/** La catégorie des guides généraux ; quatre de ses guides ont un fragment éditable. */
export const GENERAL_CATEGORY = 'general-guides';
