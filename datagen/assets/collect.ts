/**
 * COLLECTE globale des assets : `pnpm assets:collect`.
 *
 * Manifest (besoins dérivés de la donnée) → images extraites du JEU
 * (`.gamedata/extracted/images`) → conversion webp → `.assets-staging/`.
 * Écrit `manifest-report.json` (affiché par l'admin) : requis / présents /
 * manquants par domaine. `pnpm assets:push` pousse ensuite vers R2.
 */
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { walkFiles } from '../lib/fs';
import { isMain } from '../lib/is-main';
import { isSyncthingTemp } from '../../scripts/syncthing-file.mjs';
import { buildGameVersion } from '../generators/game-version';
import { RUNTIME_DATA_FILES } from '../../src/lib/admin/runtime-publish';
import { buildAssetManifest } from './manifest';
import { buildImageIndex, GAME_IMAGES_DIR } from './source';
import { produceAtomically, stageAssets, STAGING_DIR } from './stage';

/**
 * Rasters d'une sortie `git ls-files -z`. Sans `-z`, git met entre guillemets et
 * code en octal un nom accentué, que rien ne reconnaissait ensuite.
 */
export function droppedRasters(stdout: string): string[] {
  return stdout.split('\0').filter((p) => /\.(png|jpe?g)$/i.test(p));
}

/**
 * Convertit en webp les rasters NOUVELLEMENT déposés dans le pool éditorial
 * (`data/editorial/`, VERSIONNÉ) — une icône générée que le jeu n'a pas. Le pool
 * sert surtout des sprites `.webp` (clés du manifest + copie brute de
 * `editorialFallback`, cf. stage.ts), un png y serait inerte ; déposer
 * `data/editorial/<clé>.png` suffit, `pnpm images` fait le reste.
 *
 * NE TOUCHE QUE LES FICHIERS NON SUIVIS PAR GIT (fraîchement déposés) : le pool
 * contient AUSSI des rasters versionnés légitimes qui doivent rester tels quels
 * — notamment les og:image en `.jpg` (`ui/og_default.jpg`, clé `.jpg` pour les
 * aperçus Discord/social). Les convertir les casserait (retour d'expérience).
 * Pas de git / hors dépôt → on ne touche à rien.
 */
async function normalizeEditorialPool(): Promise<void> {
  if (!existsSync(resolve('data/editorial'))) return;
  const res = spawnSync(
    'git',
    ['ls-files', '-z', '--others', '--exclude-standard', 'data/editorial'],
    {
      encoding: 'utf8',
    },
  );
  if (res.status !== 0) return;
  const dropped = droppedRasters(res.stdout);
  if (!dropped.length) return;
  let made = 0;
  let kept = 0;
  for (const rel of dropped) {
    const abs = resolve(rel);
    const webp = abs.replace(/\.(png|jpe?g)$/i, '.webp');
    // Un raster déposé À CÔTÉ d'un webp existant est une CORRECTION (c'est
    // l'usage que l'en-tête invite) : on convertit si le raster est plus récent.
    // Auparavant « webp présent → rien », puis suppression INCONDITIONNELLE du
    // raster : le PNG (jamais committé) partait, l'ancien webp restait, et le
    // log annonçait « 0 raster » — perte silencieuse du travail éditorial.
    const stale = existsSync(webp) && statSync(webp).mtimeMs >= statSync(abs).mtimeMs;
    if (stale) {
      kept++; // laissé en place, visible en `git status` : à l'humain de trancher
      continue;
    }
    await sharp(abs).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(webp);
    made++;
    rmSync(abs, { force: true }); // on ne supprime QUE ce qui vient d'être converti
  }
  const tail = kept ? ` (${kept} plus ancien(s) que leur webp, laissé(s) tels quels)` : '';
  console.log(`  pool éditorial : ${made} raster(s) déposé(s) → webp${tail}`);
}

