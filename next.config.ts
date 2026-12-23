import type { NextConfig } from 'next';
import { readFileSync } from 'fs';
import { join, relative } from 'path';

// Version from package.json — single source of truth, exposed to the client.
const { version } = JSON.parse(readFileSync('./package.json', 'utf-8'));

const isDev = process.env.NODE_ENV !== 'production';

// `'unsafe-eval'` n'est requis QU'EN DEV (le HMR / React Fast Refresh de Next
// s'appuie sur eval) ; un build de prod n'en a pas besoin — on le retire du
// script-src en prod pour resserrer la CSP. `'unsafe-inline'` RESTE, faute de
// mieux : nonce + strict-dynamic a été essayé (Report-Only, une semaine de prod)
// et ABANDONNÉ — le nonce par-requête ne correspond jamais au HTML ISR mis en
// cache (toutes nos pages bloquaient leurs propres scripts), et le payload RSC
// inline n'est pas hashable. Acceptable ici : données curées, zéro contenu
// utilisateur réinjecté dans le DOM, pas de session publique. Cf. src/proxy.ts.
const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  ...(isDev ? ["'unsafe-eval'"] : []),
  'https://static.cloudflareinsights.com',
].join(' ');

// En-têtes de sécurité (config héritée de l'ancien site, éprouvée en prod).
const securityHeaders = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      // Allowlist EXPLICITE (fini le `https:` fourre-tout qui autorisait toute
      // image HTTPS) — inventaire des hôtes réellement servis : R2 (assets),
      // Discord CDN (avatars + emojis des reviews), miniatures YouTube. `data:`
      // = placeholders/SVG inline ; `blob:` = export client (tier-list-maker).
      "img-src 'self' data: blob: https://img.outerpedia.com https://cdn.discordapp.com https://i.ytimg.com https://img.youtube.com",
      "font-src 'self' data:",
      // img.outerpedia.com : le zip d'une sélection de pistes de /ost lit les mp3
      // par `fetch` (R2 répond `access-control-allow-origin: *`). En local l'URL
      // est same-origin (`/audio/…`), couverte par 'self' — sans cet hôte, le
      // même « marche en local, casse en prod » que media-src ci-dessous.
      "connect-src 'self' https://cloudflareinsights.com https://img.outerpedia.com",
      // img.outerpedia.com = host R2 des assets (NEXT_PUBLIC_IMG_BASE) : sans lui,
      // le jukebox /ost charge ses mp3 en cross-origin et la CSP les BLOQUE (les
      // images passent par le `https:` large d'img-src, pas le média). En local
      // l'URL est same-origin (`/audio/…`) donc couverte par 'self' — d'où le
      // « marche en local, casse en prod » sur TOUTES les pistes.
      "media-src 'self' https://img.outerpedia.com https://*.youtube.com https://cdn.discordapp.com",
      // Les TROIS plateformes que `MultiVideoEmbed` sait embarquer : sans
      // twitch/bilibili ici, leur lecteur est bloqué en silence (cadre vide).
      "frame-src 'self' https://*.youtube.com https://player.twitch.tv https://player.bilibili.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      'upgrade-insecure-requests',
    ].join('; '),
  },
];

// Pages/routes suffixées `.dev.*` ne sont reconnues qu'en développement →
// les outils locaux ne sont PAS buildés en prod (ni leur code, ni ce qu'ils
// importent). Voir src/app/dev/.
// PIÈGE, à ne pas réintroduire : ce `pageExtensions` personnalisé CASSE les
// fichiers de métadonnées statiques de l'app router (`apple-icon.png`,
// `opengraph-image.png`…). Next les détecte assez pour émettre le
// `<link rel="apple-touch-icon">` dans le <head>, mais ne génère jamais la route
// qui les sert : le lien pointait sur un 404, en dev comme en prod. Ajouter
// « png » à cette liste ne répare rien — ça ne fait que changer la forme de
// l'URL déclarée, qui reste morte. `favicon.ico` y échappe (Next le traite à
// part). D'où les icônes servies depuis `public/`, déclarées à la main dans
// `metadata.icons` (src/app/[lang]/layout.tsx) : plus aucune convention magique.
const base = ['tsx', 'ts', 'jsx', 'js'];
const pageExtensions = isDev ? [...base.map((e) => `dev.${e}`), ...base] : base;

