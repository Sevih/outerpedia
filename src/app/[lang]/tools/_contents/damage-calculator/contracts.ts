/**
 * Contrats du Damage Calculator — les TYPES du pont wrapper serveur → client
 * (`Dc*`, `Props`) et les types d'état partagés avec les sous-composants
 * (`SetPick`, `AllyPick`). Extrait de `DamageCalculatorBrowser.tsx` le
 * 25/08/2026 (découpage mécanique, contenu inchangé).
 */
import { PRISM_SLOTS, type PersonalGiftNode } from '@/lib/damage/chaos-growth';
import type { Lang } from '@/lib/i18n/config';
import type { StoryDifficulty } from '@/lib/data/encounters';
import type { TargetStatChannel, TargetStatKey } from '@/lib/damage/inputs';
import type { GeasBuffs } from '@/lib/damage/passives';
import type { SingularityExChoice } from '@/lib/damage/singularity';

/** Palier de transcendance (forme compacte de `TranscendTierView`) — la rangée
 *  d'étoiles se reconstruit via `transcendStarRow` de `@/lib/images`. */
export interface DcTranscendTier {
  label: string;
  star: number;
  color: string;
}

export interface DcChar {
  id: string;
  label: string;
  element: string;
  cls: string;
  rarity: number;
  /** Stats de la fiche à SAISIR pour ce perso (slugs, ordre de la fiche).
   *  L'EFF (`buff_chance`) y est pour tous depuis le 19/10/2026 (pose des
   *  DOT, montrée face à la RES de la cible). */
  statKeys: string[];
  /** Forme transformée du héros (clé de `kits`). */
  formId?: string;
  /** Sa forme pose des Punishments sur la cible. */
  punishes?: true;
  /** Paliers de transcendance réels (barème de la rareté ou override). */
  transcend: DcTranscendTier[];
}

export interface DcSkillRow {
  slot: string;
  /** Id du skill dans le catalogue des tables — clé du popover de desc
   *  (catalogue chargé à la demande, cf. `skillsDb`). */
  id: string;
  name: string;
  iconSrc?: string;
  offensive: boolean;
  /** Multi-cible (RangeType all/double) — conditionne « cibles touchées ». */
  aoe?: boolean;
  maxLevel: number;
  /** Ids des déclinaisons burst_1..3 — portés par le SEUL skill burstable du
   *  kit ; leurs descs s'affichent en vert/bleu/rouge dans le popover. */
  burstIds?: string[];
}

export interface DcGear {
  slug: string;
  label: string;
  icon: string;
  grade: string;
  /** Étoiles du haut de famille (tuile « comme partout »). */
  star: number;
  /** Icône d'effet du passif, posée en overlay sur la tuile. */
  overlayIcon?: string;
  classLimits: string[];
  /** Texte du passif à T0..T4. */
  tiers: string[];
  /** Variantes par classe (Briareos/Gorgon) — remplace `tiers` si la classe matche. */
  classTiers?: Record<string, string[]>;
  /** Groupes d'options UNIQUES des tables damage (moteur § 15). */
  dmgGroups?: string[];
  /** Groupes par classe quand les variantes diffèrent (Briareos/Gorgon). */
  dmgGroupsByClass?: Record<string, string[]>;
}

export interface DcSet {
  id: string;
  label: string;
  icon: string;
  /** Texte 2P par état (index 0 = base, 1 = enchanté) — null si pas d'effet 2P. */
  p2: (string | null)[];
  p4: (string | null)[];
  /** Effet fonction des PV manquants → l'UI demande les PV actuels. */
  hpScaled?: boolean;
}

/** Référence d'effet résolue (glossaire du jeu) — tag inline : icône + nom,
 *  desc en tooltip. Sert les conditions `*_HAS_BUFF*` (« Target has <tag> »)
 *  et les lignes DoT du Résultat. Clés = ids de tooltip (cond-names.ts). */
export interface DcEffectRef {
  name: string;
  /** Sprite IG_Buff_* (rendu EffectIconTile). */
  icon: string;
  /** Desc officielle du glossaire — tooltip du tag. */
  desc: string;
  debuff: boolean;
}

/** Buff/débuff de scénario STANDARDISÉ (magnitude fixe du glossaire du jeu). */
export interface DcBuffOption {
  key: string;
  name: string;
  /** Desc officielle (porte la magnitude : « Increases Attack by 30%. »). */
  desc: string;
  /** Sprite IG_Buff_* (rendu EffectIconTile). */
  icon: string;
  debuff: boolean;
  /** Slug de la fiche : le chip n'apparaît que si pertinent pour l'attaquant. */
  stat?: string;
}

