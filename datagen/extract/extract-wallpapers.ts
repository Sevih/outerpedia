/**
 * extract-wallpapers — sort les fonds d'écran (wallpapers) du jeu, en natif ici.
 *
 * Porté de `outerpedia-v2/pipeline/steps/wallpapers.ts` (règles identiques —
 * même jeu) mais recâblé : on SCANNE le pool d'images DÉJÀ extrait
 * (`.gamedata/extracted/images/`, produit par `extract.ts`), on ne ré-extrait
 * rien. Trois temps :
 *   1. SCAN + FILTRE : tous les PNG du pool → exclusions (EXCLUDE_PATTERNS),
 *      catégorisation (Emotes/Full/Banner/Cutin/Art), puis largeur mini
 *      (MIN_WIDTH, sauf seuil propre à la catégorie : Emotes en 128 px).
 *   2. DÉDUP        : hash perceptuel 16×16 gris ; les quasi-doublons sont
 *      regroupés, on garde le meilleur représentant (getPriorityScore).
 *   3. ÉCRITURE     : par entrée retenue, un `.webp` (affichage, réencodé sharp)
 *      ET un `.png` (téléchargement, copié verbatim depuis la source).
 *
 * CONTRAT DE NOMMAGE (à ne PAS casser) : le stem du fichier RESTE le nom d'asset
 * du jeu (`T_ScenarioCG_A0106`, `T_CutIn_2000001`…) — c'est la clé que lit le
 * générateur `wallpapers.json` (buildWallpapers), qui scinde Full en
 * Full:Events/Full:Scenario/Full:Others par préfixe. On ne produit QUE les
 * fichiers ; la catégorie éditoriale Outerpedia + le mapping vivent ailleurs.
 *
 * HeroFullArt (IMG_<id>) EXCLU par décision : ces full-arts perso sont déjà
 * extraits/hébergés et RÉUTILISÉS tels quels par le générateur — on ne les
 * ré-extrait pas ici (cf. `/^IMG_\d+/` dans EXCLUDE_PATTERNS).
 *
 * Sortie : `.gamedata/extracted/wallpapers/{Emotes,Cutin,Full,Banner,Art}/<name>.{webp,png}`
 * — pool possédé par ce repo, gitignoré, artefact de build (comme l'audio). `assets/collect`
 * le collecte ensuite vers le staging.
 *
 * Usage : `pnpm datagen:extract-wallpapers` (autonome), OU branché sur l'ombrelle
 * `pnpm datagen:extract [all]` via `runWallpapers()` (cf. extract.ts).
 * Outillage : sharp (dédup perceptuelle + webp), pas de binaire externe.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { cpus } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { mapLimit } from '../lib/concurrency';
import { rmTree } from '../lib/fs';
import { isMain } from '../lib/is-main';
import { readPngSize } from '../lib/png';
import { gamedata } from '../lib/paths';

const ROOT = gamedata();
const SRC_IMAGES = resolve(ROOT, 'extracted/images');
const OUT_WP = resolve(ROOT, 'extracted/wallpapers');

/**
 * Parallélisme des passes sharp (lecture de dimensions + hash perceptuel). Borné
 * aux cœurs (plafond 16) : ce sont des lectures/décodages courts, seule work en
 * cours ici — pas besoin de réserver comme l'ombrelle AssetStudio. Le déterminisme
 * est préservé (`mapLimit` rend les résultats dans l'ordre des entrées).
 */
const CONCURRENCY = Math.min(Math.max(cpus().length, 1), 16);

/** Largeur minimale d'un candidat wallpaper (rejette les petites UI). */
const MIN_WIDTH = 250;
/**
 * Seuil propre aux émoticônes de chat : `T_Chat_Emoticon_NN` font 128×128 (table
 * `EmoticonTemplet`, colonne `FileName`), sous MIN_WIDTH. Le nom suffit à les
 * reconnaître — seule cette catégorie y déroge.
 */
const EMOTE_MIN_WIDTH = 128;
/** Qualité webp d'affichage (le png reste la source lossless pour le download). */
const WEBP_QUALITY = 90;

interface CategoryDef {
  name: string;
  match: (name: string, w: number, h: number) => boolean;
  /** Largeur minimale propre à la catégorie (MIN_WIDTH à défaut). */
  minWidth?: number;
}

/**
 * Ordre SIGNIFICATIF (premier match gagne) — inchangé, MOINS
 * HeroFullArt (réutilisé ailleurs, cf. en-tête). Full est dimensionnel, les
 * autres sont par nom. Emotes (émoticônes de chat, A88) passe en tête : son
 * nom la désigne quelle que soit la taille.
 */
