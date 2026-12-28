/**
 * Couche 5 — ORCHESTRATEUR (`pnpm datagen:build`).
 *
 * Appelle tous les générateurs et écrit la PROPOSITION dans `data/extracted/`
 * (gitignoré). La donnée VALIDÉE, committée et servie par le site, vit dans
 * `data/generated/` et n'est modifiée QUE par `pnpm datagen:promote` (revue
 * explicite) ou l'intégration ciblée de l'admin — un pull de patch ne peut
 * donc jamais partir en prod par accident. Déterministe, 100 % TS.
 *
 * Rôle propre à l'orchestrateur (≠ générateurs) :
 *   - décide le LAYOUT sur disque (un fichier par entité / par slot) ;
 *   - FUSIONNE les glossaires transverses en un glossaire GLOBAL unique
 *     (classes/élément étaient produits par 2 générateurs → 1 seule source) ;
 *   - sépare les catalogues d'équipement des glossaires.
 *
 * Les types de sortie sont vérifiés contre les CONTRATS (couche 4).
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { isMain } from './lib/is-main';
import { pruneProposal } from './lib/proposal';
import { formatJson } from './lib/json';
import type {
  CharactersFile,
  EncountersFile,
  EquipmentFiles,
  Glossaries,
  ItemsFile,
  MonsterSkillsFile,
  MonstersFile,
  RewardTablesFile,
  SkillsFile,
  TranscendFile,
} from './contracts';
import { buildEncounters } from './generators/encounters';
import { buildSingularity } from './generators/singularity';
import { buildTowers } from './generators/towers';
import { buildMonad } from './generators/monad';
import { buildContentSchedule } from './generators/content-schedule';
import { buildCharacters } from './extractor/specs/character';
import { buildMonsters } from './extractor/specs/monster';
import { buildMonsterSkills } from './generators/monster-skills';
import { buildTranscend } from './extractor/transcend';
import { loadTable } from './lib/tables';
import { buildSlugMap } from './lib/slug';
import { buildEquipment } from './generators/equipment';
import { buildSolver, type SolverSetsView } from './generators/solver';
import { buildBosses } from './generators/bosses';
import { buildItemSources } from './generators/sources';
import { buildEnhanceRules } from './generators/enhance';
import { buildProgression } from './generators/progression';
import { buildQuirks } from './generators/quirks';
import { buildItems } from './generators/items';
import { buildAssetTypes, buildGoods } from './generators/goods';
import { buildCostumes } from './generators/costumes';
import { buildItemCatalog } from './generators/item-catalog';
import { buildEtherIncome } from './generators/ether-income';
import { buildGameConfig } from './generators/game-config';
import { buildGameVersion } from './generators/game-version';
import { buildStaminaCosts } from './generators/stamina-costs';
import { buildBgmMapping } from './generators/bgm-mapping';
import { buildWallpapers } from './generators/wallpapers';
import { buildCharactersList, lastingTeamBuffs } from './generators/characters-list';
import { buildEeEffects } from './generators/ee-effects';
import { buildDamageScaling } from './generators/damage-scaling';
import { buildSkills } from './generators/skills';
import { buildUnlockContent } from './generators/unlock-content';
import { buildRecruit } from './generators/recruit';
import { buildCharacterRelease } from './generators/character-release';
import { buildEtherRankings } from './generators/ether-rankings';
import { buildGearIcons, buildShopPriorities } from './generators/shop-priorities';
import { buildTimegateResources } from './generators/timegate-resources';
import { buildHeroGrowth } from './generators/hero-growth';
import { issuesMessage } from './extractor/core/validate';
import { buildChaosModule, buildChaosReactor } from './generators/chaos-equipment';
import { buildSingularityOptions } from './generators/singularity-options';
import { buildAstralPrisms } from './generators/astral-prisms';
import { buildPersonalGift } from './generators/personal-gift';
import { buildChaosRift } from './generators/chaos-rift';
import { buildVeryHard } from './generators/very-hard';
import { buildEffectGlossary, unknownFamilyTypes } from './lib/effects';
import { loadEffectFilters, validateEffectFilters } from './curated/effect-filters';
import {
  curatedBossIds,
  loadEquipmentCurated,
  validateEquipmentCurated,
} from './curated/equipment';

const OUT = resolve('data/extracted');

/**
 * Écrit un JSON au format CANONIQUE (cf. `lib/json`) — le même que celui des
 * fichiers committés dans `data/generated/`. La proposition est donc comparable
 * OCTET À OCTET à la donnée validée : `promote` ne voit que de vrais
 * changements de contenu, jamais du reformatage.
 */
