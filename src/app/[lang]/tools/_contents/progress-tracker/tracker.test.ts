/**
 * Tests de la logique pure du progress tracker : resets calés sur le serveur
 * du jeu (UTC), synchro réglages ⇄ progression, cycles spéciaux (couloir
 * infini, tour céleste very hard, fabrication précise) et interprétation du
 * ancien schéma — le contrat de migration est NON NÉGOCIABLE, épinglé ici.
 */
import { describe, expect, it } from 'vitest';
import { loadTable, tablesStamp } from '@datagen/lib/tables';
import { LANGS } from '@/lib/i18n/config';
import { loadMessages } from '@/i18n';
import { getTower } from '@/lib/data/towers';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { specialRequestLimit } from '@/lib/data/stamina-costs';
import {
  PROGRESS_SPEC,
  SETTINGS_SPEC,
  EMPTY_PROGRESS,
  activeTaskIds,
  checkAndResetProgress,
  coerceProgress,
  createDefaultSettings,
  exportState,
  getNextPreciseCraftTime,
  getNextReset,
  getNextVHTUnlockTime,
  getStats,
  getTaskMaxCount,
  getVHTUnlockedPhase,
  importState,
  isPreciseCraftAvailable,
  isTaskCompleted,
  normalizeSettings,
  reconcileProgress,
  syncProgressWithSettings,
  taskBossCard,
  taskGuideLink,
  VHT_PHASE_LABELS,
  VHT_UNLOCK_DAYS,
  withCategoryToggled,
  withPreciseCraftDays,
  withPreciseCraftToggled,
  withSweepToggled,
  withTaskCount,
  type UserProgress,
  type UserSettings,
} from './tracker';
import { getShopPriorities } from '@/lib/data/shop-priorities';
import { LATE_TASK_IDS, TASK_DEFINITIONS, TASK_TYPES, defaultCategoryTaskIds } from './tasks';
import {
  isSingularityBattleDay,
  singularityAppearancesAt,
  singularityExBuffs,
  singularityGroups,
  singularityStateAt,
} from '@/lib/data/singularity';
import { playableWindowsFrom } from '@/lib/data/content-schedule';

const DAY = 86_400_000;
// Mercredi 15/07/2026 10:00 UTC (jour du mois 15 → phase VHT 3, singularité ouverte)
const WED = Date.UTC(2026, 6, 15, 10);
// Dimanche 12/07/2026 10:00 UTC
const SUN = Date.UTC(2026, 6, 12, 10);
// Lundi 13/07/2026 01:00 UTC (juste après le reset hebdo)
const MON = Date.UTC(2026, 6, 13, 1);
// Jours de combat et de récompense de la singularité : lus dans le calendrier
// de la donnée (singularity.json), jamais écrits en dur — le dimanche a déjà
// changé de camp au patch du 06/10/2026, le lundi peut suivre.
const WEEK = Array.from({ length: 7 }, (_, i) => WED + i * DAY);
const SING_ON = WEEK.find((t) => isSingularityBattleDay(t))!;
const SING_OFF = WEEK.find((t) => !isSingularityBattleDay(t))!;

function settingsWith(patch: Partial<UserSettings>): UserSettings {
  return { ...createDefaultSettings(), ...patch };
}

describe('specs de storage (contrat de migration depuis l’ancien schéma)', () => {
  it('clés, versions et clés héritées EXACTES du contrat', () => {
    expect(PROGRESS_SPEC.key).toBe('outerpedia:progress-tracker');
    expect(PROGRESS_SPEC.version).toBe(1);
    expect(PROGRESS_SPEC.legacyKeys).toEqual(['outerplane:progress']);
    expect(SETTINGS_SPEC.key).toBe('outerpedia:progress-tracker:settings');
    expect(SETTINGS_SPEC.version).toBe(1);
    expect(SETTINGS_SPEC.legacyKeys).toEqual(['outerplane:settings']);
  });
});

