import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  checkText,
  parseText,
  plainInlineText,
  resolveInlineSegments,
  TAG_REGEX,
  type ParseCtx,
} from '@/lib/parse-text';
import { unlockConditionText } from '@/lib/data/unlock-content';
import type { TFunction } from '@/i18n';

const ctx: ParseCtx = { lang: 'en', t: ((k: string) => k) as TFunction };

describe('parseText — références inconnues', () => {
  it('mode tolérant : rend le texte (marqueur rouge), sans lever', () => {
    expect(() => parseText('avant {B/CLE_INEXISTANTE} après', ctx)).not.toThrow();
    expect(() => parseText('{P/Personnage Inexistant}', ctx)).not.toThrow();
    expect(() => parseText('{ZZZ/tag inconnu}', ctx)).not.toThrow();
  });

  it('mode STRICT (guides) : lève avec la référence fautive dans le message', () => {
    const strict: ParseCtx = { ...ctx, strict: true };
    expect(() => parseText('avant {B/CLE_INEXISTANTE} après', strict)).toThrow(
      /\{B\/CLE_INEXISTANTE\}/,
    );
    expect(() => parseText('{P/Personnage Inexistant}', strict)).toThrow(
      /\{P\/Personnage Inexistant\}/,
    );
    expect(() => parseText('{I-I/Objet Inexistant}', strict)).toThrow(/\{I-I\/Objet Inexistant\}/);
    expect(() => parseText('{ZZZ/tag inconnu}', strict)).toThrow(/\{ZZZ\/tag inconnu\}/);
    // Élément / classe / lien : mêmes règles que `checkTag` (audit 07/09, G27).
    expect(() => parseText('{E/Wind}', strict)).toThrow(/\{E\/Wind\}/);
    expect(() => parseText('{C/Paladin}', strict)).toThrow(/\{C\/Paladin\}/);
    expect(() => parseText('{C/Striker|Ninja}', strict)).toThrow(/\{C\/Striker\|Ninja\}/);
    expect(() => parseText('{L/x|javascript:alert(1)}', strict)).toThrow(/\{L\/x\|javascript/);
  });

  it('mode STRICT : une référence VALIDE ne lève pas', () => {
    const strict: ParseCtx = { ...ctx, strict: true };
    expect(() => parseText('{E/Fire} et {C/Healer} et {C/Striker|Attacker}', strict)).not.toThrow();
    expect(() =>
      parseText('{L/guide|/guides/x} {L/site|https://discord.com/x} {L/a|#s} {L/nu}', strict),
    ).not.toThrow();
  });
});

describe('checkText — cibles internes des liens {L}', () => {
  // Validateur factice : seul /guides/ok/live existe.
  const guideHrefExists = (href: string) => href === '/guides/ok/live';
  const okOf = (text: string, opts?: Parameters<typeof checkText>[1]) =>
    checkText(text, opts).find((c) => c.type === 'L')?.ok;

  it('un lien /guides/... MORT échoue quand le validateur est fourni', () => {
    expect(okOf('{L/Lien mort|/guides/ok/dead}', { guideHrefExists })).toBe(false);
  });

  it('un lien /guides/... VIVANT passe', () => {
    expect(okOf('{L/Lien vivant|/guides/ok/live}', { guideHrefExists })).toBe(true);
  });

  it('sans validateur, aucun lien {L} n’est bloqué (rendu runtime)', () => {
    expect(okOf('{L/Lien mort|/guides/ok/dead}')).toBe(true);
  });

  it('les liens externes / ancres / label seul passent, validateur ou non', () => {
    expect(okOf('{L/Externe|https://example.com}', { guideHrefExists })).toBe(true);
    expect(okOf('{L/Ancre|#section}', { guideHrefExists })).toBe(true);
    expect(okOf('{L/Sans lien}', { guideHrefExists })).toBe(true);
  });
});

describe('{U/ContentType} — condition de déblocage lue dans les tables', () => {
  const fr: ParseCtx = { ...ctx, lang: 'fr' };
  const chaosEn = unlockConditionText('CHAOS_RIFT', 'en')!;
  const chaosFr = unlockConditionText('CHAOS_RIFT', 'fr')!;
  const html = (text: string, c: ParseCtx) => renderToStaticMarkup(<>{parseText(text, c)}</>);

  it('rend la condition dans la langue de la page, au fil du texte', () => {
    expect(html('Débloquée après {U/CHAOS_RIFT}.', fr)).toBe(
      `Débloquée après <span>${chaosFr.replace(/"/g, '&quot;')}</span>.`,
    );
    expect(html('{U/CHAOS_RIFT}', ctx)).toContain(chaosEn.replace(/"/g, '&quot;'));
  });

  it('clé inconnue : rouge en tolérant, exception en strict', () => {
    expect(html('{U/NOPE}', ctx)).toContain('text-red-500');
    expect(() => parseText('{U/NOPE}', { ...ctx, strict: true })).toThrow(/\{U\/NOPE\}/);
    expect(() => parseText('{U/CHAOS_RIFT}', { ...ctx, strict: true })).not.toThrow();
  });

  it('checkText, aperçu admin et texte brut suivent la même résolution', () => {
    expect(checkText('{U/CHAOS_RIFT} {U/NOPE}').map((c) => c.ok)).toEqual([true, false]);
    expect(resolveInlineSegments('{U/CHAOS_RIFT}', fr)).toEqual([{ t: 'text', s: chaosFr }]);
    expect(resolveInlineSegments('{U/NOPE}', fr)).toEqual([{ t: 'unknown', s: '{U/NOPE}' }]);
    expect(plainInlineText('Après {U/CHAOS_RIFT}.', 'fr')).toBe(`Après ${chaosFr}.`);
    expect(plainInlineText('Après {U/CHAOS_RIFT}.')).toBe('Après CHAOS_RIFT.');
  });

  it('TAG_REGEX le reconnaît (le test de parité entre langues le compte)', () => {
    expect('a {U/CHAOS_RIFT} b {B/x}'.match(TAG_REGEX)).toEqual(['{U/CHAOS_RIFT}', '{B/x}']);
  });
});

describe('ponctuation collée à un tag', () => {
  const html = (text: string) => renderToStaticMarkup(<>{parseText(text, ctx)}</>);

  it.each(['.', ',', '\u00a0:', '、', '。', ').'])('« %s » ne se sépare pas du chip', (p) => {
    const out = html(`avant {E/Dark}${p} après`);
    // Le bloc du chip est l'enfant DIRECT du nowrap, la ponctuation le suit.
    expect(out).toMatch(/<span class="whitespace-nowrap [^"]*"><span class="inline-flex /);
    expect(out).toContain(`</span>${p}</span> après`);
  });

  it('un tag suivi d’une espace ou d’un mot reste tel quel', () => {
    expect(html('{E/Dark} après')).not.toContain('whitespace-nowrap');
    expect(html('{E/Dark}を')).not.toContain('whitespace-nowrap');
  });
});

describe('{V/clé} — valeur du jeu (registre game-values)', () => {
  const fr: ParseCtx = { ...ctx, lang: 'fr' };
  const html = (text: string, c: ParseCtx) => renderToStaticMarkup(<>{parseText(text, c)}</>);
  const key = 'transcend-3star-steps-pieces';

  it('rend le nombre en texte simple', () => {
    expect(html(`for {V/${key}} pieces`, ctx)).toContain('900');
  });

  it('clé inconnue : rouge en tolérant, exception en strict', () => {
    expect(html('{V/nope}', ctx)).toContain('text-red-500');
    expect(() => parseText('{V/nope}', { ...ctx, strict: true })).toThrow(/\{V\/nope\}/);
    expect(() => parseText(`{V/${key}}`, { ...ctx, strict: true })).not.toThrow();
  });

  it('checkText, aperçu admin et texte brut suivent la même résolution', () => {
    expect(checkText(`{V/${key}} {V/nope}`).map((c) => c.ok)).toEqual([true, false]);
    expect(resolveInlineSegments(`{V/${key}}`, fr)).toEqual([{ t: 'text', s: '900' }]);
    expect(resolveInlineSegments('{V/nope}', fr)).toEqual([{ t: 'unknown', s: '{V/nope}' }]);
    expect(plainInlineText(`{V/${key}} pièces`, 'fr')).toBe('900 pièces');
    expect(plainInlineText(`{V/${key}} pièces`)).toBe(`${key} pièces`);
  });

  it('TAG_REGEX le reconnaît', () => {
    expect(`a {V/${key}} b`.match(TAG_REGEX)).toEqual([`{V/${key}}`]);
  });
});
