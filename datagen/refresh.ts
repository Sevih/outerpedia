/**
 * refresh — définition UNIQUE du flux « rafraîchir la donnée depuis le jeu ».
 *
 * Le RÉSULTAT DU PULL pilote tout : on ne re-génère que si on a réellement tiré
 * du nouveau (ou `--force`). Sinon on saute toute la chaîne.
 *
 *   choix de la SOURCE (Android/LDPlayer ou client Steam) et de sa racine gamedata
 *   pré-vol de l'outillage python  ← AVANT le pull : ce qui sera sauté, tout de suite
 *   pull (si la source est là + diff ; Steam : SAUTÉ si le client du poste est
 *     │  plus ancien que `.gamedata`, cf. `pullGuard` — sauf `--allow-older` ;
 *     │  ÉCHEC, `.gamedata` intact, si le client n'a pas fini son patch en jeu,
 *     │  cf. `clientGaps` — sauf `--allow-incomplete`)
 *     ├─ si le CODE du jeu a changé (version installée PLUS RÉCENTE que
 *     │  l'empreinte du dump, ou code différent à version égale) :
 *     │  dump (→ dump.cs)
 *     └─ si tiré : extract → convert → face-layout(py) → sprite-rect(py) →
 *        portrait-fx(py) → portrait-fx-report → font-metrics(py) →
 *        [collect-wallpapers] → build → promote[ --apply] → damage →
 *        [collect → collect-audio]
 *   [getNews]  ← optionnel (fetch web, indépendant du datamine) — NON BLOQUANT
 *
 * La chaîne gatée est DÉCLARÉE (`genSteps`), pas écrite en ligne droite : c'est
 * ce qui permet de la désigner étape par étape — pour le pré-vol comme pour la
 * reprise après échec (`resumeDecision`, checkpoint écrit après chaque étape).
 *
 * Deux points d'entrée partagent ce module (plus de logique dupliquée) :
 *   - `pnpm dev`         → scripts/dev-refresh.ts : { collect, news } = true,
 *                          promote en DRY (`apply: false`) — la revue reste humaine
 *   - `pnpm datagen:patch` → CLI ci-dessous : promote en DRY (revue), sans extras
 *                          (`--collect`, `--news` les demandent : quick, section « Patch »)
 *
 * DEUX SOURCES depuis le 2026-08-26 (`--source steam|android`, défaut STEAM ;
 * l'Android est le secours) : chacune a son pull, son dump et son signal « le code a
 * changé », derrière la même interface `Source`. Elles écrivent la MÊME
 * arborescence, dans des racines distinctes (`lib/paths`) : la chaîne
 * extract→collect ne sait pas d'où viennent les fichiers. Les modules de
 * source sont importés DYNAMIQUEMENT, après que la racine est posée — ils
 * figent leurs chemins à l'import.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { portraitFxRecap } from './assets/portrait-fx-report';
import { audioRecap } from './extract/extract-audio';
import { walkFiles } from './lib/fs';
import { isMain } from './lib/is-main';
import { ANDROID_GAMEDATA_ROOT, gamedata, gamedataRoot } from './lib/paths';
import { pythonToolingMissing } from './lib/python';
import type { PullResult } from './extract/pull-gamedata';
import { compareBuildId, compareVersion } from './lib/version';

const TSX_CLI = resolve('node_modules/tsx/dist/cli.mjs');
const filesDir = (): string => gamedata('files');
// Empreinte des ENTRÉES au dernier build RÉUSSI. Tant que la signature actuelle
// == ce stamp, la donnée générée est à jour ; sinon on régénère. Comme le stamp
// n'est écrit qu'APRÈS un succès, un extract planté en cours laisse la signature
// désynchronisée → le run suivant se répare tout seul (sans avoir à `--force`).
const stampPath = (): string => gamedata('.refresh-stamp');
// Progression DANS la chaîne : posée dès qu'il y a de quoi régénérer, réécrite
// après chaque étape, effacée au succès complet. Elle permet de reprendre après un
// échec au lieu de tout rejouer (cf. `resumeDecision`), et sa seule PRÉSENCE dit
// que la dernière chaîne n'a pas fini (cf. `regenDecision`).
const checkpointPath = (): string => gamedata('.refresh-checkpoint.json');
// Empreinte du dernier `datagen:dump` (Steam) / `datagen:dump-android` : porte la version
// du jeu dont sortent dump.cs et les listings C#.
const dumpStampPath = (): string => gamedata('apk/dumped/.dump-stamp.json');

export type SourceName = 'android' | 'steam';

/**
 * Une SOURCE de jeu : ce que `refresh` a besoin d'elle, rien de plus. Le
 * reste de la chaîne lit la racine gamedata sans savoir qui l'a remplie.
 */
type Source = {
  name: SourceName;
  label: string;
  /**
   * Synchronise `files/` ; ne lève pas si la source est absente (cf. PullResult).
   * `allowOlder`, `allowIncomplete` : Steam seul (gardes anti-recul et
   * anti-client-incomplet de `pull-steam.ts`).
   */
  pull(o: { allowOlder: boolean; allowIncomplete: boolean }): Promise<PullResult>;
  /**
   * Ce que le monde dit du CODE du client : version installée (null si
   * indécidable) et sha256 du fichier de code TIRÉ par le pull (Android :
   * `files/il2cpp/Metadata/global-metadata.dat` ; Steam :
   * `files/managed/Assembly-CSharp.dll`) — les signaux de `dumpDecision`, avec
   * le `buildid` Steam (null côté Android).
   */
  installed(): { version: string | null; buildId: string | null; codeSha: string | null };
  /** Le script de dump à jouer quand le code a changé. */
  dumpFile: string;
};

const sha256File = (path: string): string | null =>
  existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;

