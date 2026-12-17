/**
 * Quick de BANC (`QUICK_BENCH=1`) : un quick lancé depuis le worktree d'un
 * chantier, sur son port, pour essayer ou saisir sans toucher à celui de sevih.
 * Rien de ce qui part en PRODUCTION n'y a sa place :
 * - « Pousser » (`/api/push`) : rien ne part d'un worktree de chantier, c'est
 *   la coordination qui fusionne et pousse ;
 * - « commit des données » (`/api/patch/commit`, `pnpm commit --no-push`) :
 *   bump de version, images envoyées sur R2 et `git add -A` de tout l'arbre,
 *   faits pour `main` et pas pour une série ;
 * - les publications DIRECTES sur R2, qui n'attendent pas « Pousser » (R-034) :
 *   coupons (la liste vit sur R2), bannières et événements (publiés à
 *   l'enregistrement), BD (originaux et staging poussés au dépôt) ;
 * - l'envoi et la modification d'un message Discord ;
 * - l'ouverture du mail du rapport mensuel dans la vraie messagerie.
 * Les lectures chez Cloudflare (`BENCH_BLOCKED_READS`) y sont refusées aussi : des
 * GET, mais des appels réels, sous le vrai jeton (R-174).
 * La garde ne suppose rien des clés : quick lit le `.env.local` du dossier d'où
 * il est lancé (`loadEnvLocal`). Un worktree de chantier n'en a pas, mais un
 * banc lancé depuis le dépôt principal lit le sien, vraies clés comprises (R2,
 * Discord, DeepL : c'est le cas du portable) ; seule une variable posée vide à
 * la ligne de commande (`R2_BUCKET=`) l'en prive (R-036). Le serveur refuse (la
 * vraie garde) ;
 * la page éteint « Pousser » et « commit des données », les autres refus
 * s'affichent au journal. Les enregistrements ordinaires (guides, fiches…)
 * committent leurs seuls fichiers sur la série et restent permis, comme la
 * promotion (voulue, R-035). Sans la variable, rien ne change (le quick de
 * sevih, 4747).
 */

/** Ce que la garde lit de l'environnement. */
type BenchEnv = Readonly<Record<string, string | undefined>>;

const PREFIX = 'quick de banc (QUICK_BENCH=1)';
const FROM_MAIN = 'à faire depuis le quick du dépôt principal';

export const BENCH_MESSAGE = `${PREFIX} : ni « Pousser » ni « commit des données » ici — la coordination fusionne la série, pousse et committe les données depuis le dépôt principal`;

/** Les routes POST refusées sur un banc, et pourquoi. */
export const BENCH_BLOCKED: Readonly<Record<string, string>> = {
  '/api/push': BENCH_MESSAGE,
  '/api/patch/commit': BENCH_MESSAGE,
  '/api/coupons': `${PREFIX} : les coupons s’enregistrent sur R2, en production — ${FROM_MAIN}`,
  '/api/banners': `${PREFIX} : les bannières se publient sur R2 à l’enregistrement, en production — ${FROM_MAIN}`,
  '/api/events': `${PREFIX} : les événements se publient sur R2 à l’enregistrement, en production — ${FROM_MAIN}`,
  '/api/comics': `${PREFIX} : le dépôt de BD pousse sur R2, en production — ${FROM_MAIN}`,
  '/api/discord/send': `${PREFIX} : rien ne part sur Discord d’ici — ${FROM_MAIN}`,
  '/api/discord/edit': `${PREFIX} : rien ne part sur Discord d’ici — ${FROM_MAIN}`,
  '/api/monthly-report/mail': `${PREFIX} : la messagerie ne s’ouvre pas d’ici — ${FROM_MAIN}`,
};

/** Les GET refusés de même : ils appellent un service réel. */
export const BENCH_BLOCKED_READS: Readonly<Record<string, string>> = {
  '/api/monthly-report/traffic': `${PREFIX} : pas de lecture réelle chez Cloudflare d’ici — ${FROM_MAIN}`,
  '/api/web-vitals': `${PREFIX} : pas de lecture réelle chez Cloudflare d’ici — ${FROM_MAIN}`,
};

/** Le quick tourne-t-il en banc ? `1` seulement : une valeur vide ou `0` ne l'active pas. */
export const isBench = (env: BenchEnv = process.env): boolean => env.QUICK_BENCH?.trim() === '1';

/** Le refus d'une requête sur un banc, `null` si elle passe. */
export function benchRefusal(
  method: string | undefined,
  pathname: string,
  env: BenchEnv = process.env,
): string | null {
  const blocked = method === 'POST' ? BENCH_BLOCKED : method === 'GET' ? BENCH_BLOCKED_READS : null;
  if (!isBench(env) || !blocked) return null;
  const path = pathname.replace(/\/+$/, '');
  return Object.hasOwn(blocked, path) ? blocked[path] : null;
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
