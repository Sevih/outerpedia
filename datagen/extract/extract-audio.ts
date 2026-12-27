/**
 * extract-audio — sort l'OST (BGM) des bundles Unity, en natif ici.
 *
 * Trois temps, comme l'ancienne chaîne (`pipeline/steps/bgm-extract.ts`) mais câblée
 * sur notre outillage (AssetStudioModCLI, `.gamedata/`) :
 *   1. EXTRACTION   : AssetStudioModCLI `-t audio` → WAV, filtrés par la regex
 *      des préfixes de BGM (familles inchangées), à plat.
 *   2. FUSION       : chaque paire `X_intro` + `X` est concaténée (ffmpeg concat)
 *      en un seul fichier nommé `X` ; un `X_intro` sans loop `X` reste tel quel.
 *   3. CONVERSION   : WAV → MP3 192k, métadonnées enlevées ; les WAV sont jetés.
 *
 * CONTRAT DE NOMMAGE (à ne PAS casser) : le stem du mp3 RESTE le token
 * `ResourceFile` du jeu (`Agitpunkt`, `Battle_01`, `Boss_Season_01_intro`…) —
 * c'est la clé de jointure du mapping (`LRT_BGM.ResourceFile` ↔ nom de fichier,
 * cf. datagen/generators/bgm-mapping.ts). On ne produit QUE les fichiers ; les
 * noms localisés sont résolus ailleurs. Aucun renommage, aucun mapping ici.
 *
 * Sortie : `.gamedata/extracted/audio/bgm/<ResourceFile>.mp3` — même racine que
 * les images extraites, pool possédé par ce repo (fin de la dépendance à
 * `outerpedia-v2/public/audio/bgm`). `assets:collect-audio` le collecte ensuite.
 *
 * INCRÉMENTAL, SUR LA SOURCE : chaque piste porte l'empreinte de ses bundles et des
 * réglages d'encodage (`trackSource`), notée à côté du pool. Une piste dont
 * l'empreinte n'a pas bougé n'est ni extraite ni réencodée (`--force` rejoue tout).
 * La même empreinte sert de juge à `assets:push` : les deux PC n'ont pas le même
 * ffmpeg, donc un même son y donne des mp3 aux octets différents, et comparer ces
 * octets renvoyait toute l'OST sur R2 à chaque changement de PC (8 fois entre le
 * 11/09 et le 23/12/2026).
 *
 * Usage : `pnpm datagen:extract-audio [--force]` (autonome), OU branché sur l'ombrelle
 * `pnpm datagen:extract [all]` via `runAudio()` (cf. datagen/extract/extract.ts).
 * Outils auto-résolus via `ensureTool` (tirés de leur source s'ils manquent —
 * R2, release GitHub selon la plateforme, ou commande système) : AssetStudio
 * + ffmpeg. Surcharges d'exe : ASTUDIO_CLI, FFMPEG (build local).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { parse as parsePath, resolve } from 'node:path';
import { rmTree, walkFiles } from '../lib/fs';
import { isMain } from '../lib/is-main';
import { ASSETSTUDIO, FFMPEG, ensureTool } from './tools';
import { assetName, readManifest, stageBundles, type BundleInfo } from '../lib/bundle-manifest';
import { readCuratedJson, writeTextAtomic } from '../lib/json';
import { gamedata } from '../lib/paths';

const ROOT = gamedata();
const BUNDLES = resolve(ROOT, 'files/bundles');
const OUT_BGM = resolve(ROOT, 'extracted/audio/bgm');
const WAV_TMP = resolve(ROOT, 'extracted/audio/_wav');
/** Empreinte de la source de chaque mp3 du pool (`<piste>.mp3` → `trackSource`). */
export const BGM_SOURCES = resolve(ROOT, 'extracted/audio/bgm-sources.json');

const BITRATE = '192k';
/** Les réglages d'encodage, communs à toutes les pistes — ils entrent dans l'empreinte. */
const ENCODE_ARGS = ['-b:a', BITRATE, '-map_metadata', '-1'];
// Familles de ResourceFile portées par l'OST (inchangées — même jeu).
const BGM_FILTER =
  '^(Agitpunkt|Battle_|Boss_|Event_|Guild_Agit|Intro|Lobby_|Remains_|Scene_|Gacha_BGM|Monadgate|Result_|RTPVP_|RuinIsland)';

/**
 * ffmpeg : override `FFMPEG` (build local), sinon `ensureTool(FFMPEG)` le résout
 * et le tire de R2 (`tools/ffmpeg`) au besoin — même binaire auto-fetch que le
 * ffprobe du mapping OST, zéro dépendance PATH.
 */
function ffmpegBin(): string {
  return process.env.FFMPEG ?? ensureTool(FFMPEG);
}

/** Une piste de l'OST : son mp3 et les bundles du jeu dont elle sort. */
export interface Track {
  /** Stem du mp3 = `ResourceFile` du jeu (contrat de nommage, cf. en-tête). */
  name: string;
  /** Un bundle, ou deux quand `<name>_intro` est fusionnée devant. */
  parts: Array<{ asset: string; bundle: BundleInfo }>;
}

