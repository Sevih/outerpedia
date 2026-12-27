/**
 * STAGING des assets : résout des demandes de manifest contre les images
 * EXTRAITES DU JEU, convertit en webp et dépose dans `.assets-staging/` (clés
 * bucket). Réutilisé par la CLI globale (`assets:collect`) ET par l'intégration
 * par entité dans l'admin.
 *
 * Incrémental : une cible n'est REFAITE que si ses sources ont changé.
 *
 * « Changé » ne peut PAS se juger sur la date seule : AssetStudio réécrit les
 * ~14 000 images à chaque `datagen:extract`, ce qui périmerait tout le staging
 * sans qu'un pixel ait bougé (et relancerait 4 600 conversions sharp). Ni sur la
 * simple existence de la cible, comme avant : une image corrigée en gardant son
 * nom n'était alors jamais reconstruite, et la correction n'atteignait même pas
 * le push. On tient donc un état (`.assets-staging/.stage-state.json`), sur le
 * modèle du stat-cache de git :
 *   - `sig`  = taille+mtime des sources → chemin RAPIDE, aucune lecture disque ;
 *   - `hash` = empreinte du CONTENU des sources (+ recette de conversion) →
 *     arbitre quand la `sig` a bougé, et absout une ré-extraction à l'identique.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { FACE_ICON_LAYOUT, makeFaceIcon } from './face-icon';
import { makePieceIcon } from './piece-icon';
import type { AssetRequest } from './manifest';
import { findImage, type ImageIndex } from './source';
import { hasRect, paddingFor, SPRITE_RECT } from './sprite-rect';
import { writeTextAtomic } from '../lib/json';
import { archiveFullArtBeforeRestage } from './wallpaper-versions';

export const STAGING_DIR = resolve('.assets-staging');
/**
 * Pool éditorial — assets qui n'existent PAS dans le jeu et que le wiki
 * produit lui-même (icône corrigée d'un effet que les tables affublent du
 * sprite d'un autre…). VERSIONNÉ dans le repo : un asset qui ne vit que sur
 * une machine finit par manquer à la collecte suivante. SEUL pool depuis le
 * 22/07 : l'héritage (309 fichiers, 4 Mo) y a été rapatrié et le pont vers
 * l'ancien dépôt coupé (décision Sevih — il se décommissionne).
 * Fichier SOURCE, jamais servi — `assets:collect` le dépose dans le staging,
 * `assets:push` l'envoie au R2 (le build CI ne le lit pas et l'image Docker ne
 * l'embarque pas : elle ne copie que .next + public).
 */
const EDITORIAL_POOL = () => resolve('data/editorial');

/** Chemin de `rel` dans le pool éditorial — undefined s'il n'y est pas. */
function editorialSource(rel: string): string | undefined {
  const p = resolve(EDITORIAL_POOL(), rel);
  return existsSync(p) ? p : undefined;
}

// --- état de fraîcheur ----------------------------------------------------------

interface StageEntry {
  /** `taille:mtime` de chaque source, jointes par `|`. */
  sig: string;
  /** sha1 du contenu des sources + de la recette. */
  hash: string;
}
const STATE_FILE = resolve(STAGING_DIR, '.stage-state.json');
let stateCache: Record<string, StageEntry> | null = null;

function state(): Record<string, StageEntry> {
  if (!stateCache) {
    try {
      stateCache = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Record<string, StageEntry>;
    } catch {
      stateCache = {}; // absent ou illisible : on repart d'un état vide (cf. `check`)
    }
  }
  return stateCache;
}

/** Grave l'état sur disque. Appelé en fin de `stageAssets` — jamais aux appelants d'y penser. */
function saveState(): void {
  if (!stateCache) return;
  const sorted = Object.fromEntries(
    Object.entries(stateCache).sort(([a], [b]) => a.localeCompare(b)),
  );
  mkdirSync(STAGING_DIR, { recursive: true });
  // Atomique : un état tronqué se relit vide, et tout le staging serait ADOPTÉ.
  writeTextAtomic(STATE_FILE, JSON.stringify(sorted, null, 2) + '\n');
}

