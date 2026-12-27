import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { collectComics } from '@datagen/assets/collect-comics';
import { pushEditorial } from '@datagen/assets/editorial';
import { syncComicsSeed } from '@datagen/assets/sync-comics-seed';
import { COMIC_LANGS, type ComicLang } from '@datagen/generators/comics';
import { groupByStem, splitComicName } from '../ui/comics-group.mjs';
import {
  EDITORIAL_COMICS,
  type Outcome,
  type OwnFamily,
  type Report,
  journal,
  pushAssets,
} from './common';
import { commitPaths, pushedStatePaths, upstreamRefusal } from './git';

// ---------------------------------------------------------------- comics -----

/** Nom de fichier ASSAINI : basename seul, jeu de caractères clos. */
function safeName(name: string): string | null {
  const base = basename(name);
  return /^[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/i.test(base) ? base : null;
}

export interface ComicUpload {
  name: string;
  /** Contenu du fichier en base64 (l'écran lit l'image côté navigateur). */
  data: string;
}

/** Les planches d'UNE langue dans un envoi — celle du dossier où elles vont. */
export interface ComicBatch {
  lang: ComicLang;
  files: ComicUpload[];
}

/** Une BD : son radical, et sa planche dans chaque langue où elle est venue. */
export interface ComicGroup {
  stem: string;
  slots: Partial<Record<ComicLang, ComicUpload>>;
}

/**
 * La langue que dit le NOM d'une planche (`_EN`, `_JP`, `_KR` juste avant
 * l'extension, sans égard à la casse), ou `null`. La règle vit dans
 * `ui/comics-group.mjs`, que la page charge aussi.
 */
export function comicLangOf(name: string): ComicLang | null {
  return splitComicName(name, COMIC_LANGS).lang;
}

/**
 * Les planches regroupées par BD, dans l'ordre d'arrivée (cf. `groupByStem`).
 * Une planche va dans la langue qu'elle porte (`lang`), sinon dans celle de son
 * nom, sinon dans `fallback`.
 */
export function groupComics(
  files: (ComicUpload & { lang?: ComicLang })[],
  fallback: ComicLang = COMIC_LANGS[0],
): ComicGroup[] {
  return groupByStem(files, COMIC_LANGS, fallback);
}

/** Ce que `addComics` écrit et lance, injecté : le pool, la chaîne, git. */
export interface ComicsDeps {
  /** Le pool éditorial des BD : un dossier par langue. */
  dir: string;
  /** Pourquoi rien ne doit partir de ce poste (en retard, GitHub muet), ou `null`. */
  behind: () => Promise<string | null>;
  /** Conversion webp et manifeste (`assets:collect-comics`). */
  collect: () => Promise<{ made: number; skipped: number }>;
  /** Sauvegarde des originaux (`editorial:push`). */
  pushEditorial: () => Promise<void>;
  /** `assets:push --only` : cette famille du staging sur R2, puis la purge de l'edge. */
  pushAssets: (only: OwnFamily) => Promise<{ ok: boolean; error: string }>;
  /** Repli committé réaligné sur le manifeste en ligne ; rend ce qu'il a fait. */
  syncSeed: () => string;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
}

/** Celles de la route : le vrai pool, la vraie chaîne, le vrai `commitPaths`. */
export const COMICS_DEPS: ComicsDeps = {
  dir: EDITORIAL_COMICS,
  behind: () => upstreamRefusal(),
  collect: collectComics,
  pushEditorial,
  pushAssets,
  syncSeed: () => syncComicsSeed(),
  commitPaths,
};

/** Au-delà, le message de commit dit « et N autres » (comme celui des rangs). */
const COMICS_NAMED = 3;

/**
 * Dépose des planches dans le pool éditorial — plusieurs BD, plusieurs langues,
 * chaque fichier dans le dossier de SA langue — puis rejoue UNE fois la
 * sous-chaîne 4-comics de `pnpm images`, et ELLE SEULE : la chaîne complète
 * collecte aussi persos, audio et wallpapers, sans rapport avec une BD ajoutée.
 * Un envoi = un commit, quel que soit le nombre de BD et de langues : une BD en
 * trois langues en demandait trois.
 *
 * Tout est contrôlé AVANT la première écriture : une langue inconnue ou un nom
 * refusé n'écrit rien, ni ce fichier ni ceux qui le précèdent dans l'envoi.
 *
 * `assets:push` n'envoie que `images/4-comics/`, et reste incrémental (diff sha1 contre
 * `pushed.json`), donc seules les nouvelles clés partent réellement.
 */
export async function addComics(
  batches: ComicBatch[],
  report?: Report,
  deps: ComicsDeps = COMICS_DEPS,
): Promise<Outcome> {
  const drops: (ComicUpload & { lang: ComicLang })[] = [];
  for (const batch of Array.isArray(batches) ? batches : []) {
    if (!COMIC_LANGS.includes(batch.lang))
      return { ok: false, log: [`Langue inconnue : ${batch.lang}`] };
    for (const f of batch.files ?? []) {
      const name = safeName(f.name);
      if (!name) return { ok: false, log: [`Nom de fichier refusé : ${f.name}`] };
      drops.push({ name, data: f.data, lang: batch.lang });
    }
  }
  if (!drops.length) return { ok: false, log: ['Aucun fichier.'] };

  // Avant le premier fichier : un poste en retard enverrait un manifeste sans les BD
  // publiées par l'autre.
  const refusal = await deps.behind();
  if (refusal) return { ok: false, log: [refusal, '`git pull --rebase`, puis recommencer.'] };

  const j = journal(report);
  const log = j.lines;
  for (const f of drops) {
    const dir = resolve(deps.dir, f.lang);
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, f.name), Buffer.from(f.data, 'base64'));
    j.done(`déposé : ${f.lang}/${f.name}`);
  }

  j.doing('conversion webp');
  const made = await deps.collect();
  j.done(`conversion webp : ${made.made} produites, ${made.skipped} déjà à jour.`);

  j.doing('sauvegarde des originaux sur R2 (editorial:push)');
  await deps.pushEditorial();
  j.done('originaux sauvegardés sur R2 (editorial:push).');

  j.doing('push R2 du staging, puis purge de l’edge — l’étape la plus lente');
  const push = await deps.pushAssets('images/4-comics/');
  if (!push.ok) return { ok: false, log: [...log, `assets:push a échoué : ${push.error}`] };
  j.done('poussé sur R2 — la galerie lit le manifeste à la requête.');

  j.done(`repli committé : ${deps.syncSeed()}.`);

  // Le message nomme les BD par leur radical, sans le préfixe commun des
  // planches officielles (`outerplane_comic08` → `comic08`), puis les langues.
  const stems = [...new Set(groupComics(drops).map((g) => g.stem.replace(/^outerplane_/, '')))];
  const langs = COMIC_LANGS.filter((l) => drops.some((f) => f.lang === l));
  const others = stems.length - COMICS_NAMED;
  const commit = deps.commitPaths(
    ['data/generated/comics.json', ...pushedStatePaths()],
    `chore(assets): 4-comics ${stems.slice(0, COMICS_NAMED).join(', ')}${others > 0 ? ` et ${others} autres` : ''} (${langs.join(', ')})`,
    report,
  );
  return { ok: commit.ok, log: [...log, ...commit.log] };
}
