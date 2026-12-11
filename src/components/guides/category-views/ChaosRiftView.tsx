import type { LocalizedText } from '@contracts';
import { getT, type TFunction, type TranslationKey } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import type { Lang } from '@/lib/i18n/config';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { GameText } from '@/components/ui/GameText';
import { localePath } from '@/lib/navigation';
import { img } from '@/lib/images';
import { listGuides, type Guide } from '@/lib/data/guides';
import { getMonster } from '@/lib/data/monsters';
import ChaosRiftHub, { type ChaosRiftHubCard, type ChaosRiftHubTier } from './ChaosRiftHub';
import type { CategoryViewProps } from './types';

type L = LocalizedText & { en: string };

/**
 * Vue CHAOS RIFT, le hub des guides du mode (sevih, 11/12) : les cartes de boss
 * en tête, au format du jeu (portrait vertical, élément du boss), puis côte à
 * côte la fenêtre « Set Rift Tier » (glissière T1 à T10 : niveau des monstres,
 * effets du tier, multiplicateur de récompense) et le pool d'effets de boss. Les textes du
 * mode (bloc `info` de la catégorie) viennent ensuite, rendus par la page.
 *
 * Effets de boss : on affiche le TEXTE du jeu, jamais une valeur tirée du buff.
 * Trois effets ont un buff qui ne dit pas la même chose que leur texte (ids 3
 * et 4 croisés, vitesse +10 % affichée pour +5 % posé ; R-004) : le guide ne
 * tranche pas avant le constat de sevih en jeu.
 */