/** Charge une source — imports DYNAMIQUES : la racine gamedata est déjà posée. */
async function loadSource(name: SourceName): Promise<Source> {
  if (name === 'steam') {
    const { pull } = await import('./extract/pull-steam');
    const { findSteamInstall } = await import('./extract/steam');
    const { bundleVersion } = await import('./extract/dump-steam');
    return {
      name,
      label: 'client Steam',
      pull: (o) => pull(findSteamInstall(), o),
      dumpFile: 'datagen/extract/dump-steam.ts',
      installed() {
        const install = findSteamInstall();
        return {
          version: install ? bundleVersion(install.globalGameManagers) : null,
          buildId: install?.buildId ?? null,
          codeSha: sha256File(gamedata('files/managed/Assembly-CSharp.dll')),
        };
      },
    };
  }
  const { pull } = await import('./extract/pull-gamedata');
  const { gameVersion, pickDevice } = await import('./extract/adb');
  return {
    name,
    label: 'LDPlayer',
    pull: () => pull(),
    dumpFile: 'datagen/extract/dump.ts',
    installed() {
      let version: string | null = null;
      try {
        version = gameVersion(pickDevice());
      } catch {
        // pas de device : on peut encore juger sur la metadata déjà tirée
      }
      // La metadata que le JEU embarque dans son dossier `files/` (tirée par le
      // pull, suivie au md5) : second signal de changement de code.
      return {
        version,
        buildId: null,
        codeSha: sha256File(gamedata('files/il2cpp/Metadata/global-metadata.dat')),
      };
    },
  };
}

/**
 * Le CODE du client a-t-il changé depuis le dernier dump ? Compare la version
 * INSTALLÉE (émulateur ou client Steam, cf. `Source.installed`) à celle gravée
 * dans l'empreinte du dump.
 *
 * Un patch de DONNÉES ne bouge pas le binaire ; un patch de CODE oui, et alors
 * dump.cs et les listings C# (`apk/dumped/listings/`) sont périmés
 * (constat Sevih 13/08/2026 : rien ne le signalait, il fallait y penser).
 *
 * Renvoie `null` quand la question ne se pose pas ou n'est pas décidable :
 * pas d'émulateur, `dumpsys` muet, ou pas d'empreinte (auquel cas c'est un
 * premier dump à faire à la main, pas une régression à rattraper).
 */
function codeChanged(source: Source): DumpVerdict {
  const path = dumpStampPath();
  if (!existsSync(path)) return null;
  let stamp: {
    source?: SourceName;
    gameVersion?: string;
    buildId?: string | null;
    metadata?: { sha256?: string };
    dll?: { sha256?: string };
  };
  try {
    stamp = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null; // empreinte illisible : `extract-cs` refusera de toute façon
  }
  // Une empreinte d'une AUTRE source sous cette racine (mélange de miroirs) :
  // ses sha ne sont pas comparables — on ne décide rien, on le dit.
  if ((stamp.source ?? 'android') !== source.name) {
    console.warn(
      `⚠ ${path} vient de la source « ${stamp.source ?? 'android'} », pas « ${source.name} » — re-dump à la main.`,
    );
    return null;
  }
  const { version, buildId, codeSha } = source.installed();
  return dumpDecision({
    stamped: stamp.gameVersion ?? null,
    installed: version,
    stampedBuildId: stamp.buildId ?? null,
    installedBuildId: buildId,
    stampedMetaSha: stamp.metadata?.sha256 ?? stamp.dll?.sha256 ?? null,
    pulledMetaSha: codeSha,
  });
}

/**
 * `'older'` n'est PAS un dump : la version installée est plus ancienne que
 * celle du dernier dump, `refresh` le dit et n'y touche pas (sauf `--allow-older`).
 */
type DumpVerdict = { from: string; to: string; reason: 'version' | 'metadata' | 'older' } | null;

/**
 * Décision PURE « faut-il re-dumper ? » — isolée du flux à effets de bord pour
 * être testable (cf. refresh.test), comme `regenDecision`.
 *
 * DEUX signaux, dans cet ordre :
 *  1. `versionName` installé ≠ celui du dernier dump → l'APK a été remplacée ;
 *  2. sinon, `global-metadata.dat` TIRÉ (`.gamedata/files/il2cpp/Metadata/`,
 *     que le pull suit déjà au md5) ≠ celui du dump. Le jeu garde sa metadata
 *     dans son dossier `files/`, donc elle peut être remplacée SANS réinstaller
 *     l'APK — un correctif sans bump de version passerait sous le radar du
 *     signal 1. (Constaté identique à celle de l'APK le 13/08/2026 ; c'est le
 *     filet, pas le cas courant.)
 *
 * `inconnue` et les valeurs manquantes ne déclenchent JAMAIS rien : ce n'est
 * pas une preuve de changement, et un dump surprise coûte plusieurs minutes.
 *
 * JAMAIS DE RECUL (B78) : une version installée PLUS ANCIENNE que l'empreinte
 * (version applicative, ou `buildid` Steam) rend `'older'` — pas de dump. Un
 * poste dont le jeu n'a pas été lancé depuis le patch réécrirait sinon
 * `dump.cs` et les listings C# de `apk/dumped/listings/` avec
 * l'ancien code. Le signal 2 ne joue pas non plus : à version plus ancienne, un
 * DLL différent est celui de l'ancien client.
 */
