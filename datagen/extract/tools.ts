/**
 * tools — bootstrap des binaires d'outillage extraction (`pnpm datagen:tools`).
 *
 * Ces outils tiers, lourds et non versionnés vivent dans `.gamedata/tools/`
 * (PARTAGÉ entre les sources Android et Steam — cf. lib/paths `TOOLS_DIR`). On
 * les récupère s'ils manquent, par l'une de trois voies :
 *   - R2 (préfixe `tools/<Nom>`) — versions épinglées côté bucket ;
 *   - NuGet (`nuget`) — paquet public, version ET sha256 épinglés ici : même
 *     reproductibilité, sans dépôt manuel sur R2. Réservé aux outils publiés
 *     là-bas (ilspycmd), qui tournent sur le runtime .NET installé ;
 *   - release GitHub (`release`) — archive épinglée par URL et sha256. Sert aux
 *     outils dont le build DÉPEND DE LA PLATEFORME (AssetStudioModCLI hors
 *     Windows) : R2 n'héberge que le build Windows.
 *
 * Un quatrième cas ne récupère rien : `system`, qui prend la commande du PATH
 * hors Windows (ffmpeg, ffprobe) — voir `ensureTool`.
 * Appelé à la demande par les étapes qui en dépendent :
 *   - AssetStudioModCLI → `datagen:extract`
 *   - Il2CppDumper      → `datagen:dump-android` (le secours)
 *   - ilspycmd          → `datagen:dump` (Steam : décompile Assembly-CSharp.dll ;
 *                         paquet « dotnet tool », lancé via `dotnet <dll>` — il
 *                         exige le runtime .NET de sa cible, cf. `ILSPYCMD`)
 *   - ffmpeg + ffprobe  → `datagen:extract-audio` (conversion) et `datagen:build`
 *                         (durées du mapping OST). Même dossier R2 `tools/ffmpeg`
 *                         (les deux exe à plat) ; deux entrées Tool distinctes.
 *
 * Surcharge d'un chemin d'exe possible via ASTUDIO_CLI / IL2CPP_DUMPER /
 * ILSPYCMD / FFMPEG / FFPROBE (pour pointer un build local hors `.gamedata/tools`).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { rmTree } from '../lib/fs';
import { isMain } from '../lib/is-main';
import { TOOLS_DIR } from '../lib/paths';
import { r2Copy } from '../lib/r2';

export type Tool = {
  name: string;
  exe: string;
  /**
   * Commande système équivalente, cherchée sur le PATH HORS Windows. Quand elle
   * existe, elle prime sur `.gamedata/tools/` : ce dossier peut contenir des
   * `.exe` Windows rapatriés d'une autre machine, qui passent `existsSync` et
   * qu'on exécuterait alors comme des binaires PE (constaté le 28/08/2026).
   */
  system?: string;
  /** Provisioning NuGet (sinon R2) : id du paquet, version et sha256 du .nupkg. */
  nuget?: { id: string; version: string; sha256: string };
  /** Archive d'une release GitHub, URL ET sha256 épinglés (prioritaire sur R2). */
  release?: { url: string; file: string; sha256: string };
  /**
   * Provisioning R2 : sha256 de CHAQUE fichier de `tools/<name>` (fichier →
   * empreinte). Eux seuls sont tirés, et aucun n'est installé si l'un diffère.
   */
  r2?: Record<string, string>;
};

/**
 * Empreintes des outils servis par R2, relevées le 23/12/2026 sur le poste
 * Windows ; `rclone check` donnait ce jour-là les mêmes fichiers sur le bucket.
 * Déposer une autre version sur R2 oblige à les relever de nouveau
 * (`sha256sum` dans `.gamedata/tools/<name>`), sinon l'installation est refusée.
 *
 * Comparées le 26/12/2026 aux archives des éditeurs (GitHub) :
 *   - AssetStudioModCLI_net9_win64 v0.19.0 (aelurum) : 23 fichiers sur 23 ;
 *   - ffmpeg-8.0.1-full_build (GyanD/codexffmpeg) : 2 sur 2 ;
 *   - Il2CppDumper-net6-v6.7.46 (Perfare) : 14 sur 17, tous les binaires compris.
 *     Les trois autres sont des JSON de réglage : `config.json` (`RequireAnyKey`
 *     à false), `runtimeconfig.json` (`rollForward`) et `deps.json` (fins de ligne).
 */
