import { getT, type TranslationKey } from '@/i18n';
import { LANGUAGES, type Lang } from '@/lib/i18n/config';
import { getCatalog } from '@/lib/data/items';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { lRec } from '@/lib/i18n/localize';
import { img } from '@/lib/images';
import { durationUnits } from '@/lib/format-duration';
import { ProgressTrackerBrowser } from '../lazy';
import type { TrackerAssets, TrackerBossTables, TrackerLabels } from './contracts';
import { TASK_DEFINITIONS, TASK_TYPES } from './tasks';
import type { SeasonWindows } from './tracker';
import { playableWindowsFrom } from '@/lib/data/content-schedule';
import { listGuidesByCategory } from '@/lib/data/guides';
import {
  fixedGuideLinks,
  guildRaidGuideLinks,
  seasonBossCards,
  seasonGuideLinks,
  singularityBossCards,
  singularityExBuffLabels,
  singularityGuideLinks,
} from './guide-links';
import { serverNow } from '@/lib/time';

/**
 * Progress tracker — wrapper SERVEUR : résout TOUS les libellés (tâches,
 * hiérarchie boutique, réglages) et les items du catalogue référencés par les
 * entrées boutique/atelier (`shopItemKey` = nom EN → nom localisé + sprite).
 * L'état vit intégralement côté client (localStorage via `useStoredState`).
 */

/** Sprites des monnaies affichés en tête de sous-catégorie/onglet boutique. */
const SHOP_CURRENCY_ICONS: Record<string, string> = {
  'progress.shop.general': 'CM_Goods_Gold',
  'progress.shop.star-memory': 'TI_Item_Memory_Of_Star',
  'progress.shop.friendship-point': 'TI_Item_FriendPoint',
  'progress.shop.arena-shop': 'TI_Item_PVP_Medal',
  'progress.shop.realtime-arena': 'TI_LivePvp_Coin',
  'progress.shop.joint-challenge': 'TI_Item_BossEvent_Coin_01',
  'progress.shop.guild-shop': 'CM_Goods_Guild_Coin',
  'progress.shop.world-boss': 'TI_Item_World_Boss',
  'progress.shop.survey-hub': 'TI_Item_Research_Point',
};

