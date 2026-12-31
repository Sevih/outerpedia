/**
 * Écriture des GUIDES de la famille éditable — réservée à l'ADMIN local (dev-only).
 *
 * Un guide n'est pas un JSON curé centralisé mais un ARBRE de petits fichiers.
 * Deux stockages, choisis par le `CatSpec` de la catégorie :
 *   - VERSIONNÉ (joint-challenge) : `strings.json` + `versions/YYYY-MM/*.json` ;
 *   - PLAT (special-request, irregular…) : `strings/tips/recommended/teams/videos.json`
 *     à la racine, et « le monstre » dans `meta.json` (`meta.group`).
 * Le store réécrit au format canonique (`writeJson` → diffs stables) et sait
 * créer une nouvelle version en dupliquant une version existante.
 *
 * GUILD RAID (`spec.raid`, lot F33) : versionné, quatre fichiers par version
 * (`config`, `subA`, `subB`, `main`). Seule une version AU GABARIT
 * (`guild-raid-draft.ts`) s'écrit ; une version à l'ancien format n'est jamais
 * réécrite, et un fichier dont le contenu ne change pas n'est pas touché.
 *
 * Validité des références : garantie par CONSTRUCTION côté éditeur (sélecteurs
 * sur la donnée réelle) ; le build la revérifie au rendu.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { LocalizedText } from '@contracts';
import { readCuratedJson, writeJson } from '@datagen/lib/json';
import { getGuide, readGuideFile, readGuideVersionFile } from '@/lib/data/guides';
import {
  fromContentDraft,
  fromFlatDraft,
  fromVersionDraft,
  guideSpec,
  toContentDraft,
  toFlatDraft,
  toVersionDraft,
  type GuideDraft,
  type RawConfig,
  type RawContent,
  type RawRecommended,
  type RawTeams,
  type RawTips,
} from '@/lib/admin/guide-draft';
import {
  RAID_FILES,
  fromRaidDraft,
  isRaidLegacy,
  isRaidTemplate,
  readRaidVersion,
  type RaidRawFiles,
} from '@/lib/admin/guild-raid-draft';
import type { VideoItem } from '@/components/ui/MultiVideoEmbed';

const CONTENTS_DIR = resolve(process.cwd(), 'src/app/[lang]/guides/_contents');
const VERSION_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const VERSION_FILES = ['config.json', 'tips.json', 'recommended.json', 'teams.json'] as const;

/**
 * Dossier d'un guide, CONFINÉ sous `CONTENTS_DIR` — `null` si le couple
 * catégorie/slug s'en échappe.
 *
 * `resolve()` normalise les `..` : un `slug` forgé (jamais validé, il vient de
 * l'URL) désignait donc n'importe quel dossier du disque, où l'on se serait fait
 * écrire un `strings.json`. La `category`, elle, est déjà en liste blanche
 * (`guideSpec`). Confinement rendu STRUCTUREL — impossible d'oublier la garde à
 * un futur appel, puisqu'il faut traiter le `null`. Même idiome que la route
 * d'images (`src/app/images/[...path]/route.dev.ts`).
 */
const guideDir = (category: string, slug: string): string | null => {
  const full = resolve(CONTENTS_DIR, category, slug);
  return full.startsWith(CONTENTS_DIR + sep) ? full : null;
};

/** Erreur commune d'un chemin de guide hors périmètre. */
const outsideError = (category: string, slug: string): string[] => [
  `Invalid guide path : ${category}/${slug}`,
];

interface GuideStrings {
  intro?: { en: string } & Record<string, string>;
}

/** Écrit un fichier JSON, ou le SUPPRIME si `data` est `null`. */
async function writeOrRemove(path: string, data: unknown): Promise<void> {
  if (data === null) rmSync(path, { force: true });
  else await writeJson(path, data);
}

