/**
 * POST d'un coupon : la réponse au bot n'attend pas la chauffe ni la purge
 * Cloudflare de l'accueil (R-289), passées en `after()`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  afterTasks: [] as (() => Promise<void>)[],
  refresh: vi.fn(),
}));

vi.mock('next/server', async (orig) => ({
  ...(await orig<typeof import('next/server')>()),
  after: (task: () => Promise<void>) => {
    h.afterTasks.push(task);
  },
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock('@/lib/internal-auth', () => ({ refuseUnlessBearer: () => undefined }));
vi.mock('@/lib/cdn-html', () => ({ refreshCdnHtml: h.refresh }));
vi.mock('@/lib/data/live-coupons', () => ({
  applyLiveCouponOp: async () => ({ ok: true, purged: true, edgeFresh: true }),
  readLiveCoupons: async () => ({ list: [] }),
}));

afterEach(() => {
  h.afterTasks.length = 0;
  h.refresh.mockReset();
});

describe('POST /api/internal/coupons', () => {
  it('répond au bot sans attendre la purge HTML, lancée après la réponse', async () => {
    // Une purge qui ne finirait jamais ne retient pas la réponse.
    h.refresh.mockReturnValue(new Promise(() => {}));
    const { POST } = await import('./route');
    const res = await POST(
      new Request('http://internal/api/internal/coupons', {
        method: 'POST',
        body: JSON.stringify({ action: 'remove', code: 'OLDCODE' }),
      }),
    );
    expect(await res.json()).toEqual({ ok: true, purged: true });
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.afterTasks).toHaveLength(1);
    void h.afterTasks[0]();
    expect(h.refresh).toHaveBeenCalledWith(['/']);
  });
});
