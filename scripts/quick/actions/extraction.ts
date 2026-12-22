import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { type GearTarget } from '@/lib/admin/gear-sheet';
import { missingReleaseDates, type MissingRelease } from '@/lib/admin/release-check';
import { immunityChipEffects } from '@/lib/skill-view';
import { getGlossaries } from '@/lib/data/glossaries';
import { gameModeGroups, modeOptionsOf } from '@/lib/admin/game-modes';
import {
  committedEncounters,
  committedMonsterSkills,
  rankOptionAdminLabels,
  tooltipName,
  type EncountersData,
} from '@/lib/admin/monster-store';
import { effectHaystack, effectMatches } from '@/lib/admin/effect-search';
import { getMergedEffect, mergeStatusEffects } from '@/lib/data/effects';
import { characterDisplayName } from '@/lib/data/characters';
import { listGuides, readGuideVersionFile } from '@/lib/data/guides';
import { DEFAULT_LANG } from '@/lib/i18n/config';
import type { DungeonRef, LangDict, Monster, MonsterArchiveEntry, Skill } from '@contracts';
import type { Character } from '@datagen/extractor/specs/character';
import { diffLabels, skillLabel, type DiffResolvers } from '@/lib/admin/diff-labels';
import { diffTree, type DiffGroup } from '@/lib/admin/diff-tree';
import type {
  DiffBuckets,
  EntityReview,
  EquipmentEntityKind,
  ReviewEntity,
  ReviewEntityStatus,
  TargetReview,
} from '@/lib/admin/review-types';
import type {
  IntegrateModeReport,
  IntegrateMonsterReport,
  IntegrateReport,
} from '@/lib/admin/review-store';
import { pinIndex, type PinRef } from '@/lib/admin/monster-freeze';
import type { EquipmentData } from '@datagen/generators/equipment';
import { buildImageIndex, type ImageIndex } from '@datagen/assets/source';
import type { AcceptReport, MinorReport } from '@datagen/extractor/review';
import { addedFields, removedFields } from '@datagen/extractor/core/changes';
import type { StageResult } from '@datagen/assets/stage';
import { tablePath } from '@datagen/lib/tables';
import { NO_GAME_DATA, type Outcome, type Report, isRecord, journal } from './common';
import { commitPaths } from './git';
import { ITEMS_CURATED_PATH } from './items';

// ------------------------------------------------------------- extraction ----

//
// La section « Extraction » (lot F20, étape 19 de la migration) : la REVUE de
// maintenance de l'admin (`datagen/extractor/review.ts` — une extraction
// FRAÎCHE bâtie en mémoire depuis `.gamedata` contre ce que `data/generated/`
// committe), cible par cible, puis ses gestes : confirmer l'extraction d'une
// cible, appliquer ses retouches mineures, intégrer ou retirer un item. Dans
// l'admin ces gestes écrivaient et disaient « commit via git » ; ici ils
// COMMITTENT, comme tout quick. Le moteur pèse (il ouvre les tables du jeu) :
// il est importé à la demande, comme l'inbox du tableau de bord.

/** Une cible de l'extractor : la ligne de `datagen/extractor/targets.ts` que quick montre. */
export interface ExtractorTargetInfo {
  id: string;
  label: string;
  /** Relatif à `data/generated/`. */
  file: string;
  /** Le sous-objet d'un fichier partagé (les effets sous `glossaries.json`). */
  subKey?: string;
  /** Cible en LECTURE (`readOnly` du registre) : elle se lit, aucun geste ne l'écrit. */
  readOnly?: true;
}

/** Ce qu'une cible a à revoir, les cinq comptes de l'admin. */
export type ExtractorBuckets = DiffBuckets;

/** Une entité de la revue, nommée, son diff prêt à poser. */
export interface ExtractorEntityRow {
  key: string;
  name: string;
  status: ReviewEntityStatus;
  /** Le nombre de feuilles qui divergent (zéro pour une nouvelle ou une disparue). */
  fields: number;
  /** Le diff en arbre ; une nouvelle ou une disparue y montre toutes ses feuilles, en ajout ou en retrait. */
  diff: DiffGroup[];
  /** Hors du périmètre du site (la bascule « hors site ») : ni fiche, ni intégration. */
  offSite?: true;
}

export type ExtractorMode = 'all' | 'minor';

