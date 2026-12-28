/**
 * Progress tracker — DÉFINITIONS des tâches (portées de `taskDefinitions.ts`,
 * données à l'identique). Trois cycles (daily / weekly / monthly), trois
 * catégories : `task` (contenu du jeu), `shop` (achats boutique) et `craft`
 * (atelier de Kate).
 *
 * La catégorie `recurring` (cycle « N jours après complétion ») a été RETIRÉE
 * le 22/07 avec son unique entrée, le couloir infini — contenu mort côté jeu.
 * Le moteur associé (`resetIntervalDays`, section dédiée, compte à rebours)
 * partait avec : il ne servait plus rien. À ressusciter depuis git si le jeu
 * réintroduit un contenu à cycle propre.
 *
 * Même geste le 22/09 pour la tâche hebdomadaire `monad-gates-exploration` :
 * le Monad Gate a fermé côté jeu, et sa mission hebdomadaire d'ether est
 * devenue celle de la Dimensional Singularity (cf. le guide `ether-income`).
 * La définition part avec ses cinq clés `progress.task.*` ; git les garde.
 *
 * Et le 06/10 pour la tâche hebdomadaire `adventure-license`, son réglage
 * « combats par étage » et les deux lignes de sa boutique : le mode a fermé.
 * Un état stocké qui porte encore ces ids les perd à la lecture
 * (`normalizeSettings`, `syncProgressWithSettings`).
 *
 * Libellé d'une tâche : les entrées AVEC `shopItemKey` sont libellées par
 * l'item du catalogue (résolu côté serveur, nom localisé + sprite) ; les
 * autres par la clé i18n `progress.task.<id>`. On stockait avant un `labelKey`
 * par entrée — même règle, dérivée ici.
 */

export type TaskType = 'daily' | 'weekly' | 'monthly';
export type TaskCategory = 'task' | 'craft' | 'shop';

/**
 * Contenu SAISONNIER : ouvert par fenêtres, pas en permanence. Ces ids sont
 * exactement les `ContentMode` du calendrier de contenu — c'est ce qui permet
 * de les activer tout seuls quand la saison tourne (réglage « auto »,
 * cf. `activeTaskIds`). Un renommage ici doit suivre `ContentMode`.
 */
export const SEASONAL_TASK_IDS = ['joint-challenge', 'guild-raid', 'world-boss'] as const;
export type SeasonalTaskId = (typeof SEASONAL_TASK_IDS)[number];
const SEASONAL = new Set<string>(SEASONAL_TASK_IDS);
export const isSeasonalTask = (id: string): boolean => SEASONAL.has(id);

export interface TaskDefinition {
  id: string;
  type: TaskType;
  category: TaskCategory;
  /** Nombre d'exécutions par cycle — BASE, modulée par les réglages (packs). */
  maxCount: number;
  /** Contenu permanent (activé d'office) vs événementiel (opt-in). */
  permanent: boolean;
  /** Sprite d'item AFFICHÉ devant l'entrée (boutiques à monnaie dédiée). */
  icon?: string;
  /** Déblocage par phases selon le jour du mois (tour céleste very hard). */
  hasProgressiveUnlock?: boolean;
  /** Clés i18n de la hiérarchie boutique (catégorie > sous-cat > onglet). */
  shopCategory?: string;
  shopSubcategory?: string;
  shopTab?: string;
  /** Nom EN de l'item acheté/fabriqué — résolu dans le catalogue serveur. */
  shopItemKey?: string;
  shopItemQuantity?: number;
  /** Pas des boutons − / + à côté du compte, pour un grand nombre qui se fait en plusieurs fois. */
  step?: number;
}

/** Entrée déclarée sans `id` (clé du record) ni `type` (record d'origine). */
type TaskSeed = Omit<TaskDefinition, 'id' | 'type'>;

function stamp(type: TaskType, seeds: Record<string, TaskSeed>): Record<string, TaskDefinition> {
  return Object.fromEntries(Object.entries(seeds).map(([id, seed]) => [id, { id, type, ...seed }]));
}

