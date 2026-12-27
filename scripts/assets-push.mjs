/**
 * PUSH des assets : `pnpm assets:push`.
 *   `--full`        re-pousse tout (ignore l'état local).
 *   `--purge-only`  repurge l'edge sans rien uploader (réglage Cloudflare changé).
 *   `--prefix=<p>`  re-pousse (et repurge) TOUTES les clés du staging sous `<p>`,
 *                   changées ou non — répétable. Pour réécrire les en-têtes S3
 *                   d'un seul namespace sans le `--full` global.
 *   `--dry-run`     liste ce qui partirait, et s'arrête là : ni envoi, ni purge,
 *                   ni état écrit. Se combine avec les autres.
 *   `--allow-older` envoie un staging en retard sur le dernier envoi (retour en
 *                   arrière voulu), ou que Syncthing n'a pas fini de recevoir.
 *   `--only=<f>`    n'envoie que cette famille (`images/patch-notes/` ou
 *                   `images/4-comics/`) : ce que quick vient de produire. Rien n'y
 *                   vient du jeu, donc ni contrôle ni note de la version du staging.
 * Tout autre argument arrête le script avant de rien lire ni envoyer.
 *
 * `Content-Disposition: attachment` sur les fichiers TÉLÉCHARGEABLES
 * (`ATTACHMENT_PREFIXES`) : le `<a download>` des wallpapers et de l'OST pointe
 * cross-origin vers R2, et le navigateur IGNORE `download` hors même origine —
 * sans cet en-tête il ouvrait le fichier au lieu de l'enregistrer. Il ne gêne
 * pas l'affichage : `<img>` et `<audio>` l'ignorent (testé le 25/09 sous Firefox,
 * png/webp/mp3 cross-origin). PAS `images/characters/full/`, bien que les
 * HeroFullArt vivants se téléchargent depuis là (cf. `src/lib/wallpapers.ts`) :
 * ce sont les full-arts AFFICHÉS sur toutes les fiches perso — en `attachment`,
 * une ouverture directe de l'URL (partage, onglet) téléchargerait au lieu
 * d'afficher, et Google Images peut refuser d'indexer une pièce jointe. Le
 * téléchargement des HeroFullArt vivants passe donc côté client (`fetch → blob`,
 * cf. WallpapersGallery). L'en-tête étant figé à l'upload, la mise en place des
 * objets déjà sur R2 se fait une fois par :
 *   pnpm assets:push --prefix=images/download/ --prefix=audio/bgm/
 *
 * Pousse le staging local (`.assets-staging/`, produit par `assets:collect`) vers
 * le bucket R2 via rclone (S3), puis PURGE le cache edge Cloudflare des clés
 * poussées. Identifiants lus dans `.env.local`.
 *
 * NE LISTE JAMAIS LE BUCKET. L'ancien script tenait les assets pour immuables et
 * s'appuyait sur `--ignore-existing`, ce qui cumulait deux défauts : rclone devait
 * énumérer TOUT R2 pour connaître les noms déjà pris (de plus en plus lent à
 * mesure que le bucket grossit), et un nom déjà présent était sauté SANS aucune
 * comparaison — une image corrigée en gardant son nom n'était jamais renvoyée.
 * On tient donc l'état nous-mêmes dans `datagen/assets/pushed.json` (clé → sha1
 * du contenu poussé, ou de sa SOURCE pour l'audio : `src:…`, VERSIONNÉ) : on hache le staging (~1 s pour 140 Mo), on
 * diffe, on n'envoie que ce qui a réellement changé. Aucun appel de listing.
 *
 * Le Cache-Control dissocie les deux caches, qui n'ont pas les mêmes contraintes :
 *   - `s-maxage` (edge Cloudflare) = 1 an. R2 n'est donc presque jamais sollicité,
 *     et comme on purge nous-mêmes l'edge sur les clés poussées, il ne ment pas.
 *   - `max-age` (navigateur) = 1 JOUR. Ce cache-là est INPURGEABLE : sa durée EST
 *     le délai maximal avant qu'une correction soit vue. L'ancien réglage
 *     (`max-age=31536000, immutable`) signifiait littéralement « ne revalide
 *     jamais » : une image corrigée restait fausse un an chez qui l'avait déjà vue.
 *     Le 10 min initial sur-corrigeait dans l'autre sens : ~1456 revalidations
 *     par visiteur récurrent (hint Critical Sitebulb 20/07). Les corrections
 *     d'images EXISTANTES étant rares, 1 jour est l'arbitrage retenu (Sevih,
 *     20/07) — changer ce header exige un `assets:push --full` (en-tête S3 figé
 *     à l'upload).
 *   - `stale-while-revalidate` : le navigateur affiche sa copie immédiatement et
 *     revalide en fond — la fraîcheur ne coûte aucune latence.
 *
 * Prérequis : rclone (winget install Rclone.Rclone).
 * `.env.local` : R2_* (requis) ; CLOUDFLARE_API_TOKEN + CLOUDFLARE_ZONE_ID (sans
 * eux l'upload se fait quand même, mais la purge est SAUTÉE : l'edge sert encore
 * l'ancienne image, et les clés modifiées restent à repousser, cf.
 * `assets-push-state.mjs`).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parsePushArgs, USAGE } from './assets-push-args.mjs';
import { nextPushedState, revertedKeys, staleStaging, withSources } from './assets-push-state.mjs';
import { isSyncthingFile, isSyncthingTemp } from './syncthing-file.mjs';

const args = parsePushArgs(process.argv.slice(2));
if ('error' in args) {
  console.error(`✗ ${args.error} — rien n'a été envoyé.\n  ${USAGE}`);
  process.exit(1);
}

const STAGING = resolve('.assets-staging');
const STATE_FILE = resolve('datagen/assets/pushed.json');
/** Version du jeu du dernier envoi : suivie par git, comme `pushed.json`. */
const VERSION_FILE = resolve('datagen/assets/pushed-version.json');
const IMG_BASE = 'https://img.outerpedia.com';
const CACHE_CONTROL = 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400';
/**
 * Délai max avant qu'un visiteur ayant DÉJÀ l'image voie une correction, LU
 * DANS le header plutôt qu'écrit à la main : le message de fin a menti pendant
 * un mois (« sous 10 min ») après le passage du max-age à 1 jour le 20/07.
 */