/** Les lectures et les écritures de la section, injectées : le moteur de revue, le disque, git. */
export interface ExtractorDeps {
  /** Les tables du jeu sont sur ce poste (sans elles, rien ne se lit ni ne s'écrit). */
  tables: () => boolean;
  /**
   * Les treize cibles, dans l'ordre de l'admin (`EXTRACTOR_ENTITIES`), et les
   * cibles en lecture du registre, chacune à la suite de celle qu'elle y suit
   * (« Skills de monstres » sous « Monstres »).
   */
  targets: () => Promise<ExtractorTargetInfo[]>;
  /** `bucketsOf` de l'admin : mémoïsé, tolérant (zéro partout sans extraction). */
  bucketsOf: (id: string) => Promise<DiffBuckets>;
  /**
   * `offSiteOf` de l'admin : les entités d'une cible hors du périmètre du site,
   * du même mémo que `bucketsOf` (aucune revue de plus), zéro sans extraction.
   */
  offSiteOf: (id: string) => Promise<number>;
  /** `reviewTarget` : le committé contre l'extraction fraîche. */
  review: (id: string) => Promise<TargetReview>;
  /** `reviewEntities` : le diff aplati en entités classées. */
  entities: (diff: TargetReview['diff']) => Promise<ReviewEntity[]>;
  /** `actionableDiff` : les monstres restreints au périmètre du site. */
  actionable: (id: string, diff: TargetReview['diff']) => Promise<TargetReview['diff']>;
  /** `targetBuild` : l'extraction fraîche d'une cible (clé → entité). */
  fresh: (id: string) => Promise<Record<string, unknown>>;
  /** Le committé d'une cible, lu du disque (`{}` s'il manque). */
  committed: (target: ExtractorTargetInfo) => Record<string, unknown>;
  /** Les résolveurs d'ids d'une cible (`diff-labels`) : les skills d'un perso, d'un monstre. */
  resolvers: (id: string) => Promise<DiffResolvers>;
  /** La signature de ce que l'écran a vu : les tables et le fichier committé. */
  signature: (target: ExtractorTargetInfo) => string;
  acceptTarget: (id: string) => Promise<AcceptReport>;
  acceptMinor: (id: string) => Promise<MinorReport>;
  integrateItem: (key: string) => Promise<IntegrateReport>;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
  // --- les fiches par entité et leur intégration (lot F21) ---
  /** `entityReview` : le statut d'UNE entité (added, changed, removed, same) et ses champs divergents. */
  entityReview: (id: string, key: string) => Promise<EntityReview>;
  /** Le perso frais et SES skills frais (`extractedBundle`) ; rien s'il n'est pas dans l'extraction. */
  characterBundle: (id: string) => Promise<CharacterBundle | undefined>;
  /** Le monstre frais et SES skills frais (`extractedMonsterBundle`). */
  monsterBundle: (id: string) => Promise<MonsterBundle | undefined>;
  /** `monster-skills.json` du disque : le repli des skills d'un monstre disparu du frais. */
  committedMonsterSkills: () => Record<string, Skill>;
  /** Le build d'équipement frais ENTIER (familles, pools, passifs), mémoïsé sur les tables. */
  equipment: () => Promise<EquipmentData>;
  /** Les rencontres fraîches : donjons, titres de modes, passifs de palier, quirks de compte. */
  encounters: () => Promise<EncountersData>;
  /** `encounters.json` du disque : le repli d'un donjon disparu du frais. */
  committedDungeons: () => Record<string, DungeonRef>;
  /** `glossaries.statScales` : l'échelle d'affichage de chaque stat. */
  statScales: () => Record<string, string>;
  /** Les libellés humains des passifs de palier (`rankOptionAdminLabels`). */
  rankOptionLabels: (ids: string[]) => Promise<Record<string, string>>;
  /** Les immunités d'un monstre en chips nommées, et les réfs sans entrée au glossaire. */
  immunities: (m: Monster) => Promise<{ chips: SheetChip[]; unresolved: string[] }>;
  /** Les statuts que les skills d'un perso référencent, résolus par le glossaire des effets. */
  referencedEffects: (skills: Skill[]) => Promise<ReferencedEffect[]>;
  /** Les archives figées d'un monstre (`monsterArchiveOf`), de la plus ancienne à la plus récente. */
  archives: (id: string) => Promise<MonsterArchiveEntry[]>;
  /** L'index inverse des pins (`pinIndex`) : par clé `<id>@<n>`, les guides qui l'épinglent. */
  pinners: () => Map<string, PinRef[]>;
  /** Les persos sans date de sortie une fois ce perso frais posé dans le committé (`missingReleaseDates`). */
  missingReleases: (char: Character) => Promise<MissingRelease[]>;
  /** Les intégrations du moteur — `syncDerived` (damage, solver) est DANS celles du perso, du monstre et du mode. */
  integrateCharacter: (id: string) => Promise<IntegrateReport>;
  integrateEquipment: (kind: EquipmentEntityKind, id: string) => Promise<IntegrateReport>;
  integrateMonster: (id: string) => Promise<IntegrateMonsterReport>;
  integrateMode: (mode: string) => Promise<IntegrateModeReport>;
  /** Les fichiers que `syncDerived` écrit sous `data/generated/` (damage, solver), tels qu'ils sont sur le disque. */
  derivedFiles: () => string[];
  /** L'index des sprites bruts du jeu (`buildImageIndex`), refait quand les tables bougent. */
  spriteIndex: () => ImageIndex;
}