export const DAILY_TASK_DEFINITIONS: Record<string, TaskDefinition> = stamp('daily', {
  // Contenu permanent
  'free-recruit-custom': { category: 'task', permanent: true, maxCount: 1 },
  'free-recruit-demiurge': { category: 'task', permanent: true, maxCount: 1 },
  'guild-security-area': { category: 'task', permanent: true, maxCount: 1 },
  // Mission de séjour de My Room (`MissionTaskTemplet`, `MCT_MYROOM_DAILY`) :
  // 60 s → 30 000 Gold, 180 s → 50 000 Gold, 300 s → 10 Ether. Une seule case :
  // les 5 minutes du dernier palier (dites par le libellé) donnent les trois.
  'my-room-stay': { category: 'task', permanent: true, maxCount: 1 },
  // Contenu événementiel (opt-in)
  // Deux entrées par jour (`EVENT_BOSS_ENTRANCE_LIMIT` = 2) ; comme le World
  // Boss, la tâche compte la RÉCOMPENSE du jour (décision de Sevih, 18/10/2026).
  'joint-challenge': { category: 'task', permanent: false, maxCount: 1 },
  'guild-raid': { category: 'task', permanent: false, maxCount: 2 },
  // Le jeu autorise 10 entrées par jour (`GameConfigTemplet`
  // `WORLD_BOSS_ENTRANCE_LIMIT` = 10) ; la tâche compte la RÉCOMPENSE du jour,
  // d'où 1 — et le libellé le dit (décision de Sevih, 15/10/2026).
  'world-boss': { category: 'task', permanent: false, maxCount: 1 },
  // 1 → 2 avec le pack de soutien Terminus (réglage)
  'terminus-isle': { category: 'task', permanent: true, maxCount: 1 },
  // 3 → 4 avec le pack premium Veronica (réglage)
  'hypnotic-frog-hall': { category: 'task', permanent: true, maxCount: 3 },
  'ark-raid': { category: 'task', permanent: true, maxCount: 3 },
  // Masquée par le réglage « tous les héros réguliers en 6★ »
  'defeat-doppelganger': { category: 'task', permanent: true, maxCount: 10 },
  // 5 boss (un par élément) × 6 entrées par jour au stage 13 (`stamina-costs.json`,
  // gardé par `tracker.test.ts`) ; les stages 1 à 12 n'ont pas de limite. Le 6
  // hérité de l'ancien site ne comptait qu'un boss (sevih, 25/12).
  'special-request-ecology': { category: 'task', permanent: true, maxCount: 30 },
  'special-request-identification': { category: 'task', permanent: true, maxCount: 30 },
  'memorial-match': { category: 'task', permanent: true, maxCount: 5 },
  'story-hard': { category: 'task', permanent: true, maxCount: 30 },
  // Masquée par le réglage « tour élémentaire terminée »
  // 10 entrées par jour, partagées entre les tours élémentaires (patch 1.4.18, 06/10/2026).
  'elemental-tower': { category: 'task', permanent: true, maxCount: 10 },
  // 10 pubs × 18 stamina = 180 stamina/jour — masquée avec le pack premium
  // Veronica (la stamina est alors réclamée automatiquement, sans pub)
  'ad-stamina': { category: 'task', permanent: true, maxCount: 10 },
  // 1 run/jour pour la récompense (plus de limite d'entrées depuis 1.4.22),
  // ouvert mercredi → dimanche seulement, les jours de combat des tables
  // (filtré à la synchro).
  // Les 2 entrées ont fusionné en une seule au patch du 12/08/2026, récompense
  // combinée — le nombre de passages baisse, pas le gain quotidien.
  'dimensional-singularity': { category: 'task', permanent: true, maxCount: 1 },
  // Chaos Rift (patch 1.4.23) : 1 entrée par jour (`chaos-rift.json` rules
  // `dailyEntries`), 1 de plus achetable (`buyableEntries`, en Free Ether) —
  // le réglage « entrée supplémentaire » la passe à 2, comme le pack Terminus.
  'chaos-rift': { category: 'task', permanent: true, maxCount: 1 },
  // Premium Shop > Normal > Daily/Weekly/Monthly
  'shop-daily-free-gift': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.normal',
    shopTab: 'progress.shop.daily-weekly-monthly',
  },
  // Adventurer Shop > Event Shop > Joint Challenge
  'shop-event-jc-stamina': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Stamina',
    shopItemQuantity: 50,
  },
  // Adventurer Shop > Friendship Point
  'shop-fp-stamina': {
    category: 'shop',
    permanent: true,
    maxCount: 4,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: 'Stamina',
    shopItemQuantity: 30,
  },
  'shop-fp-gold': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: 'Gold',
    shopItemQuantity: 10000,
  },
  'shop-fp-arena-ticket': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: 'Arena Ticket',
    shopItemQuantity: 5,
  },
  // Premium Shop > General
  'shop-general-effectium': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.general',
    shopItemKey: 'Effectium',
    shopItemQuantity: 100,
  },
  // Adventurer Shop > Arena Shop
  'shop-arena-stamina': {
    category: 'shop',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.arena-shop',
    shopItemKey: 'Stamina',
    shopItemQuantity: 50,
  },
  'shop-arena-gold': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.arena-shop',
    shopItemKey: 'Gold',
    shopItemQuantity: 10000,
  },
  // Premium Shop > Star Memory
  'shop-starmem-stamina': {
    category: 'shop',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Stamina',
    shopItemQuantity: 150,
  },
  'shop-starmem-ticket': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Special Recruitment Ticket (Event)',
    shopItemQuantity: 1,
  },
  'shop-starmem-supply-ticket': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Dimensional Supply Ticket',
    shopItemQuantity: 2,
  },
  'shop-starmem-gold': {
    category: 'shop',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Gold',
    shopItemQuantity: 200000,
  },
  'shop-starmem-arena': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Arena Ticket',
    shopItemQuantity: 5,
  },
  // Guild > Guild Shop > Daily Products
  'shop-guild-gold': {
    category: 'shop',
    permanent: true,
    maxCount: 5,
    shopCategory: 'progress.shop.guild',
    shopSubcategory: 'progress.shop.guild-shop',
    shopTab: 'progress.shop.daily-products',
    shopItemKey: 'Gold',
    shopItemQuantity: 10000,
  },
});

