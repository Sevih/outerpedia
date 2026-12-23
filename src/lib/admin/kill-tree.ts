/**
 * Arrête une commande ET tout ce qu'elle a lancé : un hook git, rclone, l'étape
 * en cours d'une chaîne pnpm. L'arrêter seule laisserait ces petits-fils finir en
 * orphelins, alors que quick la dit arrêtée.
 *
 * Hors Windows, la commande part dans SON groupe de processus (`GROUPED`, à
 * passer en `detached`) et le signal vise le groupe. Windows n'en a pas :
 * `taskkill /T` descend l'arbre depuis la commande, qui doit donc être encore en
 * vie, et `/F` est le seul arrêt qu'une commande sans fenêtre reçoive. En
 * dernier recours, la poignée seule.
 */
import { spawn, type ChildProcess } from 'node:child_process';

export const GROUPED = process.platform !== 'win32';

export function killTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) {
    child.kill(signal);
    return;
  }
  if (GROUPED) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // Groupe déjà parti, ou jamais créé.
      child.kill(signal);
    }
    return;
  }
  // Déjà sortie : son numéro peut être celui d'un autre programme.
  if (child.exitCode !== null || child.signalCode !== null) return;
  // Sans attendre : `spawnSync` figerait le serveur le temps de l'arrêt.
  spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
    stdio: 'ignore',
    windowsHide: true,
  })
    .on('error', () => child.kill(signal))
    .on('close', (code) => {
      if (code !== 0) child.kill(signal);
    });
}
