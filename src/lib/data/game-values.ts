/**
 * Registre des VALEURS DU JEU citables dans un texte par le tag `{V/<clé>}`
 * (cf. `docs/audit/tag-valeur-V.md`). Une clé par fait, mappée vers sa table de
 * `data/generated` et son calcul : le test parcourt toutes les clés, un rouge
 * dit qu'une table a changé de forme. Tables lisibles (liste fermée) :
 * `transcend.json`, `hero-growth.json`, `equipment/enhance.json`,
 * `equipment/breakLimits.json`, `game-config.json`, `ether-income.json`,
 * `stamina-costs.json`, `recruit.json`. Chaque clé cite le guide (et la ligne au
 * 12/12, guide `en`) qui écrit ce fait en dur.
 */
import type { Lang } from '@/lib/i18n/config';
import { getTranscend } from '@/lib/data/transcend';
import { getHeroGrowth } from '@/lib/data/hero-growth';
import { getEnhanceRules } from '@/lib/data/equipment-enhance';
import { getBreakLimits } from '@/lib/data/equipment-break-limits';
import { getGameConfig } from '@/lib/data/game-config';
import { etherAmount, etherAntiparticle, etherCheckin } from '@/lib/data/ether-income';
import {
  irregularChaseStamina,
  specialRequestLimit,
  specialRequestStamina,
  storyHardLimitedBoss,
} from '@/lib/data/stamina-costs';
import { getRecruitKind } from '@/lib/data/recruit';
import { getEquipmentSets } from '@/lib/data/equipment-sets';

type GameValueFormat = 'number' | 'percent';

interface GameValue {
  /** `undefined` : la table n'a plus la forme attendue (rendu rouge). */
  get: () => number | undefined;
  format: GameValueFormat;
}

/** Paliers de transcendance d'un héros de rareté de base 3. */
const star3 = () => getTranscend().byStar['3'];
/** Expansion de niveau 100 → 120 ; même barème pour les trois raretés. */
const limitBreak = () => getHeroGrowth().limitBreak['1'];

/** Valeur commune à toutes les lignes, `undefined` si elles divergent. */
function common(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.every((v) => v === values[0]) ? values[0] : undefined;
}

/** Paliers de Breakthrough (T1 à T4) : facteurs par palier, communs à toutes les pièces. */
const breakFactors = () => Object.values(getBreakLimits()).map((b) => b.factors);

/**
 * Saisons de Story Hard dont les boss limités entrent dans le « Sweep All » de l'onglet Story Hard
 * (SYS_ALL_CLEAR_SPECIAL_STORY_DUNGEON_01 : « the highest stages that grant points ») : 1 à 3, six
 * boss au 802. La saison 4 n'y est pas (capture de sevih, 13/12 12:33).
 */
const STORY_HARD_SWEEP_SEASONS = [1, 2, 3];

const storyHardSweep = () => STORY_HARD_SWEEP_SEASONS.map(storyHardLimitedBoss);

/** Les trois saisons du sweep, ou `undefined` si l'une manque à la table. */
function storyHardSweepAll() {
  const b = storyHardSweep().filter((x) => x !== undefined);
  return b.length === STORY_HARD_SWEEP_SEASONS.length ? b : undefined;
}

/** Stamina par jour d'un stage de Special Request : boss × entrées par jour × coût. */
function specialRequestDaily(mode: string, stage: number): number | undefined {
  const l = specialRequestLimit(mode, stage);
  const cost = specialRequestStamina(mode, stage);
  return l && cost !== undefined ? l.bosses * l.dailyLimit * cost : undefined;
}

/** Somme d'une liste où un `undefined` rend `undefined`. */
function sumOf(values: (number | undefined)[]): number | undefined {
  return values.every((v): v is number => v !== undefined)
    ? values.reduce((a, b) => a + b, 0)
    : undefined;
}

/**
 * Speed Set (equipment/sets.json) : le seul set dont le bonus 4 pièces de base est une stat
 * `speed` ; `undefined` s'il n'y en a pas exactement un. Paliers : 0 = base, 1 = amélioré
 * (appliqué à partir du T4 de Breakthrough, EquipmentDetail).
 */
