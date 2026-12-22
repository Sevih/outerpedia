/**
 * dump — lecture de `dump.cs` (le code du client sous forme lisible) avec
 * message clair s'il manque.
 *
 * C'est un artefact LOCAL, jamais committé, généré par `pnpm datagen:dump`
 * (ilspycmd sur l'Assembly-CSharp.dll du client Steam) ou `pnpm
 * datagen:dump-android` (Il2CppDumper sur l'APK, le secours). Les générateurs (goods, recruit) y
 * lisent des enums du client (ASSET_TYPE…) via `readEnum`, qui comprend les
 * DEUX syntaxes — la source ne doit pas se voir en aval :
 *
 *   Il2CppDumper :  public const ASSET_TYPE AT_GOLD = 1;
 *   C# décompilé : enum ASSET_TYPE { AT_GOLD = 1, AT_CRYSTAL, … }
 *
 * Dans la seconde, une valeur omise vaut la précédente + 1 (règle C#), ce que
 * le lecteur applique — Il2CppDumper, lui, écrit toujours la valeur.
 */
import { readFileSync } from 'node:fs';
import { gamedata } from './paths';

export const DUMP_PATH = gamedata('apk/dumped/dump.cs');

/** Contenu de `dump.cs`, ou lève en pointant vers `datagen:dump`. */
export function readDump(): string {
  try {
    return readFileSync(DUMP_PATH, 'utf8');
  } catch {
    throw new Error(
      `dump.cs manquant (${DUMP_PATH}). Génère-le : \`pnpm datagen:dump\` ` +
        `(voir docs/procedure/installation.md).`,
    );
  }
}

/**
 * Membres d'un enum du client, `{ nom → valeur }` dans l'ordre de déclaration —
 * PUR (testable sur un texte), lit les deux syntaxes (cf. en-tête). Map vide si
 * l'enum est absent : c'est à l'appelant de décider si c'est une erreur.
 */
export function readEnum(dump: string, enumName: string): Map<string, number> {
  const out = new Map<string, number>();

  // Syntaxe Il2CppDumper : chaque membre est une constante typée.
  const il2cpp = new RegExp(`public const ${enumName} ([A-Za-z_][A-Za-z0-9_]*) = (-?\\d+);`, 'g');
  for (const m of dump.matchAll(il2cpp)) out.set(m[1], Number(m[2]));
  if (out.size) return out;

  // Syntaxe C# : le corps de `enum <Nom> { … }` (le premier trouvé).
  const head = new RegExp(`\\benum ${enumName}\\b[^{]*\\{`).exec(dump);
  if (!head) return out;
  const start = head.index + head[0].length;
  const end = dump.indexOf('}', start);
  if (end < 0) return out;
  let next = 0;
  for (const raw of dump.slice(start, end).split(',')) {
    // `[Attribut] NOM = 3` ou `NOM` — on ignore attributs et commentaires.
    const line = raw
      .replace(/\/\/.*$/gm, '')
      .replace(/\[[^\]]*\]/g, '')
      .trim();
    if (!line) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:=\s*(-?\d+))?$/.exec(line);
    if (!m) continue;
    const value = m[2] !== undefined ? Number(m[2]) : next;
    out.set(m[1], value);
    next = value + 1;
  }
  return out;
}

/**
 * `ASSET_TYPE` du client : id numérique de monnaie → clé texte `SYS_ASSET_<X>`
 * (convention `AT_<X>` ↔ `SYS_ASSET_<X>`, vérifiée ensuite contre le catalogue
 * par les appelants — l'enum a ses fantômes). Lève si l'enum est introuvable :
 * un dump sans ASSET_TYPE est un dump cassé, pas un catalogue vide.
 */
export function assetTypeKeys(dump: string = readDump()): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, id] of readEnum(dump, 'ASSET_TYPE')) {
    if (!name.startsWith('AT_')) continue;
    const x = name.slice(3);
    if (x === 'MAX') continue; // sentinelle de l'enum, pas une monnaie
    out.set(String(id), `SYS_ASSET_${x}`);
  }
  if (!out.size) throw new Error(`ASSET_TYPE introuvable dans ${DUMP_PATH}`);
  return out;
}

/**
 * `ASSET_TYPE` du client : id numérique de monnaie → nom brut (`0` → `AT_GOLD`),
 * pour le contrat solver, qui porte les enums du moteur tels quels.
 */
export function assetTypeNames(dump: string = readDump()): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, id] of readEnum(dump, 'ASSET_TYPE'))
    if (name.startsWith('AT_') && name !== 'AT_MAX') out.set(String(id), name);
  if (!out.size) throw new Error(`ASSET_TYPE introuvable dans ${DUMP_PATH}`);
  return out;
}

/** Corps d'une méthode du client (de son en-tête à l'accolade fermante du même retrait). */
function methodBody(dump: string, signature: string): string {
  const at = dump.indexOf(signature);
  if (at < 0) return '';
  const end = /\r?\n\t\}/.exec(dump.slice(at));
  return dump.slice(at, end ? at + end.index : undefined);
}

/**
 * Icône d'une monnaie telle que le jeu la choisit : clé texte `SYS_ASSET_<X>` →
 * nom de sprite. Aucune table ne porte ce lien, il vit dans `CUtilUI` :
 * `GetAssetName` (type d'affichage → clé de texte) joint à
 * `GetFixedRewardIconName` (même type → sprite). Le nom du sprite ne se déduit
 * PAS de la clé : Arena Medal est `SYS_ASSET_PVP_POINT` mais `TI_Item_PVP_Medal`,
 * World Boss Token est `TI_Item_World_Boss`.
 *
 * Map vide si le dump ne porte pas les corps de méthode (Il2CppDumper, le
 * secours Android) : l'appelant retombe sur sa convention de nommage.
 */
export function assetIconNames(dump: string = readDump()): Map<string, string> {
  const enumPath = String.raw`CUIDisplayItem\.UI_ASSET_TYPE\.(\w+)`;

  // Constantes `CSystemString.X` : leur nom diffère parfois de la clé
  // (`SYS_ASSET_EVENT_COIN1` → "SYS_ASSET_EVENT_COIN_1").
  const symbols = new Map<string, string>();
  for (const m of dump.matchAll(/(SYS_ASSET_\w+) = Symbol\.GetCustomHashCode\("(\w+)"\)/g))
    symbols.set(m[1], m[2]);

  const sprites = new Map<string, string>();
  const icons = methodBody(
    dump,
    'string GetFixedRewardIconName(CUIDisplayItem.UI_ASSET_TYPE _eType)',
  );
  const branch = new RegExp(String.raw`((?:case ${enumPath}:\s*)+)return "(\w+)"`, 'g');
  for (const m of icons.matchAll(branch))
    for (const c of m[1].matchAll(new RegExp(enumPath, 'g'))) sprites.set(c[1], m[3]);

  const out = new Map<string, string>();
  const names = methodBody(dump, 'string GetAssetName(CUIDisplayItem.UI_ASSET_TYPE _eType)');
  for (const m of names.matchAll(new RegExp(`${enumPath} => ([^\\n]*)`, 'g'))) {
    const literal = /"(SYS_ASSET_\w+)"/.exec(m[2])?.[1];
    const symbol = /CSystemString\.(\w+)/.exec(m[2])?.[1];
    const key = literal ?? (symbol ? symbols.get(symbol) : undefined);
    const sprite = sprites.get(m[1]);
    if (key && sprite) out.set(key, sprite);
  }
  return out;
}
