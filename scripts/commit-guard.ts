/**
 * Les refus de `pnpm commit` avant tout envoi, à part du script (qui s'exécute à
 * l'import) pour être testables : la branche, et le retard sur origin.
 */

/** Pourquoi cette branche ne se publie pas, ou `null`. Le site ne se déploie que depuis `main`. */
export function branchRefusal(branch: string, anyBranch: boolean): string | null {
  if (branch === 'main' || anyBranch) return null;
  return (
    `la branche est « ${branch} », pas main — rien n'a été publié.\n` +
    '  Les images partiraient en ligne sans que le site suive (il ne se déploie que depuis main).\n' +
    '  Voulu quand même : --any-branch'
  );
}

/**
 * Ce que vaut un `git fetch origin <branche>` : `ok`, `absent` (la branche n'existe
 * pas encore là-bas, rien à comparer), `unreachable` (on ne sait PAS si ce poste est
 * en retard : ne rien envoyer).
 */
export function fetchVerdict(ok: boolean, stderr: string): 'ok' | 'absent' | 'unreachable' {
  if (ok) return 'ok';
  return /couldn't find remote ref/i.test(stderr) ? 'absent' : 'unreachable';
}
