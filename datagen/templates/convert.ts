/**
 * convert — parse tous les .bytes extraits en JSON, dans `.gamedata/parsed/`.
 *
 *   .gamedata/extracted/bytes/*.bytes  →  .gamedata/parsed/*.json
 *
 * Remplace l'ancien scripts/convert_bytes.py (100% TS désormais).
 *
 * Toutes les tables sont tentées, les erreurs COLLECTÉES puis listées en fin
 * de run ; s'il y en a au moins une, le process sort en code 1 (une table
 * illisible rendrait la génération aval incomplète en silence).
 *
 * Même sortie en échec quand une colonne que nos générateurs LISENT a disparu d'un
 * en-tête (renommage du jeu : elle vaudrait 0 partout, sans un message), cf.
 * `lib/read-columns.ts`. Les autres changements d'en-tête sont seulement affichés.
 *
 * Usage : pnpm datagen:convert
 */
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isMain } from '../lib/is-main';
import { columnIssues, headerOf, loadReadColumns } from '../lib/read-columns';
import { parseBytes } from './bytes-parser';
import { gamedata } from '../lib/paths';

const IN = gamedata('extracted/bytes');
const OUT = gamedata('parsed');

export function convert(): void {
  mkdirSync(OUT, { recursive: true });
  const files = readdirSync(IN).filter((f) => f.endsWith('.bytes'));
  const live = new Set(files.map((f) => basename(f, '.bytes')));
  const list = loadReadColumns();

  // Extraction vide ou trouée : on s'arrête AVANT la purge, qui effacerait des
  // tables encore bonnes.
  const lost = Object.keys(list.columns).filter((t) => !live.has(t));
  if (lost.length) {
    console.error(
      `❌ ${lost.length} table(s) que nos générateurs lisent absente(s) de ${IN} ` +
        `(${files.length} .bytes) : ${lost.slice(0, 10).join(', ')}${lost.length > 10 ? ', …' : ''}\n` +
        '  Rien n’a été converti ni purgé. Rejouer `pnpm datagen:extract bytes --force` ; si le jeu a\n' +
        '  retiré la table, adapter le code puis `pnpm datagen:columns`.',
    );
    process.exitCode = 1;
    return;
  }

  // PURGE des tables FANTÔMES avant conversion : un .json dont le .bytes source
  // a disparu (table retirée du jeu) resterait sinon servi À VIE par `loadTable`.
  // Après ce run, `parsed/` reflète exactement le corpus extrait.
  const ghosts = readdirSync(OUT).filter(
    (f) => f.endsWith('.json') && !live.has(basename(f, '.json')),
  );
  for (const f of ghosts) unlinkSync(join(OUT, f));
  if (ghosts.length)
    console.log(`🧹 Tables fantômes purgées (${ghosts.length}) : ${ghosts.join(', ')}`);

  let ok = 0;
  const errors: string[] = [];
  const issues: string[] = [];
  for (const file of files) {
    try {
      const name = basename(file, '.bytes');
      // format auto-descriptif : on garde les COLONNES (depuis l'en-tête) avec les lignes.
      // Les lignes restent creuses (champs vides omis) ; `columns` donne le schéma complet
      // → ne JAMAIS déduire les colonnes depuis row[0].
      const parsed = parseBytes(readFileSync(join(IN, file)));
      const out = join(OUT, `${name}.json`);
      const before = headerOf(out) ?? parsed.columns;
      const added = parsed.columns.filter((c) => !before.includes(c));
      const removed = before.filter((c) => !parsed.columns.includes(c));
      writeFileSync(out, JSON.stringify(parsed, null, 2));
      if (added.length || removed.length)
        console.log(
          `ℹ ${name}, en-tête changé : ${[...removed.map((c) => `-${c}`), ...added.map((c) => `+${c}`)].join(', ')}`,
        );
      for (const i of columnIssues(list, name, parsed)) issues.push(`${name} : ${i}`);
      ok += 1;
    } catch (e) {
      errors.push(`${file} : ${(e as Error).message}`);
    }
  }

  console.log(`✅ Converti : ${ok}/${files.length} → ${OUT}`);
  if (errors.length) {
    console.log(`⚠️  Erreurs (${errors.length}) :`);
    for (const e of errors) console.log(`  ${e}`);
    // Une table illisible = donnée générée incomplète en aval (build tournerait
    // sur un corpus troué, promote proposerait des RETRAITS fantômes). On sort
    // donc en échec — mais seulement APRÈS avoir tout converti et tout listé,
    // pour que le rapport couvre l'ensemble des tables en un run. Côté
    // `refresh.ts`, `step()` (execFileSync) propage l'échec : la chaîne s'arrête
    // avant build/promote et le stamp n'est pas écrit → auto-réparation au
    // prochain run, comme pour tout step planté.
    process.exitCode = 1;
  }
  if (issues.length) {
    console.log(`❌ Colonnes que nos générateurs lisent (${issues.length}) :`);
    for (const i of issues) console.log(`  ${i}`);
    console.log(
      '  → adapter le code qui les lit (un renommage se voit dans les en-têtes changés ci-dessus),\n' +
        '    puis `pnpm datagen:columns` pour refaire la liste, et relancer.',
    );
    process.exitCode = 1;
  }
}

// Exécution directe seulement (`pnpm datagen:convert`) — un import ne doit pas
// déclencher une conversion (ni la purge des fantômes).
if (isMain(import.meta.url)) convert();
