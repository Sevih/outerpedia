/**
 * COLLECTE AUDIO — peuple `.assets-staging/audio/bgm` avec les mp3 de l'OST,
 * pour que `assets:push` les envoie sur R2 (le push parcourt tout le staging).
 * Même étage que la collecte d'images : pool extrait du JEU → staging → push.
 *
 * Source = pool audio extrait NATIVEMENT ici (`pnpm datagen:extract-audio` →
 * `.gamedata/extracted/audio/bgm`, produit par la chaîne datamine côté worker).
 * Plus aucune dépendance à l'ancien repo. Le pool est déjà l'ensemble BGM curé (la
 * regex de familles de l'extracteur filtre) : on copie TOUT, aucun orphelin.
 *
 * On copie tout (pas de filtrage par le mapping) pour que de NOUVELLES pistes
 * atterrissent en staging et soient découvertes par `pnpm datagen:build` ; le
 * mapping est DÉRIVÉ du pool, pas l'inverse.
 *
 * Idempotent : ne recopie qu'un fichier absent, de taille différente ou dont la
 * SOURCE a changé (à débit constant, une piste retouchée peut garder sa taille).
 * Les empreintes de source du pool (`bgm-sources.json`, cf. extract-audio) suivent
 * dans `.assets-staging/.audio-sources.json`, par clé R2 : `assets:push` les
 * compare à la place des octets, qui changent avec le ffmpeg du poste.
 *
 * Si le pool est absent (extraction pas encore lancée), on prévient et on sort sans
 * erreur — `pnpm images` ne doit pas casser pour autant.
 *
 * Exécution : `pnpm assets:collect-audio` (ou via `pnpm images`).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { STAGING_DIR } from './stage';
import { BGM_SOURCES } from '../extract/extract-audio';
import { readCuratedJson, writeTextAtomic } from '../lib/json';
import { gamedata } from '../lib/paths';
import { isMain } from '../lib/is-main';
import { isSyncthingFile } from '../../scripts/syncthing-file.mjs';

/** Pool audio extrait du jeu (miroir de `GAME_IMAGES_DIR` pour les images). */
const GAME_AUDIO_DIR = gamedata('extracted/audio/bgm');

export interface AudioPaths {
  /** Les mp3 extraits du jeu. */
  pool: string;
  /** Leurs empreintes de source, par nom de fichier. */
  sources: string;
  staging: string;
}
const PATHS: AudioPaths = { pool: GAME_AUDIO_DIR, sources: BGM_SOURCES, staging: STAGING_DIR };

export function collectAudio({ pool, sources, staging }: AudioPaths = PATHS): {
  copied: number;
  skipped: number;
} {
  if (!existsSync(pool)) {
    console.warn(
      `⚠ pool audio introuvable (${pool}) — lance : pnpm datagen:extract-audio. Collecte sautée.`,
    );
    return { copied: 0, skipped: 0 };
  }

  const dest = resolve(staging, 'audio/bgm');
  const stagedPath = resolve(staging, '.audio-sources.json');
  const fresh = readCuratedJson<Record<string, string>>(sources) ?? {};
  const staged = readCuratedJson<Record<string, string>>(stagedPath) ?? {};

  const files = readdirSync(pool).filter(
    (f) => f.toLowerCase().endsWith('.mp3') && !isSyncthingFile(f),
  );
  mkdirSync(dest, { recursive: true });

  let copied = 0;
  let skipped = 0;
  for (const file of files) {
    const from = resolve(pool, file);
    const to = resolve(dest, file);
    const key = `audio/bgm/${file}`;
    const sameSource = staged[key] === fresh[file];
    if (fresh[file]) staged[key] = fresh[file];
    else delete staged[key];
    if (sameSource && existsSync(to) && statSync(to).size === statSync(from).size) {
      skipped++;
      continue;
    }
    copyFileSync(from, to);
    copied++;
  }
  // Après les copies : une collecte coupée laisse les anciennes empreintes, donc recopie.
  writeTextAtomic(stagedPath, `${JSON.stringify(staged, Object.keys(staged).sort(), 2)}\n`);
  return { copied, skipped };
}

if (isMain(import.meta.url)) {
  const { copied, skipped } = collectAudio();
  if (copied || skipped) {
    console.log(`audio/bgm — ${copied} copiés, ${skipped} à jour`);
  }
}