const ASSETSTUDIO_R2: Record<string, string> = {
  'AssetStudio.PInvoke.dll': '662ed6fe8ed79b41a00bb25ee863faa2709fe4fc375e2c6224f9469e4cbc0fe2',
  'AssetStudio.dll': 'd98c765721230eb3bfe6af12b281742ac3c5cefb454d62a35897bb8c2056bd0e',
  'AssetStudioFBXNative.dll': '8791b2ec5bb13431843892af49b72b54fd9dd3b099a712adb205587d69e9c546',
  'AssetStudioFBXWrapper.dll': 'e6497abfdd25d0147c76029253070776b5cb182efe9c7c31e6ca34e9bde09e12',
  'AssetStudioModCLI.deps.json': 'c7d698249ca64a824446cde0be5ce82516579550a9a15b6c4f6d2e3eac91da67',
  'AssetStudioModCLI.dll': 'ff9ad833572005206f47b5cacd03c3e090806a2f98525fac6ee34786143420b4',
  'AssetStudioModCLI.exe': '0d564074535328ab969d3aa6dd934635d2212393bfa3db4f41a808dcd473c7e3',
  'AssetStudioModCLI.runtimeconfig.json':
    '3c0bf772b95c93363a0a14e5df78e4ec408c90f04cb7103205af97b2d276fab0',
  'AssetStudioUtility.dll': '6f6cb75d10205e197d5958965423f123ad5bee9f5c31c211913ed75440de4281',
  'K4os.Compression.LZ4.dll': 'e282aadc2353b864fe95cd5fb525a1a093d99a30a5bf2530b7ab831d56179816',
  'Mono.Cecil.Mdb.dll': '28cb367972bdc1cd43e4006306af2fd96d37f4ed4b239ee90e1dc7237a93af7f',
  'Mono.Cecil.Pdb.dll': 'a332332633fbcb20e8d50e49b4db7bd1557721417122cf0c5f4c42f2332391d0',
  'Mono.Cecil.Rocks.dll': 'bf992f3dce364ebcc3200fa7832ef07e20b4e2dbc3a8a6213ce44e3d239db984',
  'Mono.Cecil.dll': '831dca77470d85cb6ffbea3072daa7a3df5b7c9fcfd9c3f43674a9be99d4bfcf',
  'Newtonsoft.Json.dll': '22c649f75fce5be7c7ccda8880473b634ef69ecf33f5d1ab8ad892caf47d5a07',
  'SixLabors.Fonts.dll': 'e661c6ac204861eab86e45eb8736988491170da9a8f5d040d380cf6b9cd395ff',
  'SixLabors.ImageSharp.Drawing.dll':
    'f96822daf2fd1c8dbdc9f25351b7e94eb0c564fdb06149255505de9e1dd94ecb',
  'SixLabors.ImageSharp.dll': 'a0adc52f0853432cdef0507560938dfb4d2d27c0287baebea2e1f48a9ad0390c',
  'Texture2DDecoderNative.dll': 'bafa5c34b3007e108361e8af2a03f85e1e3c4649d571175b733e4fbbb5da0af9',
  'Texture2DDecoderWrapper.dll': '73d313c63891886871b290f54276a9e677d9ad47f707141171372b3f3efd97e3',
  'ZstdSharp.dll': '213733a14b58ec1e0e19be2831fecf0299e8c6391b25413828b78e615106b669',
  'fmod.dll': '7c5948d83d11406fc1a95ace03943a9b0429bf2eaa3b1ad949f51de02fbdd9c6',
  'ooz.dll': 'e068102a05b35c28f20515c8cac5ad79f986b8846af70fd2a8f3eb54ba14f8a0',
};
const IL2CPPDUMPER_R2: Record<string, string> = {
  'Il2CppDumper.deps.json': 'e37c2f7ee3a034e1f4ce30f7f42cc90705145d87ea261dd7a7c6b9833e81ec2b',
  'Il2CppDumper.dll': 'a0fcfba049ba3f3395585a0aba895e0dcf4d1fc3dce899509b2a4536f7274284',
  'Il2CppDumper.exe': '2d43e4c50680e37ccadf74b8e63ccf125f94a1da9967ddc27def0d676b3ab00d',
  'Il2CppDumper.runtimeconfig.json':
    'cc7f9d4fc8ae4e3df2681f116bd198620174943a80b8eb8441d8c7a4c7152398',
  'Mono.Cecil.Mdb.dll': '61637f9940e5e336571cbf945be0f36d6d6050e06288df0f0232d93b26f0bde7',
  'Mono.Cecil.Pdb.dll': 'a5249a04ad8fd7dfd47e4d0a620aed0f7eb6051e1ddec102c541ca3e12f6e2a8',
  'Mono.Cecil.Rocks.dll': '273292babd45f9f34de5054bd9cdfe1d859a7dbf6f4ad5974fe4ead70698ed5b',
  'Mono.Cecil.dll': '769a59793d4b8885bbbfbc5aee8f57a0d4e34d275c56c60c03994309b87f67e9',
  'config.json': '53be7c3f33739c316de2a1195ae30a5f0d02e8e1a0fe0dfd417fe49bf6d42f23',
  'ghidra.py': '7b83aba78813e0feb188b8325d1a314976ac6d746abbc7ad9e0576fe27227dbe',
  'ghidra_wasm.py': 'd9e6aace83834555cd160b31b0bc893a56f5f48942335a6022da0cb070c5cf76',
  'ghidra_with_struct.py': '512bcf07df8731d8a9a3ddf1aa5262211a2f5ca0c8d357c68616eb89cd861397',
  'ida.py': 'a7181502646c9bdfeeeb097dd94d20735807594d720d3cfd38361b4aa3af278e',
  'ida_py3.py': '54f60ee081e10e70ab8069b37140abf2b331086534dc097c99eff7c96ca15db4',
  'ida_with_struct.py': '39c7af4cc99c6ff59f934253ee89bbe29bb563101db111079377e27607222817',
  'ida_with_struct_py3.py': 'f4953a87ccc8b494c9cdb6dd1a5e5e2cd521b25f16145c941df9ad503ad257d1',
  'il2cpp_header_to_ghidra.py': 'f8c1180bf70ac6ff142bfdd19f6bad1a84e9208b2e8cc120f7d1b98586478337',
};
const FFMPEG_R2: Record<string, string> = {
  'ffmpeg.exe': '74db6c184a03dba2bdfe23e1a1f41cf5a8385bc1de6a7a1b26db1dc541abef93',
  'ffprobe.exe': '55bb6c6289367ae2383efa86b26bf2596f8adb72ac747360eb13df162354161c',
};

