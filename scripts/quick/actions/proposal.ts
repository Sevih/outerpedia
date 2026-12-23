/**
 * L'annonce « à promouvoir » du tableau de bord : ce que `pnpm datagen:promote`
 * écrirait VRAIMENT. Pas de comparaison refaite ici : c'est la commande elle-même,
 * à blanc, donc avec toutes ses gardes (persos non intégrés, skills sans perso,
 * rétentions, fichiers retenus) et sur tous ses fichiers. L'ancienne règle, quatre
 * fichiers comparés à la main, annonçait des skills que le promote écarte et
 * manquait `glossaries.json` ou `solver/` (sevih, 23/12/2026).
 *
 * Une commande à part et non `promote()` ici : il relit et reformate des dizaines
 * de Mo, et le serveur ne répondrait plus pendant ce temps. Relancée seulement
 * quand un fichier lu a changé (`stamp`).
 */
import { spawn, type SpawnOptions } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runningPatchJob, spawnLauncher } from '@/lib/admin/patch-runner';
import { walkFiles } from '@datagen/lib/fs';
import { gamedataRoot } from '@datagen/lib/paths';
import { staleProposal } from '@datagen/lib/proposal';
import { parsePromoteOutput } from '../promote-output';

const EXTRACTED = resolve('data/extracted');
const GENERATED = resolve('data/generated');
const TIMEOUT_MS = 60_000;

/** Les lectures de l'annonce, injectées. */
export interface ProposalDisk {
  /** `null` : jamais de build sur ce poste. Sinon l'empreinte de ce que le promote lit. */
  stamp: () => string | null;
  /** Pourquoi le promote refuserait la proposition entière ; `null` : à jour. */
  stale: () => string | null;
  /** Un travail de « Patch » tourne : la proposition peut être à moitié écrite. */
  busy: () => boolean;
  /** Le promote à blanc : son code et toute sa sortie. Jamais `--apply`. */
  dryRun: () => Promise<{ code: number | null; out: string; error?: string }>;
}

export const PROPOSAL_DISK: ProposalDisk = {
  stamp: () => {
    if (!existsSync(EXTRACTED)) return null;
    const parts: string[] = [];
    const add = (path: string): void => {
      const st = statSync(path, { throwIfNoEntry: false });
      if (st) parts.push(`${path}:${st.size}:${st.mtimeMs}`);
    };
    for (const dir of [EXTRACTED, GENERATED])
      if (existsSync(dir)) walkFiles(dir, (abs) => add(abs), { sorted: true });
    // Ce qui est hébergé (rétention des catalogues), et le jeu extrait (péremption).
    add(resolve('datagen/assets/pushed.json'));
    add(join(gamedataRoot(), 'files/bundles/manifest.dat'));
    return parts.join('\n');
  },
  stale: () => staleProposal(EXTRACTED, gamedataRoot()),
  busy: () => runningPatchJob() !== undefined,
  dryRun: async () => {
    const lines: string[] = [];
    const launch = spawnLauncher((line) => lines.push(line), ((
      cmd: string,
      args: string[],
      options: SpawnOptions,
    ) => spawn(cmd, args, { ...options, timeout: TIMEOUT_MS })) as unknown as typeof spawn);
    // Ce que lance `pnpm datagen:promote`, sans pnpm entre les deux : un seul
    // processus, que le délai arrête vraiment.
    const args = ['--import', 'tsx', 'datagen/promote.ts'];
    const { code, error } = await launch(process.execPath, args);
    return { code, out: lines.join('\n'), ...(error ? { error } : {}) };
  },
};

/** Le dernier dry-run, pour l'empreinte qu'il a lue ; partagé par deux pages ouvertes ensemble. */
let memo: { stamp: string; files: Promise<string[]> } | null = null;

/** Oublie le dernier dry-run (tests). */
export const forgetProposal = (): void => {
  memo = null;
};

async function readDryRun(disk: ProposalDisk): Promise<string[]> {
  const { code, out, error } = await disk.dryRun();
  if (error || code !== 0) {
    const last = out
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('Erreur'));
    throw new Error(`promote à blanc : ${error ?? last ?? `échec (code ${code ?? 'inconnu'})`}`);
  }
  const review = parsePromoteOutput(out);
  if (!review.ok) throw new Error('promote à blanc : sortie non reconnue');
  // Un fichier RETENU diffère, mais le promote ne l'écrit pas.
  return review.files.filter((f) => f.status !== 'retained').map((f) => f.file);
}

/**
 * Les fichiers que le promote écrirait, relatifs à `data/generated/`. Vide : rien
 * à annoncer — aucun build ici, rien de différent, une proposition périmée (il la
 * refuserait en entier), ou un travail de « Patch » en cours. Lève si le dry-run
 * échoue : un échec n'est ni « rien » ni une annonce.
 */
export async function pendingProposal(disk: ProposalDisk = PROPOSAL_DISK): Promise<string[]> {
  if (disk.busy()) return [];
  const stamp = disk.stamp();
  if (stamp === null || disk.stale()) return [];
  if (memo?.stamp === stamp) return memo.files;
  const run = { stamp, files: readDryRun(disk) };
  memo = run;
  try {
    const files = await run.files;
    // Un fichier a bougé pendant la lecture : ce résultat ne vaut que pour cette fois.
    if (memo === run && disk.stamp() !== stamp) memo = null;
    return files;
  } catch (e: unknown) {
    if (memo === run) memo = null;
    throw e;
  }
}
