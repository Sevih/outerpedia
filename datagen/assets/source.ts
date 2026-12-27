/**
 * INDEX des images extraites du JEU (`.gamedata/extracted/images`, produit par
 * `pnpm datagen:extract images` via AssetStudio).
 *
 * Les sprites sortent rangés par container Unity mais leurs NOMS de fichiers
 * sont les clés stables du jeu (CT_2000001, IG_Buff_Dot_Burn…). On indexe donc
 * par basename. Un même nom peut exister dans plusieurs containers (common /
 * re_common…) : choix DÉTERMINISTE = premier chemin en ordre trié.
 *
 * Quand un MÊME dossier porte plusieurs sprites du même nom, AssetStudio en nomme
 * un `X.png` et les autres `X_#<pathID>.png`, et lequel garde le nom nu change
 * d'une extraction à l'autre. On choisit donc par le CONTENU : le plus gros
 * fichier, puis l'empreinte la plus petite.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { walkFiles } from '../lib/fs';
import { gamedata } from '../lib/paths';

export const GAME_IMAGES_DIR = gamedata('extracted/images');
/** Les sprites d'items du jeu (`TI_*`), tels qu'AssetStudio les range (`-g containerFull`). */
export const ITEM_SPRITE_DIR = resolve(
  GAME_IMAGES_DIR,
  'assets/editor/resources/sprite/at_thumbnailitemruntime',
);

export type ImageIndex = Map<string, string>;

/** Le fichier choisi parmi des homonymes, quel que soit le nom que chacun a reçu. */
function steadiest(files: string[]): string {
  const sized = files.map((file) => ({ file, size: statSync(file).size }));
  const max = Math.max(...sized.map((f) => f.size));
  const biggest = sized.filter((f) => f.size === max);
  if (biggest.length === 1) return biggest[0].file;
  return biggest
    .map(({ file }) => ({
      file,
      sha: createHash('sha256').update(readFileSync(file)).digest('hex'),
    }))
    .sort((a, b) => (a.sha < b.sha ? -1 : 1))[0].file;
}

/** Construit l'index basename (sans extension, minuscule) → chemin absolu. */
export function buildImageIndex(dir = GAME_IMAGES_DIR): ImageIndex {
  const index: ImageIndex = new Map();
  const twins = new Map<string, string[]>();
  if (!existsSync(dir)) return index;

  // Parcours partagé (lib/fs), TRIÉ : « premier trié gagne » — le tri rend
  // l'index déterministe quel que soit l'ordre du FS.
  walkFiles(
    dir,
    (full, rel) => {
      const name = rel.split('/').pop()!;
      if (!/\.png$/i.test(name)) return;
      const twin = /^(.*)_#\d+\.png$/i.exec(full);
      if (twin) twins.set(`${twin[1]}.png`, [...(twins.get(`${twin[1]}.png`) ?? []), full]);
      const key = name.replace(/\.png$/i, '').toLowerCase();
      if (!index.has(key)) index.set(key, full); // premier trié gagne
    },
    { sorted: true },
  );
  for (const [key, full] of index) {
    const others = twins.get(full);
    if (others) index.set(key, steadiest([full, ...others]));
  }
  return index;
}

/** Premier candidat présent dans l'index (basenames, insensible à la casse). */
export function findImage(index: ImageIndex, candidates: string[]): string | undefined {
  for (const c of candidates) {
    const hit = index.get(c.toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}
