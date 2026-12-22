/**
 * gate — ce que quick décide d'une requête AVANT toute route : la refuser, ou
 * la laisser passer avec son URL déjà lue.
 *
 * Pure : le serveur donne ce que la requête porte, la garde rend le refus à
 * écrire. Elle ne lève JAMAIS : elle est appelée hors de toute promesse, une
 * exception y arrêterait quick.
 */
import {
  forwardedFor,
  isAllowedHost,
  isAllowedOrigin,
  isAllowedRelay,
  isAllowedRemote,
  isOwnFetch,
} from './lan';

/** Ce que la garde lit d'une requête (`IncomingMessage` le porte). */
export interface GateRequest {
  method?: string;
  url?: string;
  headers: Readonly<Record<string, string | string[] | undefined>>;
  /** L'adresse au bout de la connexion (`socket.remoteAddress`). */
  remote: string | undefined;
}

export interface GateConfig {
  port: number;
  /** Les postes déclarés (`DEV_PEERS`). */
  peers: string[];
}

export type GateResult = { url: URL } | { status: number; message: string };

/** Un en-tête, ses répétitions jointes ; `undefined` s'il manque. */
const header = (req: GateRequest, name: string): string | undefined => {
  const value = req.headers[name];
  return Array.isArray(value) ? value.join(', ') : value;
};

/** L'URL d'une requête, `null` si elle n'en est pas une (`GET //` : `ERR_INVALID_URL`). */
function requestUrl(raw: string | undefined, port: number): URL | null {
  try {
    return new URL(raw ?? '/', `http://localhost:${port}`);
  } catch {
    return null;
  }
}

export function gate(req: GateRequest, config: GateConfig): GateResult {
  const chain = forwardedFor(header(req, 'x-forwarded-for'));
  if (!isAllowedRemote(req.remote, config.peers) || !isAllowedRelay(chain, config.peers))
    return {
      status: 403,
      message: 'adresse refusée : quick ne répond qu’aux postes de DEV_PEERS',
    };
  if (!isAllowedHost(header(req, 'host'), config.port, config.peers))
    return { status: 403, message: 'nom refusé : quick ne répond que sous ses propres adresses' };
  if (req.method !== 'GET' && !isAllowedOrigin(header(req, 'origin'), config.port, chain !== null))
    return {
      status: 403,
      message: 'origine refusée : cette requête ne vient pas de la page de quick',
    };
  const url = requestUrl(req.url, config.port);
  if (!url) return { status: 400, message: 'adresse de requête illisible' };
  if (url.pathname.startsWith('/api/') && !isOwnFetch(header(req, 'sec-fetch-site')))
    return {
      status: 403,
      message: 'origine refusée : cette lecture ne vient pas de la page de quick',
    };
  return { url };
}