export interface DcTalisman {
  slug: string;
  label: string;
  icon: string;
  grade: string;
  star: number;
  /** Icône d'effet du passif, posée en overlay sur la tuile. */
  overlayIcon?: string;
  text: string | null;
  /** Groupes d'options UNIQUES des tables damage (moteur § 15). */
  dmgGroups?: string[];
  dmgGroupsByClass?: Record<string, string[]>;
}

export interface DcEERow {
  /** Niveau d'objet de déblocage du palier (1 = base, 10 = +10). */
  level: number;
  /** Vrai si ce palier S'AJOUTE au précédent (sinon il le remplace). */
  isAdd: boolean;
  /** Texte rempli, balises <color> du jeu conservées (rendu GameText). */
  html: string;
}

export interface DcEE {
  name: string;
  src: string;
  grade: string;
  star: number;
  rows: DcEERow[];
  /** Main « dégâts vs élément » (absente de la fiche perso) : montant en ‰
   *  par niveau d'enchant (index 0 = +0 … 10 = +10). */
  dmgMain?: { label: string; levels: number[] };
}

export interface DcSpawn {
  /** Absent quand le jeu ne nomme pas le spawn (repli « Fight N » à l'affichage). */
  label?: string;
  level: number;
  /** Stats de FICHE au spawn (niveau + adv + bossHp appliqués) — l'entrée du
   *  moteur. Un champ ABSENT vaut 0 — les zéros sont omis du payload. */
  stats: Partial<Record<TargetStatKey, number>>;
  /** Passif de fiche du monstre (`presetSpawnPremium`) — le moteur le verse
   *  au canal de stat de la cible. */
  premium?: TargetStatChannel;
  /** ATK, SPD et EFF de fiche (`presetOwnStats`, ordre `TARGET_OWN_KEYS`), lues
   *  par quelques effets seulement : à part, en liste, pour le poids. */
  own?: number[];
  /** Stats de COMBAT AFFICHÉES, celles de la page du boss (`combatStatAt` :
   *  passif de fiche et quirks « boss » au complet) — seulement les clés qui
   *  diffèrent de `stats`, dont l'infobulle donne alors la fiche. */
  combat?: Partial<Record<TargetStatKey, number>>;
  /** Buffs que le contenu pose sur le boss (rang de Singularity, tier du
   *  Chaos Rift, Regional Resonance du Very Hard) : index dans la prop
   *  `rankOptions`, les mêmes listes reviennent d'un boss à l'autre. */
  opts?: number;
  /** EX Buffs actifs à ce rang (`SingularityExChoice`, lib singularity.ts). */
  ex?: SingularityExChoice;
}

/** Passif de BOSS (lib passives.ts) — chip AUTO de la section buff/débuff :
 *  posé par le boss lui-même, jamais togglable (en jeu il est permanent et
 *  indélébile). Son état (actif ou tu) est celui que le MOTEUR calcule pour
 *  le scénario courant (`report.bossPassives`, entrée `entry`). */
export interface DcBossPassive {
  /** Index de l'entrée dans `staticBossPassives` — même ordre que
   *  `report.bossPassives.entries` ; `buffId` garde la jointure. */
  entry: number;
  buffId: string;
  /** Nom localisé du passif porteur (« Starving Devil », « Enraged »). */
  name: string;
  /** Qui le subit : l'équipe du joueur (attacker) ou le boss (target). */
  side: 'attacker' | 'target';
  /** Libellé PRÊT : stat localisée + valeur signée (« CRIT DMG −85% »). */
  label: string;
  /** Enum `ST_*` du BT_STAT — côté attaquant, la chip est TUE quand la stat
   *  ne pèse aucun MONTANT pour le kit courant (`attackerAmountStats`). */
  stat?: string;
  /** Condition de la ligne (passives.ts) — absent = toujours actif (hors
   *  gate d'enrage et stacks). */
  condition?: string;
  /** `ConditionValue` de la ligne (élément CET_* pour `TARGET_ELEMENT`). */
  conditionValue?: number;
  /** Cible `ENEMY_TEAM_<CLASSE>` : classe `CCT_*` du seul attaquant touché. */
  targetClass?: string;
  /** Libellé LISIBLE de la condition (localisé serveur) — affiché sur la chip
   *  pour dire POURQUOI elle est active ou barrée (Sevih 17/08/2026). */
  cond?: string;
  /** Buff du skill d'ENRAGE du boss — actif seulement coche « Enragé ». */
  rage?: true;
  /** Buff qui monte en combat : plafond des stacks à déclarer (z `ab`). */
  maxStacks?: number;
}

