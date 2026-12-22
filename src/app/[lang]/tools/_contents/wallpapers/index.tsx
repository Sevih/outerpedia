import { getT, type TranslationKey } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { getWallpapers } from '@/lib/data/wallpapers';
import { getGameVersion } from '@/lib/data/game-version';
import { wallpaperTabs } from './tabs';
import { WallpapersGallery } from './WallpapersGallery';

/** Ordre d'affichage des catégories (Emotes, émoticônes de chat, en dernier). */
const CATEGORY_ORDER = [
  'Outerpedia',
  'HeroFullArt',
  'Cutin',
  'Full:Scenario',
  'Full:Events',
  'Full:Others',
  'Banner',
  'Art',
  'Emotes',
] as const;

/**
 * Wallpapers — wrapper SERVEUR : résout les libellés i18n et l'ordre des
 * catégories (seules les non vides sont exposées : les catégories du pool jeu
 * apparaissent une fois l'extraction worker passée), puis passe le tout à la
 * galerie client. Données : `wallpapers.json` (générateur `datagen:build`).
 *
 * Onglets « New » (premier) et « Archivés » (dernier) : cf. `wallpaperTabs`.
 */
export default async function Wallpapers({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const tabs = wallpaperTabs(getWallpapers(), CATEGORY_ORDER, getGameVersion());
  const data = Object.fromEntries(tabs.map(({ key, items }) => [key, items]));
  const categories = tabs.map(({ key, items }) => ({
    key,
    label: t(`wallpapers.cat.${key}` as TranslationKey),
    count: items.length,
  }));

  return (
    <WallpapersGallery
      data={data}
      categories={categories}
      strings={{
        description: t('wallpapers.description'),
        download: t('wallpapers.download'),
        disclaimer1: t('wallpapers.disclaimer.line1'),
        disclaimer2: t('wallpapers.disclaimer.line2'),
        contactLink: t('wallpapers.contactLink'),
        archivedNote: t('wallpapers.archivedNote'),
        close: t('common.close'),
        previous: t('common.previous'),
        next: t('common.next'),
      }}
    />
  );
}
