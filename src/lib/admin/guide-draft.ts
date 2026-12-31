/**
 * MODÈLE NORMALISÉ des guides de boss de la FAMILLE éditable, et ses adaptateurs
 * PURS (aucun accès disque — le store lit/écrit, ici on ne fait que projeter).
 *
 * Une seule forme éditable (`GuideDraft`) pour des stockages DIVERGENTS, décrits
 * par un `CatSpec` par catégorie :
 *   - versionné (joint-challenge) vs plat (special-request, irregular…) ;
 *   - monstre porté par `config.group` (versionné) ou `meta.group` (plat) ;
 *   - équipes en `slots` (une équipe), `buckets` (par plage de stages) ou
 *     `named` (équipes nommées, titre `SectionTitle` + note multi-paragraphes).
 *
 * Le GUILD RAID (`raid`) est versionné mais n'entre pas dans cette forme : deux
 * phases, trois combats, quatre fichiers par version. Son brouillon voyage dans
 * `VersionDraft.raid`, et son format vit dans `guild-raid-draft.ts`.
 *
 * Les références (group, noms de persos) sont garanties par CONSTRUCTION côté
 * éditeur (sélecteurs sur la donnée réelle) et revérifiées au rendu (build).
 */
import type { LocalizedText } from '@contracts';
import { hasText } from './review-shape';
import type { SectionTitle } from '@/lib/data/guide-sections';
import type { VideoItem } from '@/components/ui/MultiVideoEmbed';
import type { SingularityVideoItem } from '@/components/guides/SingularityVideos';
import type { RaidVersionDraft } from './guild-raid-draft';

export type LText = LocalizedText & { en: string };

/* --- Spec de catégorie --- */

export type MonsterKind =
  'group-config' | 'group-meta' | 'dungeons-meta' | 'bossId-meta' | 'raid-config';
export type TeamKind = 'slots' | 'buckets' | 'named' | 'sections' | 'none';

export interface CatSpec {
  /** Versions datées (`versions/YYYY-MM/`) vs guide plat (fichiers à la racine). */
  versioned: boolean;
  /**
   * Stockage `content.json` mono-fichier (adventure, dimensional-singularity) —
   * `contentShape` en donne la forme. Exclusif de `versioned`.
   */
  contentFile?: boolean;
  contentShape?: 'story' | 'boss';
  /**
   * Guild raid : les versions portent `config` / `subA` / `subB` / `main` (les
   * trois combats dans `config.json`), éditées par `VersionDraft.raid` au
   * gabarit de `guild-raid-draft.ts` — les autres champs d'une version restent
   * vides. Implique `versioned`.
   */
  raid?: boolean;
  /** Où se lit/écrit « le monstre ». */
  monster: MonsterKind;
  /**
   * Modes de donjon dont les combats sont ÉLIGIBLES pour cette catégorie
   * (`DungeonRef.mode`) — le sélecteur ne propose que ceux-là.
   *
   * Une catégorie de guide ne décrit qu'un mode de jeu : un joint challenge ne
   * peut pas désigner un guild raid. Sans cette restriction, le sélecteur
   * offrait les 69 combats du jeu là où 5 sont valides, homonymes compris — on
   * ne choisissait plus, on cherchait. Un `group` hors mode ne casse pas le
   * rendu (il existe), il fait juste un guide qui parle d'autre chose : c'est
   * une garde d'ERGONOMIE, et `guide-specs.test.ts` la tient à jour en la
   * confrontant à ce que les guides utilisent réellement.
   */
  groupModes?: readonly string[];
  /**
   * Pendant de `groupModes` pour `monster: 'dungeons-meta'` : les modes
   * (`DungeonRef.mode`) des DONJONS que le sélecteur propose. Sans lui, il
   * offrait les 2 428 donjons peuplés du jeu (tours, Monad, histoire courante…)
   * à des guides qui n'en désignent que d'un mode ou trois. Même garde
   * d'ergonomie, même confrontation au contenu dans `guide-specs.test.ts`.
   */
  dungeonModes?: readonly string[];
  /** Forme des équipes. */
  teams: TeamKind;
  /** Persos recommandés EN SECTIONS titrées (dimensional-singularity). */
  recoSections?: boolean;
  videos: boolean;
  /**
   * Restreint l'onglet Vidéos aux guides dont le slug répond à ce motif (source
   * d'une RegExp : la spec part en JSON vers quick). adventure : les guides Very
   * Hard seulement (`s1vh-*`), pas les stages Normal/Hard — `guide-specs.test.ts`
   * confronte le motif aux donjons Very Hard des guides.
   */
  videosSlug?: string;
  /**
   * Vidéos rangées par combinaison boss × EX Buff (`ex` d'une vidéo, la cible
   * du buff — dimensional-singularity, cf. `SingularityVideos`).
   */
  exVideos?: boolean;
  /** Paragraphes libres (`config.notes` versionné, ou `note` unique adventure). */
  notes: boolean;
  /** Sections de conseils titrées. */
  tipTitles: boolean;
  /** L'intro est-elle obligatoire (le rendu jette sinon) ? */
  introRequired: boolean;
}

