/**
 * Arguments de `pnpm assets:push`. À part de `assets-push.mjs`, qui s'exécute à
 * l'import, pour être testable.
 */

export const USAGE =
  'pnpm assets:push [--full] [--purge-only] [--prefix=<p>]… [--dry-run] [--allow-older] [--only=<famille>]   (détail en tête de scripts/assets-push.mjs)\n  Options écrites sans « -- » devant : pnpm assets:push --dry-run';

/**
 * Les familles que quick envoie seules (`--only=`). Aucune ne vient du jeu : la
 * version du staging ne dit rien d'elles.
 */
export const OWN_FAMILIES = ['images/patch-notes/', 'images/4-comics/'];

/**
 * Un argument inconnu est une ERREUR, jamais ignoré : le script envoie et purge
 * pour de vrai, et une option mal écrite partait comme un envoi ordinaire
 * (`--dry-run`, qui n'existait pas, le 23/12).
 *
 * @param {readonly string[]} argv arguments, sans node ni le script
 * @returns {{ full: boolean, purgeOnly: boolean, dryRun: boolean, allowOlder: boolean, only: string | null, prefixes: string[] } | { error: string }}
 */
export function parsePushArgs(argv) {
  const out = {
    full: false,
    purgeOnly: false,
    dryRun: false,
    allowOlder: false,
    only: /** @type {string | null} */ (null),
    prefixes: /** @type {string[]} */ ([]),
  };
  for (const arg of argv) {
    if (arg === '--full') out.full = true;
    else if (arg === '--purge-only') out.purgeOnly = true;
    else if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--allow-older') out.allowOlder = true;
    else if (arg.startsWith('--only=')) {
      out.only = arg.slice('--only='.length);
      if (!OWN_FAMILIES.includes(out.only))
        return { error: `--only= attend ${OWN_FAMILIES.join(' ou ')}` };
    } else if (arg.startsWith('--prefix=')) {
      const prefix = arg.slice('--prefix='.length);
      if (!prefix) return { error: '--prefix= attend un préfixe, ex. --prefix=images/download/' };
      out.prefixes.push(prefix);
    } else return { error: `argument inconnu : ${arg}` };
  }
  return out;
}
