/**
 * machine — quel poste sert cette page. `quick.outerpedia.local` bascule d'un PC
 * à l'autre (`Caddyfile.dev`), et quick committe dans le dépôt du poste où il
 * tourne : l'en-tête de la page dit lequel, d'après le SERVEUR.
 *
 * Le libellé vient de `QUICK_MACHINES` (`.env.local`) : `hôte:Libellé`, séparés
 * par des virgules, une entrée par poste. Une TABLE et pas un simple libellé :
 * `.env.local` peut être le même fichier sur les deux postes. Hôte absent de la
 * table, ou pas de table : le nom d'hôte brut.
 *
 * Il part dans un en-tête de CHAQUE réponse (`MACHINE_HEADER`) : la page le suit
 * sur les appels qu'elle fait déjà, sans sondage de plus.
 *
 * Et la page renvoie, avec chaque envoi, le nom d'hôte du poste qui l'a SERVIE
 * (`PAGE_HEADER`, posé dans le HTML par `stampPage`) : ouverte sur un poste, elle
 * n'écrit pas dans le dépôt de l'autre (`movedRefusal`, appliqué par `entry.ts`).
 */

/** L'en-tête que lit `sawMachine` (`ui/lib.js`) : du JSON encodé en URI (un en-tête est en latin-1). */
export const MACHINE_HEADER = 'x-quick-machine';

export interface Machine {
  /** Ce que la page affiche. */
  name: string;
  /** Le nom d'hôte, au survol. */
  host: string;
  /** Le rang dans la table, pour la couleur ; `null` hors de la table. */
  rank: number | null;
}

export function machineOf(host: string, raw: string | undefined): Machine {
  const known = (raw ?? '')
    .split(',')
    .map((entry) => entry.split(':').map((part) => part.trim()))
    .filter(([h, label]) => h && label);
  const rank = known.findIndex(([h]) => h.toLowerCase() === host.toLowerCase());
  return rank < 0 ? { name: host, host, rank: null } : { name: known[rank][1], host, rank };
}

export const machineHeader = (machine: Machine): string =>
  encodeURIComponent(JSON.stringify(machine));

/** L'en-tête d'un envoi de la page : l'hôte qui l'a servie, encodé en URI. */
export const PAGE_HEADER = 'x-quick-page';

const PAGE_MARKER = '<meta name="quick-host" content="" />';

/** Pose dans la page l'hôte qui la sert. Sans le marqueur, la garde serait muette : une erreur. */
export function stampPage(page: string, host: string): string {
  if (!page.includes(PAGE_MARKER)) throw new Error(`index.html n'a plus ${PAGE_MARKER}`);
  return page.replace(
    PAGE_MARKER,
    () => `<meta name="quick-host" content="${encodeURIComponent(host)}" />`,
  );
}

/**
 * Le refus d'un envoi fait par une page qu'un AUTRE poste a servie, `null` s'il
 * passe. L'hôte est comparé, pas le libellé : relancer quick, ou changer la
 * table, ne refuse rien. Toute méthode autre que GET, aperçus compris : une
 * liste d'exceptions laisserait un jour passer une route qui écrit.
 *
 * Sans l'indication : une page (elle porte un `Origin`) date d'avant cette garde,
 * son poste est inconnu, donc refusée ; sans `Origin`, c'est un script, qui vise
 * ce poste lui-même (la garde de `lan.ts` refuse les relayés), donc accepté.
 */
export function movedRefusal(
  req: { method?: string; page: string | undefined; origin: string | undefined },
  host: string,
  table: string | undefined,
): string | null {
  if (req.method === 'GET') return null;
  const end =
    'Rien n’a été enregistré. Ta saisie est encore à l’écran : copie-la si besoin, puis recharge la page.';
  const { name } = machineOf(host, table);
  if (!req.page)
    return req.origin
      ? `La page ne dit pas quel poste l’a ouverte (chargée avant une mise à jour de quick ?), et c’est ${name} qui répond. ${end}`
      : null;
  if (req.page === encodeURIComponent(host)) return null;
  let from = req.page;
  try {
    from = decodeURIComponent(req.page);
  } catch {
    /* illisible : montré tel quel */
  }
  return `Le poste a changé : page ouverte sur ${machineOf(from, table).name}, mais c’est ${name} qui répond. ${end}`;
}
