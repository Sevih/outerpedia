import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gate, type GateRequest } from './gate';

const config = { port: 4747, peers: ['192.168.1.54'] };

/** Une requête de la page de quick, ouverte sur ce poste ; `over` en change une part. */
const request = (over: Partial<GateRequest> = {}): GateRequest => ({
  method: 'GET',
  url: '/',
  remote: '127.0.0.1',
  ...over,
  headers: { host: 'localhost:4747', ...over.headers },
});
const status = (over: Partial<GateRequest> = {}) => {
  const out = gate(request(over), config);
  return 'url' in out ? 200 : out.status;
};

describe('gate — une requête mal formée', () => {
  it('rend 400 au lieu de lever : `GET //` arrêtait quick', () => {
    for (const url of ['//', '///', 'http://', '//[']) expect(status({ url }), url).toBe(400);
  });

  it('rend l’URL lue d’une requête ordinaire', () => {
    const out = gate(request({ url: '/api/youtube?q=Aer%20kit' }), config);
    expect('url' in out && [out.url.pathname, out.url.searchParams.get('q')]).toEqual([
      '/api/youtube',
      'Aer kit',
    ]);
    expect(status({ url: undefined })).toBe(200);
  });

  it('refuse d’abord l’adresse et l’origine étrangères', () => {
    expect(status({ remote: '192.168.1.99', url: '//' })).toBe(403);
    expect(status({ method: 'POST', headers: { origin: 'https://ailleurs.test' } })).toBe(403);
  });
});

describe('gate — une requête relayée par Caddy', () => {
  const page = { host: 'quick.outerpedia.local', origin: 'https://quick.outerpedia.local' };

  it('laisse passer la page de quick, de ce poste ou de l’autre', () => {
    for (const from of ['127.0.0.1', '::1', '192.168.1.54']) {
      const headers = { ...page, 'x-forwarded-for': from };
      expect(status({ headers }), from).toBe(200);
      expect(status({ method: 'POST', headers }), from).toBe(200);
      // Le Caddy de l'autre poste relaie en direct vers ce quick.
      expect(status({ method: 'POST', headers, remote: '192.168.1.54' }), from).toBe(200);
    }
  });

  it('refuse un autre appareil du réseau, même avec le bon Origin', () => {
    for (const from of ['192.168.1.99', '127.0.0.1, 192.168.1.99', '192.168.1.99, 127.0.0.1', '']) {
      const headers = { ...page, 'x-forwarded-for': from };
      expect(status({ headers }), from).toBe(403);
      expect(status({ method: 'POST', headers }), from).toBe(403);
    }
  });

  it('refuse une écriture relayée sans Origin ; en direct, curl passe encore', () => {
    const headers = { host: page.host, 'x-forwarded-for': '127.0.0.1' };
    expect(status({ method: 'POST', headers })).toBe(403);
    expect(status({ method: 'POST' })).toBe(200);
  });
});

describe('gate — une lecture venue d’ailleurs', () => {
  it('refuse un nom étranger qui pointe sur ce poste (rebinding)', () => {
    for (const host of ['mal.test', 'mal.test:4747', 'localhost:3000', 'localhost', undefined])
      expect(status({ url: '/api/state', headers: { host } }), String(host)).toBe(403);
    for (const host of [
      'localhost:4747',
      '127.0.0.1:4747',
      '[::1]:4747',
      'quick.outerpedia.local',
      '192.168.1.54:4747',
    ])
      expect(status({ url: '/api/state', headers: { host } }), host).toBe(200);
  });

  it('refuse une route `/api/` demandée par la page d’un autre site', () => {
    const from = (site: string, url: string) =>
      status({ url, headers: { 'sec-fetch-site': site } });
    expect(from('cross-site', '/api/youtube?q=a')).toBe(403);
    expect(from('same-site', '/api/youtube?q=a')).toBe(403);
    expect(from('same-origin', '/api/youtube?q=a')).toBe(200);
    expect(from('none', '/api/state')).toBe(200);
    // Un lien vers la page elle-même s'ouvre toujours.
    expect(from('cross-site', '/')).toBe(200);
  });
});

describe('Caddyfile.dev — quick n’est relayé que pour ce poste', () => {
  it('refuse les autres adresses avant le relais', () => {
    const file = readFileSync(resolve(import.meta.dirname, '../../Caddyfile.dev'), 'utf8');
    const block = file.slice(file.indexOf('\nquick.outerpedia.local {'));
    expect(block).toMatch(/@ailleurs not remote_ip 127\.0\.0\.0\/8 ::1\n\s*respond @ailleurs 403/);
  });
});
