/**
 * Le socle des gestes de la section « Patch » de quick : le verrou d'un seul
 * travail à la fois, et le lanceur d'une commande dont la sortie est relayée
 * ligne à ligne. `scripts/quick/patch.ts` les monte (journal, « Arrêter »).
 *
 * Deux garanties :
 *  - PAS de shell : la commande et ses arguments vont tels quels à `spawn`, rien
 *    de ce qui vient de la page n'est interpolé dans une chaîne ;
 *  - UN SEUL travail à la fois (`acquirePatchJob`) : la promotion réécrit
 *    `data/generated`, le commit le lit et l'enregistre, le push l'envoie.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createLineSplitter, stripAnsi } from './patch-commands';

/**
 * Le verrou vit sur `globalThis` : en dev, Next recharge les modules à chaud et
 * compile chaque route à part — une variable de module serait remise à zéro, ou
 * dédoublée entre `promote`, `commit` et `push`, pendant qu'un travail tourne.
 */
const SLOT = Symbol.for('outerpedia.admin.patch-job');
const slot = globalThis as unknown as Record<symbol, string | undefined>;

/** Libellé du travail en cours, s'il y en a un. */
export const runningPatchJob = (): string | undefined => slot[SLOT];

/**
 * Prend le verrou pour `label`. Rend la fonction qui le relâche (sans effet au
 * second appel), ou `null` si un travail tourne déjà.
 */
export function acquirePatchJob(label: string): (() => void) | null {
  if (slot[SLOT] !== undefined) return null;
  slot[SLOT] = label;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    slot[SLOT] = undefined;
  };
}

/** Un script du `package.json` que quick sait lancer : `tsx <fichier>`, rien d'autre. */
const TSX_SCRIPT = /^tsx (\S+)$/;

/**
 * Un script du `package.json` (`['datagen:promote', '--apply']`) SANS shell ni
 * pnpm : node, la CLI de tsx, le fichier du script, comme `datagen/refresh.ts`
 * lance ses étapes. `spawn` ne trouve pas pnpm sous Windows : c'est un `.cmd`
 * dans le PATH, et `npm_execpath` y est absent (démarrage automatique) ou un
 * `.exe` qui n'est pas pnpm lui-même (pnpm 12).
 *
 * Lève sur un script inconnu, ou qui n'est plus un simple `tsx <fichier>`.
 */
export function scriptInvocation(
  [name, ...args]: readonly string[],
  scripts: Record<string, string | undefined> = packageScripts(),
  execPath: string = process.execPath,
): { command: string; args: string[] } {
  const file = TSX_SCRIPT.exec(scripts[name] ?? '')?.[1];
  if (!file) throw new Error(`script « ${name} » : « tsx <fichier> » attendu dans package.json.`);
  return { command: execPath, args: ['node_modules/tsx/dist/cli.mjs', file, ...args] };
}

const packageScripts = (): Record<string, string | undefined> =>
  (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;

/** Ce qu'une commande lancée a rendu : son code de sortie et sa sortie standard. */
export interface LaunchResult {
  /** `null` si la commande n'a pas pu être lancée (cf. `error`) ou a été tuée. */
  code: number | null;
  stdout: string;
  error?: string;
}

/**
 * Lance UNE commande et attend sa fin. Le vrai lanceur (`spawnLauncher`) relaie
 * aussi la sortie dans le journal ; les tests en injectent un factice.
 */
export type PatchLauncher = (command: string, args: readonly string[]) => Promise<LaunchResult>;

/**
 * L'environnement des commandes : celui du serveur, plus `GIT_TERMINAL_PROMPT=0`.
 * Elles héritent du terminal du serveur de dev, et git y demande ses
 * identifiants en direct (`/dev/tty`, pas stdin) : un `git fetch` ou un
 * `git push` y attendrait une saisie que la page ne voit pas, verrou tenu. Avec
 * la variable il échoue aussitôt, et son message part dans le journal. Posée
 * pour TOUTES les commandes : `pnpm commit` lance lui-même des `git fetch`.
 */
const patchEnv = (base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => ({
  ...base,
  GIT_TERMINAL_PROMPT: '0',
});

/**
 * Le lanceur réel : `spawn` sans shell, à la racine du dépôt, avec
 * l'environnement du serveur (`patchEnv`) ; stdout et stderr vont, mêlés, dans
 * le journal. `spawnFn` n'est remplacé que par les tests.
 */
export const spawnLauncher =
  (say: (line: string) => void, spawnFn: typeof spawn = spawn): PatchLauncher =>
  (command, args) =>
    new Promise((resolve) => {
      let stdout = '';
      try {
        const child = spawnFn(command, [...args], {
          cwd: process.cwd(),
          env: patchEnv(),
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        for (const out of [child.stdout, child.stderr]) {
          const lines = createLineSplitter((line) => say(stripAnsi(line)));
          out.setEncoding('utf8');
          out.on('data', lines.push);
          out.on('end', lines.flush);
        }
        child.stdout.on('data', (chunk: string) => {
          stdout += chunk;
        });
        child.on('error', (e) => resolve({ code: null, stdout, error: e.message }));
        child.on('close', (code) => resolve({ code, stdout }));
      } catch (e) {
        resolve({ code: null, stdout, error: (e as Error).message });
      }
    });