/** Chemin absolu d'une commande du PATH, ou null. */
function systemBin(cmd: string): string | null {
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (probe.status !== 0 || !probe.stdout) return null;
  return probe.stdout.split(/\r?\n/)[0]!.trim() || null;
}

/**
 * AssetStudioModCLI — le build DÉPEND DE LA PLATEFORME.
 *
 * Le build Windows embarque `fmod.dll`, `Texture2DDecoderNative.dll` et `ooz.dll`,
 * natifs Windows : rapatrié tel quel sur Linux il ne s'exécute pas du tout
 * (constaté le 28/08/2026 après migration). Le projet publie des builds Linux et
 * macOS qui embarquent les `.so`/`.dylib` équivalents — MÊME version 0.19.0.0 que
 * celle du poste Windows.
 *
 * Équivalence VÉRIFIÉE le 28/08/2026 sur la cible images complète (1095 bundles) :
 * 12 327 des 12 652 fichiers communs sont identiques AU BIT PRÈS, et les 325
 * restants sont TOUS dans des dossiers à doublons de noms — dont l'ordre dépend
 * de pathID que le patch du jeu avait fait bouger entre les deux extractions.
 * Aucun écart hors de ces dossiers : les décodeurs se comportent pareil.
 *
 * Hors Windows on tire l'archive des releases GitHub (version + sha256 épinglés,
 * même reproductibilité que la voie NuGet). Sous Windows, RIEN NE CHANGE : R2
 * continue de servir le build en place.
 */
