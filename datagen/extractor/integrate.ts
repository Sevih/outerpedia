/**
 * INTÉGRATION PAR ENTITÉ — le geste de validation HUMAIN.
 *
 * `data/generated/` ne contient que du validé : rien n'y entre sans un clic
 * dans l'admin. Intégrer un perso =
 *   1. merger SON entrée (extraction fraîche) dans `characters.json` ;
 *   2. merger SES skills dans `skills.json` ;
 *   3. régénérer la carte des slugs (depuis le committé) ;
 *   4. régénérer les dates de sortie (`character-release.json`) — le perso doit
 *      avoir la sienne le jour même, pas au prochain `datagen:build` ;
 *   5. stager SES images depuis les assets extraits du jeu (conversion webp).
 *
 * L'ordre des clés existantes est préservé (nouvelle entrée en fin) → diffs
 * git minimaux. Les sorties transverses (glossaires, transcend) restent du
 * ressort de la revue globale.
 *
 * Les écritures sont isolées dans des cœurs à chemin injectable
 * (`integrateCharacterData`, `integrateMonsterData`) : c'est la partie
 * destructive (merge dans les fichiers committés), donc la partie testée
 * (`integrate.test.ts`) — les wrappers publics ne font qu'y brancher
 * l'extraction fraîche et le staging d'images.
 */
import { resolve } from 'node:path';
import { readCuratedJson, writeJson as writeCanonicalJson } from '../lib/json';
import { characterAssetRequests, skillIconsOf } from '../assets/manifest';
import { buildImageIndex } from '../assets/source';
import { stageAssets, type StageResult } from '../assets/stage';
import { buildSkills } from '../generators/skills';
import { releasesFor, type CharacterReleaseFile } from '../generators/character-release';
import { buildMonsterSkills } from '../generators/monster-skills';
import { buildEncounters } from '../generators/encounters';
import { buildSlugMap } from '../lib/slug';
import { buildCharacters } from './specs/character';
import type { Character } from './specs/character';
import { buildMonsters } from './specs/monster';
import type { Monster } from './specs/monster';
import { syncDerived } from '../sync-derived';

const GEN = resolve('data/generated');

type Dict = Record<string, unknown>;
// `dir` injectable : les tests travaillent sur un dossier temporaire, jamais
// sur le vrai `data/generated`. Lecture via `readCuratedJson` : un fichier
// PRÉSENT mais CASSÉ (JSON tronqué, conflit git non résolu) LÈVE en nommant le
// fichier — jamais un `{}` silencieux. Sinon on mergerait UNE entité sur du vide
// et l'écriture PERDRAIT toutes les autres du committé (audit X2 — même famille
// que F1/E2 : lecture ratée traitée comme un vide, qui purge sans un mot).
const readJson = (dir: string, rel: string): Dict => {
  const data = readCuratedJson<Dict>(resolve(dir, rel));
  if (data === undefined) throw new Error(`${resolve(dir, rel)} : fichier absent`);
  return data;
};
/** Comme `readJson`, mais `{}` si le fichier n'existe pas ENCORE (1re
 * intégration, cas normal). Un fichier présent mais cassé LÈVE quand même. */
const readJsonOr = (dir: string, rel: string): Dict =>
  readCuratedJson<Dict>(resolve(dir, rel)) ?? {};
// Écrit au format CANONIQUE (`lib/json`) — celui de `datagen:build` et des
// fichiers committés → le diff git se limite au perso intégré, sans re-mise en
// forme parasite du reste du fichier.
const writeJson = async (dir: string, rel: string, data: unknown): Promise<void> =>
  writeCanonicalJson(resolve(dir, rel), data);
/** Copie dans `into` les skills d'une entité présents dans `from` (référencés
 * par id) — LA boucle de collecte partagée par les bundles et les merges
 * d'intégration (perso, monstre, lot d'encounter). */
const pickSkills = (ids: readonly string[], from: Dict, into: Dict = {}): Dict => {
  for (const sid of ids) if (from[sid]) into[sid] = from[sid];
  return into;
};

export interface IntegrateReport {
  id: string;
  /** Fichiers de données écrits. */
  files: string[];
  /** Bilan du staging d'images (produits / déjà là / manquants). */
  assets: StageResult;
}

/** Le personnage tel que l'EXTRACTION FRAÎCHE le voit (proposition, non committé). */
export function extractedCharacter(id: string): Character | undefined {
  return buildCharacters().characters[id];
}

/** Perso frais + SES skills frais (la vue « extracteur » complète de l'admin). */
export function extractedBundle(
  id: string,
): { char: Character; skills: Record<string, unknown> } | undefined {
  const char = buildCharacters().characters[id];
  if (!char) return undefined;
  return { char, skills: pickSkills(char.skills, buildSkills().skills) };
}

