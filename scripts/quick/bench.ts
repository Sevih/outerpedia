/**
 * Quick de BANC (`QUICK_BENCH=1`) : un quick lancé depuis le worktree d'un
 * chantier, sur son port, pour essayer ou saisir sans toucher à celui de sevih.
 * Deux gestes n'y ont pas leur place :
 * - « Pousser » (`/api/push`) : rien ne part d'un worktree de chantier, c'est
 *   la coordination qui fusionne et pousse ;
 * - « commit des données » (`/api/patch/commit`, `pnpm commit --no-push`) :
 *   bump de version, images envoyées sur R2 et `git add -A` de tout l'arbre,
 *   faits pour `main` et pas pour une série.
 * Le serveur les refuse (la vraie garde), la page éteint leurs boutons avec ce
 * message. Les enregistrements ordinaires (guides, fiches…) committent leurs
 * seuls fichiers sur la série : eux restent permis. Sans la variable, rien ne
 * change (le quick de sevih, 4747).
 */

/** Ce que la garde lit de l'environnement. */
type BenchEnv = Readonly<Record<string, string | undefined>>;

/** Les routes refusées sur un banc. */
export const BENCH_BLOCKED: readonly string[] = ['/api/push', '/api/patch/commit'];

export const BENCH_MESSAGE =
  'quick de banc (QUICK_BENCH=1) : ni « Pousser » ni « commit des données » ici — la coordination fusionne la série, pousse et committe les données depuis le dépôt principal';

/** Le quick tourne-t-il en banc ? `1` seulement : une valeur vide ou `0` ne l'active pas. */
export const isBench = (env: BenchEnv = process.env): boolean => env.QUICK_BENCH?.trim() === '1';

/** Le refus d'une requête sur un banc, `null` si elle passe. */
export function benchRefusal(
  method: string | undefined,
  pathname: string,
  env: BenchEnv = process.env,
): string | null {
  if (!isBench(env) || method !== 'POST') return null;
  const path = pathname.replace(/\/+$/, '');
  return BENCH_BLOCKED.includes(path) ? BENCH_MESSAGE : null;
}

/**
 * Une réponse qui porte l'état de git (`patch/state`, le tableau de bord) : son
 * `git` prend `bench` lui aussi — chaque lecture repose « Pousser » par `gitBar`,
 * une seule sans `bench` le rallumerait sur un banc.
 */
export function withBench<T extends { git?: object | null }>(
  out: T,
  env: BenchEnv = process.env,
): T & { bench: boolean } {
  const bench = isBench(env);
  return { ...out, ...(out.git ? { git: { ...out.git, bench } } : {}), bench };
}
