/**
 * paths — la RACINE de l'aire de travail brute (`.gamedata/` par défaut), en un
 * seul endroit.
 *
 * Deux sources de jeu depuis le 2026-08-26 : le client Steam (`pull-steam.ts`,
 * la source par défaut) et l'Android (LDPlayer, `pull-gamedata.ts`, le
 * SECOURS — `--source android`, racine `.gamedata-android/`). Elles produisent
 * EXACTEMENT la même arborescence (`files/bundles`, `apk/dumped`, `extracted`,
 * `parsed`…), donc tout l'aval (extract, convert, build, scripts python, admin)
 * tourne tel quel sur l'une ou l'autre — à condition de ne jamais coder
 * `.gamedata` en dur. C'est ce module qui porte la racine :
 *
 *   GAMEDATA_ROOT=.gamedata-android pnpm datagen:extract
 *
 * `refresh.ts --source android` pose la variable pour les étapes qu'il lance ;
 * les scripts python la lisent de la même façon (`os.environ['GAMEDATA_ROOT']`).
 *
 * `gamedata()` relit l'environnement À CHAQUE APPEL (pas de constante figée à
 * l'import) : `refresh.ts` choisit la source en tête de process, puis importe
 * dynamiquement les modules qui figent leurs chemins à l'import
 * (`const X = gamedata('…')`). Un module importé AVANT que la variable soit
 * posée garderait la racine par défaut — d'où l'import dynamique là-bas.
 *
 * `.gamedata/tools/` fait exception : l'outillage (AssetStudio, Il2CppDumper,
 * ilspycmd, ffmpeg) n'est pas de la donnée de jeu, il est PARTAGÉ entre les
 * sources — cf. `TOOLS_DIR`.
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Racine par défaut — celle du client Steam depuis la bascule du 26/08/2026. */
export const DEFAULT_GAMEDATA_ROOT = '.gamedata';
/** Racine que `refresh --source android` (le secours) pose quand `GAMEDATA_ROOT` n'est pas donnée. */
export const ANDROID_GAMEDATA_ROOT = '.gamedata-android';

/** Racine ABSOLUE de l'aire de travail courante (env `GAMEDATA_ROOT`, sinon le défaut). */
export function gamedataRoot(): string {
  return resolve(process.env.GAMEDATA_ROOT ?? DEFAULT_GAMEDATA_ROOT);
}

/** Chemin absolu sous la racine : `gamedata('files/bundles')`. */
export function gamedata(...segments: string[]): string {
  return resolve(gamedataRoot(), ...segments);
}

/**
 * Pool éditorial (`.editorial/`, gitignoré) : celui du dossier courant, sinon celui
 * du dépôt qui porte la racine gamedata. Un worktree n'a pas le sien ; son
 * `GAMEDATA_ROOT` pointe le `.gamedata` du dépôt principal, où le pool est voisin.
 */
export function editorialRoot(root = gamedataRoot(), cwd = process.cwd()): string {
  const local = resolve(cwd, '.editorial');
  return existsSync(local) ? local : resolve(dirname(root), '.editorial');
}

/**
 * Dossier de l'outillage : celui du dossier courant, sinon celui du dépôt qui porte
 * la racine gamedata (un worktree n'a pas de `.gamedata`). Toujours sous la racine
 * par défaut, même quand `GAMEDATA_ROOT` pointe une racine alternative.
 */
export function toolsDir(root = gamedataRoot(), cwd = process.cwd()): string {
  const local = resolve(cwd, DEFAULT_GAMEDATA_ROOT, 'tools');
  return existsSync(local) ? local : resolve(dirname(root), DEFAULT_GAMEDATA_ROOT, 'tools');
}

/** Outillage tiers, partagé entre sources (jamais sous une racine alternative). */
export const TOOLS_DIR = toolsDir();
