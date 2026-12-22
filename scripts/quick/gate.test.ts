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
