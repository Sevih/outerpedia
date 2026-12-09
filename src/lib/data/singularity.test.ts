import { describe, expect, it } from 'vitest';
import singularityJson from '@data/generated/singularity.json';
import {
  SINGULARITY_EX_TARGETS,
  bossesByDay,
  isSingularityBattleDay,
  singularityActiveComboAt,
  singularityAppearancesAt,
  singularityBattleDays,
  singularityCycleWeeks,
  singularityExBuffOf,
  singularityExBuffs,
  singularityExBuffTarget,
  singularityExCombos,
  singularityGroups,
  singularityStateAt,
  type SingularityBoss,
} from '@/lib/data/singularity';

/**
 * La rotation est un calcul silencieux : une erreur d'un jour ou d'un groupe
 * n'a AUCUN symptôme visible — la page affiche simplement le mauvais boss, tous
 * les jours, et personne ne s'en aperçoit. D'où ces tests, ancrés sur la donnée
 * curée (le groupe 3 a ouvert sa semaine le mercredi 2026-05-20, constaté en jeu).
 */
const at = (iso: string) => singularityStateAt(new Date(`${iso}T12:00:00Z`));

/**
 * LE NOMBRE DE JOURS DE COMBAT VIENT DES TABLES DU JEU, et il change : 4
 * jusqu'au patch du 06/10/2026, 5 ensuite. Aucune attente ci-dessous ne l'écrit
 * en dur — un test qui disait « 4 » aurait bloqué le patch qui livre « 5 ».
 */