export const GUIDE_SPECS: Record<string, CatSpec> = {
  'joint-challenge': {
    versioned: true,
    monster: 'group-config',
    groupModes: ['event_boss'],
    teams: 'slots',
    videos: true,
    notes: true,
    tipTitles: true,
    introRequired: true,
  },
  // Même renderer que joint-challenge (VersionedBossGuide) mais le World Boss
  // DÉCOUPE tout par phase : conseils, persos ET équipes en SECTIONS titrées.
  'world-boss': {
    versioned: true,
    monster: 'group-config',
    groupModes: ['world_boss'],
    teams: 'sections',
    recoSections: true,
    videos: true,
    notes: true,
    tipTitles: true,
    introRequired: true,
  },
  // Deux phases, trois combats par version : sa forme propre (`raid`), au
  // gabarit de Dignity 2026-08 — les versions à l'ancien format se lisent.
  'guild-raid': {
    versioned: true,
    raid: true,
    monster: 'raid-config',
    groupModes: ['guild_raid_sub_boss', 'guild_raid_main_boss'],
    teams: 'none',
    videos: false,
    notes: false,
    tipTitles: false,
    introRequired: true,
  },
  'special-request': {
    versioned: false,
    monster: 'group-meta',
    groupModes: ['raid_1', 'raid_2'],
    teams: 'buckets',
    videos: true,
    notes: false,
    tipTitles: false,
    introRequired: true,
  },
  'irregular-extermination': {
    versioned: false,
    monster: 'group-meta',
    groupModes: ['irregular_chase'],
    teams: 'named',
    videos: true,
    notes: false,
    tipTitles: false,
    introRequired: false,
  },
  'adventure-license': {
    versioned: false,
    monster: 'group-meta',
    groupModes: ['adventure_challenge', 'adventure_mission'],
    teams: 'named',
    videos: true,
    notes: false,
    tipTitles: false,
    introRequired: false,
  },
  adventure: {
    versioned: false,
    contentFile: true,
    contentShape: 'story',
    monster: 'dungeons-meta',
    // Les stages d'histoire des guides : Origin Story (S1-S4), trois difficultés.
    dungeonModes: ['origin', 'origin_hard', 'origin_very_hard'],
    teams: 'none',
    videos: true, // `content.videos` — Very Hard seulement (`videosSlug`)
    videosSlug: '^s\\d+vh-',
    notes: true, // `content.note` — une note unique « à savoir avant le combat »
    tipTitles: false,
    introRequired: true,
  },
  // Un guide par boss du Chaos Rift (Depths compris : mêmes donjons) : même
  // fichier et même rendu que les stages d'histoire (StoryBossGuide, `dungeons`
  // du meta = le donjon 760001xx du boss).
  'chaos-rift': {
    versioned: false,
    contentFile: true,
    contentShape: 'story',
    monster: 'dungeons-meta',
    dungeonModes: ['chaos_rift'],
    teams: 'sections', // dans `content.json`, clé `teams`
    videos: true,
    notes: true,
    tipTitles: false,
    introRequired: true,
  },
  'dimensional-singularity': {
    versioned: false,
    contentFile: true,
    contentShape: 'boss',
    monster: 'bossId-meta',
    teams: 'none', // les « équipes » de dim = persos recommandés EN SECTIONS
    recoSections: true,
    videos: true,
    exVideos: true,
    notes: false,
    tipTitles: true,
    introRequired: true,
  },
};

