/**
 * r2 — runner rclone minimal pour le bucket R2, PARTAGÉ par les bootstraps
 * (`datagen:tools`, `datagen:dump`), `assets:pull` et la synchro éditoriale
 * (`editorial:pull` / `editorial:push`).
 *
 * Réutilise EXACTEMENT le schéma de scripts/assets-push.mjs : connexion S3
 * anonyme `:s3:`, identifiants lus dans `.env.local` (parse maison, sans dépendance)
 * et passés à rclone par variables d'environnement. Aucune config rclone requise.
 *
 * Prérequis : rclone — voir `ensureRclone` pour la commande d'installation.
 */
import { spawn, spawnSync } from 'node:child_process';
import { loadEnvLocal } from './env';

export type R2Env = {
  R2_ENDPOINT: string;
  R2_BUCKET: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
};

/** Identifiants R2 requis, ou lève avec un message explicite. */
export function r2Env(): R2Env {
  const env = loadEnvLocal();
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
  if (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error(
      'R2_ENDPOINT / R2_BUCKET / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY requis dans .env.local',
    );
  }
  return { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY };
}

function ensureRclone(): void {
  if (spawnSync('rclone', ['version'], { stdio: 'ignore' }).status !== 0) {
    // Message d'installation PAR PLATEFORME : la chaîne tourne aussi sous Linux
    // depuis le 28/08/2026, et « winget » n'y veut rien dire.
    const how =
      process.platform === 'win32'
        ? 'winget install Rclone.Rclone'
        : process.platform === 'darwin'
          ? 'brew install rclone'
          : 'sudo dnf install rclone (ou apt install rclone)';
    throw new Error(`rclone introuvable — installe-le : ${how}`);
  }
}

/** L'environnement de rclone : les identifiants R2, aucun fichier de config. */
const rcloneEnv = (env: R2Env): NodeJS.ProcessEnv => ({
  ...process.env,
  // Aucun fichier de config, par construction : tout arrive par les
  // RCLONE_S3_* ci-dessous. Sans ce vide EXPLICITE, rclone cherche son
  // rclone.conf inexistant et log un NOTICE à chaque appel.
  RCLONE_CONFIG: '',
  RCLONE_S3_PROVIDER: 'Cloudflare',
  RCLONE_S3_ENDPOINT: env.R2_ENDPOINT,
  RCLONE_S3_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
  RCLONE_S3_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
});

const rcloneError = (code: number | null, args: string[]): Error =>
  new Error(`rclone a échoué (code ${code ?? '?'}) : rclone ${args.join(' ')}`);

/** `rclone <args>` avec les identifiants R2 en env. Lève si le code ≠ 0. */
export function rclone(args: string[], env: R2Env = r2Env()): void {
  ensureRclone();
  const res = spawnSync('rclone', args, { stdio: 'inherit', env: rcloneEnv(env) });
  if (res.status !== 0) throw rcloneError(res.status, args);
}

/**
 * Le même, sans bloquer le processus : un serveur (quick) l'appelle. Rejette si
 * le code ≠ 0. Un transfert muet s'arrête de lui-même (`--timeout` de rclone).
 */
export function rcloneAsync(args: string[], env: R2Env = r2Env()): Promise<void> {
  return new Promise((done, fail) => {
    ensureRclone();
    spawn('rclone', args, { stdio: 'inherit', env: rcloneEnv(env) })
      .on('error', fail)
      .on('close', (code) => (code === 0 ? done() : fail(rcloneError(code, args))));
  });
}

/** Options rclone communes aux transferts (jamais de listing du bucket entier). */
const TRANSFER_OPTS = ['--s3-no-check-bucket', '--transfers', '16', '--progress'];

/** Copie `:s3:BUCKET/<srcPrefix>` → `<destDir>` (récupération d'artefacts). */
export function r2Copy(srcPrefix: string, destDir: string, extra: string[] = []): void {
  const env = r2Env();
  rclone(['copy', `:s3:${env.R2_BUCKET}/${srcPrefix}`, destDir, ...TRANSFER_OPTS, ...extra], env);
}

/**
 * Copie `<srcDir>` → `:s3:BUCKET/<destPrefix>` (dépôt d'artefacts).
 *
 * Sans bloquer : quick l'appelle dans son serveur (ajout d'une BD).
 *
 * `copy`, JAMAIS `sync` : on ne supprime rien à distance. Le miroir destructif
 * serait une arme braquée sur le pool — un push depuis une machine au pool
 * partiel effacerait le reste (cf. la synchro éditoriale, où les deux machines
 * divergent par construction).
 */
export async function r2Upload(
  srcDir: string,
  destPrefix: string,
  extra: string[] = [],
): Promise<void> {
  const env = r2Env();
  await rcloneAsync(
    ['copy', srcDir, `:s3:${env.R2_BUCKET}/${destPrefix}`, ...TRANSFER_OPTS, ...extra],
    env,
  );
}