/** Geas de Guild Raid à choisir (lib geas.ts), prêt à afficher. */
export interface DcGeas extends GeasBuffs {
  /** Description localisée, sur une ligne. */
  desc: string;
  /** Nom BRUT d'icône — l'URL est dérivée client. */
  icon?: string;
  /** Aide au combat (`positive` du jeu) : teinte de l'icône. */
  positive?: true;
  /** Ajustement du score, en ‰. */
  points: number;
  /** Ne change que des stats de l'attaquant, ou l'ATK, la SPD, l'EFF du boss
   *  (`target:ST_…`) : tu quand le calcul n'en lit aucune. */
  stats?: string[];
  /** Réservé aux héros d'un élément ou d'une classe (slugs de `DcChar`) : tu
   *  quand ce n'est pas l'attaquant. */
  only?: string;
  /** Conditions à déclarer (z `cs`) : buffId → libellé. */
  conds?: Record<string, string>;
}

/** Effet de boss tiré au sort (Chaos Rift, lib content-rules.ts). */
export interface DcDrawnBuff {
  /** Id de buffs.json (z `rb`). */
  id: string;
  /** Texte du jeu, sans balises. */
  desc: string;
  /** Ne change que l'ATK, la SPD ou l'EFF du boss (`ST_…`) : tu quand aucun
   *  effet du calcul ne la lit. */
  stat?: string;
}

export interface DcTarget {
  id: string;
  /** Libellé de MODE localisé (glossaire du jeu) — premier niveau du picker. */
  mode: string;
  /** Slug de mode BRUT d'encounters (`normal`, `raid_1`…) — décide le buff
   *  de guilde § 16.2, jamais parsé du libellé localisé. */
  modeSlug: string;
  /** CASCADE de selects sous le mode quand la donnée la porte (Saison puis
   *  Épisode en histoire, ligue de world boss, phase de guild raid, étage puis
   *  zone en Infiltration Operation…). */
  path?: string[];
  /** Entrée de la liste : le donjon, ou le nom de l'événement en
   *  Infiltration Operation. */
  label: string;
  /** Classe du boss (overlay de portrait, comme les persos). */
  cls: string;
  /** Boss de la vague principale. */
  name: string;
  /** Nom BRUT d'icône de monstre — l'URL est dérivée client (`monsterIcon`). */
  icon: string;
  element: string;
  /** Slug de `CHARACTER_TYPE` — choisit le FOND de la vignette. */
  type: string;
  /** Rareté (BasicStar) — compte les ÉTOILES, pas le fond (axes distincts). */
  rarity: number;
  spawns: DcSpawn[];
  /**
   * LIGNE de guild raid (`ref.group`) : chaque stage est un donjon (et un
   * monstre) distinct, mais c'est LE MÊME combat — le picker replie la ligne
   * en une carte et le panneau cible propose un sélecteur de stage qui
   * bascule d'une entrée à l'autre (Sevih 17/08/2026, comme la Singularité).
   * Les TOURS ont aussi leur ligne, par monstre : le même boss revient d'un
   * étage à l'autre (very hard : 21 monstres pour 171 apparitions), une carte
   * par monstre et le sélecteur choisit l'étage (cf. `floors`).
   * Le dernier stage du main boss porte en plus les stages d'overgrade dans
   * ses `spawns` (jusqu'au grade 100, borne du jeu).
   */
  line?: string;
  /** N° de stage templeté de l'entrée dans sa ligne (guild raid), ou n°
   *  d'ÉTAGE (ligne de tour) — c'est l'ordre du sélecteur. */
  stage?: number;
  /** La ligne est celle d'une TOUR : un monstre replié sur ses étages (mode →
   *  monstre → étage, Sevih 04/10/2026) — le sélecteur titre « Floor ». */
  floors?: boolean;
  /** Saison de Guild Raid dont les geas s'appliquent (prop `geas`) — boss
   *  principal seulement. */
  geas?: string;
  /** Combien d'effets de `drawnBuffs` le jeu peut tirer contre ce boss —
   *  Chaos Rift seulement. */
  drawn?: number;
  /** Échelle par RANGS (world boss, Singularité — paliers de dégâts cumulés
   *  PENDANT le combat) : le sélecteur du panneau titre « Rank », pas
   *  « Stage ». */
  ranked?: boolean;
  /** Paliers du Chaos Rift : des TIERS (`SpawnContext.stageTerm`, R-017) —
   *  le sélecteur titre « Tier », chaque spawn « Tier n ». */
  tiered?: true;
  /** Infiltration : l'adv appliquée est celle du nœud seul, elle monte tant
   *  que des nœuds liés restent à nettoyer (`DungeonRef.advLinked`). */
  advLinked?: true;
  /** Le boss a un skill d'ENRAGE (`SKT_RAGE_ENTER*`) — la coche « Enragé »
   *  du contexte n'apparaît que là. */
  hasRage?: boolean;
  /** Monstre de type ≥ boss : les quirks « boss » du compte réglés dans le
   *  calculateur s'y appliquent (`CheckNodeApply`). */
  quirkBoss?: true;
  /** Passifs de boss à impact sur les dégâts — chips auto, jamais togglables. */
  passives?: DcBossPassive[];
  /**
   * Navigation du picker VISUEL de l'histoire (modes story/origin story,
   * demande Sevih 06/08/2026) : toggle Normal/Hard/Very Hard → saisons → épisodes →
   * stages → vagues. Absent hors histoire — ces modes gardent la cascade de
   * selects en attendant leur propre visuel.
   */
  story?: {
    /** `story` = la story courante (refonte) ; `origin` = l'Origin Story. */
    family: 'story' | 'origin';
    difficulty: StoryDifficulty;
    season: number;
    episode: number;
    /** Titre localisé de l'épisode (la zone : « Outer City »). */
    episodeName: string;
    /** N° du stage DANS l'épisode (« 5-13 » = épisode 5, stage 13) — absent
     *  sur l'intro sans clé du jeu (elle ouvre l'épisode). */
    stage?: number;
    /**
     * Apparitions du monstre dans le stage, une entrée PAR VAGUE (1-based) :
     * `count` = exemplaires engagés dans cette vague (absent = 1 — story 1-1
     * aligne 2 × le même loup), `level` = niveau à cette vague.
     */
    waves: { wave: number; level: number; count?: number }[];
    role: 'boss' | 'add';
  };
}