const BROWSER_TTL = (() => {
  const s = Number(/max-age=(\d+)/.exec(CACHE_CONTROL)?.[1] ?? 0);
  if (s >= 86400) return `${Math.round(s / 86400)} j`;
  if (s >= 3600) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 60)} min`;
})();
/**
 * Les JSON RUNTIME (`data/*` : bannières, événements) sont de la donnée VIVE, pas
 * des assets quasi-immuables : `s-maxage` court pour que l'edge se rafraîchisse
 * seul même sans purge — même en-tête que la publication admin directe
 * (src/lib/admin/runtime-publish, qui pousse ces mêmes clés au Save).
 */
const CACHE_CONTROL_DATA = 'public, max-age=300, s-maxage=600, stale-while-revalidate=3600';
/** Limite de l'API Cloudflare : 30 URLs par appel de purge. */
const PURGE_BATCH = 30;
const FULL = args.full;
/** Liste, et rien d'autre. */
const DRY_RUN = args.dryRun;
/**
 * Repurge TOUT l'edge sans rien réuploader. Utile quand ce n'est pas le contenu
 * qui a changé mais la façon dont Cloudflare le sert (réglage de zone, Cache
 * Rule…) : l'edge garde ses réponses un an (`s-maxage`), en-têtes d'alors inclus.
 */
const PURGE_ONLY = args.purgeOnly;
/** `--prefix=<p>` (répétable) : clés re-poussées sans condition. */
const FORCE_PREFIXES = args.prefixes;
/** Namespaces servis en `attachment` (cf. en-tête du fichier). */
const ATTACHMENT_PREFIXES = ['images/download/', 'audio/bgm/'];
const isAttachment = (/** @type {string} */ k) => ATTACHMENT_PREFIXES.some((p) => k.startsWith(p));

// Quotes d'enrobage (convention dotenv) : `KEY="valeur"` → `valeur`. Même règle
// que `datagen/lib/env.ts` (un .mjs ne peut pas l'importer sans loader TS).
const unquote = (/** @type {string} */ v) =>
  v.length >= 2 && ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'")))
    ? v.slice(1, -1)
    : v;
