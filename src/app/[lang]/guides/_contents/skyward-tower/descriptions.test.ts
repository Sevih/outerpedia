/**
 * Une description de tour ne promet des équipes que si le guide a un contenu écrit : six tours
 * annonçaient des « recommended teams » absentes de la page.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = 'src/app/[lang]/guides/_contents/skyward-tower';
const towers = readdirSync(DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe('descriptions des tours', () => {
  it.each(towers)('%s', (slug) => {
    const meta = JSON.parse(readFileSync(join(DIR, slug, 'meta.json'), 'utf8'));
    const promises = /recommended|strategy/i.test(meta.description.en);
    if (promises) expect(existsSync(join(DIR, slug, 'content.json'))).toBe(true);
  });
});
