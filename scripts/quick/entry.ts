/**
 * entry — l'entrée de chaque requête, avant les routes de `server.ts` : la garde
 * (`gate.ts`), le poste qui répond et le refus d'une page servie par l'autre
 * (`machine.ts`), les refus d'un banc (`bench.ts`), puis la route, dont un rejet
 * devient un 500.
 *
 * L'ORDRE compte : l'en-tête du poste vient APRÈS la garde — un refus ne dit pas
 * le nom de la machine à qui n'a pas le droit de parler à quick.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { benchRefusal } from './bench';
import { gate, type GateConfig } from './gate';
import {
  MACHINE_HEADER,
  PAGE_HEADER,
  machineHeader,
  machineOf,
  movedRefusal,
  stampPage,
} from './machine';

export const json = (res: ServerResponse, data: unknown, status = 200): void => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

/**
 * La page, avec l'hôte qui la sert. `no-store` : sortie du cache, elle porterait
 * l'indication du poste d'avant.
 */
export const sendPage = (res: ServerResponse, page: string, host: string): void => {
  const html = stampPage(page, host);
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
};

export interface EntryConfig extends GateConfig {
  /** Le nom d'hôte de ce poste, et la table des libellés (`QUICK_MACHINES`). */
  host: string;
  machines: string | undefined;
  route: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<void>;
}

export function entry({ host, machines, route, ...config }: EntryConfig) {
  const machine = machineHeader(machineOf(host, machines));
  return (req: IncomingMessage, res: ServerResponse): void => {
    const gated = gate(
      { method: req.method, url: req.url, headers: req.headers, remote: req.socket.remoteAddress },
      config,
    );
    if (!('url' in gated)) {
      json(res, { ok: false, error: gated.message, log: [gated.message] }, gated.status);
      return;
    }
    res.setHeader(MACHINE_HEADER, machine);
    // Avant toute route : une page servie par l'autre poste n'écrit pas ici.
    const page = req.headers[PAGE_HEADER];
    const moved = movedRefusal(
      { method: req.method, page: page?.toString(), origin: req.headers.origin },
      host,
      machines,
    );
    if (moved) {
      json(res, { ok: false, error: moved, log: [moved] }, 409);
      return;
    }
    // Quick de banc : « Pousser » et « commit des données » refusés avant toute route.
    const refusal = benchRefusal(req.method, gated.url.pathname);
    if (refusal) {
      json(res, { ok: false, error: refusal, log: [refusal] }, 403);
      return;
    }
    route(req, res, gated.url).catch((e: unknown) => {
      // En-têtes déjà partis : un second `writeHead` lèverait ici, hors de tout
      // `catch`, et arrêterait quick. On coupe cette réponse-là.
      if (res.headersSent) res.destroy();
      else json(res, { ok: false, log: [String(e)] }, 500);
    });
  };
}
