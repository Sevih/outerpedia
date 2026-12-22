import mysql from 'mysql2/promise';

/**
 * Accès MySQL (porté tel quel) — UNIQUEMENT pour les fonctionnalités de partage
 * (tier-list, plus tard équipes). Tout le reste du site est statique/fichiers.
 *
 * La config vient de l'environnement (`DB_*`, câblés dans le compose du VPS —
 * repo sevih-tool). Sans elle (dev local), `getDbConnection()` rend `null` et
 * chaque fonctionnalité DOIT dégrader proprement (le partage tier-list retombe
 * sur le lien long autoporté).
 */
function dbConfig(): mysql.ConnectionOptions | null {
  const { DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, DB_PORT } = process.env;
  if (!DB_HOST || !DB_USER || !DB_NAME) return null;
  return {
    host: DB_HOST,
    port: DB_PORT ? Number(DB_PORT) : 3306,
    user: DB_USER,
    password: DB_PASSWORD ?? '',
    database: DB_NAME,
    connectTimeout: 10_000,
    // MySQL 8.4 (`caching_sha2_password`) sans TLS : à la première connexion
    // après son redémarrage, le client lui demande sa clé publique. mysql2 le
    // refuse par défaut depuis la 3.27 (la clé pourrait être substituée en
    // chemin) : tous les partages tomberaient. Accepté ici, comme avant : la
    // base n'est joignable que par le réseau Docker interne `back`.
    allowPublicKeyRetrieval: true,
  };
}

/** Ce que les routes de partage utilisent d'une connexion. */
export type DbConnection = Pick<mysql.Connection, 'execute' | 'query' | 'end'>;

/** Délai d'une requête (ou de la fermeture) avant d'abandonner la connexion. */
export const SQL_TIMEOUT_MS = 5_000;

/** Connexions ouvertes à la fois au plus : MySQL en accepte 50 (compose du VPS). */
export const MAX_OPEN = 20;
let open = 0;

/**
 * Connexion dont chaque requête a un délai : passé `SQL_TIMEOUT_MS`, la socket
 * est coupée et la requête rejetée. Le délai est ici, pas dans l'option
 * `timeout` de mysql2 : après elle, `end()` attendrait encore la file bloquée.
 */
function bounded(raw: mysql.Connection): DbConnection {
  // Socket coupée par un délai dépassé : plus rien à attendre d'elle.
  let dead = false;
  const within = <T>(start: () => Promise<T>): Promise<T> => {
    if (dead) return Promise.reject(new Error('MySQL : connexion déjà coupée'));
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        dead = true;
        raw.destroy();
        reject(new Error(`MySQL : pas de réponse en ${SQL_TIMEOUT_MS} ms`));
      }, SQL_TIMEOUT_MS);
    });
    return Promise.race([start(), late]).finally(() => clearTimeout(timer));
  };
  let closed = false;
  return {
    execute: ((...args: Parameters<mysql.Connection['execute']>) =>
      within(() => raw.execute(...args))) as mysql.Connection['execute'],
    query: ((...args: Parameters<mysql.Connection['query']>) =>
      within(() => raw.query(...args))) as mysql.Connection['query'],
    end: async () => {
      if (closed) return;
      closed = true;
      try {
        if (!dead) await within(() => raw.end());
      } finally {
        open -= 1;
      }
    },
  };
}

/**
 * Connexion ÉPHÉMÈRE, une par requête, ou `null` si l'env n'est pas configuré
 * ou si MySQL ne répond pas (panne, connexions épuisées) : l'échec part au
 * journal, l'appelant dégrade comme sans stockage au lieu de rendre une 500.
 * L'appelant DOIT la fermer (`await conn.end()`). `null` aussi au-delà de
 * `MAX_OPEN` connexions ouvertes : une rafale n'épuise pas MySQL.
 *
 * Une connexion par requête plutôt qu'un pool : un pool face à un MySQL dont
 * les TCP inactifs sont coupés distribue des sockets morts (requête qui pend
 * puis 500 — déjà vécu). Le volume du partage est faible, les ~quelques ms de
 * connexion (réseau Docker interne) sont indolores.
 */
export async function getDbConnection(): Promise<DbConnection | null> {
  const cfg = dbConfig();
  if (!cfg) return null;
  if (open >= MAX_OPEN) {
    console.error(`[db] ${MAX_OPEN} connexions déjà ouvertes, requête refusée`);
    return null;
  }
  open += 1;
  try {
    return bounded(await mysql.createConnection(cfg));
  } catch (err) {
    open -= 1;
    console.error('[db] connexion MySQL en échec', err);
    return null;
  }
}