export interface DcStatField {
  key: string;
  label: string;
  percent: boolean;
}

/** Nœud de quirk à IMPACT (les hausses de stats pures sont déjà dans la fiche). */
export interface DcQuirkNode {
  id: number;
  iconSrc: string;
  color: string;
  name: string;
  maxLevel: number;
  /** Texte de l'effet par niveau (index 0 = Lv1), balises <color> conservées. */
  texts: string[];
}

export interface DcQuirkGroup {
  key: string;
  label: string;
  nodes: DcQuirkNode[];
}

export interface DcLabels {
  search: string;
  /** Libellé accessible de la croix d'effacement de la recherche. */
  clearSearch: string;
  select: string;
  noMatches: string;
  /** Bandeau « outil pas fini » en tête de page (les résultats peuvent
   *  différer du jeu) — demandé affiché par Sevih le 25/08/2026. */
  disclaimer: string;
  clear: string;
  panels: { attacker: string; target: string; team: string; result: string };
  title: string;
  pick: string;
  affinity: string;
  /** Infobulle du niveau : aux plafonds 105 et 110, la percée suivante est
   *  supposée non franchie (palier post-100, `modifierAfter100For`). */
  levelBreakthroughHint: string;
  skills: { title: string; dmg: string; support: string; dualAttack: string };
  settings: {
    title: string;
    subtitle: string;
    quirks: string;
    codex: string;
    guild: string;
    premium: string;
    reset: string;
    activateAll: string;
  };
  equipment: {
    title: string;
    sets: string;
    weapon: string;
    accessory: string;
    ee: string;
    eeNone: string;
    noPassive: string;
    pickWeapon: string;
    pickAccessory: string;
    talisman: string;
    lv0: string;
    lv10: string;
    p2: string;
    p4: string;
  };
  transformed: string;
  chaos: {
    title: string;
    personalGift: string;
    reactor: string;
    module: string;
    prisms: string;
    infusion: string;
    infusionTeam: string;
    ascension: string;
    weapon: string;
    accessory: string;
  };
  stats: { title: string; sheetNote: string; final: string; finalNote: string };
  target: {
    preset: string;
    manual: string;
    element: string;
    copyFromSelected: string;
    /** Titre et note du groupe EFF de l'attaquant / RES de la cible. */
    applyTitle: string;
    applyNote: string;
    /** Infobulle d'une stat dont la fiche diffère du combat (`{value}`). */
    sheetStat: string;
    lv: string;
    stage: string;
    /** Titre du sélecteur des échelles par RANGS (world boss, Singularité). */
    rank: string;
    /** Titre du sélecteur d'EX Buff (Dimensional Singularity, rangs EX). */
    exBuff: string;
    /** Titre et note des geas (boss principal de Guild Raid). */
    geas: string;
    geasNote: string;
    /** Titre et note des effets tirés au sort (Chaos Rift). */
    drawnBuffs: string;
    drawnBuffsNote: string;
    /** Liste des cibles : en chargement, en échec, nouvel essai. */
    loading: string;
    loadError: string;
    loadRetry: string;
    /** Titre du sélecteur des paliers du Chaos Rift (cf. `DcTarget.tiered`). */
    tier: string;
    /** Titre du sélecteur d'une ligne de TOUR (un monstre, ses étages). */
    floor: string;
    /** Note d'une cible d'infiltration à nœuds liés (cf. `DcTarget.advLinked`). */
    advLinked: string;
    /** Avertissement d'un contenu dont les règles ne sont pas comptées, `{mode}`
     *  remplacé (cf. `UNCOUNTED_RULES_MODES`). */
    contentRules: string;
    /** Le même pour un contenu compté mais pas encore contrôlé en jeu
     *  (cf. `UNCHECKED_RULES_MODES`). */
    contentUnchecked: string;
    fight: string;
    bossFlag: string;
    breakFlag: string;
    guildBuffFlag: string;
    titleBuffFlag: string;
    /** Coche « boss enragé » (buffs du skill d'enrage actifs — z `en`). */
    enrageFlag: string;
    /** Picker visuel story : familles (les 4 modes repliés en 2 entrées),
     *  toggle de difficulté, navigation et vagues. */
    familyStory: string;
    familyOrigin: string;
    diffNormal: string;
    diffHard: string;
    diffVeryHard: string;
    back: string;
    /** Gabarit « Saison {n} ». */
    seasonTpl: string;
    episode: string;
    /** Gabarit « Zone {n} » et carte des combats d'événement (Infiltration
     *  Operation) — niveau 2 de la cascade, construit côté serveur. */
    zoneTpl: string;
    infiltrationEvents: string;
    /** Gabarit « Vague {n} ». */
    waveTpl: string;
    /** Gabarit « {n} monstres » — cartes de modes de l'accueil du picker. */
    monstersTpl: string;
  };
  toolbar: { reset: string; copy: string; copied: string };
  context: {
    title: string;
    targetsHit: string;
    attackerHp: string;
    targetHp: string;
    /** Mécaniques PERSO (conditions d'état de combat — entrées `stateful`). */
    mechanics: string;
    mechanicsHint: string;
    /** Marque d'une case qui change le coup joué (variante du skill, R-279). */
    mechVariant: string;
    /** Libellés LISIBLES des conditions (enum brut → gabarit localisé,
     *  `{n}` = seuil — HPRATE en %). Partagés mécaniques perso / chips boss. */
    conds: Record<string, string>;
    /** Compteurs § 9.1 (« ×N buffs/débuffs ») — steppers visibles seulement
     *  quand un passif du rapport LIT la famille correspondante. */
    counters: string;
    countersHint: string;
    /** Procs dynamiques déclarables — kit/EE/quirks du porteur + alliés
     *  (steppers de stacks, z `ab`). */
    stackBuffs: string;
    stackBuffsHint: string;
    /** Titre des conditions et stacks que pose le BOSS, à déclarer. */
    bossMechanics: string;
    /** « dégâts » — famille BT_DMG (§ 9.1) sans stat ni tooltip. */
    dmgWord: string;
    dmgTaken: string;
    /** Noms de CLASSES localisés par enum `CCT_*` (cibles `MY_TEAM_<CLASSE>`
     *  des procs — « Striker dégâts infligés +20 % »). */
    classNames: Record<string, string>;
    /** Gabarit « (max {n} stacks) » du plafond d'un proc à stacks. */
    stackMax: string;
    ownBuffs: string;
    ownDebuffs: string;
    teamBuffs: string;
    /** « cible : » — effet à stacks posé sur la cible. */
    onTarget: string;
    /** Portée du skill changée en combat, par portée obtenue. */
    ranges: Record<string, string>;
    /** Alliés tombés · tours finis par une victime (familles § 9.1). */
    fallenAllies: string;
    kills: string;
    tgtBuffs: string;
    tgtDebuffs: string;
    punishments: string;
    /** Buffs cachés à compter soi-même, par cas (`HiddenBuffHint.when`). */
    hiddenAfterAttack: string;
    hiddenFullResource: string;
    hiddenBossSkill: string;
    /** Chip face au même effet du boss (`{buff}`) — `report.bossChips`. */
    bossChipSame: string;
    bossChipRefused: string;
    bossChipReplaces: string;
    ownBuffsHint: string;
    teamBuffsHint: string;
    /** Gabarits des conditions à buff RÉFÉRENCÉ (placeholder `{buff}` → tag
     *  inline icône + nom) — « Target has {buff} » (Sevih 22/08/2026). */
    condsRef: Record<string, string>;
  };
  team: { emptySlot: string; eeOwned: string; eePlus: string };
  buffs: {
    fromKits: string;
    kitsSoon: string;
    awaitPick: string;
    atkBuff: string;
    atkDebuff: string;
    tgtBuff: string;
    tgtDebuff: string;
    bossPassive: string;
  };
  report: {
    empty: string;
    wip: string;
    branchesNote: string;
    normal: string;
    critical: string;
    miss: string;
    supportSkills: string;
    /** Ligne dont la chaîne de hits n'est pas extraite (§ 12.4) — placeholder. */
    unsupported: string;
    unsupportedHint: string;
    loading: string;
    tablesError: string;
    /** Cible manuelle sans élément : pas de cible, pas de rapport. */
    needElement: string;
    /** Onglet preset sans cible choisie. */
    needTarget: string;
    /** Lignes DoT (§ 11) — pied de la table Résultat : effet + tick. */
    dot: string;
    /** DoT sans tick faute de sa stat : « {stat} ({side}) » à saisir. */
    dotNeed: string;
    dotTick: string;
    dotApply: string;
    /** Pertes de PV (§ 14.5) — pied de la table Résultat : skill + montant. */
    /** Déclencheurs des DoT de passif (début du combat, chaque tour, frappé). */
    dotOnSpawn: string;
    dotOnTurn: string;
    dotOnHit: string;
    hpLoss: string;
    hpLossCapped: string;
    /** « Burst » : ligne d'effet venue d'un état burst du skill. */
    burst: string;
    /** Détonations (§ 14.6) : titre, montant par tour restant, total. */
    detonation: string;
    detonationPerTurn: string;
    detonationTotal: string;
    detonationInstances: string;
  };
}

