/**
 * pull-steam — synchronise les données du CLIENT STEAM vers la racine gamedata,
 * en INCRÉMENTAL. Pendant Windows de `pull-gamedata.ts` (LDPlayer/adb) : même
 * arborescence en sortie, donc même aval.
 *
 *   <install>/OUTERPLANE_Data/StreamingAssets/bundles/   → <root>/files/bundles/
 *   <install>/OUTERPLANE_Data/Managed/Assembly-CSharp.dll → <root>/files/managed/
 *
 * Le second est le pendant de `files/il2cpp/Metadata/global-metadata.dat` côté
 * Android : le fichier que `refresh` suit pour dire « le CODE a changé ». Mono
 * n'a pas de metadata à part — le DLL EST le code.
 *
 * Détection des changements (même doctrine que le pull Android) :
 *  - bundles content-addressed (nom = 32 hexa = hash du contenu) : signature =
 *    taille — un fichier modifié change de nom, donc est forcément recopié ;
 *  - tout le reste (`manifest.dat`, `crc.txt`, le DLL) : signature = md5 du
 *    contenu — un changement à taille identique est quand même vu.
 * On supprime en local ce qui n'existe plus côté jeu, sous le même garde-fou
 * anti-purge (`massDeleteGuard`) : une source vide ou tronquée ne doit jamais
 * vider le miroir.
 *
 * Prérequis : le jeu Steam installé ET lancé au moins une fois depuis le dernier
 * patch (il se patche EN PLACE au lancement — `steam.ts`). Il peut tourner
 * pendant le pull : on ne fait que lire.
 *
 * JAMAIS DE RECUL (B78, 29/11/2026). `.gamedata` voyage entre les deux PC de
 * Sevih par Syncthing : un poste dont le jeu n'a pas été lancé depuis un patch
 * remettrait les anciens bundles, effacerait les nouveaux, et la synchro
 * propagerait ce recul à l'autre PC. Après chaque pull réussi, on pose donc une
 * EMPREINTE DE SOURCE à la racine gamedata (`.pull-source.json` : `buildId`,
 * `resVersion`, `appVersion`, date, machine) ; avant chaque pull, `pullGuard`
 * compare le client du poste à cette empreinte sur les deux canaux de mise à
 * jour du jeu (le `buildid` Steam ; la version des ressources, que le client
 * bouge seul au lancement entre deux builds) et SAUTE le pull d'un client plus
 * ancien. `--allow-older` le force, pour un retour en arrière voulu ; `--force`
 * de `refresh` ne le fait pas (il force la régénération, pas un recul).
 *
 * Usage :
 *   pnpm datagen:pull                  # bundles + managed (racine .gamedata)
 *   pnpm datagen:pull --allow-older    # accepte un client plus ancien que .gamedata
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { walkFiles } from '../lib/fs';
import { isMain } from '../lib/is-main';
import { gamedata } from '../lib/paths';
import { compareBuildId, compareVersion, type Order } from '../lib/version';
import { bundleVersion } from './dump-steam';
import { massDeleteGuard, type PullResult } from './pull-gamedata';
import {
  findSteamInstall,
  installedResVersion,
  manifestResVersion,
  type SteamInstall,
} from './steam';

// Chemins relus À CHAQUE APPEL (pas figés à l'import) : les tests pointent
// `GAMEDATA_ROOT` sur un dossier temporaire après avoir importé ce module.
const localRoot = (): string => gamedata('files');
/**
 * L'empreinte de source vit à la RACINE gamedata (à côté de `.refresh-stamp`),
 * pas sous `files/` : `inputSignature` de `refresh.ts` parcourt tout `files/`,
 * et une empreinte qui change de taille d'une machine à l'autre y déclencherait
 * une régénération à chaque pull.
 */
export const pullSourcePath = (): string => gamedata('.pull-source.json');

/** Un bundle content-addressed : son nom est le hash de son contenu. */
export const isContentAddressed = (rel: string): boolean => /^[0-9a-f]{32}$/.test(rel);

/** Signature d'un fichier : taille si content-addressed, md5 sinon. */
function signature(abs: string, rel: string): string {
  return isContentAddressed(rel)
    ? String(statSync(abs).size)
    : createHash('md5').update(readFileSync(abs)).digest('hex');
}

/** { chemin relatif (séparateur `/`) → signature } d'un dossier, récursif. */
function signatures(baseDir: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(baseDir)) return map;
  walkFiles(baseDir, (abs, rel) => map.set(rel, signature(abs, rel)));
  return map;
}

/**
 * Diff PUR entre source et miroir : ce qu'il faut copier (absent ou signature
 * différente) et ce qu'il faut supprimer (plus dans la source). Testable.
 */
export function syncPlan(
  source: Map<string, string>,
  local: Map<string, string>,
): { toCopy: string[]; toDelete: string[] } {
  const toCopy = [...source].filter(([rel, sig]) => local.get(rel) !== sig).map(([rel]) => rel);
  const toDelete = [...local.keys()].filter((rel) => !source.has(rel));
  return { toCopy, toDelete };
}

