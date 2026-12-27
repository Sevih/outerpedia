/**
 * Les soucis d'un texte de guide tel que le lecteur le VOIT autour d'une puce
 * (`{B/…}`, `{SK/…}`) : le texte écrit à la main suit la balise, pas le mot
 * affiché, et ces fautes reviennent sans que rien ne casse.
 *
 * 1. `particle` : particule coréenne qui ne va pas avec le mot affiché
 *    (« 마법형를 »). Le mot qui compte est celui d'AVANT une parenthèse ou un
 *    crochet final (« 부활(강화) » s'accorde à 부활).
 * 2. `undecided` : particule laissée au choix (« 은(는) », « (으)로 »).
 * 3. `doubled` : mot répété à côté de la puce (« Dual Attack dual attacks »).
 *
 * Les élisions françaises ne sont pas contrôlées : trop de cas de style.
 * Rien ne bloque ici : l'appelant avertit (quick) ou refuse (le test).
 */
import type { TFunction } from '@/i18n';
import { fixParticle } from './korean-particles';
import type { Lang } from '@/lib/i18n/config';
import { resolveInlineSegments, type InlineSegment } from '@/lib/parse-text';

export interface DisplayedTextIssue {
  kind: 'particle' | 'undecided' | 'doubled';
  /** L'extrait fautif, tel qu'affiché. */
  found: string;
  /** La forme juste, quand elle est connue (`particle` seulement). */
  expected?: string;
}

/** Le mot affiché par une puce ; `null` pour du texte ou un saut de ligne. */
function chipLabel(seg: InlineSegment): string | null {
  if (seg.t === 'icon' || seg.t === 'effect') return seg.label;
  if (seg.t === 'item' || seg.t === 'stat') return seg.name;
  return null;
}

/** Sans la parenthèse ou le crochet final : « 고르곤의 허몽 [마법형] » → « 고르곤의 허몽 ». */
const spokenWord = (label: string): string =>
  label.replace(/\s*[([（][^)\]）]*[)\]）]\s*$/u, '') || label;

function wrongParticles(segs: InlineSegment[]): DisplayedTextIssue[] {
  return segs.flatMap((seg, i) => {
    const label = chipLabel(seg);
    const next = segs[i + 1];
    if (label === null || next?.t !== 'text') return [];
    // Un guillemet fermant ne sépare pas la particule de son mot.
    const fix = fixParticle(spokenWord(label), next.s.replace(/^[’”'"」]/u, ''));
    return fix
      ? [{ kind: 'particle', found: `${label}${fix.from}`, expected: `${label}${fix.to}` }]
      : [];
  });
}

/** Particule laissée au choix, à l'écran : « 은(는) », « (으)로 ». */
const UNDECIDED =
  /은\(는\)|는\(은\)|이\(가\)|가\(이\)|을\(를\)|를\(을\)|와\(과\)|과\(와\)|\(으\)로/u;

const SPACED = new Set<Lang>(['en', 'fr', 'es', 'kr']);
/** Le mot voisin de la puce, ou `''`. */
const edgeWord = (text: string, side: 'start' | 'end'): string =>
  (side === 'start' ? /^\s*([\p{L}]+)/u : /([\p{L}]+)\s*$/u).exec(text)?.[1].toLowerCase() ?? '';

function doubledWords(segs: InlineSegment[], lang: Lang): string[] {
  return segs.flatMap((seg, i) => {
    const raw = chipLabel(seg);
    if (raw === null) return [];
    const label = raw.toLowerCase();
    const prev = segs[i - 1];
    const next = segs[i + 1];
    const before = prev?.t === 'text' ? prev.s : '';
    const after = next?.t === 'text' ? next.s : '';
    const hits: string[] = [];
    // Le libellé entier répété, au pluriel compris (« Dual Attack dual attacks »).
    if (label.length > 1 && after.trimStart().toLowerCase().startsWith(label))
      hits.push(`${raw}${after.slice(0, 20)}`);
    if (SPACED.has(lang)) {
      const last = edgeWord(label, 'end');
      const first = edgeWord(label, 'start');
      if (last.length > 1 && edgeWord(after, 'start') === last)
        hits.push(`${raw}${after.slice(0, 20)}`);
      if (first.length > 1 && edgeWord(before, 'end') === first)
        hits.push(`${before.slice(-20)}${raw}`);
    }
    return [...new Set(hits)];
  });
}

/** Les soucis de `text` dans la langue `lang` ; liste vide quand tout va bien. */
export function displayedTextIssues(text: string, lang: Lang, t: TFunction): DisplayedTextIssue[] {
  const segs = resolveInlineSegments(text, { lang, t });
  const issues: DisplayedTextIssue[] = [];
  if (lang === 'kr') {
    issues.push(...wrongParticles(segs));
    const undecided = UNDECIDED.exec(text);
    if (undecided) issues.push({ kind: 'undecided', found: undecided[0] });
  }
  for (const found of doubledWords(segs, lang)) issues.push({ kind: 'doubled', found });
  return issues;
}