export function dumpDecision(i: {
  stamped: string | null;
  installed: string | null;
  stampedBuildId?: string | null;
  installedBuildId?: string | null;
  stampedMetaSha?: string | null;
  pulledMetaSha?: string | null;
}): DumpVerdict {
  const { stamped, installed, stampedMetaSha, pulledMetaSha } = i;
  const known = (v: string | null | undefined): v is string => !!v && v !== 'inconnue';

  const byVersion = compareVersion(installed, stamped);
  const byBuild = compareBuildId(i.installedBuildId, i.stampedBuildId);
  if (byVersion === -1 || byBuild === -1) {
    const label = (v: string | null, b: string | null | undefined): string =>
      `${v ?? 'version inconnue'}${b ? ` (build ${b})` : ''}`;
    return {
      from: label(stamped, i.stampedBuildId),
      to: label(installed, i.installedBuildId),
      reason: 'older',
    };
  }
  if (known(stamped) && known(installed) && stamped !== installed) {
    return { from: stamped, to: installed, reason: 'version' };
  }
  if (known(stampedMetaSha) && known(pulledMetaSha) && stampedMetaSha !== pulledMetaSha) {
    return {
      from: `${stamped ?? 'version inconnue'} / metadata ${stampedMetaSha.slice(0, 12)}…`,
      to: `${installed ?? stamped ?? 'version inconnue'} / metadata ${pulledMetaSha.slice(0, 12)}…`,
      reason: 'metadata',
    };
  }
  return null;
}

/** Lance un script TS via tsx, en héritant du terminal. Lève si échec. */
function step(label: string, file: string, args: string[] = []): void {
  console.log(`\n▶ ${label}`);
  execFileSync(process.execPath, [TSX_CLI, resolve(file), ...args], { stdio: 'inherit' });
}

/**
 * getNews est le SEUL appel réseau de la chaîne, et il vise un WordPress tiers
 * qui tombe, répond 5xx et DÉMÉNAGE (hôte renommé `…vagames.co.kr` →
 * `…major7.kr` fin 09/2026, qui a cassé tous les `pnpm dev` d'un coup). Le
 * laisser lever bloquait le démarrage alors que le site tourne très bien sur
 * `data/patch-notes` COMMITTÉ : on avertit fort, et on continue.
 *
 * `pnpm getNews` lancé seul, lui, sort toujours en échec — c'est là qu'on veut
 * qu'un scrape raté se voie (et que la CI le voie).
 */
function warnNewsFailed(e: unknown): void {
  const status = (e as { status?: number } | null)?.status;
  const bar = '─'.repeat(72);
  const lines = [
    bar,
    `getNews A ÉCHOUÉ${status != null ? ` (code ${status})` : ''} — les patch notes ne sont PAS à jour.`,
    "Cause : voir l'erreur imprimée juste au-dessus.",
    '',
    'Le dev démarre quand même, sur data/patch-notes committé.',
    'Hors ligne → normal. Sinon vérifier WP_API dans scripts/get-news.ts :',
    "l'hôte du WordPress officiel a déjà déménagé une fois.",
    bar,
  ];
  console.warn(`\n${lines.map((l) => `⚠  ${l}`.trimEnd()).join('\n')}\n`);
}

/**
 * Une étape de la chaîne de génération.
 *
 * `id` est l'identité STABLE dans le checkpoint de reprise : le renommer périme
 * les reprises en cours (sans danger — la chaîne repart de zéro — mais autant
 * le savoir). `py` = module python dont l'étape dépend ; absent = étape TS.
 */
export type Step = {
  id: string;
  label: string;
  file: string;
  args?: string[];
  py?: string;
};

/**
 * La chaîne extract→collect, DÉCLARÉE plutôt qu'écrite en ligne droite d'appels.
 * C'est ce qui rend possibles le pré-vol (savoir AVANT de pull ce qui va être
 * sauté) et la reprise après échec (savoir quelle étape a réussi) : les deux
 * ont besoin de désigner une étape, donc qu'elle ait un nom.
 *
 * Les deux étapes hors table — `dump` (conditionnelle, avant la décision de
 * régénération) et `getNews` (indépendante du jeu) — restent des appels directs :
 * elles ne sont ni gatées par le stamp ni reprises.
 */