/** Lit un guide (versionné ou plat) dans le modèle plat éditable. */
export function loadGuideDraft(category: string, slug: string): GuideDraft {
  const guide = getGuide(category, slug);
  if (!guide) throw new Error(`Unknown guide : ${category}/${slug}`);
  const spec = guideSpec(category);
  if (!spec) throw new Error(`Non-editable category : ${category}`);

  if (spec.raid) {
    // Guild raid : chaque version lue en entier — au gabarit, son brouillon ;
    // sinon ses écarts et ses fichiers, en lecture. L'épinglage voyage comme
    // pour les autres versionnés (`pinned`, cf. `VersionDraft`).
    const strings = readGuideFile<GuideStrings>(guide, 'strings.json');
    const versions = guide.versions.map((v) => {
      const files: RaidRawFiles = {
        config: readGuideVersionFile<unknown>(guide, v.key, 'config.json'),
        subA: readGuideVersionFile<unknown>(guide, v.key, 'subA.json'),
        subB: readGuideVersionFile<unknown>(guide, v.key, 'subB.json'),
        main: readGuideVersionFile<unknown>(guide, v.key, 'main.json'),
      };
      const pinned = (files.config as { pinned?: unknown } | undefined)?.pinned;
      return {
        ...toVersionDraft(spec, v.key, {}, v.label, v.hidden),
        pinned: Array.isArray(pinned) ? (pinned as string[]) : [],
        raid: readRaidVersion(files),
      };
    });
    return { intro: strings?.intro ?? { en: '' }, versions };
  }

  if (spec.versioned) {
    const strings = readGuideFile<GuideStrings>(guide, 'strings.json');
    const versions = guide.versions.map((v) =>
      toVersionDraft(
        spec,
        v.key,
        {
          config: readGuideVersionFile<RawConfig>(guide, v.key, 'config.json'),
          tips: readGuideVersionFile<RawTips>(guide, v.key, 'tips.json'),
          recommended: readGuideVersionFile<RawRecommended>(guide, v.key, 'recommended.json'),
          teams: readGuideVersionFile<RawTeams>(guide, v.key, 'teams.json'),
        },
        v.label,
        v.hidden,
      ),
    );
    return { intro: strings?.intro ?? { en: '' }, versions };
  }

  if (spec.contentFile) {
    // content.json mono-fichier ; « le monstre » vient de meta (dungeons/bossId).
    return toContentDraft(
      spec,
      { dungeons: guide.dungeons, bossId: guide.bossId },
      readGuideFile<RawContent>(guide, 'content.json'),
    );
  }

  // Guide plat : « le monstre » vient de meta (`group`) ; contenu à la racine.
  return toFlatDraft(spec, guide.group, {
    strings: readGuideFile<GuideStrings>(guide, 'strings.json'),
    tips: readGuideFile<RawTips>(guide, 'tips.json'),
    recommended: readGuideFile<RawRecommended>(guide, 'recommended.json'),
    teams: readGuideFile<RawTeams>(guide, 'teams.json'),
    videos: readGuideFile<VideoItem[]>(guide, 'videos.json'),
  });
}

/** Champs de `meta.json` que l'admin et quick savent fusionner. */
export type GuideMetaKey =
  'group' | 'bossId' | 'dungeons' | 'monsters' | 'title' | 'description' | 'hidden' | 'updating';

/**
 * Ce qu'une fusion de `meta.json` peut poser : le combat (`group`, `bossId`,
 * `dungeons`, `monsters` — l'admin et le ré-épinglage) et, depuis quick (lot
 * F18), le titre et la description dans les six langues, `hidden` et
 * `updating` (B66). Une valeur VIDE (`undefined`, `[]`, `''`, `false`)
 * supprime la clé : `hidden` et `updating` ne sont jamais écrits à `false`, et
 * un guide sans `group` n'en porte pas.
 * Les clés sont celles de `META_KEYS` (`src/lib/data/guides.ts`) : une clé
 * inconnue casserait le build au scan, le type l'interdit ici.
 */
export interface GuideMetaPatch {
  group?: string;
  bossId?: string;
  dungeons?: string[];
  monsters?: string[];
  title?: LocalizedText & { en: string };
  description?: LocalizedText & { en: string };
  hidden?: boolean;
  updating?: boolean;
}