export const guideSpec = (category: string): CatSpec | undefined => GUIDE_SPECS[category];

/* --- Modèle éditable --- */

export interface RecoGroupDraft {
  characters: string[];
  reason?: LText;
}

export interface TipSectionDraft {
  title?: LText;
  /** Titre non libre (preset/perso/élément/effet) préservé tel quel (dim). */
  rawTitle?: SectionTitle;
  tips: LText[];
}

/** Une section de persos recommandés titrée (dimensional-singularity). */
export interface RecoSectionDraft {
  title?: LText;
  rawTitle?: SectionTitle;
  groups: RecoGroupDraft[];
}

/**
 * Une équipe, superset des trois formes : `slots` (joint), plage de stages
 * (`buckets`), titre + note multi-paragraphes (`named`).
 */
export interface TeamDraft {
  /** `buckets` : plage de stages couverte [premier, dernier]. */
  stages?: [number, number];
  /** `named` : titre non libre (preset/perso/élément/effet) préservé tel quel. */
  rawTitle?: SectionTitle;
  /** `named` : titre libre éditable (prime sur `rawTitle` s'il est renseigné). */
  title?: LText;
  slots: string[][];
  /** Note simple (joint, special-request). */
  note?: LText;
  /** Note multi-paragraphes (`named`). */
  notes?: LText[];
}

export interface VersionDraft {
  /** Clé `versions/YYYY-MM` ; `''` pour un guide plat (version unique implicite). */
  key: string;
  labelOverride?: LocalizedText;
  /**
   * Version cachée (`version.json { hidden: true }`) : hors du sélecteur du
   * site, joignable par `#version=`. Absent = visible — le store retire alors
   * la clé du `version.json` (le `label` y reste).
   */
  hidden?: boolean;
  /** Le combat désigné : `group` (group-*), ids de donjons ou id de boss. */
  group?: string;
  /**
   * ÉTATS FIGÉS choisis pour cette version (clés d'archive `<id>@<n>`).
   *
   * TROIS états, et la distinction porte tout le mécanisme :
   *   `undefined` — l'écran ne parle pas d'épinglage (guide non versionné, ou
   *                 client d'avant ce champ) : l'écriture ne touche À RIEN et le
   *                 pin présent sur le disque est reporté tel quel ;
   *   `[]`        — l'écran dit « tout en live » : le pin est EFFACÉ ;
   *   `[…]`       — la liste choisie, écrite telle quelle.
   *
   * Sans le premier état, une sauvegarde venue d'un écran qui ignore le champ
   * effacerait l'épinglage en silence (le bug du 12/08) ; sans le deuxième, on
   * ne pourrait plus jamais dépingler depuis l'admin.
   */
  pinned?: string[];
  dungeons?: string[];
  bossId?: string;
  tipSections: TipSectionDraft[];
  notes: LText[];
  recommended: RecoGroupDraft[];
  /** Persos recommandés EN SECTIONS titrées (dimensional-singularity). */
  recoSections: RecoSectionDraft[];
  teams: TeamDraft[];
  /** `ex` : la cible de l'EX Buff d'une vidéo (`spec.exVideos` seulement), préservée telle quelle. */
  videos: SingularityVideoItem[];
  /**
   * Guild raid : la version entière — au gabarit (éditable) ou à l'ancien
   * format (ses écarts et ses fichiers, en lecture). Les champs ci-dessus
   * restent vides.
   */
  raid?: RaidVersionDraft;
}

export interface GuideDraft {
  intro: LText;
  versions: VersionDraft[];
}

/* --- Formes brutes des fichiers (ce que lit/écrit le rendu) --- */

interface TipsSectionRaw {
  title?: LText;
  tips: LText[];
}
export interface RawConfig {
  group?: string;
  notes?: LText[];
  videos?: VideoItem[];
  /**
   * ÉPINGLAGE de la version (clés d'archive `<id>@<n>`). HORS du modèle
   * d'édition à dessein : il est posé par « Versionner », l'éditeur ne l'affiche
   * pas et ne le renvoie jamais. Déclaré ici parce que le store doit le
   * PRÉSERVER en réécrivant le fichier (cf. `withKeptPin`).
   */
  pinned?: string[];
}
export interface RawTips {
  tactical?: LText[];
  sections?: TipsSectionRaw[];
}
interface RecommendedGroupRaw {
  characters: string[];
  reason?: LText;
}
interface RecommendedSectionRaw {
  title?: LText;
  groups: RecommendedGroupRaw[];
}
export type RawRecommended = RecommendedGroupRaw[] | { sections: RecommendedSectionRaw[] };