/** Le perso frais et ses skills : la forme d'`extractedBundle`. */
export interface CharacterBundle {
  char: Character;
  skills: Record<string, unknown>;
}

/** Le monstre frais et ses skills : la forme d'`extractedMonsterBundle`. */
export interface MonsterBundle {
  monster: Monster;
  skills: Record<string, unknown>;
}

/** Une chip d'effet telle que la fiche la montre : sa ref, son nom, son icône, sa nature. */
export interface SheetChip {
  ref: string;
  name: string;
  icon?: string;
  isDebuff: boolean;
}

/** Un statut que le kit d'un perso référence, et s'il est caché du live (curé `hidden`). */
export interface ReferencedEffect {
  id: string;
  name: string;
  icon?: string;
  isDebuff: boolean;
  hidden: boolean;
}

const EXTRACTOR_EMPTY: DiffBuckets = { new: 0, diff: 0, minor: 0, typo: 0, removed: 0 };
export const GENERATED_DIR = 'data/generated';

/** Le moteur de revue, importé à la demande : il ouvre les tables du jeu. */
const reviewEngine = () => import('@/lib/admin/review-store');

/** Un JSON de `data/generated/`, du disque ; `{}` s'il manque. */
export function readGeneratedJson(file: string): Record<string, unknown> {
  const path = resolve(GENERATED_DIR, file);
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

/** La date d'un fichier, `absent` s'il manque — sans le délai de `fileStamp`. */
export function mtimeOf(path: string): string {
  const s = statSync(path, { throwIfNoEntry: false });
  return s ? String(s.mtimeMs) : 'absent';
}

/**
 * Les skills frais et committés d'une cible (perso ou monstre), pour nommer un
 * id de skill dans un diff : l'id qui DISPARAÎT n'existe que côté committé,
 * celui qui apparaît que côté extraction. Mémoïsés sur la date des tables et
 * du fichier : `buildSkills` relit plusieurs tables.
 */
const skillsMemo = new Map<string, { stamp: string; skills: Record<string, unknown> }>();
async function skillsOf(id: 'character' | 'monster'): Promise<Record<string, unknown>> {
  const file = id === 'character' ? 'skills.json' : 'monster-skills.json';
  const stamp = `${mtimeOf(tablePath('TextSystem'))}|${mtimeOf(resolve(GENERATED_DIR, file))}`;
  const hit = skillsMemo.get(id);
  if (hit && hit.stamp === stamp) return hit.skills;
  const fresh =
    id === 'character'
      ? (await import('@datagen/generators/skills')).buildSkills().skills
      : (await import('@datagen/generators/monster-skills')).buildMonsterSkills().skills;
  const skills = { ...readGeneratedJson(file), ...fresh };
  skillsMemo.set(id, { stamp, skills });
  return skills;
}

/** Celles de la route : le moteur de l'admin, le disque, le vrai `commitPaths`. */
export const EXTRACTOR_DEPS: ExtractorDeps = {
  tables: () => existsSync(tablePath('TextSystem')),
  targets: async () => {
    const { EXTRACTOR_ENTITIES } = await import('@/lib/admin/admin-inbox');
    const { TARGETS, getTarget } = await import('@datagen/extractor/targets');
    const info = (t: (typeof TARGETS)[number]): ExtractorTargetInfo => ({
      id: t.id,
      label: t.label,
      file: t.file,
      ...(t.subKey ? { subKey: t.subKey } : {}),
      ...(t.readOnly ? { readOnly: true } : {}),
    });
    return EXTRACTOR_ENTITIES.flatMap((e) => {
      const t = getTarget(e.id);
      if (!t) return [];
      // Une cible en lecture n'est pas une entité de l'inbox : elle se range
      // sous celle qui la précède dans le registre.
      const readOnly: ExtractorTargetInfo[] = [];
      for (let i = TARGETS.indexOf(t) + 1; TARGETS[i]?.readOnly; i++)
        readOnly.push(info(TARGETS[i]));
      return [info(t), ...readOnly];
    });
  },
  bucketsOf: async (id) => (await import('@/lib/admin/admin-inbox')).bucketsOf(id),
  offSiteOf: async (id) => (await import('@/lib/admin/admin-inbox')).offSiteOf(id),
  review: async (id) => (await reviewEngine()).reviewTarget(id),
  entities: async (diff) => (await reviewEngine()).reviewEntities(diff),
  actionable: async (id, diff) =>
    (await import('@/lib/admin/monster-review')).actionableDiff(id, diff),
  fresh: async (id) => (await reviewEngine()).targetBuild(id),
  committed: (target) => {
    const raw = readGeneratedJson(target.file);
    if (!target.subKey) return raw;
    const sub = raw[target.subKey];
    return sub && typeof sub === 'object' ? (sub as Record<string, unknown>) : {};
  },
  resolvers: async (id): Promise<DiffResolvers> => {
    if (id === 'character') {
      const skills = await skillsOf('character');
      const sets = readGeneratedJson('equipment/sets.json') as Record<
        string,
        { name?: LangDict } | undefined
      >;
      return {
        skills: (sid) => skillLabel(skills[sid] as Parameters<typeof skillLabel>[0]),
        recommendedSets: (sid) => sets[sid]?.name?.en,
      };
    }
    if (id === 'monster') {
      const skills = await skillsOf('monster');
      return { skills: (sid) => skillLabel(skills[sid] as Parameters<typeof skillLabel>[0]) };
    }
    return {};
  },
  signature: (target) =>
    [
      mtimeOf(tablePath('TextSystem')),
      mtimeOf(resolve(GENERATED_DIR, target.file)),
      // Le catalogue d'items frais lit aussi le curé éditable.
      ...(target.id === 'item' ? [mtimeOf(resolve(ITEMS_CURATED_PATH))] : []),
    ].join('|'),
  acceptTarget: async (id) => (await reviewEngine()).acceptTarget(id),
  acceptMinor: async (id) => (await reviewEngine()).acceptMinor(id),
  integrateItem: async (key) => (await reviewEngine()).integrateItem(key),
  commitPaths,
  entityReview: async (id, key) => (await reviewEngine()).entityReview(id, key),
  characterBundle: async (id) => (await reviewEngine()).extractedBundle(id),
  monsterBundle: async (id) => (await reviewEngine()).extractedMonsterBundle(id),
  committedMonsterSkills,
  equipment: async () => (await import('@datagen/extractor/targets')).freshEquipment(),
  encounters: async () => (await import('@datagen/generators/encounters')).buildEncounters(),
  committedDungeons: committedEncounters,
  statScales: () => getGlossaries().statScales,
  rankOptionLabels: async (ids) => rankOptionAdminLabels(ids),
  immunities: async (m) => {
    const { effects, unresolved } = immunityChipEffects(m);
    const statuses = mergeStatusEffects({}, effects, 'en');
    return {
      chips: effects.map((e) => {
        const ref = e.tooltip ?? e.label ?? '';
        const st = statuses[ref];
        return {
          ref,
          name: st?.name ?? ref,
          ...(st?.icon ? { icon: st.icon } : {}),
          isDebuff: st?.isDebuff ?? true,
        };
      }),
      // Une réf numérique sans entrée au glossaire : le nom du tooltip du jeu la rend lisible.
      unresolved: unresolved.map((ref) => {
        const name = /^\d+$/.test(ref) ? tooltipName(ref) : undefined;
        return name ? `${ref} “${name}”` : ref;
      }),
    };
  },
  referencedEffects: async (skills) => {
    const g = getGlossaries();
    const seen = new Set<string>();
    const out: ReferencedEffect[] = [];
    for (const s of skills)
      for (const e of s.effects ?? []) {
        const effId = e.tooltip
          ? g.effectByTooltip[e.tooltip]
          : e.label && g.effectByLabel[e.label];
        if (!effId || seen.has(effId)) continue;
        seen.add(effId);
        const eff = getMergedEffect(effId);
        if (eff)
          out.push({
            id: effId,
            name: eff.name.en || effId,
            ...(eff.icon ? { icon: eff.icon } : {}),
            isDebuff: eff.isDebuff,
            hidden: eff.hidden,
          });
      }
    return out;
  },
  archives: async (id) => (await reviewEngine()).monsterArchiveOf(id),
  pinners: guidePinners,
  missingReleases: async (char) => {
    const committed = readGeneratedJson('characters.json') as Record<string, Character>;
    return missingReleaseDates({ ...committed, [char.id]: char });
  },
  integrateCharacter: async (id) => (await reviewEngine()).integrateCharacter(id),
  integrateEquipment: async (kind, id) => (await reviewEngine()).integrateEquipment(kind, id),
  integrateMonster: async (id) => (await reviewEngine()).integrateMonster(id),
  integrateMode: async (mode) => (await reviewEngine()).integrateMonsterMode(mode),
  derivedFiles: () => DERIVED_DIRS.flatMap((dir) => filesUnder(dir)),
  spriteIndex: () => {
    // Refait quand les tables bougent : un patch pulled pendant que quick
    // tourne ré-extrait aussi les images.
    const stamp = mtimeOf(tablePath('TextSystem'));
    if (!spriteMemo || spriteMemo.stamp !== stamp) spriteMemo = { stamp, index: buildImageIndex() };
    return spriteMemo.index;
  },
};

/** Les guides du site et le `config.json` de leurs versions, rangés par archive épinglée. */
function guidePinners(): Map<string, PinRef[]> {
  const guides = listGuides();
  const byName = new Map(guides.map((g) => [`${g.category}/${g.slug}`, g]));
  return pinIndex(guides, (g, version) => {
    const guide = byName.get(`${g.category}/${g.slug}`);
    return guide
      ? readGuideVersionFile<{ pinned?: unknown }>(guide, version, 'config.json')
      : undefined;
  });
}

/** Ce que `syncDerived` réécrit sous `data/generated/` : ses fichiers partent avec l'intégration. */
const DERIVED_DIRS = ['data/generated/damage', 'data/generated/solver'];

/** Les fichiers d'un dossier, récursivement, en chemins relatifs au dépôt ; rien s'il manque. */
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const d of readdirSync(resolve(rel), { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = `${rel}/${d.name}`;
      if (d.isDirectory()) walk(path);
      else if (d.isFile()) out.push(path);
    }
  };
  if (existsSync(resolve(dir))) walk(dir);
  return out;
}