/** Signature taille+mtime : comparable sans rien lire. */
function sigOf(sources: string[]): string {
  return sources
    .map((s) => {
      const st = statSync(s);
      return `${st.size}:${Math.floor(st.mtimeMs)}`;
    })
    .join('|');
}

/** Empreinte du CONTENU des sources, salée par la recette (change de format → refait). */
function hashOf(sources: string[], recipe: string): string {
  const h = createHash('sha1').update(recipe);
  for (const s of sources) h.update(readFileSync(s));
  return h.digest('hex');
}

interface Freshness {
  /** La cible est à jour : rien à refaire. */
  fresh: boolean;
  /** À appeler UNIQUEMENT après une production réussie (sinon un échec sharp
   *  graverait « à jour » sur une cible restée vieille). */
  commit: () => void;
}

function check(key: string, dest: string, sources: string[], recipe: string): Freshness {
  const noop = () => {};
  if (!existsSync(dest)) {
    // Pas de cible : à produire, et on ne peut pas encore graver l'état.
    const sig = sigOf(sources);
    const hash = hashOf(sources, recipe);
    return { fresh: false, commit: () => void (state()[key] = { sig, hash }) };
  }

  const prev = state()[key];
  const sig = sigOf(sources);
  if (prev?.sig === sig) return { fresh: true, commit: noop }; // chemin rapide : zéro lecture

  const hash = hashOf(sources, recipe);
  // Cible présente mais inconnue de l'état (staging antérieur à ce mécanisme) :
  // on l'ADOPTE au lieu de reconstruire les 4 600 fichiers d'un coup. Le premier
  // run enregistre, les suivants détectent les vraies modifications.
  const fresh = prev ? prev.hash === hash : true;
  const commit = () => void (state()[key] = { sig, hash });
  if (fresh) commit(); // ré-extraction à l'identique : on rafraîchit juste la `sig`
  return { fresh, commit };
}

let tmpCount = 0;

/** Codes d'un fichier tenu un instant par un autre programme (indexeur, antivirus, Syncthing). */
const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Renomme, en réessayant deux fois si la cible est tenue. `rename` et `wait` injectés par les tests. */
export async function renameRetrying(
  from: string,
  to: string,
  rename: (from: string, to: string) => void = renameSync,
  wait = 300,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return rename(from, to);
    } catch (e) {
      if (attempt >= 3 || !HELD.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await new Promise((done) => setTimeout(done, wait * attempt));
    }
  }
}

/**
 * Produit `dest` d'un bloc : écrit à côté, puis renomme. Une image coupée par un
 * Ctrl-C resterait sinon à la destination, sans état, et le passage suivant
 * l'ADOPTERAIT (cf. `check`) jusque sur R2. Le temporaire vit à la racine du
 * staging sous un nom en `.` : `assets:push` ignore ces noms.
 */
export async function produceAtomically(
  dest: string,
  write: (tmp: string) => unknown,
): Promise<void> {
  // Nom unique : deux intégrations du même quick peuvent produire en même temps.
  const tmp = resolve(STAGING_DIR, `.stage-${process.pid}-${++tmpCount}.tmp`);
  mkdirSync(dirname(dest), { recursive: true });
  mkdirSync(STAGING_DIR, { recursive: true });
  try {
    await write(tmp);
    await renameRetrying(tmp, dest);
  } finally {
    rmSync(tmp, { force: true });
  }
}

// --- staging --------------------------------------------------------------------

export interface StageResult {
  /** Produites (cible absente). */
  staged: number;
  /** REFAITES (cible présente mais périmée — une source a changé). */
  restaged: number;
  /** Déjà à jour. */
  present: number;
  /** `failed` = la source existe, la production a échoué : l'ancienne image reste servie. */
  missing: Array<{ key: string; reason: string; failed?: true }>;
}