interface SlotsTeamRaw {
  slots?: string[][];
  note?: LText;
  sections?: { title?: LText; slots: string[][]; note?: LText }[];
}
interface BucketTeamRaw {
  buckets: { stages: [number, number]; slots: string[][]; note?: LText }[];
}
type NamedTeamRaw = { title?: SectionTitle; slots: string[][]; note?: LText[] }[];
/** `teams.json` — forme selon la catégorie. */
export type RawTeams = SlotsTeamRaw | BucketTeamRaw | NamedTeamRaw;

/* --- Helpers partagés --- */

export { hasText } from './review-shape';

const clean = <T extends LText>(list: T[]): T[] => list.filter(hasText);
const cleanNames = (names: string[]): string[] => names.map((n) => n.trim()).filter(Boolean);

const readTipSections = (raw: RawTips | undefined): TipSectionDraft[] => {
  if (raw && 'sections' in raw && raw.sections)
    return raw.sections.map((s) => ({ ...(s.title ? { title: s.title } : {}), tips: s.tips }));
  if (raw?.tactical?.length) return [{ tips: raw.tactical }];
  return [];
};

const readRecommended = (raw: RawRecommended | undefined): RecoGroupDraft[] =>
  raw === undefined ? [] : Array.isArray(raw) ? raw : raw.sections.flatMap((s) => s.groups);

const writeTipsFile = (sections: TipSectionDraft[]): RawTips | null => {
  const kept = sections
    .map((s) => ({ ...(hasText(s.title) ? { title: s.title! } : {}), tips: clean(s.tips) }))
    .filter((s) => s.tips.length);
  if (kept.length === 0) return null;
  if (kept.length === 1 && !kept[0].title) return { tactical: kept[0].tips };
  return { sections: kept };
};

const writeRecommended = (reco: RecoGroupDraft[]): RecommendedGroupRaw[] | null => {
  const kept = reco
    .map((g) => ({
      characters: cleanNames(g.characters),
      ...(g.reason ? { reason: g.reason } : {}),
    }))
    // Un groupe VIDE est une ligne ouverte puis abandonnée dans l'éditeur, et
    // n'a rien à faire dans le fichier — SAUF s'il porte un texte : le slot
    // libre (« Pick 3. Any 6★ Ranger/Vanguard works… » sur urd-dark) est un
    // groupe sans personnage dont la consigne EST le contenu. Le filtre nu
    // l'effaçait, avec ses six traductions, à la première sauvegarde du guide
    // depuis l'admin — en silence, l'éditeur ne l'affichant pas davantage.
    .filter((g) => g.characters.length || hasText(g.reason));
  return kept.length ? kept : null;
};

/** `recommended.json` en SECTIONS titrées (world-boss : par phase). */
const readRecoSections = (raw: RawRecommended | undefined): RecoSectionDraft[] => {
  if (raw === undefined) return [];
  if (Array.isArray(raw)) return raw.length ? [{ groups: raw }] : [];
  return raw.sections.map((s) => ({ ...(s.title ? { title: s.title } : {}), groups: s.groups }));
};

const writeRecoSections = (sections: RecoSectionDraft[]): RawRecommended | null => {
  const kept = sections
    .map((s) => ({
      ...(hasText(s.title) ? { title: s.title! } : {}),
      groups: writeRecommended(s.groups) ?? [],
    }))
    .filter((s) => s.groups.length);
  if (!kept.length) return null;
  // Une seule section sans titre → forme courte (tableau), sinon sections.
  if (kept.length === 1 && !kept[0].title) return kept[0].groups;
  return { sections: kept };
};

/* --- Équipes : lecture/écriture par forme --- */

