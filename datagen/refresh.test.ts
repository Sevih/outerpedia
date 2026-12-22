/**
 * Tests de `refresh` — ses DÉCISIONS, isolées en fonctions pures : (re)générer
 * (`regenDecision`), re-dumper (`dumpDecision`), reprendre après échec
 * (`resumeDecision`), sauter une étape non outillée (`preflightPython`), et lire
 * les flags de la CLI (`cliOptions`). Le reste du flux est de l'orchestration à
 * effets de bord (execFileSync, pull) — non testable sans le jeu, et sa sortie
 * (data/generated) est déjà couverte par les invariants des générateurs.
 *
 * Tourne SANS `.gamedata` : seule `runChain` écrit, dans une racine temporaire.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cliOptions,
  dumpDecision,
  genSteps,
  isUnfinished,
  markUnfinished,
  owedSteps,
  preflightPython,
  readStamp,
  regenDecision,
  resumeDecision,
  runChain,
  sourceSignature,
  stepKey,
} from './refresh';
import { WIKI_EXTRACTED, WIKI_GENERATED, wikiDirOf } from './damage/skill-descs';

const base = {
  hasGamedata: true,
  force: false,
  changed: false,
  prevSig: 'A',
  currentSig: 'A',
  unfinished: false,
  owed: false,
};

describe('regenDecision — gating de la chaîne extract→build', () => {
  it('pas de .gamedata → jamais de génération (même --force / changed)', () => {
    expect(regenDecision({ ...base, hasGamedata: false, force: true, changed: true }).doGen).toBe(
      false,
    );
  });

  it('signature identique au dernier build → rien à faire', () => {
    expect(regenDecision(base)).toEqual({ doGen: false, staleByStamp: false });
  });

  it('le pull a ramené du neuf → génération', () => {
    expect(regenDecision({ ...base, changed: true }).doGen).toBe(true);
  });

  it('--force régénère même si le local est à jour (sans être « stale »)', () => {
    expect(regenDecision({ ...base, force: true })).toEqual({ doGen: true, staleByStamp: false });
  });

  it('signature ≠ dernier build → génération par auto-réparation', () => {
    expect(regenDecision({ ...base, currentSig: 'B' })).toEqual({
      doGen: true,
      staleByStamp: true,
    });
  });

  it('1er run (prevSig null) : PAS stale → amorçage de baseline sans régénérer', () => {
    expect(regenDecision({ ...base, prevSig: null })).toEqual({
      doGen: false,
      staleByStamp: false,
    });
  });
});

describe('chaîne inachevée — jamais déclarée « à jour »', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'refresh-'));
    vi.stubEnv('GAMEDATA_ROOT', root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });
  const steps = ['extract', 'build', 'promote'].map((id) => ({ id, label: id, file: id }));
  const chain = (breaksAt?: string, done: string[] = []) => {
    const ran: string[] = [];
    const go = () =>
      runChain({
        steps,
        key: 'K',
        done,
        signature: 'A',
        run: (s) => {
          if (s.id === breaksAt) throw new Error(`${s.id} KO`);
          ran.push(s.id);
        },
      });
    return { ran, go };
  };
  const relaunch = (prevSig: string | null) =>
    regenDecision({ ...base, prevSig, unfinished: isUnfinished() }).doGen;

  it('--force qui casse sur des entrées inchangées : la relance simple régénère', () => {
    writeFileSync(join(root, '.refresh-stamp'), 'A');
    expect(chain('build').go).toThrow('build KO');
    expect(relaunch('A')).toBe(true);
  });

  it('premier run qui casse dès la première étape, sans stamp : idem', () => {
    expect(chain('extract').go).toThrow('extract KO');
    expect(existsSync(join(root, '.refresh-stamp'))).toBe(false);
    expect(relaunch(null)).toBe(true);
  });

  it('arrêt entre le pull et la chaîne (dump KO) : idem, sans perdre une progression', () => {
    markUnfinished();
    expect(relaunch(null)).toBe(true);
    expect(chain('promote').go).toThrow('promote KO');
    markUnfinished();
    const cp = JSON.parse(readFileSync(join(root, '.refresh-checkpoint.json'), 'utf8'));
    expect(cp).toEqual({ key: 'K', done: ['extract', 'build'] });
  });

  it('reprise menée au bout : seules les étapes restantes, stamp gravé, plus de marqueur', () => {
    const c = chain(undefined, ['extract']);
    c.go();
    expect(c.ran).toEqual(['build', 'promote']);
    expect(readFileSync(join(root, '.refresh-stamp'), 'utf8')).toBe('A');
    expect(relaunch('A')).toBe(false);
  });

  /** Un run réussi de `refresh` avec ces options ; `skipped` = étapes non outillées. */
  const succeed = (o: { apply: boolean; collect: boolean }, skipped: string[] = []) =>
    runChain({
      steps: genSteps(o),
      key: 'K',
      done: [],
      signature: 'A',
      full: genSteps({ apply: true, collect: true }),
      run: (s) => (skipped.includes(s.id) ? 'skipped' : undefined),
    });
  const due = (o: { apply: boolean; collect: boolean }, missing: string[] = []) =>
    owedSteps(
      genSteps(o),
      readStamp()?.owed ?? [],
      new Map(missing.map((id) => [id, 'absent'])),
    ).map((s) => s.id);

  it('passage à blanc réussi : --apply et --collect restent dus, le même passage non', () => {
    succeed({ apply: false, collect: false });
    expect(readStamp()?.signature).toBe('A');
    expect(due({ apply: false, collect: false })).toEqual([]);
    expect(due({ apply: true, collect: false })).toEqual(['promote', 'damage']);
    expect(due({ apply: false, collect: true })).toEqual(['wallpapers', 'assets', 'audio']);
    expect(regenDecision({ ...base, owed: true }).doGen).toBe(true);
    succeed({ apply: true, collect: true });
    expect(due({ apply: true, collect: true })).toEqual([]);
    expect(due({ apply: false, collect: false })).toEqual([]);
  });

  it('étape python sautée : due dès que l’outil est là, pas avant', () => {
    succeed({ apply: true, collect: true }, ['font-metrics']);
    expect(due({ apply: false, collect: false }, ['font-metrics'])).toEqual([]);
    expect(due({ apply: false, collect: false })).toEqual(['font-metrics']);
  });

  it('stamp d’avant (signature seule) : rien n’est dû', () => {
    writeFileSync(join(root, '.refresh-stamp'), 'A');
    expect(readStamp()).toEqual({ signature: 'A', owed: [] });
  });

  it('clé de reprise : un fichier curé ou un module du site modifié la périme, pas un test', () => {
    const put = (rel: string, text: string) => {
      mkdirSync(join(root, rel, '..'), { recursive: true });
      writeFileSync(join(root, rel), text);
      utimesSync(join(root, rel), 1, text.length); // mtime connu : pas de course à la ms
    };
    put('datagen/build.ts', 'a');
    put('data/curated/items.json', '{}');
    put('src/lib/stats.ts', 'a');
    put('datagen/assets/sprite-rect.json', '{}');
    const before = sourceSignature(root);
    put('datagen/build.test.ts', 'a');
    put('datagen/assets/sprite-rect.json', '{"a":1}'); // une SORTIE d'étape
    expect(sourceSignature(root)).toBe(before);
    put('data/curated/items.json', '{"a":1}');
    const curated = sourceSignature(root);
    expect(curated).not.toBe(before);
    put('src/lib/stats.ts', 'abc');
    expect(sourceSignature(root)).not.toBe(curated);
  });
});