const TXT = {
  // Textes du jeu (TextSystem : SYS_CHAOS_RIFT_LEVEL_INFO_02, SYS_CAHOS_RIFT_*).
  riftTier: {
    en: 'Rift Tier: {0}',
    jp: 'リフト段階：{0}',
    kr: '리프트 단계 : {0}단계',
    zh: '裂隙阶段：第{0}阶段',
    fr: 'Niveau de la faille : {0}',
    es: 'Nivel de la grieta: {0}',
  },
  monsterLevel: {
    en: 'Monster Level: {0}',
    jp: '出現モンスターレベル：{0}',
    kr: '등장 몬스터 레벨 : {0}',
    zh: '出现怪物等级：{0}',
    fr: 'Niveau des monstres : {0}',
    es: 'Nivel de los monstruos: {0}',
  },
  tierRewards: {
    en: 'Tier Rewards',
    jp: '段階報酬',
    kr: '단계 보상',
    zh: '阶段奖励',
    fr: 'Récompenses de niveau',
    es: 'Recompensas del nivel',
  },
  tierRewardsDesc: {
    en: 'The drop rate of gear rewards and the amount of currency awarded increase with the selected tier.',
    jp: '設定した段階に応じて、装備報酬のドロップ率と財貨報酬の獲得量が上がります。',
    kr: '설정된 단계에 따라 장비 보상 지급 확률과 재화 지급량이 증가합니다.',
    zh: '根据所选阶段，装备奖励的掉落概率和货币奖励数量将提高。',
    fr: 'Le niveau sélectionné augmente le taux d’obtention de l’équipement et la quantité de ressources reçues.',
    es: 'El nivel seleccionado aumenta la probabilidad de obtener equipo como recompensa y la cantidad de recursos recibidos.',
  },
  rewardMultiplier: {
    en: 'Reward Multiplier',
    jp: '報酬倍率',
    kr: '보상 배율',
    zh: '奖励倍率',
    fr: 'Multiplicateur de récompenses',
    es: 'Multiplicador de recompensas',
  },
  // Textes du site.
  bossStats: {
    en: 'Boss stats over base:',
    jp: 'ボスの基本ステータスへのボーナス：',
    kr: '보스 기본 스탯 대비 보너스:',
    zh: '首领相对基础属性的加成：',
    fr: 'Stats du boss sur sa base :',
    es: 'Estadísticas del jefe sobre su base:',
  },
  tier: { en: 'Tier', jp: '段階', kr: '단계', zh: '阶段', fr: 'Niveau', es: 'Nivel' },
  // Boutons ◀ ▶ de la glissière (lecteurs d'écran) : un TIER, pas un rang (R-019).
  tierPrev: {
    en: 'Previous tier',
    jp: '前の段階',
    kr: '이전 단계',
    zh: '上一阶段',
    fr: 'Niveau précédent',
    es: 'Nivel anterior',
  },
  tierNext: {
    en: 'Next tier',
    jp: '次の段階',
    kr: '다음 단계',
    zh: '下一阶段',
    fr: 'Niveau suivant',
    es: 'Nivel siguiente',
  },
  // Pastille d'obligation d'élément (R-023) : composée ici, le texte du jeu
  // (`restrictions[].desc`) est tronqué en français (« Un/plus. … dépl. »).
  requirement: {
    en: 'At least {n} {el} heroes',
    jp: '{el}属性を{n}体以上編成',
    kr: '{el}속성 {n}명 편성 필요',
    zh: '需要配置{el}属性{n}名',
    fr: 'Au moins {n} héros {el}',
    es: 'Al menos {n} héroes de {el}',
  },
  pendingBanner: {
    en: 'Chaos Rift guides are being written. Greyed-out bosses will open once their guide is ready.',
    jp: 'カオスリフトの攻略ガイドは現在作成中です。グレー表示のボスは、ガイドの完成後に閲覧できるようになります。',
    kr: '카오스 리프트 공략은 현재 작성 중입니다. 회색으로 표시된 보스는 공략이 완성되면 열람할 수 있습니다.',
    zh: '混沌裂隙攻略正在撰写中。灰色显示的首领将在攻略完成后开放查看。',
    fr: 'Les guides de la Faille du chaos sont en cours de rédaction. Les boss grisés s’ouvriront quand leur guide sera prêt.',
    es: 'Las guías de la Grieta del Caos están en redacción. Los jefes en gris se abrirán cuando su guía esté lista.',
  },
  bossEffects: {
    en: 'Boss Effects',
    jp: 'ボスに適用される効果',
    kr: '보스 적용 효과',
    zh: '首领应用效果',
    fr: 'Effets du boss',
    es: 'Efectos del jefe',
  },
  bossEffectsNote: {
    en: 'Each boss of a run gets 0 to 2 of these effects, drawn at random. The game shows them before the fight.',
    jp: '各ボスには、これらの効果のうち0～2個がランダムで付与されます。効果は戦闘前に表示されます。',
    kr: '각 보스에게는 이 효과 중 0~2개가 무작위로 부여됩니다. 효과는 전투 전에 표시됩니다.',
    zh: '每名首领会从以下效果中随机获得0至2个。效果会在战斗前显示。',
    fr: 'Chaque boss du run reçoit de 0 à 2 de ces effets, tirés au hasard. Le jeu les affiche avant le combat.',
    es: 'Cada jefe de la partida recibe de 0 a 2 de estos efectos, elegidos al azar. El juego los muestra antes del combate.',
  },
  soon: {
    en: 'Boss guides are coming soon.',
    jp: 'ボスの攻略ガイドは近日公開予定です。',
    kr: '보스 공략은 곧 추가될 예정입니다.',
    zh: '首领攻略即将推出。',
    fr: 'Les guides de boss arrivent bientôt.',
    es: 'Las guías de jefes llegarán pronto.',
  },
} satisfies Record<string, L>;

/**
 * Liste des effets de boss. Masquée le temps que datagen vérifie si leurs
 * valeurs varient avec le tier et la vague (sevih, 10/12 10:50) : non, le
 * client pose chaque effet au niveau 1, valeur fixe (datagen, 10/12 10:55).
 */
const SHOW_BOSS_EFFECTS = true;

/** Bonus de stat d'un tier : per-mille signé → « +20% ». */
function pct(permille: number | undefined): string {
  const v = (permille ?? 0) / 10;
  return `${v > 0 ? '+' : ''}${v}%`;
}

/**
 * Guides du hub : TOUS ceux de la catégorie, `hidden` compris, en dev comme en
 * production (sevih, 11/12 09:48). Un guide `hidden` est en rédaction : sa
 * carte est grise et sans lien (`pending`), sa page reste cachée des listes.
 * Un guide publié avec `meta.updating` garde sa carte en couleur, avec le badge
 * « en mise à jour » des autres vues (sa page porte le bandeau de guide-detail).
 */
export function hubGuides(category: string): Guide[] {
  return listGuides()
    .filter((g) => g.category === category)
    .sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.slug.localeCompare(b.slug));
}

/** Nom de l'élément, tel que le site l'écrit (`sys.element.*`). */
const elementName = (t: TFunction, el: string) => t(`sys.element.${el}` as TranslationKey);

