import type { LocalizedText } from '@contracts';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { getVeryHard } from '@/lib/data/very-hard';

/**
 * Le mode, au pied de l'onglet Very Hard d'Adventure : déblocage (texte d'aide
 * du jeu, SYS_GUIDE_VERY_HARD_DESC_01), puis la Regional Resonance en deux
 * phrases. Le détail par région n'est plus ici : il est dans la bulle de
 * l'icône de chaque carte (sevih, 11/12 14:30 : « inutil vu que c'est deja sur
 * les cartes »). La description du jeu (« effects below… ») annonçait cette
 * grille : une phrase du site la remplace. Les cibles viennent du client
 * (CreateAreaBuff) : boss et boss de zone, un seul monstre par stage.
 */
const UNLOCK: LocalizedText & { en: string } = {
  en: 'Very Hard unlocks after you clear all of Origin Story Season 1 on Hard. Enemies are considerably stronger: train and prepare your allies before you enter.',
  jp: 'ベリーハードは、オリジンストーリーのシーズン1をハードですべてクリアすると解放されます。敵は非常に強力です。仲間を十分に育成し、準備を整えてから挑戦してください。',
  kr: '베리 하드는 오리진 스토리 시즌 1의 하드 난이도를 모두 클리어하면 개방됩니다. 적의 스펙이 매우 높으니, 충분히 성장시키고 준비한 뒤 도전하세요.',
  zh: '通关起源剧情第1季的全部困难关卡后，将解锁极难难度。敌人实力大幅提升，请充分培养同伴并做好准备再挑战。',
  fr: "Le mode Très difficile se débloque après avoir terminé toute la saison 1 de l'Histoire d'origine en Difficile. Les ennemis sont bien plus puissants : renforcez et préparez votre équipe avant d'entrer.",
  es: 'La dificultad Muy difícil se desbloquea al completar toda la temporada 1 de Historia de Origen en Difícil. Los enemigos son mucho más fuertes: refuerza y prepara a tu equipo antes de entrar.',
};

const ON_CARDS: LocalizedText & { en: string } = {
  en: 'In Very Hard, each region gives its bosses its own effects: hover or tap the icon at the top left of a stage card to see them.',
  jp: 'ベリーハードでは、地域ごとにボスへ異なる効果が付与されます。ステージカード左上のアイコンにカーソルを合わせるか、タップすると確認できます。',
  kr: '베리 하드에서는 지역마다 보스에게 다른 효과가 적용됩니다. 스테이지 카드 왼쪽 위의 아이콘에 마우스를 올리거나 탭하면 확인할 수 있습니다.',
  zh: '极难中，各区域会为首领附加不同的效果。将鼠标悬停在关卡卡片左上角的图标上或点按该图标即可查看。',
  fr: "En Très difficile, chaque région donne ses propres effets à ses boss : survolez ou touchez l'icône en haut à gauche d'une carte de stage pour les voir.",
  es: 'En Muy difícil, cada región da sus propios efectos a sus jefes: pasa el cursor o toca el icono arriba a la izquierda de una tarjeta de fase para verlos.',
};

const TARGETS: LocalizedText & { en: string } = {
  en: 'In each stage, only one enemy receives it: the boss or area boss. Named enemies and the other waves do not.',
  jp: '各ステージで効果を受けるのは1体のみ（ボスまたはエリアボス）です。ネームドの敵やほかのウェーブの敵には適用されません。',
  kr: '각 스테이지에서 효과를 받는 적은 1체뿐입니다(보스 또는 지역 보스). 네임드 적과 다른 Wave의 적에게는 적용되지 않습니다.',
  zh: '每个关卡中只有1名敌人会获得该效果（首领或区域首领），精英敌人及其他波次的敌人不受影响。',
  fr: "Dans chaque stage, un seul ennemi le reçoit : le boss ou le boss de zone. Les ennemis nommés et les autres vagues ne l'ont pas.",
  es: 'En cada fase, solo un enemigo lo recibe: el jefe o el jefe de zona. Los enemigos con nombre y las demás oleadas no lo tienen.',
};

export function VeryHardInfo({ lang }: { lang: Lang }) {
  return (
    <section className="border-line-subtle bg-surface-raised text-content space-y-4 rounded-xl border p-4 text-sm sm:p-5">
      <p className="leading-relaxed">{lRec(UNLOCK, lang)}</p>
      <div className="space-y-1">
        <h2 className="text-content-strong text-base font-bold">
          {lRec(getVeryHard().title, lang)}
        </h2>
        <p className="text-content-muted">{lRec(ON_CARDS, lang)}</p>
        <p className="text-content-muted">{lRec(TARGETS, lang)}</p>
      </div>
    </section>
  );
}
