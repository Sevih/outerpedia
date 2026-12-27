/**
 * Invariants du générateur singularity sur `data/generated/` committé (modèle
 * towers.test.ts) : la rotation Dimensional Singularity est un dérivé
 * silencieux des tables (groupes hebdomadaires, ancre calendaire curée,
 * donjons 750001xx → entités dédiées 600000xx) — une dérive du générateur
 * rendrait des cartes vides ou une rotation fausse sans aucun symptôme.
 * Tourne SANS `.gamedata` (rien n'appelle buildSingularity).
 */
import { describe, expect, it } from 'vitest';
import singularityData from '../../data/generated/singularity.json';
import encountersData from '../../data/generated/encounters.json';
import monstersData from '../../data/generated/monsters.json';
import {
  firstExBuffByDungeon,
  singularityWarnings,
  type SingularityBoss,
  type SingularityData,
  type SingularityGroup,
} from './singularity';
import type { DungeonRef } from './encounters';

const sing = singularityData as unknown as SingularityData;
// encounters.json committé = le dict `dungeons` d'EncountersData (éclaté au build).
const dungeons = encountersData as unknown as Record<string, DungeonRef>;
const monsterIds = new Set(Object.keys(monstersData as Record<string, unknown>));

describe('singularity.json — invariants structurels', () => {
  it('des groupes existent et leurs ids ordonnent la rotation (croissants stricts)', () => {
    expect(sing.groups.length).toBeGreaterThan(0);
    const ids = sing.groups.map((g) => g.id);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('l’ancre calendaire pointe un groupe EXISTANT (sinon la rotation part de nulle part)', () => {
    // Optionnelle dans le TYPE (curé absent signalé au build), mais la donnée
    // COMMITTÉE doit l'avoir : sans ancre, SingularityRotation n'a pas de « maintenant ».
    const { anchor } = sing.schedule;
    expect(anchor).toBeDefined();
    expect(anchor!.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sing.groups.some((g) => g.id === anchor!.group)).toBe(true);
  });

  it('chaque boss a un donjon extrait et des monstres connus', () => {
    const issues: string[] = [];
    for (const g of sing.groups) {
      expect(g.bosses.length, `groupe ${g.id}`).toBeGreaterThan(0);
      for (const b of g.bosses) {
        if (!dungeons[b.dungeon]) issues.push(`groupe ${g.id} → donjon ${b.dungeon}`);
        // Le générateur warn « sans spawn » mais n'exclut pas : la carte
        // rendrait un boss VIDE — d'où l'invariant dur ici.
        if (!b.monsters.length) issues.push(`groupe ${g.id} / donjon ${b.dungeon} : 0 monstre`);
        for (const m of b.monsters) {
          if (!monsterIds.has(m)) issues.push(`groupe ${g.id} → monstre ${m}`);
        }
      }
    }
    expect(issues).toEqual([]);
  });

  it('chaque buff EX cité existe et s’active à un rang de l’échelle', () => {
    // Vide tant que la donnée générée précède le patch du 20/11/2026 (champ
    // optionnel) ; dès qu'elle le porte, une réf morte ou un rang inconnu casse.
    const exBuffs = sing.exBuffs ?? {};
    const issues: string[] = [];
    for (const g of sing.groups)
      for (const b of g.bosses) {
        if (!b.exBuff) continue;
        const ex = exBuffs[b.exBuff];
        if (!ex) {
          issues.push(`groupe ${g.id} / donjon ${b.dungeon} → buff EX ${b.exBuff}`);
          continue;
        }
        const ranks = (dungeons[b.dungeon]?.ranks ?? []).map((r) => r.name);
        if (!ranks.includes(ex.rank)) issues.push(`buff EX ${b.exBuff} : rang ${ex.rank} absent`);
        if (!ex.desc.en) issues.push(`buff EX ${b.exBuff} : libellé vide`);
      }
    expect(issues).toEqual([]);
  });

  it('les positions (`order`) d’un groupe sont uniques et triées', () => {
    for (const g of sing.groups) {
      const orders = g.bosses.map((b) => b.order);
      expect(new Set(orders).size, `groupe ${g.id}`).toBe(orders.length);
      expect(
        [...orders].sort((a, b) => a - b),
        `groupe ${g.id}`,
      ).toEqual(orders);
    }
  });
});

describe('EX Buff appliqué — la première ligne du donjon (client : FirstOrDefault)', () => {
  it('firstExBuffByDungeon garde la première ligne d’un donjon, dans l’ordre de la table', () => {
    const rows = [
      { DungeonID: '75000109', BossRankBuffGroupID: '7' },
      { DungeonID: '75000110', BossRankBuffGroupID: '4' },
      { DungeonID: '75000109', BossRankBuffGroupID: '8' },
      { DungeonID: '75000111', BossRankBuffGroupID: '' },
      { DungeonID: '75000111', BossRankBuffGroupID: '6' },
    ];
    expect(Object.fromEntries(firstExBuffByDungeon(rows))).toEqual({
      '75000109': '7',
      '75000110': '4',
      '75000111': '6',
    });
  });

  it('donnée committée : chaque boss porte un `effectiveExBuff` du glossaire, le même pour un même donjon', () => {
    const byDungeon = new Map<string, string>();
    for (const g of sing.groups)
      for (const b of g.bosses) {
        expect(b.effectiveExBuff, `donjon ${b.dungeon}`).toBeDefined();
        expect(sing.exBuffs?.[b.effectiveExBuff!], `buff ${b.effectiveExBuff}`).toBeDefined();
        const seen = byDungeon.get(b.dungeon);
        if (seen) expect(b.effectiveExBuff, `donjon ${b.dungeon}`).toBe(seen);
        else byDungeon.set(b.dungeon, b.effectiveExBuff!);
      }
  });

  it('l’EX appliqué d’un donjon est le créneau de sa première apparition (groupes croissants)', () => {
    const first = new Map<string, string | undefined>();
    for (const g of sing.groups)
      for (const b of [...g.bosses].sort((x, y) => x.order - y.order))
        if (!first.has(b.dungeon)) first.set(b.dungeon, b.exBuff);
    for (const g of sing.groups)
      for (const b of g.bosses) expect(b.effectiveExBuff, b.dungeon).toBe(first.get(b.dungeon));
  });

  it('VI=E-11-A (75000109) : Striker, constaté en jeu le 09/12/2026', () => {
    const boss = sing.groups.flatMap((g) => g.bosses).find((b) => b.dungeon === '75000109')!;
    expect(sing.exBuffs?.[boss.effectiveExBuff!]?.option).toBe('singularity_passive_ex_up_attack');
  });
});

describe('singularityWarnings — ce que le site ne sait pas rendre fidèlement', () => {
  const boss = (order: number): SingularityBoss => ({
    order,
    dungeon: `d${order}`,
    monsters: [],
  });
  const group = (id: number, n: number): SingularityGroup => ({
    id,
    name: {} as SingularityGroup['name'],
    desc: {} as SingularityGroup['desc'],
    bosses: Array.from({ length: n }, (_, i) => boss(i)),
  });
  const schedule = (battleDays: number, rewardDays: number) => ({
    startDow: 'wed',
    battleDays,
    rewardDays,
  });

  it('5 boss pour 5 jours, cycle 5 + 2 : aucune alerte', () => {
    expect(singularityWarnings({ schedule: schedule(5, 2), groups: [group(1, 5)] })).toEqual([]);
  });

  it('un groupe à 4 boss pour 5 jours de combat : alerte sur CE groupe', () => {
    const w = singularityWarnings({
      schedule: schedule(5, 2),
      groups: [group(1, 5), group(2, 4)],
    });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('groupe 2 à 4 boss pour 5 jours');
  });

  it('un cycle 5 + 3 : alerte, le site suppose 7 jours', () => {
    const w = singularityWarnings({ schedule: schedule(5, 3), groups: [group(1, 5)] });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('cycle de 8 jours');
  });

  it('un groupe de plus ou de moins que sur l’ancre : la semaine n’est plus sûre', () => {
    const groups = [group(1, 5), group(2, 5)];
    expect(singularityWarnings({ schedule: schedule(5, 2), groups, rotationSize: 2 })).toEqual([]);
    const w = singularityWarnings({ schedule: schedule(5, 2), groups, rotationSize: 12 });
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('compte 2 groupes, elle en comptait 12');
  });

  it('la donnée committée ne déclenche aucune alerte', () => {
    expect(singularityWarnings(sing)).toEqual([]);
  });
});
