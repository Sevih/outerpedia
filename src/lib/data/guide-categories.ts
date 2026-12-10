/**
 * SOURCE DE VÉRITÉ des catégories de guides. Ajouter une catégorie = une entrée ici.
 *
 * Contrairement au montage précédent (`_categories.json` + vue enregistrée +
 * 10 clés de locale dans 5 fichiers), TOUT vit ici : slug, ordre, icône (sprite
 * du jeu, namespace `images/ui/guides/`), libellé et description localisés.
 * Le contenu éditorial est du `LocalizedText` inline — pas des clés i18n — car
 * il appartient à la donnée guides, pas au chrome du site.
 *
 * Les slugs sont un CONTRAT D'URL hérité : jamais de renommage sans redirect.
 */
import type { LocalizedText } from '@contracts';

/**
 * Champs de `meta.json` normalement OPTIONNELS qu'une catégorie peut rendre
 * OBLIGATOIRES (sa vue en dépend). Vérifié au scan : le build casse au lieu de
 * laisser un guide disparaître d'une vue qui ne sait pas où le ranger.
 */
export type GuideRequirable =
  'tier' | 'bossId' | 'order' | 'group' | 'mapPos' | 'dungeons' | 'tower' | 'depth' | 'route';

/**
 * Bloc EXPLICATIF d'un mode de jeu (« comment ça marche »), affiché en bas de sa
 * page de catégorie. C'est de la DONNÉE, pas un composant : avant, ce bloc était
 * une fonction `ModeInfo` non exportée, enterrée au fond du fichier de liste du
 * seul mode qui en avait un — en écrire un deuxième aurait voulu dire écrire un
 * deuxième composant. Ici, un mode qui veut le sien remplit ce champ.
 */
export interface GuideCategoryInfo {
  /** De quoi parle le mode. */
  intro: LocalizedText & { en: string };
  /** Condition de déblocage, si le mode en a une. */
  unlock?: LocalizedText & { en: string };
  /** Horaires / cadence, si le mode en a. */
  schedule?: LocalizedText & { en: string };
  /** Fonctionnalités clés (liste à puces). */
  features?: readonly (LocalizedText & { en: string })[];
}

export interface GuideCategory {
  /** Ordre d'affichage sur la landing (croissant). */
  order: number;
  /** Sprite du jeu (collecté par le manifest d'assets sous `images/ui/guides/`). */
  icon: string;
  /**
   * ART de la vue de catégorie (fond de carte d'irregular-extermination…) —
   * même namespace et même collecte que les icônes (`images/ui/guides/`).
   * Déclaré ICI pour que le manifest d'assets et la vue lisent la même source.
   */
  art?: string;
  label: LocalizedText & { en: string };
  desc: LocalizedText & { en: string };
  /** Champs de meta exigés par la vue de cette catégorie. */
  requires?: readonly GuideRequirable[];
  /**
   * La page détail TITRE SUR LE BOSS : H1 centré au nom du monstre
   * (`meta.bossId`), sous-titre « Strategy Guide », partage aligné à droite.
   * Pour les modes où un guide EST la fiche d'un boss (Special Request) — le
   * titre du meta reste celui du SEO et des cartes de liste.
   */
  bossTitle?: boolean;
  /** Bloc « comment marche ce mode » (optionnel — tous n'en ont pas besoin). */
  info?: GuideCategoryInfo;
}

/**
 * PALIERS pédagogiques de `general-guides` (ordre de lecture conseillé).
 *
 * C'était auparavant une map `TIER_BY_SLUG` écrite À LA MAIN *dans le composant
 * React* : un guide absent de la map recevait `tier: null` et disparaissait
 * SILENCIEUSEMENT de la page. Ici le palier est une DONNÉE (`tier` du meta),
 * validée au scan — un guide sans palier casse le build.
 */
export const GUIDE_TIERS = {
  'first-steps': {
    order: 1,
    label: {
      en: 'First Steps',
      jp: '最初のステップ',
      kr: '첫 걸음',
      zh: '入门',
      fr: 'Premiers pas',
      es: 'Primeros pasos',
    },
  },
  pulls: {
    order: 2,
    label: {
      en: 'Banners & Pulls',
      jp: 'バナー & ガチャ',
      kr: '배너 & 뽑기',
      zh: '卡池 & 抽卡',
      fr: 'Bannières & pulls',
      es: 'Banners e invocaciones',
    },
  },
  economy: {
    order: 3,
    label: {
      en: 'Resources & Daily Loop',
      jp: 'リソース & デイリー',
      kr: '자원 & 데일리 루틴',
      zh: '资源 & 日常',
      fr: 'Ressources & routine quotidienne',
      es: 'Recursos y rutina diaria',
    },
  },
  'heroes-gear': {
    order: 4,
    label: {
      en: 'Heroes & Gear',
      jp: 'ヒーロー & 装備',
      kr: '영웅 & 장비',
      zh: '角色 & 装备',
      fr: 'Héros & gear',
      es: 'Héroes y Gear',
    },
  },
} as const satisfies Record<string, { order: number; label: LocalizedText & { en: string } }>;

/** Clé de palier (`tier` du meta d'un guide `general-guides`). */
export type GuideTierKey = keyof typeof GUIDE_TIERS;

/** Paliers dans l'ordre de lecture. */
export const GUIDE_TIER_KEYS = (Object.keys(GUIDE_TIERS) as GuideTierKey[]).sort(
  (a, b) => GUIDE_TIERS[a].order - GUIDE_TIERS[b].order,
);

/** Garde de type. */
export function isGuideTier(value: string): value is GuideTierKey {
  return Object.hasOwn(GUIDE_TIERS, value);
}