async function main(): Promise<void> {
  if (!existsSync(GAME_IMAGES_DIR)) {
    console.error(
      `Images du jeu introuvables (${GAME_IMAGES_DIR}) — lance : pnpm datagen:extract images`,
    );
    process.exit(1);
  }

  // Un poste que Syncthing n'a pas fini de servir : le staging mêlerait deux
  // versions du jeu, et passerait pour la récente.
  let receiving = '';
  walkFiles(GAME_IMAGES_DIR, (_, rel) => {
    if (isSyncthingTemp(rel)) receiving ||= rel;
  });
  if (receiving) {
    console.error(`Syncthing n'a pas fini de recevoir les images du jeu (${receiving}) — attends.`);
    process.exit(1);
  }

  await normalizeEditorialPool();
  const index = buildImageIndex();
  console.log(`index jeu : ${index.size} sprites`);

  const manifest = buildAssetManifest();
  const byDomain = new Map<string, typeof manifest>();
  for (const r of manifest) {
    const list = byDomain.get(r.domain);
    if (list) list.push(r);
    else byDomain.set(r.domain, [r]);
  }

  const report: Record<string, unknown> = {};
  const allMissing: Awaited<ReturnType<typeof stageAssets>>['missing'] = [];
  for (const [domain, requests] of byDomain) {
    const res = await stageAssets(requests, index);
    report[domain] = { required: requests.length, ...res, missing: res.missing.length };
    allMissing.push(...res.missing);
    const flag = res.missing.length ? ` ⚠ ${res.missing.length} manquant(s)` : ' ✓';
    // Les REFAITS sont l'information neuve : ce sont les assets corrigés en
    // place, ceux que l'ancien staging (« la cible existe → on passe ») ratait.
    const redone = res.restaged ? ` · ${res.restaged} refaits` : '';
    console.log(
      `  ${domain.padEnd(12)} ${String(requests.length).padStart(5)} requis · ${res.present} déjà là · ${res.staged} produits${redone}${flag}`,
    );
  }

  // DÉRIVÉ : variante PORTRAIT du fond de page (l'artwork est paysage —
  // pivoté 90° pour couvrir les écrans verticaux sans zoom excessif).
  // Refait aussi quand le fond paysage a changé : sa seule EXISTENCE ne prouve
  // pas qu'il dérive du fond actuel.
  const bg = resolve(STAGING_DIR, 'images/background_compressed.webp');
  const bgPortrait = resolve(STAGING_DIR, 'images/background_compressed_portrait.webp');
  if (
    existsSync(bg) &&
    (!existsSync(bgPortrait) || statSync(bgPortrait).mtimeMs < statSync(bg).mtimeMs)
  ) {
    await produceAtomically(bgPortrait, (tmp) =>
      sharp(bg).rotate(90).webp({ quality: 90 }).toFile(tmp),
    );
    console.log('  fond portrait généré (rotation 90°)');
  }

  // JSON RUNTIME (bannières, événements) : copie de `data/curated/` vers le
  // staging (`data/<name>`) — ainsi `pnpm commit` (→ pnpm images → assets:push,
  // qui diffe et purge) resynchronise R2 même quand une édition a contourné le
  // Save admin, qui publie déjà en direct (cf. src/lib/admin/runtime-publish).
  //
  // PAS les coupons : leur copie R2 est la source de vérité (lib/data/live-coupons).
  // Une copie laissée dans le staging par un ancien collect serait repoussée par
  // `assets:push --full` ou `--prefix=data/` et écraserait la liste vivante :
  // on la retire.
  {
    mkdirSync(resolve(STAGING_DIR, 'data'), { recursive: true });
    rmSync(resolve(STAGING_DIR, 'data', 'coupons.json'), { force: true });
    let staged = 0;
    for (const name of RUNTIME_DATA_FILES) {
      const src = resolve('data/curated', name);
      if (!existsSync(src)) continue;
      copyFileSync(src, resolve(STAGING_DIR, 'data', name));
      staged++;
    }
    console.log(`  data runtime ${String(staged).padStart(5)} JSON copiés (bannières/événements)`);
  }

  mkdirSync(STAGING_DIR, { recursive: true });
  writeFileSync(
    resolve(STAGING_DIR, 'manifest-report.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        source: GAME_IMAGES_DIR,
        total: manifest.length,
        missingCount: allMissing.length,
        byDomain: report,
        missing: allMissing,
      },
      null,
      2,
    ) + '\n',
  );

  // Une image en échec garde son ANCIENNE version : la collecte ne passe pas pour
  // réussie, et ne date rien. Le passage suivant réessaie, son empreinte n'est pas notée.
  const failed = allMissing.filter((m) => m.failed);
  if (failed.length)
    throw new Error(
      `${failed.length} image(s) pas refaites, l'ancienne version reste :\n` +
        failed.map((m) => `  ${m.key} — ${m.reason}`).join('\n') +
        '\nÀ faire : fermer ce qui tient ces fichiers ouverts, puis relancer « pnpm images ».',
    );

  // La version du jeu de ce staging : `assets:push` refuse un staging plus ancien
  // que le dernier envoi (`staleStaging`). En dernier : une collecte coupée ne date rien.
  const version = buildGameVersion();
  if (version)
    writeFileSync(
      resolve(STAGING_DIR, '.game-version.json'),
      JSON.stringify(version, null, 2) + '\n',
    );

  if (allMissing.length) {
    console.log(`\nManquants (${allMissing.length}) :`);
    for (const m of allMissing.slice(0, 20)) console.log(`  ${m.key} — ${m.reason}`);
    if (allMissing.length > 20) console.log(`  … +${allMissing.length - 20}`);
  }
}

// Exécution directe seulement (`pnpm assets:collect`) — et un échec (sharp,
// FS…) doit sortir en code 1, pas en unhandledRejection.
if (isMain(import.meta.url)) {
  main().catch((e) => {
    console.error(`\n✗ assets:collect a échoué : ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
}