/** Cibles et ce qu'elles référencent (`/api/damage-targets/:lang`). */
export interface DcTargetTables {
  targets: DcTarget[];
  /** Listes d'options de rang (ids de buffs), indexées par `DcSpawn.opts`. */
  rankOptions: string[][];
  /** Texte localisé de chaque EX Buff, par option (`DcSpawn.ex`). */
  exBuffLabels: Record<string, string>;
  /** Geas de Guild Raid par saison (`DcTarget.geas`). */
  geas: Record<string, DcGeas[]>;
  /** Pool d'effets de boss du Chaos Rift (`DcTarget.drawn`). */
  drawnBuffs: DcDrawnBuff[];
}

export interface Props {
  chars: DcChar[];
  kits: Record<string, DcSkillRow[]>;
  weapons: DcGear[];
  amulets: DcGear[];
  sets: DcSet[];
  talismans: DcTalisman[];
  ees: Record<string, DcEE>;
  statFields: DcStatField[];
  /** Stats défensives de la CIBLE (affichage preset + saisie manuelle). */
  targetStatFields: DcStatField[];
  /** Main stats de talisman proposées (porteur comme ALLIÉS) : slug, libellé
   *  et buffId du buff d'ÉQUIPE (`BID_ITEM_STAT_OOPARTS_*`, moteur § 15). */
  talismanMains: { key: string; label: string; buffId: string }[];
  /** Buffs/débuffs de scénario standardisés à impact (chips à bascule),
   *  par côté ET par sens : buffs/débuffs du lanceur, buffs/débuffs de la cible. */
  buffOptions: {
    atkBuff: DcBuffOption[];
    atkDebuff: DcBuffOption[];
    tgtBuff: DcBuffOption[];
    tgtDebuff: DcBuffOption[];
  };
  quirks: DcQuirkGroup[];
  /** Courbe du Codex, indexée PAR NIVEAU ([0] = niveau 0, [1..11] = paliers) :
   *  taux ‰ (ATK/DEF/HP) sur la stat de BASE. */
  codexTiers: { atk: number; def: number; hp: number }[];
  /** `% de PV max` du buff de guilde par NIVEAU (index 0 = sans guilde = 0) —
   *  résolu de la donnée damage (growth.guildMaxHp, spec § 16.2). */
  guildTiers: number[];
  /** `% de PV max` du buff de titre « Premium Body » (growth.titleMaxHp). */
  titleHpPct: number;
  /** Références d'effets LOCALISÉES (nom + icône + desc, glossaire du jeu),
   *  clés = `condRefKey(groupe)` pour les buffs référencés par les conditions
   *  `*HAS_BUFF*` (tag inline des mécaniques), id de tooltip pour les DoT des
   *  skills (lignes du Résultat).
   *  Id absent = sans nom dans le jeu (le client montre l'id brut). */
  effectRefs: Record<string, DcEffectRef>;
  /** Langue rendue — localise les DESCS du catalogue de skills chargé à la
   *  demande (seul texte que le client localise : la donnée arrive en
   *  dictionnaires complets, tout le reste vient pré-localisé du wrapper). */
  lang: Lang;
  labels: DcLabels;
  chaos: DcChaos;
}