export const WEEKLY_TASK_DEFINITIONS: Record<string, TaskDefinition> = stamp('weekly', {
  'arena-battle': { category: 'task', permanent: true, maxCount: 30 },
  // Premium Shop > Normal > Daily/Weekly/Monthly
  'shop-weekly-free-gift': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.normal',
    shopTab: 'progress.shop.daily-weekly-monthly',
  },
  // Adventurer Shop > Event Shop > Joint Challenge
  'shop-weekly-jc-ticket': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Special Recruitment Ticket (Event)',
    shopItemQuantity: 1,
  },
  'shop-weekly-jc-armor-glunite': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Armor Glunite',
    shopItemQuantity: 1,
  },
  'shop-weekly-jc-gold': {
    category: 'shop',
    permanent: true,
    maxCount: 100,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Gold',
    shopItemQuantity: 20000,
  },
  'shop-weekly-jc-present': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Legendary Quality Present Chest',
    shopItemQuantity: 10,
  },
  'shop-weekly-jc-gem': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Stage 5 Random Gem Chest',
    shopItemQuantity: 1,
  },
  // Premium Shop > General
  'shop-weekly-general-intermediate-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.general',
    shopItemKey: 'Intermediate Skill Manual',
    shopItemQuantity: 2,
  },
  'shop-weekly-general-basic-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.general',
    shopItemKey: 'Basic Skill Manual',
    shopItemQuantity: 5,
  },
  // Adventurer Shop > Friendship Point
  'shop-weekly-fp-hero-piece': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: '3★ Hero Piece Selective Exchange Ticket',
    shopItemQuantity: 1,
  },
  'shop-weekly-fp-upgrade-stone': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: 'Upgrade Stone Selection Chest',
    shopItemQuantity: 1,
  },
  'shop-weekly-fp-upgrade-piece': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.friendship-point',
    shopItemKey: 'Upgrade Stone Piece Selection Chest',
    shopItemQuantity: 1,
  },
  // Adventurer Shop > Arena Shop
  'shop-weekly-arena-basic-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 5,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.arena-shop',
    shopItemKey: 'Basic Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-arena-inter-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.arena-shop',
    shopItemKey: 'Intermediate Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-arena-pro-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 2,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.arena-shop',
    shopItemKey: 'Professional Skill Manual',
    shopItemQuantity: 1,
  },
  // Premium Shop > Star Memory
  'shop-weekly-starmem-inter-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 2,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Intermediate Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-starmem-pro-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Professional Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-starmem-ticket': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Special Recruitment Ticket',
    shopItemQuantity: 2,
  },
  'shop-weekly-starmem-transistone': {
    category: 'shop',
    permanent: true,
    maxCount: 4,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Transistone (Total)',
    shopItemQuantity: 1,
  },
  // Guild > Guild Shop > Weekly Products
  'shop-weekly-guild-basic-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.shop.guild',
    shopSubcategory: 'progress.shop.guild-shop',
    shopTab: 'progress.shop.weekly-products',
    shopItemKey: 'Basic Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-guild-intermediate-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 2,
    shopCategory: 'progress.shop.guild',
    shopSubcategory: 'progress.shop.guild-shop',
    shopTab: 'progress.shop.weekly-products',
    shopItemKey: 'Intermediate Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-guild-professional-manual': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.guild',
    shopSubcategory: 'progress.shop.guild-shop',
    shopTab: 'progress.shop.weekly-products',
    shopItemKey: 'Professional Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-weekly-guild-hero-piece': {
    category: 'shop',
    permanent: true,
    maxCount: 5,
    shopCategory: 'progress.shop.guild',
    shopSubcategory: 'progress.shop.guild-shop',
    shopTab: 'progress.shop.weekly-products',
    shopItemKey: '[Guild] 3★ Hero Piece Selection Chest',
    shopItemQuantity: 1,
  },
  // Atelier de Kate
  'craft-weekly-potentium-armor': {
    category: 'craft',
    permanent: true,
    maxCount: 2,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Potentium (Armor)',
    shopItemQuantity: 1,
  },
  'craft-weekly-potentium-weapon': {
    category: 'craft',
    permanent: true,
    maxCount: 2,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Potentium (Weapon/Accessory)',
    shopItemQuantity: 1,
  },
  'craft-weekly-armor-glunite': {
    category: 'craft',
    permanent: true,
    maxCount: 4,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Armor Glunite',
    shopItemQuantity: 1,
  },
  'craft-weekly-blue-stardust': {
    category: 'craft',
    permanent: true,
    maxCount: 7,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Blue Stardust',
    shopItemQuantity: 1,
  },
  'craft-weekly-blue-memory-stone': {
    category: 'craft',
    permanent: true,
    maxCount: 7,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Blue Memory Stone',
    shopItemQuantity: 1,
  },
  // Matériau des Personal Gifts (`ItemCraftConsumeTemplet` 10, catégorie 606 :
  // 300 par semaine). Ligne : +1 ; case : tout ; boutons : ±10 (sevih, 28/12).
  'craft-weekly-personal-gift': {
    category: 'craft',
    permanent: true,
    maxCount: 300,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Token of Potential',
    shopItemQuantity: 1,
    step: 10,
  },
});

