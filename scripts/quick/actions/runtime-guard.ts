/**
 * La copie R2 de `banner.json` / `events.json` est-elle connue de ce poste ?
 *
 * Ces fichiers se publient ENTIERS, dès l'enregistrement, avant tout `git push` :
 * un poste en retard d'un `git pull` retirait du site ce que l'autre PC venait de
 * publier (QK-4). La garde du disque local (`was`) n'en voit rien, l'écart est
 * chez R2. D'où, avant d'écrire quoi que ce soit : lire R2, et refuser s'il porte
 * une liste que ni ce disque ni l'historique git d'ici ne connaissent.
 *
 * L'historique et pas le seul disque : après une publication ratée ou un
 * `git pull` fusionné, R2 est EN RETARD sur ce poste, et c'est à cet
 * enregistrement de le rattraper. Limite acceptée : un retour de l'autre PC à une
 * ancienne liste, mot pour mot, passe pour ce retard.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getR2Object } from '@/lib/r2';
import { canonJson } from './common';
import { git, gitRaw } from './git';

/**
 * `etag` : connue, à rendre à la publication (écriture conditionnelle).
 * `foreign` : le refus à montrer. `unread` : R2 illisible, donc rien à comparer —
 * on enregistre ici sans publier à l'aveugle.
 */
export type RemoteCopy = { etag: string } | { foreign: string } | { unread: string };

/** Combien de versions committées on relit, de la plus récente à la plus ancienne. */
const HISTORY = 100;

const canon = (text: string): string => canonJson(JSON.parse(text));

function knownHere(remote: string, path: string, cwd: string): boolean {
  const wanted = canon(remote);
  const same = (text: string): boolean => {
    try {
      return canon(text) === wanted;
    } catch {
      return false; // version illisible (conflit committé…) : pas celle-là
    }
  };
  if (same(readFileSync(resolve(cwd, path), 'utf8'))) return true;
  const log = git(['log', `-n${HISTORY}`, '--format=%H', '--', path], cwd);
  return (
    log.ok &&
    log.out.split('\n').some((rev) => rev && same(gitRaw(['show', `${rev}:${path}`], cwd).out))
  );
}

/** `path` : le fichier curé ; sa clé R2 est `data/<nom>`. Ne jette jamais. */
export async function remoteCopy(
  path: string,
  read: typeof getR2Object = getR2Object,
  cwd = '.',
): Promise<RemoteCopy> {
  const name = path.slice(path.lastIndexOf('/') + 1);
  try {
    const remote = await read(`data/${name}`);
    if (!remote) return { unread: `data/${name} absent de R2` };
    if (knownHere(remote.body, path, cwd)) return { etag: remote.etag };
    return {
      foreign: `REFUSÉ — le site porte une version de ${name} que ce poste n’a pas, sans doute enregistrée sur l’autre PC : rien n’est écrit, la saisie reste à la page. « Pousser » là-bas, \`git pull --rebase\` ici, puis recharger.`,
    };
  } catch (e: unknown) {
    return { unread: `R2 illisible : ${e instanceof Error ? e.message : String(e)}` };
  }
}