describe('réglages', () => {
  it('défauts : permanents + boutique/atelier activés, événementiels non', () => {
    const s = createDefaultSettings();
    expect(s.enabledTasks.daily).toContain('story-hard');
    expect(s.enabledTasks.daily).toContain('shop-daily-free-gift');
    expect(s.enabledTasks.weekly).toContain('craft-weekly-blue-stardust');
    expect(s.enabledTasks.daily).not.toContain('joint-challenge');
    expect(s.displayMode).toBe('tabs');
  });

  it('normalizeSettings : ids obsolètes écartés, permanents forcés, ordre des définitions', () => {
    const s = normalizeSettings({
      enabledTasks: {
        // désordre volontaire + id obsolète + permanent manquant (story-hard)
        daily: ['ark-raid', 'vieux-contenu-disparu', 'free-recruit-custom'],
        weekly: ['arena-battle'],
        monthly: ['skyward-tower-100'],
      },
    });
    expect(s.enabledTasks.daily).not.toContain('vieux-contenu-disparu');
    expect(s.enabledTasks.daily).toContain('story-hard');
    // ordre canonique : free-recruit-custom (1re définition) avant ark-raid
    expect(s.enabledTasks.daily.indexOf('free-recruit-custom')).toBeLessThan(
      s.enabledTasks.daily.indexOf('ark-raid'),
    );
    // les entrées boutique désactivées RESTENT désactivées
    expect(s.enabledTasks.daily).not.toContain('shop-daily-free-gift');
    // idempotence
    expect(normalizeSettings(s)).toEqual(s);
  });

  it('toute entrée boutique/atelier absente au lancement est dans LATE_TASK_IDS (R-488)', () => {
    // Liste FIGÉE, à ne jamais compléter : une nouvelle entrée va dans
    // `LATE_TASK_IDS`, sinon les réglages déjà enregistrés ne la montrent pas.
    const LAUNCH = new Set(
      `
        shop-daily-free-gift
        shop-event-jc-stamina
        shop-fp-stamina
        shop-fp-gold
        shop-fp-arena-ticket
        shop-general-effectium
        shop-arena-stamina
        shop-arena-gold
        shop-starmem-stamina
        shop-starmem-ticket
        shop-starmem-gold
        shop-starmem-arena
        shop-guild-gold
        shop-weekly-free-gift
        shop-weekly-jc-ticket
        shop-weekly-jc-armor-glunite
        shop-weekly-jc-gold
        shop-weekly-jc-present
        shop-weekly-jc-gem
        shop-weekly-general-intermediate-manual
        shop-weekly-general-basic-manual
        shop-weekly-fp-hero-piece
        shop-weekly-fp-upgrade-stone
        shop-weekly-fp-upgrade-piece
        shop-weekly-arena-basic-manual
        shop-weekly-arena-inter-manual
        shop-weekly-arena-pro-manual
        shop-weekly-starmem-inter-manual
        shop-weekly-starmem-pro-manual
        shop-weekly-starmem-ticket
        shop-weekly-starmem-transistone
        shop-weekly-survey-gem-chest
        shop-weekly-guild-basic-manual
        shop-weekly-guild-intermediate-manual
        shop-weekly-guild-professional-manual
        shop-weekly-guild-hero-piece
        craft-weekly-potentium-armor
        craft-weekly-potentium-weapon
        craft-weekly-armor-glunite
        craft-weekly-blue-stardust
        craft-weekly-blue-memory-stone
        shop-monthly-free-gift
        shop-monthly-worldboss-transistone-total
        shop-monthly-worldboss-transistone-individual
        shop-monthly-worldboss-gold
        shop-monthly-jc-refined-glunite
        shop-monthly-jc-transistone-individual
        shop-monthly-jc-transistone-total
        shop-monthly-starmem-glunite
        shop-monthly-starmem-transistone-individual
        shop-monthly-survey-basic-manual
        shop-monthly-survey-intermediate-manual
        shop-monthly-survey-professional-manual
        shop-monthly-survey-talisman
        shop-monthly-survey-recruitment-ticket
        shop-monthly-survey-free-ether
        shop-monthly-survey-transistone-individual
        shop-monthly-survey-transistone-total
        shop-monthly-survey-glunite
        craft-monthly-transistone-total
        craft-monthly-transistone-individual
      `
        .trim()
        .split(/\s+/),
    );
    const later = TASK_TYPES.flatMap((type) => [
      ...defaultCategoryTaskIds(type, 'shop'),
      ...defaultCategoryTaskIds(type, 'craft'),
    ]).filter((id) => !LAUNCH.has(id));
    expect(later.sort()).toEqual([...LATE_TASK_IDS].sort());
  });

  it('entrée de boutique ajoutée après coup : activée une fois, puis le choix tient', () => {
    const LATE = 'shop-starmem-supply-ticket';
    const full = createDefaultSettings();
    const without = (ids: string[]) => ({
      ...full.enabledTasks,
      daily: full.enabledTasks.daily.filter((id) => !ids.includes(id)),
    });
    // Réglages enregistrés avant l'ajout, une autre entrée retirée à la main.
    const before: Partial<typeof full> = {
      ...full,
      enabledTasks: without([LATE, 'shop-starmem-arena']),
    };
    delete before.offeredTasks;
    const s = normalizeSettings(before);
    expect(s).toEqual({ ...full, enabledTasks: without(['shop-starmem-arena']) });
    // Retirée ensuite : elle ne revient pas, après stockage compris.
    const off = { ...s, enabledTasks: without([LATE, 'shop-starmem-arena']) };
    expect(normalizeSettings(JSON.parse(JSON.stringify(off)))).toEqual(off);
  });

  it('getTaskMaxCount : modulé par les packs', () => {
    const base = createDefaultSettings();
    expect(getTaskMaxCount('terminus-isle', 'daily', base)).toBe(1);
    expect(
      getTaskMaxCount('terminus-isle', 'daily', settingsWith({ hasTerminusSupportPack: true })),
    ).toBe(2);
    expect(getTaskMaxCount('chaos-rift', 'daily', base)).toBe(1);
    expect(
      getTaskMaxCount('chaos-rift', 'daily', settingsWith({ buysChaosRiftExtraEntry: true })),
    ).toBe(2);
    expect(getTaskMaxCount('ark-raid', 'daily', base)).toBe(3);
    expect(
      getTaskMaxCount(
        'hypnotic-frog-hall',
        'daily',
        settingsWith({ hasVeronicaPremiumPack: true }),
      ),
    ).toBe(4);
    expect(getTaskMaxCount('story-hard', 'daily', base)).toBe(30);
  });
});

describe('disponibilité calendaire', () => {
  it('tour élémentaire masquée une fois terminée', () => {
    const done = settingsWith({ hasCompletedElementalTower: true });
    expect(activeTaskIds('daily', createDefaultSettings(), WED)).toContain('elemental-tower');
    expect(activeTaskIds('daily', done, WED)).not.toContain('elemental-tower');
  });

  it('singularité dimensionnelle : les jours de combat seulement', () => {
    const s = createDefaultSettings();
    expect(SING_ON).toBeDefined();
    expect(SING_OFF).toBeDefined();
    expect(activeTaskIds('daily', s, SING_ON)).toContain('dimensional-singularity');
    expect(activeTaskIds('daily', s, SING_OFF)).not.toContain('dimensional-singularity');
  });

  it('ad stamina masquée avec le pack premium Veronica (stamina auto-réclamée)', () => {
    const pack = settingsWith({ hasVeronicaPremiumPack: true });
    expect(activeTaskIds('daily', createDefaultSettings(), WED)).toContain('ad-stamina');
    expect(activeTaskIds('daily', pack, WED)).not.toContain('ad-stamina');
  });

  it('doppelganger masqué quand tous les héros réguliers sont en 6★', () => {
    const done = settingsWith({ hasAllRegularHeroesSixStar: true });
    expect(activeTaskIds('daily', createDefaultSettings(), WED)).toContain('defeat-doppelganger');
    expect(activeTaskIds('daily', done, WED)).not.toContain('defeat-doppelganger');
  });
});