export function genSteps(o: { apply: boolean; collect: boolean; force?: boolean }): Step[] {
  return [
    // `extract` tient sa propre empreinte par cible (bundles ouverts, désignés
    // par le manifeste) et saute ce qui n'a pas bougé ; `--force` la lui fait
    // ignorer, comme pour le reste de la chaîne.
    {
      id: 'extract',
      label: 'extract  (.bytes + images)',
      file: 'datagen/extract/extract.ts',
      args: o.force ? ['--force'] : [],
    },
    {
      id: 'convert',
      label: 'convert  (.bytes → templates)',
      file: 'datagen/templates/convert.ts',
    },
    {
      id: 'face-layout',
      label: 'face-layout (prefabs → face-icon-layout.json)',
      file: 'datagen/assets/extract-face-layout.py',
      py: 'UnityPy',
    },
    {
      id: 'sprite-rect',
      label: 'sprite-rect (atlas → sprite-rect.json)',
      file: 'datagen/assets/extract-sprite-rect.py',
      py: 'UnityPy',
    },
    // SANS ARGUMENT = les effets que la table du jeu NOMME, sans liste à tenir :
    // un effet qui arrive avec un patch est extrait d'office. Surtout pas `--all` :
    // il sortirait aussi les prefabs qu'aucun perso ne porte, donc des textures
    // que le site ne sert pas. Hors pipeline jusqu'ici alors que sa sortie est COMMITTÉE :
    // `manifest.ts` réclamait ses textures sur TOUTES les machines, mais seule
    // celle où on l'avait lancé à la main savait les produire (34 « sprite
    // introuvable » sur le portable, 14/08). Le `colorSpace` qu'il écrit vient
    // désormais du jeu installé (`datagen:dump`), et à défaut est PRÉSERVÉ — sans
    // quoi câbler l'étape aurait suffi à effacer l'effet du site.
    {
      id: 'portrait-fx',
      label: 'portrait-fx (prefabs → portrait-fx.json + textures)',
      file: 'datagen/assets/extract-portrait-fx.py',
      py: 'UnityPy',
    },
    // Le VERDICT du moteur sur la table que l'étape précédente vient d'écrire :
    // quel effet est nouveau, lequel est servi tel quel, lequel reste en attente
    // et pourquoi. En TS parce que le verdict est celui du moteur (`effectVerdict`),
    // pas une copie python. Ne fait JAMAIS échouer la chaîne : un effet en attente
    // est un portrait statique, pas une panne — `refresh` le redit en fin de run.
    {
      id: 'portrait-fx-report',
      label: 'portrait-fx-report (effets nouveaux, servis ou en attente)',
      file: 'datagen/assets/portrait-fx-report.ts',
    },
    // Celle-ci ne lit PAS `.gamedata` mais `src/fonts/` (committé) : elle tourne
    // donc même sans machine de datamine, et ne change que si une police change.
    {
      id: 'font-metrics',
      label: 'font-metrics (polices → portrait-font-metrics.json)',
      file: 'datagen/assets/extract-font-metrics.py',
      py: 'fontTools',
    },
    // AVANT `assets`, qui refait les full-arts perso : cette collecte archive
    // d'abord ceux que le jeu a remplacés sous le même nom. AVANT `build` aussi :
    // le catalogue du même run liste alors l'archive.
    ...(o.collect
      ? [
          {
            id: 'wallpapers',
            label: 'wallpapers (collecte wallpapers → staging, archive les remplacés)',
            file: 'datagen/assets/collect-wallpapers.ts',
          },
        ]
      : []),
    { id: 'build', label: 'build    (générateurs → data/extracted)', file: 'datagen/build.ts' },
    {
      id: 'promote',
      label: o.apply ? 'promote  (extracted → generated)' : 'promote  (revue du diff — dry-run)',
      file: 'datagen/promote.ts',
      // `--skip-sync` : la re-dérivation post-apply de promote (sync-derived)
      // serait redondante ICI — l'étape damage COMPLÈTE suit, et build+promote
      // du même run partagent le même roster (le solver émis est cohérent).
      args: o.apply ? ['--apply', '--skip-sync'] : [],
    },
    // Pipeline DAMAGE (tables du moteur du calculateur) — intégré le 25/08/2026 :
    // le patch 1.4.15 avait tout rafraîchi SAUF `data/generated/damage/` (restée
    // sur l'ancienne resVersion, personne ne pensait à `pnpm damage:build`).
    // APRÈS promote : `skill-descs.ts` lit les artefacts wiki de data/generated.
    // Pas de couche extracted/promote pour lui (doctrine en tête de
    // damage/build.ts : la revue est le diff git) — en dry-run il écrit donc
    // directement, et ce diff se revoit avec le reste. Le script lance lui-même
    // `extract-anim-events.py` (UnityPy) avec sa propre annonce de saut — c'est
    // pourquoi il n'a pas de champ `py` ici.
    // EN DRY, promote n'a PAS écrit data/generated : `--from-extracted` fait lire
    // à `skill-descs.ts` la proposition du run (data/extracted), sinon les descs
    // resteraient celles d'avant le patch à côté de tables fraîches — deux
    // versions sous un seul `resVersion`. L'argument entre dans la clé du
    // checkpoint, comme `--apply` pour promote : une reprise relancée avec
    // `--apply` rejoue damage sur le validé.
    {
      id: 'damage',
      label: 'damage   (anim-events + tables moteur → data/generated/damage)',
      file: 'datagen/damage/build.ts',
      args: o.apply ? [] : ['--from-extracted'],
    },
    ...(o.collect
      ? [
          {
            id: 'assets',
            label: 'assets   (collecte images → staging)',
            file: 'datagen/assets/collect.ts',
          },
          {
            id: 'audio',
            label: 'audio    (collecte OST → staging)',
            file: 'datagen/assets/collect-audio.ts',
          },
        ]
      : []),
  ];
}

/**
 * Clé d'une étape dans le checkpoint : l'id ET ses arguments. `promote` seul et
 * `promote --apply` ne font pas le même travail — les confondre ferait sauter
 * l'écriture de `data/generated` à une reprise relancée avec `--apply`.
 */
export const stepKey = (s: Step): string => [s.id, ...(s.args ?? [])].join(' ');

/**
 * PRÉ-VOL de l'outillage python : quelles étapes seront sautées, décidé AVANT
 * de lancer quoi que ce soit. Renvoie `id d'étape → motif`.
 *
 * Sonder au moment de l'étape (ce qu'on faisait) rendait la réponse juste mais
 * TARDIVE : le manque de fontTools se découvrait après le pull et l'extract,
 * soit un quart d'heure pour une information connaissable à la seconde 0. Le
 * verdict est calculé ici et RÉUTILISÉ par la boucle, donc ce qui est annoncé
 * est exactement ce qui se passe.
 *
 * `probe` est injecté pour que la fonction soit pure et testable (cf.
 * refresh.test). Mémoïsé par module : deux étapes UnityPy = un seul `python -c`.
 */
export function preflightPython(
  steps: Step[],
  probe: (mod: string) => string | null,
): Map<string, string> {
  const seen = new Map<string, string | null>();
  const missing = new Map<string, string>();
  for (const s of steps) {
    if (!s.py) continue;
    if (!seen.has(s.py)) seen.set(s.py, probe(s.py));
    const why = seen.get(s.py);
    if (why) missing.set(s.id, why);
  }
  return missing;
}

