/**
 * lan — qui a le droit de parler à quick quand il s'ouvre à l'autre PC.
 *
 * quick n'écoutait que sur la boucle locale. Avec `DEV_PEERS` dans
 * `.env.local` (les adresses du fixe et du portable, cf. scripts/dev-caddy.mjs)
 * il écoute sur le réseau, pour que le Caddy de l'autre poste le relaie sous
 * `https://quick.outerpedia.local`. Or chaque geste committe, « Pousser »
 * pousse `main`, et l'onglet Discord poste avec le jeton du bot : des gardes
 * pures, testées, que `gate.ts` applique à chaque requête.
 *
 *   - l'ADRESSE qui se connecte : la boucle locale ou un poste déclaré, rien
 *     d'autre du réseau ;
 *   - l'ORIGINE d'une requête qui écrit : une page d'un autre site ouverte dans
 *     le navigateur peut viser `localhost:4747` sans rien lire de la réponse —
 *     l'effet, lui, aurait lieu. Le navigateur signe ces requêtes d'un en-tête
 *     `Origin` ; on refuse celles qui ne viennent pas de la page de quick ;
 *   - le NOM demandé et le site d'où part une LECTURE (`isAllowedHost`,
 *     `isOwnFetch`) : lire suffit à sortir des données ou à dépenser un quota.
 *
 * RELAYÉE par Caddy, une requête arrive toujours de la boucle locale (ou de
 * l'autre poste) : l'adresse de la connexion est celle de Caddy, pas celle de
 * qui demande. Caddy la donne dans `X-Forwarded-For` — il écarte celle qu'un
 * client aurait posée lui-même : les mêmes adresses y sont exigées, et une
 * écriture relayée doit porter son `Origin` (le navigateur le pose toujours).
 * `Caddyfile.dev` ne relaie déjà que ce poste ; ceci tient si sa config change.
 */

/** Le nom sous lequel Caddy sert quick, sur les deux postes (Caddyfile.dev). */
export const QUICK_HOST = 'quick.outerpedia.local';

/** `DEV_PEERS` : adresses séparées par des virgules ou des espaces. */
export function parsePeers(raw: string | undefined): string[] {
  return (raw ?? '').split(/[\s,]+/).filter(Boolean);
}

/** Node rend une IPv4 reçue sur une socket double pile sous la forme `::ffff:a.b.c.d`. */
const bare = (address: string) => address.replace(/^::ffff:/, '');

export function isAllowedRemote(address: string | undefined, peers: string[]): boolean {
  if (!address) return false;
  const a = bare(address);
  return a === '127.0.0.1' || a === '::1' || peers.includes(a);
}

/**
 * Les adresses que `X-Forwarded-For` déclare, `null` si la requête n'est pas
 * relayée. Un en-tête présent mais vide compte comme relayé, par personne.
 */
export function forwardedFor(value: string | undefined): string[] | null {
  if (value === undefined) return null;
  return value
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
}

/** Une requête relayée : TOUTES les adresses déclarées ont le droit de parler à quick. */
export function isAllowedRelay(chain: string[] | null, peers: string[]): boolean {
  return chain === null || (chain.length > 0 && chain.every((a) => isAllowedRemote(a, peers)));
}

/**
 * Une écriture DIRECTE sans `Origin` n'est pas celle d'une page (curl, le
 * lanceur) : la garde d'adresse suffit. Relayée, elle en porte un. Et un
 * `Origin` présent est toujours celui de la page de quick elle-même.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  port: number,
  relayed = false,
): boolean {
  if (!origin) return !relayed;
  return [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `https://${QUICK_HOST}`].includes(
    origin,
  );
}

/**
 * Le nom demandé (`Host`) : un site étranger peut faire pointer SON nom sur
 * 127.0.0.1 (« DNS rebinding ») et lire alors les réponses comme les siennes ;
 * le navigateur envoie ce nom-là. Seuls passent ceux de quick, et les postes
 * déclarés par leur adresse (une adresse ne se détourne pas).
 */
export function isAllowedHost(host: string | undefined, port: number, peers: string[]): boolean {
  if (!host) return false;
  const name = host.toLowerCase();
  if (name === QUICK_HOST || name === `${QUICK_HOST}:443`) return true;
  return ['localhost', '127.0.0.1', '[::1]', ...peers].some((h) => name === `${h}:${port}`);
}

/**
 * `Sec-Fetch-Site`, posé par le navigateur : une page d'ailleurs qui vise une
 * route `/api/` n'en lit pas la réponse, mais l'effet a lieu — une recherche
 * YouTube coûte 100 unités de quota. `none` est une adresse tapée ; absent,
 * ce n'est pas un navigateur. `same-site` est refusé : `localhost:3000` et
 * `outerpedia.local` en sont, et n'ont rien à demander à quick.
 */
export function isOwnFetch(site: string | undefined): boolean {
  return site === undefined || site === 'same-origin' || site === 'none';
}
