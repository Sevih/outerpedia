/**
 * Fichiers de Syncthing, jamais des assets : les copies en conflit
 * (`X.sync-conflict-<date>-<heure>-<appareil>.ext`, quand les deux PC ont écrit le
 * même fichier) et les réceptions en cours (`~syncthing~X.tmp` sous Windows,
 * `.syncthing.X.tmp` ailleurs). `.gamedata`, `.editorial` et `.assets-staging`
 * passent par lui : trois copies en conflit étaient parties sur R2 en octobre 2026.
 */

/** Les mêmes, en motifs `--exclude` de rclone (valables à toute profondeur). */
export const SYNCTHING_GLOBS = ['*.sync-conflict-*', '~syncthing~*.tmp', '.syncthing.*.tmp'];

/** @param {string} path nom de fichier, ou chemin à séparateurs `/` */
export function isSyncthingFile(path) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return (
    /\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]+(\.|$)/.test(name) ||
    /^(~syncthing~|\.syncthing\.).*\.tmp$/.test(name)
  );
}
