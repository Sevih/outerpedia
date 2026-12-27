/** Types pour les modules datagen, dont le tsconfig ne lit pas le JS. */
export function isSyncthingFile(path: string): boolean;
export function isSyncthingTemp(path: string): boolean;
export const SYNCTHING_GLOBS: string[];