describe('dumpDecision — re-dump du binaire quand le CODE du jeu a changé', () => {
  const same = { stampedMetaSha: 'aaaa', pulledMetaSha: 'aaaa' };

  it('même version ET même metadata → rien (un patch de DONNÉES ne bouge pas le binaire)', () => {
    expect(dumpDecision({ stamped: '1.4.14', installed: '1.4.14', ...same })).toBeNull();
  });

  it('version installée plus récente → re-dump (dump.cs + listings ASM périmés)', () => {
    expect(dumpDecision({ stamped: '1.4.9', installed: '1.4.14', ...same })).toEqual({
      from: '1.4.9',
      to: '1.4.14',
      reason: 'version',
    });
  });

  it('version installée PLUS ANCIENNE → « older », jamais un dump (B78 : pas de recul)', () => {
    expect(dumpDecision({ stamped: '1.4.14', installed: '1.4.9', ...same })).toEqual({
      from: '1.4.14',
      to: '1.4.9',
      reason: 'older',
    });
  });

  it('plus ancien : le DLL différent est celui de l’ancien client, pas un signal', () => {
    const v = dumpDecision({
      stamped: '1.4.22',
      installed: '1.4.21',
      stampedMetaSha: 'aaaa',
      pulledMetaSha: 'bbbb',
    });
    expect(v?.reason).toBe('older');
  });

  it('versions comparées en NOMBRES : 1.4.10 > 1.4.9 est un dump, pas un recul', () => {
    expect(dumpDecision({ stamped: '1.4.9', installed: '1.4.10', ...same })?.reason).toBe(
      'version',
    );
  });

  it('build Steam plus ancien à version égale → « older » (étiquettes avec le build)', () => {
    expect(
      dumpDecision({
        stamped: '1.4.22',
        installed: '1.4.22',
        stampedBuildId: '26798910',
        installedBuildId: '26700000',
        stampedMetaSha: 'aaaa',
        pulledMetaSha: 'bbbb',
      }),
    ).toEqual({
      from: '1.4.22 (build 26798910)',
      to: '1.4.22 (build 26700000)',
      reason: 'older',
    });
  });

  it('build plus récent ou absent (Android, hors Steam) : comme avant', () => {
    const base = { stamped: '1.4.22', installed: '1.4.22', ...same };
    expect(
      dumpDecision({ ...base, stampedBuildId: '26798910', installedBuildId: '26900000' }),
    ).toBeNull();
    expect(
      dumpDecision({ ...base, stampedBuildId: '26798910', installedBuildId: null }),
    ).toBeNull();
    expect(
      dumpDecision({
        stamped: '1.4.22',
        installed: '1.4.22',
        stampedBuildId: null,
        installedBuildId: '26798910',
        stampedMetaSha: 'aaaa',
        pulledMetaSha: 'bbbb',
      })?.reason,
    ).toBe('metadata');
  });

  it('pas d’empreinte (1er dump jamais fait) → pas de dump surprise', () => {
    expect(dumpDecision({ stamped: null, installed: '1.4.14', ...same })).toBeNull();
  });

  it('émulateur absent ou dumpsys muet → la version ne dit rien', () => {
    expect(dumpDecision({ stamped: '1.4.14', installed: null, ...same })).toBeNull();
  });

  it('« inconnue » d’un côté ou de l’autre ne déclenche jamais un dump de minutes', () => {
    expect(dumpDecision({ stamped: 'inconnue', installed: '1.4.14', ...same })).toBeNull();
    expect(dumpDecision({ stamped: '1.4.14', installed: 'inconnue', ...same })).toBeNull();
  });

  it('metadata remplacée à version IDENTIQUE → re-dump quand même (correctif sans bump)', () => {
    const v = dumpDecision({
      stamped: '1.4.14',
      installed: '1.4.14',
      stampedMetaSha: '786cd61e56c3',
      pulledMetaSha: 'ffffffffffff',
    });
    expect(v?.reason).toBe('metadata');
  });

  it('la version prime sur la metadata quand les deux ont bougé', () => {
    const v = dumpDecision({
      stamped: '1.4.9',
      installed: '1.4.14',
      stampedMetaSha: 'aaaa',
      pulledMetaSha: 'bbbb',
    });
    expect(v).toEqual({ from: '1.4.9', to: '1.4.14', reason: 'version' });
  });

  it('metadata jamais tirée (machine sans datamine) → aucun signal', () => {
    expect(
      dumpDecision({
        stamped: '1.4.14',
        installed: '1.4.14',
        stampedMetaSha: 'aaaa',
        pulledMetaSha: null,
      }),
    ).toBeNull();
  });

  it('sans device mais metadata tirée différente → le repli suffit à déclencher', () => {
    const v = dumpDecision({
      stamped: '1.4.14',
      installed: null,
      stampedMetaSha: 'aaaa',
      pulledMetaSha: 'bbbb',
    });
    expect(v?.reason).toBe('metadata');
  });
});