/** Une valeur de patch qui veut dire « retire la clé ». */
const emptyMetaValue = (value: unknown): boolean =>
  value === undefined ||
  value === false ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/**
 * Fusionne PLUSIEURS champs dans `meta.json` en UNE écriture (préserve tout le
 * reste ; une valeur vide supprime la clé). Rend `false` si le guide est
 * introuvable ou hors périmètre — ou si un titre ou une description n'a pas
 * d'anglais : le scan refuse un `meta.json` sans `{ en }`, on n'écrit pas ce
 * qui casserait le build.
 *
 * Le multi-champs n'est pas un confort : `meta.json` est relu à chaque appel via
 * un cache mtime, donc deux patchs successifs sur le MÊME fichier peuvent partir
 * du même état et le second écraserait le premier. Le cas existe pour de vrai —
 * `adventure/S1-8-5` porte le même monstre dans `bossId` ET dans `monsters`, et
 * le ré-épinglage touche les deux (cf. `applyRepin`).
 */
export async function patchGuideMetaFields(
  category: string,
  slug: string,
  fields: GuideMetaPatch,
): Promise<boolean> {
  const guide = getGuide(category, slug);
  if (!guide) return false;
  const dir = guideDir(category, slug);
  if (!dir) return false; // hors périmètre (le guide existe pourtant : `getGuide` a répondu)
  for (const key of ['title', 'description'] as const) {
    const text = fields[key];
    if (text !== undefined && !text.en?.trim()) return false;
  }
  const meta = (readGuideFile<Record<string, unknown>>(guide, 'meta.json') ?? {}) as Record<
    string,
    unknown
  >;
  for (const [key, value] of Object.entries(fields)) {
    if (emptyMetaValue(value)) delete meta[key];
    else meta[key] = value;
  }
  await writeJson(resolve(dir, 'meta.json'), meta);
  return true;
}

/**
 * Ajoute une clé d'archive au `pinned` du `config.json` d'UNE version (idempotent).
 * Rend `false` si le guide, la version ou le fichier est introuvable.
 *
 * C'est le seul endroit où le pin d'un guide VERSIONNÉ peut vivre : le guide
 * désigne un COMBAT, pas un monstre, donc il n'a aucun id à réécrire chez lui —
 * et seul le `config.json` d'une version peut différer d'une version à l'autre.
 */
export async function addVersionPin(
  category: string,
  slug: string,
  versionKey: string,
  archiveKey: string,
): Promise<boolean> {
  const guide = getGuide(category, slug);
  if (!guide) return false;
  const dir = guideDir(category, slug);
  if (!dir || !VERSION_KEY_RE.test(versionKey)) return false;
  const cfg = readGuideVersionFile<Record<string, unknown>>(guide, versionKey, 'config.json');
  if (!cfg) return false; // une version sans config n'a pas de combat à épingler
  const pinned = Array.isArray(cfg.pinned) ? (cfg.pinned as string[]) : [];
  // Idempotent, et le monstre ne peut être épinglé qu'à UN état par version :
  // re-versionner remplace le pin précédent plutôt que d'en empiler deux, ce que
  // `pinResolver` trancherait en silence (premier gagnant).
  const live = archiveKey.split('@')[0];
  const next = [...pinned.filter((k) => k.split('@')[0] !== live), archiveKey].sort();
  await writeJson(resolve(dir, 'versions', versionKey, 'config.json'), { ...cfg, pinned: next });
  return true;
}

/**
 * Reporte le `pinned` DÉJÀ SUR LE DISQUE dans un `config.json` reconstruit.
 * N'est appelé que pour un brouillon qui ne parle PAS d'épinglage (cf. l'appel).
 *
 * Lu au chemin plutôt que par `readGuideVersionFile` : ce dernier passe par le
 * cache de `listGuides`, et une sauvegarde qui vient d'écrire dans le même
 * dossier pourrait s'y voir rendre l'état d'avant. Ici on veut le disque, à
 * l'instant.
 *
 * Un `config.json` que le brouillon voulait SUPPRIMER (payload `null`) est
 * conservé s'il porte un pin — supprimer le fichier emporterait l'épinglage.
 */
function withKeptPin(vdir: string, config: RawConfig | null): RawConfig | null {
  const path = resolve(vdir, 'config.json');
  // Illisible : lève, plutôt que d'écraser un fichier dont on ignore ce qu'il porte.
  const pinned = readCuratedJson<{ pinned?: unknown }>(path)?.pinned;
  if (!Array.isArray(pinned) || !pinned.length) return config;
  return { ...(config ?? {}), pinned: pinned as string[] };
}