const readTeams = (kind: TeamKind, raw: RawTeams | undefined): TeamDraft[] => {
  if (!raw) return [];
  if (kind === 'buckets') {
    return (raw as BucketTeamRaw).buckets.map((b) => ({
      stages: b.stages,
      slots: b.slots,
      ...(b.note ? { note: b.note } : {}),
    }));
  }
  if (kind === 'named') {
    return (raw as NamedTeamRaw).map((t) => ({
      ...(t.title && 'title' in t.title
        ? { title: t.title.title }
        : t.title
          ? { rawTitle: t.title }
          : {}),
      slots: t.slots,
      ...(t.note?.length ? { notes: t.note } : {}),
    }));
  }
  if (kind === 'sections') {
    // Équipes titrées (world-boss : Phase 1/Phase 2…). Forme courte tolérée.
    const r = raw as SlotsTeamRaw;
    if (r.sections)
      return r.sections.map((s) => ({
        ...(s.title ? { title: s.title } : {}),
        slots: s.slots,
        ...(s.note ? { note: s.note } : {}),
      }));
    return r.slots ? [{ slots: r.slots, ...(r.note ? { note: r.note } : {}) }] : [];
  }
  // slots (joint) : une équipe (forme courte ou 1re section).
  const r = raw as SlotsTeamRaw;
  const s = r.sections?.[0];
  if (s) return [{ slots: s.slots, ...(s.note ? { note: s.note } : {}) }];
  return r.slots ? [{ slots: r.slots, ...(r.note ? { note: r.note } : {}) }] : [];
};

/** Écrit `teams.json` selon la forme ; `null` = pas de fichier. */
const writeTeams = (kind: TeamKind, teams: TeamDraft[]): RawTeams | null => {
  const kept = teams
    .map((t) => ({ ...t, slots: t.slots.map(cleanNames).filter((s) => s.length) }))
    .filter((t) => t.slots.length);
  if (!kept.length) return null;
  if (kind === 'buckets') {
    return {
      buckets: kept.map((t) => ({
        stages: t.stages ?? [1, 1],
        slots: t.slots,
        ...(hasText(t.note) ? { note: t.note! } : {}),
      })),
    };
  }
  if (kind === 'named') {
    return kept.map((t) => ({
      ...(hasText(t.title)
        ? { title: { title: t.title! } as SectionTitle }
        : t.rawTitle
          ? { title: t.rawTitle }
          : {}),
      slots: t.slots,
      ...(t.notes && clean(t.notes).length ? { note: clean(t.notes) } : {}),
    }));
  }
  if (kind === 'sections') {
    // Une seule équipe sans titre → forme courte, sinon sections titrées.
    if (kept.length === 1 && !hasText(kept[0].title)) {
      const t = kept[0];
      return { slots: t.slots, ...(hasText(t.note) ? { note: t.note! } : {}) };
    }
    return {
      sections: kept.map((t) => ({
        ...(hasText(t.title) ? { title: t.title! } : {}),
        slots: t.slots,
        ...(hasText(t.note) ? { note: t.note! } : {}),
      })),
    };
  }
  const t = kept[0];
  return { slots: t.slots, ...(hasText(t.note) ? { note: t.note! } : {}) };
};

/* --- Adaptateur VERSIONNÉ (joint-challenge) --- */

export interface RawVersionFiles {
  config?: RawConfig;
  tips?: RawTips;
  recommended?: RawRecommended;
  teams?: RawTeams;
}

export function toVersionDraft(
  spec: CatSpec,
  key: string,
  files: RawVersionFiles,
  labelOverride?: LocalizedText,
  hidden?: boolean,
): VersionDraft {
  return {
    key,
    ...(labelOverride ? { labelOverride } : {}),
    ...(hidden ? { hidden: true } : {}),
    ...(files.config?.group ? { group: files.config.group } : {}),
    // Seules les catégories VERSIONNÉES portent un épinglage ; ailleurs le champ
    // reste `undefined`, donc l'écriture n'y touchera pas (cf. `VersionDraft`).
    ...(spec.versioned ? { pinned: files.config?.pinned ?? [] } : {}),
    tipSections: readTipSections(files.tips),
    notes: files.config?.notes ?? [],
    recommended: spec.recoSections ? [] : readRecommended(files.recommended),
    recoSections: spec.recoSections ? readRecoSections(files.recommended) : [],
    teams: readTeams(spec.teams, files.teams),
    videos: files.config?.videos ?? [],
  };
}