let spriteMemo: { stamp: string; index: ImageIndex } | undefined;

/**
 * Le nom d'une entité d'une cible, d'après son entrée : le nom d'affichage
 * d'un perso (surnom ou « Core Fusion » compris), sinon `name.en`, sinon rien.
 */
function entityName(id: string, entry: unknown): string | undefined {
  if (!isRecord(entry)) return undefined;
  const name = entry.name;
  if (typeof name === 'string') return name || undefined;
  if (!isRecord(name)) return undefined;
  if (id === 'character' && typeof name.en === 'string')
    return characterDisplayName(entry as Parameters<typeof characterDisplayName>[0]) || undefined;
  // Un skill de monstre sans nom localisé (finisher, passif d'IA) : son type.
  if (id === 'monster-skill') return skillLabel(entry as Parameters<typeof skillLabel>[0]);
  return typeof name.en === 'string' && name.en ? name.en : undefined;
}

/** Les comptes d'une liste d'entités classées. */
function bucketsOfEntities(entities: ReviewEntity[]): DiffBuckets {
  const b: DiffBuckets = { ...EXTRACTOR_EMPTY };
  for (const e of entities) b[e.status]++;
  return b;
}

const EXTRACTOR_STATUSES: readonly ReviewEntityStatus[] = [
  'new',
  'diff',
  'minor',
  'typo',
  'removed',
];