/** Sonde l'outillage python de la chaîne et ANNONCE ce qui sera sauté. */
function preflight(steps: Step[]): Map<string, string> {
  const missing = preflightPython(steps, pythonToolingMissing);
  if (missing.size) {
    const lines = [...missing].map(([id, why]) => `     ${id.padEnd(13)} ${why}`).join('\n');
    console.warn(
      `⚠ Pré-vol : outillage python incomplet — étape(s) qui seront SAUTÉES :\n${lines}\n` +
        '   Les JSON committés prennent le relais ; seul ce qui est arrivé depuis\n' +
        '   manquerait sur cette machine. Pour l’outiller :\n' +
        '     python -m pip install -r datagen/requirements.txt\n',
    );
  }
  return missing;
}

/**
 * Joue une étape de la table. `missing` = verdict du pré-vol pour cette étape.
 *
 * ÉTAPES PYTHON — les seules du projet (cf. datagen/README), chacune vers un
 * JSON COMMITTÉ : `face-layout` (cadrage des FI_), `sprite-rect` (taille logique
 * des sprites rognés), `font-metrics` (chasses des polices du portrait). Sans
 * les deux premières, collect produit des assets faux ; elles lisent les
 * typetrees des bundles pullés, donc ne tournent que sur la machine de datamine.
 *
 * Une étape python NON OUTILLÉE est SAUTÉE, pas fatale : sa sortie est
 * committée, donc le dev tourne sur les tables du dernier passage — faire
 * échouer tout `pnpm dev` pour ça était disproportionné. Un échec du script
 * LUI-MÊME (bundle absent, prefab illisible) lève toujours : là, c'est un vrai
 * problème de la machine de datamine, pas un défaut d'outillage.
 *
 * IO EN UTF-8 FORCÉE. Ces scripts impriment des flèches et des accents ; sous
 * Windows, python encode sa sortie dans la codepage ANSI (cp1252) dès qu'il ne
 * détecte pas mieux, et meurt sur un `UnicodeEncodeError` au premier « → ».
 * `PYTHONIOENCODING` décorrèle la sortie de la console héritée.
 */
function runStep(s: Step, missing: string | undefined): 'skipped' | void {
  console.log(`\n▶ ${s.label}`);
  if (!s.py) {
    execFileSync(process.execPath, [TSX_CLI, resolve(s.file), ...(s.args ?? [])], {
      stdio: 'inherit',
    });
    return;
  }
  if (missing) {
    console.warn(`  ⚠ SAUTÉE — ${missing} (cf. pré-vol). Le JSON committé prend le relais.`);
    return 'skipped';
  }
  execFileSync('python', [resolve(s.file)], {
    stdio: 'inherit',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  });
}

/**
 * Signature bon marché de `.gamedata/files` : md5 de la liste triée
 * `chemin:taille` (aucune lecture de contenu — les bundles sont content-addressed,
 * leur NOM change déjà avec le contenu). '' si le dossier est absent.
 */
function inputSignature(): string {
  if (!existsSync(filesDir())) return '';
  const parts: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const abs = join(dir, e.name);
      if (e.isDirectory()) walk(abs, rel);
      else if (e.isFile()) parts.push(`${rel}:${statSync(abs).size}`);
    }
  };
  walk(filesDir(), '');
  return createHash('md5').update(parts.sort().join('\n')).digest('hex');
}

/**
 * Empreinte des SOURCES de la chaîne : les `.ts`/`.py` de `datagen/`, les modules
 * du site que les générateurs importent (`src/lib`, le moteur des portraits) et la
 * curation (`data/curated`), en `chemin:taille:mtime`. Elle entre dans la clé du checkpoint pour tuer le piège
 * central de la reprise — build casse, on corrige `bytes-parser.ts`, et sans
 * elle la reprise sauterait `convert` pour nous faire déboguer sur du JSON
 * périmé. Le mtime (et pas la seule taille) parce qu'un correctif change souvent
 * une ligne sans changer un octet de plus.
 *
 * BORNÉE AUX SOURCES, jamais aux JSON du dossier : `face-icon-layout.json`,
 * `sprite-rect.json` et `portrait-font-metrics.json` sont des SORTIES d'étapes.
 * Les inclure ferait changer la clé AU MILIEU du run, donc invaliderait le
 * checkpoint qu'on vient d'écrire — une reprise qui ne reprend jamais. Aucune
 * étape de la chaîne n'écrit `data/curated` (le dump, lui, passe avant la clé).
 */
export function sourceSignature(root = '.'): string {
  const parts: string[] = [];
  const walk = (dir: string, isSource: (rel: string) => boolean): void => {
    const abs = resolve(root, dir);
    if (!existsSync(abs)) return;
    walkFiles(abs, (path, rel) => {
      if (!isSource(rel) || /\.test\.tsx?$/.test(rel)) return;
      const st = statSync(path);
      parts.push(`${dir}/${rel}:${st.size}:${st.mtimeMs}`);
    });
  };
  // `extract/listings.json` est une SOURCE aussi : le manifeste des listings
  // que `extract-cs.ts` lit.
  walk('datagen', (rel) => /\.(ts|py)$/.test(rel) || rel === 'extract/listings.json');
  walk('src/lib', (rel) => /\.tsx?$/.test(rel));
  walk('src/components/character', (rel) => /^portrait-fx.*\.ts$/.test(rel));
  walk('data/curated', (rel) => rel.endsWith('.json'));
  return createHash('md5').update(parts.sort().join('\n')).digest('hex');
}

/** Clé de validité d'une reprise : les entrées du jeu ET les sources qui les traitent. */
const checkpointKey = (inputSig: string): string =>
  createHash('md5').update(`${inputSig}\n${sourceSignature()}`).digest('hex');

type Checkpoint = { key: string; done: string[] };

