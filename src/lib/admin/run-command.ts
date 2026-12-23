/**
 * Une commande lancée SANS figer le serveur : `spawnSync` arrête tout — la page,
 * les autres gestes, « Quitter » — le temps d'un push ou d'un envoi R2. Pas de
 * shell, pas de terminal (`GIT_TERMINAL_PROMPT=0` : un git qui demanderait un
 * identifiant échoue au lieu d'attendre une saisie que personne ne voit), et un
 * délai au bout duquel la commande et ce qu'elle a lancé sont arrêtées.
 *
 * Ne jette jamais : tout échec est rendu.
 */
import { spawn } from 'node:child_process';
import { GROUPED, killTree } from './kill-tree';

export interface CommandResult {
  ok: boolean;
  /** `null` : pas lancée, ou arrêtée au délai. */
  code: number | null;
  stdout: string;
  stderr: string;
  /** Pourquoi il n'y a pas de code : commande introuvable, délai dépassé. */
  error?: string;
}

export interface CommandOptions {
  /** Au-delà, la commande est arrêtée. */
  timeoutMs: number;
  cwd?: string;
  /** Ajouté à l'environnement du serveur. */
  env?: Record<string, string | undefined>;
}

export function runCommand(
  command: string,
  args: readonly string[],
  { timeoutMs, cwd, env }: CommandOptions,
): Promise<CommandResult> {
  return new Promise((done) => {
    let stdout = '';
    let stderr = '';
    let late = false;
    const child = spawn(command, [...args], {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: GROUPED,
    });
    const timer = setTimeout(() => {
      late = true;
      killTree(child, 'SIGKILL');
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (s: string) => (stdout += s));
    child.stderr.setEncoding('utf8').on('data', (s: string) => (stderr += s));
    child.on('error', (e) => {
      clearTimeout(timer);
      done({ ok: false, code: null, stdout, stderr, error: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (late)
        done({
          ok: false,
          code: null,
          stdout,
          stderr,
          error: `arrêtée après ${Math.round(timeoutMs / 1000)} s sans réponse`,
        });
      else done({ ok: code === 0, code, stdout, stderr });
    });
  });
}