/** Le rang de tri d'un statut : les vrais écarts d'abord, comme la sidebar de l'admin. */
const statusRank = (s: ReviewEntityStatus): number =>
  s === 'diff' ? 0 : s === 'new' ? 1 : s === 'removed' ? 2 : 3;

/** Le `?status=` de la bascule « hors site » de la cible monster. */
export const OFF_SITE_STATUS = 'offsite';

type ReviewDiff = TargetReview['diff'];

/**
 * Un diff partagé en deux : ce que le site sert (`actionableDiff`) et ce qu'il
 * écarte — les entités HORS du périmètre du site. Le complément de ce qu'il
 * garde, sans relire le périmètre : vide quand rien n'est filtré (une autre
 * cible que les monstres, ou un périmètre qui ne se calcule pas).
 */
async function splitBySite(
  id: string,
  diff: ReviewDiff,
  deps: ExtractorDeps,
): Promise<{ site: ReviewDiff; off: ReviewDiff }> {
  const site = await deps.actionable(id, diff);
  const kept = new Set([...site.added, ...site.removed, ...site.changed.map((c) => c.key)]);
  return {
    site,
    off: {
      ...diff,
      added: diff.added.filter((k) => !kept.has(k)),
      removed: diff.removed.filter((k) => !kept.has(k)),
      changed: diff.changed.filter((c) => !kept.has(c.key)),
    },
  };
}

/**
 * La vue d'ensemble : les cibles, chacune avec ses cinq comptes (ceux de
 * l'inbox — les monstres au périmètre du site), son fichier et le nombre
 * d'entités committées. La ligne des monstres dit de plus ce que le diff
 * complet porte HORS du site (`offSite`) : ses comptes restent ceux du site.
 * Les uns et l'autre sortent du mémo de l'inbox (`bucketsOf`, `offSiteOf`) :
 * la vue d'ensemble ne lance aucune revue elle-même, et rien à empreinte égale.
 * Sans tables du jeu sur le poste, les comptes sont à zéro et `tables` le dit
 * avec sa raison : rien ne se lit.
 */
export async function extractorOverview(deps: ExtractorDeps = EXTRACTOR_DEPS) {
  const tables = deps.tables();
  const targets = await deps.targets();
  const rows = [];
  for (const t of targets) {
    const buckets = tables ? await deps.bucketsOf(t.id) : EXTRACTOR_EMPTY;
    rows.push({
      id: t.id,
      label: t.label,
      file: t.file,
      site: t.id === 'monster',
      ...(t.id === 'monster' ? { offSite: tables ? await deps.offSiteOf(t.id) : 0 } : {}),
      ...(t.readOnly ? { readOnly: true as const } : {}),
      sheet: isSheetTarget(t.id),
      committed: Object.keys(deps.committed(t)).length,
      buckets,
      actionable: buckets.new + buckets.diff + buckets.removed,
      soft: buckets.minor + buckets.typo,
    });
  }
  return { tables, ...(tables ? {} : { reason: NO_GAME_DATA }), targets: rows };
}