export const MONTHLY_TASK_DEFINITIONS: Record<string, TaskDefinition> = stamp('monthly', {
  'skyward-tower-100': { category: 'task', permanent: true, maxCount: 1 },
  'skyward-tower-hard-40': { category: 'task', permanent: true, maxCount: 1 },
  // 4 phases de 5 étages, débloquées les 1/8/15/22 du mois
  'skyward-tower-vhard-20': {
    category: 'task',
    permanent: true,
    maxCount: 4,
    hasProgressiveUnlock: true,
  },
  // Extermination d'irréguliers
  'irregular-floor-3': { category: 'task', permanent: true, maxCount: 1 },
  'irregular-queen': { category: 'task', permanent: true, maxCount: 1 },
  'irregular-wyvre': { category: 'task', permanent: true, maxCount: 1 },
  'irregular-iron-stretcher': { category: 'task', permanent: true, maxCount: 1 },
  'irregular-blockbuster': { category: 'task', permanent: true, maxCount: 1 },
  // Premium Shop > Normal > Daily/Weekly/Monthly
  'shop-monthly-free-gift': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.normal',
    shopTab: 'progress.shop.daily-weekly-monthly',
  },
  // Adventurer Shop > World Boss
  'shop-monthly-worldboss-transistone-total': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_World_Boss',
    maxCount: 2,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.world-boss',
    shopItemKey: 'Transistone (Total)',
    shopItemQuantity: 1,
  },
  'shop-monthly-worldboss-transistone-individual': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_World_Boss',
    maxCount: 2,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.world-boss',
    shopItemKey: 'Transistone (Individual)',
    shopItemQuantity: 1,
  },
  'shop-monthly-worldboss-gold': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_World_Boss',
    maxCount: 100,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.world-boss',
    shopItemKey: 'Gold',
    shopItemQuantity: 10000,
  },
  // Adventurer Shop > Event Shop > Joint Challenge
  'shop-monthly-jc-refined-glunite': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Refined Glunite',
    shopItemQuantity: 1,
  },
  'shop-monthly-jc-transistone-individual': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Transistone (Individual)',
    shopItemQuantity: 1,
  },
  'shop-monthly-jc-transistone-total': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.event-shop',
    shopTab: 'progress.shop.joint-challenge',
    shopItemKey: 'Transistone (Total)',
    shopItemQuantity: 1,
  },
  // Premium Shop > Star Memory
  'shop-monthly-starmem-glunite': {
    category: 'shop',
    permanent: true,
    maxCount: 1,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Refined Glunite',
    shopItemQuantity: 1,
  },
  'shop-monthly-starmem-transistone-individual': {
    category: 'shop',
    permanent: true,
    maxCount: 4,
    shopCategory: 'progress.shop.premium-shop',
    shopSubcategory: 'progress.shop.star-memory',
    shopItemKey: 'Transistone (Individual)',
    shopItemQuantity: 1,
  },
  // Adventurer Shop > Survey Hub. Limites gardées par `tracker.test.ts` contre
  // `shop-priorities.json` (sevih, 26/12 : « c'est le jeu qui a raison »). Les
  // manuels Basic et Intermediate n'y sont plus en vente depuis le 21/04/2026.
  'shop-monthly-survey-professional-manual': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 5,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Professional Skill Manual',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-gem-chest': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 2,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Stage 5–6 Gem Chest',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-talisman': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 1,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: '6★ Talisman Selection Chest',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-recruitment-ticket': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 30,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Special Recruitment Ticket (Event)',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-free-ether': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 500,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Free Ether',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-transistone-individual': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 4,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Transistone (Individual)',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-transistone-total': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 4,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Transistone (Total)',
    shopItemQuantity: 1,
  },
  'shop-monthly-survey-glunite': {
    category: 'shop',
    permanent: true,
    icon: 'TI_Item_Research_Point',
    maxCount: 8,
    shopCategory: 'progress.shop.adventurer-shop',
    shopSubcategory: 'progress.shop.survey-hub',
    shopItemKey: 'Refined Glunite',
    shopItemQuantity: 1,
  },
  // Atelier de Kate
  'craft-monthly-transistone-total': {
    category: 'craft',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Transistone (Total)',
    shopItemQuantity: 1,
  },
  'craft-monthly-transistone-individual': {
    category: 'craft',
    permanent: true,
    maxCount: 3,
    shopCategory: 'progress.craft.kates-workshop',
    shopItemKey: 'Transistone (Individual)',
    shopItemQuantity: 1,
  },
});

