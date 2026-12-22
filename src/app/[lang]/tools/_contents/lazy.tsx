'use client';

/**
 * Composants clients des outils, chacun dans SON morceau de code. Une seule
 * route (`[lang]/[slug]`) sert tous les outils, et un composant client importé
 * par une page serveur part avec la route, même derrière l'`import()` du
 * registre : chaque page d'outil chargeait le code de tous les autres.
 * `next/dynamic` dans un fichier client coupe ce lien ; le HTML reste rendu au
 * serveur.
 */
import dynamic from 'next/dynamic';

export const ComicsGallery = dynamic(() =>
  import('./4-comics/ComicsGallery').then((m) => m.ComicsGallery),
);
export const DamageCalculatorBrowser = dynamic(() =>
  import('./damage-calculator/DamageCalculatorBrowser').then((m) => m.DamageCalculatorBrowser),
);
export const GearUsageFinderBrowser = dynamic(() =>
  import('./gear-usage-finder/GearUsageFinderBrowser').then((m) => m.GearUsageFinderBrowser),
);
export const GearUsageBrowser = dynamic(() =>
  import('./gear-usage-statistics/GearUsageBrowser').then((m) => m.GearUsageBrowser),
);
export const HeroTrackerBrowser = dynamic(() =>
  import('./hero-tracker/HeroTrackerBrowser').then((m) => m.HeroTrackerBrowser),
);
export const MostUsedUnitsBrowser = dynamic(() =>
  import('./most-used-units/MostUsedUnitsBrowser').then((m) => m.MostUsedUnitsBrowser),
);
export const OstPlayer = dynamic(() => import('./ost/OstPlayer').then((m) => m.OstPlayer));
export const PatchHistoryBrowser = dynamic(() =>
  import('./patch-history/PatchHistoryBrowser').then((m) => m.PatchHistoryBrowser),
);
export const ProgressTrackerBrowser = dynamic(() =>
  import('./progress-tracker/ProgressTrackerBrowser').then((m) => m.ProgressTrackerBrowser),
);
export const PullSimulatorBrowser = dynamic(() =>
  import('./pull-simulator/PullSimulatorBrowser').then((m) => m.PullSimulatorBrowser),
);
export const TeamPlannerBrowser = dynamic(() =>
  import('./team-planner/TeamPlannerBrowser').then((m) => m.TeamPlannerBrowser),
);
export const TierListMakerBrowser = dynamic(() =>
  import('./tier-list-maker/TierListMakerBrowser').then((m) => m.TierListMakerBrowser),
);
export const WallpapersGallery = dynamic(() =>
  import('./wallpapers/WallpapersGallery').then((m) => m.WallpapersGallery),
);