function speedSet() {
  const found = Object.values(getEquipmentSets()).filter(
    (s) => s.tiers[0]?.['4p']?.stat === 'speed' && !s.tiers[0]?.['4p']?.buff,
  );
  return found.length === 1 ? found[0] : undefined;
}

/** Valeur d'un effet de set formaté (« 13% ») en nombre, `undefined` sinon. */
function setPercent(value: string | undefined): number | undefined {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(value ?? '');
  return m ? Number(m[1]) : undefined;
}

/** Common d'une liste où un `undefined` rend `undefined`. */
function commonOf(values: (number | undefined)[]): number | undefined {
  return values.every((v): v is number => v !== undefined) ? common(values) : undefined;
}

/** Tentative d'Irregular Pursuit en Very Hard (difficulté 3), daily-stamina/labels.ts:92. */
const pursuitVeryHard = (role: 'owner' | 'join', attempt: number): GameValue => ({
  get: () => irregularChaseStamina(3, role, attempt),
  format: 'number',
});

/** Jours d'un mois, comme le guide Ether (« Monthly ≈×30 », ether-income/labels.ts:136). */
const DAYS_PER_MONTH = 30;

/** Ether d'une présence ramené à `days` jours (400 sur 15 jours → 800 sur 30). */
function checkinOver(id: string, days: number): number | undefined {
  const c = etherCheckin(id);
  return c ? Math.round((c.ether * days) / c.cycleDays) : undefined;
}