describe('synchro réglages ⇄ progression', () => {
  it('peuple les tâches actives à zéro depuis une progression vierge', () => {
    const p = reconcileProgress(EMPTY_PROGRESS, createDefaultSettings(), WED);
    expect(p.daily['story-hard']).toEqual({ count: 0, lastUpdated: WED });
    expect(p.weekly['arena-battle']).toBeDefined();
    expect(p.monthly['skyward-tower-vhard-20']).toBeDefined();
    expect(p.lastDailyReset).toBe(WED);
  });

  it('une progression d’avant la mission de My Room : la tâche s’ajoute à zéro, le reste ne bouge pas', () => {
    const s = createDefaultSettings();
    let p = reconcileProgress(EMPTY_PROGRESS, s, WED);
    p = withTaskCount(p, 'daily', 'story-hard', 12, s, WED);
    p = withTaskCount(p, 'weekly', 'arena-battle', 7, s, WED);
    const daily = { ...p.daily };
    delete daily['my-room-stay'];
    const stored = { ...p, daily };
    const oldSettings = normalizeSettings({
      ...s,
      enabledTasks: {
        ...s.enabledTasks,
        daily: s.enabledTasks.daily.filter((id) => id !== 'my-room-stay'),
      },
    });
    const next = reconcileProgress(stored, oldSettings, WED + 60_000);
    expect(next.daily['my-room-stay']).toEqual({ count: 0, lastUpdated: WED + 60_000 });
    expect(next).toEqual({
      ...stored,
      daily: { ...daily, 'my-room-stay': next.daily['my-room-stay'] },
    });
  });

  it('re-borne le count quand un pack est désactivé', () => {
    const veronica = settingsWith({ hasVeronicaPremiumPack: true });
    let p = reconcileProgress(EMPTY_PROGRESS, veronica, WED);
    p = withTaskCount(p, 'daily', 'ark-raid', 4, veronica, WED);
    const synced = syncProgressWithSettings(p, createDefaultSettings(), WED);
    expect(synced.daily['ark-raid'].count).toBe(3);
  });

  it('écarte une tâche désactivée, la ré-ajoute à zéro si réactivée', () => {
    const s = createDefaultSettings();
    let p = reconcileProgress(EMPTY_PROGRESS, s, WED);
    p = withTaskCount(p, 'daily', 'shop-fp-stamina', 4, s, WED);
    const disabled = settingsWith({
      enabledTasks: {
        ...s.enabledTasks,
        daily: s.enabledTasks.daily.filter((id) => id !== 'shop-fp-stamina'),
      },
    });
    const without = syncProgressWithSettings(p, disabled, WED);
    expect(without.daily['shop-fp-stamina']).toBeUndefined();
    const backAgain = syncProgressWithSettings(without, s, WED);
    expect(backAgain.daily['shop-fp-stamina'].count).toBe(0);
  });
});

describe('resets', () => {
  const s = createDefaultSettings();

  it('quotidien à 00:00 UTC : dû le lendemain, pas le jour même', () => {
    let p = reconcileProgress(EMPTY_PROGRESS, s, WED);
    p = withTaskCount(p, 'daily', 'story-hard', 12, s, WED);
    // Même jour, une heure plus tard : rien ne bouge.
    expect(checkAndResetProgress(p, WED + 3_600_000).daily['story-hard'].count).toBe(12);
    // Lendemain : remise à zéro.
    const next = checkAndResetProgress(p, WED + DAY);
    expect(next.daily['story-hard'].count).toBe(0);
    expect(next.lastDailyReset).toBe(WED + DAY);
  });

  it('hebdo au lundi 00:00 UTC', () => {
    let p = reconcileProgress(EMPTY_PROGRESS, s, SUN);
    p = withTaskCount(p, 'weekly', 'arena-battle', 30, s, SUN);
    const monday = checkAndResetProgress(p, MON);
    expect(monday.weekly['arena-battle'].count).toBe(0);
    // Mardi → mercredi de la même semaine : pas de nouveau reset hebdo.
    const tue = withTaskCount(monday, 'weekly', 'arena-battle', 7, s, MON + DAY);
    expect(checkAndResetProgress(tue, MON + 2 * DAY).weekly['arena-battle'].count).toBe(7);
  });

  it('mensuel au 1er 00:00 UTC', () => {
    const endOfJune = Date.UTC(2026, 5, 30, 22);
    let p = reconcileProgress(EMPTY_PROGRESS, s, endOfJune);
    p = withTaskCount(p, 'monthly', 'skyward-tower-100', 1, s, endOfJune);
    const july = checkAndResetProgress(p, Date.UTC(2026, 6, 1, 2));
    expect(july.monthly['skyward-tower-100'].count).toBe(0);
  });

  it('reconcileProgress est idempotente à instant figé', () => {
    const p = reconcileProgress(EMPTY_PROGRESS, s, WED);
    expect(reconcileProgress(p, s, WED)).toEqual(p);
  });

  it('prochains resets', () => {
    expect(getNextReset('daily', WED)).toBe(Date.UTC(2026, 6, 16));
    expect(getNextReset('weekly', WED)).toBe(Date.UTC(2026, 6, 20)); // lundi suivant
    expect(getNextReset('monthly', WED)).toBe(Date.UTC(2026, 7, 1));
  });
});

describe('tour céleste very hard (déblocage progressif)', () => {
  it('phases débloquées les 1/8/15/22 du mois', () => {
    expect(getVHTUnlockedPhase(Date.UTC(2026, 6, 1))).toBe(1);
    expect(getVHTUnlockedPhase(Date.UTC(2026, 6, 7, 23))).toBe(1);
    expect(getVHTUnlockedPhase(Date.UTC(2026, 6, 8))).toBe(2);
    expect(getVHTUnlockedPhase(WED)).toBe(3);
    expect(getVHTUnlockedPhase(Date.UTC(2026, 6, 22))).toBe(4);
  });

  it('prochain déblocage (null quand tout est ouvert)', () => {
    expect(getNextVHTUnlockTime(Date.UTC(2026, 6, 10))).toBe(Date.UTC(2026, 6, 15));
    expect(getNextVHTUnlockTime(WED)).toBe(Date.UTC(2026, 6, 22));
    expect(getNextVHTUnlockTime(Date.UTC(2026, 6, 25))).toBeNull();
  });

  // GARDE-FOU : jours et plages recopiés à la main de `DungeonPVEGroupTemplet.OpenDayOfMonth`
  // (lignes `DM_TOWER_VERY_HARD`), que `towers.json` émet en `openDay`. Un rouge ici après
  // un patch = le calendrier du jeu a bougé : corriger `VHT_UNLOCK_DAYS` et
  // `VHT_PHASE_LABELS` dans `tracker.ts`, pas ce test.
  it('jours et plages d’étages : ceux de DungeonPVEGroupTemplet (towers.json)', () => {
    const floors = getTower('tower_very_hard')?.floors ?? [];
    const days = [...new Set(floors.flatMap((f) => (f.openDay ? [f.openDay] : [])))].sort(
      (a, b) => a - b,
    );
    expect(VHT_UNLOCK_DAYS, 'jours d’ouverture').toEqual(days);
    const ranges = days.map((day) => {
      const opened = floors.filter((f) => f.openDay === day).map((f) => f.floor);
      return `${Math.min(...opened)}-${Math.max(...opened)}`;
    });
    expect(VHT_PHASE_LABELS, 'plages d’étages par jour').toEqual(ranges);
  });
});

