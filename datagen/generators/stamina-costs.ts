/**
 * `stamina-costs.json` — les coûts en Stamina que le guide « Daily Stamina »
 * (`general-guides/daily-stamina/labels.ts`) cite, lus dans les tables (règle
 * de sevih, 13/12 00:27 : on s'aligne sur les tables).
 *
 * Seuls les modes qu'un guide cite :
 *  - Special Request (`DM_RAID_1`, `DM_RAID_2`) : coût par mode puis par stage
 *    (les deux barèmes diffèrent, R-085 : stage 12 à 12 et à 14), et la limite
 *    quotidienne des stages limités (`LimitType` 1, `LimitCount` par boss ;
 *    en 1.11.802 le stage 13 seul, 6 entrées pour chacun des 5 boss : avec
 *    16 Stamina, 5 × 6 × 16 = 480 par jour, calculé par le site) ;
 *  - Irregular Pursuit (`IrregularChaseTemplet`) : coût par difficulté et par
 *    tentative sur un même boss (`CDungeonTemplet.GetRequireValue` : l'indice
 *    est le nombre de parties déjà jouées ; `owner` pour qui a trouvé le boss,
 *    `join` pour qui le rejoint) ;
 *  - boss limités de Story Hard (`DM_NORMAL` d'une zone `AGT_HARD` avec une
 *    limite quotidienne) : coût, limite et chapitres concernés, par saison.
 *    Ce n'est pas un boss par chapitre (R-100) : en 1.11.802, deux chapitres
 *    par saison en saisons 1 à 3 (épisodes 5 et 10, 5 et 9 en saison 3), les
 *    quatre en saison 4. Le total par jour d'une saison est
 *    `stamina × dailyLimit × episodes.length`, calculé par le site.
 * Terminus Isle (30) est dans `game-config.json` (`EXPLORATION_REQUIRE_STAMINA`).
 *
 * Coûts de table : une remise de contenu (`GetContentStaminaDiscountValue`,
 * buffs de compte) n'est pas appliquée. Tout mode absent, toute valeur qui
 * diverge dans un groupe censé être constant LÈVE : build rouge plutôt
 * qu'une moyenne ou un 0.
 *
 * Recherche des sources : docs/audit/sources-faits-du-jeu.md, famille 2.
 */
import { indexBy, loadTable, num, singleValue, type Row } from '../lib/tables';

/** Modes Special Request cités par le guide. */
export const SPECIAL_REQUEST_MODES = ['DM_RAID_1', 'DM_RAID_2'] as const;
type SpecialRequestMode = (typeof SPECIAL_REQUEST_MODES)[number];

export interface IrregularChaseCost {
  /** Stamina du joueur qui a trouvé le boss, par tentative (0 = la première). */
  owner: number[];
  /** Stamina d'un joueur qui rejoint, par tentative. */
  join: number[];
}

export interface StoryHardLimitedBossCost {
  stamina: number;
  /** Entrées par jour et par boss (`LimitCount`). */
  dailyLimit: number;
  /** Chapitres (`AreaTemplet.EpisodeNum`) qui ont un boss limité, un boss chacun, triés. */
  episodes: number[];
}

export interface SpecialRequestLimit {
  /** Entrées par jour et par boss (`LimitCount`, `LimitType` 1 = par jour). */
  dailyLimit: number;
  /** Boss du stage qui portent cette limite (un donjon par boss). */
  bosses: number;
}

export interface StaminaCostsFile {
  resVersion?: string;
  /** Mode → n° de stage → Stamina par combat. */
  specialRequest: Record<SpecialRequestMode, Record<string, number>>;
  /** Mode → n° de stage → limite quotidienne ; seuls les stages limités y sont. */
  specialRequestLimit: Record<SpecialRequestMode, Record<string, SpecialRequestLimit>>;
  /** `DungeonDifficult` → coûts par tentative. */
  irregularChase: Record<string, IrregularChaseCost>;
  /** Saison (`AreaTemplet.SeasonID`) → coût, limite et chapitres des boss limités. */
  storyHardLimitedBoss: Record<string, StoryHardLimitedBossCost>;
}

