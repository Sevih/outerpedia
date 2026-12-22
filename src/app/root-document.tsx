import { Geist, Geist_Mono } from 'next/font/google';
import localFont from 'next/font/local';
import { cssBackgroundVars } from '@/lib/images';
import { LANGUAGES, type Lang } from '@/lib/i18n/config';
import './globals.css';

// preload: false sur les SECONDAIRES seulement. Le latin de Paybooc (police par
// défaut du site, cf. --font-sans) reste préchargé : il est peint above-the-fold sur
// chaque page, son préchargement est légitime — le dé-précharger flasherait le
// fallback à chaque premier rendu. Geist Sans n'est qu'un FALLBACK de Paybooc
// (peint seulement les glyphes qu'elle n'a pas) et Geist Mono ne sert que des
// bouts épars : préchargées, elles ne sont pas utilisées dans les ~3 s → Firefox
// avertit « préchargée … non utilisée ». Elles se chargent toujours à la
// découverte CSS ; `display: swap` couvre le rendu.
const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'], preload: false });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], preload: false });
// Police PAR DÉFAUT du site (« jeu » — titres, nom du héros… ; rendu inchangé
// depuis l'ancien site), DÉCOUPÉE en quatre fichiers (src/fonts/README.md) : d'un
// bloc elle pèse 228 Ko, dont 11 172 syllabes coréennes, et son arrivée tardive
// refaisait la mise en page de l'accueil. Seul le latin est préchargé (il peint le
// corps de texte partout, LCP) ; `unicode-range` fait venir les autres à la demande.
// `--font-game` les remet bout à bout (globals.css), avec la police de repli
// ajustée EN DERNIER : `adjustFontFallback` la glisserait entre deux fichiers, et
// Arial prendrait les signes qui suivent. D'où `false` partout.
const payboocLatin = localFont({
  src: '../fonts/Paybooc-Bold.latin.woff2',
  variable: '--font-game-latin',
  weight: '700',
  display: 'swap',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-024F, U+02BB-02DD, U+0394, U+2000-206F, U+20AC, U+2122, U+2190-2199, U+2212, U+24D2, U+2500, U+2605-2606',
    },
  ],
});
const payboocKana = localFont({
  src: '../fonts/Paybooc-Bold.kana.woff2',
  variable: '--font-game-kana',
  weight: '700',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+3000-30FF, U+31F0-31FF, U+FF00-FFEF' }],
});
const payboocHangul = localFont({
  src: '../fonts/Paybooc-Bold.hangul.woff2',
  variable: '--font-game-hangul',
  weight: '700',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+1100-11FF, U+3130-318F, U+A960-A97F, U+AC00-D7FF' },
  ],
});
// Liste EXACTE : une plage large ferait venir le fichier pour des signes qu'il n'a pas.
const payboocSymbols = localFont({
  src: '../fonts/Paybooc-Bold.symbols.woff2',
  variable: '--font-game-symbols',
  weight: '700',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0391-0393, U+0395-03A1, U+03A3-03A9, U+03B1-03C1, U+03C3-03C9, U+0401, U+0410-044F, U+0451, U+2074, U+207F, U+2081-2084, U+2103, U+2109, U+2113, U+2116, U+2121, U+2126, U+212B, U+2153-2154, U+215B-215E, U+2160-2169, U+2170-2179, U+21D2, U+21D4, U+2200, U+2202-2203, U+2207-2208, U+220B, U+220F, U+2211, U+221A, U+221D-221E, U+2220, U+2225, U+2227-222C, U+222E, U+2234-2235, U+223C-223D, U+2252, U+2260-2261, U+2264-2265, U+226A-226B, U+2282-2283, U+2286-2287, U+2299, U+22A5, U+2312, U+2460-246E, U+2474-2482, U+249C-24B5, U+24D0-24D1, U+24D3-24E9, U+2501-2503, U+250C-254B, U+2592, U+25A0-25A1, U+25A3-25A9, U+25B2-25B3, U+25B6-25B7, U+25BC-25BD, U+25C0-25C1, U+25C6-25C8, U+25CB, U+25CE-25D1, U+260E-260F, U+261C, U+261E, U+2640, U+2642, U+2660-2661, U+2663-2665, U+2667-266A, U+266C-266D, U+3200-321C, U+3260-327B, U+327E-327F, U+3380-3384, U+3388-33CA, U+33CF-33D0, U+33D3, U+33D6, U+33D8, U+33DB-33DD',
    },
  ],
});
// Les DEUX polices que le portrait du jeu utilise (`src/components/character/
// Portrait`), résolues en suivant le `m_PathID` de leur `m_Font` jusqu'au bundle
// `font2` puis converties en woff2 : le nom et le niveau prennent l'asset
// `NotoSans_Bold`, le titre l'asset `NotoSans_Regular`. L'ÉTIQUETTE MENT — leur
// table `name` dit SUIT ExtraBold (800) et SUIT Bold (700), une famille coréenne
// de Sunn. Les graisses déclarées ici sont donc les VRAIES, et les fichiers
// portent le vrai nom (cf. datagen/assets/extract-font-metrics.py).
// Elles ne servent QUE au portrait, d'où `preload: false` : déclarer la
// @font-face ne télécharge rien tant qu'aucun élément ne réclame la famille.
const suitExtraBold = localFont({
  src: '../fonts/SUIT-ExtraBold.woff2',
  variable: '--font-portrait-name',
  weight: '800',
  display: 'swap',
  preload: false,
});
const suitBold = localFont({
  src: '../fonts/SUIT-Bold.woff2',
  variable: '--font-portrait-demi',
  weight: '700',
  display: 'swap',
  preload: false,
});

/**
 * Coquille <html>/<body> COMMUNE aux layouts racine. Il y en a plusieurs
 * (pas de `app/layout.tsx`) : `[lang]/layout` pour le site public — c'est lui
 * qui sert le vrai `<html lang>` par langue, raison d'être de ce découpage —
 * et les outils locaux (`admin/`, `dev/`, dev-only) qui restent en `en`.
 * Ce composant garantit fonts, globals.css et fonds décoratifs identiques
 * partout ; toute nouvelle racine DOIT passer par lui.
 */
export function RootDocument({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  // Thème unique (sombre, apparence historique) — pas de provider de thème.
  return (
    <html
      // Code BCP 47 (`ja`, `ko`), pas la clé interne (`jp`, `kr`) : lecteurs d'écran,
      // choix des glyphes CJK, moteurs de recherche, et `error.tsx` qui le relit.
      lang={LANGUAGES[lang].htmlLang}
      className={`${geistSans.variable} ${geistMono.variable} ${payboocLatin.variable} ${payboocKana.variable} ${payboocHangul.variable} ${payboocSymbols.variable} ${suitExtraBold.variable} ${suitBold.variable}`}
      // Fonds décoratifs → base R2 (globals.css les lit en var — cf. cssBackgroundVars).
      style={cssBackgroundVars as React.CSSProperties}
      // `data-url-filters` est posé sur <html> AVANT l'hydratation par le script
      // inline de `[lang]/layout` (url-filters-gate) : écart voulu, attributs de
      // cet élément seulement (R-291).
      suppressHydrationWarning
    >
      <body className="antialiased">
        {children}
        <div id="portal-root" />
      </body>
    </html>
  );
}