/**
 * Cœur DONNÉES de l'intégration perso (étapes 1–3) : merge de l'entité, de
 * ses skills et régénération des slugs dans `dir`. Séparé du wrapper pour
 * être testable sur un dossier temporaire (les écritures sont destructives).
 * Retourne les fichiers écrits.
 */
export async function integrateCharacterData(
  dir: string,
  char: Character,
  freshSkills: Record<string, unknown>,
  releases?: CharacterReleaseFile,
): Promise<string[]> {
  // 1) Tout lire et calculer AVANT la première écriture : un fichier abîmé lève
  // ici, sans héros ajouté à moitié.
  const characters = readJson(dir, 'characters.json');
  characters[char.id] = char;
  const skills = pickSkills(char.skills, freshSkills, readJson(dir, 'skills.json'));
  const slugs = buildSlugMap(Object.values(characters) as unknown as Character[]);

  const files = ['characters.json', 'skills.json', 'characters-slug-to-id.json'];

  // 2) Le perso en DERNIER : coupé avant, il reste absent du validé, donc
  // toujours proposé par la revue ; le relancer réécrit tout.
  await writeJson(dir, 'skills.json', skills);

  // 3) Dates de sortie, dérivées comme les skills par le wrapper (le cœur ne
  // fait qu'écrire). Absentes = appel hors admin (tests) : on n'écrit rien
  // plutôt que de produire un fichier partiel.
  if (releases) {
    await writeJson(dir, 'character-release.json', releases);
    files.push('character-release.json');
  }
  await writeJson(dir, 'characters-slug-to-id.json', slugs);
  await writeJson(dir, 'characters.json', characters);

  return files;
}

/** Intègre UN personnage : données + images. Déclenché par l'admin uniquement. */
export async function integrateCharacter(id: string): Promise<IntegrateReport> {
  const fresh = buildCharacters();
  const char = fresh.characters[id];
  if (!char) throw new Error(`perso ${id} absent de l'extraction fraîche`);
  const freshSkills = buildSkills().skills;

  // Dates de sortie du validé UNE FOIS LE PERSO DEDANS — calculées AVANT la
  // moindre écriture : si le nouveau n'a de date d'aucune source (sa note de
  // patch n'est pas encore dans l'archive committée), `releasesFor` lève et
  // l'intégration s'arrête sans avoir touché à `characters.json`, plutôt que de
  // laisser le validé à jour et les dates en retard. Le message dit quoi
  // ajouter à `data/curated/character-release.json` ; l'admin l'affiche tel quel.
  const committed = readJson(GEN, 'characters.json') as unknown as Record<string, Character>;
  const releases = releasesFor({ ...committed, [char.id]: char });

  // Ses images sont préparées avant d'écrire : un index illisible n'empêche plus
  // la re-dérivation des dégâts d'un perso déjà écrit.
  const index = buildImageIndex();
  const requests = characterAssetRequests(
    char as unknown as Record<string, unknown>,
    skillIconsOf(char as unknown as Record<string, unknown>, freshSkills as never),
  );

  // 1–4) Données (entité + skills + slugs + dates de sortie).
  const files = await integrateCharacterData(GEN, char, freshSkills, releases);

  // 5) Ses images, depuis les assets extraits du jeu.
  const assets = await stageAssets(requests, index);

  // 6) Re-dérivation damage + solver : ces artefacts lisent le roster et les
  // skills INTÉGRÉS qu'on vient de changer (cf. datagen/sync-derived.ts —
  // constat du 22/09/2026 : sans ce chaînon, un perso intégré n'existait pour
  // le calculateur et gear-solver qu'au prochain `damage:build` manuel).
  await syncAfterIntegration(`perso ${id}`);

  return { id, files, assets };
}

/**
 * Enrobe `syncDerived` d'un message d'échec ACTIONNABLE : l'intégration
 * elle-même est déjà écrite — si la re-dérivation casse, l'admin doit savoir
 * que le validé est bon et que seul `pnpm datagen:sync-derived` est à rejouer.
 */
async function syncAfterIntegration(what: string): Promise<void> {
  try {
    await syncDerived();
  } catch (e) {
    throw new Error(
      `${what} : INTÉGRÉ, mais la re-dérivation damage/solver a échoué (${(e as Error).message}) — ` +
        'corriger puis relancer `pnpm datagen:sync-derived`.',
    );
  }
}

// --- monstres ------------------------------------------------------------------

/** Monstre frais + SES skills frais (la vue « extracteur » de l'admin). */
export function extractedMonsterBundle(
  id: string,
): { monster: Monster; skills: Record<string, unknown> } | undefined {
  const monster = buildMonsters().monsters[id];
  if (!monster) return undefined;
  return { monster, skills: pickSkills(monster.skills, buildMonsterSkills().skills) };
}

export interface IntegrateMonsterReport {
  id: string;
  files: string[];
}