/**
 * Les pistes à produire, lues du manifeste (un bundle par fichier son) : paires
 * `X_intro` + `X` fusionnées sous `X`, le reste isolé. Insensible à la casse.
 */
export function planTracks(infos: BundleInfo[]): Track[] {
  const filter = new RegExp(BGM_FILTER);
  const byStem = new Map<string, Track['parts'][number]>();
  for (const bundle of infos)
    for (const path of bundle.assets) {
      const asset = assetName(path);
      if (/\.(ogg|wav|mp3)$/i.test(path) && filter.test(asset))
        byStem.set(asset.toLowerCase(), { asset, bundle });
    }
  const tracks: Track[] = [];
  for (const [stem, part] of byStem) {
    if (stem.endsWith('_intro') && byStem.has(stem.slice(0, -'_intro'.length))) continue;
    const intro = byStem.get(`${stem}_intro`);
    tracks.push({ name: part.asset, parts: intro ? [intro, part] : [part] });
  }
  return tracks.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/**
 * Empreinte de ce dont un mp3 est FAIT : ses bundles, dans l'ordre de lecture, et
 * les réglages d'encodage. Le nom d'un bundle change avec son contenu (même règle
 * que `bundlesSignature`) et les deux PC lisent le même manifeste : l'empreinte y
 * est la même, là où ni les octets du mp3 ni le décodage en WAV ne sont garantis.
 */
export function trackSource(track: Track, encode: readonly string[] = ENCODE_ARGS): string {
  const parts = track.parts.map((p) => `${p.bundle.filename}:${p.bundle.fileSize}`);
  return createHash('sha1')
    .update([...parts, ...encode].join('\n'))
    .digest('hex');
}

/** 1) Extraction WAV des bundles donnés, à plat dans `WAV_TMP`. */
function extractWavs(bundles: BundleInfo[]): number {
  const bin = process.env.ASTUDIO_CLI ?? ensureTool(ASSETSTUDIO);
  rmTree(WAV_TMP);
  mkdirSync(WAV_TMP, { recursive: true });
  const maxTasks = Math.min(Math.max(cpus().length - 4, 1), 16);
  // CIBLÉ PAR LE MANIFESTE, comme les cibles `bytes` et `images` — l'audio
  // était le seul target resté sur le dossier entier. Lui passer les 6 028
  // bundles (19 Go) fait construire à AssetStudio la liste d'assets de TOUT le
  // jeu : mesuré à 25 Go résidents le 28/08/2026, tué par l'OOM killer sur une
  // machine de 30 Go. Le manifeste ramène ça à 263 bundles / 814 Mo.
  const input = stageBundles('audio', bundles);
  console.log(
    `↻ extraction de l’audio (BGM) — ${bundles.length} bundle(s), ` +
      `${(bundles.reduce((n, b) => n + b.fileSize, 0) / 1e6).toFixed(0)} Mo...`,
  );
  execFileSync(
    bin,
    [
      input,
      '-m',
      'export',
      '-t',
      'audio',
      '--audio-format',
      'wav',
      '-g',
      'none',
      '-r',
      '-o',
      WAV_TMP,
      '--max-export-tasks',
      String(maxTasks),
      '--log-level',
      'warning',
      '--filter-by-name',
      BGM_FILTER,
      '--filter-with-regex',
    ],
    { timeout: 600_000, stdio: 'inherit' },
  );
  rmTree(input);
  // `-g none` peut nicher sous un sous-dossier selon l'outil : on récupère les
  // WAV où qu'ils soient, remontés à plat dans WAV_TMP.
  const wavs: string[] = [];
  walkFiles(WAV_TMP, (abs, rel) => {
    if (rel.toLowerCase().endsWith('.wav')) wavs.push(abs);
  });
  for (const p of wavs) {
    const flat = resolve(WAV_TMP, parsePath(p).base);
    if (p === flat) continue; // déjà à plat
    if (existsSync(flat)) {
      // Collision de basename (audit E5) : un second WAV niché au même nom reste
      // niché, et le `readdirSync` NON récursif ci-dessous l'ignore → piste perdue.
      // Rare (les noms BGM sont uniques en pratique) mais SILENCIEUX sinon.
      console.warn(`⚠ WAV en collision de nom, piste ignorée : ${p} (déjà à plat : ${flat})`);
      continue;
    }
    renameSync(p, flat);
  }
  return readdirSync(WAV_TMP).filter((f) => f.toLowerCase().endsWith('.wav')).length;
}

/** Concatène intro+loop en un seul mp3 (démuxeur concat, params partagés). */
function mergeToMp3(ffmpeg: string, intro: string, main: string, out: string): void {
  const list = resolve(parsePath(out).dir, '_concat_list.txt');
  writeFileSync(list, `file '${intro.replace(/\\/g, '/')}'\nfile '${main.replace(/\\/g, '/')}'\n`);
  try {
    execFileSync(ffmpeg, ['-y', '-f', 'concat', '-safe', '0', '-i', list, ...ENCODE_ARGS, out], {
      stdio: 'ignore',
    });
  } finally {
    try {
      unlinkSync(list);
    } catch {
      /* rien à nettoyer */
    }
  }
}

/** Transcode un WAV isolé en mp3. */
function convertToMp3(ffmpeg: string, input: string, out: string): void {
  execFileSync(ffmpeg, ['-y', '-i', input, ...ENCODE_ARGS, out], {
    stdio: 'ignore',
  });
}

/** Pistes prévues que la dernière passe n'a pas refaites (empreinte absente ou vieille). PUR. */
export function staleTracks(tracks: readonly Track[], done: Record<string, string>): string[] {
  return tracks.filter((t) => done[`${t.name}.mp3`] !== trackSource(t)).map((t) => t.name);
}

/** Ligne du bilan de fin de chaîne, `undefined` si toutes les pistes sont à jour. */
export function audioRecap(): string | undefined {
  // Pas de passe audio sur ce poste : rien à rappeler.
  const done = readCuratedJson<Record<string, string>>(BGM_SOURCES);
  if (!done || !existsSync(BUNDLES)) return undefined;
  const stale = staleTracks(planTracks(readManifest()), done);
  if (!stale.length) return undefined;
  return (
    `${stale.length} musique(s) pas refaite(s), l'ancienne version reste ou manque : ${stale.join(', ')}. ` +
    'Pour réessayer : pnpm datagen:extract-audio.'
  );
}

/**
 * L'OST — appelable seule ou depuis l'ombrelle `extract`. Ne refait que les pistes
 * dont la source a bougé, ou toutes avec `force`.
 */
export function runAudio(force = false): void {
  if (!existsSync(BUNDLES)) {
    throw new Error(`bundles absents (${BUNDLES}) — lance d'abord la récupération des bundles.`);
  }
  const tracks = planTracks(readManifest());
  if (!tracks.length) {
    console.log('⚠ aucune piste au manifeste (filtre trop strict ou bundles sans audio).');
    return;
  }
  const done = readCuratedJson<Record<string, string>>(BGM_SOURCES) ?? {};
  const file = (t: Track): string => `${t.name}.mp3`;
  const out = (t: Track): string => resolve(OUT_BGM, file(t));
  const stale = tracks.filter(
    (t) => force || !existsSync(out(t)) || done[file(t)] !== trackSource(t),
  );

  // Le pool ne garde que les pistes du jeu, et une piste à refaire perd son
  // empreinte AVANT : une passe coupée en route la refera. Son ancien mp3 reste
  // tant que le nouveau n'est pas là : une extraction ratée ne vide pas le pool.
  const planned = new Set(tracks.map(file));
  const redo = new Set(stale.map(file));
  const kept = Object.fromEntries(
    Object.entries(done).filter(([f]) => planned.has(f) && !redo.has(f)),
  );
  const note = (): void =>
    writeTextAtomic(BGM_SOURCES, `${JSON.stringify(kept, Object.keys(kept).sort(), 2)}\n`);
  mkdirSync(OUT_BGM, { recursive: true });
  for (const f of readdirSync(OUT_BGM)) if (!planned.has(f)) unlinkSync(resolve(OUT_BGM, f));
  note();
  if (!stale.length) {
    console.log(
      `⏭  audio (BGM) : ${tracks.length} pistes, sources inchangées — sautées (--force pour rejouer).`,
    );
    return;
  }

  const ffmpeg = ffmpegBin();
  const count = extractWavs(stale.flatMap((t) => t.parts.map((p) => p.bundle)));
  if (!count)
    throw new Error(
      `aucun WAV extrait pour ${stale.length} piste(s) à refaire — AssetStudio n'a rien écrit.`,
    );
  console.log(`✓ ${count} WAV extraits.`);
  const wavs = new Map(readdirSync(WAV_TMP).map((f) => [parsePath(f).name.toLowerCase(), f]));

  let merged = 0;
  let converted = 0;
  const missing: string[] = [];
  for (const t of stale) {
    const inputs = t.parts.map((p) => wavs.get(p.asset.toLowerCase()));
    if (inputs.some((f) => f === undefined)) {
      missing.push(t.name);
      continue;
    }
    const [first, second] = inputs.map((f) => resolve(WAV_TMP, f!));
    if (second) {
      mergeToMp3(ffmpeg, first!, second, out(t));
      merged++;
    } else {
      convertToMp3(ffmpeg, first!, out(t));
      converted++;
    }
    kept[file(t)] = trackSource(t);
  }
  note();
  rmTree(WAV_TMP);
  if (missing.length)
    console.warn(`⚠ ${missing.length} piste(s) sans WAV, pas refaites : ${missing.join(', ')}`);
  console.log(
    `✅ Audio extrait : ${merged + converted} mp3 (${merged} fusionnés intro+loop, ${converted} isolés), ` +
      `${tracks.length - stale.length} inchangés → ${OUT_BGM}`,
  );
}

if (isMain(import.meta.url)) runAudio(process.argv.includes('--force'));
