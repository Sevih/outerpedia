/**
 * Tests de `team-bosses.json` (écran Teams de gear-solver) :
 *   - `singularityBossWindows` (pur) : un boss par jour de combat, le dernier
 *     tient les jours restants, deux jours de suite = une fenêtre ;
 *   - PARITÉ avec la rotation du site (`singularityStateAt`) sur le
 *     `singularity.json` committé : le badge « Live now » de gear-solver et la
 *     page Singularity du site désignent le même boss, jour par jour ;
 *   - invariants du fichier committé, dès qu'il est promu.
 *
 * Tourne SANS `.gamedata`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import singularityData from '../../data/generated/singularity.json';
import { singularityStateAt } from '@/lib/data/singularity';
import type { SingularityData } from './singularity';
import {
  singularityBossWindows,
  worldBossLineups,
  type TeamBossesFile,
} from './solver-team-bosses';

const boss = (order: number, monster: string) => ({ order, dungeon: 'd', monsters: [monster] });
const group = (id: number, bosses: ReturnType<typeof boss>[]) => ({
  id,
  name: { en: '', jp: '', kr: '', zh: '', fr: '', es: '' },
  desc: { en: '', jp: '', kr: '', zh: '', fr: '', es: '' },
  bosses,
});

describe('singularityBossWindows — jours de combat par boss', () => {
  it('part de l’ancre, un boss par jour dans l’ordre `order`, groupes en boucle', () => {
    const w = singularityBossWindows(
      {
        schedule: {
          startDow: 'wed',
          battleDays: 2,
          rewardDays: 5,
          anchor: { date: '2026-01-07', group: 2 },
        },
        groups: [group(1, [boss(0, 'A'), boss(1, 'B')]), group(2, [boss(1, 'D'), boss(0, 'C')])],
      },
      3,
    );
    // Semaine 1 : groupe 2 (ancre), semaine 2 : groupe 1, semaine 3 : groupe 2 de nouveau.
    expect(w.get('C')).toEqual([
      { start: '2026-01-07T00:00:00Z', end: '2026-01-08T00:00:00Z' },
      { start: '2026-01-21T00:00:00Z', end: '2026-01-22T00:00:00Z' },
    ]);
    expect(w.get('D')?.[0]).toEqual({ start: '2026-01-08T00:00:00Z', end: '2026-01-09T00:00:00Z' });
    expect(w.get('A')).toEqual([{ start: '2026-01-14T00:00:00Z', end: '2026-01-15T00:00:00Z' }]);
  });

  it('le dernier boss tient les jours restants, en une seule fenêtre', () => {
    const w = singularityBossWindows(
      {
        schedule: {
          startDow: 'wed',
          battleDays: 3,
          rewardDays: 4,
          anchor: { date: '2026-01-07', group: 1 },
        },
        groups: [group(1, [boss(0, 'A'), boss(1, 'B')])],
      },
      1,
    );
    expect(w.get('B')).toEqual([{ start: '2026-01-08T00:00:00Z', end: '2026-01-10T00:00:00Z' }]);
  });

  it('sans ancre : aucune fenêtre', () => {
    const w = singularityBossWindows({
      schedule: { startDow: 'wed', battleDays: 5, rewardDays: 2 },
      groups: [group(1, [boss(0, 'A')])],
    });
    expect(w.size).toBe(0);
  });
});

describe('singularityBossWindows — parité avec la rotation du site', () => {
  const data = singularityData as unknown as SingularityData;
  const windows = singularityBossWindows(data);
  const liveAt = (ms: number): string[] =>
    [...windows]
      .filter(([, ws]) => ws.some((w) => Date.parse(w.start) <= ms && ms < Date.parse(w.end)))
      .map(([id]) => id);

  it('chaque jour sur un an : même boss que la page du site, aucun les jours de récompense', () => {
    const anchor = Date.parse(`${data.schedule.anchor!.date}T00:00:00Z`);
    const bad: string[] = [];
    for (let d = 0; d < 365; d++) {
      const noon = anchor + d * 86_400_000 + 43_200_000;
      const site = singularityStateAt(new Date(noon)).today?.monsters[0];
      const ours = liveAt(noon);
      const expected = site ? [site] : [];
      if (JSON.stringify(ours) !== JSON.stringify(expected))
        bad.push(
          `${new Date(noon).toISOString().slice(0, 10)} : site ${site ?? '—'}, ici ${ours.join(',') || '—'}`,
        );
    }
    expect(bad).toEqual([]);
  });
});

describe('worldBossLineups — boss et ligue par donjon', () => {
  const seasons = [
    { ID: '22', BossID: '4086007', StartDate: '2026-03-12 0:00:00' },
    { ID: '3', BossID: '4086007', StartDate: '2024-07-02 0:00:00' },
  ];

  it('boss de la saison, pas la colonne BossID de la ligue ; ligue la plus récente', () => {
    const leagues = [
      { WorldBossID: '22', DungeonID: '55100001', BossID: '4086025', LeagueName: 'NORMAL' },
      { WorldBossID: '3', DungeonID: '55100001', BossID: '4086007', LeagueName: 'BEGINNER' },
    ];
    expect(worldBossLineups(seasons, leagues, (k) => k)).toEqual({
      '55100001': { boss: '4086007', league: 'NORMAL' },
    });
  });

  it('un donjon partagé par deux boss jette', () => {
    const two = [...seasons, { ID: '9', BossID: '4086031', StartDate: '2024-12-17 0:00:00' }];
    const leagues = ['3', '9'].map((WorldBossID) => ({ WorldBossID, DungeonID: '1' }));
    expect(() => worldBossLineups(two, leagues, (k) => k)).toThrow(/partagé/);
  });
});

describe('team-bosses.json — invariants (dès sa promotion)', () => {
  const path = resolve('data/generated/solver/team-bosses.json');
  it.runIf(existsSync(path))(
    'modes attendus, ids uniques par mode, images et fenêtres bien formées',
    () => {
      const file = JSON.parse(readFileSync(path, 'utf8')) as TeamBossesFile;
      expect(file.modes.map((m) => m.id)).toEqual([
        'world-boss',
        'guild-raid',
        'chaos-rift',
        'dimensional-singularity',
        // Ajout 20/12/2026, absent du fichier promu avant.
        ...(file.modes.length > 4 ? ['pursuit-operation'] : []),
      ]);
      const bad: string[] = [];
      for (const m of file.modes) {
        if (!m.bosses.length) bad.push(`${m.id} : aucun boss`);
        const ids = m.bosses.map((b) => b.id);
        if (new Set(ids).size !== ids.length) bad.push(`${m.id} : id en double`);
        for (const b of m.bosses) {
          if (!b.name || !/^ui\//.test(b.image)) bad.push(`${m.id}/${b.id} : nom ou image`);
          for (const [i, w] of b.windows.entries()) {
            if (!(Date.parse(w.start) < Date.parse(w.end)))
              bad.push(`${m.id}/${b.id} : fenêtre ${i}`);
            if (i && b.windows[i - 1].start > w.start)
              bad.push(`${m.id}/${b.id} : fenêtres non triées`);
          }
        }
      }
      // `lineups` : ajout 20/12/2026, absent du fichier promu avant.
      const lineups = (file as Partial<TeamBossesFile>).lineups;
      const modeOf = {
        singularity: 'dimensional-singularity',
        worldBoss: 'world-boss',
        guildRaid: 'guild-raid',
        pursuit: 'pursuit-operation',
      } as const;
      for (const key of ['singularity', 'worldBoss', 'guildRaid', 'pursuit'] as const) {
        const ids = new Set(file.modes.find((m) => m.id === modeOf[key])?.bosses.map((b) => b.id));
        for (const [id, l] of Object.entries(lineups?.[key] ?? {}))
          if (l.boss !== undefined && !ids.has(l.boss))
            bad.push(`lineups/${key}/${id} : boss ${l.boss} hors du mode`);
      }
      expect(bad).toEqual([]);
    },
  );
});