describe('genSteps — la chaîne déclarée', () => {
  const dry = genSteps({ apply: false, collect: false });

  it('les id sont UNIQUES — deux étapes de même clé se confondraient au checkpoint', () => {
    const keys = genSteps({ apply: true, collect: true }).map(stepKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('`promote` et `promote --apply` ont des clés DISTINCTES', () => {
    // Le piège : `pnpm dev` promeut en dry, `datagen:patch --apply` écrit
    // data/generated. Une clé commune ferait sauter l'écriture à une reprise
    // relancée avec --apply — le dry-run compterait pour un apply.
    const applied = genSteps({ apply: true, collect: false });
    expect(stepKey(dry.find((s) => s.id === 'promote')!)).toBe('promote');
    // `--skip-sync` : la re-dérivation post-apply de promote est redondante
    // dans la chaîne refresh (l'étape damage complète suit) — cf. genSteps.
    expect(stepKey(applied.find((s) => s.id === 'promote')!)).toBe('promote --apply --skip-sync');
  });

  it('`--force` descend jusqu’à extract, qui tient sa propre empreinte par cible', () => {
    // Sans lui, `refresh --force` rejouerait la chaîne mais extract sauterait
    // ses cibles « inchangées » — un --force qui n'extrait rien.
    expect(stepKey(dry.find((s) => s.id === 'extract')!)).toBe('extract');
    const forced = genSteps({ apply: false, collect: false, force: true });
    expect(stepKey(forced.find((s) => s.id === 'extract')!)).toBe('extract --force');
  });

  it('collect n’est dans la chaîne que si on le demande', () => {
    expect(dry.some((s) => s.id === 'assets')).toBe(false);
    expect(genSteps({ apply: false, collect: true }).some((s) => s.id === 'assets')).toBe(true);
  });

  it('collect joue les wallpapers AVANT le build et les images, puis l’audio', () => {
    // 22/12/2026 : deux wallpapers du patch en 404, la chaîne ne collectait que
    // les images. Avant `assets`, qui refait les full-arts que les wallpapers
    // archivent ; avant `build`, qui liste l'archive.
    const ids = genSteps({ apply: false, collect: true }).map((s) => s.id);
    expect(ids.indexOf('wallpapers')).toBeGreaterThan(ids.indexOf('extract'));
    expect(ids.indexOf('wallpapers')).toBeLessThan(ids.indexOf('build'));
    expect(ids.slice(-2)).toEqual(['assets', 'audio']);
    expect(dry.some((s) => s.id === 'wallpapers' || s.id === 'audio')).toBe(false);
  });

  it('`damage` est dans la chaîne, APRÈS promote — le trou du patch 1.4.15', () => {
    // Le 25/08/2026, `datagen:patch` avait tout rafraîchi (listings ASM
    // compris) SAUF les tables du moteur damage, restées sur l'ancienne
    // resVersion : le pipeline damage n'était pas dans la chaîne. Après
    // promote parce que skill-descs.ts lit les artefacts wiki promus (avec
    // `--apply` ; en dry, la proposition — cf. le test suivant).
    const ids = dry.map((s) => s.id);
    expect(ids.indexOf('damage')).toBeGreaterThan(ids.indexOf('promote'));
    // Pas de champ `py` : build.ts lance et annonce LUI-MÊME extract-anim-events
    // (doctrine lib/python.ts — sauté si non outillé, fatal si le script casse).
    expect(dry.find((s) => s.id === 'damage')!.py).toBeUndefined();
  });

  it('`damage` en dry lit les artefacts wiki de la PROPOSITION, pas du validé non promu', () => {
    // Constat G12 : en dry, promote n'écrit pas data/generated — `skill-descs`
    // y lisait donc le skills.json d'AVANT le patch, à côté de tables damage
    // fraîches : deux versions sous un seul resVersion. Le dossier lu suit ce
    // que promote a fait du run (cf. skill-descs.test pour la lecture elle-même).
    const applied = genSteps({ apply: true, collect: false });
    const damageArgs = (steps: typeof dry) => steps.find((s) => s.id === 'damage')!.args ?? [];
    expect(wikiDirOf(damageArgs(dry))).toBe(WIKI_EXTRACTED);
    expect(wikiDirOf(damageArgs(applied))).toBe(WIKI_GENERATED);
    // Clés DISTINCTES au checkpoint, comme promote : une reprise relancée avec
    // `--apply` ne doit pas garder un damage bâti sur la proposition.
    expect(stepKey(dry.find((s) => s.id === 'damage')!)).toBe('damage --from-extracted');
    expect(stepKey(applied.find((s) => s.id === 'damage')!)).toBe('damage');
  });

  it('le rapport des effets de portrait suit IMMÉDIATEMENT leur extraction', () => {
    // Il juge la table que `portrait-fx` vient d'écrire : placé avant, il
    // rapporterait celle du patch précédent ; et c'est une étape TS, donc jouée
    // même quand l'extraction python est sautée (elle relit alors le JSON committé).
    const ids = dry.map((s) => s.id);
    expect(ids[ids.indexOf('portrait-fx') + 1]).toBe('portrait-fx-report');
    expect(dry.find((s) => s.id === 'portrait-fx-report')!.py).toBeUndefined();
  });

  it('chaque étape python déclare le module dont ELLE dépend', () => {
    expect(dry.filter((s) => s.py).map((s) => [s.id, s.py])).toEqual([
      ['face-layout', 'UnityPy'],
      ['sprite-rect', 'UnityPy'],
      ['portrait-fx', 'UnityPy'],
      ['font-metrics', 'fontTools'],
    ]);
  });
});

describe('preflightPython — ce qui sera sauté, su AVANT le pull', () => {
  const steps = genSteps({ apply: false, collect: false });
  const absent = (mods: string[]) => (m: string) =>
    mods.includes(m) ? `module ${m} absent` : null;

  it('outillage complet → rien à annoncer', () => {
    expect(preflightPython(steps, () => null).size).toBe(0);
  });

  it('le module sondé est celui de l’ÉTAPE, pas un témoin', () => {
    // La panne du 2026-08-14 : le garde sondait UnityPy pour tout le monde,
    // donc une machine avec UnityPy mais sans fontTools passait le contrôle et
    // mourait en plein run. Seule font-metrics doit être annoncée ici.
    const missing = preflightPython(steps, absent(['fontTools']));
    expect([...missing.keys()]).toEqual(['font-metrics']);
  });

  it('un module manquant annonce TOUTES les étapes qui en dépendent', () => {
    expect([...preflightPython(steps, absent(['UnityPy'])).keys()]).toEqual([
      'face-layout',
      'sprite-rect',
      'portrait-fx',
    ]);
  });

  it('python introuvable → toutes les étapes python, aucune étape TS', () => {
    const missing = preflightPython(steps, () => 'python introuvable');
    expect([...missing.keys()]).toEqual([
      'face-layout',
      'sprite-rect',
      'portrait-fx',
      'font-metrics',
    ]);
    expect(missing.has('build')).toBe(false);
  });

  it('sondage MÉMOÏSÉ par module — un `python -c` par module, pas par étape', () => {
    const asked: string[] = [];
    preflightPython(steps, (m) => {
      asked.push(m);
      return null;
    });
    expect(asked).toEqual(['UnityPy', 'fontTools']);
  });
});

describe('resumeDecision — reprendre où ça a cassé', () => {
  const cp = { key: 'K', done: ['extract', 'convert'] };

  it('pas de checkpoint → chaîne complète, et rien à annoncer', () => {
    expect(resumeDecision({ force: false, key: 'K', checkpoint: null })).toEqual({
      done: [],
      discarded: null,
    });
  });

  it('même clé → on saute ce qui a déjà réussi', () => {
    expect(resumeDecision({ force: false, key: 'K', checkpoint: cp })).toEqual({
      done: ['extract', 'convert'],
      discarded: null,
    });
  });

  it('clé différente → checkpoint JETÉ (entrées ou sources modifiées depuis)', () => {
    // C'est le garde anti-« je corrige bytes-parser.ts puis je reprends » : la
    // clé porte les sources, donc la reprise ne peut pas sauter un convert qui
    // ne ferait plus le même travail.
    expect(resumeDecision({ force: false, key: 'AUTRE', checkpoint: cp })).toEqual({
      done: [],
      discarded: 'stale',
    });
  });

  it('--force jette le checkpoint même à clé identique', () => {
    expect(resumeDecision({ force: true, key: 'K', checkpoint: cp })).toEqual({
      done: [],
      discarded: 'force',
    });
  });

  it('--force sans checkpoint n’annonce RIEN — on ne jette pas ce qui n’existe pas', () => {
    expect(resumeDecision({ force: true, key: 'K', checkpoint: null }).discarded).toBeNull();
  });

  it('checkpoint vide : pas de reprise à annoncer, mais pas un rejet non plus', () => {
    expect(resumeDecision({ force: false, key: 'K', checkpoint: { key: 'K', done: [] } })).toEqual({
      done: [],
      discarded: null,
    });
  });
});

describe('cliOptions — les flags de `pnpm datagen:patch`', () => {
  it('sans flag : rien de plus que la chaîne gatée, promote en dry', () => {
    expect(cliOptions([])).toEqual({
      force: false,
      noPull: false,
      apply: false,
      collect: false,
      news: false,
      source: undefined,
      allowOlder: false,
      allowIncomplete: false,
    });
  });

  it('`--news` rejoue getNews, comme `pnpm dev` — quick le passe', () => {
    expect(cliOptions(['--news']).news).toBe(true);
    expect(cliOptions(['--collect', '--news', '--source', 'android'])).toEqual({
      force: false,
      noPull: false,
      apply: false,
      collect: true,
      news: true,
      source: 'android',
      allowOlder: false,
      allowIncomplete: false,
    });
  });

  it('chaque flag ne pose que son option', () => {
    expect(cliOptions(['--force']).force).toBe(true);
    expect(cliOptions(['--no-pull']).noPull).toBe(true);
    expect(cliOptions(['--apply']).apply).toBe(true);
    expect(cliOptions(['--source=steam']).source).toBe('steam');
    expect(cliOptions(['--force', '--no-pull']).news).toBe(false);
  });

  it('`--force` ne contourne pas la garde anti-recul : seul `--allow-older` le fait', () => {
    expect(cliOptions(['--force']).allowOlder).toBe(false);
    expect(cliOptions(['--allow-older']).allowOlder).toBe(true);
    expect(cliOptions(['--allow-older']).force).toBe(false);
    expect(cliOptions(['--allow-older']).allowIncomplete).toBe(false);
    expect(cliOptions(['--force']).allowIncomplete).toBe(false);
    expect(cliOptions(['--allow-incomplete']).allowIncomplete).toBe(true);
  });
});