export const GAME_VALUES: Record<string, GameValue> = {
  // --- Héros : transcendance, Limit Break, affinité ----------------------
  // Pièces pour débloquer un héros 3★ sans le recruter (premier palier) :
  // beginner-faq/content.ts:209 ; terminology/labels.ts:658.
  'transcend-3star-unlock-pieces': { get: () => star3()?.[0]?.materials, format: 'number' },
  // Pièces des paliers suivants (4★ à 6★), le déblocage exclu : beginner-faq/content.ts:217.
  'transcend-3star-steps-pieces': {
    get: () => {
      const steps = star3();
      if (!steps || steps.length < 2) return undefined;
      return steps.slice(1).reduce((sum, s) => sum + s.materials, 0);
    },
    format: 'number',
  },
  // Pièces d'un palier de transcendance après le déblocage (150, communes à tous) :
  // terminology/labels.ts:658.
  'transcend-3star-step-pieces': {
    get: () => common((star3() ?? []).slice(1).map((s) => s.materials)),
    format: 'number',
  },
  // Étoiles max (6★, l'étoile affichée du dernier palier) : terminology/labels.ts:250, :658, :885.
  'transcend-max-star': { get: () => star3()?.at(-1)?.showStar, format: 'number' },
  // Pièces que rend un héros 3★ en double (GameConfigTemplet CHARACTER_PIECE_3) :
  // terminology/labels.ts:658, :877.
  'transcend-3star-dupe-pieces': {
    get: () => getGameConfig('CHARACTER_PIECE_3'),
    format: 'number',
  },
  // Niveau à partir duquel le Limit Break s'ouvre (100) : heroes-growth/labels.ts:180 ;
  // terminology/labels.ts:250, :666. Pour le niveau max (120), voir `character-max-level`.
  // Aussi le niveau de l'Unlimited Restaurant Voucher (heroes-growth/labels.ts:170) : sa vraie
  // source est l'objet (ItemTemplet 20005, MaterialValue 100, non extrait), même valeur au 13/12.
  'limit-break-from-level': { get: () => limitBreak()?.[0]?.fromLevel, format: 'number' },
  // Niveau d'affinité max (longueur de la courbe, niveau 1 à n) : heroes-growth/labels.ts:281.
  'affinity-max-level': {
    get: () => getHeroGrowth().affinityCurve.length || undefined,
    format: 'number',
  },
  // Niveau d'affinité qui débloque l'EE (ItemTemplet.TrustLevelLimit, commun à tous les EE) :
  // heroes-growth/labels.ts:256, :265 (niveau atteint d'un coup par l'objet d'affinité max).
  'ee-affinity-level': { get: () => getHeroGrowth().eeAffinityLevel, format: 'number' },
  // Points d'affinité cumulés pour ce niveau (courbe indexée du niveau 1) : heroes-growth/labels.ts:256.
  'affinity-points-ee-unlock': {
    get: () => {
      const g = getHeroGrowth();
      return g.eeAffinityLevel > 0 ? g.affinityCurve[g.eeAffinityLevel - 1] : undefined;
    },
    format: 'number',
  },

  // --- Équipement ---------------------------------------------------------
  // Niveau d'amélioration max : gear/labels.ts:154, :344, :571, :587, :619 ;
  // heroes-growth/labels.ts:503 ; terminology/labels.ts:544.
  'gear-max-enhance': { get: () => getEnhanceRules().maxEnhance, format: 'number' },
  // Max après Singularity Ascension (+10 + niveaux ajoutés) : gear/labels.ts:154,
  // :344, :571, :627, :662, :679 ; heroes-growth/labels.ts:503 ; terminology/labels.ts:544, :885.
  'gear-singularity-max-enhance': {
    get: () => {
      const r = getEnhanceRules();
      const add = r.singularity?.addLevels;
      return typeof add === 'number' ? r.maxEnhance + add : undefined;
    },
    format: 'number',
  },
  // Paliers d'amélioration ajoutés par l'Ascension (« across 5 steps ») : gear/labels.ts:662.
  'gear-singularity-steps': {
    get: () => getEnhanceRules().singularity?.steps.length,
    format: 'number',
  },
  // Premier niveau gagné par l'Ascension (+11), titre « Enhancement +11 → +15 » : gear/labels.ts:651.
  'gear-singularity-first-level': {
    get: () => getEnhanceRules().singularity?.steps[0]?.to,
    format: 'number',
  },
  // Niveau de départ du dernier palier (+14, « +14 → +15 ») : gear/labels.ts:687, :727. La table
  // ne lie pas le bonus effect à un palier (bloc `bonuses` à part) : « le bonus tombe au dernier
  // palier » reste ce que dit le guide.
  'gear-singularity-last-step-from': {
    get: () => getEnhanceRules().singularity?.steps.at(-2)?.to,
    format: 'number',
  },
  // Tier max de Breakthrough (T4) : gear/labels.ts:162, :476, :500 ;
  // heroes-growth/labels.ts:535 ; terminology/labels.ts:560.
  'gear-max-tier': { get: () => common(breakFactors().map((f) => f.length)), format: 'number' },
  // Stat principale par tier (+5 %) : gear/labels.ts:500 ; heroes-growth/labels.ts:535 ;
  // terminology/labels.ts:560.
  'gear-tier-main-stat-percent': {
    get: () => {
      const f = common(breakFactors().flat());
      return f === undefined ? undefined : Math.round(f * 10000) / 100;
    },
    format: 'percent',
  },

  // --- Constantes du jeu (game-config.json) -------------------------------
  // Niveau max d'un héros (MAX_CHARACTER_LEVEL), atteint par le Limit Break :
  // heroes-growth/labels.ts:180 ; terminology/labels.ts:250, :666. Seule clé du niveau
  // max (R-099) : la constante du jeu fixe le plafond, le dernier palier de
  // hero-growth.limitBreak n'en est qu'une conséquence.
  'character-max-level': { get: () => getGameConfig('MAX_CHARACTER_LEVEL'), format: 'number' },
  // Stamina de l'Exploration de Terminus Isle (EXPLORATION_REQUIRE_STAMINA) :
  // daily-stamina/labels.ts:68 (« 30 Stamina/day »).
  'exploration-stamina': {
    get: () => getGameConfig('EXPLORATION_REQUIRE_STAMINA'),
    format: 'number',
  },
  // Durée d'accumulation max du générateur d'antiparticules sans amélioration,
  // en heures (AETHER_BASIC_TIME est en minutes) : ether-income/labels.ts:351 (« 2×12h »).
  'antiparticle-base-cap-hours': {
    get: () => {
      const min = getGameConfig('AETHER_BASIC_TIME');
      return min === undefined ? undefined : min / 60;
    },
    format: 'number',
  },
  // Durabilité max d'un Reactor ou Module (CHAOS_EQUIP_MAX_DURABILITY) : gear/labels.ts:1514.
  'chaos-gear-max-durability': {
    get: () => getGameConfig('CHAOS_EQUIP_MAX_DURABILITY'),
    format: 'number',
  },

  // --- Revenus d'Ether (ether-income.json) --------------------------------
  // Montants du calculateur, ether-income/data.ts (ligne citée) ; écarts signalés à coord le 13/12.
  'ether-daily-missions': { get: () => etherAmount('daily.missions'), format: 'number' }, // :28
  'ether-daily-free-pack': { get: () => etherAmount('daily.freePack'), format: 'number' }, // :30
  // :31 (le calculateur tape 30) ; `null` dans la table = pas de mission d'événement
  // (source facultative, R-086) → rouge.
  'ether-daily-mission-event': {
    get: () => etherAmount('daily.missionEvent'),
    format: 'number',
  },
  // :32, générateur d'antiparticules par jour (le calculateur tape 78), pour un compte au
  // niveau max lu par datagen (70) et des heures entières : 24 h × Ether par heure.
  // Sans amélioration (relevé toutes les 12 h, « 2×12h » de labels.ts:351) :
  'ether-daily-antiparticle-base': {
    get: () => {
      const a = etherAntiparticle();
      return a ? a.basePerHour * 24 : undefined;
    },
    format: 'number',
  },
  // Au dernier palier d'amélioration (base + chaque palier). C'est la clé que cite le guide
  // Ether (sevih, 13/12 09:42 : « generateur full ») ; au remplacement du texte, le libellé
  // « (2×12h) » de labels.ts:351 devra changer (un générateur amélioré accumule 18 h) :
  // travail du chantier guides.
  'ether-daily-antiparticle-max': {
    get: () => {
      const a = etherAntiparticle();
      return a ? (a.basePerHour + a.upgradesPerHour.reduce((s, u) => s + u, 0)) * 24 : undefined;
    },
    format: 'number',
  },
  'ether-weekly-free-pack': { get: () => etherAmount('weekly.freePack'), format: 'number' }, // :40
  'ether-weekly-missions': { get: () => etherAmount('weekly.missions'), format: 'number' }, // :42
  // :43, présence de guilde ramenée à 7 jours.
  'ether-weekly-guild-checkin': {
    get: () => checkinOver('weekly.guildCheckin', 7),
    format: 'number',
  },
  // Duels quotidiens de l'arène, mission My Room, maximum mensuel du Survey Hub ; missions de la
  // Singularity par semaine, puis missions du Joint Challenge par mois :
  // ether-income/data.ts.
  'ether-daily-arena': { get: () => etherAmount('daily.arena'), format: 'number' },
  'ether-daily-my-room': { get: () => etherAmount('daily.myRoom'), format: 'number' },
  'ether-monthly-survey-hub': { get: () => etherAmount('monthly.surveyHub'), format: 'number' },
  'ether-weekly-singularity-missions': {
    get: () => etherAmount('weekly.singularityMissions'),
    format: 'number',
  },
  'ether-monthly-joint-mission': {
    get: () => etherAmount('monthly.jointMission'),
    format: 'number',
  },
  'ether-monthly-free-pack': { get: () => etherAmount('monthly.freePack'), format: 'number' }, // :48
  // :50, présence mensuelle (400 sur 15 jours) ramenée à 30 jours (le calculateur tape 750).
  'ether-monthly-checkin': {
    get: () => checkinOver('monthly.checkin', DAYS_PER_MONTH),
    format: 'number',
  },

  // --- Coûts en Stamina (stamina-costs.json), guide daily-stamina/labels.ts ---
  // Special Request : DM_RAID_1 = « Special Request: Ecology Study » (SYS_RAID_1_TITLE),
  // les boss d'armure (CLG_Raid_Armor_*), R-107. Stage 12, trois boss
  // (« Farm Stage 12 Armor Bosses… Costs 36 Stamina per 3 bosses ») : :164, :172.
  'special-request-ecology-study-stage-12-stamina-3-runs': {
    get: () => {
      const v = specialRequestStamina('DM_RAID_1', 12);
      return v === undefined ? undefined : v * 3;
    },
    format: 'number',
  },
  // Stage 13, par run, commun aux deux modes (16) : :273 et :328.
  'special-request-stage-13-stamina': {
    get: () =>
      commonOf([specialRequestStamina('DM_RAID_1', 13), specialRequestStamina('DM_RAID_2', 13)]),
    format: 'number',
  },
  // Stage 13, par jour (boss × entrées × coût, 5 × 6 × 16), commun aux deux modes : :273, :328.
  'special-request-stage-13-daily-stamina': {
    get: () =>
      commonOf([specialRequestDaily('DM_RAID_1', 13), specialRequestDaily('DM_RAID_2', 13)]),
    format: 'number',
  },
  // Total de base du guide (:156) : Identification (DM_RAID_2, stage 13) + Exploration de
  // Terminus Isle + sweep Origin Hard ; puis avec Ecology Study (DM_RAID_1, stage 13) en plus
  // (sevih, 13/12 12:33 : « Oui, 810 et 1 290 »).
  'daily-stamina-baseline': {
    get: () =>
      sumOf([
        specialRequestDaily('DM_RAID_2', 13),
        getGameConfig('EXPLORATION_REQUIRE_STAMINA'),
        GAME_VALUES['story-hard-sweep-daily-stamina'].get(),
      ]),
    format: 'number',
  },
  'daily-stamina-baseline-with-ecology': {
    get: () =>
      sumOf([GAME_VALUES['daily-stamina-baseline'].get(), specialRequestDaily('DM_RAID_1', 13)]),
    format: 'number',
  },
  // Irregular Pursuit, Very Hard, par tentative sur un même boss : :92 (« 20 Stamina/run »
  // ne vaut que pour une tentative sur trois, R-102). finder = qui a trouvé le boss, sa
  // première tentative est gratuite (finder-attempt-1 vaut 0) ; joiner = qui le rejoint.
  'irregular-pursuit-very-hard-finder-attempt-1': pursuitVeryHard('owner', 0),
  'irregular-pursuit-very-hard-finder-attempt-2': pursuitVeryHard('owner', 1),
  'irregular-pursuit-very-hard-finder-attempt-3': pursuitVeryHard('owner', 2),
  'irregular-pursuit-very-hard-joiner-attempt-1': pursuitVeryHard('join', 0),
  'irregular-pursuit-very-hard-joiner-attempt-2': pursuitVeryHard('join', 1),
  'irregular-pursuit-very-hard-joiner-attempt-3': pursuitVeryHard('join', 2),
  // Sweep Origin Hard (« Sweep All », onglet Story Hard), ligne du sweep : :299. Boss des saisons
  // 1 à 3 (un par chapitre listé), entrées par jour et Stamina par entrée, communes aux trois
  // saisons, puis le total par jour (boss × entrées × coût).
  'story-hard-sweep-bosses': {
    get: () => storyHardSweepAll()?.reduce((n, b) => n + b.episodes.length, 0),
    format: 'number',
  },
  'story-hard-sweep-entries': {
    get: () => commonOf(storyHardSweep().map((b) => b?.dailyLimit)),
    format: 'number',
  },
  'story-hard-sweep-stamina': {
    get: () => commonOf(storyHardSweep().map((b) => b?.stamina)),
    format: 'number',
  },
  'story-hard-sweep-daily-stamina': {
    get: () =>
      storyHardSweepAll()?.reduce((n, b) => n + b.stamina * b.dailyLimit * b.episodes.length, 0),
    format: 'number',
  },

  // --- Sets d'armure (equipment/sets.json), guide stats/labels.ts -------
  // Bonus 2 pièces du Speed Set au palier amélioré (13 %, pas de bonus 2 pièces au palier de
  // base) : sf_set2 (:1818). Bonus 4 pièces au palier de base (25 %) : sf_set4 (:1826).
  'speed-set-2p-upgraded-percent': {
    get: () => setPercent(speedSet()?.tiers[1]?.['2p']?.value),
    format: 'percent',
  },
  'speed-set-4p-percent': {
    get: () => setPercent(speedSet()?.tiers[0]?.['4p']?.value),
    format: 'percent',
  },

  // --- Recrutement (recruit.json), guide banner-mileage/labels.ts ---------
  // Le seuil du mileage (200, 150) est déjà lu par le guide (index.tsx, `mileageCost`) : pas de clé.
  // Garantie tous les 100 recrutements, commune aux quatre bannières de héros :
  // :180, :273, :348, :400, :467.
  'recruit-pity-every': {
    get: () =>
      commonOf(
        (['custom', 'pickup', 'premium', 'limited'] as const).map(
          (k) => getRecruitKind(k).pity?.every,
        ),
      ),
    format: 'number',
  },
  // Nombre de garanties par bannière (« twice at most ») : :348 (pickup), :467 (limited).
  'recruit-pickup-pity-max': {
    get: () => getRecruitKind('pickup').pity?.max ?? undefined,
    format: 'number',
  },
  'recruit-limited-pity-max': {
    get: () => getRecruitKind('limited').pity?.max ?? undefined,
    format: 'number',
  },

  // --- Sous-stats (equipment/enhance.json, subOptionLevels), gear/labels.ts ---
  // Plafond de segments jaunes au tirage (4/3/3/3) : 3 pour les sous-stats autres que la
  // première (:244, :252) ; 4 pour une seule sous-stat (:244). Le 4/4/3/3 de certaines
  // récompenses n'est pas une règle et reste tapé.
  'gear-substat-yellow-cap': {
    get: () => getEnhanceRules().subOptionLevels?.randomCap.at(-1),
    format: 'number',
  },
  'gear-substat-yellow-cap-best': {
    get: () => getEnhanceRules().subOptionLevels?.maxYellow,
    format: 'number',
  },
};