// .env.local : parse minimal KEY=VALUE (pas de dépendance).
const env = /** @type {Record<string, string>} */ ({});
try {
  for (const line of readFileSync(resolve('.env.local'), 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = unquote(m[2].trim());
  }
} catch {
  /* pas de .env.local */
}

const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
// Un essai à blanc ne parle ni à R2 ni à Cloudflare : ni clés ni rclone requis.
if (!DRY_RUN && (!R2_ENDPOINT || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY)) {
  console.error(
    'R2_ENDPOINT / R2_BUCKET / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY requis dans .env.local',
  );
  process.exit(1);
}
if (!existsSync(STAGING)) {
  console.error(`Staging introuvable (${STAGING}) — lance d'abord : pnpm assets:collect`);
  process.exit(1);
}
// PAS de `shell: true` : le shell Windows re-découperait les arguments sur les
// espaces (chemin « Projet perso », header Cache-Control) — rclone est un vrai
// .exe, spawn direct avec arguments verbatim.
if (!DRY_RUN && spawnSync('rclone', ['version'], { stdio: 'ignore' }).status !== 0) {
  console.error('rclone introuvable — installe-le : winget install Rclone.Rclone');
  process.exit(1);
}

// --- diff local : staging vs état poussé ---------------------------------------

/** Réceptions en cours de Syncthing vues au staging : il est incomplet. */
const receiving = /** @type {string[]} */ ([]);

/** Clés bucket du staging (séparateur `/`) → sha1 du contenu. */
function hashStaging() {
  /** @type {Map<string, string>} */
  const out = new Map();
  /** @param {string} dir */
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, e.name);
      if (e.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!e.isFile()) continue;
      const key = relative(STAGING, abs).split('\\').join('/');
      if (isSyncthingTemp(key)) receiving.push(key);
      // `manifest-report.json` est un rapport local ; les `.*` sont nos états.
      if (key === 'manifest-report.json' || key.startsWith('.')) continue;
      if (isSyncthingFile(key)) continue;
      out.set(key, createHash('sha1').update(readFileSync(abs)).digest('hex'));
    }
  };
  walk(STAGING);
  return out;
}

/**
 * Un état suivi par git : absent, c'est un premier envoi ; présent mais illisible (un
 * conflit entre les deux postes, une écriture coupée), l'envoi s'arrête — le prendre
 * pour un premier envoi renvoyait tout.
 * @param {string} file
 */
function readState(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    const name = relative(process.cwd(), file).split('\\').join('/');
    console.error(
      `✗ ${name} est illisible (${e instanceof Error ? e.message : e}) — rien n'a été envoyé.\n` +
        `  Un conflit git à résoudre ? Sinon, revenir au dernier commité : git restore ${name}`,
    );
    process.exit(1);
  }
}

/** Écrit à côté puis renomme : une coupure ne laisse jamais un état tronqué. */
function writeState(/** @type {string} */ file, /** @type {unknown} */ value) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n');
  renameSync(tmp, file);
}

const pushed = /** @type {Record<string, string>} */ (readState(STATE_FILE) ?? {});
// L'audio se compare par sa source, pas par ses octets (cf. `withSources`).
let sources = /** @type {Record<string, string>} */ ({});
try {
  sources = JSON.parse(readFileSync(join(STAGING, '.audio-sources.json'), 'utf8'));
} catch {
  /* staging d'avant ce suivi, ou sans audio */
}
const { current, unknown } = withSources(hashStaging(), pushed, sources);
const ONLY = args.only;
if (ONLY) {
  for (const key of [...current.keys()]) if (!key.startsWith(ONLY)) current.delete(key);
}
if (unknown.length && !ONLY) {
  console.warn(
    `⚠ ${unknown.length} piste(s) audio de source inconnue, supposée(s) inchangée(s) : lance\n` +
      '  pnpm datagen:extract-audio puis pnpm assets:collect-audio pour les comparer.',
  );
}
// Un poste en retard écraserait les images récentes (cf. `staleStaging`).
const resVersionIn = (/** @type {string} */ file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')).resVersion;
  } catch {
    return undefined;
  }
};
const stagedVersion = resVersionIn(join(STAGING, '.game-version.json'));
const sentVersion = readState(VERSION_FILE)?.resVersion;
const stale = receiving.length
  ? `Syncthing n'a pas fini de recevoir le staging (${receiving[0]})`
  : staleStaging(stagedVersion, sentVersion);
if (stale && !PURGE_ONLY && !ONLY && !args.allowOlder) {
  console.error(
    `✗ ${stale} — rien n'a été envoyé.\n` +
      '  Attends la fin de Syncthing, lance `pnpm assets:collect`, puis recommence.\n' +
      '  Retour en arrière voulu : pnpm commit --allow-older (ou pnpm assets:push --allow-older)',
  );
  process.exit(1);
}
// `--full` ignore l'état comme référence de comparaison, mais on GARDE le fichier
// lu pour la fusion finale : une clé poussée jadis puis retirée du staging vit
// toujours sur R2 (on ne supprime jamais à distance), son entrée doit survivre.
const baseline = /** @type {Record<string, string>} */ (FULL ? {} : pushed);