/**
 * Une cible ouverte : ses entités classées et nommées, triées comme la sidebar
 * de l'admin (vrais écarts, nouvelles, disparues, puis retouches ; à statut
 * égal les plus touchées d'abord, puis par clé), filtrées par `status` et par
 * `q` (la règle d'Effets — chaque mot commence un mot — sur le nom et la clé),
 * chacune avec son diff en arbre (`diffTree`, les ids résolus). Les monstres
 * sont au périmètre du SITE, comme les comptes ; `offSite` compte ceux que le
 * diff complet porte en plus, et `status: 'offsite'` (la bascule « hors site »)
 * montre CEUX-LÀ à la place, tous statuts confondus, cherchés par `q` de même
 * — les comptes et `total` restent ceux du site. `was` est la signature de ce
 * que l'écran voit : un geste la renvoie, et refuse si elle a bougé.
 */
export async function extractorTarget(
  id: string,
  opts: { status?: string | null; q?: string | null } = {},
  deps: ExtractorDeps = EXTRACTOR_DEPS,
) {
  const target = (await deps.targets()).find((t) => t.id === id);
  if (!target) return { error: `cible inconnue : ${id}`, status: 404 } as const;
  const base = {
    id: target.id,
    label: target.label,
    file: target.file,
    site: id === 'monster',
    ...(target.readOnly ? { readOnly: true as const } : {}),
    /** Les entités de cette cible ont une fiche (`#extractor/<cible>/<clé>`). */
    sheet: isSheetTarget(id),
    /** La cible accepte « Confirmer l'extraction » (cf. `WHOLE_ACCEPT_REFUSED`). */
    whole: acceptsWhole(target),
  };
  if (!deps.tables())
    return {
      ...base,
      tables: false as const,
      reason: NO_GAME_DATA,
      buckets: EXTRACTOR_EMPTY,
      total: 0,
      shown: 0,
      ...(base.site ? { offSite: 0 } : {}),
      entities: [] as ExtractorEntityRow[],
      was: '',
    };
  const review = await deps.review(id);
  const { site, off } = await splitBySite(id, review.diff, deps);
  const all = await deps.entities(site);
  const outside = base.site ? await deps.entities(off) : [];
  const offSite = base.site && opts.status === OFF_SITE_STATUS;
  const pool = offSite ? outside : all;
  const fresh = await deps.fresh(id);
  const committed = deps.committed(target);
  const nameOf = (key: string): string =>
    entityName(id, fresh[key]) ?? entityName(id, committed[key]) ?? key;
  // Une nouvelle (une disparue) n'a pas de diff : son dépliant montre toutes
  // ses feuilles en ajout (en retrait), prises dans le frais (le committé) déjà
  // lu. L'affichage seul : `fields`, le tri et les comptes restent ceux du diff.
  const shownFields = (e: ReviewEntity) =>
    e.status === 'new'
      ? addedFields(fresh[e.key])
      : e.status === 'removed'
        ? removedFields(committed[e.key])
        : e.fields;
  const status = EXTRACTOR_STATUSES.find((s) => s === opts.status);
  const q = typeof opts.q === 'string' ? opts.q.trim() : '';
  const named = pool.map((e) => ({ ...e, name: nameOf(e.key), shown: shownFields(e) }));
  const labels = diffLabels(
    named.flatMap((e) => e.shown),
    await deps.resolvers(id),
  );
  const entities: ExtractorEntityRow[] = named
    .filter((e) => !status || e.status === status)
    .filter(
      (e) => !q || effectMatches(effectHaystack({ id: e.key, keys: [], name: { en: e.name } }), q),
    )
    .sort(
      (a, b) =>
        statusRank(a.status) - statusRank(b.status) ||
        b.fields.length - a.fields.length ||
        a.key.localeCompare(b.key, undefined, { numeric: true }),
    )
    .map((e) => ({
      key: e.key,
      name: e.name,
      status: e.status,
      fields: e.fields.length,
      diff: diffTree(e.shown, labels),
      ...(offSite ? { offSite: true as const } : {}),
    }));
  return {
    ...base,
    tables: true as const,
    buckets: bucketsOfEntities(all),
    total: all.length,
    shown: entities.length,
    ...(base.site ? { offSite: outside.length } : {}),
    entities,
    was: deps.signature(target),
    // La cible monster porte le `select` de « Intégrer un mode ».
    ...(id === 'monster'
      ? { modes: await modeOptions(fresh as Record<string, Monster>, deps) }
      : {}),
  };
}

/** Le bilan d'images d'une écriture, en lignes de journal. */
export function assetLines(assets: StageResult | undefined): string[] {
  if (!assets) return [];
  const lines = [
    `images : ${assets.staged} produite${assets.staged > 1 ? 's' : ''}, ${assets.restaged} refaite${assets.restaged > 1 ? 's' : ''}, ${assets.present} déjà là${assets.missing.length ? `, ${assets.missing.length} manquante${assets.missing.length > 1 ? 's' : ''}` : ''} — le staging part avec « Committer » de la section Patch.`,
  ];
  for (const m of assets.missing) lines.push(`image manquante : ${m.key} — ${m.reason}`);
  return lines;
}

