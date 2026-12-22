/**
 * SÉRIALISEUR CANONIQUE du corpus `data/` — source unique de vérité du format.
 *
 * Tout ce qui atterrit dans `data/` (extrait, validé, curé) DOIT passer par ici.
 * Sinon deux écrivains produisent deux formats pour la même donnée, et :
 *   - `datagen:promote` compare les octets → tous les fichiers sortent
 *     « différent · reformatage seul » et l'écran de revue devient inutilisable ;
 *   - le hook pre-commit (`prettier --write`) réécrit derrière → diff git géant
 *     pour zéro changement de contenu.
 *
 * Le format canonique est PRETTIER APPLIQUÉ À `JSON.stringify(data, null, 2)`,
 * avec la config du projet (printWidth 100), que `canonicalJson` reproduit à l'octet
 * sans passer par prettier (12 des 17 s du build, 22/12/2026). Attention : prettier n'est PAS
 * canonique sur du JSON — il PRÉSERVE l'expansion des objets de son entrée.
 * `format(JSON.stringify(data))` (compact) et `format(JSON.stringify(data,null,2))`
 * (indenté) sont donc DEUX formats stables et distincts, tous deux acceptés par
 * `prettier --check`. On retient l'indenté : un champ par ligne → le diff git
 * d'une entité se lit ligne à ligne, ce que la revue de `promote` demande.
 */
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { util } from 'prettier';

/**
 * LECTEUR des JSON curés/éditoriaux (`data/curated/*`, `data/editorial/*`) —
 * pendant lecture de `writeJson`, et seul idiome autorisé pour ces fichiers.
 *
 * Deux cas que les anciens `try { parse } catch { vide }` confondaient :
 *   - fichier ABSENT (ENOENT) → `undefined` : pas de curation, cas normal,
 *     l'appelant continue avec son défaut ;
 *   - JSON CASSÉ (virgule traînante d'une édition main, conflit git, fichier
 *     tronqué) → THROW nommant le fichier : c'est une erreur humaine à corriger
 *     sur-le-champ — jamais un état « sans curation » à servir en silence
 *     (`pnpm dev` auto-applique le promote : la donnée décurée partait en
 *     `data/generated/` sans un mot).
 *
 * `path` relatif à la racine du repo (cwd) — il sert tel quel dans le message.
 */
