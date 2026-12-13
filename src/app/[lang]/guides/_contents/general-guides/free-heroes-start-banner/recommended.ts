/**
 * Contenu ÉDITORIAL du guide « Free Heroes & Starter Banners », ré-exporté
 * typé pour ne rien changer aux imports d'`index.tsx`. Les deux parties sont
 * des JSON ÉDITABLES dans quick (section Guides) :
 *   - `free-heroes-sources.json` : les SOURCES de héros gratuits (onglet « Free Heroes ») ;
 *   - `custom-banner-picks.json` : les picks recommandés de la Custom Banner,
 *     avec leurs raisons localisées (`picks`), et les héros du pool vus et
 *     écartés (`notRecommended` : un champ d'édition, que le site n'affiche pas ;
 *     quick signale les 3★ du pool qui ne sont dans aucune des deux listes).
 *
 * Les personnages sont désignés par NOM D'AFFICHAGE EN (clé du contenu
 * éditorial) : un nom inconnu casse le build à la résolution. La section « pas
 * encore dans la Custom Banner » ne vit PAS ici : elle se dérive du pool réel
 * (data/generated/recruit.json) dans index.tsx.
 */
import type { LocalizedText } from '@contracts';
import freeHeroesData from './free-heroes-sources.json';
import customBannerData from './custom-banner-picks.json';

export type FreeHeroEntry = {
  names: string[];
  pickType: 'one' | 'all';
  reason: LocalizedText;
};

export type FreeHeroSource = {
  source: LocalizedText;
  entries: FreeHeroEntry[];
};

export type CustomBannerPick = {
  names: string[];
  reason: LocalizedText;
};

// Free Heroes Sources — donnée éditable (JSON), typée à l'import.
export const freeHeroesSources: FreeHeroSource[] = freeHeroesData.sources as FreeHeroSource[];

// Custom Banner Picks — donnée éditable (JSON), typée à l'import.
export const customBannerPicks: CustomBannerPick[] = customBannerData.picks as CustomBannerPick[];
