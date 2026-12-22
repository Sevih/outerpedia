import { NotFoundView } from '@/components/layout/NotFoundView';
import { getRequestLang } from '@/lib/i18n/server';

/**
 * 404 localisée d'un `notFound()`, rendue DANS le layout `[lang]` (header/footer présents).
 * Sans ce fichier, chaque `notFound()` du site (slug de perso inconnu, vieux
 * vieux lien, outil non porté…) rendait la page par défaut de Next : anglais
 * seul, sans navigation, aucun chemin de retour.
 *
 * Une not-found ne reçoit PAS les params du segment (limite App Router) : la
 * langue vient du store à portée requête posé par le layout
 * (`setRequestLang`/`getRequestLang`) — repli langue par défaut si un rendu
 * arrivait hors de ce cadre.
 */
export default function NotFound() {
  const lang = getRequestLang();
  return <NotFoundView lang={lang} />;
}
