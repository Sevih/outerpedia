/**
 * Bascule de 00:05 : la purge Cloudflare part APRÈS la réponse (R-293), une
 * fois l'invalidation de `revalidatePath` appliquée par Next au retour du
 * handler ; jamais pendant.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  afterTasks: [] as (() => Promise<void>)[],
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => {
    h.afterTasks.push(task);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: h.revalidatePath }));
vi.mock('@/lib/internal-auth', () => ({ refuseUnlessBearer: () => undefined }));
vi.mock('@/lib/cdn-html', () => ({ refreshCdnHtml: h.refresh }));

afterEach(() => {
  h.afterTasks.length = 0;
  h.refresh.mockReset();
  h.revalidatePath.mockReset();
  vi.restoreAllMocks();
});

describe('POST /api/revalidate', () => {
  it('invalide les pages, répond, puis seulement chauffe et purge', async () => {
    h.refresh.mockResolvedValue({ purged: true });
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { POST } = await import('./route');
    const res = await POST(
      new Request('http://outerpedia:3000/api/revalidate', { method: 'POST' }),
    );
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.revalidated).toContain('/[lang]');
    expect(body).not.toHaveProperty('cdnPurged');
    expect(h.revalidatePath).toHaveBeenCalledWith('/[lang]', 'page');
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.afterTasks).toHaveLength(1);
    await h.afterTasks[0]();
    expect(h.refresh).toHaveBeenCalledWith(['/', '/tierlist', '/tierlistpve', '/tierlistpvp']);
    expect(info).toHaveBeenCalledWith('[revalidate] HTML purgé chez Cloudflare.');
  });

  it('un échec de purge part aux journaux', async () => {
    h.refresh.mockResolvedValue({ purged: false, error: 'purge HTML en échec (HTTP 403).' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { POST } = await import('./route');
    await POST(new Request('http://outerpedia:3000/api/revalidate', { method: 'POST' }));
    await h.afterTasks[0]();
    expect(warn).toHaveBeenCalledWith('[revalidate] purge HTML en échec (HTTP 403).');
  });
});
