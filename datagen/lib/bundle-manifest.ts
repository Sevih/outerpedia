/**
 * bundle-manifest — lire `files/bundles/manifest.dat` pour CIBLER les bundles
 * au lieu de scanner le dossier entier.
 *
 * Le jeu livre 6 000 bundles (19 Go) ; les `.bytes` (templates + textes) en
 * occupent 257 (35 Mo), les images UI ~1 100 (1,2 Go). Le manifeste dit pour
 * chaque bundle ses `assets` (chemins déclarés) et ses `dependencies` (noms de
 * bundles) — de quoi désigner exactement les fichiers qu'une extraction doit
 * ouvrir. Les scripts python (face-layout, sprite-rect, portrait-fx,
 * anim-events) le faisaient déjà pour LEUR bundle ; `extract.ts` passait tout
 * le dossier à AssetStudio, qui filtrait après ouverture (mesuré le 27/08/2026).
 *
 * Deux règles pour que la sélection soit ÉQUIVALENTE au scan complet :
 *  - le prédicat de sélection est le même que le filtre AssetStudio (les
 *    `container` qu'il compare sont les chemins d'assets déclarés du bundle,
 *    tels quels dans le manifeste) ;
 *  - on ferme sur les `dependencies` : un sprite d'un prefab UI vit dans un
 *    atlas d'un AUTRE bundle, sans lequel l'export échoue (« sprite introuvable »).
 *
 * Tout est pur (manifeste en entrée, noms de fichiers en sortie) sauf
 * `readManifest` ; testé dans bundle-manifest.test.ts.
 */
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { rmTree } from './fs';
import { gamedata } from './paths';

export type BundleInfo = {
  name: string;
  folder: string;
  /** Nom du fichier sur disque (32 hexa = hash du contenu, tourne à chaque patch). */
  filename: string;
  fileSize: number;
  /** CRC32 du fichier tel que livré ; absent ou 0 = non contrôlé. */
  packedcrc?: number;
  /** Chemins d'assets déclarés (`Assets/Editor/Resources/…`). */
  assets: string[];
  /** Noms (`name`) des bundles dont celui-ci dépend. */
  dependencies: string[];
};

export const manifestPath = (): string => gamedata('files/bundles/manifest.dat');

export function readManifest(path = manifestPath()): BundleInfo[] {
  if (!existsSync(path)) throw new Error(`manifeste des bundles introuvable : ${path}`);
  const json = JSON.parse(readFileSync(path, 'utf8')) as { bundleInfos?: unknown };
  if (!Array.isArray(json.bundleInfos)) throw new Error(`${path} : pas de \`bundleInfos\``);
  return json.bundleInfos as BundleInfo[];
}

/** Nom d'asset au sens AssetStudio (`--filter-by-name`) : nom de fichier sans extension. */
export const assetName = (path: string): string => basename(path, extname(path));

/**
 * Une CIBLE d'extraction : ce qu'AssetStudio garde (ses filtres) ET, exprimé
 * avec les mêmes regex, le bundle qui peut le contenir. Un bundle est retenu
 * dès qu'UN de ses assets déclarés passe `name` et `container`.
 */
export type ExtractTarget = {
  /** Regex sur le nom d'asset (`--filter-by-name`). */
  name: RegExp;
  /** Regex sur le chemin d'asset (`--filter-by-container`) ; absent = tous. */
  container?: RegExp;
};

/** Les bundles qu'une cible peut toucher, AVANT fermeture des dépendances. */
export function selectBundles(infos: BundleInfo[], target: ExtractTarget): BundleInfo[] {
  return infos.filter((b) =>
    b.assets.some(
      (a) => target.name.test(assetName(a)) && (!target.container || target.container.test(a)),
    ),
  );
}

/** Extensions d'assets qui donnent chacune un fichier du même nom à l'extraction ;
 *  prefabs, atlas et polices n'en donnent pas forcément. */
const EXPORTED = /\.(bytes|png|jpe?g)$/i;

/**
 * Noms (minuscules) des fichiers qu'une cible DOIT produire : un par asset déclaré
 * par les bundles présents sur disque. AssetStudio rend le code 0 même quand il n'a
 * rien écrit : c'est la seule preuve d'une extraction complète.
 */
export function expectedOutputs(
  infos: BundleInfo[],
  target: ExtractTarget,
  dir = gamedata('files/bundles'),
): Set<string> {
  const names = new Set<string>();
  for (const b of selectBundles(infos, target)) {
    if (!existsSync(join(dir, b.filename))) continue; // non livré par ce client
    for (const a of b.assets)
      if (
        EXPORTED.test(a) &&
        target.name.test(assetName(a)) &&
        (!target.container || target.container.test(a))
      )
        names.add(assetName(a).toLowerCase());
  }
  return names;
}

