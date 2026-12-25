/**
 * run — ce que lance `pnpm quick`.
 *
 * Linux : le serveur, dans ce processus ; « Relancer » lance lui-même son
 * successeur (`restart.ts`).
 *
 * Windows : ce processus reste et tient le serveur en ENFANT. Un quick qui
 * lancerait son successeur le tuerait en sortant (libuv met les enfants directs
 * d'un node dans un job que Windows ferme avec lui) : il sort donc avec
 * `RESTART_EXIT_CODE`, et c'est d'ici que le suivant part, dans la même
 * console. Arrêter ce processus arrête aussi quick, par le même job.
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { startQuick } from './restart';

// Rien que du branchement : la décision et la boucle sont dans `startQuick`, testé.
void startQuick({
  execPath: process.execPath,
  execArgv: process.execArgv,
  argv: [process.execPath, resolve(import.meta.dirname, 'server.ts'), ...process.argv.slice(2)],
  env: process.env,
  cwd: process.cwd(),
  spawn,
  load: () => import('./server'),
  exit: (code) => process.exit(code),
  say: (line) => console.error(line),
});