// Dev seulement : chaque JSON de `data/` dans UN fichier partagé
// (`.next/dev/server/data-chunks/`). En dev, Next ne partage entre les pages que
// `node_modules` ; le reste est recopié dans le fichier de chaque import
// dynamique. Or ouvrir un guide les compile tous (`guide-detail.tsx`) :
// skills.json y était 138 fois, 20 Mo de modules en faisaient 1 400. Ces copies
// partaient dans le cache disque de webpack, relu en mémoire au redémarrage :
// 9 Go après cinq pages, contre 3 avec ce partage (mesuré le 23/12/2026).
// La prod se construit avec Turbopack et ne reçoit pas cette clé.
const DATA_DIR = join(process.cwd(), 'data');
const shareDataJson: NextConfig['webpack'] = (config, { isServer, nextRuntime }) => {
  const split = config.optimization?.splitChunks;
  if (!isServer || nextRuntime !== 'nodejs' || !split?.cacheGroups) return config;
  split.cacheGroups.dataJson = {
    test: (m: { nameForCondition(): string | null }) => {
      const file = m.nameForCondition();
      return !!file && file.endsWith('.json') && !relative(DATA_DIR, file).startsWith('..');
    },
    name: (m: { nameForCondition(): string }) =>
      `data-chunks/${relative(DATA_DIR, m.nameForCondition()).replace(/[\\/]/g, '_')}`,
    chunks: 'all',
    reuseExistingChunk: true,
    minSize: 0,
    minChunks: 1,
    maxAsyncRequests: 300,
    maxInitialRequests: 300,
  };
  return config;
};

const nextConfig: NextConfig = {
  ...(isDev ? { webpack: shareDataJson } : {}),

  // Standalone output -> minimal production image for Docker.
  output: 'standalone',

  // Dev en mode sous-domaines derrière le Caddy local (Caddyfile.dev) : sans
  // ça, le dev server refuse les requêtes /_next/* arrivant sous un autre
  // Host que localhost. Option DEV uniquement, sans effet en prod.
  // `**.ts.net` : le même serveur vu du téléphone par Tailscale (`*` ne vaut
  // qu'un segment, l'hôte est `<poste>.<tailnet>.ts.net`).
  allowedDevOrigins: ['outerpedia.local', '*.outerpedia.local', '**.ts.net'],

  pageExtensions,

  // Les guides sont SCANNÉS au filesystem (meta.json + versions/*.json) — y
  // compris au runtime (revalidation ISR). La sortie standalone ne trace pas
  // ces lectures dynamiques : on les inclut explicitement. Le motif `**`
  // évite d'écrire `[lang]` (crochets = classe de caractères en glob).
  // Même régime pour data/ : les JSON générés/curés que l'admin réécrit sont
  // lus au filesystem (src/lib/data/disk.ts) et non plus importés — le tracing
  // ne voit pas ces lectures dynamiques non plus.
  outputFileTracingIncludes: {
    '/**': [
      './src/app/**/guides/_contents/**/*.json',
      './data/generated/**/*.json',
      './data/curated/**/*.json',
    ],
  },

  env: {
    NEXT_PUBLIC_APP_VERSION: version,
  },

  // Images served from a CDN (Cloudflare R2) — revisited in Phase 3.
  images: {
    unoptimized: true,
  },

  typedRoutes: true,
  poweredByHeader: false,

  // Cache ISR en MÉMOIRE seulement (LRU, borné par `cacheMaxMemorySize`) : par
  // défaut Next écrit chaque rendu sur le disque du conteneur, 404 compris, et
  // rien ne borne ce dossier. Une URL inconnue n'écrit plus rien sur le disque.
  // Contrepartie : le cache repart de zéro à chaque redémarrage du conteneur et
  // se régénère au fil des visites (les pages du build restent lues sur disque).
  experimental: {
    isrFlushToDisk: false,
    // 404 des adresses qu'aucune route ne sert : `src/app/global-not-found.tsx`.
    globalNotFound: true,
  },

  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      // Fichiers de `public/` : Next les sert en `max-age=0` par défaut →
      // re-téléchargés à chaque visite (hint Sitebulb 20/07). Les icônes ne
      // changent qu'à une refonte : 1 semaine + revalidation en fond suffit
      // (pas d'`immutable` — noms non fingerprintés, cache impurgeable).
      {
        source: '/icons/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, stale-while-revalidate=86400',
          },
        ],
      },
      // Servi par la route metadata (src/app/favicon.ico) en `max-age=0,
      // must-revalidate` par défaut — re-téléchargé sur chaque page.
      {
        source: '/favicon.ico',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },

  // Slugs de guides RENOMMÉS par le passé (301 hérités — contrat d'URL). Chaque entrée
  // existe en deux formes à cause du routing mixte : sous-domaine en prod (pas
  // de préfixe) et path `/:lang/…` en dev.
  async redirects() {
    const renamed: Array<[string, string]> = [
      ['urd', 'urd-light'],
      ['verdandi', 'verdandi-dark'],
      ['skuld', 'skuld-light'],
    ];
    return renamed.flatMap(([from, to]) => [
      {
        source: `/guides/dimensional-singularity/${from}`,
        destination: `/guides/dimensional-singularity/${to}`,
        permanent: true,
      },
      {
        source: `/:lang/guides/dimensional-singularity/${from}`,
        destination: `/:lang/guides/dimensional-singularity/${to}`,
        permanent: true,
      },
    ]);
  },
};

export default nextConfig;