/**
 * Séparateur de milliers de chaque langue, aligné sur l'usage majoritaire déjà
 * tapé dans les guides (mesure du 13/12, R-091) pour qu'une page ne mélange pas
 * deux styles : la virgule partout (es : 13 virgules contre 10 points), sauf fr,
 * où les guides espacent. En fr, une espace insécable (U+00A0, déjà tapée 8 fois
 * sur 26) plutôt qu'une espace simple, pour qu'un nombre ne se coupe pas en fin
 * de ligne ; pas l'espace fine (U+202F) de `toLocaleString('fr')`.
 */
const THOUSANDS: Record<Lang, string> = {
  en: ',',
  fr: '\u00a0',
  es: ',',
  jp: ',',
  kr: ',',
  zh: ',',
};

/** Séparateur décimal : la virgule en fr, le point ailleurs (es groupe déjà par virgule). */
const DECIMAL: Record<Lang, string> = { en: '.', fr: ',', es: '.', jp: '.', kr: '.', zh: '.' };

/**
 * Valeur du jeu en texte, dans la langue de la page (séparateurs de `THOUSANDS`
 * et `DECIMAL`). Le pourcentage est collé au nombre dans toutes les langues,
 * comme dans les guides (« 5% »). `get()` est rappelé à chaque tag : les tables
 * sont des imports figés, le calcul est léger. `undefined` : clé inconnue ou
 * table changée de forme.
 */
export function gameValueText(key: string, lang: Lang): string | undefined {
  const entry = GAME_VALUES[key.trim()];
  const value = entry?.get();
  if (entry === undefined || typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const n = value
    .toLocaleString('en-US', { maximumFractionDigits: 2 })
    .replace(/[,.]/g, (c) => (c === ',' ? THOUSANDS[lang] : DECIMAL[lang]));
  return entry.format === 'percent' ? `${n}%` : n;
}
