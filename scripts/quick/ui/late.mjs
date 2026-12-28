/** L'anglais de référence d'un texte dont les traductions datent d'un anglais perdu : égal à aucun. */
export const LATE = '\u0000';

/**
 * Les textes que le disque sait en retard (`late` d'un état : anglais, langue,
 * traduction — `actions/late-texts.ts`) : `(texte, langue de référence)` → une de
 * ses traductions en est-elle ? Une liste de puces se compare puce à puce.
 *
 * @param {[string, string, string][] | undefined} late
 */
export function lateIn(late) {
  const known = new Set((late ?? []).map((x) => JSON.stringify(x)));
  /** @type {(en: unknown, lang: string, text: unknown) => boolean} */
  const has = (en, lang, text) =>
    known.has(JSON.stringify([String(en ?? '').trim(), lang, String(text ?? '').trim()]));
  /** @type {(text: Record<string, any> | undefined, def: string) => boolean} */
  const isLate = (text, def) =>
    known.size > 0 &&
    Object.entries(text ?? {}).some(
      ([lang, x]) =>
        lang !== def &&
        (Array.isArray(x)
          ? x.some((line, i) => has(text?.[def]?.[i], lang, line))
          : has(text?.[def], lang, x)),
    );
  return isLate;
}