describe('mission de séjour de My Room', () => {
  const HAS_TABLES = !tablesStamp(['MissionTaskTemplet', 'RewardTemplet']).includes('absent');

  // GARDE-FOU : la durée du libellé est écrite à la main. Un rouge ici après un
  // patch = le dernier palier a bougé : corriger les six libellés et le guide Ether.
  it.skipIf(!HAS_TABLES)(
    'le libellé dit la durée du dernier palier, celui de l’Ether',
    async () => {
      const tiers = loadTable('MissionTaskTemplet')
        .filter((r) => r.MissionCategoryType === 'MCT_MYROOM_DAILY')
        .sort((a, b) => Number(a.Value) - Number(b.Value));
      const last = tiers.at(-1)!;
      const reward = loadTable('RewardTemplet').find((r) => r.ID === last.RewardID);
      expect(Number(reward?.Crystal)).toBeGreaterThan(0);
      for (const lang of LANGS) {
        const label = (await loadMessages(lang))['progress.task.my-room-stay'];
        expect(Number(/\((\d+)/.exec(label)?.[1]) * 60, lang).toBe(Number(last.Value));
      }
    },
  );
});

describe('fabrication précise (30 jours glissants)', () => {
  const s = createDefaultSettings();
  const base = reconcileProgress(EMPTY_PROGRESS, s, WED);

  it('bascule, indisponible 30 jours, puis à nouveau disponible', () => {
    expect(isPreciseCraftAvailable(base, WED)).toBe(true);
    const crafted = withPreciseCraftToggled(base, WED);
    expect(crafted.preciseCraft.completedAt).toBe(WED);
    expect(isPreciseCraftAvailable(crafted, WED + 29 * DAY)).toBe(false);
    expect(getNextPreciseCraftTime(crafted, WED)).toBe(WED + 30 * DAY);
    expect(isPreciseCraftAvailable(crafted, WED + 30 * DAY)).toBe(true);
    expect(withPreciseCraftToggled(crafted, WED).preciseCraft.completedAt).toBeNull();
    // Délai passé : le premier clic lance le suivant.
    const again = withPreciseCraftToggled(crafted, WED + 31 * DAY);
    expect(again.preciseCraft.completedAt).toBe(WED + 31 * DAY);
  });

  it('saisie manuelle « disponible dans N jours »', () => {
    const inFive = withPreciseCraftDays(base, 5, WED);
    expect(getNextPreciseCraftTime(inFive, WED)).toBe(WED + 5 * DAY);
    expect(withPreciseCraftDays(base, 0, WED).preciseCraft.completedAt).toBeNull();
  });
});

describe('mutations groupées et stats', () => {
  const s = createDefaultSettings();
  const base = reconcileProgress(EMPTY_PROGRESS, s, WED);

  it('withTaskCount borne entre 0 et le max effectif', () => {
    expect(withTaskCount(base, 'daily', 'story-hard', 99, s, WED).daily['story-hard'].count).toBe(
      30,
    );
    expect(withTaskCount(base, 'daily', 'story-hard', -3, s, WED).daily['story-hard'].count).toBe(
      0,
    );
    expect(withTaskCount(base, 'daily', 'inconnu', 1, s, WED)).toBe(base);
  });

  it('sweep : tout compléter, puis tout remettre à zéro', () => {
    const swept = withSweepToggled(base, s, WED);
    expect(swept.daily['story-hard'].count).toBe(30);
    expect(swept.daily['ark-raid'].count).toBe(3);
    // hors périmètre du sweep
    expect(swept.daily['free-recruit-custom'].count).toBe(0);
    const back = withSweepToggled(swept, s, WED);
    expect(back.daily['story-hard'].count).toBe(0);
  });

  it('bascule boutique par cycle', () => {
    const bought = withCategoryToggled(base, 'daily', 'shop', s, WED);
    expect(bought.daily['shop-fp-stamina'].count).toBe(4);
    expect(bought.daily['story-hard'].count).toBe(0);
  });

  it('stats : la fabrication précise compte dans le mensuel', () => {
    const stats = getStats(base, s, WED);
    expect(stats.monthly.total).toBe(Object.keys(base.monthly).length + 1);
    expect(stats.monthly.completed).toBe(0);
    const crafted = withPreciseCraftToggled(base, WED);
    expect(getStats(crafted, s, WED).monthly.completed).toBe(1);
    const swept = withSweepToggled(base, s, WED);
    expect(getStats(swept, s, WED).daily.completed).toBe(7);
  });
});

describe('interprétation de l’ancien schéma et import/export', () => {
  it('coerceProgress lit une progression héritée réelle', () => {
    const v2 = {
      daily: {
        'story-hard': {
          id: 'story-hard',
          completed: false,
          count: 12,
          maxCount: 30,
          lastUpdated: WED,
        },
        // vieux schéma « case cochée » sans count : la complétion est préservée
        'free-recruit-custom': {
          id: 'free-recruit-custom',
          completed: true,
          maxCount: 1,
          lastUpdated: WED,
        },
      },
      weekly: {
        'arena-battle': {
          id: 'arena-battle',
          completed: true,
          count: 30,
          maxCount: 30,
          lastUpdated: WED,
        },
      },
      monthly: {},
      preciseCraft: { completedAt: WED },
      lastDailyReset: WED,
      lastWeeklyReset: WED,
      lastMonthlyReset: WED,
      version: 1,
    };
    const p = coerceProgress(v2)!;
    expect(p.daily['story-hard']).toEqual({ count: 12, lastUpdated: WED });
    expect(p.daily['free-recruit-custom'].count).toBe(1);
    expect(p.weekly['arena-battle'].count).toBe(30);
    expect(p.preciseCraft.completedAt).toBe(WED);
    expect(p.lastDailyReset).toBe(WED);
  });

  it('coerceProgress refuse une forme sans daily/weekly', () => {
    expect(coerceProgress({ foo: 1 })).toBeUndefined();
    expect(coerceProgress('rien')).toBeUndefined();
  });

  it('export courant → import : aller-retour complet', () => {
    const s = settingsWith({ hasVeronicaPremiumPack: true });
    const p = withTaskCount(
      reconcileProgress(EMPTY_PROGRESS, s, WED),
      'daily',
      'ark-raid',
      4,
      s,
      WED,
    );
    const imported = importState(exportState(p, s))!;
    expect(imported.progress).toEqual(p);
    expect(imported.settings).toEqual(s);
  });

  it('import d’un export hérité (progression brute, sans réglages)', () => {
    const raw = JSON.stringify({
      daily: { 'story-hard': { completed: false, count: 3, maxCount: 30, lastUpdated: WED } },
      weekly: {},
      lastDailyReset: WED,
      lastWeeklyReset: WED,
      version: 1,
    });
    const imported = importState(raw)!;
    expect(imported.progress.daily['story-hard'].count).toBe(3);
    expect(imported.settings).toBeNull();
    expect(importState('{pas du json')).toBeNull();
  });
});

// L'Adventure License a fermé au patch du 06/10/2026 : sa tâche hebdomadaire,
// son réglage « combats par étage » et les deux lignes de sa boutique sont
// sortis des définitions. Un visiteur revient avec un état stocké qui les porte
// encore — rien ne doit planter, et aucune ligne sans définition ne doit rester.
describe('état stocké d’avant la fermeture de l’Adventure License', () => {
  const GONE = ['adventure-license', 'shop-weekly-al-proof-of-worth', 'shop-weekly-al-gem-chest'];
  const current = createDefaultSettings();
  const storedSettings = {
    ...current,
    enabledTasks: { ...current.enabledTasks, weekly: [...GONE, ...current.enabledTasks.weekly] },
    adventureLicenseCombatsPerStage: 4,
  };
  const storedProgress = {
    ...reconcileProgress(EMPTY_PROGRESS, current, WED),
    weekly: {
      ...reconcileProgress(EMPTY_PROGRESS, current, WED).weekly,
      'adventure-license': { count: 9, lastUpdated: WED },
      'shop-weekly-al-proof-of-worth': { count: 25, lastUpdated: WED },
      'shop-weekly-al-gem-chest': { count: 2, lastUpdated: WED },
    },
  };

  it('réglages : les ids disparus et le réglage licence sont écartés', () => {
    const s = normalizeSettings(storedSettings);
    for (const id of GONE) expect(s.enabledTasks.weekly).not.toContain(id);
    expect(s).not.toHaveProperty('adventureLicenseCombatsPerStage');
    expect(s).toEqual(current);
  });

  it('progression : aucune ligne fantôme, le reste de la semaine est conservé', () => {
    const s = normalizeSettings(storedSettings);
    const withArena = {
      ...storedProgress,
      weekly: { ...storedProgress.weekly, 'arena-battle': { count: 12, lastUpdated: WED } },
    };
    const view = reconcileProgress(withArena, s, WED);
    for (const id of GONE) expect(view.weekly[id]).toBeUndefined();
    expect(view.weekly['arena-battle'].count).toBe(12);
    // Les stats ne comptent que des tâches définies.
    expect(getStats(view, s, WED).weekly.total).toBe(Object.keys(view.weekly).length);
    expect(Object.keys(view.weekly).every((id) => s.enabledTasks.weekly.includes(id))).toBe(true);
  });

  it('import d’un export d’avant la fermeture : même tri', () => {
    const imported = importState(exportState(storedProgress, storedSettings as UserSettings))!;
    expect(imported.settings).toEqual(current);
    const view = reconcileProgress(imported.progress, imported.settings!, WED);
    for (const id of GONE) expect(view.weekly[id]).toBeUndefined();
  });
});

describe('Survey Hub', () => {
  const OLD = 'shop-weekly-survey-gem-chest';
  const NEW = 'shop-monthly-survey-gem-chest';
  const current = createDefaultSettings();
  /** Réglages enregistrés avant le déplacement, coffre affiché ou masqué. */
  const before = (shown: boolean) => ({
    ...current,
    offeredTasks: ['shop-starmem-supply-ticket'],
    enabledTasks: {
      ...current.enabledTasks,
      weekly: [...current.enabledTasks.weekly, ...(shown ? [OLD] : [])],
      monthly: [
        ...current.enabledTasks.monthly.filter((id) => id !== NEW),
        'shop-monthly-survey-basic-manual',
        'shop-monthly-survey-intermediate-manual',
      ],
    },
  });
  /** Coffre coché deux fois à `at`, sous l'ancienne clé. */
  const bought = (at: number): UserProgress => {
    const p = reconcileProgress(EMPTY_PROGRESS, current, at);
    const monthly = { ...p.monthly };
    delete monthly[NEW];
    return { ...p, monthly, weekly: { ...p.weekly, [OLD]: { count: 2, lastUpdated: at } } };
  };

  it('chaque ligne a la limite et le cycle du jeu (shop-priorities.json)', () => {
    const { entries } = getShopPriorities().shops.find((s) => s.key === 'survey')!;
    const lines = TASK_TYPES.flatMap((type) => Object.values(TASK_DEFINITIONS[type])).filter(
      (def) => def.shopSubcategory === 'progress.shop.survey-hub',
    );
    expect(lines).toHaveLength(8);
    for (const def of lines) {
      // « Free Ether » s'appelle « Ether » dans la boutique.
      const name = def.shopItemKey === 'Free Ether' ? 'Ether' : def.shopItemKey;
      const entry = entries.find((e) => e.name.en === name);
      expect(entry?.limit, def.id).toEqual({ count: def.maxCount, period: def.type });
    }
  });

  it('coffre passé au mois : affiché il le reste, masqué aussi, manuels retirés écartés', () => {
    expect(normalizeSettings(before(true))).toEqual(current);
    const hidden = normalizeSettings(before(false));
    expect(hidden.enabledTasks.monthly).toEqual(
      current.enabledTasks.monthly.filter((id) => id !== NEW),
    );
    // Stable après stockage, et réaffichable.
    expect(normalizeSettings(JSON.parse(JSON.stringify(hidden)))).toEqual(hidden);
  });

  it('achats déjà cochés : gardés dans le mois en cours, pas au-delà', () => {
    const s = normalizeSettings(before(true));
    const view = reconcileProgress(bought(WED), s, WED + DAY);
    expect(view.monthly[NEW].count).toBe(2);
    expect(view.weekly[OLD]).toBeUndefined();
    // Même semaine, mois suivant : jeudi 31/12 → vendredi 01/01.
    const dec31 = Date.UTC(2026, 11, 31, 10);
    const jan1 = { ...bought(dec31), lastMonthlyReset: dec31 + DAY };
    expect(reconcileProgress(jan1, s, dec31 + DAY).monthly[NEW].count).toBe(0);
    // Une case déjà touchée sous la nouvelle clé l'emporte.
    const both = { ...bought(WED), monthly: { [NEW]: { count: 1, lastUpdated: WED } } };
    expect(reconcileProgress(both, s, WED).monthly[NEW].count).toBe(1);
  });

  it('sauvegarde d’avant, importée : même reprise', () => {
    const imported = importState(exportState(bought(WED), before(true)))!;
    expect(imported.settings).toEqual(current);
    expect(reconcileProgress(imported.progress, imported.settings!, WED).monthly[NEW].count).toBe(
      2,
    );
  });
});

describe('boutiques revues le 28/12/2026', () => {
  const BASIC = 'shop-weekly-gold-basic-manual';
  const INTER = 'shop-weekly-gold-intermediate-manual';
  const PRO = 'shop-weekly-arena-pro-manual';
  const REALTIME = 'shop-weekly-realtime-arena-pro-manual';
  const OLD = [
    'shop-weekly-general-basic-manual',
    'shop-weekly-general-intermediate-manual',
    'shop-weekly-fp-upgrade-stone',
    'shop-weekly-fp-upgrade-piece',
    'shop-weekly-arena-basic-manual',
    'shop-weekly-arena-inter-manual',
  ];
  const current = createDefaultSettings();
  /** Réglages enregistrés avant : ids d'alors, moins ceux de `hidden`. */
  const before = (hidden: string[] = []) => ({
    ...current,
    offeredTasks: ['shop-starmem-supply-ticket', 'shop-monthly-survey-gem-chest'],
    enabledTasks: {
      ...current.enabledTasks,
      weekly: [
        ...current.enabledTasks.weekly.filter((id) => ![BASIC, INTER, REALTIME].includes(id)),
        ...OLD,
      ].filter((id) => !hidden.includes(id)),
    },
  });
  /** Tout l'ancien coché à `at`, manuel de l'arène à 2. */
  const bought = (at: number): UserProgress => {
    const p = reconcileProgress(EMPTY_PROGRESS, current, at);
    const weekly: UserProgress['weekly'] = { ...p.weekly, [PRO]: { count: 2, lastUpdated: at } };
    for (const id of [BASIC, INTER, REALTIME]) delete weekly[id];
    for (const id of OLD) weekly[id] = { count: 1, lastUpdated: at };
    return { ...p, weekly };
  };

  it('arène : chaque ligne a la limite et le cycle du jeu', () => {
    const { entries } = getShopPriorities().shops.find((s) => s.key === 'arena')!;
    const lines = TASK_TYPES.flatMap((type) => Object.values(TASK_DEFINITIONS[type])).filter(
      (def) => def.shopSubcategory === 'progress.shop.arena-shop',
    );
    expect(lines).toHaveLength(3);
    for (const def of lines) {
      const quantity = def.shopItemQuantity!.toLocaleString('en');
      const names = [def.shopItemKey, `${quantity} ${def.shopItemKey}`];
      const entry = entries.find((e) => names.includes(e.name.en));
      expect(entry?.limit, def.id).toEqual({ count: def.maxCount, period: def.type });
    }
  });

  it('réglages d’avant : ids retirés écartés, manuels repris, arène en temps réel proposée', () => {
    expect(normalizeSettings(before())).toEqual(current);
    const s = normalizeSettings(before([OLD[0]])).enabledTasks.weekly;
    expect(s).not.toContain(BASIC);
    expect(s).toContain(INTER);
  });

  it('cases cochées cette semaine : toujours faites, jamais 1/5', () => {
    const s = normalizeSettings(before());
    const { weekly } = reconcileProgress(bought(WED), s, WED + 60_000);
    expect(weekly[BASIC].count).toBe(5);
    expect(weekly[INTER].count).toBe(2);
    expect(weekly[PRO].count).toBe(1);
    expect(weekly[REALTIME].count).toBe(0);
    for (const id of OLD) expect(weekly).not.toHaveProperty(id);
    // Une fois reprises, elles se décochent et se recomptent à l'unité.
    const one = withTaskCount(reconcileProgress(bought(WED), s, WED), 'weekly', BASIC, 1, s, WED);
    expect(reconcileProgress(one, s, WED).weekly[BASIC].count).toBe(1);
  });

  it('cochées la semaine d’avant : à zéro', () => {
    const { weekly } = reconcileProgress(bought(WED), normalizeSettings(before()), WED + 7 * DAY);
    expect(weekly[BASIC].count).toBe(0);
    expect(weekly[INTER].count).toBe(0);
  });

  it('sauvegarde d’avant, importée : même reprise', () => {
    const { progress, settings } = importState(
      JSON.stringify({ progress: bought(WED), settings: before() }),
    )!;
    expect(settings).toEqual(current);
    expect(reconcileProgress(progress, settings!, WED).weekly[BASIC].count).toBe(5);
  });
});

describe('contenus saisonniers — auto-détection', () => {
  // Le JC est ouvert du 14 au 21 juillet ; WED (15/07) tombe dedans, SUN
  // (12/07) non. Le guild raid n'a AUCUNE fenêtre connue (entre deux saisons :
  // les tables ne portent que celles du patch courant).
  const windows = {
    'joint-challenge': [{ start: '2026-07-14T00:00:00Z', end: '2026-07-21T00:00:00Z' }],
    'guild-raid': [],
  };
  const auto = createDefaultSettings();

  it('est active par défaut, y compris pour des réglages stockés qui l’ignoraient', () => {
    expect(auto.autoSeasonalTasks).toBe(true);
    expect(normalizeSettings({ displayMode: 'tabs' }).autoSeasonalTasks).toBe(true);
  });

  it('ouvre la tâche pendant la saison SANS que la case soit cochée', () => {
    expect(auto.enabledTasks.daily).not.toContain('joint-challenge');
    expect(activeTaskIds('daily', auto, WED, windows)).toContain('joint-challenge');
  });

  it('la referme hors saison, et ignore un mode sans fenêtre connue', () => {
    expect(activeTaskIds('daily', auto, SUN, windows)).not.toContain('joint-challenge');
    expect(activeTaskIds('daily', auto, WED, windows)).not.toContain('guild-raid');
  });

  it('bascule coupée : on revient au pilotage MANUEL, calendrier ignoré', () => {
    const manual: UserSettings = { ...auto, autoSeasonalTasks: false };
    // Cochée à la main hors saison → présente quand même.
    const ticked: UserSettings = {
      ...manual,
      enabledTasks: { ...manual.enabledTasks, daily: [...manual.enabledTasks.daily, 'guild-raid'] },
    };
    expect(activeTaskIds('daily', ticked, SUN, windows)).toContain('guild-raid');
    // Non cochée pendant la saison → absente.
    expect(activeTaskIds('daily', manual, WED, windows)).not.toContain('joint-challenge');
  });

  it('n’affecte AUCUNE tâche non saisonnière (les filtres habituels tiennent)', () => {
    const ids = activeTaskIds('daily', auto, WED, windows);
    expect(ids).toContain('story-hard');
    // Singularité : ouverte un jour de combat, fermée un jour de récompense —
    // inchangé par l'auto.
    expect(activeTaskIds('daily', auto, SING_ON, windows)).toContain('dimensional-singularity');
    expect(activeTaskIds('daily', auto, SING_OFF, windows)).not.toContain(
      'dimensional-singularity',
    );
  });

  it('la progression suit : la tâche entre puis sort du suivi avec sa saison', () => {
    const live = reconcileProgress(EMPTY_PROGRESS, auto, WED, windows);
    expect(live.daily['joint-challenge']).toBeDefined();
    const closed = reconcileProgress(EMPTY_PROGRESS, auto, SUN, windows);
    expect(closed.daily['joint-challenge']).toBeUndefined();
  });
});

describe('lien vers le guide du boss en cours (choisi par l’horloge du client)', () => {
  const wb = { href: '/guides/world-boss/a', name: 'A' };
  const jc = { href: '/guides/joint-challenge/b', name: 'B' };
  const windows = {
    'world-boss': [{ start: '2026-10-20T00:00:00Z', end: '2026-10-27T00:00:00Z', guide: wb }],
    'joint-challenge': [
      { start: '2026-10-06T00:00:00Z', end: '2026-10-13T00:00:00Z', guide: jc },
      // Fenêtre ouverte mais sans guide : pas de lien.
      { start: '2026-11-03T00:00:00Z', end: '2026-11-10T00:00:00Z' },
    ],
  };
  // Mercredi 21/10/2026 : premier jour de combat de la semaine (boss d'ordre 0).
  const WED = Date.parse('2026-10-21T12:00:00Z');
  // Lundi 26/10/2026 : jour de récompense, aucun boss combattable.
  const MON = Date.parse('2026-10-26T12:00:00Z');
  const todayBoss = singularityStateAt(new Date(WED)).today!;
  const ds = { href: '/guides/dimensional-singularity/c', name: 'C' };
  const singularityGuides = { [todayBoss.monsters[0]]: ds };

  it('World Boss / Joint Challenge : le guide de la fenêtre ouverte, rien hors fenêtre', () => {
    expect(taskGuideLink('world-boss', WED, windows, {})).toEqual(wb);
    expect(taskGuideLink('world-boss', Date.parse('2026-10-27T00:00:00Z'), windows, {})).toBe(
      undefined,
    );
    expect(
      taskGuideLink('joint-challenge', Date.parse('2026-10-07T00:00:00Z'), windows, {}),
    ).toEqual(jc);
    expect(taskGuideLink('joint-challenge', WED, windows, {})).toBeUndefined();
    expect(
      taskGuideLink('joint-challenge', Date.parse('2026-11-04T00:00:00Z'), windows, {}),
    ).toBeUndefined();
  });

  it('Singularity : le guide du boss du jour, rien un jour de récompense', () => {
    expect(todayBoss.order).toBe(0);
    expect(taskGuideLink('dimensional-singularity', WED, windows, singularityGuides)).toEqual(ds);
    // Le lendemain, un autre boss : absent de la table → pas de lien.
    expect(
      taskGuideLink('dimensional-singularity', WED + DAY, windows, singularityGuides),
    ).toBeUndefined();
    expect(taskGuideLink('dimensional-singularity', MON, windows, singularityGuides)).toBe(
      undefined,
    );
  });

  it('guild raid : le guide de la fenêtre ouverte, rien hors fenêtre', () => {
    const gr = { href: '/guides/guild-raid/d#phase=p2', name: 'D' };
    const withGr = {
      ...windows,
      'guild-raid': [{ start: '2026-10-20T00:00:00Z', end: '2026-10-27T00:00:00Z', guide: gr }],
    };
    expect(taskGuideLink('guild-raid', WED, withGr, {})).toEqual(gr);
    expect(taskGuideLink('guild-raid', MON + 7 * DAY, withGr, {})).toBeUndefined();
  });

  it('guides fixes (tour Very Hard, poursuites) : toujours le même, quelle que soit l’heure', () => {
    const vht = { href: '/guides/skyward-tower/very-hard-tower', name: 'VHT' };
    const fixed = { 'skyward-tower-vhard-20': vht };
    expect(taskGuideLink('skyward-tower-vhard-20', WED, windows, {}, fixed)).toEqual(vht);
    expect(taskGuideLink('skyward-tower-vhard-20', MON, windows, {}, fixed)).toEqual(vht);
    expect(taskGuideLink('irregular-floor-3', WED, windows, {}, fixed)).toBeUndefined();
  });

  it('une tâche sans lien : undefined', () => {
    expect(taskGuideLink('story-hard', WED, windows, singularityGuides)).toBeUndefined();
  });
});

describe('fiche du boss en cours (choisie par l’horloge du client)', () => {
  const card = (name: string) => ({
    portrait: `/p/${name}.webp`,
    name,
    element: { icon: '/e.webp', name: 'E' },
    klass: { icon: '/k.webp', name: 'K' },
  });

  it('saisonnières : la fiche de la fenêtre ouverte, rien hors fenêtre (réglage manuel compris)', () => {
    // Fenêtres RÉELLES du guild raid, prises à la donnée : la première connue.
    const [gr] = playableWindowsFrom(new Date(0), 1000)['guild-raid'];
    const start = Date.parse(gr.start);
    const end = Date.parse(gr.end);
    const windows = { 'guild-raid': [{ ...gr, boss: card('main') }] };
    // Le boss principal pendant TOUTE la fenêtre (pas de bascule par phase).
    expect(taskBossCard('guild-raid', start, windows)?.card.name).toBe('main');
    expect(taskBossCard('guild-raid', end - 1, windows)?.card.name).toBe('main');
    expect(taskBossCard('guild-raid', end, windows)).toBeUndefined();
    expect(taskBossCard('guild-raid', start - 1, windows)).toBeUndefined();
    // Pas d'EX Buff hors Singularity.
    expect(taskBossCard('guild-raid', start, windows)?.exBuff).toBeUndefined();
    // Une fenêtre sans fiche (boss inconnu) : rien.
    expect(taskBossCard('world-boss', start, { 'world-boss': [gr] })).toBeUndefined();
    expect(taskBossCard('story-hard', start, windows)).toBeUndefined();
  });

  // Tables factices indexées par les VRAIS ids : une fiche par boss de la
  // rotation, un buff par id de buff — le libellé rend l'id pour le vérifier.
  const bosses = Object.fromEntries(
    singularityGroups().flatMap((g) => g.bosses.map((b) => [b.monsters[0], card(b.monsters[0])])),
  );
  const exBuffs = Object.fromEntries(
    Object.keys(singularityExBuffs()).map((id) => [id, { label: id, desc: id }]),
  );

  it('Singularity : la fiche suit le boss du jour, rien un jour de récompense', () => {
    for (let i = 0; i < 7; i++) {
      const at = SING_ON + i * DAY;
      const today = singularityStateAt(new Date(at)).today;
      const got = taskBossCard('dimensional-singularity', at, {}, bosses, exBuffs);
      if (today) expect(got?.card.name).toBe(today.monsters[0]);
      else expect(got).toBeUndefined();
    }
    expect(taskBossCard('dimensional-singularity', SING_OFF, {}, bosses, exBuffs)).toBeUndefined();
  });

  it('Singularity : l’EX Buff est celui que le jeu applique (le donjon), pas le créneau de la table', () => {
    // Un boss que la table met sur des créneaux à buffs différents.
    const sample = singularityStateAt(new Date(SING_ON)).today!;
    const monster = singularityGroups()
      .flatMap((g) => g.bosses.map((b) => b.monsters[0]))
      .find(
        (id) =>
          new Set(singularityAppearancesAt(id, new Date(SING_ON)).map((a) => a.boss.exBuff)).size >
          1,
      );
    expect(sample).toBeDefined();
    expect(monster).toBeDefined();
    const appearances = singularityAppearancesAt(monster!, new Date(SING_ON));
    for (const a of appearances) {
      const got = taskBossCard(
        'dimensional-singularity',
        Date.parse(`${a.date}T12:00:00Z`),
        {},
        bosses,
        exBuffs,
      );
      expect(got?.card.name).toBe(monster);
      expect(got?.exBuff?.label).toBe(a.boss.effectiveExBuff);
    }
    // Le même à chaque apparition (constat du 09/12/2026).
    expect(new Set(appearances.map((a) => a.boss.effectiveExBuff)).size).toBe(1);
  });

  it('Singularity : un créneau sans buff connu → fiche sans EX Buff (pas de place vide)', () => {
    const got = taskBossCard('dimensional-singularity', SING_ON, {}, bosses, {});
    expect(got?.card).toBeDefined();
    expect(got && 'exBuff' in got).toBe(false);
  });
});

describe('Chaos Rift', () => {
  it('la tâche suit les règles du mode : 1 entrée par jour, 1 achetable', () => {
    const { rules } = getChaosRift();
    expect(rules.reset).toBe('daily');
    const base = createDefaultSettings();
    expect(base.buysChaosRiftExtraEntry).toBe(false);
    expect(getTaskMaxCount('chaos-rift', 'daily', base)).toBe(rules.dailyEntries);
    expect(
      getTaskMaxCount('chaos-rift', 'daily', settingsWith({ buysChaosRiftExtraEntry: true })),
    ).toBe(rules.dailyEntries + rules.buyableEntries);
  });
});

describe('Precise Craft masquable', () => {
  it('affiché par défaut, y compris pour un réglage stocké sans le champ', () => {
    expect(createDefaultSettings().showPreciseCraft).toBe(true);
    expect(normalizeSettings({ hasTerminusSupportPack: true }).showPreciseCraft).toBe(true);
    expect(normalizeSettings({ showPreciseCraft: false }).showPreciseCraft).toBe(false);
  });

  it("le choix suit l'export et l'import", () => {
    const s = settingsWith({ showPreciseCraft: false });
    const p = reconcileProgress(EMPTY_PROGRESS, createDefaultSettings(), WED);
    expect(importState(exportState(p, s))!.settings!.showPreciseCraft).toBe(false);
  });

  it('masqué, il sort des stats mensuelles', () => {
    const p = reconcileProgress(EMPTY_PROGRESS, createDefaultSettings(), WED);
    const shown = getStats(p, createDefaultSettings(), WED).monthly;
    const hidden = getStats(p, settingsWith({ showPreciseCraft: false }), WED).monthly;
    expect(hidden.total).toBe(shown.total - 1);
  });
});

describe('Special Request : le compte suit les tables', () => {
  it.each([
    ['special-request-ecology', 'DM_RAID_1'],
    ['special-request-identification', 'DM_RAID_2'],
  ])('%s : boss du stage 13 × entrées par boss', (id, mode) => {
    const limit = specialRequestLimit(mode, 13)!;
    expect(limit).toMatchObject({ bosses: 5, dailyLimit: 6 });
    const settings = createDefaultSettings();
    expect(getTaskMaxCount(id, 'daily', settings)).toBe(limit.bosses * limit.dailyLimit);
  });

  it('un état enregistré à 6 garde son compte et se remet à zéro le lendemain', () => {
    const settings = createDefaultSettings();
    const now = Date.UTC(2026, 11, 25, 12);
    const id = 'special-request-ecology';
    const start = reconcileProgress(EMPTY_PROGRESS, settings, now);
    const stored = { ...start, daily: { ...start.daily, [id]: { count: 6, lastUpdated: now } } };
    const same = reconcileProgress(stored, settings, now);
    expect(same.daily[id].count).toBe(6);
    expect(isTaskCompleted(same.daily[id], getTaskMaxCount(id, 'daily', settings))).toBe(false);
    expect(reconcileProgress(stored, settings, now + 86_400_000).daily[id].count).toBe(0);
  });
});