/** Résout et dépose une liste de demandes. */
export async function stageAssets(
  requests: AssetRequest[],
  index: ImageIndex,
): Promise<StageResult> {
  const result: StageResult = { staged: 0, restaged: 0, present: 0, missing: [] };

  for (const req of requests) {
    const dest = resolve(STAGING_DIR, req.key);
    // Cible déjà là ET périmée = correction d'un asset existant, pas un ajout.
    const existed = existsSync(dest);
    const produced = () => (existed ? result.restaged++ : result.staged++);

    try {
      if (req.kind === 'editorial') {
        const src = editorialSource(req.source);
        if (!src) {
          result.missing.push({ key: req.key, reason: `éditorial absent du pool : ${req.source}` });
          continue;
        }
        // Copie verbatim — SAUF quand la clé demande du PNG depuis une source
        // qui n'en est pas (variantes og:image d'icônes du pool webp) : les
        // aperçus Discord/OG digèrent mal le WebP, on convertit comme pour les
        // sprites extraits (branche `image` plus bas).
        const toPng = req.key.endsWith('.png') && !req.source.endsWith('.png');
        const { fresh, commit } = check(req.key, dest, [src], toPng ? 'png' : 'copy');
        if (fresh) {
          result.present++;
          continue;
        }
        await produceAtomically(dest, (tmp) =>
          toPng ? sharp(src).png().toFile(tmp) : copyFileSync(src, tmp),
        );
        commit();
        produced();
        continue;
      }

      if (req.kind === 'face-icon') {
        // Un boss au modèle de perso sans portrait `CT_` (270004301) : son prefab
        // FaceIcon cadre la vignette de monstre.
        const portrait = findImage(index, [`CT_${req.id}`, `MT_${req.id}`]);
        if (!portrait) {
          result.missing.push({ key: req.key, reason: `portrait CT_${req.id} introuvable` });
          continue;
        }
        const format = req.key.endsWith('.png') ? 'png' : 'webp';
        // Le layout est une source à part entière : un cadrage corrigé doit refaire l'icône.
        const { fresh, commit } = check(
          req.key,
          dest,
          hasRect(portrait)
            ? [portrait, FACE_ICON_LAYOUT, SPRITE_RECT]
            : [portrait, FACE_ICON_LAYOUT],
          `face-icon:${format}`,
        );
        if (fresh) {
          result.present++;
          continue;
        }
        const buf = await makeFaceIcon(req.id, portrait, format);
        if (!buf) {
          result.missing.push({ key: req.key, reason: `layout FaceIcon absent pour ${req.id}` });
          continue;
        }
        await produceAtomically(dest, (tmp) => writeFileSync(tmp, buf));
        commit();
        produced();
        continue;
      }

      if (req.kind === 'piece-icon') {
        const portrait = findImage(index, [`CT_${req.id}`]);
        if (!portrait) {
          result.missing.push({ key: req.key, reason: `portrait CT_${req.id} introuvable` });
          continue;
        }
        // Le chrome est COMMUN à toutes les pièces — absent, c'est toute la
        // famille qui manque, autant le dire sur chaque clé demandée.
        const mask = findImage(index, ['CT_Mask_Piece']);
        const frame = findImage(index, ['CM_Piece_Frame']);
        const fx = req.fx ? findImage(index, ['TI_Piece_Fx']) : undefined;
        const missingChrome = [
          !mask && 'CT_Mask_Piece',
          !frame && 'CM_Piece_Frame',
          req.fx && !fx && 'TI_Piece_Fx',
        ].filter(Boolean);
        if (missingChrome.length || !mask || !frame) {
          result.missing.push({
            key: req.key,
            reason: `sprite introuvable : ${missingChrome.join(', ')}`,
          });
          continue;
        }
        const format = req.key.endsWith('.png') ? ('png' as const) : ('webp' as const);
        // Chaque calque est une source ; le layout aussi (cadrage corrigé =
        // icône à refaire), et la table de rognage pour le portrait d'atlas.
        const sources = [portrait, mask, frame, ...(fx ? [fx] : []), FACE_ICON_LAYOUT];
        if (hasRect(portrait)) sources.push(SPRITE_RECT);
        const { fresh, commit } = check(
          req.key,
          dest,
          sources,
          `piece-icon:${req.fx ? 'fx:' : ''}${format}`,
        );
        if (fresh) {
          result.present++;
          continue;
        }
        const buf = await makePieceIcon(
          req.id,
          portrait,
          { mask, frame, fx },
          { fx: req.fx, format },
        );
        if (!buf) {
          result.missing.push({
            key: req.key,
            reason: `variante Piece du layout FaceIcon absente pour ${req.id}`,
          });
          continue;
        }
        await produceAtomically(dest, (tmp) => writeFileSync(tmp, buf));
        commit();
        produced();
        continue;
      }

      const src = findImage(index, req.candidates);
      if (!src) {
        // Repli éditorial : sprite absent de l'extraction mais existant comme
        // asset wiki (pool courant d'abord, pool hérité ensuite — icônes
        // retravaillées/composées à la main). `candidates: []` en fait la
        // source EXCLUSIVE : le sprite du jeu, même présent, est ignoré (série
        // de badges qui doit rester homogène — cf. manifest, recrutement).
        // NB : la copie est BRUTE — le fichier éditorial doit porter le format
        // de la clé (un .png de pool ne satisfait pas une clé .webp).
        if (req.editorialFallback) {
          const fb = editorialSource(req.editorialFallback);
          if (fb) {
            const { fresh, commit } = check(req.key, dest, [fb], 'copy');
            if (fresh) {
              result.present++;
              continue;
            }
            await produceAtomically(dest, (tmp) => copyFileSync(fb, tmp));
            commit();
            produced();
            continue;
          }
        }
        result.missing.push({
          key: req.key,
          reason: req.candidates.length
            ? `sprite introuvable : ${req.candidates[0]}`
            : `source éditoriale absente des pools : ${req.editorialFallback}`,
        });
        continue;
      }

      // PNG : variantes og:image (aperçus Discord/OG) ; webp partout ailleurs.
      const png = req.key.endsWith('.png');
      // La table de rognage est une SOURCE de la cible — mais SEULEMENT pour les
      // sprites qu'elle concerne : la lier à toutes les images ferait re-produire
      // tout le staging à chaque ré-extraction (cf. `hasRect`).
      const sources = hasRect(src) ? [src, SPRITE_RECT] : [src];
      // La RECETTE fait partie de l'empreinte : passer une texture en sans-perte
      // la refait, au lieu de laisser traîner la version compressée.
      const recipe = png ? 'png' : req.lossless ? 'webp:lossless' : 'webp:90';
      const { fresh, commit } = check(req.key, dest, sources, recipe);
      if (fresh) {
        result.present++;
        continue;
      }
      const archived = await archiveFullArtBeforeRestage(req.key, dest, src);
      if (archived) console.log(`  full-art remplacé par le jeu → archivé : ${archived}`);
      // Sprite rogné par le packer d'atlas : on repose les marges transparentes
      // AVANT conversion, pour que l'asset servi ait la taille que le jeu lui
      // donne. Sans ça, tout consommateur qui l'étire le décale.
      let pipeline = sharp(src);
      const { width, height } = await pipeline.metadata();
      const pad = width && height ? paddingFor(src, width, height) : undefined;
      if (pad === null) {
        result.missing.push({
          key: req.key,
          reason: `rognage incohérent avec l'image (${width}×${height}) — table à ré-extraire`,
        });
        continue;
      }
      if (pad) {
        pipeline = pipeline.extend({ ...pad, background: { r: 0, g: 0, b: 0, alpha: 0 } });
      }
      const output = png
        ? pipeline.png()
        : pipeline.webp(req.lossless ? { lossless: true, effort: 6 } : { quality: 90 });
      await produceAtomically(dest, (tmp) => output.toFile(tmp));
      commit();
      produced();
    } catch (e) {
      result.missing.push({
        key: req.key,
        reason: `erreur : ${(e as Error).message}`,
        failed: true,
      });
    }
  }

  saveState();
  return result;
}