/** Fusionne un champ dans `meta.json` (préserve tout le reste ; vide supprime). */
async function patchGuideMeta(
  category: string,
  slug: string,
  patch: GuideMetaPatch,
): Promise<void> {
  await patchGuideMetaFields(category, slug, patch);
}

/** Valide puis écrit un guide. Renvoie les écarts bloquants (vide = OK). */
export async function saveGuideDraft(
  category: string,
  slug: string,
  draft: GuideDraft,
): Promise<string[]> {
  const spec = guideSpec(category);
  if (!spec) return [`Non-editable category : ${category}`];

  const errors: string[] = [];
  if (spec.introRequired && !draft.intro.en?.trim())
    errors.push('The guide intro (EN) is required.');
  const base = guideDir(category, slug);
  if (!base) return outsideError(category, slug);
  if (!existsSync(base)) return [`Guide folder missing : ${category}/${slug}`];

  if (spec.versioned) {
    for (const v of draft.versions) {
      if (!VERSION_KEY_RE.test(v.key)) errors.push(`Invalid version key : “${v.key}” (YYYY-MM).`);
    }
    if (errors.length) return errors;

    await writeJson(resolve(base, 'strings.json'), { intro: draft.intro });
    if (spec.raid) {
      for (const v of draft.versions) await writeRaidVersion(resolve(base, 'versions', v.key), v);
      return [];
    }
    for (const v of draft.versions) {
      const vdir = resolve(base, 'versions', v.key);
      mkdirSync(vdir, { recursive: true });
      const payload = fromVersionDraft(spec, v);
      // `fromVersionDraft` RECONSTRUIT `config.json` de zéro. Un brouillon qui
      // ne PARLE PAS d'épinglage (`pinned` absent : guide non versionné, ou
      // client d'avant le sélecteur) ne doit donc rien effacer — la moindre
      // sauvegarde aurait sinon dépinglé le guide en silence. Un brouillon qui
      // en parle, même pour dire « aucun » (`[]`), fait autorité : c'est ce qui
      // rend le dépinglage possible depuis l'écran.
      if (v.pinned === undefined)
        payload['config.json'] = withKeptPin(vdir, payload['config.json']);
      for (const file of VERSION_FILES) await writeOrRemove(resolve(vdir, file), payload[file]);
      await writeVersionHidden(resolve(vdir, 'version.json'), v.hidden === true);
    }
    return [];
  }

  if (spec.contentFile) {
    const cv = draft.versions[0];
    if (spec.monster === 'dungeons-meta' && !cv?.dungeons?.length)
      errors.push('At least one dungeon is required.');
    if (spec.monster === 'bossId-meta' && !cv?.bossId) errors.push('A boss (monster) is required.');
    if (errors.length) return errors;

    if (spec.monster === 'dungeons-meta')
      await patchGuideMeta(category, slug, { dungeons: cv.dungeons });
    if (spec.monster === 'bossId-meta') await patchGuideMeta(category, slug, { bossId: cv.bossId });
    const path = resolve(base, 'content.json');
    const disk = readJsonAt(path) as RawContent | undefined;
    await writeJson(path, fromContentDraft(spec, draft, disk));
    return [];
  }

  // Guide plat.
  const v = draft.versions[0];
  if (spec.monster === 'group-meta' && !v?.group)
    errors.push('A battle (monster) is required for this guide.');
  if (errors.length) return errors;

  if (spec.monster === 'group-meta') await patchGuideMeta(category, slug, { group: v.group });

  const payload = fromFlatDraft(spec, draft);
  for (const [file, data] of Object.entries(payload))
    await writeOrRemove(resolve(base, file), data);
  return [];
}