/** Les états passés de `pushed.json`, du plus récent au plus ancien ; sans git, aucun. */
function pastStates() {
  const git = (/** @type {string[]} */ ...a) =>
    spawnSync('git', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout ?? '';
  const path = 'datagen/assets/pushed.json';
  return git('log', '-n30', '--format=%H', '--', path)
    .split('\n')
    .filter(Boolean)
    .flatMap((rev) => {
      try {
        return [JSON.parse(git('show', `${rev}:${path}`))];
      } catch {
        return []; // version committée illisible
      }
    });
}

const added = [];
const changed = [];
const forced = [];
for (const [key, hash] of current) {
  if (!(key in baseline)) added.push(key);
  else if (baseline[key] !== hash) changed.push(key);
  else if (FORCE_PREFIXES.some((p) => key.startsWith(p))) forced.push(key);
}
// Même version du jeu que le dernier envoi : une image qui reprend une empreinte d'un
// envoi passé vient d'un staging en retard (cf. `revertedKeys`).
if (changed.length && stagedVersion && stagedVersion === sentVersion) {
  if (!PURGE_ONLY && !ONLY && !args.allowOlder) {
    const back = revertedKeys(changed, current, pastStates());
    if (back.length) {
      console.error(
        `✗ ${back.length} image(s) reviendraient à une version déjà remplacée — rien n'a été envoyé.\n` +
          back.map((key) => `    ${key}\n`).join('') +
          '  Si ce poste n’a pas reçu les dernières images : attends la fin de Syncthing, puis recommence.\n' +
          '  Si ces images sont les bonnes : pnpm commit --allow-older (ou pnpm assets:push --allow-older)',
      );
      process.exit(1);
    }
  }
}
// `--purge-only` : rien à envoyer, on repurge l'intégralité du staging.
const toPush = PURGE_ONLY ? [...current.keys()] : [...added, ...changed, ...forced];

if (!toPush.length) {
  console.log(`R2 déjà à jour — ${current.size} assets, rien à pousser.`);
  process.exit(0);
}

const bootstrap = Object.keys(pushed).length === 0;
if (PURGE_ONLY) {
  console.log(`Purge seule — ${toPush.length} URL(s), aucun upload.`);
} else if (bootstrap || FULL) {
  console.log(
    `Re-push COMPLET (${toPush.length} assets) : il réécrit aussi le Cache-Control des\n` +
      `objets déjà en place — un en-tête S3 est figé à l'upload, les anciens portent\n` +
      `encore « immutable, max-age=1 an » et ne peuvent pas être corrigés autrement.\n`,
  );
} else {
  console.log(
    `${added.length} ajoutée(s), ${changed.length} modifiée(s)` +
      (forced.length ? `, ${forced.length} forcée(s) par --prefix` : '') +
      ` → ${toPush.length} à pousser.`,
  );
}

if (DRY_RUN) {
  const why = new Map([
    ...added.map((k) => /** @type {const} */ ([k, 'ajoutée'])),
    ...changed.map((k) => /** @type {const} */ ([k, 'modifiée'])),
    ...forced.map((k) => /** @type {const} */ ([k, 'forcée'])),
  ]);
  for (const k of toPush) console.log(PURGE_ONLY ? `  ${k}` : `  ${why.get(k)}  ${k}`);
  console.log('\nEssai à blanc : rien envoyé, rien purgé, état inchangé.');
  process.exit(0);
}

// --- upload ---------------------------------------------------------------------

if (!PURGE_ONLY) {
  // Un lot par jeu d'en-têtes : la donnée vive (`data/*`), les téléchargeables
  // (`attachment`) et le reste.
  // `--files-from` : la liste EST la décision. `--no-traverse` n'énumère pas la
  // destination, `--ignore-times` ne compare rien — c'est notre état qui tranche,
  // pas un aller-retour avec R2.
  const assets = toPush.filter((k) => !k.startsWith('data/'));
  const batches = [
    { keys: assets.filter((k) => !isAttachment(k)), headers: [`Cache-Control: ${CACHE_CONTROL}`] },
    {
      keys: assets.filter(isAttachment),
      headers: [`Cache-Control: ${CACHE_CONTROL}`, 'Content-Disposition: attachment'],
    },
    {
      keys: toPush.filter((k) => k.startsWith('data/')),
      headers: [`Cache-Control: ${CACHE_CONTROL_DATA}`],
    },
  ];
  for (const { keys, headers } of batches) {
    if (!keys.length) continue;
    const listFile = resolve(STAGING, '.push-list.txt');
    writeFileSync(listFile, keys.join('\n') + '\n');

    const res = spawnSync(
      'rclone',
      [
        'copy',
        STAGING,
        `:s3:${R2_BUCKET}`,
        '--files-from',
        listFile,
        '--no-traverse',
        '--ignore-times',
        ...headers.flatMap((h) => ['--header-upload', h]),
        '--s3-no-check-bucket',
        '--transfers',
        '16',
        '--progress',
      ],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          // Aucun fichier de config, par construction : tout arrive par les
          // RCLONE_S3_* ci-dessous. Sans ce vide EXPLICITE, rclone cherche son
          // rclone.conf inexistant et log un NOTICE à chaque appel.
          RCLONE_CONFIG: '',
          RCLONE_S3_PROVIDER: 'Cloudflare',
          RCLONE_S3_ENDPOINT: R2_ENDPOINT,
          RCLONE_S3_ACCESS_KEY_ID: R2_ACCESS_KEY_ID,
          RCLONE_S3_SECRET_ACCESS_KEY: R2_SECRET_ACCESS_KEY,
        },
      },
    );
    rmSync(listFile, { force: true });
    if (res.status !== 0) {
      console.error('✗ rclone a échoué — état inchangé, relance le push.');
      process.exit(res.status ?? 1);
    }
  }
}

