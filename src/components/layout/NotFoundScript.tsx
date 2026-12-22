'use client';

import { LANGUAGES, LANGS } from '@/lib/i18n/config';

const HTML_LANGS = Object.fromEntries(LANGS.map((l) => [l, LANGUAGES[l].htmlLang]));

/** Montre la langue du sous-domaine (`fr.`…), ou du préfixe de chemin (`/fr/…`). */
export const NOT_FOUND_SCRIPT = `(function(){var h=${JSON.stringify(HTML_LANGS)},a=location.hostname.split('.')[0],b=location.pathname.split('/')[1],l=Object.hasOwn(h,a)?a:Object.hasOwn(h,b)?b:'';if(!l)return;document.documentElement.lang=h[l];document.querySelectorAll('[data-404]').forEach(function(e){e.hidden=e.getAttribute('data-404')!==l})})()`;

/** Même motif que `UrlFiltersScript` : exécuté dans le HTML servi seulement. */
export function NotFoundScript() {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: NOT_FOUND_SCRIPT }}
    />
  );
}