/** Miroir d'un dossier (ou d'un fichier seul) de la source vers `files/<sub>`. */
function syncDir(label: string, srcDir: string, sub: string, only?: string[]): boolean {
  const localDir = join(localRoot(), sub);
  mkdirSync(localDir, { recursive: true });

  const source = only
    ? new Map(only.map((rel) => [rel, signature(join(srcDir, rel), rel)]))
    : signatures(srcDir);
  if (source.size === 0) {
    throw new Error(
      `${label} : source vide (${srcDir}) — le jeu a-t-il été lancé au moins une fois ?`,
    );
  }
  const local = signatures(localDir);
  const { toCopy, toDelete } = syncPlan(source, local);

  if (toCopy.length === 0 && toDelete.length === 0) {
    console.log(`✓ ${label} : à jour (${source.size} fichiers)`);
    return false;
  }
  const refusal = massDeleteGuard({
    localSize: local.size,
    toDelete: toDelete.length,
    toPull: toCopy.length,
  });
  if (refusal) throw new Error(`${label} : ${refusal}`);
  console.log(`↻ ${label} : ${toCopy.length} à copier, ${toDelete.length} à supprimer`);

  let done = 0;
  for (const rel of toCopy) {
    const dest = join(localDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(srcDir, rel), dest);
    if (++done % 200 === 0 || done === toCopy.length) {
      process.stdout.write(`  ${done}/${toCopy.length} copié(s)…\r`);
    }
  }
  if (toCopy.length) process.stdout.write('\n');
  for (const rel of toDelete) rmSync(join(localDir, rel), { force: true });
  return true;
}

/** Ce que l'empreinte de source retient du client tiré. */
export type PullSource = {
  buildId: string | null;
  resVersion: string | null;
  appVersion: string | null;
  /** ISO 8601, heure du pull. */
  pulledAt: string;
  /** `os.hostname()` du poste qui a tiré. */
  machine: string;
};

/** Ce que la garde sait du client du poste. */
export type ClientVersion = { buildId: string | null; resVersion: string | null };

export type PullGuard =
  | { pull: true; warnings: string[] }
  | { pull: false; reason: 'older' | 'mixed'; message: string; warnings: string[] };

const shown = (v: string | null | undefined): string => v || '?';

/**
 * Décision PURE « peut-on tirer ce client sur ce `.gamedata` ? », testée sans jeu.
 *
 * Avec empreinte, deux signaux — le `buildId` (entier) et la `resVersion`
 * (version à segments) :
 *  - plus récent ou égal sur les deux → pull ;
 *  - plus ancien sur l'un, pas plus récent sur l'autre → SAUTÉ ('older') ;
 *  - plus récent sur l'un, plus ancien sur l'autre → SAUTÉ ('mixed') : aucun
 *    des deux n'est complet, il faut lancer le jeu sur ce poste.
 * Un signal illisible d'un côté (`buildId` absent hors Steam, version
 * « inconnue ») ne compte pas, avec un avertissement : on juge sur l'autre, et
 * sans aucun signal lisible on tire comme avant — jamais bloquer un poste sur
 * une donnée absente.
 *
 * Sans empreinte (premier pull, ou miroir antérieur à la garde) : repli sur la
 * `resVersion` du `manifest.dat` déjà dans le miroir ; plus ancienne → sauté,
 * sinon pull (et l'empreinte sera posée).
 */
export function pullGuard(i: {
  client: ClientVersion;
  stamp: PullSource | null;
  mirrorResVersion: string | null;
}): PullGuard {
  const { client, stamp, mirrorResVersion } = i;
  const here = `${shown(client.buildId)}/${shown(client.resVersion)}`;
  const warnings: string[] = [];

  if (!stamp) {
    const res = compareVersion(client.resVersion, mirrorResVersion);
    if (res === null) {
      warnings.push(
        `version des ressources illisible (client ${shown(client.resVersion)}, .gamedata ${shown(mirrorResVersion)}) — pull sans garde.`,
      );
      return { pull: true, warnings };
    }
    if (res < 0) {
      return {
        pull: false,
        reason: 'older',
        message: `client de ce poste ${here} < .gamedata ?/${mirrorResVersion} (manifest.dat du miroir, sans empreinte de source) : pull sauté`,
        warnings,
      };
    }
    return { pull: true, warnings };
  }

  const signals: [string, Order | null][] = [
    ['buildId', compareBuildId(client.buildId, stamp.buildId)],
    ['resVersion', compareVersion(client.resVersion, stamp.resVersion)],
  ];
  const known: Order[] = [];
  for (const [name, order] of signals) {
    if (order === null) {
      const [a, b] =
        name === 'buildId'
          ? [client.buildId, stamp.buildId]
          : [client.resVersion, stamp.resVersion];
      warnings.push(
        `${name} illisible (client ${shown(a)}, .gamedata ${shown(b)}) — signal ignoré.`,
      );
    } else known.push(order);
  }
  if (known.length === 0) {
    warnings.push('aucun signal de version lisible — pull sans garde.');
    return { pull: true, warnings };
  }
  const older = known.includes(-1);
  const newer = known.includes(1);
  const there = `.gamedata ${shown(stamp.buildId)}/${shown(stamp.resVersion)} (tiré sur ${stamp.machine || '?'}, ${stamp.pulledAt || '?'})`;
  if (older && newer) {
    return {
      pull: false,
      reason: 'mixed',
      message: `client de ce poste ${here} et ${there} : chacun en avance sur un canal, aucun n'est complet — lance le jeu sur ce poste. Pull sauté`,
      warnings,
    };
  }
  if (older) {
    return {
      pull: false,
      reason: 'older',
      message: `client de ce poste ${here} < ${there} : pull sauté`,
      warnings,
    };
  }
  return { pull: true, warnings };
}

