/**
 * `world-boss.json` — les ligues de chaque saison de World Boss
 * (`WorldBossLeagueTemplet`), pour le hub World Boss du site. Les dates et les
 * monstres de la saison sont dans `content-schedule.json` (`worldBoss`, même `id`).
 *
 * Lecture (client 1.4.24, `CWorldBoss`) :
 *   - `support` : bonus de l'équipe de soutien, un élément par EMPLACEMENT, `null`
 *     sans bonus. `rate` (‰) augmente la Battle Power du héros placé là s'il a cet
 *     élément ou cette classe (`CalcSupportTeamBattlePower`). C'est la colonne de
 *     TYPE qui décide : les saisons 12 et 14 gardent une valeur et un taux derrière
 *     un type `NONE`, le client n'y donne aucun bonus ;
 *   - `supportTeam` à false : pas d'équipe de soutien, `support` ne sert pas et
 *     l'attaque spéciale vaut `supportDamage` ;
 *   - `supportDamage` : plancher des dégâts de l'attaque spéciale quand l'équipe de
 *     soutien existe (`InitSupportTeam`) ;
 *   - `starRate` : bonus de l'attaque spéciale par étoile possédée, en 1/10 000
 *     (15 = +0,15 %), héros 3★ de base ;
 *   - `turnLimit`, `teamChangeInterval` : `LimitTurnCount` et
 *     `DeckChangeIntervalLimitCount`, tels quels.
 */
import { slugEnum } from '../lib/enums';
import { groupBy, loadTable, num, type Row } from '../lib/tables';

export interface WorldBossSupportBonus {
  /** Un seul des deux. */
  element?: string;
  class?: string;
  /** ‰. */
  rate: number;
}

export interface WorldBossLeague {
  level: number;
  /** `BossID` de la ligue ; peut différer du boss de la saison (cf. `solver-team-bosses`). */
  boss: string;
  dungeon: string;
  support: (WorldBossSupportBonus | null)[];
  secondTeam: boolean;
  supportTeam: boolean;
  turnLimit: number;
  teamChangeInterval: number;
  supportDamage: number;
  starRate: number;
}

export interface WorldBossFile {
  /** Par id de saison, ligues par niveau croissant. */
  seasons: Record<string, { boss: string; leagues: WorldBossLeague[] }>;
}

const SLOTS = 4;
/** Noms publics des classes dont le slug diffère de l'enum. */
const CLASS_SLUGS: Record<string, string> = { attacker: 'striker', priest: 'healer' };

/** Bonus des quatre emplacements ; jette sur une forme inconnue. */
export function supportBonuses(league: Row): (WorldBossSupportBonus | null)[] {
  // `splitCsv` retire les cases vides : ici elles décaleraient les emplacements.
  const cells = (v: string | undefined): string[] => (v ?? '').split(',').map((s) => s.trim());
  const types = cells(league.BonusCheckTypePos);
  const values = cells(league.BonusCheckValuePos);
  const rates = cells(league.BonusRatePos);
  if ([types, values, rates].some((c) => c.length !== SLOTS))
    throw new Error(`world-boss : ligue ${league.ID}, ${SLOTS} emplacements attendus`);
  return types.map((type, i) => {
    if (type === 'NONE') return null;
    const slug = slugEnum(values[i]);
    const rate = num(rates[i]);
    if (!rate) throw new Error(`world-boss : ligue ${league.ID}, emplacement ${i + 1} sans taux`);
    if (type === 'CHARACTER_ELEMENT_TYPE' && /^CET_(?!NONE)/.test(values[i]))
      return { element: slug, rate };
    if (type === 'CHARACTER_CLASS_TYPE' && /^CCT_(?!NONE)/.test(values[i]))
      return { class: CLASS_SLUGS[slug] ?? slug, rate };
    throw new Error(`world-boss : ligue ${league.ID}, bonus ${type} ${values[i]} inconnu`);
  });
}

export function computeWorldBoss(seasons: Row[], leagues: Row[]): WorldBossFile {
  const bySeason = groupBy(leagues, 'WorldBossID');
  const out: WorldBossFile = { seasons: {} };
  for (const s of seasons) {
    const rows = bySeason.get(s.ID ?? '') ?? [];
    if (!s.ID || !s.BossID || !rows.length)
      throw new Error(`world-boss : saison ${s.ID} sans boss ou sans ligue`);
    out.seasons[s.ID] = {
      boss: s.BossID,
      leagues: [...rows]
        .sort((a, b) => num(a.Level) - num(b.Level))
        .map((l) => ({
          level: num(l.Level),
          boss: l.BossID ?? '',
          dungeon: l.DungeonID ?? '',
          support: supportBonuses(l),
          secondTeam: l.UseSecondDeck === 'True',
          supportTeam: l.UseSupportorDeck === 'True',
          turnLimit: num(l.LimitTurnCount),
          teamChangeInterval: num(l.DeckChangeIntervalLimitCount),
          supportDamage: num(l.SupportorDamage),
          starRate: num(l.BonusStarRate),
        })),
    };
  }
  return out;
}

export const buildWorldBoss = (): WorldBossFile =>
  computeWorldBoss(loadTable('WorldBossTemplet'), loadTable('WorldBossLeagueTemplet'));