export function readCuratedJson<T>(path: string): T | undefined {
  let raw: string;
  try {
    raw = readFileSync(resolve(path), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
  try {
    // BOM UTF-8 toléré : sous Windows, un outil PowerShell (`Set-Content`,
    // `Out-File`) qui réécrit un curé le préfixe volontiers de U+FEFF —
    // `JSON.parse` le refuse (vécu : `equipment.json`, 21/07/2026).
    return JSON.parse(raw.replace(/^﻿/, '')) as T;
  } catch (e) {
    throw new Error(`${path} : JSON invalide — ${(e as Error).message}`);
  }
}

/** `printWidth` du projet (`json.test.ts` compare à prettier avec sa vraie config). */
const PRINT_WIDTH = 100;

const isNode = (v: unknown): v is object => v !== null && typeof v === 'object';
const sizeOf = (v: object): number => (Array.isArray(v) ? v.length : Object.keys(v).length);

/** Une valeur simple. prettier écrit l'exposant sans « + » (`1e21`). */
const scalar = (v: unknown): string =>
  typeof v === 'number' ? JSON.stringify(v).replace('e+', 'e') : JSON.stringify(v);

/**
 * Un tableau tient-il sur une ligne, largeur mise à part ? Jamais s'il contient un
 * objet non vide, ni si c'est une liste d'au moins deux tableaux (ou objets) qui
 * ont tous plus d'un élément.
 */
function canBeFlat(v: unknown): boolean {
  if (!isNode(v)) return true;
  if (!Array.isArray(v)) return sizeOf(v) === 0;
  const allArrays = Array.isArray(v[0]);
  if (v.length > 1 && v.every((x) => isNode(x) && Array.isArray(x) === allArrays && sizeOf(x) > 1))
    return false;
  return v.every(canBeFlat);
}

const flat = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(flat).join(', ')}]` : isNode(v) ? '{}' : scalar(v);

/**
 * Le texte que prettier rendrait pour `JSON.stringify(data, null, 2)`, écrit
 * directement : objets toujours dépliés ; tableaux sur une ligne s'ils y tiennent
 * (virgule comprise), sinon un élément par ligne, ou des lignes remplies pour une
 * liste de nombres.
 */
export function canonicalJson(data: unknown): string {
  const out: string[] = [];
  /** `col` : colonne où `v` commence ; `comma` : 1 si une virgule le suit. */
  const write = (v: unknown, indent: string, col: number, comma: number): void => {
    if (!isNode(v)) return void out.push(scalar(v));
    const inner = indent + '  ';
    if (!Array.isArray(v)) {
      const entries = Object.entries(v);
      if (!entries.length) return void out.push('{}');
      entries.forEach(([k, child], i) => {
        const key = `${JSON.stringify(k)}: `;
        out.push(i ? ',\n' : '{\n', inner, key);
        const last = i === entries.length - 1;
        write(child, inner, inner.length + util.getStringWidth(key), last ? 0 : 1);
      });
      return void out.push('\n', indent, '}');
    }
    if (!v.length) return void out.push('[]');
    if (canBeFlat(v)) {
      const line = flat(v);
      if (col + util.getStringWidth(line) + comma <= PRINT_WIDTH) return void out.push(line);
    }
    if (v.length > 1 && v.every((x) => typeof x === 'number')) {
      let at = inner.length;
      out.push('[\n', inner);
      v.forEach((x, i) => {
        const text = scalar(x) + (i < v.length - 1 ? ',' : '');
        if (i && at + 1 + text.length <= PRINT_WIDTH) {
          out.push(' ');
          at++;
        } else if (i) {
          out.push('\n', inner);
          at = inner.length;
        }
        out.push(text);
        at += text.length;
      });
    } else {
      v.forEach((x, i) => {
        out.push(i ? ',\n' : '[\n', inner);
        write(x, inner, inner.length, i < v.length - 1 ? 1 : 0);
      });
    }
    out.push('\n', indent, ']');
  };
  // L'aller-retour applique les règles de JSON (`undefined` omis, `toJSON`, NaN → null).
  write(JSON.parse(JSON.stringify(data)), '', 0, 0);
  out.push('\n');
  return out.join('');
}

/** La donnée telle qu'elle sera écrite sur disque (octet à octet). */
export async function formatJson(data: unknown): Promise<string> {
  return canonicalJson(data);
}

/**
 * Écrit un JSON au format canonique, de façon ATOMIQUE. `path` est absolu ou
 * relatif au cwd.
 *
 * On formate AVANT d'ouvrir la fenêtre d'écriture, puis on écrit à côté et on
 * RENOMME (atomique sur le même FS — MoveFileEx sous Windows écrase la cible).
 * Sinon `writeFileSync` tronque-puis-écrit : une interruption (Ctrl-C, crash,
 * redémarrage du serveur dev) laisserait un JSON tronqué que `readCuratedJson`
 * refuse ensuite (il LÈVE, cf. plus bas) → `pnpm dev` et le build BLOQUÉS
 * jusqu'à réparation manuelle. Ce seul point couvre les ~53 sites d'écriture des
 * stores curés (audit F1, socle partagé admin ↔ datagen).
 *
 * Le temporaire porte un nom UNIQUE par appel (pid + séquence) là où un nom fixe
 * (`<path>.tmp`) suffisait presque. Ce que ça change EXACTEMENT — mesuré, pas
 * supposé :
 *   - DANS un même processus, un nom fixe était déjà sans risque : `writeFileSync`
 *     et `renameSync` sont synchrones et rien ne les sépare, donc le bloc va au
 *     bout sans rendre la main. Deux requêtes admin simultanées ne peuvent PAS
 *     s'entrelacer ici (vérifié : la suite passe à l'identique avec un nom fixe).
 *   - ENTRE PROCESSUS, si : le serveur dev qui enregistre un curé pendant qu'une
 *     CLI datagen réécrit le même fichier visaient le même `<path>.tmp`. Là les
 *     écritures sont réellement concurrentes (ordonnancées par l'OS) : octets
 *     entrelacés dans le temporaire, puis chacun renomme — la cible peut recevoir
 *     un mélange, et le second rename peut lever ENOENT. Le `pid` supprime la
 *     collision.
 *   - La séquence, elle, est une défense en profondeur : si un refactor
 *     introduisait un `await` entre l'écriture et le rename, le cas intra-processus
 *     redeviendrait possible — le nom resterait unique.
 *
 * (Deux écritures concurrentes restent une mise à jour PERDUE pour l'une d'elles :
 * c'est le read-merge-write des stores, un sujet distinct — audit F7.)
 */
let tmpSeq = 0;

/**
 * Écriture ATOMIQUE d'un texte déjà formaté (tmp unique + rename) — le socle de
 * `writeJson`, exposé pour les écrivains qui ont déjà leur texte en main : copie
 * octet pour octet (`comics.json` recopié du manifeste en ligne, `promote
 * --apply` qui réécrit tout `data/generated/`), comparaison avant écriture
 * (`posts.json` et `buff-events.json`, texte issu de `formatJson`), format
 * propre (les `meta.json` de guides, prettier avec le `filepath` du fichier).
 * Même garantie : jamais de fichier tronqué sur Ctrl-C.
 */
export function writeTextAtomic(path: string, body: string): void {
  const tmp = `${path}.${process.pid}.${++tmpSeq}.tmp`;
  try {
    writeFileSync(tmp, body);
    renameSync(tmp, path);
  } catch (e) {
    // Un temporaire ne doit jamais survivre à un échec : il traînerait à côté du
    // curé, visible en `git status`, et sans le moindre indice sur son origine.
    rmSync(tmp, { force: true });
    throw e;
  }
}

export async function writeJson(path: string, data: unknown): Promise<void> {
  writeTextAtomic(path, await formatJson(data));
}
