/**
 * `pnpm datagen:columns` — relève les colonnes des tables que lisent nos générateurs et
 * écrit `datagen/templates/read-columns.json`, que `convert` compare aux en-têtes à
 * chaque patch (cf. `lib/read-columns.ts`).
 *
 * À relancer quand un générateur lit une colonne ou une table de plus, ou quand une
 * colonne disparue a été remplacée dans le code. Rejoue `datagen:build` (la proposition
 * `data/extracted/` est donc réécrite) et les extracteurs damage, sans rien écrire dans
 * `data/generated/`.
 */
import { buildProposal } from './build';
import { buildAssetManifest } from './assets/manifest';
import { buildDamageBuffs } from './damage/buffs';
import { buildDamageCharacters } from './damage/characters';
import { buildDamageConfig } from './damage/config';
import { buildDamageEquipment } from './damage/equipment';
import { buildDamageGrowth } from './damage/growth';
import { buildSkillDescs } from './damage/skill-descs';
import { buildDamageTargets } from './damage/targets';
import { isMain } from './lib/is-main';
import { writeJson } from './lib/json';
import { ColumnRecorder, READ_COLUMNS } from './lib/read-columns';
import { spyTableReads } from './lib/tables';
import { tooltipName } from '../src/lib/admin/monster-store';
import { loadGlossary } from '../src/lib/admin/translate-glossary';

async function main(): Promise<void> {
  const recorder = new ColumnRecorder();
  spyTableReads(recorder.spy);
  await buildProposal();
  const characters = buildDamageCharacters();
  const growth = buildDamageGrowth();
  const equipment = buildDamageEquipment();
  buildDamageBuffs(characters, growth, equipment, buildDamageTargets());
  buildDamageConfig();
  buildSkillDescs({});
  buildAssetManifest();
  // Tables lues par quick seul : noms des statuts, glossaire de traduction.
  tooltipName('');
  loadGlossary();
  spyTableReads(undefined);

  const list = recorder.result();
  await writeJson(READ_COLUMNS, list);
  const count = Object.values(list.columns).reduce((n, c) => n + c.length, 0);
  console.log(
    `\n✅ ${count} colonnes lues dans ${Object.keys(list.columns).length} tables → ${READ_COLUMNS}`,
  );
  // Une colonne neuve ICI après un patch est peut-être un renommage : à regarder.
  for (const [table, names] of Object.entries(list.absent))
    console.log(`  absentes de l'en-tête : ${table} (${names.join(', ')})`);
}

if (isMain(import.meta.url))
  main().catch((e) => {
    console.error(`\n\x1b[31mErreur : ${e?.message ?? e}\x1b[0m`);
    process.exit(1);
  });
