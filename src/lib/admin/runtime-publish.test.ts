/**
 * La publication runtime sans R2 : `rclone` et la purge sont simulés. Elle ne
 * jette jamais, et ne purge que ce qui est vraiment parti.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { runCommand, purgeEdge } = vi.hoisted(() => ({ runCommand: vi.fn(), purgeEdge: vi.fn() }));
vi.mock('./run-command', () => ({ runCommand }));
vi.mock('@/lib/r2', () => ({ purgeEdge, RUNTIME_CACHE_CONTROL: 's-maxage=600' }));

import { publishBanners, publishEvents } from './runtime-publish';

const KEYS = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];

beforeEach(() => {
  for (const k of KEYS) vi.stubEnv(k, `banc-${k}`);
  runCommand.mockReset().mockResolvedValue({ ok: true, code: 0, stdout: '', stderr: '' });
  purgeEdge.mockReset().mockResolvedValue({ purged: true });
});
afterEach(() => vi.unstubAllEnvs());

describe('publication runtime', () => {
  it('envoie le fichier curé sous `data/`, puis purge cette seule clé', async () => {
    expect(await publishBanners()).toEqual({ ok: true, purged: true });
    const [cmd, args, opts] = runCommand.mock.calls[0];
    expect(cmd).toBe('rclone');
    expect(args[0]).toBe('copyto');
    expect(args[1].replaceAll('\\', '/')).toMatch(/\/data\/curated\/banner\.json$/);
    expect(args[2]).toBe(':s3:banc-R2_BUCKET/data/banner.json');
    expect(args).toContain('Cache-Control: s-maxage=600');
    // Le secret passe par l'environnement, jamais par la ligne de commande.
    expect(args.join(' ')).not.toContain('SECRET');
    expect(opts.env.RCLONE_S3_SECRET_ACCESS_KEY).toBe('banc-R2_SECRET_ACCESS_KEY');
    expect(opts.timeoutMs).toBeGreaterThan(0);
    expect(purgeEdge.mock.calls).toEqual([['data/banner.json']]);
  });

  it('sans clés R2 : rien ne part, et c’est dit', async () => {
    vi.stubEnv('R2_BUCKET', '');
    const res = await publishEvents();
    expect(res).toMatchObject({ ok: false, purged: false });
    expect(res.error).toContain('R2_* absents');
    expect(runCommand).not.toHaveBeenCalled();
  });

  it('un envoi raté ne purge pas, et rend la raison', async () => {
    runCommand.mockResolvedValueOnce({ ok: false, code: 1, stdout: '', stderr: ' 403 \n' });
    expect((await publishEvents()).error).toBe('rclone a échoué : 403');
    runCommand.mockResolvedValueOnce({ ok: false, error: 'spawn rclone ENOENT' });
    expect((await publishEvents()).error).toContain('rclone introuvable');
    expect(purgeEdge).not.toHaveBeenCalled();
  });
});