export const GUIDE_CATEGORIES = {
  'general-guides': {
    order: 1,
    icon: 'CM_EtcMenu_Side_Story',
    /** La vue en paliers exige un `tier` sur chaque guide (validé au scan). */
    requires: ['tier'],
    label: {
      en: 'General Guides',
      jp: '総合ガイド',
      kr: '일반 가이드',
      zh: '综合攻略',
      fr: 'Guides généraux',
      es: 'Guías generales',
    },
    desc: {
      en: 'Master game fundamentals: combat mechanics, character progression, equipment systems, and essential beginner tips for new players.',
      jp: 'ゲームの基礎をマスター：戦闘メカニクス、キャラクター育成、装備システム、初心者向け必須ヒント。',
      kr: '게임 기초 마스터: 전투 메커닉, 캐릭터 성장, 장비 시스템, 초보자를 위한 필수 팁.',
      zh: '掌握游戏基础机制：新玩家需知、角色养成、战斗和装备。',
      fr: "Maîtrisez les fondamentaux du jeu : mécaniques de combat, progression des personnages, systèmes d'équipement et conseils essentiels pour les nouveaux joueurs.",
      es: 'Domina los fundamentos del juego: mecánicas de combate, progresión de personajes, sistemas de equipo y consejos esenciales para nuevos jugadores.',
    },
  },
  adventure: {
    order: 2,
    icon: 'CM_EtcMenu_Adventure',
    /**
     * Le SCÉNARIO, découpé en saisons : la vue en fait une section par saison et
     * une carte par stage guidé — l'art de la zone en fond, le boss dessous
     * quand le lecteur accepte le spoiler.
     *
     * Rien de tout ça ne se devine, d'où les trois champs exigés. `dungeons` =
     * la paire [Normal, Hard] du stage (le jeu ne relie PAS les deux : ni group
     * ni difficulty sur les donjons d'histoire — cf. `GuideMeta.dungeons`), d'où
     * la vue tire la zone, le nom du stage et le badge de difficulté. `bossId` =
     * le boss du guide, révélé par le toggle spoiler. `order` = saison × 100 +
     * épisode : la SECTION dans laquelle la carte tombe, parce que la saison de
     * la donnée n'est pas celle du jeu (cf. `GuideMeta.order`).
     */
    requires: ['dungeons', 'bossId', 'order'],
    label: {
      en: 'Adventure',
      jp: '冒険',
      kr: '모험',
      zh: '冒险',
      fr: 'Adventure',
      es: 'Aventura',
    },
    desc: {
      en: 'Detailed strategies to defeat challenging Adventure bosses: recommended teams, mechanics explanation, and stage tips.',
      jp: '冒険モードの強敵ボス攻略：おすすめチーム編成、メカニクス解説、ステージ攻略のヒント。',
      kr: '모험 모드의 강력한 보스를 공략하기 위한 상세 전략: 추천 팀 구성, 메커닉 설명, 스테이지 팁.',
      zh: '击败具有挑战性的主线故事模式首领的详细策略：了解推荐队伍、关卡机制和阶段提示。',
      fr: "Stratégies détaillées pour vaincre les Boss d'Adventure exigeants : équipes recommandées, explication des mécaniques et conseils par stage.",
      es: 'Estrategias detalladas para derrotar a los jefes desafiantes de Aventura: equipos recomendados, explicación de mecánicas y consejos por etapa.',
    },
  },
  'adventure-license': {
    order: 3,
    icon: 'CM_Adventure_License',
    /**
     * Mode PERMANENT à combats désignés : `group` = le combat que le guide
     * couvre (un donjon Weekly Conquest ou Promotion Challenge, seul dans son
     * groupe — son échelle de stages vit dans ses rangs), `bossId` = le boss du
     * donjon (og:image de la page détail — il n'y en avait aucune avant).
     *
     * Pas d'`order` : le mode n'a ni saison ni calendrier qui l'ordonnerait, et
     * les licences se lisent comme une galerie. La vue trie donc sur le titre,
     * comme auparavant.
     */
    requires: ['group', 'bossId'],
    label: {
      en: 'Adventure License',
      jp: '冒険者ライセンス',
      kr: '모험 라이선스',
      zh: '冒险许可证',
      fr: 'Adventure License',
      es: 'Licencia aventura',
    },
    desc: {
      en: 'Guides for all Adventure License battles, including Promotion Fights: learn enemy mechanics, team recommendations, and strategies for every stage.',
      jp: '冒険者ライセンスの全バトル攻略（昇格戦を含む）：敵のメカニクス、推奨チーム、各ステージの攻略法を解説。',
      kr: '모험자 라이선스의 모든 전투 공략(승급전을 포함): 적 메커닉, 추천 팀, 각 스테이지별 전략을 안내합니다.',
      zh: '包含"晋升战斗"在内的冒险许可证指南——了解关卡机制、推荐队伍以及战斗策略。',
      fr: "Guides de tous les combats d'Adventure License, Promotion Fights compris : mécaniques ennemies, équipes recommandées et stratégies pour chaque stage.",
      es: 'Guías de todas las batallas de Licencia aventura, incluidos los Combates de Ascenso: mecánicas enemigas, equipos recomendados y estrategias para cada etapa.',
    },
  },
  'chaos-rift': {
    order: 4,
    icon: 'CM_Adventure_Chaos_Lift',
    /**
     * Chaos Rift et ses Depths (patch 1.4.23). Les règles du mode vivent dans le
     * bloc `info` ; les chiffres de combat (Tiers, effets de boss) viennent de
     * `data/generated/chaos-rift.json`, lus par les guides. Le lien donjon →
     * restrictions d'élément est côté serveur : aucune liste par boss ici.
     */
    info: {
      intro: {
        en: 'Chaos Rift is a mode where you fight through 3 waves of bosses made stronger by a widening dimensional rift. Before each run, pick a Tier from 1 to 10: higher Tiers make bosses stronger, but also raise the gear drop rate and the currency rewards. In each wave, choose which boss to fight among those offered. Each boss can carry random Boss Effects and restricts the elements of your team. Clearing waves fills your Rift progress; at 100%, Chaos Rift Depths opens for one run with better rewards.',
        jp: 'カオスリフトは、亀裂が広がった次元の影響で強化されたボスを、3つのウェーブで倒して進むコンテンツです。挑戦前に1～10の段階を選びます。段階が上がるほどボスは強くなりますが、装備報酬のドロップ率と財貨報酬も上がります。各ウェーブでは、提示されたボスの中から戦う相手を選びます。ボスにはランダムな効果が付くことがあり、ボスごとに編成の属性制限があります。ウェーブをクリアすると進行度が上がり、100%に達するとカオスリフト深層に1回挑戦でき、より豪華な報酬を獲得できます。',
        kr: '카오스 리프트는 한층 균열된 차원의 영향으로 강화된 보스들을 3회의 Wave에 걸쳐 무찔러 나아가는 콘텐츠입니다. 도전 전에 1~10단계 중 하나를 선택합니다. 단계가 높을수록 보스가 강해지지만, 장비 보상의 드롭율과 재화 보상도 상승합니다. 각 Wave에서는 제시된 보스 중 상대할 보스를 선택합니다. 보스에게는 무작위 효과가 붙을 수 있으며, 보스마다 속성 편성 제한이 있습니다. Wave를 클리어하면 진행도가 오르고, 100%가 되면 카오스 리프트 심층을 1회 플레이할 수 있으며 더 큰 보상이 지급됩니다.',
        zh: '混沌裂隙中，首领因次元进一步破裂而变得更强，你需要在3波中逐一击败它们。每次挑战前选择1至10阶段：阶段越高，首领越强，但装备奖励的掉落概率和货币奖励也越高。每一波都可以从提供的首领中选择对手。首领可能带有随机效果，且每名首领都有编队属性限制。通关波次会提升裂隙进度，达到100%后可挑战1次混沌裂隙深层，奖励更加丰厚。',
        fr: "La Faille du chaos est un mode où vous affrontez 3 vagues de boss renforcés par une dimension de plus en plus fracturée. Avant chaque run, choisissez un niveau de 1 à 10 : plus il est élevé, plus les boss sont puissants, mais plus le taux d'obtention d'équipement et les ressources reçues augmentent. À chaque vague, choisissez le boss à affronter parmi ceux proposés. Chaque boss peut porter des effets aléatoires et impose des restrictions d'élément à votre équipe. Chaque vague terminée fait progresser la faille ; à 100 %, les Profondeurs de la faille du chaos s'ouvrent pour un run aux meilleures récompenses.",
        es: 'La Grieta del Caos es un modo en el que te enfrentas a 3 oleadas de jefes que se han vuelto más fuertes por la fractura de la dimensión. Antes de cada partida, elige un nivel del 1 al 10: cuanto más alto, más fuertes son los jefes, pero también aumentan la probabilidad de obtener equipo y los recursos recibidos. En cada oleada, elige a qué jefe enfrentarte entre los propuestos. Cada jefe puede tener efectos aleatorios e impone restricciones de elemento a tu equipo. Cada oleada superada aumenta el progreso de la grieta; al 100%, se abren las Profundidades de la Grieta del Caos para una partida con mejores recompensas.',
      },
      unlock: {
        en: 'Unlock condition: clear all of Origin Story Season 1 on Very Hard (last stage: 10-5 "Because, I Wanted to See You.").',
        jp: '解放条件：オリジンストーリー シーズン1をベリーハードですべてクリア（最終ステージ：10-5「あなたに会いたくて」）。',
        kr: '해금 조건: 오리진 스토리 시즌 1을 베리 하드 난이도로 모두 클리어(마지막 스테이지: 10-5 「당신을 만나고 싶어서」).',
        zh: '解锁条件：通关起源剧情第1季的全部极难关卡（最终关卡：10-5「因为想与你相见」）。',
        fr: "Condition de déblocage : terminer toute la saison 1 de l'Histoire d'origine en Très difficile (dernier stage : 10-5 « Parce que je voulais te voir. »).",
        es: 'Condición de desbloqueo: completa toda la temporada 1 de Historia de Origen en Muy difícil (última fase: 10-5 «Porque quería verte.»).',
      },
      schedule: {
        en: '1 entry per day, plus 1 extra entry that can be bought for 250 Free Ether. Entries and hero participation reset with the daily reset. Abandoning a run keeps the rewards earned so far, but still uses the entry.',
        jp: '入場は1日1回。さらに250無償エーテルで1回分を追加購入できます。入場回数とヒーローの参加回数は毎日のリセットで回復します。挑戦を中断しても、それまでに獲得した報酬は確定しますが、入場回数は消費されます。',
        kr: '입장은 하루 1회이며, 무료 에테르 250개로 1회를 추가 구매할 수 있습니다. 입장 횟수와 영웅의 참여 횟수는 매일 초기화 시 회복됩니다. 중도 포기 시 그때까지 입수한 보상은 확정되지만 입장 횟수는 소모됩니다.',
        zh: '每天可进入1次，另可花费250免费以太额外购买1次。入场次数与英雄的参战次数随每日重置恢复。中途放弃时仍可获得目前为止的奖励，但会消耗入场次数。',
        fr: "1 entrée par jour, plus 1 entrée supplémentaire à acheter pour 250 Éther libre. Les entrées et les participations des héros se rechargent à la réinitialisation quotidienne. Abandonner un run conserve les récompenses obtenues jusque-là, mais consomme l'entrée.",
        es: '1 entrada al día, más 1 entrada adicional que se puede comprar por 250 de Éter gratis. Las entradas y las participaciones de los héroes se restablecen con el reinicio diario. Abandonar una partida conserva las recompensas obtenidas hasta ese momento, pero consume la entrada.',
      },
      features: [
        {
          en: 'Tier: 10 Tiers; each one unlocks after you clear the previous one. Gold rewards are also boosted by monthly subscriptions, returning player buffs, Mirsha Supporters and Title Buffs that are not limited to a specific content.',
          jp: '段階：全10段階。各段階は、ひとつ前の段階をクリアすると解放されます。報酬のゴールドの量には、マンスリー、復帰プレイヤー、メルシャサポーターズ、特定のコンテンツに限定されない称号バフの効果も適用されます。',
          kr: '단계: 총 10단계이며, 각 단계는 이전 단계를 클리어하면 개방됩니다. 보상 중 골드의 수량은 월정액, 복귀 유저, 메르샤 서포터즈, 콘텐츠가 지정되지 않은 칭호 버프의 영향도 받습니다.',
          zh: '阶段：共10个阶段，每个阶段需通关上一阶段后解锁。奖励中的金币数量还受月卡、回归玩家增益、美洛沙支援者以及不限特定玩法的称号增益影响。',
          fr: "Niveau : 10 niveaux ; chacun se débloque après avoir terminé le précédent. L'Or reçu dépend aussi des abonnements mensuels, des bonus de retour, des Soutiens de Mirsha et des bonus de titre non limités à un contenu spécifique.",
          es: 'Nivel: 10 niveles; cada uno se desbloquea al completar el anterior. La cantidad de Oro también se ve afectada por las suscripciones mensuales, los buffs de jugadores que regresan, Mirsha Supporters y los bonos de título no restringidos a contenido específico.',
        },
        {
          en: 'Boss Effects: a boss can have up to 2 effects, drawn at random. Check them before choosing your allies.',
          jp: 'ボスに適用される効果：ボス1体につき最大2つの効果がランダムで付与されます。仲間を編成する前に確認しましょう。',
          kr: '보스 적용 효과: 보스마다 최대 2개의 효과가 무작위로 부여됩니다. 아군을 편성하기 전에 확인하세요.',
          zh: '首领应用效果：每名首领最多带有2个随机效果。选择上阵同伴前请先确认。',
          fr: 'Effets du boss : un boss peut avoir jusqu’à 2 effets, tirés au hasard. Consultez-les avant de choisir vos alliés.',
          es: 'Efectos del jefe: un jefe puede tener hasta 2 efectos, elegidos al azar. Revísalos antes de elegir a tus aliados.',
        },
        {
          en: 'Change Team: each hero can take part in 2 waves per day, and each boss restricts the elements of your team. The game shows the restrictions before the fight.',
          jp: '編成変更：仲間はそれぞれ1日2ウェーブまで参加でき、ボスごとに編成の属性制限があります。制限は戦闘前に表示されます。',
          kr: '동료 편성: 각 동료는 하루 2회의 Wave까지 참여할 수 있으며, 보스마다 속성 편성 제한이 있습니다. 제한은 전투 전에 표시됩니다.',
          zh: '更改编队：每名同伴每天最多参加2波，且各首领对编队属性有限制。限制会在战斗前显示。',
          fr: "Changer d'équipe : chaque héros peut participer à 2 vagues par jour, et chaque boss impose des restrictions d'élément à votre équipe. Le jeu les affiche avant le combat.",
          es: 'Cambiar equipo: cada héroe puede participar en 2 oleadas al día, y cada jefe impone restricciones de elemento a tu equipo. El juego las muestra antes del combate.',
        },
        {
          en: 'Depths: once your progress reaches 100%, play Chaos Rift Depths once. Its clear reward lets you claim one gear piece among 3, with up to 3 rerolls.',
          jp: '深層：進行度が100%に達すると、カオスリフト深層に1回挑戦できます。クリア報酬では3つの装備から1つを選んで受け取れ、最大3回まで再抽選できます。',
          kr: '심층: 진행도가 100%가 되면 카오스 리프트 심층을 1회 플레이할 수 있습니다. 클리어 보상으로 3개의 장비 중 1개를 선택해 받을 수 있으며, 최대 3회까지 재산정할 수 있습니다.',
          zh: '深层：进度达到100%后，可挑战1次混沌裂隙深层。通关奖励可从3件装备中选择1件领取，最多可重抽3次。',
          fr: "Profondeurs : une fois la progression à 100 %, jouez une fois les Profondeurs de la faille du chaos. Leur récompense de fin vous fait choisir une pièce d'équipement parmi 3, avec jusqu'à 3 relances.",
          es: 'Profundidades: cuando el progreso llega al 100%, juega una vez las Profundidades de la Grieta del Caos. Su recompensa final te deja elegir una pieza de equipo entre 3, con hasta 3 cambios.',
        },
        {
          en: 'Rewards: Chaos Reactors, Chaos Modules, Astral Prisms, Fragments of Potential (for the Personal Gift) and Gold.',
          jp: '報酬：カオスリアクター、カオスモジュール、アストラルプリズム、力量のかけら（パーソナルギフト用）、ゴールド。',
          kr: '보상: 카오스 리액터, 카오스 모듈, 아스트럴 프리즘, 역량의 편린(퍼스널 기프트용), 골드.',
          zh: '奖励：混沌反应器、混沌模块、星界棱镜、实力碎片（用于个人天赋）以及金币。',
          fr: 'Récompenses : Réacteurs du chaos, Modules du chaos, prismes astraux, Fragments de potentiel (pour le Don personnel) et Or.',
          es: 'Recompensas: Reactores del Caos, Módulos del Caos, prismas astrales, Fragmentos de potencial (para el Don personal) y Oro.',
        },
      ],
    },
    label: {
      en: 'Chaos Rift',
      jp: 'カオスリフト',
      kr: '카오스 리프트',
      zh: '混沌裂隙',
      fr: 'Faille du chaos',
      es: 'Grieta del Caos',
    },
    desc: {
      en: 'Chaos Rift and Depths guides: Tiers, waves and bosses, Boss Effects, team restrictions and rewards.',
      jp: 'カオスリフトと深層の攻略：段階、ウェーブとボス、ボスに適用される効果、編成制限、報酬。',
      kr: '카오스 리프트와 심층 공략: 단계, Wave와 보스, 보스 적용 효과, 편성 제한, 보상.',
      zh: '混沌裂隙与深层攻略：阶段、波次与首领、首领应用效果、编队限制与奖励。',
      fr: 'Guides de la Faille du chaos et de ses Profondeurs : niveaux, vagues et boss, effets des boss, restrictions d’équipe et récompenses.',
      es: 'Guías de la Grieta del Caos y sus Profundidades: niveles, oleadas y jefes, efectos de los jefes, restricciones de equipo y recompensas.',
    },
  },
  'guild-raid': {
    order: 5,
    icon: 'CM_Lobby_Sub_Guild',
    label: {
      en: 'Guild Raid',
      jp: 'ギルドレイド',
      kr: '길드 레이드',
      zh: '公会突袭',
      fr: 'Guild Raid',
      es: 'Incursión de Gremio',
    },
    desc: {
      en: 'Comprehensive strategies for Guild Raids: boss mechanics, optimal team setups, and damage-maximizing tactics to achieve the highest raid scores.',
      jp: 'ギルドレイド完全攻略：ボスメカニクス、最適なチーム編成、最高スコアを狙うためのダメージ最大化戦術。',
      kr: '길드 레이드 완벽 공략: 보스 메커닉, 최적 팀 구성, 최고 점수를 위한 데미지 극대화 전술.',
      zh: '公会突袭综合策略——学习首领机制、参考最佳队伍以获得最高伤害或是最高分数。',
      fr: 'Stratégies complètes pour les Guild Raid : mécaniques de Boss, équipes optimales et tactiques pour maximiser les dégâts et viser les meilleurs scores de Raid.',
      es: 'Estrategias completas para Incursiones de Gremio: mecánicas de jefes, equipos óptimos y tácticas para maximizar el daño y lograr la mejor puntuación del raid.',
    },
  },
  'world-boss': {
    order: 6,
    icon: 'CM_Adventure_WorldBoss',
    label: {
      en: 'World Boss',
      jp: 'ワールドボス',
      kr: '월드 보스',
      zh: '世界Boss',
      fr: 'World Boss',
      es: 'Jefe mundial',
    },
    desc: {
      en: 'Comprehensive strategies to achieve SSS rank in Extreme League World Boss battles: optimal team setups, rotation timing, and damage maximization.',
      jp: 'エクストリームリーグのワールドボス戦でSSSランクを達成するための完全攻略：最適なチーム編成、スキルローテーション、ダメージ最大化。',
      kr: '익스트림 리그 월드 보스전에서 SSS 등급을 달성하기 위한 완벽 공략: 최적 팀 구성, 스킬 로테이션, 데미지 극대화.',
      zh: '在世界首领战极限联赛中实现SSS排名的综合策略：优化队伍设置、学习轮换技巧和伤害最大化策略。',
      fr: 'Stratégies complètes pour atteindre le rang SSS en World Boss, Extreme League : équipes optimales, timing des rotations et maximisation des dégâts.',
      es: 'Estrategias completas para lograr el rango SSS en las batallas de Jefe mundial de la Liga Extrema: equipos óptimos, timing de rotación y maximización del daño.',
    },
  },
  'dimensional-singularity': {
    order: 7,
    icon: 'CM_Gate_Icon_Monad',
    info: {
      intro: {
        en: 'Dimensional Singularity is an endgame mode accessible from Monad Gate by switching to Dimensional Singularity Mode. A different Singularity boss is active each day from Wednesday to Sunday, and your daily score determines your ranking and rewards. There is no daily entry limit: each new daily best adds its gain to your total score, and Mock Battle lets you try any boss without rewards.',
        jp: '次元特異点はモナドゲートから「次元特異点モード」に切り替えてアクセスするエンドコンテンツです。水曜から日曜まで、毎日異なる特異点ボスが出現し、その日のスコアによってランキングと報酬が決まります。1日の挑戦回数に制限はなく、その日の最高スコアを更新するたびに増えた分が累計スコアに加算されます。模擬戦では報酬なしで好きなボスに挑戦できます。',
        kr: '차원 특이점은 모나드 게이트에서 「차원 특이점 모드」로 전환하여 접근하는 엔드 콘텐츠입니다. 수요일부터 일요일까지 매일 다른 특이점 보스가 등장하며, 일일 점수에 따라 랭킹과 보상이 결정됩니다. 하루 입장 횟수 제한은 없으며, 그날의 최고 점수를 갱신할 때마다 늘어난 만큼이 누적 점수에 더해집니다. 모의전에서는 보상 없이 원하는 보스에 도전할 수 있습니다.',
        zh: '次元奇点是从单子门切换至「次元奇点模式」进入的终局内容。每周三到周日，每天会出现不同的奇点Boss，当日分数将决定排名与奖励。每日挑战次数不限：每次刷新当日最高分，增加的部分会计入总分；模拟战可无奖励地挑战任意Boss。',
        fr: "Dimensional Singularity est un mode de fin de jeu accessible depuis Monad Gate en passant en Dimensional Singularity Mode. Un Boss Singularity différent est actif chaque jour du mercredi au dimanche, et votre score quotidien détermine votre classement et vos récompenses. Il n'y a pas de limite d'entrées : chaque nouveau meilleur score du jour ajoute sa progression au score total, et le Mock Battle permet d'essayer n'importe quel boss sans récompense.",
        es: 'La Singularidad Dimensional es un modo de fin de juego accesible desde Puerta Monad al cambiar al Modo Singularidad Dimensional. Un jefe de Singularidad diferente está activo cada día de miércoles a domingo, y tu puntuación diaria determina tu clasificación y recompensas. No hay límite diario de entradas: cada nueva mejor puntuación del día suma su mejora a la puntuación total, y la Batalla simulada permite probar cualquier jefe sin recompensas.',
      },
      unlock: {
        en: "Unlock condition: clear stage 5-14 (Notia's Letter) of Origin Story Season 2 Normal, the last stage of Area 5.",
        jp: '解放条件：オリジンストーリー シーズン2 ノーマル、エリア5の最終ステージ5-14「ノティアの手紙」をクリア。',
        kr: '해금 조건: 오리진 스토리 시즌 2 노말 5지역의 마지막 스테이지 5-14 「노티아의 편지」 클리어.',
        zh: '解锁条件：通关起源剧情第二季普通难度第5区域的最终关卡5-14「诺缇亚的信」。',
        fr: "Condition de déblocage : clear le stage 5-14 (Lettre de Notia) de l'Origin Story Season 2 en Normal, dernier stage de l'Area 5.",
        es: 'Condición de desbloqueo: completa la fase 5-14 (Carta de Notia) de Origin Story Season 2 Normal, la última fase del Area 5.',
      },
      schedule: {
        en: 'Open every week from Wednesday 00:00 UTC to Sunday 23:59 UTC. The target boss changes daily at 00:00 UTC. No entry limit; the daily reward requires at least one run per day.',
        jp: '毎週水曜00:00 UTCから日曜23:59 UTCまで開放。対象ボスは毎日00:00 UTCに変化。挑戦回数の制限はなく、日次報酬には1日1回以上の挑戦が必要。',
        kr: '매주 수요일 00:00 UTC부터 일요일 23:59 UTC까지 개방. 대상 보스는 매일 00:00 UTC에 변경. 입장 횟수 제한은 없으며, 일일 보상은 하루 1회 이상 도전해야 받을 수 있음.',
        zh: '每周三00:00 UTC至周日23:59 UTC开放。目标Boss每日00:00 UTC更换。挑战次数不限，每日至少挑战1次才能获得每日奖励。',
        fr: "Ouvert chaque semaine du mercredi 00:00 UTC au dimanche 23:59 UTC. Le Boss cible change chaque jour à 00:00 UTC. Pas de limite d'entrées ; la récompense quotidienne demande au moins un run par jour.",
        es: 'Abierto cada semana de miércoles 00:00 UTC a domingo 23:59 UTC. El jefe objetivo cambia diariamente a las 00:00 UTC. Sin límite de entradas; la recompensa diaria requiere al menos una partida al día.',
      },
      features: [
        {
          en: 'Singularity Repel: launch the daily boss battle.',
          jp: '特異点討伐：その日のボス戦を開始する。',
          kr: '특이점 격퇴: 당일 보스전을 시작합니다.',
          zh: '奇点击退：开始当日的Boss战斗。',
          fr: 'Singularity Repel : lance le combat de Boss du jour.',
          es: 'Repeler Singularidad: inicia la batalla diaria contra el jefe.',
        },
        {
          en: "Equipment Inspection: opens the Inventory, where Singularity activation and ascension now take place — enhancing to +10, reforging, activating, ascending to +15 and recalculating options all follow on the Gear Enhancement screen. Ascending boosts the gear's main stat(s) and grants 3 extra Reforge attempts; reaching Enhancement +15 then adds a random bonus stat (type depends on the slot, value is random).",
          jp: '装備点検：インベントリを開く。特異点の活性化と昇華はそこで行う。+10までの強化、再鍛造、活性化、+15までの昇華、オプション再算定を装備の強化画面で続けて行える。昇華により装備のメインステータスが上昇し、再鍛造回数が+3される。さらに強化+15に到達するとランダムな追加ステータスが付与される（種類は装備スロットに依存、数値はランダム）。',
          kr: '장비 점검: 인벤토리를 엽니다. 특이점 활성화와 승화는 이곳에서 진행합니다. +10 강화, 재련, 활성화, +15 승화, 옵션 재산정을 장비 강화 화면에서 이어서 진행할 수 있습니다. 승화 시 장비의 메인 스탯이 상승하고 재련 횟수가 +3되며, 강화 +15에 도달하면 추가 랜덤 스탯이 부여됩니다(종류는 장비 슬롯에 따라 다르며, 수치는 랜덤).',
          zh: '装备检查：打开背包，奇点激活与升华现已在此进行——强化至+10、重铸、激活、升华至+15与选项重算可在装备强化界面依次完成。升华会提升装备的主属性数值并获得+3次重铸机会；强化等级达到+15时还会附加一项随机额外属性（类型取决于装备槽位，数值随机）。',
          fr: "Equipment Inspection : ouvre l'inventaire, où se font désormais l'activation et l'ascension Singularity — l'enhancement jusqu'à +10, le reforge, l'activation, l'ascension jusqu'à +15 et le recalcul des options s'enchaînent sur l'écran d'enhancement du gear. L'ascension augmente la/les stat(s) principale(s) et octroie 3 tentatives de Reforge supplémentaires ; atteindre Enhancement +15 ajoute alors une stat bonus aléatoire (le type dépend du slot, la valeur est aléatoire).",
          es: 'Inspección de equipo: abre el Inventario, donde ahora se realizan la activación y ascensión de Singularidad — mejorar a +10, reforjar, activar, ascender a +15 y recalcular opciones, todo se hace en la pantalla de Mejora de Gear. Ascender aumenta la(s) estadística(s) principal(es) del equipo y otorga 3 intentos extra de Reforjado; alcanzar la Mejora +15 añade entonces una estadística bonus aleatoria (el tipo depende del slot, el valor es aleatorio).',
        },
        {
          en: 'Ranking Report: claim daily rewards based on your score the previous day.',
          jp: 'ランキングレポート：前日のスコアに応じた日次報酬を受け取る。',
          kr: '랭킹 보고서: 전일 점수에 따른 일일 보상을 수령합니다.',
          zh: '排名报告：根据前一日分数领取每日奖励。',
          fr: 'Ranking Report : récupérez vos récompenses quotidiennes en fonction de votre score de la veille.',
          es: 'Informe de Clasificación: reclama las recompensas diarias según tu puntaje del día anterior.',
        },
      ],
    },
    label: {
      en: 'Dimensional Singularity',
      jp: '次元特異点',
      kr: '차원 특이점',
      zh: '次元奇点',
      fr: 'Dimensional Singularity',
      es: 'Singularidad Dimensional',
    },
    desc: {
      en: 'Daily-rotating Singularity boss guides: schedule, mechanics, ranking score targets, and Singularity Ascension gear progression.',
      jp: '日替わりで変わる特異点ボスの攻略：スケジュール、メカニクス、ランキングスコア目標、特異点昇華装備強化。',
      kr: '매일 바뀌는 특이점 보스 공략: 일정, 메커닉, 랭킹 점수 목표, 특이점 승화 장비 강화.',
      zh: '每日轮换的奇点Boss攻略：日程、机制、排名分数目标，以及奇点升华装备强化。',
      fr: 'Guides quotidiens des Boss de Singularity en rotation : planning, mécaniques, objectifs de score au classement et progression du gear Singularity Ascension.',
      es: 'Guías de jefes de Singularidad con rotación diaria: horario, mecánicas, objetivos de puntaje del ranking y progresión de equipo de Ascensión de Singularidad.',
    },
  },
  'joint-challenge': {
    order: 8,
    icon: 'CM_Adventure_Cooperation',
    label: {
      en: 'Joint Challenge',
      jp: '合同チャレンジ',
      kr: '합동 챌린지',
      zh: '联合挑战',
      fr: 'Joint Challenge',
      es: 'Desafío conjunto',
    },
    desc: {
      en: 'Score higher in Joint Challenge battles with advanced strategies: best team compositions, skill timing, and synergy tips for top rankings.',
      jp: '共同作戦で高スコアを狙うための上級攻略：最適なチーム編成、スキルタイミング、シナジー活用のコツ。',
      kr: '합동 챌린지에서 높은 점수를 얻기 위한 고급 공략: 최적 팀 구성, 스킬 타이밍, 시너지 활용 팁.',
      zh: '使用高级战略在"联合挑战"中获得更高分：获悉顶尖排名的队伍组合、技能时机安排及协同技巧。',
      fr: "Visez de meilleurs scores en Joint Challenge : stratégies avancées, meilleures compositions d'équipe, timing des skills et synergies pour le haut du classement.",
      es: 'Consigue más puntaje en el Desafío conjunto con estrategias avanzadas: mejores composiciones de equipo, timing de skills y sinergias para el top del ranking.',
    },
  },
  'special-request': {
    order: 9,
    icon: 'CM_EtcMenu_Challenge',
    /**
     * Mode PERMANENT à combats désignés : chaque guide porte le `group` de son
     * échelle de stages dans son meta (validé au scan) — la vue de catégorie
     * en dépend pour ranger les guides par mode (Identification / Ecology
     * Study) sans table slug→élément en dur. `order` porte l'ordre ÉDITORIAL
     * des colonnes et des cartes (Identification d'abord, choix conservé — les
     * ids de donjons du jeu mettraient Ecology en tête). `bossId` nomme la
     * carte : le nom du BOSS, pas le titre du guide (souvent générique).
     */
    requires: ['group', 'order', 'bossId'],
    /** La page détail titre sur le boss — un guide SR est la fiche d'un boss. */
    bossTitle: true,
    label: {
      en: 'Special Request',
      jp: '特別依頼',
      kr: '특별 의뢰',
      zh: '特别委托',
      fr: 'Special Request',
      es: 'Encargo Especial',
    },
    desc: {
      en: 'In-depth strategies for Special Request missions: Ecology Study and Identification. Learn boss mechanics, team synergies, and key tactics for success.',
      jp: '特別依頼ミッション徹底攻略：生態調査と正体究明。ボスメカニクス、チームシナジー、勝利のための重要戦術を解説。',
      kr: '특별 의뢰 미션 완벽 공략: 생태 조사 및 정체 규명. 보스 메커닉, 팀 시너지, 성공을 위한 핵심 전술을 소개합니다.',
      zh: '深入解析特别委托：生态调查/查清身份。 学习过关所需的首领机制、队伍配合和关键策略。',
      fr: "Stratégies approfondies des missions Special Request, Ecology Study et Identification : mécaniques de Boss, synergies d'équipe et tactiques clés pour réussir.",
      es: 'Estrategias detalladas para las misiones de Encargo Especial, Estudio de Ecología e Identificación: mecánicas de jefes, sinergias de equipo y tácticas clave.',
    },
  },
  'irregular-extermination': {
    order: 10,
    icon: 'CM_Irregular_Infiltrate',
    /** Fond de la vue carte : l'écran Irregular Chase du jeu (pins posés dessus). */
    art: 'T_Irregular_Chase_Bg',
    /**
     * Mode PERMANENT à combats désignés : `group` = la poursuite que le guide
     * couvre (rendu + butin en découlent), `bossId` = le nom et le portrait du
     * pin (namespace boss existant — jamais une 2e copie du sprite), `order` =
     * le GroupID du jeu (1..4), qui est aussi l'ordre croissant de difficulté,
     * `mapPos` = la position du pin sur l'art de la catégorie (parti pris :
     * la vue est une CARTE, pas une grille). Pas de calendrier : rien à trier
     * par saison.
     */
    requires: ['group', 'bossId', 'order', 'mapPos'],
    label: {
      en: 'Irregular Extermination',
      jp: 'イレギュラー掃討',
      kr: '이레귤러 소탕',
      zh: '异形怪歼灭战',
      fr: 'Irregular Extermination',
      es: 'Exterminio Irregular',
    },
    desc: {
      en: 'Boss guides for the Irregular Extermination Project mode: learn boss patterns, recommended teams, and effective strategies for each stage.',
      jp: 'イレギュラー殲滅戦モードのボス攻略：ボスのパターン、推奨チーム、各ステージの効果的な戦略を紹介。',
      kr: '이레귤러 섬멸전 모드의 보스 공략: 보스 패턴, 추천 팀 구성, 각 스테이지별 효율적인 전략.',
      zh: '异形怪歼灭战首领攻略——了解每阶段首领的模式、推荐队伍和有效对策。',
      fr: 'Guides des Boss du mode Irregular Extermination Project : patterns des Boss, équipes recommandées et stratégies efficaces pour chaque stage.',
      es: 'Guías de jefes para el modo Proyecto de Exterminio Irregular: patrones de los jefes, equipos recomendados y estrategias efectivas para cada etapa.',
    },
  },
  'monad-gate': {
    order: 11,
    icon: 'CM_Adventure_MonadGate',
    /**
     * Les PROFONDEURS et leurs routes : la vue en fait deux sections (Story 1-5,
     * Endless 6-10 avec sélecteur de profondeur) et une carte par route. `depth`
     * et `route` sont DÉCLARÉS (requis au scan) — ils étaient auparavant lus
     * dans le slug (`depth6-route2`) ; `variants` (optionnel) porte le nombre de
     * layouts de map d'une route, à la place d'un `VARIANT_DEPTHS` en dur.
     */
    requires: ['depth', 'route'],
    label: {
      en: 'Monad Gate',
      jp: 'モナドゲート',
      kr: '모나드 게이트',
      zh: '单子门',
      fr: 'Monad Gate',
      es: 'Puerta Monad',
    },
    desc: {
      en: 'Stage guides for Monad Gate: recommended paths, choices, and strategies to reach the true ending of the mode.',
      jp: 'モナド・ゲートのステージ攻略：真エンディングに到達するためのルート選択と戦略を紹介。',
      kr: '모나드 게이트 스테이지 공략: 진 엔딩에 도달하기 위한 경로 선택과 전략을 안내합니다.',
      zh: '单子门攻略：抵达真结局的策略、选项以及推荐路线。',
      fr: 'Guides des stages de Monad Gate : chemins recommandés, choix et stratégies pour atteindre la True Ending du mode.',
      es: 'Guías de etapas para la Puerta Monad: rutas recomendadas, elecciones y estrategias para llegar al verdadero final del modo.',
    },
  },
  'skyward-tower': {
    order: 12,
    icon: 'CT_Symbol_Automaton',
    /**
     * Deux familles de tours sous une même catégorie : difficulté (Normal /
     * Hard / Very Hard) et élémentaire (Fire…Dark). Chaque guide DÉSIGNE sa tour
     * par `meta.tower` (clé de `data/generated/towers.json`, requis au scan) —
     * la vue en tire la section, l'élément et l'ordre, sans lire le slug comme
     * on le faisait avant.
     */
    requires: ['tower'],
    label: {
      en: 'Skyward Tower',
      jp: '飛天の塔',
      kr: '비천의 탑',
      zh: '飞天之塔',
      fr: 'Skyward Tower',
      es: 'Torre Skyward',
    },
    desc: {
      en: 'Strategies for Skyward Tower and Elemental Towers: team compositions, floor mechanics, and tips.',
      jp: '飛天の塔とエレメンタルタワーの攻略：チーム編成、フロアメカニクス、攻略ヒント。',
      kr: '비천의 탑과 엘레멘탈 타워 공략: 팀 구성, 층별 메커닉, 공략 팁.',
      zh: '飞天之塔与元素之塔攻略：队伍搭配、楼层机制与攻略建议。',
      fr: "Stratégies pour Skyward Tower et Elemental Towers : compositions d'équipe, mécaniques d'étage et astuces.",
      es: 'Estrategias para la Torre Skyward y las Elemental Tower: composiciones de equipo, mecánicas de piso y consejos.',
    },
  },
  other: {
    order: 13,
    icon: 'CM_EtcMenu_Azit',
    label: {
      en: 'Other Guides',
      jp: 'その他',
      kr: '기타',
      zh: '其他',
      fr: 'Autres guides',
      es: 'Otras Guías',
    },
    desc: {
      en: "Guides, news, and content that doesn't fit into the other categories or is no longer up to date.",
      jp: '他のカテゴリに該当しない、または最新でなくなったガイド、ニュース、コンテンツ。',
      kr: '다른 카테고리에 해당하지 않거나 더 이상 최신이 아닌 가이드, 뉴스 및 콘텐츠.',
      zh: '不属于其他分类或已过时的攻略、新闻和内容。',
      fr: "Guides, actualités et contenus qui n'entrent dans aucune autre catégorie ou ne sont plus à jour.",
      es: 'Guías, noticias y contenido que no encaja en las otras categorías o que ya no está actualizado.',
    },
  },
} as const satisfies Record<string, GuideCategory>;

