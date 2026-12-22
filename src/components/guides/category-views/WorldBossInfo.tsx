import type { LocalizedText } from '@contracts';
import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';

/**
 * Le mode World Boss, au pied de sa grille de guides (texte validé par sevih,
 * 22/12) : ligues, équipes, Supporter Team, limite de tours. Termes officiels
 * du jeu (SYS_WORLD_BOSS_LEAGUE_NEW_*, SYS_GUIDE_WORLD_BOSS_*) ; le français du
 * jeu abrège pour la place, on écrit la forme pleine.
 *
 * Limites de tours : `WorldBossLeagueTemplet.LimitTurnCount` (15 partout),
 * `DungeonPVEGroupTemplet.TurnLimit`, `GuildRaidGradeTemplet.BossTurnLimit`,
 * `EventBossDungeonTemplet.TurnLimit` (tables 1.11.902). Seul le World Boss
 * compte les tours du boss (`CDungeonScene.IsUseBossTurn`).
 */
export const WORLD_BOSS_POINTS: readonly (LocalizedText & { en: string })[] = [
  {
    en: 'There are four leagues: Normal, Hard, Very Hard and Extreme. Defeat the boss to move up to the next one.',
    jp: 'リーグは「ノーマル」「ハード」「ベリーハード」「エクストリーム」の4つです。ボスを倒すと次のリーグに昇格します。',
    kr: '리그는 노멀, 하드, 베리 하드, 익스트림의 4단계입니다. 보스를 처치하면 다음 리그로 승급합니다.',
    zh: '联赛分为普通、困难、极难和极限4个阶段。击败首领后即可晋升至下一联赛。',
    fr: 'Il y a quatre ligues : Normale, Difficile, Très difficile et Extrême. Battez le boss pour passer à la suivante.',
    es: 'Hay cuatro ligas: Normal, Difícil, Muy Difícil y Extrema. Derrota al jefe para pasar a la siguiente.',
  },
  {
    en: 'In Normal and Hard, you fight with one team. From Very Hard, you bring two teams and can swap between them on your turn.',
    jp: 'ノーマルとハードでは1チームで戦います。ベリーハード以上では2チームを編成でき、自分のターンにチームを切り替えられます。',
    kr: '노멀과 하드에서는 1개 팀으로 전투합니다. 베리 하드부터는 2개 팀을 구성하고, 자신의 턴에 팀을 교체할 수 있습니다.',
    zh: '普通和困难联赛使用1支队伍战斗。从极难联赛开始可编成2支队伍，并可在自身回合切换。',
    fr: "En Normale et en Difficile, vous combattez avec une seule équipe. À partir de Très difficile, vous en amenez deux et pouvez passer de l'une à l'autre pendant votre tour.",
    es: 'En Normal y Difícil, combates con un solo equipo. A partir de Muy Difícil, llevas dos equipos y puedes cambiar de uno a otro en tu turno.',
  },
  {
    en: 'From Very Hard, you also set up a Supporter Team of four heroes. They do not fight: their Combat Power sets the damage K deals when the boss is in Break.',
    jp: 'ベリーハード以上では、ヒーロー4人でサポートチームも編成します。戦闘には参加せず、ボスのブレイク時に登場する【ケイ】のダメージが、このチームの戦闘力で決まります。',
    kr: '베리 하드부터는 영웅 4명으로 서포터 팀도 구성합니다. 전투에는 참여하지 않으며, 보스 브레이크 시 등장하는 케이의 피해량이 이 팀의 전투력에 따라 결정됩니다.',
    zh: '从极难联赛开始，还需用4名英雄编成辅助队伍。他们不参与战斗，但其战斗力决定首领力竭时凯伊造成的伤害。',
    fr: 'À partir de Très difficile, vous formez aussi une équipe de soutien de quatre héros. Ils ne combattent pas : leur puissance de combat fixe les dégâts que K inflige quand le boss est Brisé.',
    es: 'A partir de Muy Difícil, también formas un equipo de apoyo de cuatro héroes. No combaten: su Poder de Combate determina el daño que inflige K cuando el jefe está en Ruptura.',
  },
  {
    en: "The fight is limited to 15 turns, but only the boss's turns count. In other modes with a turn limit (40 in Dimensional Singularity and Chaos Rift, 20 in Guild Raid and Joint Challenge), every turn one of your heroes takes counts. Here, your heroes' turns are free: Speed and Priority gains let you act more often before the fight ends, and lowering the boss's Priority makes the fight last longer.",
    jp: '戦闘は15ターンまでですが、数えられるのはボスのターンだけです。ターン制限のあるほかのコンテンツ（次元特異点とカオスリフトは40、ギルド連合戦と合同チャレンジは20）では、味方のヒーローが行動するたびに1ターンと数えられます。ワールドボスでは味方のターンは数えられないため、スピードや行動ゲージの増加で戦闘終了までの行動回数が増え、ボスの行動ゲージを減少させると戦闘が長く続きます。',
    kr: '전투는 15턴으로 제한되지만, 보스의 턴만 계산됩니다. 턴 제한이 있는 다른 콘텐츠(차원 특이점과 카오스 리프트 40턴, 길드 연합전과 합동 챌린지 20턴)에서는 아군 영웅이 행동할 때마다 1턴으로 계산됩니다. 월드 보스에서는 아군의 턴이 계산되지 않으므로, 속도와 행동 게이지 증가로 전투가 끝나기 전에 더 자주 행동할 수 있고, 보스의 행동 게이지를 감소시키면 전투가 더 오래 지속됩니다.',
    zh: '战斗上限为15回合，但只计算首领的回合。其他有回合限制的内容（次元奇点和混沌裂隙为40，公会联合战和联合挑战为20）中，我方英雄每行动一次就计为1回合。而在世界首领中，我方回合不计入：提高速度和行动值可在战斗结束前行动更多次，降低首领的行动值则能让战斗持续更久。',
    fr: "Le combat est limité à 15 tours, mais seuls les tours du boss comptent. Dans les autres modes à tours limités (40 en Singularité dimensionnelle et Faille du chaos, 20 en Raid de guilde et Défi commun), chaque tour d'un de vos héros compte. Ici, les tours de vos héros sont gratuits : la vitesse et les gains de Priorité vous font agir plus souvent avant la fin du combat, et baisser la Priorité du boss fait durer le combat plus longtemps.",
    es: 'El combate está limitado a 15 turnos, pero solo cuentan los turnos del jefe. En los demás modos con límite de turnos (40 en Singularidad Dimensional y Grieta del Caos, 20 en Incursión de Gremio y Desafío conjunto), cuenta cada turno de uno de tus héroes. Aquí, los turnos de tus héroes son gratis: la Velocidad y los aumentos de Prioridad te permiten actuar más veces antes de que acabe el combate, y reducir la Prioridad del jefe hace que el combate dure más.',
  },
];

export function WorldBossInfo({ lang }: { lang: Lang }) {
  return (
    <section className="border-line-subtle bg-surface-raised text-content rounded-xl border p-4 text-sm sm:p-5">
      <ul className="list-disc space-y-2 pl-5 leading-relaxed">
        {WORLD_BOSS_POINTS.map((p) => (
          <li key={p.en}>{lRec(p, lang)}</li>
        ))}
      </ul>
    </section>
  );
}
