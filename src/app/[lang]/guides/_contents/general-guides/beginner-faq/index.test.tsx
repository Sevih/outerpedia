/**
 * Le JSON-LD de la FAQ (FAQPage) passe par `plainInlineText` AVEC la langue :
 * un tag V y devient le nombre formaté, un tag U la condition de déblocage,
 * pas la clé brute (R-090). Une réponse est réécrite par un mock de `./content`
 * pour porter les deux tags tant qu'aucun texte réel ne les emploie.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { unlockConditionText } from '@/lib/data/unlock-content';
import { gameValueText } from '@/lib/data/game-values';
import { LANGS } from '@/lib/i18n/config';
import BeginnerFaqGuide from './index';

const TAGGED = vi.hoisted(
  () => 'Steps cost {V/transcend-3star-steps-pieces} pieces; unlocks after {U/CHAOS_RIFT}.',
);

vi.mock('./content', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./content')>();
  const answer = Object.fromEntries(
    ['en', 'jp', 'kr', 'zh', 'fr', 'es'].map((l) => [l, TAGGED]),
  ) as unknown as (typeof mod.LABELS)['rerollAnswer'];
  return { ...mod, LABELS: { ...mod.LABELS, rerollAnswer: answer } };
});

/** Texte des réponses du bloc `<script id="ld-faq">`. */
function faqAnswers(html: string): string[] {
  const m = html.match(/<script type="application\/ld\+json" id="ld-faq">(.*?)<\/script>/s);
  if (!m) throw new Error('JSON-LD de la FAQ absent');
  const data = JSON.parse(m[1]) as { mainEntity: { acceptedAnswer: { text: string } }[] };
  return data.mainEntity.map((e) => e.acceptedAnswer.text);
}

describe('beginner-faq — JSON-LD', () => {
  it.each(['en', 'fr'] as const)('%s : tags V et U rendus formatés', async (lang) => {
    const html = renderToStaticMarkup(await BeginnerFaqGuide({ lang }));
    const first = faqAnswers(html)[0];
    expect(first).toContain(`cost ${gameValueText('transcend-3star-steps-pieces', lang)} pieces`);
    expect(first).toContain(`after ${unlockConditionText('CHAOS_RIFT', lang)}.`);
    expect(first).not.toMatch(/\{[A-Z]+\//);
  });
});

describe('beginner-faq — tags V des réponses', () => {
  // Les réponses citent les pièces de transcendance et les paliers de
  // Breakthrough par tag : rendues par parseText (strict), jamais en clair.
  it.each(LANGS)('%s : aucun tag en clair, valeurs rendues', async (lang) => {
    const html = renderToStaticMarkup(await BeginnerFaqGuide({ lang }));
    expect(html).not.toMatch(/\{V\//);
    for (const key of [
      'transcend-3star-unlock-pieces',
      'transcend-3star-step-pieces',
      'transcend-3star-steps-pieces',
      'gear-tier-main-stat-percent',
    ]) {
      expect(html, key).toContain(gameValueText(key, lang));
    }
  });
});