export interface VersionFilePayload {
  'config.json': RawConfig | null;
  'tips.json': RawTips | null;
  'recommended.json': RawRecommended | null;
  'teams.json': RawTeams | null;
}

export function fromVersionDraft(spec: CatSpec, v: VersionDraft): VersionFilePayload {
  const notes = clean(v.notes);
  const config: RawConfig = {
    ...(v.group ? { group: v.group } : {}),
    // `undefined` ⇒ absent du payload, et le store reportera le pin du disque.
    // `[]` ⇒ absent AUSSI, mais c'est un effacement VOULU : le store le
    // distingue en regardant le brouillon, pas le payload (cf. `withKeptPin`).
    ...(v.pinned?.length ? { pinned: [...v.pinned].sort() } : {}),
    ...(notes.length ? { notes } : {}),
    ...(v.videos.length ? { videos: v.videos } : {}),
  };
  return {
    'config.json': Object.keys(config).length ? config : null,
    'tips.json': writeTipsFile(v.tipSections),
    'recommended.json': spec.recoSections
      ? writeRecoSections(v.recoSections)
      : writeRecommended(v.recommended),
    'teams.json': writeTeams(spec.teams, v.teams),
  };
}

/* --- Adaptateur PLAT (special-request, irregular, adventure-license) --- */

export interface FlatFiles {
  strings?: { intro?: LText };
  tips?: RawTips;
  recommended?: RawRecommended;
  teams?: RawTeams;
  videos?: VideoItem[];
}

/** Fichiers d'un guide plat (`null` = supprimer). `strings`/`videos` gérés à part. */
export interface FlatFilePayload {
  'strings.json': { intro: LText } | null;
  'tips.json': RawTips | null;
  'recommended.json': RawRecommended | null;
  'teams.json': RawTeams | null;
  'videos.json': VideoItem[] | null;
}

/** Projette un guide PLAT dans le modèle (une version unique, `key: ''`). */
export function toFlatDraft(
  spec: CatSpec,
  group: string | undefined,
  files: FlatFiles,
): GuideDraft {
  return {
    intro: files.strings?.intro ?? { en: '' },
    versions: [
      {
        key: '',
        ...(group ? { group } : {}),
        tipSections: readTipSections(files.tips),
        notes: [],
        recommended: readRecommended(files.recommended),
        recoSections: [],
        teams: readTeams(spec.teams, files.teams),
        videos: files.videos ?? [],
      },
    ],
  };
}

export function fromFlatDraft(spec: CatSpec, draft: GuideDraft): FlatFilePayload {
  const v = draft.versions[0];
  return {
    'strings.json': hasText(draft.intro) ? { intro: draft.intro } : null,
    'tips.json': writeTipsFile(v.tipSections),
    'recommended.json': writeRecommended(v.recommended),
    'teams.json': writeTeams(spec.teams, v.teams),
    'videos.json': v.videos.length ? v.videos : null,
  };
}

/* --- Adaptateur CONTENT.JSON (adventure = story, dim-singularity = boss) --- */

const readSectionTitle = (st?: SectionTitle): { title?: LText; rawTitle?: SectionTitle } =>
  st && 'title' in st ? { title: st.title } : st ? { rawTitle: st } : {};

/** Titre à écrire : libre s'il est saisi, sinon le titre préservé, sinon un repli. */
const writeSectionTitle = (
  title: LText | undefined,
  rawTitle: SectionTitle | undefined,
  fallback: SectionTitle,
): SectionTitle => (hasText(title) ? { title: title! } : (rawTitle ?? fallback));

const TIPS_TITLE_FALLBACK: SectionTitle = { preset: 'tactical' };
const TEAM_TITLE_FALLBACK: SectionTitle = { preset: 'general' };

interface StoryContent {
  intro: LText;
  note?: LText | LText[];
  tips?: LText[];
  recommended?: RecommendedGroupRaw[];
  /** Équipes en sections titrées, comme `teams.json` d'un World Boss (chaos-rift). */
  teams?: RawTeams;
  videos?: VideoItem[];
}
type DimTipsSection = SectionTitle & { items: LText[] };
type DimTeamSection = SectionTitle & { groups: RecommendedGroupRaw[] };
interface DimContent {
  intro: LText;
  tips?: DimTipsSection[];
  teams?: DimTeamSection[];
  videos?: SingularityVideoItem[];
}
export type RawContent = StoryContent | DimContent;