const readCheckpoint = (): Checkpoint | null => {
  try {
    const c: unknown = JSON.parse(readFileSync(checkpointPath(), 'utf8'));
    const ok =
      !!c &&
      typeof c === 'object' &&
      typeof (c as Checkpoint).key === 'string' &&
      Array.isArray((c as Checkpoint).done);
    return ok ? (c as Checkpoint) : null;
  } catch {
    return null; // absent, tronqué, illisible : on repart de zéro, c'est le défaut sûr
  }
};

const writeCheckpoint = (c: Checkpoint): void =>
  writeFileSync(checkpointPath(), `${JSON.stringify(c, null, 2)}\n`);

/**
 * Pose le marqueur « chaîne en cours » avant qu'une étape puisse échouer. Un
 * checkpoint déjà là est gardé : il dit la même chose, avec la progression.
 */
export function markUnfinished(): void {
  if (!existsSync(checkpointPath())) writeCheckpoint({ key: '', done: [] });
}

/** La dernière chaîne s'est-elle arrêtée avant la fin ? */
export const isUnfinished = (): boolean => existsSync(checkpointPath());

/**
 * Déroule la chaîne en gravant sa progression, checkpoint posé AVANT la première
 * étape. Au succès, écrit le stamp PUIS retire le checkpoint : interrompue entre
 * les deux, la chaîne se rejoue, elle ne se croit pas à jour.
 *
 * Le stamp dit aussi ce que ce run N'A PAS fait de la chaîne complète (`full`) :
 * l'application et les collectes si on ne les a pas demandées, une étape python
 * SAUTÉE faute d'outil (`run` rend `'skipped'`). Sans ça, `--apply` après un
 * passage à blanc, ou l'installation de l'outil, trouvait la donnée « à jour ».
 */
export function runChain(o: {
  steps: Step[];
  key: string;
  done: string[];
  signature: string;
  run: (s: Step) => 'skipped' | void;
  full?: Step[];
}): void {
  const doneKeys = new Set(o.done);
  writeCheckpoint({ key: o.key, done: [...doneKeys] });
  for (const s of o.steps) {
    if (doneKeys.has(stepKey(s))) continue;
    // Écrit APRÈS l'étape : une exception sort d'ici en laissant gravé exactement
    // ce qui a réussi, et rien de plus.
    // Une étape sautée n'est PAS faite : elle se représente à la reprise.
    if (o.run(s) === 'skipped') continue;
    doneKeys.add(stepKey(s));
    writeCheckpoint({ key: o.key, done: [...doneKeys] });
  }
  const owed = (o.full ?? []).map(stepKey).filter((k) => !doneKeys.has(k));
  writeFileSync(stampPath(), [o.signature, ...owed].join('\n'));
  rmSync(checkpointPath(), { force: true });
}

/** Le stamp : signature des entrées, puis une étape due par ligne (cf. `runChain`). */
export const readStamp = (): { signature: string; owed: string[] } | null => {
  try {
    const [signature, ...owed] = readFileSync(stampPath(), 'utf8').trim().split('\n');
    return { signature, owed };
  } catch {
    return null;
  }
};

/**
 * Les étapes demandées que le dernier run réussi n'avait pas faites, et que cette
 * machine sait jouer (`missing` = verdict du pré-vol). PUR.
 */
export const owedSteps = (
  steps: Step[],
  owed: readonly string[],
  missing: ReadonlyMap<string, string>,
): Step[] => steps.filter((s) => owed.includes(stepKey(s)) && !missing.has(s.id));

/**
 * Décision PURE de REPRISE — quelles étapes sauter parce qu'elles ont déjà
 * réussi au run précédent (cf. refresh.test), isolée comme `regenDecision`.
 *
 * Le stamp ne dit QUE « tout a réussi », et n'est écrit qu'à la fin : une étape
 * de deux secondes qui casse renvoyait à zéro un extract de 2,2 Go déjà fait. Le
 * checkpoint, lui, est écrit APRÈS CHAQUE étape et dit lesquelles.
 *
 * Il ne prétend PAS à l'incrémental (on ne modélise pas les entrées de chaque
 * étape — une entrée oubliée servirait de la donnée périmée en silence, bien
 * pire que rejouer). Sa promesse est plus étroite et vérifiable : MÊMES ENTRÉES,
 * MÊMES SOURCES, on reprend où ça a cassé. Toute autre situation le jette :
 *   - `--force` = « rejoue tout », il serait contradictoire de l'honorer ;
 *   - clé différente = le monde a bougé entre l'échec et la reprise.
 * Un checkpoint VIDE (chaîne marquée en cours, aucune étape finie) n'a rien à
 * reprendre ni à annoncer.
 */
export function resumeDecision(i: { force: boolean; key: string; checkpoint: Checkpoint | null }): {
  done: string[];
  discarded: 'force' | 'stale' | null;
} {
  if (!i.checkpoint?.done.length) return { done: [], discarded: null };
  if (i.force) return { done: [], discarded: 'force' };
  if (i.checkpoint.key !== i.key) return { done: [], discarded: 'stale' };
  return { done: i.checkpoint.done, discarded: null };
}

/**
 * Décision PURE de (re)génération — isolée du flux à effets de bord pour être
 * testable (cf. refresh.test). On régénère si `.gamedata/files` est là ET
 * (`--force`, OU le pull a ramené du neuf, OU la signature des entrées diffère
 * du dernier build réussi = auto-réparation, OU la dernière chaîne n'est pas
 * allée au bout : un `--force` qui casse sur des entrées inchangées, ou un premier
 * run qui casse avant tout stamp, laissait sinon croire la donnée à jour, OU une
 * étape demandée n'a pas été faite par le dernier run réussi, cf. `owedSteps`).
 * Un 1er run (`prevSig === null`) n'est PAS « stale » : la baseline s'amorce sans régénérer.
 */