const CATEGORIES: CategoryDef[] = [
  { name: 'Emotes', match: (n) => /^T_Chat_Emoticon_/.test(n), minWidth: EMOTE_MIN_WIDTH },
  { name: 'Full', match: (_n, w, h) => w === 2048 && h === 1024 },
  { name: 'Banner', match: (n) => /_Banner_/.test(n) },
  { name: 'Cutin', match: (n) => /^T_CutIn_/i.test(n) },
  { name: 'Art', match: (n) => /^T_Demi_/.test(n) },
];

/**
 * Blocklist de noms (héritée) + `^IMG_` (HeroFullArt réutilisé ailleurs).
 *
 * MESURÉE sur le pool réel le 2026-07-26 (audit E7, 17 380 PNG) : la liste n'est
 * PAS du gras redondant avec la catégorisation — elle RATTRAPE 952 images pourtant
 * catégorisables ≥ 250px (surtout des 2048×1024 qui tombent dans la règle Full)
 * qui, sans elle, FUIRAIENT dans la sortie (497 vrais wallpapers ↔ 1449 candidats
 * catégorisés). La catégorisation n'est donc pas un sur-ensemble : NE PAS vider.
 *
 * Décomposition (par « seul rempart » d'un wallpaper, cf. la mesure) :
 *  - `^T_Intro` RETIRÉ le 22/12/2026 : il n'écartait que `T_IntroCG`, l'image de
 *    connexion, un vrai wallpaper que le jeu remplace sous le même nom. Quand elle
 *    a une jumelle (`T_Event_BG_*`, `T_ScenarioCG_*`), la dédup garde la jumelle ;
 *  - 11 motifs PORTEURS (à garder absolument) : `^T_Banner_` (80), `^LOADING_` (64),
 *    `^T_Event_World_` (36), `_(d|body|cloud|a)` (21), `#` (10), `^sactx` (7),
 *    `^T_MonadGate_` (3), puis Recruit_Normal / Dialog_Title /
 *    `^T_ScenarioBG_\d+` (1 chacun) ;
 *    le compte de `_(d|body|cloud|a)` n'est PLUS VRAI — re-mesure du 2026-11-07
 *    (A87, pool de 13 686 PNG) : non ancré en fin, le motif était le seul rempart
 *    de 23 images, toutes de VRAIS wallpapers (CG de chapitre `A0106`…, CG
 *    d'origine `AER_01`, `DELTA_01`…, `T_Event_Banner_Attendance_01`). Ancré, il
 *    n'écarte plus aucun candidat seul sur ce pool (seul `T_Space_A` matche, déjà
 *    écarté par `space`) : gardé par assurance, comme les inertes ;
 *  - 12 motifs INERTES sur ce pool (0 match) — assurance héritée (familles de
 *    textures/UI absentes du pool extrait : FX, Lightmap, colormap, mask, SDF,
 *    Nebula…) GARDÉS délibérément (décision Sevih 2026-07-26) : 12 lignes pour
 *    couvrir un futur asset 2048×1024 de ces familles, l'échange en vaut la peine ;
 *  - 26 redondants INDIVIDUELLEMENT (matchent, jamais seuls) — retrait unitaire
 *    sans effet, mais recouvrement croisé : pas d'élagage en bloc sans re-mesure.
 * Le comportement porteur est gelé par des tests (cf. extract-wallpapers.test.ts).
 */
const EXCLUDE_PATTERNS: RegExp[] = [
  /#/,
  /^T_FX_/,
  // Textures suffixées `_d` / `_body` / `_cloud` / `_a` : ANCRÉ en fin de nom
  // (extension tolérée, `shouldExclude` reçoit le basename AVEC `.png`). Sans
  // l'ancre, le motif écartait tout nom dont un segment COMMENCE par A ou D
  // (`T_ScenarioCG_A0106`, `T_ScenarioCG_AER_01`, `T_ScenarioBG_DELTA_01`…).
  /^T_.+_(?:d|body|cloud|a)(?:\.\w+)?$/i,
  /^FX_/,
  /^T_DL/,
  /^LOADING_/,
  /^T_\d+/,
  /^sactx/i,
  /^\d+_/,
  /^GUIDE_/,
  /^T_Scenario_/,
  /^TT_ImageBox_/,
  /(noise|planet|ring|moon|lava|rock)/i,
  /^Tex_/,
  /(star|space|throne|sun|magic|lobby)/i,
  /_UI/,
  /(leaves|ruins|room|package)/i,
  /^T_PopUP/,
  /^Day_/,
  /^T_Recruit_Normal\.png$/,
  /^T_Dialog_Title\.png$/,
  /^T_Event_World_/,
  /^Lightmap-/,
  /^Patch_Download_/,
  /^T_RaidBG_/,
  /^T_MC/,
  /^T_Intelligence/,
  /^CLG_/,
  /^CM_/,
  /^IG_/,
  /^T_GuildRaidBG_/,
  /^T_MonadGate_/,
  /^T_ScenarioBG_\d+/,
  /^T_ScenarioBG_Ending/,
  /^T_(Water|Wind|Snow|Hologram|Emblem|Burn|Blood|Agit)/,
  /^T_Event_(Coin|Box)/,
  /^colormap_/,
  /^mask_/,
  /^PVP_/,
  /^S02/,
  /^SDF_/,
  /^T_Chase/,
  /^T_Core/,
  /^T_Light/,
  /^T_Nebula/,
  /^T_Banner_/,
  // HeroFullArt : full-arts perso (IMG_<id>) réutilisés tels quels, pas ré-extraits.
  /^IMG_\d+/,
];

