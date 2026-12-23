import { describe, expect, it, vi } from 'vitest';
import { fetchRetry, isRetryableStatus, PATIENT_RETRY } from './fetch-retry';

const ok = (status = 200) => new Response('{}', { status });
const netErr = () =>
  Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } });
const noSleep: (ms: number) => Promise<void> = async () => {};

describe('fetchRetry', () => {
  it('rend la réponse du premier essai réussi, sans attendre', async () => {
    const fetchImpl = vi.fn(async () => ok());
    const sleep = vi.fn(noSleep);
    const res = await fetchRetry('u', {}, { fetchImpl, sleep });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('réessaie après un délai de connexion dépassé, puis réussit', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(netErr())
      .mockResolvedValueOnce(ok());
    const onRetry = vi.fn();
    const res = await fetchRetry('u', {}, { fetchImpl, sleep: noSleep, onRetry });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith({
      attempt: 1,
      reason: 'UND_ERR_CONNECT_TIMEOUT',
      url: 'u',
    });
  });

  it('réessaie sur 503 et 429, pas sur 400 ni 404', async () => {
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
    const fetch400 = vi.fn(async () => ok(400));
    expect((await fetchRetry('u', {}, { fetchImpl: fetch400, sleep: noSleep })).status).toBe(400);
    expect(fetch400).toHaveBeenCalledTimes(1);
    const fetch503 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok(503))
      .mockResolvedValueOnce(ok());
    expect((await fetchRetry('u', {}, { fetchImpl: fetch503, sleep: noSleep })).status).toBe(200);
  });

  it('jette la dernière erreur réseau après le dernier essai', async () => {
    const fetchImpl = vi.fn(async () => {
      throw netErr();
    });
    const sleep = vi.fn(noSleep);
    await expect(fetchRetry('u', {}, { fetchImpl, sleep, attempts: 3 })).rejects.toThrow(
      'fetch failed',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([2_000, 5_000]);
  });

  it('réglage patient : réussit au cinquième essai, après 110 s d’attente', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(ok());
    for (let i = 0; i < 4; i++) fetchImpl.mockRejectedValueOnce(netErr());
    const sleep = vi.fn(noSleep);
    const res = await fetchRetry('u', {}, { fetchImpl, sleep, ...PATIENT_RETRY });
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(sleep.mock.calls.reduce((sum, [ms]) => sum + ms, 0)).toBe(110_000);
  });

  it('rend le 5xx du dernier essai au lieu de jeter', async () => {
    const fetchImpl = vi.fn(async () => ok(502));
    const res = await fetchRetry('u', {}, { fetchImpl, sleep: noSleep, attempts: 2 });
    expect(res.status).toBe(502);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