/** Fermeture transitive sur `dependencies` (ordre du manifeste, sans doublon). */
export function closeOverDependencies(infos: BundleInfo[], selected: BundleInfo[]): BundleInfo[] {
  const byName = new Map(infos.map((b) => [b.name, b]));
  const out = new Map<string, BundleInfo>();
  const stack = [...selected];
  while (stack.length) {
    const b = stack.pop()!;
    if (out.has(b.name)) continue;
    out.set(b.name, b);
    for (const dep of b.dependencies ?? []) {
      const d = byName.get(dep);
      if (d) stack.push(d);
      // Une dépendance absente du manifeste n'est pas sur disque non plus :
      // rien à ouvrir, AssetStudio se comportait déjà ainsi sur le scan complet.
    }
  }
  return infos.filter((b) => out.has(b.name));
}

/** Sélection + fermeture, en un appel. */
export function bundlesFor(infos: BundleInfo[], target: ExtractTarget): BundleInfo[] {
  return closeOverDependencies(infos, selectBundles(infos, target));
}

/**
 * Empreinte d'un jeu de bundles : md5 de `filename:fileSize` triés. Les noms
 * sont content-addressed, donc un contenu qui change change le nom — pas
 * besoin de lire les fichiers. C'est ce que `extract` compare pour savoir si
 * une cible a quelque chose de neuf à extraire.
 */
export function bundlesSignature(bundles: BundleInfo[]): string {
  const parts = bundles.map((b) => `${b.filename}:${b.fileSize}`).sort();
  return createHash('md5').update(parts.join('\n')).digest('hex');
}

/**
 * Chemins absolus des bundles PRÉSENTS sur disque. Deux absences que tout
 * oppose, et qu'il ne faut donc pas traiter pareil :
 *
 *  - TAILLE ou CRC ≠ manifeste → la copie est coupée ou abîmée. C'est une
 *    corruption, on lève : AssetStudio sauterait le bundle en rendant le code 0
 *    (audit du 27/12/2026, DG-2). 2 s pour les 1 156 bundles des images.
 *  - FICHIER ABSENT → le client ne le livre pas. Le manifeste DÉCLARE plus que
 *    l'installation ne contient (constaté le 08/09/2026, jeu 1.4.16 : les polices
 *    `tmpfont` JP/CNSC/CNTC sont au manifeste et absentes du client Steam, qui
 *    n'embarque que la KR — le pull est fidèle, la source non plus ne les a
 *    pas). On les écarte, en le disant : c'est exactement ce que faisait le
 *    scan complet du dossier, qui ne voyait que les fichiers existants.
 *
 * Les dépendances tombent dans le second cas — un prefab d'UI dépend du bundle
 * de police, la fermeture le réclame, AssetStudio s'en passe sans broncher
 * (même raisonnement que la dépendance absente du manifeste, cf. plus haut).
 */
export function bundlePaths(bundles: BundleInfo[], dir = gamedata('files/bundles')): string[] {
  const truncated: string[] = [];
  const damaged: string[] = [];
  const unshipped: string[] = [];
  const paths: string[] = [];
  for (const b of bundles) {
    const p = join(dir, b.filename);
    if (!existsSync(p)) unshipped.push(b.name);
    else if (statSync(p).size !== b.fileSize) truncated.push(b.name);
    else if (b.packedcrc && crc32(readFileSync(p)) !== b.packedcrc) damaged.push(b.name);
    else paths.push(p);
  }
  if (truncated.length) {
    throw new Error(
      `${truncated.length} bundle(s) TRONQUÉ(S) sur disque ` +
        `(${truncated.slice(0, 3).join(', ')}${truncated.length > 3 ? ', …' : ''}) — relancer le pull.`,
    );
  }
  if (damaged.length) {
    throw new Error(
      `${damaged.length} bundle(s) ABÎMÉ(S) sur disque, bonne taille mais mauvais CRC ` +
        `(${damaged.slice(0, 3).join(', ')}${damaged.length > 3 ? ', …' : ''}) — ` +
        'les supprimer et relancer le pull.',
    );
  }
  if (unshipped.length) {
    const names = [...new Set(unshipped)];
    console.warn(
      `⚠ ${unshipped.length} bundle(s) du manifeste non livré(s) par ce client, ignoré(s) ` +
        `(${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''}).`,
    );
  }
  return paths;
}

/**
 * Dossier d'entrée d'une extraction : liens durs vers les bundles retenus,
 * rebâti à chaque passe. Un lien dur = le même fichier sous un autre nom sur le
 * même volume (`.gamedata` entier) — l'outil y voit un dossier ordinaire, sans
 * qu'un seul octet soit copié.
 *
 * Vit ICI et non dans `extract.ts` parce que `extract-audio.ts` en a besoin
 * aussi, et qu'`extract.ts` importe déjà `runAudio` de ce dernier : l'y laisser
 * aurait fait un cycle d'imports.
 */
export function stageBundles(key: string, bundles: BundleInfo[]): string {
  const dir = gamedata(`extracted/.input-${key}`);
  rmTree(dir);
  mkdirSync(dir, { recursive: true });
  for (const src of bundlePaths(bundles)) linkSync(src, join(dir, basename(src)));
  return dir;
}