export interface ExtractorOutcome extends Outcome {
  /** L'écran a vu autre chose que le disque : relire. */
  stale?: boolean;
  assets?: StageResult | null;
  typo?: number;
  minor?: number;
}

/** La porte des gestes : une cible qui s'écrit, les tables du jeu, puis la signature. */
export async function extractorGate(
  id: string,
  was: unknown,
  deps: ExtractorDeps,
): Promise<{ target: ExtractorTargetInfo } | { refused: ExtractorOutcome }> {
  const target = (await deps.targets()).find((t) => t.id === id);
  if (!target) return { refused: { ok: false, log: [`cible inconnue : ${id}`] } };
  if (target.readOnly)
    return {
      refused: {
        ok: false,
        log: [
          `Rien n’est écrit — ${target.label} est une cible en lecture : data/generated/${target.file} part avec ses monstres (« Promouvoir » de la section Patch, ou « Intégrer » d’un monstre), jamais d’ici.`,
        ],
      },
    };
  if (!deps.tables())
    return { refused: { ok: false, log: [`Rien n’est écrit — ${NO_GAME_DATA}`] } };
  if (was !== deps.signature(target))
    return {
      refused: {
        ok: false,
        stale: true,
        log: [
          `Rien n’est écrit — ${target.label} : les tables du jeu ou data/generated/${target.file} ont changé depuis la lecture, la cible est relue.`,
        ],
      },
    };
  return { target };
}

/**
 * Les cibles où « Confirmer l'extraction » est REFUSÉ, et pourquoi : réécrire
 * le fichier entier contournerait la garde de `datagen:promote` — les persos
 * pas encore intégrés (`stripUnintegratedCharacters`), la rétention des
 * monstres (`RETAIN_ENTITIES`). On y intègre par « Intégrer » sur la fiche de
 * l'entité, ou par la section Patch ; les retouches mineures restent permises.
 */
const WHOLE_ACCEPT_REFUSED: Readonly<Record<string, string>> = {
  character:
    'Personnages : « Confirmer l’extraction » réécrirait le fichier entier, persos non intégrés compris. Intègre entité par entité (« Fiche », puis « Intégrer ») ou passe par la section Patch.',
  monster:
    'Monstres : « Confirmer l’extraction » réécrirait le fichier entier, sans la rétention des monstres que le jeu a retirés. Intègre entité par entité (« Fiche », puis « Intégrer ») ou passe par la section Patch.',
};

/** La cible accepte « Confirmer l'extraction » (ni en lecture, ni refusée). */
const acceptsWhole = (target: ExtractorTargetInfo): boolean =>
  !target.readOnly && !Object.hasOwn(WHOLE_ACCEPT_REFUSED, target.id);

/**
 * « Confirmer l'extraction » (`all` : `acceptTarget`, le fichier ENTIER
 * réécrit — nouvelles et disparues comprises, tout-ou-rien) ou « Appliquer les
 * retouches mineures » (`minor` : `acceptMinor`, les seules entités typo ou
 * mineures fusionnées) d'une cible, puis UN commit du fichier. Refusé AVANT
 * d'écrire pour une cible en lecture, sans tables du jeu, si l'écran a vu
 * autre chose (`stale`), et en `all` sur les cibles de `WHOLE_ACCEPT_REFUSED`. Les
 * images des entités validées que l'écriture touche sont stagées par le
 * moteur ; le bilan va au journal, et la section Patch pousse le staging.
 */
export async function acceptExtraction(
  id: string,
  body: { mode?: unknown; was?: unknown },
  deps: ExtractorDeps = EXTRACTOR_DEPS,
  report?: Report,
): Promise<ExtractorOutcome> {
  const mode: ExtractorMode = body.mode === 'minor' ? 'minor' : 'all';
  if (mode === 'all' && Object.hasOwn(WHOLE_ACCEPT_REFUSED, id))
    return { ok: false, log: [`Rien n’est écrit — ${WHOLE_ACCEPT_REFUSED[id]}`] };
  const gate = await extractorGate(id, body.was, deps);
  if ('refused' in gate) return gate.refused;
  const { target } = gate;
  const path = `${GENERATED_DIR}/${target.file}`;
  const j = journal(report);
  if (mode === 'all') {
    j.doing(`${target.label} : écriture de l’extraction fraîche, entière, dans ${path}`);
    const r = await deps.acceptTarget(id);
    j.done(`${target.label} : extraction confirmée — ${path} réécrit en entier.`);
    for (const l of assetLines(r.assets)) j.done(l);
    const commit = deps.commitPaths(
      [path],
      `chore(extractor): ${id} — extraction confirmee`,
      report,
    );
    return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: r.assets ?? null };
  }
  j.doing(`${target.label} : retouches mineures dans ${path}`);
  const r = await deps.acceptMinor(id);
  const n = r.typo + r.minor;
  if (!n)
    return {
      ok: true,
      log: [`${target.label} : aucune retouche mineure à appliquer.`],
      assets: null,
      typo: 0,
      minor: 0,
    };
  j.done(
    `${target.label} : ${r.minor} retouche${r.minor > 1 ? 's' : ''} mineure${r.minor > 1 ? 's' : ''} et ${r.typo} coquille${r.typo > 1 ? 's' : ''} appliquées dans ${path}.`,
  );
  for (const l of assetLines(r.assets)) j.done(l);
  const commit = deps.commitPaths(
    [path],
    `chore(extractor): ${id} — ${n} retouche${n > 1 ? 's' : ''} mineure${n > 1 ? 's' : ''}`,
    report,
  );
  return {
    ok: commit.ok,
    log: [...j.lines, ...commit.log],
    assets: r.assets ?? null,
    typo: r.typo,
    minor: r.minor,
  };
}