const ASMOD_RELEASE = 'v0.19.0';
const ASMOD_BUILDS: Record<string, { file: string; exe: string; sha256: string }> = {
  linux: {
    file: 'AssetStudioModCLI_net9_linux64.zip',
    exe: 'AssetStudioModCLI_net9_linux64/AssetStudioModCLI',
    sha256: 'f285522118a534bac63ad27313f60e622d2f11544fb0228d50ed711a36c9fa37',
  },
  darwin: {
    file: 'AssetStudioModCLI_net9_mac64.zip',
    exe: 'AssetStudioModCLI_net9_mac64/AssetStudioModCLI',
    sha256: '6974f5790f269fb7573b5c2281159befd5482c99682fbb8dc3951a5e95186c3a',
  },
};
const asmod = ASMOD_BUILDS[process.platform];
export const ASSETSTUDIO: Tool = asmod
  ? {
      name: 'AssetStudioModCLI',
      exe: asmod.exe,
      release: {
        url: `https://github.com/aelurum/AssetStudioMod/releases/download/${ASMOD_RELEASE}/${asmod.file}`,
        file: asmod.file,
        sha256: asmod.sha256,
      },
    }
  : { name: 'AssetStudioModCLI', exe: 'AssetStudioModCLI.exe', r2: ASSETSTUDIO_R2 };
export const IL2CPPDUMPER: Tool = {
  name: 'Il2CppDumper',
  exe: 'Il2CppDumper.exe',
  r2: IL2CPPDUMPER_R2,
};
/**
 * ilspycmd 11 cible net10.0 : il faut le RUNTIME .NET 10 (`dotnet --list-runtimes`),
 * pas le SDK. Le .nupkg est un zip : l'exécutable est `tools/net10.0/any/ilspycmd.dll`.
 * Empreinte relevée le 2026-08-26 sur nuget.org.
 */
export const ILSPYCMD: Tool = {
  name: 'ilspycmd',
  exe: 'tools/net10.0/any/ilspycmd.dll',
  nuget: {
    id: 'ilspycmd',
    version: '11.0.0.9375',
    sha256: '8f555b3fca90a1d7a59050d78539c69deedaad421756bd4fe478d135bdac2dea',
  },
};
/** ffmpeg + ffprobe partagent le dossier R2 `tools/ffmpeg` (exe à plat). */
export const FFMPEG: Tool = { name: 'ffmpeg', exe: 'ffmpeg.exe', system: 'ffmpeg', r2: FFMPEG_R2 };
export const FFPROBE: Tool = {
  name: 'ffmpeg',
  exe: 'ffprobe.exe',
  system: 'ffprobe',
  r2: FFMPEG_R2,
};

/**
 * Télécharge le .nupkg épinglé, VÉRIFIE son sha256 avant de l'ouvrir, puis le
 * dézippe dans `dir`. Un octet de travers = refus, fichier effacé.
 */
/**
 * Dézippe un .nupkg (= un zip) dans `dir`, sur n'importe quel OS.
 *
 * Le piège : `tar` ne veut PAS dire la même chose partout. Sous Windows 10+,
 * `System32\\tar.exe` est un bsdtar qui lit les zip — mais celui de Git Bash,
 * qui passe devant dans le PATH, est un GNU tar qui ne les lit pas. Et sous
 * Linux, `tar` est TOUJOURS GNU tar : il échoue sur un zip (constaté le
 * 28/08/2026, GNU tar 1.35). On essaie donc les candidats dans l'ordre, et on
 * échoue avec un message clair plutôt que de laisser un dossier vide derrière.
 *
 * Nom de fichier RELATIF + `cwd`, jamais le chemin absolu : bsdtar lit « C: »
 * comme un hôte distant.
 */