export default async function ProgressTracker({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const chaosRules = getChaosRift().rules;
  const catalog = Object.values(getCatalog());

  const tasks: Record<string, string> = {};
  const shopKeys: Record<string, string> = {};
  const items: TrackerAssets['items'] = {};

  for (const type of TASK_TYPES) {
    for (const def of Object.values(TASK_DEFINITIONS[type])) {
      if (!def.shopItemKey) tasks[def.id] = t(`progress.task.${def.id}` as TranslationKey);
      for (const key of [def.shopCategory, def.shopSubcategory, def.shopTab]) {
        if (key && !shopKeys[key]) shopKeys[key] = t(key as TranslationKey);
      }
      if (def.shopItemKey && !items[def.shopItemKey]) {
        const entry = catalog.find((e) => e.name.en === def.shopItemKey);
        items[def.shopItemKey] = entry
          ? {
              name: (entry.name as Record<string, string>)[lang] ?? entry.name.en,
              icon: img.item(entry.icon),
            }
          : { name: def.shopItemKey, icon: null };
      }
    }
  }

  const labels: TrackerLabels = {
    tasks,
    shopKeys,
    cycles: {
      daily: t('progress.daily'),
      weekly: t('progress.weekly'),
      monthly: t('progress.monthly'),
    },
    cycleTasks: {
      daily: t('progress.dailyTasks'),
      weekly: t('progress.weeklyTasks'),
      monthly: t('progress.monthlyTasks'),
    },
    categories: {
      task: t('progress.category.tasks'),
      craft: t('progress.category.craft'),
      shop: t('progress.category.shop'),
    },
    settingsTabs: {
      display: t('progress.settings.tab.display'),
      game: t('progress.settings.tab.game'),
      content: t('progress.settings.tab.content'),
      craft: t('progress.settings.tab.craft'),
      shop: t('progress.settings.tab.shop'),
    },
    settings: t('progress.settings'),
    settingsTitle: t('progress.settingsTitle'),
    exportImport: t('progress.exportImport'),
    resetAll: t('progress.resetAll'),
    resetConfirm: t('progress.resetConfirm'),
    resetsIn: t('progress.resetsIn'),
    duration: durationUnits(t),
    export: t('progress.export'),
    import: t('progress.import'),
    copyToClipboard: t('progress.copyToClipboard'),
    copied: t('common.copied'),
    copyFailed: t('progress.copyFailed'),
    exportDesc: t('progress.exportDesc'),
    pasteHere: t('progress.pasteHere'),
    importButton: t('progress.importButton'),
    importError: t('progress.importError'),
    syncOk: t('progress.syncOk'),
    syncEmpty: t('progress.syncEmpty'),
    syncFailed: t('progress.syncFailed'),
    syncRefused: t('progress.syncRefused'),
    locale: LANGUAGES[lang].htmlLang,
    importConfirm: t('progress.importConfirm'),
    close: t('progress.close'),
    noTasks: t('progress.noTasks'),
    optionalContentDesc: t('progress.optionalContentDesc'),
    preciseCraft: t('progress.preciseCraft'),
    preciseCraftItem: t('progress.preciseCraftItem'),
    preciseCraftTimerDesc: t('progress.preciseCraftTimerDesc'),
    showPreciseCraft: t('progress.showPreciseCraft'),
    showPreciseCraftDesc: t('progress.showPreciseCraftDesc'),
    daysRemaining: t('progress.daysRemaining'),
    availableIn: t('progress.availableIn'),
    availableNow: t('progress.availableNow'),
    vhtFloors: t('progress.vht.floors'),
    vhtNextUnlock: t('progress.vht.nextUnlock'),
    terminusSupportPack: t('progress.terminusSupportPack'),
    terminusSupportPackDesc: t('progress.terminusSupportPackDesc'),
    chaosRiftExtraEntry: t('progress.chaosRiftExtraEntry'),
    // Coût et monnaie de l'entrée achetable lus dans la donnée du mode.
    chaosRiftExtraEntryDesc: t('progress.chaosRiftExtraEntryDesc', {
      cost: String(chaosRules.buyCost),
      currency: lRec(chaosRules.buyAssetName, lang),
    }),
    veronicaPremiumPack: t('progress.veronicaPremiumPack'),
    veronicaPremiumPackDesc: t('progress.veronicaPremiumPackDesc'),
    elementalTowerCompleted: t('progress.elementalTowerCompleted'),
    elementalTowerCompletedDesc: t('progress.elementalTowerCompletedDesc'),
    allRegularHeroesSixStar: t('progress.allRegularHeroesSixStar'),
    allRegularHeroesSixStarDesc: t('progress.allRegularHeroesSixStarDesc'),
    displayMode: t('progress.displayMode'),
    displayModeDesc: t('progress.displayModeDesc'),
    displayModeTabs: t('progress.displayModeTabs'),
    displayModeSinglePage: t('progress.displayModeSinglePage'),
    completeAll: t('progress.completeAll'),
    stepAdd: t('progress.stepAdd'),
    stepRemove: t('progress.stepRemove'),
    sweepAll: t('progress.sweepAll'),
    craftSettingsDesc: t('progress.craftSettingsDesc'),
    shopSettingsDesc: t('progress.shopSettingsDesc'),
    dangerZone: t('progress.dangerZone'),
    clearData: t('progress.clearData'),
    clearDataDesc: t('progress.clearDataDesc'),
    clearDataConfirm: t('progress.clearDataConfirm'),
    autoSeasonal: t('progress.autoSeasonal'),
    autoSeasonalDesc: t('progress.autoSeasonalDesc'),
    autoSeasonalLive: t('progress.autoSeasonalLive'),
    autoSeasonalOff: t('progress.autoSeasonalOff'),
    guideLink: t('progress.task.guide_link'),
  };

  const assets: TrackerAssets = {
    navSettings: img.navIcon('CM_Agit_Facility'),
    navExport: img.navIcon('CM_Agit_Retention'),
    navReset: img.navIcon('CM_Guild_Management'),
    navCraft: img.navIcon('CM_Agit_Crafting'),
    shopIcons: Object.fromEntries(
      Object.entries(SHOP_CURRENCY_ICONS).map(([key, icon]) => [key, img.item(icon)]),
    ),
    items,
  };

  // Contenus saisonniers : on envoie les BORNES des fenêtres jouables, pas un
  // « c'est ouvert » calculé ici — le client les compare à son horloge, donc
  // l'auto-détection reste juste même sur une page servie depuis le cache.
  const windows = playableWindowsFrom(serverNow());
  // Le guide et la fiche du boss de chaque fenêtre, ceux de chaque boss de
  // Singularity, l'EX Buff par id de buff et les guides fixes sont des
  // DONNÉES STABLES : le client choisit l'entrée « en cours » avec son horloge.
  const seasonWindows: SeasonWindows = {
    'joint-challenge': seasonBossCards(
      'joint-challenge',
      seasonGuideLinks(
        'joint-challenge',
        windows['joint-challenge'],
        listGuidesByCategory('joint-challenge'),
        lang,
      ),
      lang,
      t,
    ),
    'guild-raid': seasonBossCards(
      'guild-raid',
      guildRaidGuideLinks(windows['guild-raid'], listGuidesByCategory('guild-raid'), lang),
      lang,
      t,
    ),
    'world-boss': seasonBossCards(
      'world-boss',
      seasonGuideLinks(
        'world-boss',
        windows['world-boss'],
        listGuidesByCategory('world-boss'),
        lang,
      ),
      lang,
      t,
    ),
  };
  const bossTables: TrackerBossTables = {
    fixedGuides: fixedGuideLinks(lang),
    singularityGuides: singularityGuideLinks(listGuidesByCategory('dimensional-singularity'), lang),
    singularityBosses: singularityBossCards(lang, t),
    singularityExBuffs: singularityExBuffLabels(lang, t),
  };

  return (
    <ProgressTrackerBrowser
      labels={labels}
      assets={assets}
      seasonWindows={seasonWindows}
      bossTables={bossTables}
    />
  );
}