/** Slug de catégorie (contrat d'URL hérité). */
export type GuideCategorySlug = keyof typeof GUIDE_CATEGORIES;

/** Slugs dans l'ordre d'affichage. */
export const GUIDE_CATEGORY_SLUGS = (Object.keys(GUIDE_CATEGORIES) as GuideCategorySlug[]).sort(
  (a, b) => GUIDE_CATEGORIES[a].order - GUIDE_CATEGORIES[b].order,
);

/** Garde de type (`hasOwn`, pas `in` : `constructor` n'est pas une catégorie). */
export function isGuideCategory(value: string): value is GuideCategorySlug {
  return Object.hasOwn(GUIDE_CATEGORIES, value);
}

/**
 * Champs de meta exigés par la vue d'une catégorie (vide par défaut).
 * Accesseur typé : `GUIDE_CATEGORIES[c].requires` est inaccessible directement,
 * le `as const` ne donnant la propriété qu'aux catégories qui la déclarent.
 */
export function categoryRequires(category: GuideCategorySlug): readonly GuideRequirable[] {
  return (GUIDE_CATEGORIES[category] as GuideCategory).requires ?? [];
}

/** Bloc « comment marche ce mode », si la catégorie en déclare un. */
export function categoryInfo(category: GuideCategorySlug): GuideCategoryInfo | undefined {
  return (GUIDE_CATEGORIES[category] as GuideCategory).info;
}

/** Art de la vue de catégorie (fond de carte), si la catégorie en déclare un. */
export function categoryArt(category: GuideCategorySlug): string | undefined {
  return (GUIDE_CATEGORIES[category] as GuideCategory).art;
}
