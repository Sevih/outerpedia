/**
 * proposal — la PROPOSITION (`data/extracted/`) ne contient que ce que le dernier
 * build a écrit, plus les copies d'essai de promote.
 */
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildGameVersion, type GameVersion } from '../generators/game-version';
import { walkFiles } from './fs';

/**
 * Copies d'essai posées à côté de la proposition (`promote-<hash>/`, gardées pour
 * les comparer ou les faire valider par un lecteur) : jamais une proposition. Sans
 * ce filtre, un promote complet les écrivait dans `data/generated/`.
 */
export const isTrialCopy = (rel: string): boolean => /^promote-[^/]+\//.test(rel);

/**
 * Retire de `dir` les JSON que le build n'a pas écrits (`written`, chemins relatifs
 * en `/`) et rend leur liste. Un fichier que le code ne produit plus serait sinon
 * promu encore, et jamais signalé « validé sans équivalent extrait ».
 */
export function pruneProposal(dir: string, written: ReadonlySet<string>): string[] {
  if (!existsSync(dir)) return [];
  const ghosts: string[] = [];
  walkFiles(dir, (abs, rel) => {
    if (!rel.endsWith('.json') || written.has(rel) || isTrialCopy(rel)) return;
    rmSync(abs);
    ghosts.push(rel);
  });
  return ghosts.sort();
}

/**
 * Pourquoi la proposition `dir` est PÉRIMÉE face à la racine gamedata `root`, ou
 * `null` si elle est à jour (ou sans gamedata pour en juger). Un build réécrit tous
 * ses fichiers : le plus ANCIEN date le dernier build, même si `sync-derived` a
 * rafraîchi `solver/` depuis. En face, ce que le patch renouvelle : les tables
 * converties, le manifeste, le dump.
 *
 * Les dates ne suffisent pas entre deux PC : Syncthing livre un patch à sa date
 * d'origine, donc parfois « plus vieux » qu'un build fait avant son arrivée. La
 * version du build est donc comparée d'abord à celle du manifeste.
 */
export function staleProposal(dir: string, root: string): string | null {
  const versionFile = join(dir, 'game-version.json');
  const game = buildGameVersion(join(root, 'files/bundles/manifest.dat'));
  if (game && existsSync(versionFile)) {
    const { resVersion } = JSON.parse(readFileSync(versionFile, 'utf8')) as GameVersion;
    if (resVersion !== game.resVersion)
      return `${dir} vient du jeu ${resVersion}, le jeu extrait est en ${game.resVersion}`;
  }
  let built = { at: Infinity, rel: '' };
  walkFiles(dir, (abs, rel) => {
    if (!rel.endsWith('.json') || isTrialCopy(rel)) return;
    const at = statSync(abs).mtimeMs;
    if (at < built.at) built = { at, rel };
  });
  const parsed = join(root, 'parsed');
  const sources = [
    ...(existsSync(parsed)
      ? readdirSync(parsed)
          .filter((f) => f.endsWith('.json'))
          .map((f) => `parsed/${f}`)
      : []),
    'files/bundles/manifest.dat',
    'apk/dumped/dump.cs',
  ];
  let source = { at: -Infinity, rel: '' };
  for (const rel of sources) {
    const at = statSync(join(root, rel), { throwIfNoEntry: false })?.mtimeMs;
    if (at !== undefined && at > source.at) source = { at, rel };
  }
  if (built.at >= source.at) return null;
  const day = (ms: number): string => new Date(ms).toLocaleString('fr-FR');
  return (
    `${dir} est plus vieux que le jeu extrait : ${built.rel} du ${day(built.at)}, ` +
    `${source.rel} du ${day(source.at)}`
  );
}
