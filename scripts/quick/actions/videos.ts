import { resolveVideo } from '@/lib/admin/video-add';
import { fetchMeta, searchOfficial } from '@/lib/admin/youtube';
import { journal } from './common';

// --------------------------------------------------------------- vidéos ------

// Une vidéo s'ajoute là où elle vit : dans la Fiche d'un perso (carte Vidéos),
// dans le sous-onglet Vidéos d'un guide. Les deux pages cherchent sur la chaîne
// officielle et résolvent une URL par ces deux LECTURES ; la liste, elle, part
// avec leur « Enregistrer » (`saveCharacterSheet`, `saveGuide`).

export const VIDEO_META_PATH = 'data/generated/video-meta.json';

export const searchVideos = (query: string) => searchOfficial(query);

/**
 * La vidéo d'une URL ou d'un id — rien n'est écrit. YouTube : ses métadonnées
 * lues de l'API ; Twitch et Bilibili : le `title` saisi, sans appel réseau.
 */
export const videoMeta = (input: unknown, title?: unknown) => resolveVideo(input, fetchMeta, title);

/**
 * Le cache `video-meta.json` après une écriture qui a touché des vidéos
 * (Schema.org exige `uploadDate`, jamais écrit à la main) : `true` s'il a été
 * rafraîchi — il part alors dans le commit. Un échec (YouTube injoignable) est
 * dit au journal et n'arrête rien : le curé est déjà écrit et doit être
 * committé, `pnpm datagen:video-meta` rattrapera le cache.
 */
export async function refreshVideoCache(
  refresh: () => Promise<void>,
  j: ReturnType<typeof journal>,
): Promise<boolean> {
  j.doing('rafraîchissement du cache video-meta');
  try {
    await refresh();
  } catch (e: unknown) {
    j.done(
      `cache video-meta NON rafraîchi (${e instanceof Error ? e.message : String(e)}) — \`pnpm datagen:video-meta\` le rattrapera.`,
    );
    return false;
  }
  j.done('cache video-meta rafraîchi.');
  return true;
}
