/**
 * Arguments de `pnpm assets:push`. À part de `assets-push.mjs`, qui s'exécute à
 * l'import, pour être testable.
 */

export const USAGE =
  'pnpm assets:push [--full] [--purge-only] [--prefix=<p>]… [--dry-run] [--allow-older]   (détail en tête de scripts/assets-push.mjs)\n  Options écrites sans « -- » devant : pnpm assets:push --dry-run';

/**
 * Un argument inconnu est une ERREUR, jamais ignoré : le script envoie et purge
 * pour de vrai, et une option mal écrite partait comme un envoi ordinaire
 * (`--dry-run`, qui n'existait pas, le 23/12).
 *
 * @param {readonly string[]} argv arguments, sans node ni le script
 * @returns {{ full: boolean, purgeOnly: boolean, dryRun: boolean, allowOlder: boolean, prefixes: string[] } | { error: string }}
 */
export function parsePushArgs(argv) {
  const out = {
    full: false,
    purgeOnly: false,
    dryRun: false,
    allowOlder: false,
    prefixes: /** @type {string[]} */ ([]),
  };
  for (const arg of argv) {
    if (arg === '--full') out.full = true;
    else if (arg === '--purge-only') out.purgeOnly = true;
    else if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--allow-older') out.allowOlder = true;
    else if (arg.startsWith('--prefix=')) {
      const prefix = arg.slice('--prefix='.length);
      if (!prefix) return { error: '--prefix= attend un préfixe, ex. --prefix=images/download/' };
      out.prefixes.push(prefix);
    } else return { error: `argument inconnu : ${arg}` };
  }
  return out;
}
