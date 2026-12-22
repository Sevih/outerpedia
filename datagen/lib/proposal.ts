/**
 * proposal — la PROPOSITION (`data/extracted/`) ne contient que ce que le dernier
 * build a écrit, plus les copies d'essai de promote.
 */
import { existsSync, rmSync } from 'node:fs';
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
