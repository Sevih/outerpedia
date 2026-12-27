/**
 * La publication runtime sans R2 : l'écriture et la purge sont simulées. Elle ne
 * jette jamais, et ne purge que ce qui est vraiment parti.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { putR2Object, purgeEdge } = vi.hoisted(() => ({ putR2Object: vi.fn(), purgeEdge: vi.fn() }));
vi.mock('@/lib/r2', () => ({ putR2Object, purgeEdge, RUNTIME_CACHE_CONTROL: 's-maxage=600' }));

import { publishBanners, publishEvents } from './runtime-publish';

beforeEach(() => {
  putR2Object.mockReset().mockResolvedValue({ etag: '"v2"' });
  purgeEdge.mockReset().mockResolvedValue({ purged: true });
});

describe('publication runtime', () => {
  it('envoie le fichier curé sous `data/`, contre la version lue, puis purge cette seule clé', async () => {
    expect(await publishBanners('"v1"')).toEqual({ ok: true, purged: true });
    expect(putR2Object).toHaveBeenCalledWith(
      'data/banner.json',
      readFileSync('data/curated/banner.json', 'utf8'),
      {
        ifMatch: '"v1"',
        contentType: 'application/json; charset=utf-8',
        cacheControl: 's-maxage=600',
      },
    );
    expect(purgeEdge.mock.calls).toEqual([['data/banner.json']]);
  });

  it('R2 a changé entre-temps, ou l’envoi échoue : pas de purge, et la raison', async () => {
    putR2Object.mockResolvedValueOnce('conflict');
    expect((await publishEvents('"v1"')).error).toContain('l’autre PC vient de publier');
    putR2Object.mockRejectedValueOnce(new Error('R2_* absents de l’environnement'));
    expect(await publishEvents('"v1"')).toEqual({
      ok: false,
      purged: false,
      error: 'R2_* absents de l’environnement',
    });
    expect(purgeEdge).not.toHaveBeenCalled();
  });
});