/** Un JSON lu AU CHEMIN, à l'instant (pas le cache du scan) ; absent ou illisible : `undefined`. */
function readJsonAt(path: string): unknown {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/** Les quatre fichiers d'une version de guild raid, lus du disque à l'instant. */
function readRaidFiles(vdir: string): RaidRawFiles {
  return {
    config: readJsonAt(resolve(vdir, 'config.json')),
    subA: readJsonAt(resolve(vdir, 'subA.json')),
    subB: readJsonAt(resolve(vdir, 'subB.json')),
    main: readJsonAt(resolve(vdir, 'main.json')),
  };
}

/**
 * Écrit UNE version de guild raid — si elle est au gabarit, et seulement ce
 * qui change.
 *
 * Trois gardes, dans l'ordre :
 *   - le brouillon de la version est à l'ancien format (ou n'en porte pas) :
 *     rien ne s'écrit — c'est ce que la page a reçu en lecture ;
 *   - le DISQUE porte une version à l'ancien format : rien non plus, quoi que
 *     dise le brouillon — quick n'écrit que le gabarit, et ne convertit pas ;
 *   - un fichier dont le contenu (le JSON, pas ses octets) est déjà celui du
 *     brouillon n'est pas réécrit : enregistrer un guide ne reformate pas ses
 *     versions qu'on n'a pas touchées.
 * L'épinglage suit la règle des versionnés (`VersionDraft.pinned`) : absent du
 * brouillon, celui du disque est reporté. `hidden` (`version.json`) se pose
 * dans tous les cas.
 */
async function writeRaidVersion(vdir: string, v: GuideDraft['versions'][number]): Promise<void> {
  if (v.raid && !isRaidLegacy(v.raid)) {
    const disk = readRaidFiles(vdir);
    const born = RAID_FILES.every((f) => !existsSync(resolve(vdir, f)));
    if (born || isRaidTemplate(disk)) {
      mkdirSync(vdir, { recursive: true });
      const kept = (disk.config as { pinned?: unknown } | undefined)?.pinned;
      const pinned = v.pinned ?? (Array.isArray(kept) ? (kept as string[]) : undefined);
      const payload = fromRaidDraft(v.raid, pinned);
      const onDisk: Record<(typeof RAID_FILES)[number], unknown> = {
        'config.json': disk.config,
        'subA.json': disk.subA,
        'subB.json': disk.subB,
        'main.json': disk.main,
      };
      for (const file of RAID_FILES) {
        if (JSON.stringify(payload[file] ?? null) === JSON.stringify(onDisk[file] ?? null))
          continue;
        await writeOrRemove(resolve(vdir, file), payload[file]);
      }
    }
  }
  // La case « Cachée » vit dans `version.json`, hors des quatre fichiers : elle
  // se pose aussi sur une version à l'ancien format, sans rien y réécrire.
  if (existsSync(vdir)) await writeVersionHidden(resolve(vdir, 'version.json'), v.hidden === true);
}

/**
 * Pose ou retire `hidden` dans le `version.json` d'une version, le reste du
 * fichier (son `label`) tel quel. Rien ne change : rien n'est écrit — le
 * fichier d'une version jamais cachée ne naît pas. Vidé de sa dernière clé, il
 * disparaît, comme les autres fichiers d'une version (`writeOrRemove`).
 */
async function writeVersionHidden(path: string, hidden: boolean): Promise<void> {
  let raw: Record<string, unknown> = {};
  if (existsSync(path)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
        raw = parsed as Record<string, unknown>;
    } catch {
      // Illisible : le scan du site le signale déjà ; on n'écrase pas ce qu'on ne lit pas.
      return;
    }
  }
  if ((raw.hidden === true) === hidden) return;
  const next = { ...raw };
  if (hidden) next.hidden = true;
  else delete next.hidden;
  await writeOrRemove(path, Object.keys(next).length ? next : null);
}

/**
 * Crée une nouvelle version (VERSIONNÉ). `fromKey` renseigné → duplique cette
 * version « pour servir de base » ; vide → version VIERGE (première version d'un
 * guide qui n'en a pas encore, ex. world-boss). `label` rend son nom affiché, demandé
 * une fois la création acceptée (il coûte une traduction) ; absent, celui de la
 * source ; `null`, aucun (le site montre la date). Renvoie les écarts (vide = OK).
 */