const written = new Set<string>();
async function writeJson(relPath: string, data: unknown): Promise<void> {
  written.add(relPath);
  const text = await formatJson(data);
  writeFileSync(resolve(OUT, relPath), text);
  // Taille RÉELLE écrite (le canonique est indenté) — pas celle d'un
  // `JSON.stringify` compact qui sous-estimait d'un facteur ~2.
  console.log(`  ${relPath.padEnd(28)} ${(text.length / 1024).toFixed(0).padStart(6)} Ko`);
}

export async function buildProposal(): Promise<void> {
  mkdirSync(resolve(OUT, 'equipment'), { recursive: true });
  console.log(
    'datagen:build → data/extracted/ (proposition — `pnpm datagen:promote` pour valider)',
  );

  // 1) Entités. Les rencontres sont construites d'abord : la spec monstre
  // embarque spawns/summonedBy/linkedTo sur chaque entité (mémoïsé).
  const encounters = buildEncounters();
  const characters = buildCharacters();
  const monsters = buildMonsters();
  // Une valeur hors contrat arrête la proposition : publiée, elle donnerait une
  // fiche que le site ne sait pas rendre.
  const unknownValues = [
    issuesMessage('Personnages', characters.issues),
    issuesMessage('Monstres', monsters.issues),
  ].filter((m) => m !== undefined);
  if (unknownValues.length) throw new Error(unknownValues.join('\n'));
  const transcend = buildTranscend();
  const { skills } = buildSkills();
  const { skills: monsterSkills } = buildMonsterSkills();
  const equipment = buildEquipment();
  // Catalogue d'items UNIFIÉ (items + monnaies + costumes + curé baked).
  const goods = buildGoods();
  const catalog = buildItemCatalog({
    items: buildItems(),
    goods,
    costumes: buildCostumes(),
  });
  const { effects, byTooltip, byLabel, byKey, tooltipKinds } = buildEffectGlossary();
  // Taxonomie de filtre curée (famille UI + regroupement des variantes).
  const effectFilters = loadEffectFilters();
  const filterIssues = validateEffectFilters(effectFilters);
  if (filterIssues.length) {
    console.warn(`⚠ data/curated/effect-filters.json invalide :\n  ${filterIssues.join('\n  ')}`);
  }
  // Types de buff INCONNUS des règles de famille : à classer via
  // data/curated/effect-families.json (pas besoin de toucher au code).
  const unknown = unknownFamilyTypes();
  if (unknown.length) {
    console.warn(
      `⚠ ${unknown.length} type(s) de buff sans famille (→ special) : ${unknown.join(', ')}\n` +
        '  → classe-les dans data/curated/effect-families.json',
    );
  }

  // 2) Glossaire GLOBAL : fusion des glossaires transverses (source unique).
  // Le domaine monstre CONTRIBUE (slugs que les persos ne couvrent pas) mais
  // les libellés du domaine perso restent prioritaires (spread après).
  const glossaries: Glossaries = {
    grades: equipment.grades,
    statNames: equipment.statNames,
    statDescs: equipment.statDescs,
    classes: {
      ...equipment.classes,
      ...monsters.glossaries.classes,
      ...characters.glossaries.classes,
    },
    elements: { ...monsters.glossaries.elements, ...characters.glossaries.elements },
    subClasses: { ...monsters.glossaries.subClasses, ...characters.glossaries.subClasses },
    statScales: characters.glossaries.statScales,
    gifts: characters.glossaries.gifts,
    fusionTitle: characters.glossaries.fusionTitle,
    effects: Object.fromEntries(effects),
    effectByTooltip: Object.fromEntries(byTooltip),
    effectByLabel: Object.fromEntries(byLabel),
    effectByKey: {
      buff: Object.fromEntries(byKey.buff),
      debuff: Object.fromEntries(byKey.debuff),
    },
    // Taxonomie de filtre (famille UI + regroupement) des effets — éditorial,
    // même espace de clés que effectByKey. Alimente les filtres de /characters.
    effectFilters,
    tooltipKinds: Object.fromEntries(tooltipKinds),
    // Titres des modes de contenu (résolus sans mapping en dur) — glossaire
    // comme les éléments/classes ; les donjons vivent dans encounters.json.
    modes: encounters.modes,
    // Familles de modes (« Story », « Origin Story », « Special Request ») —
    // sélecteurs qui replient plusieurs slugs en une entrée.
    modeFamilies: encounters.modeFamilies,
    // Titres officiels des saisons de guild raid (« The Frost Legion »…) —
    // cartes de saison du picker de cible.
    guildRaidSeasons: encounters.guildRaidSeasons,
    // Passifs de PALIER résolus (`DungeonRank.options` → buff) — le site
    // affiche les rangs (singularity…) sans lire les tables du jeu.
    rankOptions: encounters.rankOptions,
    // Geas du guild raid (phase 2) — référencés par `DungeonRef.geasRewards`.
    geas: encounters.geas,
    // Monnaies par id numérique (lignes `asset` des rewardTables) — lu de
    // l'enum ASSET_TYPE du client, vérifié contre le catalogue goods.
    assetTypes: buildAssetTypes(goods),
    // Quirks de compte réduisant les stats affichées des boss (EFF/RES −10 %).
    bossQuirkMods: encounters.bossQuirkMods,
  };

  // 3) Écriture (types vérifiés contre les contrats).
  const charactersFile: CharactersFile = characters.characters;
  const monstersFile: MonstersFile = monsters.monsters;
  const transcendFile: TranscendFile = transcend;
  const skillsFile: SkillsFile = skills;
  const monsterSkillsFile: MonsterSkillsFile = monsterSkills;
  const itemsFile: ItemsFile = catalog;
  await writeJson('characters.json', charactersFile);
  await writeJson('characters-slug-to-id.json', buildSlugMap(Object.values(charactersFile)));
  // Donnée LISTE : effets agrégés par perso (buff/debuff + effectsBySource) pour
  // les filtres à facettes de /characters. Fichier dédié (records persos lean) ;
  // getCharacterListItems le fusionne. Clés = espace effectByKey + taxonomie.
  await writeJson(
    'characters-list.json',
    buildCharactersList({
      characters: charactersFile,
      skills: skillsFile,
      effects,
      byTooltip,
      byLabel,
      byKey,
      effectFilters,
      ee: equipment.ee,
      passives: equipment.passives,
      teamBuffs: lastingTeamBuffs(loadTable('BuffTemplet')),
    }),
  );
  // Effets comparables des EE (outil /contribute/ranking-helper) : clés de
  // comparaison normalisées depuis les effets BRUTS des passifs.
  await writeJson(
    'ee-effects.json',
    buildEeEffects({
      ee: equipment.ee,
      passives: equipment.passives,
      statNames: equipment.statNames,
      effects,
      byTooltip,
      byLabel,
    }),
  );
  await writeJson('monsters.json', monstersFile);
  await writeJson('transcend.json', transcendFile);
  await writeJson('skills.json', skillsFile);
  // Stats qui pilotent les dégâts de chaque perso (swap d'ATK, scalings
  // secondaires, DoT) — le damage calculator ne demande que celles-là.
  await writeJson('damage-scaling.json', buildDamageScaling());
  await writeJson('monster-skills.json', monsterSkillsFile);
  // Dictionnaire des donjons référencés par les `spawns` des monstres (la
  // localisation elle-même vit sur chaque entité monstre).
  const encountersFile: EncountersFile = encounters.dungeons;
  await writeJson('encounters.json', encountersFile);
  await writeJson('items.json', itemsFile);
  await writeJson('glossaries.json', glossaries);
  // Tables de récompense résolues (réf `DungeonRef.reward`/`rewardWin`/`rewardLose`).
  // FICHIER À PART, hors `glossaries.json` : 76 % de son poids, lu du seul
  // `lib/data/rewards` (serveur), alors que le glossaire voyage jusqu'au
  // navigateur avec les fiches perso/équipement — séparé, il ne le suit plus.
  const rewardTablesFile: RewardTablesFile = encounters.rewardTables;
  await writeJson('reward-tables.json', rewardTablesFile);
  // Conditions de déblocage des contenus (guide « Unlocking Content »).
  await writeJson('unlock-content.json', buildUnlockContent());
  // Domaine recrutement : pool custom, taux/coûts par type de bannière,
  // apparitions bannière des limited (guides general-guides).
  await writeJson('recruit.json', buildRecruit());
  // Date de sortie par perso (tri de /characters, bloc meta de la fiche) :
  // dérivée des fiches officielles des notes de MAJ committées, complétée par
  // le curé pour ce que l'archive ne couvre pas (roster de lancement, trou du
  // transfert de service). Fichier à part plutôt qu'un champ de characters.json
  // — le contrat de l'extracteur et le flux d'intégration de l'admin ne bougent pas.
  await writeJson('character-release.json', buildCharacterRelease());
  // Ether par classement (arène/guild raid/world boss/singularity) — guide
  // « Ether Income ».
  await writeJson('ether-rankings.json', buildEtherRankings());
  // Achats de shop par priorité (8 shops permanents dérivés ; éditorial curé) —
  // guide « Recommended Purchases by Shop ».
  // Catalogue et icônes d'équipement : les MÊMES que ci-dessus (source unique),
  // passés plutôt que reconstruits par chaque générateur de guide.
  const gearIcons = buildGearIcons(equipment);
  await writeJson('shop-priorities.json', buildShopPriorities({ catalog, gearIcons }));
  // Ressources timegatées (shops dérivés + non-shop curé, totaux hebdo/mensuel) —
  // guide « Weekly & Monthly Reference Tables ».
  await writeJson('timegate-resources.json', buildTimegateResources({ catalog, gearIcons }));
  // Systèmes de croissance des héros (tables numériques dérivées : limit break,
  // skill upgrade, EE/talisman, XP food) — guide « Growth Systems ».
  await writeJson('hero-growth.json', buildHeroGrowth({ catalog }));
  // Rotation Monad Gate (groupes + cadence ; ancre curée), compositions des
  // tours et calendrier des contenus saisonniers — cf. en-têtes des générateurs.
  await writeJson('singularity.json', buildSingularity());
  await writeJson('towers.json', buildTowers());
  await writeJson('content-schedule.json', buildContentSchedule());
  // Monad Gate : un thème partagé (récompenses, jauge, index des routes) + les
  // routes prêtes à rendre (libellés résolus au build — cf. header du
  // générateur), indexées par groupId dans UN fichier (lu côté serveur ; les
  // ~1,5 Mo ne partent jamais au client — cf. src/lib/data/monad.ts).
  const monad = buildMonad();
  mkdirSync(resolve(OUT, 'monad'), { recursive: true });
  // Nom STABLE (pas `theme-${id}`) : le lecteur l'importe statiquement — un nom
  // variable casserait l'import en silence au premier changement de thème ; le
  // `themeId` vit dans le fichier.
  await writeJson('monad/theme.json', monad.theme);
  await writeJson('monad/routes.json', Object.fromEntries(monad.routes.map((r) => [r.groupId, r])));
  const gameVersion = buildGameVersion();
  if (gameVersion) await writeJson('game-version.json', gameVersion);
  // Réglages de `GameConfigTemplet` cités par les guides (registre `{V/…}` du
  // site) : liste blanche, une clé disparue lève.
  await writeJson('game-config.json', buildGameConfig(gameVersion?.resVersion));
  // Revenus d'Ether du guide Ether Income, lus dans les tables (par palier,
  // par pack, par cycle, par heure) : une source disparue lève.
  await writeJson('ether-income.json', buildEtherIncome(gameVersion?.resVersion));
  // Coûts en Stamina cités par le guide Daily Stamina (Special Request par mode
  // et stage, Irregular Pursuit, boss limités de Story Hard) : un mode absent lève.
  await writeJson('stamina-costs.json', buildStaminaCosts(gameVersion?.resVersion));
  // Mapping de l'OST (jukebox /ost) : noms localisés + métadonnées, dérivés du
  // pool audio extrait (.gamedata/extracted/audio/bgm — cf. extract-audio) et des
  // tables lobby/textes. Suppose l'audio extrait en amont (extract → build).
  await writeJson('bgm_mapping.json', await buildBgmMapping());
  // Catalogue des wallpapers (/wallpapers) : pool jeu extrait (Cutin/Full/Banner/
  // Art — cf. extract-wallpapers) + HeroFullArt réutilisés + éditorial Outerpedia
  // (.editorial/, gitignoré → présent seulement sur une machine qui l'a), plus
  // les versions archivées `@n` (assets remplacés en place par le jeu).
  await writeJson('wallpapers.json', await buildWallpapers(gameVersion?.resVersion));

  const equip: EquipmentFiles = equipment;
  const slots: (keyof EquipmentFiles)[] = [
    'weapon',
    'accessory',
    'helmet',
    'armor',
    'gloves',
    'shoes',
    'talisman',
    'ee',
    'families',
    'pools',
    'passives',
    'breakLimits',
    'sets',
  ];
  for (const key of slots) await writeJson(`equipment/${key}.json`, equip[key]);

  // 4) Sources d'obtention : EXTRAITES (ExpectReward des donjons) + complément
  // curé (modes événementiels/boutiques, absents du client). Les boss résolus
  // couvrent l'union des deux.
  const { items: sources, bossTitleKeys } = buildItemSources();
  await writeJson('equipment/sources.json', sources);
  await writeJson('equipment/enhance.json', buildEnhanceRules());
  await writeJson('progression.json', buildProgression());
  await writeJson('quirks.json', buildQuirks());
  // Patch 1.4.23 : équipement Chaos, Astral Prisms et Personal Gift — décrits à
  // part (le moteur damage ne les modélise pas encore, cf. en-têtes).
  await writeJson('equipment/chaos-reactor.json', buildChaosReactor());
  await writeJson('equipment/chaos-module.json', buildChaosModule());
  // Bonus +15 des pièces éveillées (ajout 20/12/2026, demandé par le calculateur).
  await writeJson('equipment/singularity-options.json', buildSingularityOptions());
  await writeJson('astral-prisms.json', buildAstralPrisms());
  await writeJson('personal-gift.json', buildPersonalGift());
  // Combats du Chaos Rift et Regional Resonance du Very Hard (ajouts 1.4.23).
  await writeJson('chaos-rift.json', buildChaosRift());
  await writeJson('very-hard.json', buildVeryHard());
  const equipCurated = loadEquipmentCurated();
  const curatedIssues = validateEquipmentCurated(equipCurated);
  if (curatedIssues.length) {
    console.warn(`⚠ data/curated/equipment.json invalide :\n  ${curatedIssues.join('\n  ')}`);
  }
  const bossIds = new Set(curatedBossIds(equipCurated));
  for (const s of Object.values(sources)) for (const b of s.bosses) bossIds.add(b);
  await writeJson('equipment/bosses.json', buildBosses([...bossIds].sort(), bossTitleKeys));

  // SOLVER : les tables dérivées finies de l'app desktop gear-solver (téléchargées
  // telles quelles depuis le repo — cf. datagen/generators/solver.ts). La vue des
  // sets vient du MÊME buildEquipment() que ci-dessus (source unique).
  mkdirSync(resolve(OUT, 'solver'), { recursive: true });
  const solver = buildSolver({
    setsView: equipment.sets as unknown as SolverSetsView,
    resVersion: gameVersion?.resVersion,
    catalog,
  });
  for (const [name, data] of solver.files) await writeJson(`solver/${name}`, data);
  await writeJson('solver/version.json', solver.version);

  // En FIN de build seulement : un générateur qui lève laisse la proposition d'avant.
  const ghosts = pruneProposal(OUT, written);
  if (ghosts.length)
    console.warn(`⚠ retiré(s) de la proposition, plus produit(s) : ${ghosts.join(', ')}`);

  console.log(
    `\nOK — ${Object.keys(charactersFile).length} persos, ${Object.keys(skillsFile).length} skills, ` +
      `${Object.keys(monstersFile).length} monstres (${Object.keys(monsterSkillsFile).length} skills), ` +
      `${Object.keys(itemsFile).length} items, ${effects.size} effets.`,
  );
}

if (isMain(import.meta.url)) {
  buildProposal().catch((e) => {
    console.error(`\n\x1b[31mErreur : ${e?.message ?? e}\x1b[0m`);
    process.exit(1);
  });
}
