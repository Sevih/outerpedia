import { describe, expect, it, vi } from 'vitest';
import {
  AUTO_NEWS_EVERY_MS,
  AUTO_NEWS_RETRY_MS,
  autoNewsCommits,
  autoNewsEnabled,
  autoNewsPlan,
  autoNewsTick,
  startAutoNews,
  type AutoNewsDeps,
} from './auto-news';

describe('autoNewsEnabled', () => {
  it('tourne sur le portable, pas sous Windows', () => {
    expect(autoNewsEnabled('linux', {})).toBe(true);
    expect(autoNewsEnabled('win32', {})).toBe(false);
  });
  it('pas pour un quick de lot ou de banc (QUICK_PORT)', () => {
    expect(autoNewsEnabled('linux', { QUICK_PORT: '4799' })).toBe(false);
  });
  it('QUICK_AUTO_NEWS force dans un sens ou dans l autre', () => {
    expect(autoNewsEnabled('win32', { QUICK_AUTO_NEWS: '1' })).toBe(true);
    expect(autoNewsEnabled('linux', { QUICK_PORT: '1', QUICK_AUTO_NEWS: '1' })).toBe(true);
    expect(autoNewsEnabled('linux', { QUICK_AUTO_NEWS: '0' })).toBe(false);
  });
});

describe('commit ou --no-commit', () => {
  it('commit seulement sur main, index vide', () => {
    expect(autoNewsCommits('main', '')).toBe(true);
    expect(autoNewsCommits('main', '\n')).toBe(true);
    expect(autoNewsCommits('main', 'a.ts\n')).toBe(false);
    expect(autoNewsCommits('lot/A93', '')).toBe(false);
    expect(autoNewsPlan('main', '').args).toEqual(['getNews']);
    expect(autoNewsPlan('main', 'a.ts').args).toEqual(['getNews', '--no-commit']);
    expect(autoNewsPlan('lot/x', '').args).toEqual(['getNews', '--no-commit']);
  });
});

function deps(over: Partial<AutoNewsDeps> = {}): AutoNewsDeps & { lines: string[] } {
  const lines: string[] = [];
  return {
    busy: () => false,
    branch: () => 'main',
    staged: () => '',
    run: vi.fn(async () => ({ ok: true })),
    log: (l) => lines.push(l),
    lines,
    ...over,
  };
}

describe('autoNewsTick', () => {
  it('lance getNews et rend 6 h', async () => {
    const d = deps();
    expect(await autoNewsTick(d)).toBe(AUTO_NEWS_EVERY_MS);
    expect(d.run).toHaveBeenCalledWith(
      expect.objectContaining({ args: ['getNews'] }),
      expect.any(Function),
    );
  });
  it('dit quand il ne commite pas', async () => {
    const d = deps({ branch: () => 'lot/A93' });
    await autoNewsTick(d);
    expect(d.run).toHaveBeenCalledWith(
      expect.objectContaining({ args: ['getNews', '--no-commit'] }),
      expect.any(Function),
    );
    expect(d.lines.join('\n')).toContain('pas de commit');
  });
  it('reporte de 5 min si un travail tourne, sans rien lancer', async () => {
    const d = deps({ busy: () => true });
    expect(await autoNewsTick(d)).toBe(AUTO_NEWS_RETRY_MS);
    expect(d.run).not.toHaveBeenCalled();
  });
});

describe('startAutoNews', () => {
  it('ne démarre rien quand la tâche est coupée', () => {
    const d = deps();
    expect(startAutoNews('win32', {}, d)).toBeNull();
    expect(d.run).not.toHaveBeenCalled();
  });
  it('premier tour au démarrage', async () => {
    vi.useFakeTimers();
    const d = deps();
    const stop = startAutoNews('linux', {}, d);
    await vi.advanceTimersByTimeAsync(1);
    expect(d.run).toHaveBeenCalledTimes(1);
    stop?.();
    vi.useRealTimers();
  });
});