/** Blocklist de CHEMIN (reprise verbatim) : textures de modèles 3D. */
const EXCLUDE_PATH_PATTERNS: RegExp[] = [/model[\\/]textures/];

interface FileInfo {
  path: string;
  name: string;
  width: number;
  height: number;
  category: string;
  hash?: string;
}

/**
 * Score de priorité pour choisir le représentant d'un groupe de doublons
 * (repris verbatim) : CG scénario > BG scénario > BG event > CG event ; `_E2`
 * bonifié ; les IMG_ (exclus ici) sont départagés par id décroissant.
 */
export function getPriorityScore(filename: string): number {
  let score = 0;
  if (filename.includes('T_ScenarioCG_')) score += 100;
  else if (filename.includes('T_ScenarioBG_')) score += 80;
  else if (filename.includes('T_Event_BG_')) score += 20;
  else if (filename.includes('T_Event_CG')) score += 10;
  if (filename.includes('_E2')) score += 50;
  if (filename.startsWith('IMG_')) {
    const match = filename.match(/IMG_(\d+)/);
    if (match) score -= parseInt(match[1], 10) / 1000;
  }
  return score;
}

/** Tous les fichiers image (png/jpg/webp) sous `dir`, récursif. */
function getAllFiles(dir: string, files: string[] = []): string[] {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) getAllFiles(full, files);
    else if (/\.(png|jpg|webp)$/i.test(entry.name)) files.push(full);
  }
  return files;
}

export function shouldExclude(filePath: string, fileName: string): boolean {
  return (
    EXCLUDE_PATTERNS.some((p) => p.test(fileName)) ||
    EXCLUDE_PATH_PATTERNS.some((p) => p.test(filePath))
  );
}

export function getCategory(name: string, w: number, h: number): string | null {
  for (const c of CATEGORIES) if (c.match(name, w, h)) return c.name;
  return null;
}

/**
 * Catégorie d'un candidat APRÈS le seuil de largeur : MIN_WIDTH, ou celui de sa
 * catégorie s'il en porte un (Emotes, 128 px). `null` = écarté par le scan.
 */
export function classify(name: string, w: number, h: number): string | null {
  const category = getCategory(name, w, h);
  if (!category) return null;
  const min = CATEGORIES.find((c) => c.name === category)?.minWidth ?? MIN_WIDTH;
  return w < min ? null : category;
}

/** Dimensions : en-tête PNG (bon marché) sinon sharp (jpg/webp éventuels). */
async function readDims(filePath: string): Promise<{ width: number; height: number } | null> {
  if (/\.png$/i.test(filePath)) {
    const d = readPngSize(filePath);
    if (d) return { width: d.w, height: d.h };
  }
  try {
    const m = await sharp(filePath).metadata();
    if (m.width && m.height) return { width: m.width, height: m.height };
  } catch {
    /* illisible */
  }
  return null;
}

/**
 * Hash perceptuel 16×16 gris (repris verbatim) : moyenne des 256 pixels, bit à 1
 * si > moyenne, empaqueté en hexa. Deux images visuellement proches → même hash.
 */
