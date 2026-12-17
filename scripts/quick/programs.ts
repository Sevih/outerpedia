/**
 * programs — trouver un programme du poste que quick lance (le navigateur qui
 * imprime le rapport mensuel, Thunderbird qui ouvre son mail). Rien n'est installé ni téléchargé : une variable de
 * `.env.local` donne son chemin, sinon les emplacements d'usage.
 */
import { existsSync } from 'node:fs';
import { posix, win32 } from 'node:path';
import type { Env } from './claude-draft';

export interface Program {
  /** Comment le nommer dans un message. */
  label: string;
  /** La variable qui porte son chemin. */
  variable: string;
  /** Ses noms de commande, cherchés dans le PATH (Linux). */
  commands: readonly string[];
  /** Ses emplacements sous les dossiers de programmes (Windows). */
  windows: readonly string[];
}

export const BROWSER: Program = {
  label: 'navigateur (Chrome, Chromium ou Edge)',
  variable: 'QUICK_BROWSER',
  commands: [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    'microsoft-edge',
  ],
  windows: ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe'],
};

export const THUNDERBIRD: Program = {
  label: 'Thunderbird',
  variable: 'QUICK_THUNDERBIRD',
  commands: ['thunderbird'],
  windows: ['Mozilla Thunderbird\\thunderbird.exe'],
};

/** Le chemin du programme ; introuvable, une erreur qui dit quoi poser. */
export function findProgram(
  { label, variable, commands, windows }: Program,
  env: Env = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): string {
  const set = env[variable]?.trim();
  if (set) {
    if (exists(set)) return set;
    throw new Error(`${label} : ${variable} pointe un fichier absent (${set})`);
  }
  const candidates =
    platform === 'win32'
      ? windows.flatMap((path) =>
          [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((dir) =>
            dir ? [win32.join(dir, path)] : [],
          ),
        )
      : commands.flatMap((name) =>
          (env.PATH ?? '').split(':').flatMap((dir) => (dir ? [posix.join(dir, name)] : [])),
        );
  const found = candidates.find(exists);
  if (found) return found;
  throw new Error(
    `${label} introuvable sur ce poste : pose son chemin dans ${variable} (.env.local)`,
  );
}