/**
 * Intègre UN monstre (bouton « Enregistrer » de l'admin) : son entrée dans
 * `monsters.json` (localisation `spawns`/`summonedBy`/`linkedTo` incluse), ses
 * skills dans `monster-skills.json`, et les DONJONS référencés par ses spawns
 * dans `encounters.json` (sinon réfs pendantes côté site). Les titres de modes
 * (`glossaries.modes`) restent du ressort de la revue globale, comme tout
 * glossaire. Pas d'images ici (les portraits `MT_*` relèvent du manifest
 * d'assets global).
 */
export async function integrateMonster(id: string): Promise<IntegrateMonsterReport> {
  const monster = buildMonsters().monsters[id];
  if (!monster) throw new Error(`monstre ${id} absent de l'extraction fraîche`);
  const freshSkills = buildMonsterSkills().skills;

  const files = await integrateMonsterData(
    GEN,
    monster,
    freshSkills,
    () => buildEncounters().dungeons,
  );
  // monsters.json / encounters.json nourrissent damage/targets.ts (cibles du
  // calculateur) — même chaînon que le perso.
  await syncAfterIntegration(`monstre ${id}`);
  return { id, files };
}

/**
 * Cœur DONNÉES de l'intégration monstre : merge de l'entité, de ses skills et
 * des donjons de ses spawns dans `dir`. `freshDungeons` est PARESSEUX : les
 * encounters ne sont construits (et `encounters.json` touché) que si le
 * monstre spawne quelque part — même contrat que l'original. Retourne les
 * fichiers écrits.
 */
export async function integrateMonsterData(
  dir: string,
  monster: Monster,
  freshSkills: Record<string, unknown>,
  freshDungeons: () => Record<string, unknown>,
): Promise<string[]> {
  // Même ordre que le perso : tout lire, puis écrire, l'entité en dernier.
  const monsters = readJsonOr(dir, 'monsters.json');
  monsters[monster.id] = monster;
  const skills = pickSkills(monster.skills, freshSkills, readJsonOr(dir, 'monster-skills.json'));

  const files = ['monsters.json', 'monster-skills.json'];
  let encounters: Dict | undefined;
  if (monster.spawns?.length) {
    const dungeons = freshDungeons();
    encounters = readJsonOr(dir, 'encounters.json');
    for (const s of monster.spawns) {
      if (dungeons[s.dungeon]) encounters[s.dungeon] = dungeons[s.dungeon];
    }
    files.push('encounters.json');
  }
  await writeJson(dir, 'monster-skills.json', skills);
  if (encounters) await writeJson(dir, 'encounters.json', encounters);
  await writeJson(dir, 'monsters.json', monsters);

  return files;
}

export interface IntegrateModeReport {
  mode: string;
  /** Ids intégrés (spawnés dans le mode + adds rattachés). */
  ids: string[];
  files: string[];
}

/**
 * Intègre TOUS les monstres d'un MODE DE JEU (bouton « Enregistrer le mode »
 * du listing admin) : ceux qui SPAWNENT dans un donjon du mode, plus leurs
 * ADDS rattachés (`summonedBy`/`linkedTo` vers un monstre du lot — un boss
 * sans ses adds casse la vue kit côté site). Mêmes effets que
 * `integrateMonster`, en UNE lecture/écriture par fichier.
 */
export async function integrateMonsterMode(mode: string): Promise<IntegrateModeReport> {
  const fresh = buildMonsters().monsters;
  const freshSkills = buildMonsterSkills().skills;
  const enc = buildEncounters();

  const ids = new Set<string>();
  for (const m of Object.values(fresh)) {
    if ((m.spawns ?? []).some((s) => enc.dungeons[s.dungeon]?.mode === mode)) ids.add(m.id);
  }
  if (!ids.size) throw new Error(`aucun monstre ne spawne dans le mode « ${mode} »`);
  for (const m of Object.values(fresh)) {
    if (ids.has(m.id)) continue;
    const anchors = [...(m.summonedBy ?? []), ...(m.linkedTo ?? [])];
    if (anchors.some((a) => ids.has(a))) ids.add(m.id);
  }

  const monsters = readJsonOr(GEN, 'monsters.json');
  const skills = readJsonOr(GEN, 'monster-skills.json');
  const encounters = readJsonOr(GEN, 'encounters.json');
  for (const id of ids) {
    const m = fresh[id];
    monsters[id] = m;
    pickSkills(m.skills, freshSkills, skills);
    for (const s of m.spawns ?? []) {
      if (enc.dungeons[s.dungeon]) encounters[s.dungeon] = enc.dungeons[s.dungeon];
    }
  }
  await writeJson(GEN, 'monster-skills.json', skills);
  await writeJson(GEN, 'encounters.json', encounters);
  await writeJson(GEN, 'monsters.json', monsters);

  await syncAfterIntegration(`mode ${mode}`);

  return {
    mode,
    ids: [...ids].sort(),
    files: ['monsters.json', 'monster-skills.json', 'encounters.json'],
  };
}