/** Le monstre d'un guide `content.json` (dans `meta.json`). */
export interface ContentMonster {
  dungeons?: string[];
  bossId?: string;
}

const emptyVersion = (extra: Partial<VersionDraft>): VersionDraft => ({
  key: '',
  tipSections: [],
  notes: [],
  recommended: [],
  recoSections: [],
  teams: [],
  videos: [],
  ...extra,
});

export function toContentDraft(
  spec: CatSpec,
  monster: ContentMonster,
  content: RawContent | undefined,
): GuideDraft {
  if (spec.contentShape === 'boss') {
    const c = (content ?? { intro: { en: '' } }) as DimContent;
    return {
      intro: c.intro ?? { en: '' },
      versions: [
        emptyVersion({
          ...(monster.bossId ? { bossId: monster.bossId } : {}),
          tipSections: (c.tips ?? []).map((s) => ({ ...readSectionTitle(s), tips: s.items })),
          recoSections: (c.teams ?? []).map((s) => ({ ...readSectionTitle(s), groups: s.groups })),
          videos: c.videos ?? [],
        }),
      ],
    };
  }
  const c = (content ?? { intro: { en: '' } }) as StoryContent;
  return {
    intro: c.intro ?? { en: '' },
    versions: [
      emptyVersion({
        ...(monster.dungeons?.length ? { dungeons: monster.dungeons } : {}),
        tipSections: c.tips?.length ? [{ tips: c.tips }] : [],
        notes: c.note ? (Array.isArray(c.note) ? c.note : [c.note]) : [],
        recommended: c.recommended ?? [],
        teams: readTeams(spec.teams, c.teams),
        videos: c.videos ?? [],
      }),
    ],
  };
}

/**
 * Dans `content.json`, une équipe seule et sans titre reste sous `sections`, la forme
 * convenue avec le site ; la forme courte n'est gardée que si le fichier l'a déjà.
 */
const asSections = (teams: RawTeams | null, before: RawTeams | undefined): RawTeams | null =>
  teams && 'slots' in teams && !(before && 'slots' in before)
    ? { sections: [teams as { slots: string[][]; note?: LText }] }
    : teams;

/**
 * `disk` : le fichier en place. Un guide dont l'écran n'édite pas les équipes
 * (`teams: 'none'`) garde celles qui y sont écrites à la main.
 */
export function fromContentDraft(spec: CatSpec, draft: GuideDraft, disk?: RawContent): RawContent {
  const v = draft.versions[0];
  if (spec.contentShape === 'boss') {
    const tips = v.tipSections
      .map((s) => ({
        ...writeSectionTitle(s.title, s.rawTitle, TIPS_TITLE_FALLBACK),
        items: clean(s.tips),
      }))
      .filter((s) => s.items.length) as DimTipsSection[];
    const teams = v.recoSections
      .map((s) => ({
        ...writeSectionTitle(s.title, s.rawTitle, TEAM_TITLE_FALLBACK),
        groups: writeRecommended(s.groups) ?? [],
      }))
      .filter((s) => s.groups.length) as DimTeamSection[];
    const out: DimContent = {
      intro: draft.intro,
      ...(tips.length ? { tips } : {}),
      ...(teams.length ? { teams } : {}),
      ...(v.videos.length ? { videos: v.videos } : {}),
    };
    return out;
  }
  const tips = clean(v.tipSections.flatMap((s) => s.tips));
  const notes = clean(v.notes);
  const recommended = writeRecommended(v.recommended);
  const before = (disk as StoryContent | undefined)?.teams;
  const teams =
    spec.teams === 'none' ? before : asSections(writeTeams(spec.teams, v.teams), before);
  const out: StoryContent = {
    intro: draft.intro,
    // Une seule note reste au format simple (diff minimal), plusieurs → tableau.
    ...(notes.length ? { note: notes.length === 1 ? notes[0] : notes } : {}),
    ...(tips.length ? { tips } : {}),
    ...(recommended ? { recommended } : {}),
    ...(teams ? { teams } : {}),
    ...(v.videos.length ? { videos: v.videos } : {}),
  };
  return out;
}