export function regenDecision(i: {
  hasGamedata: boolean;
  force: boolean;
  changed: boolean;
  prevSig: string | null;
  currentSig: string;
  /** Un checkpoint est resté : la dernière chaîne a échoué ou a été coupée. */
  unfinished: boolean;
  /** Une étape demandée que le dernier run réussi n'avait pas faite. */
  owed: boolean;
}): { doGen: boolean; staleByStamp: boolean } {
  const staleByStamp = i.hasGamedata && i.prevSig !== null && i.prevSig !== i.currentSig;
  const doGen = i.hasGamedata && (i.force || i.changed || staleByStamp || i.unfinished || i.owed);
  return { doGen, staleByStamp };
}

export type RefreshOptions = {
  /** Forcer la re-génération même si le local est déjà à jour (filet anti-échec). */
  force?: boolean;
  /** Sauter le pull (travail offline sur la donnée committée). */
  noPull?: boolean;
  /** `promote --apply` (écrit data/generated) plutôt que le dry-run de revue. */
  apply?: boolean;
  /** Rejouer les collectes wallpapers, images et audio (staging). */
  collect?: boolean;
  /**
   * Rejouer `getNews` (toujours, indépendant du pull). BEST EFFORT : un échec
   * avertit fort et laisse la chaîne finir — cf. `warnNewsFailed`.
   */
  news?: boolean;
  /** Source de jeu (défaut : `DATAGEN_SOURCE`, sinon steam ; android = secours). */
  source?: SourceName;
  /**
   * Accepter un client PLUS ANCIEN que `.gamedata` (pull Steam) et que le
   * dernier dump : un retour en arrière VOULU. `--force` ne le fait pas — il
   * force la régénération, pas un recul.
   */
  allowOlder?: boolean;
  /**
   * Tirer un client Steam dont le patch n'est pas fini (bundles du manifeste
   * absents : la suite se télécharge en jeu). Sans lui, le pull LÈVE et la
   * chaîne s'arrête, `.gamedata` intact. Ni `--force` ni `--allow-older` ne le font.
   */
  allowIncomplete?: boolean;
};

/**
 * Source demandée → nom validé, et pose la racine gamedata qui va avec si
 * `GAMEDATA_ROOT` ne l'impose pas (Android, le secours : `.gamedata-android`,
 * pour ne jamais écraser le miroir Steam). DOIT précéder tout `gamedata()` et
 * tout import de module de source.
 */
export function resolveSource(requested: string | undefined): SourceName {
  const name = requested ?? process.env.DATAGEN_SOURCE ?? 'steam';
  if (name !== 'android' && name !== 'steam') {
    throw new Error(`source inconnue : « ${name} » (steam | android)`);
  }
  if (name === 'android' && !process.env.GAMEDATA_ROOT) {
    process.env.GAMEDATA_ROOT = ANDROID_GAMEDATA_ROOT;
  }
  return name;
}