/**
 * « Intégrer » ou « Retirer » UN item de la revue (`integrateItem` : son entrée
 * fraîche reportée dans `items.json` — créée, mise à jour, ou supprimée quand
 * l'id a disparu du frais — et son icône stagée), puis UN commit. Même porte
 * que les acceptations : tables du jeu, signature.
 */
export async function integrateItemAction(
  key: unknown,
  was: unknown,
  deps: ExtractorDeps = EXTRACTOR_DEPS,
  report?: Report,
): Promise<ExtractorOutcome & { removed?: boolean }> {
  const id = typeof key === 'string' ? key.trim() : '';
  if (!id) return { ok: false, log: ['Aucun item.'] };
  const gate = await extractorGate('item', was, deps);
  if ('refused' in gate) return gate.refused;
  const { target } = gate;
  const fresh = await deps.fresh('item');
  const committed = deps.committed(target);
  if (!(id in fresh) && !(id in committed)) return { ok: false, log: [`item inconnu : ${id}`] };
  const name = entityName('item', fresh[id]) ?? entityName('item', committed[id]) ?? id;
  const removed = !(id in fresh);
  const j = journal(report);
  j.doing(`${name} (${id}) : ${removed ? 'retrait de' : 'intégration dans'} items.json`);
  const r = await deps.integrateItem(id);
  j.done(
    `${name} (${id}) : ${removed ? 'retiré de' : 'intégré dans'} ${r.files.map((f) => `${GENERATED_DIR}/${f}`).join(', ')}.`,
  );
  for (const l of assetLines(r.assets)) j.done(l);
  const commit = deps.commitPaths(
    r.files.map((f) => `${GENERATED_DIR}/${f}`),
    `chore(extractor): item ${name} (${id})`,
    report,
  );
  return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: r.assets, removed };
}

//
// Les FICHES par entité de la section « Extraction » (lot F21, étape 20 de la
// migration) : ce que l'extraction fraîche propose pour UN perso, UN monstre ou
// UNE entité d'équipement — ce que montraient les pages de l'extractor de
// l'ancien panneau admin —, et le geste « Intégrer » qui l'écrit dans `data/generated/`
// et COMMITTE. S'y ajoutent « Intégrer un mode » (tous les monstres d'un mode
// de jeu) et la route des sprites bruts du jeu, que les icônes des monstres et
// des skills frais n'ont qu'ici.

/** Les cibles qui ont une fiche : le perso, le monstre, l'équipement par famille (pas les armures). */
export type SheetTarget = 'character' | 'monster' | GearTarget;
export const SHEET_TARGETS: readonly SheetTarget[] = [
  'character',
  'monster',
  'ee',
  'weapon',
  'amulet',
  'talisman',
  'set',
];
export const isSheetTarget = (id: string): id is SheetTarget =>
  (SHEET_TARGETS as readonly string[]).includes(id);

/** Un mode de jeu du `select` de « Intégrer un mode ». */
export interface ModeOption {
  value: string;
  label: string;
}

/**
 * Les modes où un monstre frais spawne : une option par slug (« Intégrer un
 * mode » en intègre UN), dans l'ordre et sous les titres des groupes du damage
 * calc du site (`gameModeGroups`, titrés par l'extraction fraîche) — un titre
 * que plusieurs slugs portent est suffixé du slug, un mode sans groupe ferme la
 * liste sous « Autres » (`modeOptionsOf`).
 */
async function modeOptions(
  fresh: Record<string, Monster>,
  deps: ExtractorDeps,
): Promise<ModeOption[]> {
  const enc = await deps.encounters();
  const seen = new Set<string>();
  for (const m of Object.values(fresh))
    for (const s of m.spawns ?? []) {
      const mode = enc.dungeons[s.dungeon]?.mode;
      if (mode) seen.add(mode);
    }
  return modeOptionsOf(gameModeGroups(enc.dungeons, DEFAULT_LANG, enc), [...seen]);
}