export async function addGuideVersion(
  category: string,
  slug: string,
  newKey: string,
  fromKey: string,
  labelOf?: () => Promise<LocalizedText | null | undefined>,
): Promise<string[]> {
  // Catégorie en LISTE BLANCHE, comme `saveGuideDraft` : sans elle, le
  // `mkdirSync` plus bas créait un dossier parasite pour n'importe quelle
  // catégorie inventée — que le scanner de guides parcourt ensuite. Et cette
  // route n'a de sens que pour une catégorie VERSIONNÉE.
  const spec = guideSpec(category);
  if (!spec) return [`Non-editable category : ${category}`];
  if (!spec.versioned) return [`Category ${category} is not versioned.`];
  if (!VERSION_KEY_RE.test(newKey))
    return [`Version key expected in YYYY-MM format (received “${newKey}”).`];
  // `fromKey` est une clé de version comme `newKey` : même validation. Elle ne
  // servait qu'en lecture (dossier source à copier), mais non validée elle
  // désignait un dossier arbitraire dont on recopiait les `*.json` dans le guide.
  if (fromKey && !VERSION_KEY_RE.test(fromKey))
    return [`Source version key expected in YYYY-MM format (received “${fromKey}”).`];
  const base = guideDir(category, slug);
  if (!base) return outsideError(category, slug);
  const dst = resolve(base, 'versions', newKey);
  if (existsSync(dst)) return [`Version ${newKey} already exists.`];

  // Source vérifiée AVANT de créer la cible : sinon un `fromKey` introuvable
  // laissait derrière lui un dossier de version vide, que le scanner voit.
  const srcDir = fromKey ? resolve(base, 'versions', fromKey) : null;
  if (srcDir && !existsSync(srcDir)) return [`Source version not found : ${fromKey}.`];
  // Guild raid : une version naît d'une version AU GABARIT. Vierge, ou copiée
  // d'une version à l'ancien format, elle ne serait pas éditable dans quick.
  if (spec.raid) {
    if (!srcDir) return ['Guild raid : a new version is duplicated from a template version.'];
    if (!isRaidTemplate(readRaidFiles(srcDir)))
      return [`Guild raid : version ${fromKey} is in the old format, not duplicable.`];
  }

  const label = await labelOf?.();
  mkdirSync(dst, { recursive: true });
  if (srcDir) {
    for (const file of [...(spec.raid ? RAID_FILES : VERSION_FILES), 'version.json']) {
      const sp = resolve(srcDir, file);
      if (!existsSync(sp)) continue;
      // Le `pinned` NE SE DUPLIQUE PAS. Une nouvelle version décrit le combat
      // TEL QU'IL EST — c'est même la raison de la créer. Hériter du pin de la
      // version source la ferait naître en montrant le boss d'avant, sur la
      // page censée décrire la rotation en cours, et il faudrait penser à
      // l'enlever à la main : exactement le geste que « Versionner » existe
      // pour supprimer. Les autres fichiers, eux, se dupliquent bien : ils sont
      // une BASE à réécrire.
      if (file === 'config.json') {
        await copyConfigWithoutPin(sp, resolve(dst, file));
        continue;
      }
      copyFileSync(sp, resolve(dst, file));
      // Même raison pour `hidden` (B69) : dupliquer une version cachée la
      // faisait naître cachée, et il fallait décocher la case après coup. La
      // copie naît VISIBLE, son `label` gardé ; vidé, le fichier disparaît.
      if (file === 'version.json') await writeVersionHidden(resolve(dst, file), false);
    }
  }
  if (label !== undefined) {
    const path = resolve(dst, 'version.json');
    const next = existsSync(path)
      ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>)
      : {};
    if (label) next.label = label;
    else delete next.label;
    await writeOrRemove(path, Object.keys(next).length ? next : null);
  }
  return [];
}

/**
 * Copie un `config.json` de version en LAISSANT son épinglage derrière lui.
 * Écrit par `writeJson` comme tout le reste du store : un second formateur ici
 * ferait diverger les diffs de deux fichiers pourtant identiques de nature.
 */
async function copyConfigWithoutPin(from: string, to: string): Promise<void> {
  let cfg: Record<string, unknown>;
  try {
    cfg = JSON.parse(readFileSync(from, 'utf8')) as Record<string, unknown>;
  } catch {
    copyFileSync(from, to); // illisible : on duplique tel quel, comme avant
    return;
  }
  delete cfg.pinned;
  await writeJson(to, cfg);
}