/** Exécute le flux de rafraîchissement gaté sur le résultat du pull. */
export async function refresh(opts: RefreshOptions = {}): Promise<void> {
  const {
    force = false,
    noPull = false,
    apply = false,
    collect = false,
    news = false,
    allowOlder = false,
    allowIncomplete = false,
  } = opts;
  const source = await loadSource(resolveSource(opts.source));
  console.log(`◆ source : ${source.label} → ${gamedataRoot()}`);
  const steps = genSteps({ apply, collect, force });

  // 0) PRÉ-VOL — AVANT le pull, donc avant le quart d'heure de datamine : dire
  // tout de suite ce qui manque et ce qui sera sauté. Inutile sans `.gamedata`
  // (aucune étape ne tournera) : on éviterait juste d'avertir dans le vide sur
  // une machine qui ne datamine pas.
  const preflightDone = existsSync(filesDir());
  let pyMissing = preflightDone ? preflight(steps) : new Map<string, string>();

  // 1) Pull — ne tire que si LDPlayer est là ET que le distant diffère.
  let changed = false;
  if (noPull) {
    console.log('⏭  pull sauté (--no-pull).');
  } else {
    console.log(`▶ pull (${source.label} → ${gamedataRoot()})`);
    changed = (await source.pull({ allowOlder, allowIncomplete })).changed;
  }

  // Du neuf est arrivé : à partir d'ici, tout arrêt (le dump compris) doit laisser
  // une chaîne à refaire.
  if (changed) markUnfinished();

  // 1bis) Le binaire a-t-il changé ? Si oui, re-dumper AVANT de générer : les
  // générateurs lisent dump.cs (ASSET_TYPE), et les listings que citent les
  // specs damage en sortent aussi (`dump-steam.ts` enchaîne `extract-cs.ts`).
  if (!noPull) {
    const bump = codeChanged(source);
    if (bump?.reason === 'older' && !allowOlder) {
      console.log(
        `\n⏭  version installée PLUS ANCIENNE que le dernier dump : ${bump.to} < ${bump.from}` +
          '\n   → pas de re-dump (dump.cs et les listings restent ceux du client le plus récent ;' +
          ' --allow-older pour un retour en arrière voulu).',
      );
    } else if (bump) {
      console.log(
        `\n⚙  le CODE du jeu a changé (${bump.reason === 'metadata' ? 'fichier de code tiré' : bump.reason === 'older' ? 'version installée plus ancienne, --allow-older' : 'version installée'}) :` +
          `\n   ${bump.from} → ${bump.to}` +
          `\n   → re-dump du binaire (dump.cs${source.name === 'steam' ? ' + les listings C# des formules : ceux qui ont bougé sont nommés' : ''}).`,
      );
      step(`dump     (${source.label} → dump.cs + listings)`, source.dumpFile);
    }
  }

  // 2) Décision de (re)génération. On régénère si :
  //   - `--force`, ou
  //   - le pull a ramené du neuf, ou
  //   - la signature des entrées ≠ stamp du dernier build réussi (AUTO-RÉPARATION :
  //     couvre un extract planté, un `.gamedata` restauré à la main, etc.).
  // Rien à générer si `.gamedata/files` est absent (ex. machine sans datamine).
  const hasGamedata = existsSync(filesDir());
  const currentSig = inputSignature();
  const stamp = readStamp();
  const prevSig = stamp?.signature ?? null;
  // Le pré-vol n'a pas lieu sans `.gamedata`, mais alors rien ne se génère non plus.
  const due = owedSteps(steps, stamp?.owed ?? [], pyMissing);
  const { doGen, staleByStamp } = regenDecision({
    hasGamedata,
    force,
    changed,
    prevSig,
    currentSig,
    unfinished: isUnfinished(),
    owed: due.length > 0,
  });

  if (doGen) {
    if (!changed) {
      console.log(
        force
          ? '\n⚙  --force : re-génération malgré un local à jour.'
          : staleByStamp
            ? '\n⚙  signature des entrées ≠ dernier build → re-génération (auto-réparation).'
            : isUnfinished()
              ? '\n⚙  la dernière chaîne n’est pas allée au bout → re-génération.'
              : `\n⚙  pas fait au dernier passage → re-génération : ${due.map((s) => s.id).join(', ')}.`,
      );
    }
    // Le pré-vol n'avait pas lieu d'être au démarrage (`.gamedata` absent) mais
    // le pull vient de le créer : le faire MAINTENANT, sinon une étape non
    // outillée échouerait au lieu d'être sautée — exactement ce qu'il évite.
    if (!preflightDone) pyMissing = preflight(steps);

    // REPRISE : les étapes déjà réussies au run précédent, si rien n'a bougé.
    const key = checkpointKey(currentSig);
    const { done, discarded } = resumeDecision({ force, key, checkpoint: readCheckpoint() });
    if (discarded)
      console.log(
        discarded === 'force'
          ? '⚙  --force : reprise ignorée, chaîne complète.'
          : '⚙  reprise abandonnée : entrées ou sources modifiées depuis — chaîne complète.',
      );
    if (done.length)
      console.log(
        `⏭  reprise après échec : ${done.length} étape(s) déjà réussie(s) sautée(s) ` +
          `— ${done.join(', ')}.\n   Pour tout rejouer : --force.`,
      );
    runChain({
      steps,
      key,
      done,
      signature: currentSig,
      full: genSteps({ apply: true, collect: true, force }),
      run: (s) => runStep(s, pyMissing.get(s.id)),
    });
  } else {
    console.log('\n✓ Donnée à jour — génération sautée.');
    // Amorçage silencieux : 1er run sans stamp mais donnée committée réputée à
    // jour → on grave la baseline sans régénérer (évite un extract inutile).
    if (hasGamedata && prevSig === null) writeFileSync(stampPath(), currentSig);
  }

  // 3) News — optionnel (fetch web, indépendant du jeu), et NON BLOQUANT :
  // le réseau ou le site officiel ne doivent pas empêcher `pnpm dev` de démarrer.
  if (news) {
    try {
      step('getNews', 'scripts/get-news.ts');
    } catch (e) {
      warnNewsFailed(e);
    }
  }

  // 4) Récapitulatif — les effets de portrait que le patch apporte, et ceux que
  // le site ne sert pas. Rien de tout ça n'a fait échouer la chaîne (un effet en
  // attente est un portrait statique) : c'est donc ICI, en dernière ligne, que ça
  // se lit. Relu du disque face au dernier commit, génération jouée ou non — un
  // effet en attente se rappelle à chaque refresh tant qu'il le reste.
  const fxLines = portraitFxRecap();
  if (fxLines.length)
    console.log(
      `\n◆ Portraits animés — à lire (rien n'est bloqué, cf. /dev/AnimatedPortrait) :\n` +
        fxLines.map((l) => `   ${l}`).join('\n'),
    );
  const audioLine = audioRecap();
  if (audioLine) console.log(`\n⚠ ${audioLine}`);
}

/** `--source steam` ou `--source=steam` dans argv, sinon undefined. PUR. */
export function sourceArg(argv: string[]): string | undefined {
  const i = argv.indexOf('--source');
  if (i >= 0) return argv[i + 1];
  return argv.find((x) => x.startsWith('--source='))?.slice('--source='.length);
}

/**
 * Les flags de la CLI → les options de `refresh`. PUR. `--news` rejoue `getNews`
 * comme `pnpm dev` : c'est ainsi que la section « Patch » de quick le demande.
 */
export function cliOptions(argv: string[]): RefreshOptions {
  return {
    force: argv.includes('--force'),
    noPull: argv.includes('--no-pull'),
    apply: argv.includes('--apply'),
    collect: argv.includes('--collect'),
    news: argv.includes('--news'),
    source: sourceArg(argv) as SourceName | undefined,
    allowOlder: argv.includes('--allow-older'),
    allowIncomplete: argv.includes('--allow-incomplete'),
  };
}

// Exécution directe = `pnpm datagen:patch` : refresh headless, promote en DRY
// (revue du diff) sauf `--apply`. Flags : --force / --no-pull / --apply /
// --collect / --news / --source steam|android / --allow-older / --allow-incomplete.
if (isMain(import.meta.url)) {
  refresh(cliOptions(process.argv.slice(2)))
    .then(() => console.log('\n✅ refresh terminé.\n'))
    .catch((e) => {
      console.error('\n✗ refresh a échoué :', e?.message ?? e);
      process.exit(1);
    });
}