function unzipInto(pkg: string, dir: string): void {
  const file = basename(pkg);
  const winTar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const candidates: Array<{ bin: string; args: string[] }> =
    process.platform === 'win32'
      ? [{ bin: existsSync(winTar) ? winTar : 'tar', args: ['-xf', file] }]
      : [
          { bin: 'bsdtar', args: ['-xf', file] },
          { bin: 'unzip', args: ['-q', '-o', file] },
        ];
  for (const { bin, args } of candidates) {
    if (!existsSync(bin) && !systemBin(bin)) continue;
    execFileSync(bin, args, { cwd: dir, stdio: 'inherit' });
    return;
  }
  throw new Error(
    `Impossible de dézipper ${file} : aucun outil capable de lire un zip. ` +
      'Installe `bsdtar` (paquet libarchive) ou `unzip`.',
  );
}

function fetchPinnedZip(
  url: string,
  file: string,
  sha256: string,
  dir: string,
  label: string,
): void {
  mkdirSync(dir, { recursive: true });
  const pkg = resolve(dir, file);
  execFileSync('curl', ['-sSL', '-o', pkg, url], { stdio: 'inherit' });
  const got = createHash('sha256').update(readFileSync(pkg)).digest('hex');
  if (got !== sha256) {
    // Effacé AVANT de lever : une archive au sha inattendu ne doit pas rester
    // sur le disque, où un `existsSync` la reprendrait plus tard.
    rmSync(pkg, { force: true });
    throw new Error(`${label} : sha256 inattendu (${got}) — archive refusée.`);
  }
  unzipInto(pkg, dir);
}

function fetchNuget(tool: Tool, dir: string): void {
  const { id, version, sha256 } = tool.nuget!;
  fetchPinnedZip(
    `https://www.nuget.org/api/v2/package/${id}/${version}`,
    `${id}.${version}.nupkg`,
    sha256,
    dir,
    `${id} ${version}`,
  );
  writeFileSync(resolve(dir, '.version'), `${version}\n`);
}

/** sha256 d'un fichier, ou `null` s'il n'est pas là. */
const fileSha256 = (path: string): string | null =>
  existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;

/**
 * Tire un outil de R2 et ne l'installe que si CHAQUE fichier porte l'empreinte
 * épinglée. Le téléchargement va dans un dossier à part, effacé à la fin : un
 * écart lève sans toucher à ce qui est déjà dans `dir`. Son nom est FIXE et il
 * est vidé au départ : un processus tué en route laisse jusqu'à 400 Mo, que
 * l'installation suivante reprend à zéro. L'exécutable
 * est posé en dernier, car c'est sa présence qui dit « installé » à `ensureTool`.
 * `copy` est injecté par les tests.
 */
export function installFromR2(tool: Tool, dir: string, copy: typeof r2Copy = r2Copy): void {
  if (!tool.r2) throw new Error(`${tool.name} : aucune source connue pour cet outil.`);
  const tmp = `${dir}.r2-tmp`;
  rmTree(tmp);
  try {
    const names = Object.keys(tool.r2);
    copy(
      `tools/${tool.name}`,
      tmp,
      names.flatMap((n) => ['--include', `/${n}`]),
    );
    const bad = names.flatMap((n) => {
      const got = fileSha256(join(tmp, n));
      return got === tool.r2![n] ? [] : [`${n} (${got ?? 'absent'})`];
    });
    if (bad.length) {
      throw new Error(
        `${tool.name} : sha256 inattendu sur R2 pour ${bad.join(', ')} — rien n'est installé. ` +
          'Si la version a été changée exprès sur R2, relève les empreintes dans datagen/extract/tools.ts.',
      );
    }
    mkdirSync(dir, { recursive: true });
    for (const n of [...names.filter((n) => n !== tool.exe), tool.exe])
      renameSync(join(tmp, n), join(dir, n));
  } finally {
    rmTree(tmp);
  }
}

/** Dossiers déjà contrôlés dans ce processus. */
const checked = new Set<string>();