// --- purge du cache edge --------------------------------------------------------

const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID } = env;
const canPurge = Boolean(CLOUDFLARE_API_TOKEN && CLOUDFLARE_ZONE_ID);
if (!canPurge && PURGE_ONLY) {
  console.error('✗ CLOUDFLARE_API_TOKEN / CLOUDFLARE_ZONE_ID requis pour --purge-only.');
  process.exit(1);
}
if (!canPurge) {
  console.warn(
    '\n⚠ CLOUDFLARE_API_TOKEN / CLOUDFLARE_ZONE_ID absents de .env.local — purge SAUTÉE.\n' +
      "  Les assets sont sur R2, mais l'edge continuera de servir les anciens.",
  );
} else {
  const urls = toPush.map((k) => `${IMG_BASE}/${k}`);
  console.log(`\nPurge du cache edge — ${urls.length} URL(s)...`);
  for (let i = 0; i < urls.length; i += PURGE_BATCH) {
    const batch = urls.slice(i, i + PURGE_BATCH);
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${CLOUDFLARE_ZONE_ID}/purge_cache`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ files: batch }),
      },
    );
    const json = await r.json().catch(() => ({}));
    if (!r.ok || !json.success) {
      // On n'écrit PAS l'état : le prochain push repoussera et repurgera ces clés.
      // Un état qui dirait « poussé » alors que l'edge sert encore l'ancienne image
      // rendrait le problème invisible — exactement le bug qu'on corrige.
      console.error(
        `✗ purge refusée (lot ${Math.floor(i / PURGE_BATCH) + 1}) :`,
        JSON.stringify(json.errors ?? r.statusText),
      );
      process.exit(1);
    }
  }
}

// --- état -----------------------------------------------------------------------

if (PURGE_ONLY) {
  // Pas d'écriture d'état : rien n'a été uploadé. Fusionner les hash du staging
  // marquerait « poussé » un asset modifié localement mais jamais envoyé — les
  // push suivants le sauteraient et R2 servirait l'ancienne version en silence.
  console.log(`\n✅ ${toPush.length} URL(s) purgée(s) de l'edge. Aucun upload, R2 inchangé.`);
  process.exit(0);
}

// Écrit APRÈS upload ET purge : l'état ne décrit que ce qui est réellement servi.
const { state, pending } = nextPushedState(pushed, current, canPurge);
writeState(STATE_FILE, state);
// `--prefix` n'y change rien : il s'AJOUTE au diff, tout le staging est parti.
if (stagedVersion && !ONLY) writeState(VERSION_FILE, { resVersion: stagedVersion });

console.log(
  `\n✅ ${toPush.length} asset(s) poussé(s). Commite datagen/assets/pushed.json et pushed-version.json.`,
);
if (pending.length) {
  console.warn(
    `⚠ ${pending.length} image(s) modifiée(s) NON notée(s) comme poussées : relance le push avec\n` +
      '  les clés Cloudflare pour les purger.',
  );
}
if (canPurge && changed.length && !bootstrap && !FULL) {
  console.log(
    `   ${changed.length} image(s) CORRIGÉE(S) en place : l'edge est purgé (visible tout de suite\n` +
      `   pour qui ne les a pas en cache). Ceux qui l'ont déjà la gardent jusqu'à\n` +
      `   ${BROWSER_TTL} (max-age navigateur, INPURGEABLE), puis la revalidation se fait en\n` +
      `   fond (stale-while-revalidate) : la correction apparaît au chargement suivant.`,
  );
}
