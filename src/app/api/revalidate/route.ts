/**
 * REVALIDATION CALENDAIRE — purge les pages dont le rendu dépend de l'INSTANT.
 *
 * Pourquoi : `export const revalidate = 86400` compte depuis la GÉNÉRATION de
 * la page, pas depuis minuit. Une page produite à 14 h reste figée jusqu'au
 * lendemain 14 h — alors que le jeu bascule ses saisons et sa rotation
 * quotidienne à 00:00 UTC. Sans purge alignée, une page peut affirmer « en
 * cours » des heures après la fin réelle. On purge donc au moment de la
 * bascule (cron 00:05 UTC, cf. sevih-tool), au lieu d'attendre un minuteur
 * aveugle. L'ISR reste en filet de sécurité.
 *
 * Appelée par le cron DEPUIS LE RÉSEAU DOCKER INTERNE
 * (`http://outerpedia:3000/api/revalidate`) : l'app ne publie aucun port. Caddy
 * bloque en plus ce chemin côté Internet — le jeton est la troisième couche,
 * pas la seule.
 */
import { revalidatePath } from 'next/cache';
import { after, NextResponse } from 'next/server';
import { CDN_HTML_PATHS, refreshCdnHtml, type CdnHtmlPath } from '@/lib/cdn-html';
import { bannerChangedSince, loadEvents } from '@/lib/data/events';
import { serverNow } from '@/lib/time';
import { refuseUnlessBearer } from '@/lib/internal-auth';

/**
 * Routes dont le RENDU dépend de la date du jour. Y ajouter toute page qui
 * affiche « en cours / aujourd'hui » — sinon elle mentira en silence.
 */
const TIME_SENSITIVE_ROUTES = [
  // Cartes de saison (JC / WB / GR) : « en cours jusqu'au… ».
  // ET rotation Dimensional Singularity : le BOSS DU JOUR change à 00:00 UTC —
  // sans cette purge, la page servirait le boss d'hier pendant des heures.
  '/[lang]/guides/[category]',
  '/[lang]/guides/[category]/[slug]',
  // Accueil : bannières « actives aujourd'hui » (jour UTC, `lib/home.ts`).
  '/[lang]',
  // Changelog (page + flux) : une entrée PROGRAMMÉE à la date du jour n'entre
  // qu'à la régénération — sans purge, jusqu'à 24 h de retard (audit 07/09).
  '/[lang]/changelog',
  '/feed/changelog',
  // Tier lists : le titre « Month Year » (`getMonthYear`) tourne au 1er du mois.
  '/[lang]/tierlist',
  '/[lang]/[slug]',
  // Événements : statut upcoming/ongoing/ended calculé au rendu (`events.ts`).
  '/[lang]/event',
  '/[lang]/event/[slug]',
  // Coupons : statut actif / à venir / expiré calculé au rendu (`lib/home.ts`).
  '/[lang]/coupons',
] as const;

/**
 * Celles de ces pages que Cloudflare garde en cache (`CDN_HTML_PATHS`) : après
 * la purge de Next, il faut aussi vider leur copie chez Cloudflare, sinon
 * l'accueil et les tier lists d'hier y restent jusqu'à leur `s-maxage`.
 */
const TIME_SENSITIVE_CDN_PATHS: readonly CdnHtmlPath[] = [
  '/',
  '/tierlist',
  '/tierlistpve',
  '/tierlistpvp',
];

const BANNER_WINDOW_MS = 25 * 3_600_000;

export async function POST(request: Request): Promise<Response> {
  // Pas de secret = pas de revalidation. On ne dégrade PAS en route ouverte.
  const refused = refuseUnlessBearer(request, 'REVALIDATE_SECRET');
  if (refused) return refused;

  for (const route of TIME_SENSITIVE_ROUTES) revalidatePath(route, 'page');
  // Le bandeau d'événements est dans le layout, donc sur TOUTES les pages : on
  // ne les invalide que si un événement a commencé, fini ou passé un jalon
  // depuis la bascule précédente (25 h : une marge sur l'heure du cron).
  // Liste illisible : le bandeau attendra, les pages ci-dessus sont déjà invalidées.
  let banner = false;
  try {
    const now = serverNow().getTime();
    banner = bannerChangedSince(await loadEvents(), now - BANNER_WINDOW_MS, now);
  } catch (err) {
    console.error("[revalidate] bandeau d'événements non vérifié", err);
  }
  if (banner) revalidatePath('/[lang]', 'layout');
  // Chauffe et purge Cloudflare APRÈS la réponse (R-293) : `revalidatePath` ne
  // fait que mettre l'invalidation en file, Next l'applique au retour du
  // handler (app-route `finalizeResponse` → `resolvePendingRevalidations`,
  // Next 16.4.6 ; le cache ISR en mémoire marque la page expirée dans ce même
  // passage, avant l'envoi de la réponse). Chauffée dans le handler, la page
  // serait encore celle de la veille, et une visite entre la purge et le
  // retour la remettrait chez Cloudflare pour tout son `s-maxage`. Le résultat
  // va donc aux journaux du conteneur, plus dans la réponse (le cron ne la
  // lit pas : `wget -O /dev/null`).
  after(async () => {
    const cdn = await refreshCdnHtml(banner ? CDN_HTML_PATHS : TIME_SENSITIVE_CDN_PATHS);
    if (cdn.purged) console.info('[revalidate] HTML purgé chez Cloudflare.');
    else if (cdn.error !== undefined) console.warn(`[revalidate] ${cdn.error}`);
  });

  return NextResponse.json({
    revalidated: TIME_SENSITIVE_ROUTES,
    at: new Date().toISOString(),
  });
}
