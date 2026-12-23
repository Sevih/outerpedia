/**
 * `shareDataJson` (next.config.ts) ne vaut qu'en dev : la configuration de prod
 * est la même que sans lui, et le partage ne vise que les JSON de `data/`.
 */
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextConfig } from 'next';

async function load(env: 'production' | 'development'): Promise<NextConfig> {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', env);
  return (await import('../next.config')).default;
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

type Group = {
  test(m: { nameForCondition(): string | null }): boolean;
  name(m: { nameForCondition(): string }): string;
};
const run = (config: NextConfig, isServer: boolean, nextRuntime?: string) => {
  const split = { cacheGroups: {} as Record<string, Group> };
  config.webpack!({ optimization: { splitChunks: split } }, { isServer, nextRuntime } as never);
  return split.cacheGroups.dataJson;
};

describe('next.config — JSON de data/ partagés en dev', () => {
  it('prod : aucune clé webpack', async () => {
    expect(await load('production')).not.toHaveProperty('webpack');
  });

  it('dev : le serveur Node seulement', async () => {
    const config = await load('development');
    expect(run(config, true, 'nodejs')).toBeDefined();
    expect(run(config, true, 'edge')).toBeUndefined();
    expect(run(config, false)).toBeUndefined();
  });

  it('vise les JSON de data/, un fichier chacun', async () => {
    const group = run(await load('development'), true, 'nodejs');
    const mod = (...path: string[]) => ({ nameForCondition: () => join(process.cwd(), ...path) });
    expect(group.test(mod('data', 'generated', 'skills.json'))).toBe(true);
    expect(group.test(mod('src', 'lib', 'data', 'skills.ts'))).toBe(false);
    expect(group.test(mod('datagen', 'assets', 'portrait-fx.json'))).toBe(false);
    expect(group.test({ nameForCondition: () => null })).toBe(false);
    expect(group.name(mod('data', 'generated', 'skills.json'))).toBe(
      'data-chunks/generated_skills.json',
    );
    expect(group.name(mod('data', 'curated', 'skills.json'))).toBe(
      'data-chunks/curated_skills.json',
    );
  });
});
