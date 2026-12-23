/**
 * L'annonce « à promouvoir » (`pendingProposal`) : ce que dit le promote à blanc,
 * et quand il est relancé. Le promote ne part jamais d'ici en commande ; la sortie est celle de
 * `promote()`, joué pour de vrai (à blanc) sur deux dossiers temporaires.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { promote } from '@datagen/promote';
import { formatJson } from '@datagen/lib/json';
import {
  forgetProposal,
  pendingProposal,
  proposalState,
  runBounded,
  type ProposalDisk,
} from './actions';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'proposal-quick-'));
  forgetProposal();
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const disk = (over: Partial<ProposalDisk> = {}): ProposalDisk => ({
  stamp: () => 'a',
  stale: () => null,
  busy: () => false,
  dryRun: async () => ({
    code: 0,
    out: 'promotion extrait → validé : 88 identique(s), 0 différent(s)',
  }),
  ...over,
});

type Files = Record<string, unknown>;
/** Le vrai `promote()`, à blanc, sur ces deux dossiers : sa sortie console. */
async function realDryRun(extracted: Files, generated: Files) {
  const write = async (side: string, files: Files) => {
    for (const [file, data] of Object.entries(files)) {
      const path = join(root, side, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, await formatJson(data));
    }
  };
  await write('src', extracted);
  await write('dst', generated);
  const lines: string[] = [];
  const say = (line: unknown) => void lines.push(...String(line).split('\n'));
  vi.spyOn(console, 'log').mockImplementation(say);
  vi.spyOn(console, 'warn').mockImplementation(say);
  await promote({ src: join(root, 'src'), dst: join(root, 'dst') });
  return { code: 0, out: lines.join('\n') };
}

describe('pendingProposal — ce que le promote écrirait', () => {
  const HERO = { '2000001': { name: 'Aer', skills: ['1'] } };
  const generated = {
    'characters.json': HERO,
    'skills.json': { '1': { name: 'Coup' } },
    'glossaries.json': { a: 1 },
    'solver/version.json': { hash: 'x' },
  };

  it('un perso non intégré et ses skills seuls : rien (le faux signal du 23/12)', async () => {
    const extracted = {
      ...generated,
      'characters.json': { ...HERO, '2400015': { name: '', skills: ['12601'] } },
      'skills.json': { '1': { name: 'Coup' }, '12601': { name: '' } },
    };
    const dryRun = () => realDryRun(extracted, generated);
    expect(await pendingProposal(disk({ dryRun }))).toEqual([]);
  });

  it('tous les fichiers comptent, `solver/` compris ; un fichier retenu, non', async () => {
    const extracted = {
      ...generated,
      'characters.json': { ...HERO, '2400015': { name: '', skills: [] } },
      'glossaries.json': { a: 2 },
      'solver/version.json': { hash: 'y' },
      // Une réf insécable au perso non intégré : le promote retient ce fichier.
      'ee-effects.json': { BID_CEQUIP_2400015: { v: 1 } },
    };
    const dryRun = () => realDryRun(extracted, { ...generated, 'ee-effects.json': {} });
    expect(await pendingProposal(disk({ dryRun }))).toEqual([
      'glossaries.json',
      'solver/version.json',
    ]);
  });

  it('sans build, périmée, ou pendant un travail de « Patch » : rien, et rien n’est lancé', async () => {
    const dryRun = vi.fn(disk().dryRun);
    expect(await pendingProposal(disk({ dryRun, stamp: () => null }))).toEqual([]);
    expect(await pendingProposal(disk({ dryRun, stale: () => 'plus vieux' }))).toEqual([]);
    expect(await pendingProposal(disk({ dryRun, busy: () => true }))).toEqual([]);
    expect(dryRun).not.toHaveBeenCalled();
  });

  it('relancé seulement quand un fichier a changé ; deux lectures ensemble, un seul', async () => {
    let stamp = 'a';
    const dryRun = vi.fn(disk().dryRun);
    const d = disk({ dryRun, stamp: () => stamp });
    await Promise.all([pendingProposal(d), pendingProposal(d)]);
    await pendingProposal(d);
    expect(dryRun).toHaveBeenCalledTimes(1);
    stamp = 'b';
    await pendingProposal(d);
    expect(dryRun).toHaveBeenCalledTimes(2);
  });

  it('un fichier écrit pendant le dry-run : son résultat n’est pas gardé', async () => {
    let stamp = 'a';
    const dryRun = vi.fn(async () => {
      stamp = 'b';
      return disk().dryRun();
    });
    const d = disk({ dryRun, stamp: () => stamp });
    await pendingProposal(d);
    stamp = 'a';
    await pendingProposal(d);
    expect(dryRun).toHaveBeenCalledTimes(2);
  });

  it('un échec se dit, avec sa raison', async () => {
    const fail = (r: Awaited<ReturnType<ProposalDisk['dryRun']>>) => {
      forgetProposal();
      return pendingProposal(disk({ dryRun: async () => r }));
    };
    await expect(fail({ code: 1, out: '\nErreur : JSON illisible' })).rejects.toThrow(
      'promote à blanc : Erreur : JSON illisible',
    );
    await expect(fail({ code: null, out: '' })).rejects.toThrow('code inconnu');
    await expect(fail({ code: null, out: '', error: 'spawn ENOENT' })).rejects.toThrow('ENOENT');
    await expect(fail({ code: 0, out: 'autre chose' })).rejects.toThrow('non reconnue');
  });

  it('un échec est gardé pour la même empreinte ; « Réessayer » ou un fichier changé le relance', async () => {
    let stamp = 'a';
    const dryRun = vi.fn(async () => ({ code: 1, out: 'Erreur : illisible' }));
    const d = disk({ dryRun, stamp: () => stamp });
    const failed = { files: [], error: 'promote à blanc : Erreur : illisible' };
    expect(await proposalState({}, d)).toEqual(failed);
    expect(await proposalState({}, d)).toEqual(failed);
    expect(dryRun).toHaveBeenCalledTimes(1);
    expect(await proposalState({ retry: true }, d)).toEqual(failed);
    expect(dryRun).toHaveBeenCalledTimes(2);
    stamp = 'b';
    await proposalState({}, d);
    expect(dryRun).toHaveBeenCalledTimes(3);
  });

  it('« Réessayer » pendant un dry-run en cours l’attend, sans en lancer un second', async () => {
    const dryRun = vi.fn(disk().dryRun);
    const d = disk({ dryRun });
    await Promise.all([proposalState({}, d), proposalState({ retry: true }, d)]);
    expect(dryRun).toHaveBeenCalledTimes(1);
  });

  it('`runBounded` : la sortie d’une commande ; passé le délai, elle est arrêtée et il est nommé', async () => {
    expect(await runBounded(process.execPath, ['-e', 'console.log("fini")'], 20_000)).toEqual({
      code: 0,
      out: 'fini',
    });
    const late = await runBounded(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], 500);
    expect(late.error).toBe('délai de 0.5 s dépassé, arrêté');
  });
});