/** Choix offerts pour le Personal Gift et l'équipement Chaos. */
export interface DcChaos {
  /** Nœuds saisis, texte de l'effet par niveau (index 0 = Lv1). */
  gift: { key: PersonalGiftNode; texts: string[] }[];
  /** Options de Chaos Module qui pèsent sur les dégâts, par classe. */
  modules: Record<string, { code: string; label: string }[]>;
  prisms: { code: string; label: string }[];
  /** Effet de la Gift Infusion, par héros qui en a une. */
  infusion: Record<string, string>;
  /** Bonus +15 saisissables : un effet, puis ses valeurs. */
  ascension: { key: string; label: string; values: { code: string; label: string }[] }[];
}

/** Saisie du Personal Gift et de l'équipement Chaos (prisme vide = ''). */
export interface ChaosPick {
  gift: Record<PersonalGiftNode, number>;
  module: string | null;
  prisms: string[];
  infusion: boolean;
  /** Bonus +15 de l'arme, puis de l'accessoire ('' = aucun). */
  ascension: string[];
}
/** Nom de stat sans le signe que le jeu lui colle en fr et es (« Dégâts + »,
 *  « Daño + ») : le montant signé qui suit le porte déjà. */
export const unsignedName = (name: string): string => name.replace(/\s*[-+]\s*$/, '');