/**
 * Obligation d'élément du donjon du guide (`chaos-rift.json`, `dungeons[id]`) :
 * le premier quota d'élément (`count` > 0). Libellé composé, jamais le `desc`
 * du jeu (R-023).
 */
function requirementOf(guide: Guide, lang: Lang, t: TFunction): ChaosRiftHubCard['requirement'] {
  const dungeons = getChaosRift().dungeons;
  for (const id of guide.dungeons ?? []) {
    const r = dungeons[id]?.restrictions.find((x) => x.type === 'element' && x.count > 0);
    if (r) {
      return {
        count: r.count,
        icon: img.element(r.subType),
        label: lRec(TXT.requirement, lang)
          .replace('{n}', String(r.count))
          .replace('{el}', elementName(t, r.subType)),
      };
    }
  }
  return undefined;
}

/** Une carte par guide ; nom et élément lus sur le boss (`meta.bossId`). */
export function hubCards(guides: Guide[], lang: Lang, t: TFunction): ChaosRiftHubCard[] {
  return guides.map((g) => {
    const boss = g.bossId ? getMonster(g.bossId) : undefined;
    const name = boss ? lRec(boss.name, lang) || boss.name.en : lRec(g.title, lang);
    const requirement = requirementOf(g, lang, t);
    return {
      slug: g.slug,
      href: localePath(lang, `/guides/${g.category}/${g.slug}`),
      image: img.guideIcon(g.icon),
      name,
      ...(boss?.element
        ? { elementIcon: img.element(boss.element), elementLabel: elementName(t, boss.element) }
        : {}),
      ...(requirement ? { requirement } : {}),
      ...(g.hidden
        ? { pending: true }
        : g.updating
          ? { updating: t('page.guide.updating_badge') }
          : {}),
    };
  });
}

export default async function ChaosRiftView(props: CategoryViewProps) {
  const { lang, category } = props;
  const t = await getT(lang);
  const rift = getChaosRift();
  const stats = [
    ['atk', 'ATK'],
    ['def', 'DEF'],
    ['hp', 'HP'],
    ['spd', 'SPD'],
  ] as const;

  const cards = hubCards(hubGuides(category), lang, t);

  const tiers: ChaosRiftHubTier[] = rift.tiers.map((tier) => ({
    tier: tier.tier,
    monsterLevel: tier.monsterLevel,
    // Per-mille, 1000 au T1 : 1150 au T4 = « +15% », comme la fenêtre du jeu.
    rewardPct: (tier.rewardRatio - 1000) / 10,
    desc: tier.desc.map((d) => lRec(d, lang)),
    stats: stats
      .filter(([k]) => tier.adv[k] !== undefined && tier.adv[k] !== 0)
      .map(([k, key]) => `${t(`tools.damage-calculator.stat.${key}`)} ${pct(tier.adv[k])}`),
  }));

  return (
    <div className="space-y-6">
      <ChaosRiftHub
        cards={cards}
        tiers={tiers}
        labels={{
          riftTier: lRec(TXT.riftTier, lang),
          monsterLevel: lRec(TXT.monsterLevel, lang),
          tierRewards: lRec(TXT.tierRewards, lang),
          tierRewardsDesc: lRec(TXT.tierRewardsDesc, lang),
          rewardMultiplier: lRec(TXT.rewardMultiplier, lang),
          bossStats: lRec(TXT.bossStats, lang),
          tier: lRec(TXT.tier, lang),
          prev: lRec(TXT.tierPrev, lang),
          next: lRec(TXT.tierNext, lang),
          pendingBanner: lRec(TXT.pendingBanner, lang),
          soon: lRec(TXT.soon, lang),
        }}
      >
        {SHOW_BOSS_EFFECTS && (
          <section className="border-line-subtle bg-surface-raised text-content space-y-3 rounded-xl border p-4 text-sm sm:p-5">
            <h2 className="text-content-strong text-base font-bold">
              {lRec(TXT.bossEffects, lang)}
            </h2>
            <p className="text-content-muted">{lRec(TXT.bossEffectsNote, lang)}</p>
            <ul className="space-y-1">
              {rift.bossBuffs.map((b) => (
                <li key={b.id}>
                  <GameText text={lRec(b.desc, lang)} className="text-xs" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </ChaosRiftHub>
    </div>
  );
}
