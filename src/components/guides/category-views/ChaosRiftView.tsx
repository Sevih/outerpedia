import type { LocalizedText } from '@contracts';
import { getT } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { getChaosRift } from '@/lib/data/chaos-rift';
import { GameText } from '@/components/ui/GameText';
import DefaultGrid from './DefaultGrid';
import type { CategoryViewProps } from './types';

type L = LocalizedText & { en: string };

/**
 * Vue CHAOS RIFT : les Tiers et le pool d'effets de boss en tête (lus dans
 * `chaos-rift.json`), les guides de boss dessous. Les règles du mode sont dans
 * le bloc `info` de la catégorie, rendu par la page.
 *
 * Effets de boss : on affiche le TEXTE du jeu, jamais une valeur tirée du buff.
 * Trois effets ont un buff qui ne dit pas la même chose que leur texte (ids 3
 * et 4 croisés, vitesse +10 % affichée pour +5 % posé ; R-004) : le guide ne
 * tranche pas avant le constat de sevih en jeu.
 */
const TXT = {
  tiers: {
    en: 'Tiers',
    jp: '段階',
    kr: '단계',
    zh: '阶段',
    fr: 'Niveaux',
    es: 'Niveles',
  },
  tiersNote: {
    en: 'The Tier also applies in the Depths. Each Tier unlocks after you clear the previous one. Stats are the boss bonus over its base at that level; the two lines are the effects the game shows for the Tier, applied to every enemy of the fight.',
    jp: '段階は深層にも適用されます。各段階は、ひとつ前の段階をクリアすると解放されます。ステータスはそのレベルの基本値に対するボスのボーナスです。2行の効果はゲームが段階ごとに表示するもので、戦闘中のすべての敵に適用されます。',
    kr: '단계는 심층에도 적용됩니다. 각 단계는 이전 단계를 클리어하면 개방됩니다. 스탯은 해당 레벨의 기본 수치 대비 보스 보너스이며, 두 줄의 효과는 게임이 단계별로 표시하는 효과로 전투의 모든 적에게 적용됩니다.',
    zh: '阶段同样适用于深层。每个阶段需通关上一阶段后解锁。属性为首领相对该等级基础数值的加成；两行效果为游戏按阶段显示的效果，作用于战斗中的所有敌人。',
    fr: "Le niveau s'applique aussi dans les Profondeurs. Chaque niveau se débloque après avoir terminé le précédent. Les stats sont le bonus du boss sur sa base à ce niveau ; les deux lignes sont les effets que le jeu affiche pour le niveau, appliqués à tous les ennemis du combat.",
    es: 'El nivel también se aplica en las Profundidades. Cada nivel se desbloquea al completar el anterior. Las estadísticas son la bonificación del jefe sobre su base en ese nivel; las dos líneas son los efectos que el juego muestra para el nivel, aplicados a todos los enemigos del combate.',
  },
  tier: { en: 'Tier', jp: '段階', kr: '단계', zh: '阶段', fr: 'Niveau', es: 'Nivel' },
  level: { en: 'Lv.', jp: 'Lv.', kr: 'Lv.', zh: '等级', fr: 'Niv.', es: 'Nv.' },
  effects: { en: 'Effects', jp: '効果', kr: '효과', zh: '效果', fr: 'Effets', es: 'Efectos' },
  bossEffects: {
    en: 'Boss Effects',
    jp: 'ボスに適用される効果',
    kr: '보스 효과',
    zh: '首领应用效果',
    fr: 'Effets du boss',
    es: 'Efectos del jefe',
  },
  bossEffectsNote: {
    en: 'Each boss of a run gets 0 to 2 of these effects, drawn by the server. The game shows them before the fight.',
    jp: '各ボスには、これらの効果のうち0～2個がサーバーで抽選されて付与されます。効果は戦闘前に表示されます。',
    kr: '각 보스에게는 이 효과 중 0~2개가 서버에서 추첨되어 부여됩니다. 효과는 전투 전에 표시됩니다.',
    zh: '每名首领会由服务器从以下效果中抽取0至2个。效果会在战斗前显示。',
    fr: 'Chaque boss du run reçoit de 0 à 2 de ces effets, tirés par le serveur. Le jeu les affiche avant le combat.',
    es: 'Cada jefe de la partida recibe de 0 a 2 de estos efectos, elegidos por el servidor. El juego los muestra antes del combate.',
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
 * Liste des effets de boss : masquée tant que datagen n'a pas dit si leurs
 * valeurs varient avec le tier et la vague (sevih, 10/12 10:50) — les textes du
 * jeu portent des valeurs fixes (« +10% ») qu'on n'affirme pas encore.
 */
const SHOW_BOSS_EFFECTS = false;

/** Bonus de stat d'un tier : per-mille signé → « +20% ». */
function pct(permille: number | undefined): string {
  const v = (permille ?? 0) / 10;
  return `${v > 0 ? '+' : ''}${v}%`;
}

export default async function ChaosRiftView(props: CategoryViewProps) {
  const { lang, guides } = props;
  const t = await getT(lang);
  const rift = getChaosRift();
  const stats = [
    ['atk', 'ATK'],
    ['def', 'DEF'],
    ['hp', 'HP'],
    ['spd', 'SPD'],
  ] as const;

  return (
    <div className="space-y-6">
      <section className="border-line-subtle bg-surface-raised text-content space-y-3 rounded-xl border p-4 text-sm sm:p-5">
        <h2 className="text-content-strong text-base font-bold">{lRec(TXT.tiers, lang)}</h2>
        <p className="text-content-muted">{lRec(TXT.tiersNote, lang)}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-xs">
            <thead className="text-content-muted">
              <tr className="border-line border-b">
                <th className="py-1.5 pr-3 font-medium">{lRec(TXT.tier, lang)}</th>
                <th className="py-1.5 pr-3 font-medium">{lRec(TXT.level, lang)}</th>
                {stats.map(([k, key]) => (
                  <th key={k} className="py-1.5 pr-3 font-medium">
                    {t(`tools.damage-calculator.stat.${key}`)}
                  </th>
                ))}
                <th className="py-1.5 font-medium">{lRec(TXT.effects, lang)}</th>
              </tr>
            </thead>
            <tbody>
              {rift.tiers.map((tier) => (
                <tr key={tier.tier} className="border-line-subtle border-b last:border-0">
                  <td className="text-content-strong py-1.5 pr-3 font-medium">{tier.tier}</td>
                  <td className="py-1.5 pr-3">{tier.monsterLevel}</td>
                  {stats.map(([k]) => (
                    <td key={k} className="py-1.5 pr-3 tabular-nums">
                      {pct(tier.adv[k])}
                    </td>
                  ))}
                  <td className="py-1.5">
                    {tier.desc.map((d, i) => (
                      <GameText key={i} text={lRec(d, lang)} className="text-xs" />
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {SHOW_BOSS_EFFECTS && (
        <section className="border-line-subtle bg-surface-raised text-content space-y-3 rounded-xl border p-4 text-sm sm:p-5">
          <h2 className="text-content-strong text-base font-bold">{lRec(TXT.bossEffects, lang)}</h2>
          <p className="text-content-muted">{lRec(TXT.bossEffectsNote, lang)}</p>
          <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {rift.bossBuffs.map((b) => (
              <li key={b.id}>
                <GameText text={lRec(b.desc, lang)} className="text-xs" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {guides.length > 0 ? (
        <DefaultGrid {...props} />
      ) : (
        <p className="text-content-muted text-center text-sm">{lRec(TXT.soon, lang)}</p>
      )}
    </div>
  );
}