export const EMPTY_CHAOS: ChaosPick = {
  gift: { win: 0, break: 0 },
  module: null,
  prisms: Array.from({ length: PRISM_SLOTS }, () => ''),
  infusion: false,
  ascension: ['', ''],
};

/** Un set choisi : le nombre de picks décide des pièces (1 → 4P, 2 → 2P+2P). */
export interface SetPick {
  setId: string;
  tier: number;
}

/** Un allié : perso + transcendance + main stat & enhancement (+0 à +10) du
 *  talisman porté + EE possédé / +10 (certains EE portent sur l'équipe) +
 *  arme/accessoire (des uniques portent des lignes `MY_TEAM*` — 24/08/2026) —
 *  tout est une entrée du moteur (Sevih 27/07/2026). */
export interface AllyPick {
  id: string | null;
  transcend: number;
  talisman: string | null;
  talismanLv: number;
  ee: boolean;
  eePlus: boolean;
  weapon: string | null;
  weaponTier: number;
  amulet: string | null;
  amuletTier: number;
}
export const EMPTY_ALLY: AllyPick = {
  id: null,
  transcend: 0,
  talisman: null,
  talismanLv: 10,
  ee: true,
  eePlus: true,
  weapon: null,
  weaponTier: 0,
  amulet: null,
  amuletTier: 0,
};