async function computePerceptualHash(filePath: string): Promise<string | null> {
  try {
    const { data } = await sharp(filePath)
      .resize(16, 16, { fit: 'fill' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    const avg = sum / data.length;
    let bits = '';
    for (let i = 0; i < data.length; i++) bits += data[i] > avg ? '1' : '0';
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch {
    return null;
  }
}

/** 1) Scan du pool d'images → candidats filtrés + catégorisés. */
async function scanAndFilter(): Promise<FileInfo[]> {
  const all = getAllFiles(SRC_IMAGES);
  // Lecture des dimensions EN PARALLÈLE borné (en-tête PNG / sharp par fichier).
  // Le filtre (exclusion, largeur mini, catégorie) reste dans la tâche ; `null`
  // = candidat écarté. L'ordre est préservé → tri/dédup aval déterministes.
  const infos = await mapLimit(all, CONCURRENCY, async (path): Promise<FileInfo | null> => {
    const name = basename(path);
    if (shouldExclude(path, name)) return null;
    const dims = await readDims(path);
    if (!dims) return null;
    const category = classify(name, dims.width, dims.height);
    if (!category) return null;
    return { path, name, width: dims.width, height: dims.height, category };
  });
  return infos.filter((f): f is FileInfo => f !== null);
}

/** 2) Dédup perceptuelle : marque à écarter tout sauf le meilleur par hash. */
async function detectDuplicates(files: FileInfo[]): Promise<Set<string>> {
  // Hash perceptuel EN PARALLÈLE borné ; le REGROUPEMENT se fait ensuite dans
  // l'ordre des fichiers (déterminisme du représentant retenu par groupe).
  const hashes = await mapLimit(files, CONCURRENCY, (f) => computePerceptualHash(f.path));
  const byHash = new Map<string, FileInfo[]>();
  files.forEach((f, i) => {
    const hash = hashes[i];
    if (!hash) return;
    f.hash = hash;
    (byHash.get(hash) ?? byHash.set(hash, []).get(hash)!).push(f);
  });
  const skip = new Set<string>();
  for (const [, group] of byHash) {
    if (group.length < 2) continue;
    group.sort((a, b) => getPriorityScore(b.name) - getPriorityScore(a.name));
    for (const f of group.slice(1)) skip.add(f.path);
  }
  return skip;
}

/**
 * 3) Écriture par entrée retenue : webp (sharp) + png (copie verbatim). Gère la
 * collision de nom dans une catégorie (dims différentes → suffixe `_N`, comme
 * inchangé) ; le suffixe fait alors partie du stem lu par le générateur.
 */
async function writeOutputs(files: FileInfo[], skip: Set<string>): Promise<Map<string, number>> {
  for (const c of CATEGORIES) mkdirSync(join(OUT_WP, c.name), { recursive: true });
  const counts = new Map<string, number>();
  const taken = new Map<string, { width: number; height: number }>();
  for (const f of files) {
    if (skip.has(f.path)) continue;
    let destName = f.name;
    const key = () => `${f.category}/${destName}`;
    if (taken.has(key())) {
      const prev = taken.get(key())!;
      if (prev.width === f.width && prev.height === f.height) continue; // vrai doublon exact
      const ext = extname(f.name);
      const base = basename(f.name, ext);
      let i = 1;
      do {
        destName = `${base}_${i}${ext}`;
        i++;
      } while (taken.has(key()));
    }
    const stem = basename(destName, extname(destName));
    const dir = join(OUT_WP, f.category);
    copyFileSync(f.path, join(dir, `${stem}.png`));
    await sharp(f.path)
      .webp({ quality: WEBP_QUALITY })
      .toFile(join(dir, `${stem}.webp`));
    taken.set(key(), { width: f.width, height: f.height });
    counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  }
  return counts;
}

/** Extraction complète des wallpapers — appelable seul ou depuis l'ombrelle. */
export async function runWallpapers(): Promise<void> {
  if (!existsSync(SRC_IMAGES)) {
    throw new Error(
      `images extraites absentes (${SRC_IMAGES}) — lance d'abord \`pnpm datagen:extract images\`.`,
    );
  }
  console.log('↻ scan des wallpapers depuis le pool d’images extrait...');
  const candidates = await scanAndFilter();
  const skip = await detectDuplicates(candidates);

  // Sortie propre : les webp/png sont dérivés, on repart de zéro (déterministe).
  rmTree(OUT_WP);
  const counts = await writeOutputs(candidates, skip);

  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const detail = CATEGORIES.map((c) => `${c.name}=${counts.get(c.name) ?? 0}`).join(', ');
  console.log(
    `✅ Wallpapers extraits : ${total} (${detail}) — ${skip.size} quasi-doublons écartés → ${OUT_WP}`,
  );
}

if (isMain(import.meta.url)) {
  runWallpapers().catch((e) => {
    console.error(`\n\x1b[31mErreur : ${e?.message ?? e}\x1b[0m`);
    process.exit(1);
  });
}
