/**
 * Ce que le lecteur VOIT autour d'une puce (`{B/…}`, `{SK/…}`) : le texte écrit
 * à la main suit la balise, pas le mot affiché, et deux fautes reviennent sans
 * que rien ne casse.
 *
 * 1. Particule coréenne accordée au nom interne de la balise plutôt qu'au mot
 *    affiché (« 마법형를 »). Le mot qui compte est celui d'AVANT une parenthèse
 *    ou un crochet final (« 부활(강화) » s'accorde à 부활).
 * 2. Mot répété à côté de la puce (« Dual Attack dual attacks », « Set set »).
 *
 * Les élisions françaises ne sont pas gardées : trop de cas de style.
 * Portée : les blocs traduits des guides (JSON et modules) et de `data/curated`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getT } from '@/i18n';
import { fixParticle } from './korean-particles';
import { LANGS, type Lang } from '@/lib/i18n/config';
import { resolveInlineSegments, type InlineSegment } from '@/lib/parse-text';

const JSON_ROOTS = ['src/app/[lang]/guides/_contents', 'data/curated'];
/** Anciennes entrées du journal : gardées telles qu'elles ont été publiées. */
const SKIPPED = new Set(['data/curated/changelog.json']);

const modules = import.meta.glob<Record<string, unknown>>(
  // `*` pour `[lang]`, que le motif lirait comme une classe de caractères.
  ['../../app/*/guides/_contents/**/*.ts', '!../../app/*/guides/_contents/**/*.test.ts'],
  { eager: true },
);

interface Text {
  id: string;
  lang: Lang;
  text: string;
}

function collect(node: unknown, id: string, out: Text[], seen: Set<unknown>): void {
  if (node === null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  const rec = node as Record<string, unknown>;
  if (typeof rec.en === 'string') {
    for (const lang of LANGS) {
      const text = rec[lang];
      if (typeof text === 'string') out.push({ id: `${id}.${lang}`, lang, text });
    }
  }
  for (const [key, value] of Object.entries(rec)) collect(value, `${id}.${key}`, out, seen);
}

const texts: Text[] = [];
const seen = new Set<unknown>();
for (const [file, mod] of Object.entries(modules)) collect(mod, file, texts, seen);
const fromModules = texts.length;
for (const root of JSON_ROOTS) {
  for (const entry of readdirSync(resolve(root), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const full = join(entry.parentPath, entry.name);
    const file = relative(process.cwd(), full).split('\\').join('/');
    if (!SKIPPED.has(file)) collect(JSON.parse(readFileSync(full, 'utf8')), file, texts, seen);
  }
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

function wrongParticles(segs: InlineSegment[]): string[] {
  return segs.flatMap((seg, i) => {
    const label = chipLabel(seg);
    const next = segs[i + 1];
    if (label === null || next?.t !== 'text') return [];
    // Un guillemet fermant ne sépare pas la particule de son mot.
    const fix = fixParticle(spokenWord(label), next.s.replace(/^[’”'"」]/u, ''));
    return fix ? [`${label} : ${fix.from} → ${fix.to}`] : [];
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

const tOf = new Map(await Promise.all(LANGS.map(async (l) => [l, await getT(l)] as const)));
const segments = (text: string, lang: Lang) =>
  resolveInlineSegments(text, { lang, t: tOf.get(lang)! });

describe('texte affiché autour des puces', () => {
  it('les contrôles voient les fautes qu’ils gardent', () => {
    expect(wrongParticles(segments('{C/Mage}를 쓰세요', 'kr'))).toHaveLength(1);
    expect(wrongParticles(segments('‘{C/Mage}’를 쓰세요', 'kr'))).toHaveLength(1);
    expect(wrongParticles(segments('{C/Mage}을 쓰세요', 'kr'))).toEqual([]);
    expect(doubledWords(segments('{B/BT_CALL_BACKUP} dual attacks', 'en'), 'en')).toHaveLength(1);
    expect(doubledWords(segments('{AS/Revenge} set', 'en'), 'en')).toHaveLength(1);
    expect(doubledWords(segments('{B/BT_CALL_BACKUP} and healing', 'en'), 'en')).toEqual([]);
  });

  it('aucune particule coréenne mal accordée', () => {
    const kr = texts.filter((x) => x.lang === 'kr');
    expect(fromModules).toBeGreaterThan(0);
    expect(texts.length).toBeGreaterThan(fromModules);
    const bad = kr.flatMap(({ id, text }) => {
      const hits = wrongParticles(segments(text, 'kr'));
      if (UNDECIDED.test(text)) hits.push(UNDECIDED.exec(text)![0]);
      return hits.map((h) => `${id} — ${h}`);
    });
    expect(bad).toEqual([]);
  });

  it('aucun mot répété à côté d’une puce', () => {
    const bad = texts.flatMap(({ id, lang, text }) =>
      doubledWords(segments(text, lang), lang).map((h) => `${id} — ${h}`),
    );
    expect(bad).toEqual([]);
  });
});