/** L'empreinte de source du miroir ; `null` si absente ou illisible (→ repli). */
export function readPullSource(): PullSource | null {
  const path = pullSourcePath();
  if (!existsSync(path)) return null;
  try {
    const raw = JSON.parse(readFileSync(path, 'utf-8')) as Partial<PullSource>;
    if (!raw || typeof raw !== 'object') return null;
    return {
      buildId: raw.buildId ?? null,
      resVersion: raw.resVersion ?? null,
      appVersion: raw.appVersion ?? null,
      pulledAt: raw.pulledAt ?? '',
      machine: raw.machine ?? '',
    };
  } catch {
    console.warn(`  ⚠ ${path} illisible — repli sur le manifest.dat du miroir.`);
    return null;
  }
}

export type PullOptions = {
  /** Tirer même un client plus ancien que `.gamedata` (retour en arrière voulu). */
  allowOlder?: boolean;
  /** Version applicative du client, pour l'empreinte (défaut : `bundleVersion`, via UnityPy). */
  readAppVersion?: (install: SteamInstall) => string;
};

/**
 * Synchronise `files/` depuis le client Steam. Ne lève PAS si le jeu est
 * introuvable : `{ changed: false, devicePresent: false }`, pour que `refresh`
 * saute la source comme il saute LDPlayer éteint. Un client plus ancien que
 * `.gamedata` (cf. `pullGuard`) : rien copié ni supprimé, `changed: false`.
 */
export async function pull(
  install: SteamInstall | null = findSteamInstall(),
  opts: PullOptions = {},
): Promise<PullResult> {
  if (!install) {
    console.log('⚠ OUTERPLANE (Steam) introuvable — pull ignoré.');
    return { changed: false, devicePresent: false };
  }
  console.log(`🎮 Steam : ${install.root}${install.buildId ? ` (build ${install.buildId})` : ''}`);

  const client: ClientVersion = {
    buildId: install.buildId,
    resVersion: installedResVersion(install),
  };
  const stamp = readPullSource();
  const guard = pullGuard({
    client,
    stamp,
    mirrorResVersion: manifestResVersion(join(localRoot(), 'bundles', 'manifest.dat')),
  });
  for (const w of guard.warnings) console.warn(`  ⚠ ${w}`);
  if (!guard.pull) {
    if (!opts.allowOlder) {
      console.warn(`⏭  ${guard.message}.`);
      console.warn(
        '   Lance le jeu sur ce poste (il se patche au lancement), ou --allow-older pour un retour en arrière voulu.',
      );
      return { changed: false, devicePresent: true };
    }
    console.warn(`⚠  --allow-older : ${guard.message} — pull QUAND MÊME (recul voulu).`);
  }

  let changed = false;
  changed = syncDir('bundles', install.bundlesDir, 'bundles') || changed;
  changed =
    syncDir('managed', dirname(install.assemblyDll), 'managed', ['Assembly-CSharp.dll']) || changed;

  // Empreinte réécrite seulement quand le client tiré n'est plus celui qu'elle
  // nomme : un pull « à jour » ne la touche pas, et deux PC qui tirent le même
  // client ne se la disputent pas dans Syncthing (fichier en conflit). Elle
  // garde ainsi la machine et la date où CETTE version est arrivée.
  if (!stamp || stamp.buildId !== client.buildId || stamp.resVersion !== client.resVersion) {
    const next: PullSource = {
      ...client,
      appVersion: (opts.readAppVersion ?? ((x) => bundleVersion(x.globalGameManagers)))(install),
      pulledAt: new Date().toISOString(),
      machine: hostname(),
    };
    writeFileSync(pullSourcePath(), `${JSON.stringify(next, null, 2)}\n`);
    console.log(
      `✏ empreinte de source : ${shown(next.buildId)}/${shown(next.resVersion)} (jeu ${next.appVersion}, ${next.machine}).`,
    );
  }

  console.log('✅ Sync terminée.');
  return { changed, devicePresent: true };
}

// Exécution directe (`pnpm datagen:pull`).
if (isMain(import.meta.url)) {
  pull(findSteamInstall(), { allowOlder: process.argv.includes('--allow-older') }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