/**
 * Fichiers abîmés ou manquants d'un outil installé. R2 : chaque fichier contre
 * son empreinte épinglée. NuGet et release : l'archive épinglée, restée à côté,
 * doit porter la sienne et l'exe avoir l'empreinte notée à l'installation
 * (`.exe-sha256`, posée au premier contrôle d'un outil installé avant elle).
 */
export function damagedFiles(tool: Tool, dir: string): string[] {
  if (tool.r2)
    return Object.entries(tool.r2)
      .filter(([name, sha]) => fileSha256(join(dir, name)) !== sha)
      .map(([name]) => name);
  const got = fileSha256(join(dir, tool.exe));
  if (!got) return [tool.exe];
  const stamp = join(dir, '.exe-sha256');
  if (!existsSync(stamp)) {
    writeFileSync(stamp, `${got}\n`);
    return [];
  }
  return readFileSync(stamp, 'utf8').trim() === got ? [] : [tool.exe];
}

/**
 * Chemin de l'exe d'un outil, en le tirant de sa source (release GitHub, NuGet
 * ou R2) s'il manque. Les empreintes sont contrôlées à l'installation, puis une
 * fois par lancement sur l'outil en place (`damagedFiles`) : intact, il sert tel
 * quel, sans réseau ; abîmé, il est réinstallé.
 */
export function ensureTool(tool: Tool): string {
  // HORS WINDOWS, l'équivalent système passe AVANT `.gamedata/tools/` : ce
  // dossier peut contenir des .exe Windows (rapatriés d'une autre machine, ou
  // tirés de R2 qui n'héberge que les builds Windows). Ils existent, donc le
  // `existsSync` ci-dessous les accepterait — et on lancerait un binaire PE.
  if (tool.system && process.platform !== 'win32') {
    const found = systemBin(tool.system);
    if (found) return found;
  }
  const dir = resolve(TOOLS_DIR, tool.name);
  const exe = resolve(dir, tool.exe);
  if (existsSync(exe)) {
    if (checked.has(dir)) return exe;
    const bad = damagedFiles(tool, dir);
    checked.add(dir);
    if (!bad.length) return exe;
    console.warn(`⚠ ${tool.name} abîmé (${bad.join(', ')}) → réinstallation...`);
    rmSync(join(dir, '.exe-sha256'), { force: true });
  }
  if (tool.release) {
    console.log(`↻ ${tool.name} absent → release GitHub (${tool.release.file})...`);
    fetchPinnedZip(tool.release.url, tool.release.file, tool.release.sha256, dir, tool.name);
  } else if (tool.nuget) {
    console.log(`↻ ${tool.name} absent → NuGet ${tool.nuget.id} ${tool.nuget.version}...`);
    fetchNuget(tool, dir);
  } else {
    console.log(`↻ ${tool.name} absent → récupération depuis R2 (tools/${tool.name})...`);
    installFromR2(tool, dir);
  }
  if (!existsSync(exe)) {
    throw new Error(`${tool.exe} introuvable après récupération (${tool.name}).`);
  }
  // Un zip ne porte pas toujours le bit exécutable : sans ça l'ENOEXEC surgirait
  // au lancement de l'outil, loin d'ici, avec un message bien moins clair.
  if (process.platform !== 'win32') chmodSync(exe, 0o755);
  if (!tool.r2) damagedFiles(tool, dir); // note l'empreinte de l'exe
  checked.add(dir);
  console.log(`✓ ${tool.name} prêt.`);
  return exe;
}

// Exécution directe (`pnpm datagen:tools`) : garantit TOUS les outils.
if (isMain(import.meta.url)) {
  try {
    ensureTool(ASSETSTUDIO);
    ensureTool(IL2CPPDUMPER);
    ensureTool(ILSPYCMD);
    ensureTool(FFMPEG); // rapatrie aussi ffprobe.exe (même dossier `tools/ffmpeg`)
    console.log('✅ Outils prêts.');
  } catch (e) {
    console.error('\n✗ datagen:tools a échoué :', e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
