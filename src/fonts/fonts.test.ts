/**
 * Paybooc est découpée en quatre fichiers (cf. README.md) : chaque caractère de
 * la police d'origine doit rester servi, par le fichier dont la plage le réclame.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
// Le lecteur de polices que `next/font` embarque : pas de dépendance de plus.
const fontkit = createRequire(import.meta.url)(
  'next/dist/compiled/@next/font/dist/fontkit',
).default;
const open = fontkit.default ?? fontkit;
const glyphs = (file: string): Set<number> =>
  new Set<number>(open(readFileSync(join(__dirname, file))).characterSet);

const PARTS = ['latin', 'kana', 'hangul', 'symbols'] as const;

/** Plages déclarées dans `root-document.tsx` : `next/font` exige des littéraux. */
const document = readFileSync(join(ROOT, 'src/app/root-document.tsx'), 'utf8');
function rangesOf(part: string): [number, number][] {
  const call = new RegExp(
    `Paybooc-Bold\\.${part}\\.woff2'[\\s\\S]*?unicode-range',\\s*value:\\s*'([^']+)'`,
  );
  const value = call.exec(document)?.[1];
  if (!value) throw new Error(`plage introuvable : ${part}`);
  return value.split(',').map((r) => {
    const [a, b] = r.trim().replace('U+', '').split('-');
    return [parseInt(a, 16), parseInt(b ?? a, 16)];
  });
}

const parts = PARTS.map((part) => ({
  part,
  ranges: rangesOf(part),
  glyphs: glyphs(`Paybooc-Bold.${part}.woff2`),
}));
const claims = (c: number) =>
  parts.filter((p) => p.ranges.some(([a, b]) => a <= c && c <= b)).map((p) => p.part);

describe('Paybooc découpée', () => {
  it('chaque caractère d’origine a UN fichier, qui le contient', () => {
    const wrong: string[] = [];
    for (const c of glyphs('Paybooc-Bold.woff2')) {
      // Caractères de contrôle, et U+FFFF (fin de table, pas un caractère).
      if (c < 0x20 || c === 0xffff) continue;
      const owners = claims(c);
      const owner = parts.find((p) => p.part === owners[0]);
      if (owners.length !== 1 || !owner?.glyphs.has(c))
        wrong.push(`U+${c.toString(16)} → ${owners.join('+') || 'aucun'}`);
    }
    expect(wrong).toEqual([]);
  });

  it('le fichier préchargé reste petit et porte accents, flèches et étoiles', () => {
    expect(readFileSync(join(__dirname, 'Paybooc-Bold.latin.woff2')).length).toBeLessThan(20_000);
    const latin = parts[0].glyphs;
    for (const ch of 'AZaz09éèàçùôœÉñ¿¡×·…’“”←↑→↓★Δ')
      expect(latin.has(ch.codePointAt(0)!), ch).toBe(true);
  });
});