const ANCHOR = '2026-05-20';
const BATTLE = singularityBattleDays();
/** Le `i`-ème jour de la semaine de l'ancre (0 = le mercredi d'ouverture). */
const day = (i: number) =>
  new Date(Date.parse(`${ANCHOR}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
/** Les jours de RÉCOMPENSE de cette semaine-là. */
const REWARD = Array.from({ length: 7 - BATTLE }, (_, i) => day(BATTLE + i));

/**
 * LE NOMBRE DE GROUPES VIENT AUSSI DES TABLES (six au 2026-07-16) : l'id
 * attendu `k` semaines après l'ancre se lit dans le cycle, jamais en dur.
 */
const GROUP_IDS = singularityGroups().map((g) => g.id);
const ANCHOR_GROUP = 3;
const groupAfter = (k: number) => {
  const n = GROUP_IDS.length;
  return GROUP_IDS[(((GROUP_IDS.indexOf(ANCHOR_GROUP) + k) % n) + n) % n];
};

describe('singularityStateAt — semaine et boss du jour', () => {
  it('l’ancre est un mercredi et ouvre le groupe 3 sur son premier boss', () => {
    const s = at('2026-05-20');
    expect(new Date('2026-05-20T00:00:00Z').getUTCDay()).toBe(3); // 3 = mercredi
    expect(s.week.group.id).toBe(ANCHOR_GROUP);
    expect(s.week.start).toBe('2026-05-20');
    expect(s.today?.order).toBe(0);
    expect(s.betweenWeeks).toBe(false);
  });

  it('avance d’un boss par jour de combat, sans en laisser un seul sans boss', () => {
    const bosses = at(ANCHOR).week.group.bosses.length;
    for (let i = 0; i < BATTLE; i++) {
      // Le dernier boss tient les jours que le groupe ne couvre pas (`bossesByDay`).
      expect(at(day(i)).today?.order, day(i)).toBe(Math.min(i, bosses - 1));
    }
  });

  it('déroule exactement `battleDays` jours de combat', () => {
    expect(at(ANCHOR).week.days).toHaveLength(BATTLE);
    expect(BATTLE).toBeGreaterThan(0);
    expect(BATTLE).toBeLessThan(7);
  });

  /**
   * Le trou d'avant : la section « actif » disparaissait du dimanche au mardi.
   * Ici, la phase de récompense n'annule pas l'affichage — elle bascule sur la
   * semaine À VENIR, qui est la seule information encore utile.
   */
  it('en phase de récompense : aucun boss du jour, et on montre la semaine suivante', () => {
    expect(REWARD.length).toBeGreaterThan(0);
    for (const iso of REWARD) {
      const s = at(iso);
      expect(s.betweenWeeks, iso).toBe(true);
      expect(s.today, iso).toBeUndefined();
      expect(s.week.start, iso).toBe('2026-05-27'); // le mercredi suivant
      expect(s.week.group.id, iso).toBe(groupAfter(1)); // le groupe d'après
    }
  });

  it('la semaine suivante fait tourner le groupe', () => {
    expect(at('2026-05-27').week.group.id).toBe(groupAfter(1));
    expect(at('2026-06-03').week.group.id).toBe(groupAfter(2));
    expect(at('2026-06-10').week.group.id).toBe(groupAfter(3));
    expect(groupAfter(1)).not.toBe(ANCHOR_GROUP);
  });

  it('le cycle boucle sur tous les groupes', () => {
    const n = GROUP_IDS.length;
    expect(n).toBeGreaterThan(1);
    expect(GROUP_IDS).toContain(ANCHOR_GROUP);
    // n semaines après l'ancre → retour au groupe de l'ancre.
    expect(at(day(7 * n)).week.group.id).toBe(ANCHOR_GROUP);
  });

  /**
   * Une date ANTÉRIEURE à l'ancre donne un index de semaine négatif. En JS,
   * `-1 % 6` vaut `-1` (le signe est conservé) : sans renormalisation, l'index
   * sortirait du tableau et la page planterait — ou pire, choisirait au hasard.
   */
  it('reste correct AVANT l’ancre (index de semaine négatif)', () => {
    expect(at('2026-05-13').week.group.id).toBe(groupAfter(-1)); // la semaine d'avant
    expect(at('2026-05-06').week.group.id).toBe(groupAfter(-2));
    expect(at('2026-04-29').week.group.id).toBe(groupAfter(-3)); // on reboucle par le bas
    expect(at('2026-04-01').week.group).toBeDefined(); // 7 semaines avant : pas de crash
  });

  it('bascule à 00:00 UTC, pas à une autre heure', () => {
    const veille = singularityStateAt(new Date('2026-05-20T23:59:59Z'));
    const lendemain = singularityStateAt(new Date('2026-05-21T00:00:00Z'));
    expect(veille.today?.order).toBe(0);
    expect(lendemain.today?.order).toBe(1);
  });

  it('marque le jour courant, et lui seul', () => {
    const s = at('2026-05-22'); // vendredi = 3e jour
    expect(s.week.days.map((d) => d.state)).toEqual([
      'past',
      'past',
      'today',
      ...Array.from({ length: BATTLE - 3 }, () => 'upcoming'),
    ]);
  });

  it('chaque jour porte un boss réel (donjon + monstre existants)', () => {
    for (const d of at('2026-05-20').week.days) {
      expect(d.boss.dungeon).toMatch(/^\d+$/);
      expect(d.boss.monsters.length).toBeGreaterThan(0);
      expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

/**
 * `nextChange` est ce que le compte à rebours de la page affiche. Il visait le
 * prochain minuit UTC EN DUR — vrai en jours de combat (le boss du jour tourne),
 * FAUX en phase de récompense, où il ne se passe rien à minuit : la page
 * annonçait « prochaine rotation » et décomptait vers une échéance imaginaire.
 * L'erreur est indolore (des chiffres défilent, ils ont l'air justes), donc elle
 * se grave ici.
 */
describe('singularityStateAt — nextChange, la seule échéance qu’on ait le droit d’afficher', () => {
  const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

  it('en jours de combat : le minuit UTC suivant (le boss du jour change)', () => {
    expect(at('2026-05-20').nextChange).toBe(ms('2026-05-21'));
    expect(at('2026-05-22').nextChange).toBe(ms('2026-05-23'));
  });

  it('le DERNIER jour de combat vise minuit aussi — c’est la bascule vers la phase de récompense', () => {
    expect(at(day(BATTLE - 1)).nextChange).toBe(ms(day(BATTLE)));
  });

  it('en phase de récompense : l’OUVERTURE de la rotation, pas minuit', () => {
    for (const iso of REWARD) {
      const s = at(iso);
      expect(s.betweenWeeks, iso).toBe(true);
      // Le mercredi d'ouverture — celui-là même que la vue annonce.
      expect(s.nextChange, iso).toBe(ms('2026-05-27'));
      expect(s.nextChange, iso).toBe(ms(s.week.start));
    }
  });

  it('au premier jour de récompense, l’échéance est l’ouverture — à PLUS de 24 h dès deux jours de récompense', () => {
    const midi = new Date(`${REWARD[0]}T12:00:00Z`);
    const restant = singularityStateAt(midi).nextChange - midi.getTime();
    // Il reste tous les jours de récompense, moins la demi-journée écoulée.
    expect(restant).toBe(REWARD.length * 86_400_000 - 12 * 3_600_000);
    // Deux jours de récompense au 2026-10-06 : l'échéance n'est alors pas minuit.
    if (REWARD.length >= 2) expect(restant).toBeGreaterThan(24 * 3_600_000);
  });

  it('est toujours dans le FUTUR, tous les jours de la semaine', () => {
    for (let i = 0; i < 14; i++) {
      const now = new Date(Date.UTC(2026, 4, 20 + i, 12));
      expect(singularityStateAt(now).nextChange, now.toISOString()).toBeGreaterThan(now.getTime());
    }
  });
});

describe('bossesByDay — un boss par jour de combat, quel que soit leur nombre', () => {
  const boss = (order: number): SingularityBoss => ({
    order,
    dungeon: String(100 + order),
    monsters: [String(order)],
  });
  const four = [boss(2), boss(0), boss(3), boss(1)];

  it('autant de boss que de jours : un chacun, dans l’ordre `order`', () => {
    expect(bossesByDay(four, 4).map((b) => b.order)).toEqual([0, 1, 2, 3]);
  });

  it('un jour de plus que de boss : le DERNIER tient aussi le jour ajouté (sam + dim)', () => {
    expect(bossesByDay(four, 5).map((b) => b.order)).toEqual([0, 1, 2, 3, 3]);
  });

  it('cinq boss pour cinq jours : chacun le sien, la règle ne joue plus', () => {
    expect(bossesByDay([...four, boss(4)], 5).map((b) => b.order)).toEqual([0, 1, 2, 3, 4]);
  });

  it('plus de boss que de jours : seuls les premiers tournent', () => {
    expect(bossesByDay(four, 3).map((b) => b.order)).toEqual([0, 1, 2]);
  });

  it('groupe vide : aucun jour, pas de boss inventé', () => {
    expect(bossesByDay([], 5)).toEqual([]);
  });
});

describe('isSingularityBattleDay — la même horloge que la page', () => {
  it('dit « combat » exactement les jours où `singularityStateAt` a un boss du jour', () => {
    // Trois semaines à cheval sur l'ancre, à midi et aux deux bords du jour UTC.
    for (let i = -7; i < 14; i++) {
      for (const hour of [0, 12, 23]) {
        const now = Date.parse(`${day(i)}T00:00:00Z`) + hour * 3_600_000;
        expect(isSingularityBattleDay(now), `${day(i)} ${hour}h`).toBe(
          singularityStateAt(new Date(now)).today !== undefined,
        );
      }
    }
  });
});

/**
 * EX Buff (patch du 20/11/2026) : la table le porte par CRÉNEAU (semaine × jour),
 * mais le jeu applique celui de la première ligne du DONJON (`effectiveExBuff`) :
 * un boss a le même EX toutes les semaines. Ancré sur deux constats en jeu de
 * Sevih : le vendredi 20/11/2026 (groupe 5), Abomination Hunter Belial, EX Buff
 * Water ; le mercredi 09/12/2026 (groupe 8), VI=E-11-A, Striker (le créneau dit Mage).
 */
describe('singularityAppearancesAt — les prochaines apparitions d’un boss, avec leur EX Buff', () => {
  const BELIAL = '60000001';
  const VERDANDI = '60000011';
  const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const DAY_MS = 86_400_000;
  const N = singularityCycleWeeks();
  /** Créneaux du monstre dans un cycle : (groupe, jour) via la règle `bossesByDay`. */
  const slotsOf = (monster: string) =>
    singularityGroups().flatMap((g) =>
      bossesByDay(g.bosses, BATTLE)
        .filter((b) => b.monsters[0] === monster)
        .map((b) => ({ group: g.id, exBuff: b.exBuff })),
    );

  it('le cycle fait autant de semaines que de groupes (12 au 20/11/2026)', () => {
    expect(N).toBe(GROUP_IDS.length);
  });

  it('vendredi 20/11/2026 : Belial aujourd’hui, groupe 5, EX Buff Water (constaté en jeu)', () => {
    const now = noon('2026-11-20');
    const s = singularityStateAt(now);
    expect(s.week.group.id).toBe(5);
    expect(s.today?.monsters[0]).toBe(BELIAL);
    const buff = singularityExBuffOf(s.today!);
    expect(buff?.desc.en).toBe("All Water allies' Damage +200%");
    expect(buff?.value).toBe(2000);
    expect(singularityExBuffTarget(buff!)).toEqual({ kind: 'element', id: 'water' });

    const first = singularityAppearancesAt(BELIAL, now)[0];
    expect(first).toMatchObject({ date: '2026-11-20', state: 'today' });
    expect(first.group.id).toBe(5);
    expect(first.exBuff).toBe(buff);
  });

  it('mercredi 09/12/2026 : VI=E-11-A, groupe 8, EX Buff Striker et non Mage du créneau (constaté en jeu)', () => {
    const s = singularityStateAt(noon('2026-12-09'));
    expect(s.week.group.id).toBe(8);
    expect(s.today?.monsters[0]).toBe('60000009');
    expect(singularityExBuffs()[s.today!.exBuff!]?.option).toBe('singularity_passive_ex_up_mage');
    expect(singularityExBuffTarget(singularityExBuffOf(s.today!)!)).toEqual({
      kind: 'class',
      id: 'striker',
    });
  });

  it('en phase de récompense : aucune apparition le jour même, toutes à venir et un jour de combat', () => {
    const now = noon('2026-11-23'); // lundi : récompense (semaine ouverte le 18/11)
    expect(singularityStateAt(now).betweenWeeks).toBe(true);
    const list = singularityAppearancesAt(BELIAL, now);
    expect(list.length).toBeGreaterThan(0);
    for (const a of list) {
      expect(a.state, a.date).toBe('upcoming');
      expect(a.date > '2026-11-24', a.date).toBe(true); // rien avant le mercredi 25/11
      expect(isSingularityBattleDay(Date.parse(`${a.date}T12:00:00Z`)), a.date).toBe(true);
    }
  });

  it('un boss présent dans plusieurs groupes apparaît une fois par créneau, sur un cycle exact', () => {
    const now = noon('2026-11-20');
    const list = singularityAppearancesAt(BELIAL, now);
    const slots = slotsOf(BELIAL);
    expect(new Set(slots.map((s) => s.group)).size).toBeGreaterThanOrEqual(2);
    expect(list).toHaveLength(slots.length);
    // Un groupe différent à chaque apparition (un groupe ne porte Belial qu'une fois).
    expect(new Set(list.map((a) => a.group.id)).size).toBe(list.length);
    // Fenêtre [aujourd'hui, aujourd'hui + 7 × N) et dates croissantes.
    const end = new Date(Date.parse('2026-11-20') + 7 * N * DAY_MS).toISOString().slice(0, 10);
    for (const a of list) expect(a.date >= '2026-11-20' && a.date < end, a.date).toBe(true);
    expect([...list].map((a) => a.date).sort()).toEqual(list.map((a) => a.date));
    // L'EX Buff est celui que le jeu applique, le même à chaque apparition.
    for (const a of list) expect(a.exBuff).toBe(singularityExBuffOf(a.boss));
    expect(new Set(list.map((a) => a.exBuff)).size).toBe(1);
  });

  it('le buff suit le donjon, pas le créneau : Verdandi donne Striker au groupe 6, où la table met Ranger', () => {
    const list = singularityAppearancesAt(VERDANDI, noon('2026-11-20'));
    const g6 = list.find((a) => a.group.id === 6)!;
    expect(singularityExBuffs()[g6.boss.exBuff!]?.option).toBe('singularity_passive_ex_up_speed');
    for (const a of list)
      expect(a.exBuff && singularityExBuffTarget(a.exBuff), `groupe ${a.group.id}`).toEqual({
        kind: 'class',
        id: 'striker',
      });
  });

  it('sur un cycle, tous boss confondus : chaque jour de combat exactement une fois', () => {
    const now = noon('2026-11-20');
    const monsters = new Set(
      singularityGroups().flatMap((g) => g.bosses.map((b) => b.monsters[0])),
    );
    const dates = [...monsters].flatMap((m) => singularityAppearancesAt(m, now).map((a) => a.date));
    expect(dates).toHaveLength(N * BATTLE);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it('un monstre hors rotation n’a aucune apparition', () => {
    expect(singularityAppearancesAt('0', noon('2026-11-20'))).toEqual([]);
  });
});

describe('EX Buff — résolution et cible', () => {
  const buff = (option: string) => ({ rank: 'EX', desc: { en: '' }, option, value: 2000 });

  it('sans `exBuff` dans la donnée (d’avant patch), aucun buff', () => {
    expect(singularityExBuffOf({ order: 0, dungeon: '1', monsters: ['1'] })).toBeUndefined();
  });

  it('`effectiveExBuff` l’emporte sur le créneau ; sans lui (donnée d’avant le 09/12), le créneau', () => {
    const [a, b] = Object.keys(singularityExBuffs());
    const boss = { order: 0, dungeon: '1', monsters: ['1'], exBuff: a };
    expect(singularityExBuffOf(boss)).toBe(singularityExBuffs()[a]);
    expect(singularityExBuffOf({ ...boss, effectiveExBuff: b })).toBe(singularityExBuffs()[b]);
  });

  it('lit la cible dans l’option du jeu : élément, ou classe nommée par son rôle', () => {
    expect(singularityExBuffTarget(buff('singularity_passive_ex_up_fire'))).toEqual({
      kind: 'element',
      id: 'fire',
    });
    expect(singularityExBuffTarget(buff('singularity_passive_ex_up_speed'))).toEqual({
      kind: 'class',
      id: 'ranger',
    });
    expect(singularityExBuffTarget(buff('singularity_passive_ex_up_attack'))).toEqual({
      kind: 'class',
      id: 'striker',
    });
    expect(singularityExBuffTarget(buff('singularity_passive_ex_up_mage'))).toEqual({
      kind: 'class',
      id: 'mage',
    });
  });

  it('option inconnue : pas de cible inventée', () => {
    expect(singularityExBuffTarget(buff('singularity_passive_ex_up_zzz'))).toBeUndefined();
    expect(singularityExBuffTarget(buff('autre_chose'))).toBeUndefined();
  });
});

/**
 * C29 — combinaisons boss × EX Buff d'un guide (la galerie vidéo) : recalculées
 * ici depuis les groupes de la donnée RÉELLE, jamais figées en chiffres ; la
 * combinaison active à des dates tirées de l'ancre et des semaines.
 */
describe('singularityExCombos / singularityActiveComboAt — C29', () => {
  const raw = singularityJson as unknown as {
    schedule: { anchor: { date: string; group: number } };
    groups: { id: number; bosses: SingularityBoss[] }[];
    exBuffs?: Record<string, { option: string }>;
  };
  /** Les cibles de chaque boss, recalculées des groupes : `monsters[0]` → cibles du buff de chaque créneau. */
  const expected = new Map<string, Set<string>>();
  for (const g of raw.groups)
    for (const b of g.bosses) {
      const buff = singularityExBuffOf(b);
      const target = buff && singularityExBuffTarget(buff);
      if (!target) continue;
      const id = b.monsters[0];
      if (!expected.has(id)) expected.set(id, new Set());
      expected.get(id)!.add(target.id);
    }
  const bosses = [...new Set(raw.groups.flatMap((g) => g.bosses.map((b) => b.monsters[0])))];

  it('la donnée porte des buffs EX : chaque option a une cible connue', () => {
    expect(expected.size).toBeGreaterThan(0);
    for (const [k, buff] of Object.entries(raw.exBuffs ?? {}))
      expect(singularityExBuffTarget(buff as never), `buff ${k} (${buff.option})`).toBeDefined();
  });

  it('chaque boss : ses combinaisons égalent l’ensemble recalculé des groupes, sans doublon, dans l’ordre des cibles', () => {
    for (const id of bosses) {
      const targets = singularityExCombos(id).map((c) => c.target.id);
      expect(new Set(targets), id).toEqual(expected.get(id) ?? new Set());
      expect(targets.length, `${id} : doublon`).toBe(new Set(targets).size);
      const ranks = targets.map((t) => SINGULARITY_EX_TARGETS.indexOf(t));
      expect(ranks, `${id} : ordre`).toEqual([...ranks].sort((a, b) => a - b));
      expect(ranks.every((r) => r >= 0)).toBe(true);
    }
  });

  it('Verdandi (lumière, 60000011) : Striker seul — le jeu applique l’EX du donjon, pas du créneau', () => {
    expect(singularityExCombos('60000011').map((c) => c.target.id)).toEqual(['striker']);
  });

  it('une combinaison par boss : 15 boss, 15 combinaisons (32 créneaux distincts dans la table)', () => {
    for (const id of bosses) expect(singularityExCombos(id), id).toHaveLength(1);
  });

  it('un monstre hors rotation n’a aucune combinaison', () => {
    expect(singularityExCombos('99999999')).toEqual([]);
  });

  /** Ancre + `w` semaines + `d` jours, à midi UTC. */
  const ANCHOR_MS = Date.parse(`${raw.schedule.anchor.date}T00:00:00Z`);
  const dateAt = (w: number, d: number) =>
    new Date(ANCHOR_MS + (w * 7 + d) * 86_400_000 + 43_200_000);
  const iso = (w: number, d: number) => dateAt(w, d).toISOString().slice(0, 10);
  const ids = singularityGroups().map((g) => g.id);
  /** Le groupe de la semaine `w` après l'ancre (cyclique). */
  const groupAt = (w: number) => {
    const i = ids.indexOf(raw.schedule.anchor.group);
    return singularityGroups()[(((i + w) % ids.length) + ids.length) % ids.length];
  };
  const W = 30; // une semaine quelconque, loin de l'ancre

  it('un jour de combat : la combinaison du boss du jour, « today », sa date', () => {
    for (let d = 0; d < BATTLE; d++) {
      const boss = bossesByDay(groupAt(W).bosses, BATTLE)[d];
      const target = singularityExBuffTarget(singularityExBuffOf(boss)!)!;
      const active = singularityActiveComboAt(boss.monsters[0], dateAt(W, d));
      expect(active?.target.id, `jour ${d}`).toBe(target.id);
      expect(active?.date).toBe(iso(W, d));
      expect(active?.state).toBe('today');
      expect(active?.betweenWeeks).toBe(false);
    }
  });

  it('un jour de récompense : la combinaison de la semaine SUIVANTE, à venir', () => {
    const boss = bossesByDay(groupAt(W + 1).bosses, BATTLE)[0];
    const target = singularityExBuffTarget(singularityExBuffOf(boss)!)!;
    const active = singularityActiveComboAt(boss.monsters[0], dateAt(W, BATTLE));
    expect(active?.target.id).toBe(target.id);
    expect(active?.date).toBe(iso(W + 1, 0));
    expect(active?.state).toBe('upcoming');
    expect(active?.betweenWeeks).toBe(true);
  });

  it('un boss absent de la semaine n’a pas de combinaison active', () => {
    const inWeek = new Set(bossesByDay(groupAt(W).bosses, BATTLE).map((b) => b.monsters[0]));
    const absent = bosses.find((id) => !inWeek.has(id));
    expect(absent).toBeDefined();
    expect(singularityActiveComboAt(absent!, dateAt(W, 0))).toBeUndefined();
  });

  it('un jour passé de la semaine en cours : le boss y reste, état « past »', () => {
    const boss = bossesByDay(groupAt(W).bosses, BATTLE)[0];
    const last = BATTLE - 1;
    const sameLater = bossesByDay(groupAt(W).bosses, BATTLE)
      .slice(1)
      .some((b) => b.monsters[0] === boss.monsters[0]);
    if (sameLater) return; // le même boss plus tard dans la semaine : cas couvert par « à venir »
    const active = singularityActiveComboAt(boss.monsters[0], dateAt(W, last));
    expect(active?.state).toBe('past');
    expect(active?.date).toBe(iso(W, 0));
  });
});
