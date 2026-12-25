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
import { RESTART_MARK, keepRunning } from './restart';

/** Un serveur, jusqu'à sa sortie : son code. */
const serve = (restarted: boolean): Promise<number> =>
  new Promise((done) => {
    const child = spawn(
      process.execPath,
      [...process.execArgv, resolve(import.meta.dirname, 'server.ts'), ...process.argv.slice(2)],
      {
        env: restarted ? { ...process.env, [RESTART_MARK]: '1' } : process.env,
        stdio: 'inherit',
      },
    );
    child.once('error', (e) => {
      console.error(`quick : lancement impossible — ${e.message}`);
      done(1);
    });
    child.once('exit', (code) => done(code ?? 1));
  });

// Pas d'`await` ici : tsx compile ce dépôt en CommonJS, qui le refuse hors d'une fonction.
if (process.platform === 'win32') void keepRunning(serve).then((code) => process.exit(code));
else void import('./server');