export type StaminaTables = Record<
  'DungeonTemplet' | 'IrregularChaseTemplet' | 'AreaTemplet',
  Row[]
>;

const staminaOf = (d: Row): number =>
  d.RequireTicket === 'TICKET_STAMINA' ? num(d.RequireValue) : 0;

/** Liste d'entiers d'une cellule « 0,14,20 » ; vide ou non entière → lève. */
function intList(what: string, raw: string | undefined): number[] {
  const parts = (raw ?? '').split(',').map((s) => s.trim());
  if (!parts.length || parts.some((p) => !/^\d+$/.test(p)))
    throw new Error(`stamina-costs : ${what} illisible (${JSON.stringify(raw)}).`);
  return parts.map(Number);
}

/** L'unique liste d'un groupe censé être constant. */
function singleList(lists: number[][], what: string): number[] {
  const distinct = [...new Set(lists.map((l) => l.join(',')))];
  if (distinct.length !== 1)
    throw new Error(
      `stamina-costs : ${what} : une seule liste attendue, trouvé [${distinct.join(' | ')}].`,
    );
  return lists[0];
}

/** Cœur pur : tables → coûts. */
export function computeStaminaCosts(t: StaminaTables): Omit<StaminaCostsFile, 'resVersion'> {
  // Special Request : l'id porte le stage sur ses 3 derniers chiffres
  // (50101013 = mode 501, boss 01, stage 13) ; le coût d'un stage doit être le
  // même pour tous les boss du mode.
  const specialRequest = {} as StaminaCostsFile['specialRequest'];
  for (const mode of SPECIAL_REQUEST_MODES) {
    const rows = t.DungeonTemplet.filter((d) => d.DungeonMode === mode && staminaOf(d) > 0);
    if (!rows.length) throw new Error(`stamina-costs : aucun stage ${mode} payé en Stamina.`);
    const byStage = new Map<number, number[]>();
    for (const d of rows) {
      const stage = Number((d.ID ?? '').slice(-3));
      if (!Number.isInteger(stage) || stage < 1)
        throw new Error(`stamina-costs : ${mode} ${d.ID} sans n° de stage lisible.`);
      byStage.set(stage, [...(byStage.get(stage) ?? []), staminaOf(d)]);
    }
    specialRequest[mode] = Object.fromEntries(
      [...byStage.keys()]
        .sort((a, b) => a - b)
        .map((s) => [String(s), singleValue(byStage.get(s)!, `stamina-costs ${mode} stage ${s}`)]),
    );
  }

  // Special Request, limite quotidienne : donjons à `LimitCount`, groupés par
  // stage ; boss = chiffres 4 et 5 de l'id. `LimitType` autre que 1 (par jour)
  // lève : le site multiplierait une limite qui n'est pas quotidienne.
  const specialRequestLimit = {} as StaminaCostsFile['specialRequestLimit'];
  for (const mode of SPECIAL_REQUEST_MODES) {
    const limited = t.DungeonTemplet.filter((d) => d.DungeonMode === mode && num(d.LimitCount) > 0);
    if (!limited.length) throw new Error(`stamina-costs : aucun stage ${mode} limité par jour.`);
    const byStage = new Map<number, Row[]>();
    for (const d of limited) {
      if (d.LimitType !== '1')
        throw new Error(
          `stamina-costs : ${mode} ${d.ID}, LimitType « ${d.LimitType} » (seul 1 = par jour est connu).`,
        );
      const stage = Number((d.ID ?? '').slice(-3));
      byStage.set(stage, [...(byStage.get(stage) ?? []), d]);
    }
    specialRequestLimit[mode] = Object.fromEntries(
      [...byStage.keys()]
        .sort((a, b) => a - b)
        .map((s) => {
          const rows = byStage.get(s)!;
          const bosses = new Set(rows.map((d) => (d.ID ?? '').slice(-5, -3)));
          if (!(String(s) in specialRequest[mode]))
            throw new Error(`stamina-costs : ${mode} stage ${s} limité mais sans coût en Stamina.`);
          if (bosses.size !== rows.length)
            throw new Error(
              `stamina-costs : ${mode} stage ${s}, deux donjons limités pour un même boss.`,
            );
          return [
            String(s),
            {
              dailyLimit: singleValue(
                rows.map((d) => num(d.LimitCount)),
                `stamina-costs ${mode} stage ${s} (limite)`,
              ),
              bosses: bosses.size,
            },
          ];
        }),
    );
  }

  // Irregular Pursuit : par difficulté, les groupes de boss doivent partager
  // le même barème.
  if (!t.IrregularChaseTemplet.length)
    throw new Error('stamina-costs : IrregularChaseTemplet vide.');
  const byDifficulty = new Map<string, Row[]>();
  for (const r of t.IrregularChaseTemplet) {
    const k = r.DungeonDifficult ?? '';
    if (!k) throw new Error(`stamina-costs : IrregularChase ${r.ID} sans DungeonDifficult.`);
    byDifficulty.set(k, [...(byDifficulty.get(k) ?? []), r]);
  }
  const irregularChase: StaminaCostsFile['irregularChase'] = {};
  for (const k of [...byDifficulty.keys()].sort((a, b) => Number(a) - Number(b))) {
    const rows = byDifficulty.get(k)!;
    irregularChase[k] = {
      owner: singleList(
        rows.map((r) => intList(`OwnerStamina ${r.ID}`, r.OwnerStamina)),
        `OwnerStamina difficulté ${k}`,
      ),
      join: singleList(
        rows.map((r) => intList(`JoinStamina ${r.ID}`, r.JoinStamina)),
        `JoinStamina difficulté ${k}`,
      ),
    };
  }

  // Boss limités de Story Hard : stage DM_NORMAL d'une zone AGT_HARD avec une
  // limite d'entrées quotidienne. Un seul par chapitre (sinon le total par
  // jour du site serait faux : lève).
  const areas = indexBy(t.AreaTemplet);
  const bySeason = new Map<string, { d: Row; episode: number }[]>();
  for (const d of t.DungeonTemplet) {
    if (d.DungeonMode !== 'DM_NORMAL' || !num(d.LimitCount)) continue;
    const area = areas.get(d.AreaID ?? '');
    if (area?.AreaGroupType !== 'AGT_HARD') continue;
    const season = area.SeasonID ?? '';
    const episode = num(area.EpisodeNum);
    if (!(episode > 0))
      throw new Error(`stamina-costs : zone ${area.ID} (boss ${d.ID}) sans EpisodeNum.`);
    bySeason.set(season, [...(bySeason.get(season) ?? []), { d, episode }]);
  }
  if (!bySeason.size)
    throw new Error('stamina-costs : aucun boss limité de Story Hard (AGT_HARD limité).');
  const storyHardLimitedBoss: StaminaCostsFile['storyHardLimitedBoss'] = {};
  for (const s of [...bySeason.keys()].sort((a, b) => Number(a) - Number(b))) {
    const entries = bySeason.get(s)!;
    const rows = entries.map((e) => e.d);
    const episodes = entries.map((e) => e.episode).sort((a, b) => a - b);
    const twice = episodes.filter((e, i) => episodes[i - 1] === e);
    if (twice.length)
      throw new Error(
        `stamina-costs : Story Hard saison ${s}, plusieurs boss limités au chapitre ${[...new Set(twice)].join(', ')}.`,
      );
    const stamina = singleValue(rows.map(staminaOf), `stamina-costs Story Hard saison ${s}`);
    if (!(stamina > 0))
      throw new Error(`stamina-costs : boss limités Story Hard saison ${s} sans Stamina.`);
    storyHardLimitedBoss[s] = {
      stamina,
      dailyLimit: singleValue(
        rows.map((d) => num(d.LimitCount)),
        `stamina-costs Story Hard saison ${s} (limite)`,
      ),
      episodes,
    };
  }

  return { specialRequest, specialRequestLimit, irregularChase, storyHardLimitedBoss };
}

export function buildStaminaCosts(resVersion?: string): StaminaCostsFile {
  return {
    resVersion,
    ...computeStaminaCosts({
      DungeonTemplet: loadTable('DungeonTemplet'),
      IrregularChaseTemplet: loadTable('IrregularChaseTemplet'),
      AreaTemplet: loadTable('AreaTemplet'),
    }),
  };
}