/** Les trois records, indexés par cycle. */
export const TASK_DEFINITIONS: Record<TaskType, Record<string, TaskDefinition>> = {
  daily: DAILY_TASK_DEFINITIONS,
  weekly: WEEKLY_TASK_DEFINITIONS,
  monthly: MONTHLY_TASK_DEFINITIONS,
};

export const TASK_TYPES: TaskType[] = ['daily', 'weekly', 'monthly'];

/** Contenus « sweepables » du jeu — bouton « tout balayer » de l'onglet daily. */
export const SWEEPABLE_TASK_IDS = [
  'hypnotic-frog-hall',
  'ark-raid',
  'defeat-doppelganger',
  'special-request-ecology',
  'special-request-identification',
  'memorial-match',
  'story-hard',
];

/** Tâches permanentes hors boutique/atelier : activées d'office, non désactivables. */
export function permanentTaskIds(type: TaskType): string[] {
  return Object.values(TASK_DEFINITIONS[type])
    .filter((def) => def.permanent && def.category !== 'craft' && def.category !== 'shop')
    .map((def) => def.id);
}

/**
 * Entrées boutique/atelier ajoutées APRÈS la mise en ligne du tracker. Une liste
 * enregistrée avant l'ajout ne les contient pas, sans que le visiteur les ait
 * retirées : `normalizeSettings` les active une fois, puis son choix tient. Toute
 * nouvelle entrée boutique/atelier s'ajoute ici.
 */
export const LATE_TASK_IDS: readonly string[] = [
  'shop-starmem-supply-ticket',
  'shop-monthly-survey-gem-chest',
  'craft-weekly-personal-gift',
];

/**
 * Entrées qui ont changé de CYCLE, donc de clé : nouvelle clé → ancienne place.
 * Un état enregistré avant suit la tâche : affichée ou masquée, elle le reste
 * (`normalizeSettings`, `sync.ts`), et ses achats sont gardés (`tracker.ts`).
 * Toute nouvelle clé est aussi dans `LATE_TASK_IDS`.
 */
export const MOVED_TASKS: Readonly<
  Record<string, { type: TaskType; from: { type: TaskType; id: string } }>
> = {
  // 2 par mois dans le jeu ; suivi à tort par semaine jusqu'au 27/12/2026.
  'shop-monthly-survey-gem-chest': {
    type: 'monthly',
    from: { type: 'weekly', id: 'shop-weekly-survey-gem-chest' },
  },
};

/** Entrées boutique/atelier activées PAR DÉFAUT (désactivables dans les réglages). */
export function defaultCategoryTaskIds(type: TaskType, category: 'craft' | 'shop'): string[] {
  return Object.values(TASK_DEFINITIONS[type])
    .filter((def) => def.permanent && def.category === category)
    .map((def) => def.id);
}
