/**
 * Invariants des artefacts DAMAGE committés (`data/generated/damage/*.json`) —
 * modèle damage-scaling : le fichier dérive de jointures silencieuses
 * (SkillID CSV, groupes d'éveil, archive → stats) ; une jointure cassée
 * produirait des kits vides ou des canaux de croissance à zéro sans autre
 * symptôme, et le moteur calculerait faux en silence.
 *
 * Tourne SANS `.gamedata` (rien n'appelle les builders ; `chainOf` est pur).
 */
import { describe, expect, it } from 'vitest';
import wikiSkillsData from '../../data/generated/skills.json';
import skillDescsData from '../../data/generated/damage/skill-descs.json';
import charactersData from '../../data/generated/damage/characters.json';
import growthData from '../../data/generated/damage/growth.json';
import equipmentData from '../../data/generated/damage/equipment.json';
import targetsData from '../../data/generated/damage/targets.json';
import astralPrismsData from '../../data/generated/astral-prisms.json';
import buffsData from '../../data/generated/damage/buffs.json';
import configData from '../../data/generated/damage/config.json';
import animEventsData from './anim-events.json';
import { chainOf, type DamageCharactersData } from './characters';
import type { SkillDescsData } from './skill-descs';
import { levelAt, resolveSkillText } from '../../src/lib/skills';
import { UNMODELED_AWAKENING_TYPES, type DamageGrowthData } from './growth';
import { isUnmodeledEquipSubType, type DamageEquipmentData } from './equipment';
import type { DamageTargetsData } from './targets';
import type { DamageBuffsData } from './buffs';
import type { DamageConfigData } from './config';
import {
  MISSED_DAMAGE_RATE_PERMILLE,
  PUNISH_DMG_REDUCE_VALUE_PERMILLE,
} from '../../src/lib/damage/types';
import {
  GUILD_RAID_MAIN_BOSS_MAX_GRADE,
  GUILD_RAID_OVERGRADE_RATES,
} from '../../src/lib/monster-stats';

const { characters, forms, skills } = charactersData as unknown as DamageCharactersData & {
  resVersion: string;
};
const growth = growthData as unknown as DamageGrowthData & { resVersion: string };
const equipment = equipmentData as unknown as DamageEquipmentData & { resVersion: string };
const targetsFile = targetsData as unknown as DamageTargetsData & { resVersion: string };
const buffsFile = buffsData as unknown as DamageBuffsData & { resVersion: string };

/** Miroir minimal du catalogue wiki (les champs que les gardes croisées lisent). */
interface WikiSkill {
  id: string;
  type: string;
  burstAP?: number[];
  desc?: Record<string, string>;
  levels: { level: number; vars?: Record<string, { c?: string; v?: string; t?: string }> }[];
}
const wikiSkills = wikiSkillsData as unknown as Record<string, WikiSkill>;
const skillDescs = (skillDescsData as unknown as SkillDescsData & { resVersion: string }).skills;

describe('chainOf — dérivation de la clé de chaîne', () => {
  it('sépare l’index de hit final', () => {
    expect(chainOf('2000055_Skill_2_2')).toEqual({ chain: '2000055_Skill_2', hit: 2 });
    expect(chainOf('2000055_Skill_2_Burst_3_1')).toEqual({
      chain: '2000055_Skill_2_Burst_3',
      hit: 1,
    });
  });
  it('ne mange jamais le numéro de skill ni un ID sans index', () => {
    expect(chainOf('2000001_Skill_5')).toEqual({ chain: '2000001_Skill_5', hit: 1 });
    expect(chainOf('2000065_SKIP_A')).toEqual({ chain: '2000065_SKIP_A', hit: 1 });
  });
});

describe('damage/characters.json — forme', () => {
  it('versionné, et le roster est celui du wiki (≥ 100 persos, jamais le templet brut)', () => {
    expect((charactersData as { resVersion: string }).resVersion).toMatch(/^\d+\.\d+/);
    const n = Object.keys(characters).length;
    expect(n).toBeGreaterThanOrEqual(100);
    // 253 lignes CT_PC au templet 1.4.9 : un roster qui s'en approche signale
    // que le filtre d'intégration (persos non sortis) a sauté.
    expect(n).toBeLessThan(200);
  });

  it('chaque perso a une identité complète et les stats de combat de base', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(characters)) {
      if (!c.element || !c.class || !c.race || !c.basicStar) bad.push(`${id} : identité`);
      for (const stat of ['HP', 'Atk', 'Def', 'Speed'])
        if (!c.baseStats[stat]) bad.push(`${id} : baseStats.${stat} absent`);
      if (!c.skills.length) bad.push(`${id} : aucun skill`);
    }
    expect(bad).toEqual([]);
  });

  it('toutes les références de slots résolvent dans la map skills', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries({ ...characters, ...forms }))
      for (const { slot, id: sid } of c.skills)
        if (!skills[sid]) bad.push(`${id} slot ${slot} → ${sid} absent`);
    expect(bad).toEqual([]);
  });

  it('formes de combat : à part des persos, chacune rattachée à une base émise', () => {
    expect(forms['2000120']).toMatchObject({ baseId: '2000119', changeType: 'ON_ACTIVE_SKILL_2' });
    expect(forms['2000130']).toMatchObject({ baseId: '2000129', changeType: 'ON_DIE' });
    for (const [id, f] of Object.entries(forms)) {
      expect(characters[id], id).toBeUndefined();
      expect(characters[f.baseId], id).toBeDefined();
      expect(f.trust, id).toEqual(characters[f.baseId].trust);
    }
  });

  // Coups lus en jeu le 20/12/2026 (Dimensional Singularity) : S1 = 15 % du total,
  // puis 4 × 10 % et 3 × 15 % ; burst 3 = 25 %, 35 %, 4 × 10 %.
  it('Demiurge Saeran, forme démon : facteurs et coups mesurés en jeu', () => {
    const hits = (id: string): [number, number][] =>
      skills[id].hits.map((h) => [h.damageFactor, h.maxHitCount || 1]);
    const factor = (id: string): number => skills[id].levels.at(-1)!.damageFactor;
    expect(forms['2000130'].skills.slice(0, 3).map((s) => s.id)).toEqual([
      '13001',
      '13002',
      '13003',
    ]);
    expect([factor('13001'), factor('13003'), factor('13021')]).toEqual([1550, 2680, 1950]);
    for (const id of ['13001', '13019', '13020'])
      expect(hits(id), id).toEqual([
        [150, 1],
        [100, 4],
        [150, 3],
      ]);
    expect(hits('13021')).toEqual([
      [250, 1],
      [350, 1],
      [100, 4],
    ]);
    expect(buffsFile.buffs['2000130_2_1'][0]).toMatchObject({
      type: 'BT_DMG_OWNER_STAT',
      stat: 'ST_SPEED',
      value: 2500,
    });
    // Les Punishment : 40 % de l'ATK ; celui du S2 est permanent, avec sa propre infobulle.
    for (const id of ['2000130_1_1', '2000130_2_3', '2000130_2_4', '2000130_3_1', '2000130_3_2'])
      for (const l of buffsFile.buffs[id]) {
        const permanent = id === '2000130_2_3';
        expect(l, id).toMatchObject({
          type: 'BT_DOT_PUNISH',
          stat: 'ST_ATK',
          value: 400,
          buffDebuffType: permanent ? 'DEBUFF_IGNORE_ALL' : 'DEBUFF_IGNORE_RESIST',
          tooltipId: permanent ? 1106 : 106,
        });
        if (permanent) expect(l.turnDuration).toBe(-1);
      }
  });

  it('un skill offensif a des hits OU est marqué hitsUnresolved — jamais ni l’un ni l’autre', () => {
    const bad: string[] = [];
    for (const s of Object.values(skills)) {
      const offensive = s.levels.some((l) => l.damageFactor > 0);
      if (offensive && !s.hits.length && !s.hitsUnresolved) bad.push(`${s.id} : silencieux`);
      if (s.hitsUnresolved && s.hits.length) bad.push(`${s.id} : flag incohérent`);
    }
    expect(bad).toEqual([]);
  });

  it('burstable : UN skill principal marqué par perso, bursts alignés sur ses niveaux', () => {
    // Le moteur rattache les déclinaisons SKT_BURST_1..3 au SLOT du skill
    // burstable (`burstAP`, CSV RequireAP — S1 chez Caren 2000089, S2 chez la
    // plupart) et leur applique SON niveau saisi : l'un et l'autre exigent ce
    // double invariant (inputs.ts).
    const bad: string[] = [];
    const MAIN = new Set(['SKT_FIRST', 'SKT_SECOND', 'SKT_ULTIMATE']);
    for (const c of Object.values(characters)) {
      const kit = c.skills.map((r) => skills[r.id]).filter(Boolean);
      const bursts = kit.filter((s) => s.type.startsWith('SKT_BURST_'));
      if (!bursts.length) continue;
      const burstable = kit.filter((s) => MAIN.has(s.type) && s.burstAP?.length);
      if (burstable.length !== 1) {
        bad.push(`${c.id} : ${burstable.length} burstable(s)`);
        continue;
      }
      for (const b of bursts)
        if (b.levels.length !== burstable[0].levels.length)
          bad.push(`${c.id} : ${b.id} ${b.levels.length} niveaux vs ${burstable[0].levels.length}`);
    }
    expect(bad).toEqual([]);
    // Témoin : Caren (2000089) burst sur le S1 — le cas qui a montré le bug
    // (Sevih 18/08/2026, « la table result affiche S2 B1… »). Le marqueur doit
    // être sur le S1 et pas sur le S2 ; les coûts en AP (80/120/160 au
    // 18/08/2026) sont ceux du jeu.
    expect(skills['8901'].burstAP?.length).toBeGreaterThan(0);
    expect(skills['8902'].burstAP).toBeUndefined();
  });

  it('garde CROISÉE : le marqueur burstAP est IDENTIQUE dans skills.json (wiki)', () => {
    // Le moteur rattache les bursts sur la copie damage, la fiche perso et le
    // wrapper du calculateur (burstIds) sur la copie wiki : une divergence
    // ferait décrire un skill et en calculer un autre. Même règle datagen
    // (datagen/lib/burst.ts) — ici on vérifie les ARTEFACTS committés.
    const bad: string[] = [];
    for (const s of Object.values(skills)) {
      const wiki = wikiSkills[s.id];
      if (!wiki) continue; // skills techniques hors catalogue wiki
      if (JSON.stringify(s.burstAP) !== JSON.stringify(wiki.burstAP))
        bad.push(
          `${s.id} : damage=${JSON.stringify(s.burstAP)} wiki=${JSON.stringify(wiki.burstAP)}`,
        );
    }
    expect(bad).toEqual([]);
  });

  it('un buff PASSIVE multi-référencé (plusieurs skills du même perso) est MONO-niveau', () => {
    // La dédup du moteur (resolveKitPassives) sert un buff référencé par
    // plusieurs skills au niveau du PREMIER référent : sans perte tant que ces
    // buffs n'ont qu'une ligne damage-pertinente de niveau — cette garde fait
    // casser bruyamment l'hypothèse si une donnée future la viole. Les seuls
    // multi-niveaux multi-référencés connus (2000076_1_2, 2000111_u_2_1,
    // 2000113_1_1, 2000116_1_1) sont hors pipeline dégâts (BT_RESOURCE_CHARGE,
    // BT_CALL_BACKUP) — tolérés tant qu'ils le restent.
    const DAMAGE_IRRELEVANT = new Set(['BT_RESOURCE_CHARGE', 'BT_CALL_BACKUP']);
    const bad: string[] = [];
    for (const c of Object.values(characters)) {
      const refs = new Map<string, number>();
      for (const r of c.skills) {
        const sk = skills[r.id];
        if (!sk) continue;
        const own = new Set(sk.levels.flatMap((l) => l.buffIds));
        for (const b of own) refs.set(b, (refs.get(b) ?? 0) + 1);
      }
      for (const [buffId, n] of refs) {
        if (n < 2) continue;
        const rows = (buffsFile.buffs[buffId] ?? []).filter(
          (row) =>
            (row.createType === 'PASSIVE' || row.createType === 'PASSIVE2') &&
            !DAMAGE_IRRELEVANT.has(row.type),
        );
        if (new Set(rows.map((row) => row.level)).size > 1)
          bad.push(`${c.id} : ${buffId} (${n} référents, niveaux multiples)`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('les hits sont triés par (chain, hit) et portent l’ID brut', () => {
    const bad: string[] = [];
    for (const s of Object.values(skills)) {
      // Hits des clips seuls : l'ordre des events (test A82 plus bas).
      for (let i = 1; s.hitsSource !== 'clips' && i < s.hits.length; i++) {
        const a = s.hits[i - 1];
        const b = s.hits[i];
        const ordered = a.chain < b.chain || (a.chain === b.chain && a.hit <= b.hit);
        if (!ordered) bad.push(`${s.id} : ${a.id} avant ${b.id}`);
      }
      for (const h of s.hits) if (!h.id || h.hit < 1) bad.push(`${s.id} : hit invalide ${h.id}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('damage/characters.json — témoins vérifiés sur les tables (27/07-03/08/2026)', () => {
  it('Aer (2000055) : S2 et ses états burst par slots, chaînes distinctes', () => {
    const aer = characters['2000055'];
    expect(aer).toBeDefined();
    const slotMap = new Map(aer.skills.map((s) => [s.slot, s.id]));
    expect(slotMap.get(2)).toBe('5502');
    expect(slotMap.get(21)).toBe('5521'); // burst 3
    // La chaîne du S2 sert AUSSI les bursts 1/2 (jointure SkillID CSV), dont
    // l'animation ne joue pas le premier coup.
    expect(skills['5519'].hits.map((h) => h.id)).toEqual([
      '2000055_Skill_2_2',
      '2000055_Skill_2_3',
    ]);
    expect(skills['5502'].hits.map((h) => h.id)).toContain('2000055_Skill_2_1');
    // Les facteurs par coup (200/100/400 au S2, 150/550 au burst 3, relevés le
    // 27/07/2026) sont l'équilibrage du jeu : seule la jointure est vérifiée.
    for (const id of ['5502', '5521'])
      for (const h of skills[id].hits) expect(h.damageFactor, id).toBeGreaterThan(0);
    // Le burst 3 a SA chaîne (multi-hit puis coup final).
    expect(skills['5521'].hits.map((h) => h.id)).not.toEqual(skills['5502'].hits.map((h) => h.id));
    expect(skills['5521'].hits[0].multiHit).toBe(true);
    expect(skills['5521'].hits[0].maxHitCount).toBeGreaterThan(1);
  });

  it('les facteurs de skill sont en ‰ plausibles (jointure LevelTemplet vivante)', () => {
    // S2 d'Aer niveau 1 (1900 ‰ le 27/07/2026). Un 0 généralisé = jointure morte.
    expect(skills['5502'].levels[0].damageFactor).toBeGreaterThan(0);
    const withFactor = Object.values(skills).filter((s) =>
      s.levels.some((l) => l.damageFactor > 0),
    );
    expect(withFactor.length).toBeGreaterThan(300);
  });
});

describe('damage/characters.json — affinité par perso (revue H1, 15/10/2026)', () => {
  const statOf = (id: string): Set<string | undefined> =>
    new Set((characters[id].trust ?? []).map((l) => buffsFile.buffs[l.buffId]?.[0]?.stat));

  it('une chaîne par perso, une seule stat, chaque buff résolu dans buffs.json', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(characters)) {
      for (const l of c.trust ?? [])
        if (!buffsFile.buffs[l.buffId]?.length) bad.push(`${id} : ${l.buffId} absent`);
      if (c.trust && statOf(id).size !== 1) bad.push(`${id} : plusieurs stats`);
    }
    expect(bad).toEqual([]);
  });

  it('Gift Infusion : +40 % ou +20 % de DMG Increase, la forme garde celui de sa base', () => {
    const value = (id: string): number | undefined => {
      const buff = buffsFile.buffs[characters[id].dailyGiftBuffId ?? '']?.[0];
      if (buff)
        expect(buff).toMatchObject({
          type: 'BT_STAT_PREMIUM',
          stat: 'ST_DMG_BOOST',
          targetType: 'ME',
        });
      return buff?.value;
    };
    // Iota, Core Fusion Rin, Demiurge Saeran ; Sterope n'en a pas.
    expect(['2000069', '2700019', '2000129', '2000057'].map(value)).toEqual([
      400,
      400,
      200,
      undefined,
    ]);
    for (const c of Object.values(characters))
      if (c.dailyGiftBuffId) expect(value(c.id), c.id).toBeGreaterThan(0);
    expect(forms['2000130'].dailyGiftBuffId).toBe(characters['2000129'].dailyGiftBuffId);
  });

  it('Snow PV, Snow fusionné ATK ; les fusionnés du calculateur ont leur chaîne', () => {
    expect(statOf('2000003')).toEqual(new Set(['ST_HP']));
    expect(statOf('2700003')).toEqual(new Set(['ST_ATK']));
    const fused = Object.keys(characters).filter((id) => id.startsWith('27'));
    expect(fused.length).toBeGreaterThan(0);
    for (const id of fused) expect(characters[id].trust?.length, id).toBeGreaterThan(0);
  });
});

describe('damage/characters.json — clips chez le porteur (revue R15, 17/10/2026)', () => {
  const anim = animEventsData as unknown as Record<
    string,
    { clips: Record<string, string[]>; effects?: Record<string, { id: string }[]> }
  >;
  const carrierOf = new Map<string, string>();
  for (const [id, c] of Object.entries({ ...characters, ...forms }))
    for (const r of c.skills) if (!carrierOf.has(r.id)) carrierOf.set(r.id, id);
  const played = (id: string): Set<string> =>
    new Set([
      ...Object.values(anim[id]?.clips ?? {}).flatMap((seq) =>
        seq.map((e) => e.split(',')[0].trim()),
      ),
      ...Object.values(anim[id]?.effects ?? {}).flatMap((list) => list.map((e) => e.id)),
    ]);

  it('tout clip d’un skill vient de l’animator de son PORTEUR', () => {
    const bad: string[] = [];
    for (const [sid, s] of Object.entries(skills)) {
      const carrier = carrierOf.get(sid);
      for (const v of s.variants ?? [])
        for (const c of [v.clip, v.additive?.clip])
          if (c && !(carrier && (anim[carrier]?.clips[c.name] || anim[carrier]?.effects?.[c.name])))
            bad.push(`${sid} : ${c.name}`);
    }
    expect(bad).toEqual([]);
  });

  it('plus d’état fantôme : un templet d’un autre perso n’est gardé que si le porteur le joue', () => {
    const bad: string[] = [];
    for (const [sid, s] of Object.entries(skills)) {
      const carrier = carrierOf.get(sid);
      if (!carrier) continue;
      const own = played(carrier);
      for (const h of s.hits)
        if (h.chain.split('_')[0] !== carrier && !own.has(h.id)) bad.push(`${sid} : ${h.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('les 15 skills de Rin, Epsilon, Rey et Akari n’ont plus que les chaînes du porteur', () => {
    const ids = ['1901', '1902', '1903', '1919', '1920', '1921', '6401'];
    ids.push('7001', '7002', '7003', '7019', '7020', '7021', '8703', '8721');
    for (const sid of ids) {
      const carrier = carrierOf.get(sid)!;
      const chains = new Set(skills[sid].hits.map((h) => h.chain.split('_')[0]));
      expect([...chains], sid).toEqual([carrier]);
    }
    // S1 d'Akari : résolu sur SON animator (plus celui de Drakhan, 2000062).
    expect(skills['6401'].variants?.map((v) => v.clip.name.split('_')[0])).toEqual(['2000064']);
  });

  it('les 16 clips de base étrangers à la jointure font foi : une variante, les hits du clip (F30)', () => {
    const ids = ['1210', '3019', '3020', '3021', '4819', '4820', '4821', '5221'];
    ids.push('5919', '5920', '9019', '9020', '9021', '9319', '9320', '10721');
    for (const sid of ids) {
      const s = skills[sid];
      expect(
        s.variants?.map((v) => v.key),
        sid,
      ).toEqual(['base']);
      const played = new Set(s.variants![0].clip.events.map((e) => e.id));
      expect([...new Set(s.hits.map((h) => h.id))].sort(), sid).toEqual([...played].sort());
    }
    // H. Dianne S2b1 : `Burst1` → 5 × 200 ‰ du templet du S2 (fixture exacte).
    expect(skills['9319'].variants![0].clip.events).toEqual([
      { id: '2000093_Skill_2_1', factor: 200, count: 5 },
    ]);
  });

  it('clip de base propre : plus de chaîne de la jointure qu’aucun clip ne joue (A76)', () => {
    const bad: string[] = [];
    for (const [sid, s] of Object.entries(skills)) {
      if (!s.variants?.some((v) => v.key === 'base') || s.clipsUnresolvedChains) continue;
      const played = new Set(
        s.variants.flatMap((v) =>
          [v.clip, v.additive?.clip].flatMap((c) => c?.events.map((e) => e.id) ?? []),
        ),
      );
      for (const h of s.hits) if (!played.has(h.id)) bad.push(`${sid} : ${h.id}`);
    }
    expect(bad).toEqual([]);
    // Ember B1 : le clip de `Burst1` (variante renforcée du S1) reste seul.
    expect([...new Set(skills['9419'].hits.map((h) => h.chain))]).toEqual(['2000094_Skill_1_1']);
  });

  it('un clip sert plusieurs skills : Valentine 1206 montre `2000012_Skill_5_1` (A81)', () => {
    expect(skills['1206'].variants?.map((v) => v.clip.name)).toEqual(['2000012_Skill_6']);
    expect(skills['1206'].hits.map((h) => h.id)).toEqual([
      '2000012_Skill_5_1',
      '2000012_Skill_5_2',
    ]);
    // `2000065_Skill_1_5_B` n'est joué que par `Burst1` (bursts 6519-6521,
    // résolus par leurs clips, A82) : il reste hors du S1 d'Ame.
    const ame = animEventsData as unknown as Record<string, { clips: Record<string, string[]> }>;
    expect(ame['2000065'].clips['2000065_Skill_1_Burst']).toContain('2000065_Skill_1_5_B ,0');
    expect(skills['6501'].hits.map((h) => h.id)).not.toContain('2000065_Skill_1_5_B');
  });

  it('tout skill à clips joués a ses hits dans l’ordre des events (A82)', () => {
    const bad: string[] = [];
    for (const [sid, s] of Object.entries(skills)) {
      if (s.hitsSource !== 'clips') continue;
      const played = [
        ...new Set(
          (s.variants ?? []).flatMap((v) =>
            [v.clip, v.additive?.clip].flatMap((c) => c?.events.map((e) => e.id) ?? []),
          ),
        ),
      ];
      const ids = s.hits.map((h) => h.id);
      if (!played.length || ids.join() !== played.join()) bad.push(sid);
    }
    expect(bad).toEqual([]);
  });

  it('un skill sans jointure est résolu par ses clips : bursts d’Ame, restes justifiés (A82)', () => {
    // `Burst1` → `2000065_Skill_1_Burst` : le `_B` est le coup final
    // (100 + 75 + 50 × 3 + 75 + 1 100 = 1 500 ‰).
    for (const sid of ['6519', '6520', '6521']) {
      const s = skills[sid];
      expect(s.hitsUnresolved, sid).toBeUndefined();
      expect(s.hitsSource, sid).toBe('clips');
      expect(
        s.variants?.map((v) => [v.key, v.clip.name]),
        sid,
      ).toEqual([['base', '2000065_Skill_1_Burst']]);
      expect(
        s.hits.map((h) => h.id),
        sid,
      ).toEqual([
        '2000065_Skill_1_1',
        '2000065_Skill_1_2',
        '2000065_Skill_1_3',
        '2000065_Skill_1_4',
        '2000065_Skill_1_5_B',
      ]);
      const total = s.variants![0].clip.events.reduce((t, e) => t + e.factor * e.count, 0);
      expect(total, sid).toBe(1500);
    }
    // Dual Attack de Lisha et de Lily : le coup est porté par un effet visuel.
    for (const sid of ['509', '510', '1110']) {
      const events = skills[sid].variants![0].clip.events;
      expect(
        events.reduce((t, e) => t + e.factor * e.count, 0),
        sid,
      ).toBe(1000);
    }
    // Restent irrésolus : les passifs de chaîne (sans `TriggerName`) et trois
    // skills dont le clip ne frappe pas.
    const left = Object.values(skills).filter((s) => s.hitsUnresolved);
    expect(left.filter((s) => s.variants?.length)).toEqual([]);
    expect(
      left
        .filter((s) => s.type !== 'SKT_CHAIN_PASSIVE')
        .map((s) => s.id)
        .sort(),
    ).toEqual(['2119', '2120', '2121']);
  });
});

describe('anim-events — bundles de fusion et états d’approche (B64)', () => {
  const anim = animEventsData as unknown as Record<
    string,
    {
      clips: Record<string, string[]>;
      additive?: Record<string, { time: number; after: number }[]>;
      next?: Record<string, string>;
    }
  >;
  const placed = (sid: string): boolean =>
    Boolean(skills[sid]?.variants?.length || skills[sid]?.clipsUnresolvedChains?.length);
  // Cause 1 : clips dans le bundle de base (dépendance du manifeste) ; cause 2 : 352,
  // `Skill2` → état d'approche → `2700003_Skill_2`.
  const fixed = ['352', '551', '552', '553', '555', '569', '570', '571'];
  fixed.push('3551', '3552', '3555', '3556', '3559', '3560', '3569', '3570', '3571');
  fixed.push('3751', '3753', '3755', '3756', '3757', '3759', '3760', '3769', '3770');
  fixed.push('4351', '4352', '4355', '4356', '4359', '4360', '4369', '4370', '4371');
  // Coup porté par un effet visuel, sans EventAttackStart (Lisha, Lily, Laine, Cindy).
  const byEffect = ['502', '505', '506', '519', '520', '1101', '1106', '2901', '3101'];
  // S2 d'Ame, passif sans trigger : repli § 12.4.
  const justified = ['6502'];
  // S3 d'Ame : sans clip à B64 (hits SKIP seuls), placé par F29 — les clips
  // de ses index 1 et 2 (templets de 6505) sont ses variantes A et B.
  const variantsF29 = ['6503'];

  it('les 35 skills des causes 1 et 2 portent clips ou clipsUnresolvedChains', () => {
    expect(fixed).toHaveLength(35);
    expect(fixed.filter((sid) => !placed(sid))).toEqual([]);
  });

  it('des 46 skills de C24, seul le S2 d’Ame reste sans clip ; plus aucune chaîne irrésolue', () => {
    const c24 = [...fixed, ...byEffect, ...justified, ...variantsF29];
    expect(c24).toHaveLength(46);
    expect(c24.filter((sid) => !placed(sid)).sort()).toEqual([...justified].sort());
    expect(Object.keys(skills).filter((sid) => skills[sid].clipsUnresolvedChains)).toEqual([]);
    expect(skills['6503'].variants?.map((v) => [v.key, v.gate?.type])).toEqual([
      ['second', 'BT_2000065_A'],
      ['third', 'BT_2000065_B'],
      ['third-skip', 'BT_2000065_B'],
    ]);
  });

  it('les fusionnés ont leurs clips, les EventAdditiveAttack sont gardés', () => {
    for (const id of ['2700005', '2700035', '2700037', '2700043'])
      expect(Object.keys(anim[id]?.clips ?? {}).length, id).toBeGreaterThan(0);
    for (const [id, e] of Object.entries(anim))
      for (const [clip, list] of Object.entries(e.additive ?? {}))
        for (const a of list) {
          expect(a.time, `${id} ${clip}`).toBeGreaterThanOrEqual(0);
          expect(a.after, `${id} ${clip}`).toBeGreaterThanOrEqual(0);
        }
    // Clips que l'animator enchaîne de lui-même : K, Lisha Core Fusion, Ame
    // (S1 sous A et sous B), et leurs tenues. Un cas neuf se vérifie avant.
    const chained = Object.fromEntries(
      Object.entries(anim)
        .filter(([id, e]) => e.next && characters[id])
        .map(([id, e]) => [id, e.next]),
    );
    expect(chained).toEqual({
      '2000001': { '2000001_Skill_2_Upgrade': '2000001_Skill_2_Upgrade_2' },
      '2000065': {
        '2000065_Skill_1_1': '2000065_Skill_2_1',
        '2000065_Skill_1_2': '2000065_Skill_2_2',
      },
      '2700005': { '2700005_Skill_1': '2700005_Skill_1_Finish' },
    });
    const total = (sid: string, k = 0): number[] => {
      const v = skills[sid].variants![k];
      return [v.clip, v.additive!.clip].map((c) =>
        c.events.reduce((t, e) => t + e.factor * e.count, 0),
      );
    };
    expect([total('119'), total('551'), total('6501', 1), total('6501', 2)]).toEqual([
      [1000, 300],
      [750, 250],
      [500, 500],
      [500, 1000],
    ]);
    // Francesca, Parti, Sterope, Poolside Regina, Luna (spec damage-clips-joues § 5.1).
    const carriers = Object.keys(anim).filter((id) => anim[id].additive);
    expect(carriers).toEqual(['2000015', '2000032', '2000057', '2000085', '2000103']);
    expect(anim['2000015'].additive).toEqual({ '2000015_Skill_2_1': [{ time: 1.533, after: 2 }] });
  });
});

describe('damage/skill-descs.json — projection des descs du popover', () => {
  const MAIN_TYPES = new Set(['first', 'second', 'ultimate']);

  it('couvre tous les skills principaux et bursts À DESC du roster', () => {
    const missing: string[] = [];
    for (const c of Object.values(characters)) {
      for (const r of c.skills) {
        const w = wikiSkills[r.id];
        if (!w) continue;
        if (!MAIN_TYPES.has(w.type) && !w.type.startsWith('burst_')) continue;
        if (!w.desc || !Object.values(w.desc).some(Boolean)) continue;
        if (!skillDescs[w.id]) missing.push(`${c.id}:${w.id}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('résout EXACTEMENT comme le catalogue à chaque niveau (élagage sans perte)', () => {
    // La projection élague les vars aux placeholders référencés et déduplique
    // les niveaux consécutifs identiques : pour chaque niveau du skill source,
    // le texte résolu doit être LE MÊME par les deux chemins.
    const bad: string[] = [];
    for (const [id, entry] of Object.entries(skillDescs)) {
      const w = wikiSkills[id];
      if (!w) {
        bad.push(`${id} : absent du catalogue wiki`);
        continue;
      }
      for (const lv of w.levels) {
        const viaProj = resolveSkillText(
          entry.desc.en ?? '',
          levelAt(entry.levels ?? [], lv.level)?.vars,
        );
        const viaWiki = resolveSkillText(w.desc?.en ?? '', levelAt(w.levels, lv.level)?.vars);
        if (viaProj !== viaWiki) bad.push(`${id} niveau ${lv.level}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('damage/growth.json — canaux de CalcFinalStat', () => {
  it('archive (Codex) : 11 paliers denses, taux ‰ non décroissants sur ATK/DEF/HP', () => {
    expect(growth.archive.map((t) => t.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (let i = 1; i < growth.archive.length; i++) {
      const prev = growth.archive[i - 1];
      const cur = growth.archive[i];
      expect(cur.atkRate).toBeGreaterThanOrEqual(prev.atkRate);
      expect(cur.defRate).toBeGreaterThanOrEqual(prev.defRate);
      expect(cur.hpRate).toBeGreaterThanOrEqual(prev.hpRate);
      expect(cur.completeCount).toBeGreaterThan(prev.completeCount);
    }
  });

  it('transcendance : courbes génériques par étoile de base présentes, taux ‰', () => {
    const generic = growth.transcend.filter((t) => !t.characterId);
    expect(generic.length).toBeGreaterThanOrEqual(20);
    for (const star of [1, 2, 3]) expect(generic.some((t) => t.basicStar === star)).toBe(true);
    for (const t of growth.transcend) {
      expect(t.transStar).toBeGreaterThan(0);
      expect(Math.max(t.hpRate, t.atkRate, t.defRate)).toBeLessThan(1000); // ‰, pas des %
    }
  });

  it('post-100 : chaque (étoile, élément) a ses 3 steps, modificateur ‰ croissant', () => {
    const byKey = new Map<string, number[]>();
    for (const m of growth.maxLevelSteps) {
      const k = `${m.basicStar}|${m.element}`;
      byKey.set(k, [...(byKey.get(k) ?? []), m.modifierAfter100]);
    }
    for (const [k, mods] of byKey) {
      expect(mods, k).toHaveLength(3);
      expect(
        [...mods].sort((a, b) => a - b),
        k,
      ).toEqual(mods);
    }
  });

  it('buff de guilde : 10 niveaux, MAX_HP 8→15, modes stables (spec § 16.2)', () => {
    expect(growth.guildMaxHp.map((t) => t.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Témoins re-vérifiés sur BuffSystemTemplet (04/08/2026).
    expect(growth.guildMaxHp.map((t) => t.maxHpValue)).toEqual([
      8, 8, 8, 10, 10, 10, 12, 13, 14, 15,
    ]);
    const modes = growth.guildMaxHp[0].modes;
    expect(modes).toContain('DM_NORMAL');
    expect(modes).toContain('DM_RAID_1');
    expect(modes).toContain('DM_TOWER');
    expect(modes).not.toContain('DM_WORLD_BOSS');
    expect(modes).not.toContain('DM_TOWER_HARD');
    // Les 10 niveaux partagent la MÊME liste de modes (1.4.9) — un écart
    // signalerait un patch à re-vérifier.
    for (const t of growth.guildMaxHp) {
      expect(t.modes, `Lv ${t.level}`).toEqual(modes);
      expect(t.ignoreModes, `Lv ${t.level}`).toBeUndefined();
    }
  });

  it('buff de titre MAX_HP : la seule ligne 1.4.9 est « Premium Body » +5 %', () => {
    // Un patch qui en ajoute doit CASSER ce test (revue § 16.2, jamais absorbé).
    expect(growth.titleMaxHp).toHaveLength(1);
    const t = growth.titleMaxHp[0];
    expect(t).toMatchObject({
      group: 65,
      title: 'SYS_BUFF_USERNICKNAME_LICENSE_04',
      maxHpValue: 5,
    });
    expect(t.modes).toEqual([
      'DM_NORMAL',
      'DM_RAID_1',
      'DM_RAID_2',
      'DM_ADVENTURE_MISSION',
      'DM_ADVENTURE_CHALLENGE',
    ]);
    expect(t.ignoreModes).toBeUndefined();
  });

  it('éveil : chaque nœud a des niveaux, IOT_STAT complet, IOT_BUFF référencé', () => {
    const bad: string[] = [];
    for (const n of [...growth.awakening, ...growth.personalGift]) {
      // Le nœud principal du Personal Gift n'a pas d'effet : il borne les autres.
      if (n.groupType === 'PERSONAL' && n.nodeType === 'ANT_MAIN') continue;
      if (!n.levels.length) bad.push(`${n.id} : sans niveaux`);
      for (const l of n.levels) {
        if (l.optionType === 'IOT_STAT' && (!l.stat || !l.applyingType || !l.value))
          bad.push(`${n.id} lv${l.level} : IOT_STAT incomplet`);
        if (l.optionType === 'IOT_BUFF' && !l.buffId && !l.buffValue)
          bad.push(`${n.id} lv${l.level} : IOT_BUFF sans référence`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('Personal Gift : trois arbres de cinq nœuds, à part des Quirks', () => {
    expect(growth.personalGift.map((n) => n.groupType)).toEqual(Array(15).fill('PERSONAL'));
    const valueAt5 = (id: string): unknown => {
      const l = growth.personalGift.find((n) => n.id === id)!.levels.at(-1)!;
      return l.buffId ? buffsFile.buffs[l.buffId][0] : l;
    };
    // Les deux bonus retrouvés dans les mesures du 20/12/2026 : +75 % chacun.
    expect(valueAt5('1003')).toMatchObject({ value: 750, conditionType: 'ATTACKER_ELEMENT_WIN' });
    expect(valueAt5('1004')).toMatchObject({ value: 750, conditionType: 'TARGET_BREAK' });
    expect(valueAt5('1005')).toMatchObject({ stat: 'ST_PIERCE_POWER_RATE', value: 100 });
  });

  it('noIcon : une infobulle sans icône, compté par le client sans être vu', () => {
    for (const l of buffsFile.buffs['BID_CEQUIP_2000129_ADD'])
      expect(l).toMatchObject({ noIcon: true, tooltipId: expect.any(Number) });
    expect(buffsFile.buffs['2000130_1_1'][0].noIcon).toBeUndefined();
    for (const [id, levels] of Object.entries(buffsFile.buffs))
      for (const l of levels) if (l.noIcon) expect(l.tooltipId, id).toBeDefined();
  });

  it('Astral Prisms : les lignes de buff valent celles du wiki, trois niveaux chacune', () => {
    const wiki = Object.entries(astralPrismsData.buffs);
    expect(wiki.length).toBeGreaterThan(0);
    for (const [id, levels] of wiki)
      expect(
        buffsFile.buffs[id]?.map((l) => [l.level, l.applyingType, l.value]),
        id,
      ).toEqual(levels.map((l) => [l.level, l.applying, l.value]));
  });

  // 1.4.23 (08/12/2026) : Personal Gift et équipement Chaos hors modèle —
  // un build qui les remettrait les ferait compter par le calculateur.
  // Leurs lignes de buff sont émises depuis le 20/12/2026 (le site les applique
  // quand l'utilisateur déclare l'option) : aucune pièce ne doit les porter.
  it('hors modèle : aucun nœud Personal Gift, aucune pièce ni option Chaos', () => {
    expect(
      growth.awakening.filter((n) => UNMODELED_AWAKENING_TYPES.has(n.groupType)).map((n) => n.id),
    ).toEqual([]);
    expect(
      Object.values(equipment.pieces)
        .filter((p) => isUnmodeledEquipSubType(p.subType))
        .map((p) => p.id),
    ).toEqual([]);
    const optionBuffs = [
      ...Object.values(equipment.optionGroups).flatMap((g) => g.flatMap((o) => o.buffId ?? [])),
      ...Object.values(equipment.specialGroups).flatMap((g) => g.flatMap((s) => s.buffIds ?? [])),
    ];
    expect(optionBuffs.filter((id) => /^BID_CHAOS_(REACTOR|MODULE)_/.test(id))).toEqual([]);
  });

  it('équipement : références de groupes résolues (3 groupes morts connus tolérés)', () => {
    const unresolvedOpt = new Set<string>();
    const unresolvedSpe = new Set<string>();
    for (const p of Object.values(equipment.pieces)) {
      for (const g of [...p.mainOptionGroups, ...p.subOptionGroups])
        if (!equipment.optionGroups[g]) unresolvedOpt.add(g);
      for (const g of [...p.uniqueOptionGroups, ...p.setOptionGroups])
        if (!equipment.specialGroups[g] && !equipment.optionGroups[g]) unresolvedSpe.add(g);
      // NB : `breakLimitGroup` n'est PAS une clé d'ItemBreakLimitTemplet (24
      // lignes résolues par (étoile, grade)) — pas de jointure à vérifier ici.
    }
    // Groupes ABSENTS des tables du jeu (réfs mortes, mesuré 03/08/2026) —
    // une CROISSANCE de cette liste signale une résolution cassée. Un patch qui
    // en répare un la fait décroître : ce n'est pas une panne, le test passe.
    const KNOWN_DEAD = ['12004', '12010', '1504'];
    expect([...unresolvedOpt].filter((g) => !KNOWN_DEAD.includes(g))).toEqual([]);
    expect([...unresolvedSpe]).toEqual([]);
  });

  it('équipement : EE du roster complets (option principale buff + unique lvl 1 et 10)', () => {
    const ees = Object.values(equipment.pieces).filter((p) => p.subType === 'ITS_EQUIP_EXCLUSIVE');
    expect(ees.length).toBeGreaterThanOrEqual(100);
    const bad: string[] = [];
    for (const ee of ees) {
      if (!ee.characterLimit || !characters[ee.characterLimit]) bad.push(`${ee.id} : hors roster`);
      const main = equipment.optionGroups[ee.mainOptionGroups[0] ?? ''];
      if (!main?.some((o) => o.optionType === 'IOT_BUFF' && o.buffId))
        bad.push(`${ee.id} : option principale sans buff`);
      // Le +10 AJOUTE (`_ADD`, IsAdd=true) ou REMPLACE (`_CHANGE`, IsAdd=false)
      // l'effet de base — les deux motifs existent, seule la présence compte.
      const unique = ee.uniqueOptionGroups.flatMap((g) => equipment.specialGroups[g] ?? []);
      if (!unique.some((u) => u.level === 1) || !unique.some((u) => u.level === 10))
        bad.push(`${ee.id} : effet unique lvl1/lvl10 incomplet`);
    }
    expect(bad).toEqual([]);
  });

  it('équipement : enchant 0..10 par sous-type, break limits à 4 facteurs, sets à 2 niveaux', () => {
    const bySub = new Map<string, number[]>();
    for (const e of equipment.enchant)
      bySub.set(e.subType, [...(bySub.get(e.subType) ?? []), e.level]);
    expect(bySub.size).toBe(8); // 6 pièces + EE + talisman
    for (const b of equipment.breakLimits) expect(b.factors).toHaveLength(4);
    // Témoin : le set ATK (groupe 1) — niveau 1 pour 0..3 break, niveau 2 à 4.
    const atkSet = equipment.specialGroups['1'];
    expect(atkSet[0].twoPiece).toEqual({
      optionType: 'IOT_STAT',
      stat: 'ST_ATK',
      applyingType: 'OAT_RATE',
      value: 300,
    });
    // GARDE de la règle recopiée « palier enchanté = 4 break » : TOUS les
    // groupes de sets ont deux niveaux, base à 0..3 break, enchanté à 4. Le
    // seuil est écrit à la main en quatre endroits : `EquipmentDetail.tsx`
    // (`tier >= 4`, effets 2P et 4P), `damage-calculator/target-pickers.tsx`
    // (`pick.tier >= 4` → état 1), `src/lib/damage/scenario.ts` (état 1 →
    // `enchanted`, que `gear.ts` traduit en 4 break). Si un patch change ces
    // paliers, ce test casse : revoir ces quatre lectures, puis l'attendu.
    const setGroups = Object.entries(equipment.specialGroups).filter(([, rows]) =>
      rows.some((r) => r.twoPiece || r.fourPiece),
    );
    expect(setGroups.length).toBeGreaterThanOrEqual(20);
    for (const [gid, rows] of setGroups)
      expect(
        rows.map((r) => r.breakLimitCounts),
        `set ${gid}`,
      ).toEqual([[0, 1, 2, 3], [4]]);
    // Niveau de buff des effets de set RÉSOLU par datagen (`setBuffLevel`) :
    // présent sur toute ligne à buff, base comprise (gear.ts le lit sans repli).
    for (const [gid, rows] of setGroups)
      for (const r of rows)
        for (const e of [r.twoPiece, r.fourPiece])
          if (e?.buffId)
            expect(e.buffLevel, `set ${gid} niveau ${r.level}`).toBeGreaterThanOrEqual(1);
    // Témoin : facteur d'enchant arme = 0.4 par niveau (float brut du templet).
    expect(
      equipment.enchant.find((e) => e.subType === 'ITS_EQUIP_WEAPON' && e.level === 10)?.factor,
    ).toBe(0.4);
  });

  it('équipement : les artefacts référencent des buffs, les talismans un unique', () => {
    // Un effet par artefact : buffs référencés, OU effet direct ABT_* — un seul
    // artefact sans rien (id 2020, mesuré 03/08/2026).
    // Comme les groupes morts : la liste ne doit pas CROÎTRE.
    const empty = equipment.artifacts.filter((a) => !a.buffIds.length && !a.buffType);
    expect(empty.map((a) => a.id).filter((id) => id !== '2020')).toEqual([]);
    const talismans = Object.values(equipment.pieces).filter(
      (p) => p.subType === 'ITS_EQUIP_OOPARTS',
    );
    expect(talismans.length).toBeGreaterThan(50);
    expect(talismans.every((t) => t.uniqueOptionGroups.length > 0)).toBe(true);
  });

  it('buffs : toute ref des artefacts émis résout (CSV éclatés), zéro ref morte', () => {
    expect(buffsFile.unresolved).toEqual([]);
    const refs = new Set<string>();
    const add = (v?: string): void => {
      for (const b of (v ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean))
        if (b !== '0') refs.add(b);
    };
    for (const s of Object.values(skills))
      for (const l of s.levels) for (const b of l.buffIds) add(b);
    for (const s of Object.values(targetsFile.skills))
      for (const l of s.levels) for (const b of l.buffIds) add(b);
    for (const t of Object.values(targetsFile.targets))
      for (const b of t.rage?.breakBuffIds ?? []) add(b);
    for (const b of targetsFile.rankBuffIds) add(b);
    for (const n of [...growth.awakening, ...growth.personalGift])
      for (const l of n.levels) add(l.buffId);
    for (const m of growth.monad) add(m.effect.buffId);
    for (const g of Object.values(equipment.optionGroups)) for (const o of g) add(o.buffId);
    for (const g of Object.values(equipment.specialGroups))
      for (const s of g) {
        for (const b of s.buffIds ?? []) add(b);
        add(s.twoPiece?.buffId);
        add(s.fourPiece?.buffId);
      }
    for (const a of equipment.artifacts) for (const b of a.buffIds) add(b);
    const missing = [...refs].filter((r) => !buffsFile.buffs[r]);
    expect(missing).toEqual([]);
    expect(Object.keys(buffsFile.buffs).length).toBeGreaterThan(2000);
  });

  it('groupes spéciaux : les BuffID CSV sont ÉCLATÉS (bug vu le 05/08/2026)', () => {
    for (const [gid, rows] of Object.entries(equipment.specialGroups))
      for (const s of rows) for (const b of s.buffIds ?? []) expect(b, gid).not.toContain(',');
    // Témoin : l'option unique d'Absolute Music porte DEUX buffs sur sa ligne.
    expect(equipment.specialGroups['2025'][0].buffIds).toEqual([
      'BID_ITEM_UO_ACC_25',
      'BID_ITEM_UO_ACC_25_2',
    ]);
  });

  it('buffs : niveaux triés et typés ; l’option principale d’EE a ses 11 niveaux', () => {
    for (const [id, levels] of Object.entries(buffsFile.buffs)) {
      expect(levels.length, id).toBeGreaterThan(0);
      for (let i = 1; i < levels.length; i++)
        expect(levels[i].level, id).toBeGreaterThanOrEqual(levels[i - 1].level);
      for (const l of levels) expect(l.type, id).toBeTruthy();
    }
    // Résolution « niveau enchant + 1 » (spec § 17.5) : un niveau de buff par
    // cran d'enchant de l'EE, +0 compris (11 pour +0..+10 au 2026-08).
    const eeEnchant = equipment.enchant
      .filter((e) => e.subType === 'ITS_EQUIP_EXCLUSIVE')
      .map((e) => e.level);
    expect(eeEnchant.length).toBeGreaterThan(0);
    const levels = Math.max(...eeEnchant) + 1;
    expect(buffsFile.buffs['BID_CEQUIP_MAIN_DMG_FIRE'].map((l) => l.level)).toEqual(
      Array.from({ length: levels }, (_, i) => i + 1),
    );
  });

  it('buffs : l’affinité (Trust) sort les plats vérifiés au binaire (27/07/2026)', () => {
    // 15 paliers le 27/07/2026 : le nombre est celui du jeu.
    expect(buffsFile.trust.length).toBeGreaterThan(0);
    // Le MAPPING stat / type d'application est la règle ; les plats du
    // palier 1 (60 ATK, 40 DEF, 300 PV le 27/07/2026) sont ceux du jeu.
    for (const [id, stat] of [
      ['trust_level_ATK_1', 'ST_ATK'],
      ['trust_level_DEF_1', 'ST_DEF'],
      ['trust_level_HP_1', 'ST_HP'],
    ] as const) {
      const l = buffsFile.buffs[id][0];
      expect({ stat: l.stat, applyingType: l.applyingType }, id).toEqual({
        stat,
        applyingType: 'OAT_ADD',
      });
      expect(l.value, id).toBeGreaterThan(0);
    }
  });

  it('config : le GARDE-FOU des constantes du moteur tient (spec § 7 du mapping)', () => {
    const config = (configData as { config: DamageConfigData }).config;
    // Une divergence ici après un patch = constante du moteur à REVOIR
    // (types.ts + spec § 17.6), jamais une valeur à deviner.
    expect(config.MISSED_DAMAGE_RATE).toBe(MISSED_DAMAGE_RATE_PERMILLE);
    expect(config.PUNISH_DMG_REDUCE_VALUE).toBe(PUNISH_DMG_REDUCE_VALUE_PERMILLE);
    // Mécanisme PvP § 17.6 (extrait du binaire 1.4.9).
    expect(config.PVP_ATK_PENALTY_START_TURN).toBe(10);
    expect(config.PVP_ATK_PENALTY_LOOP_TURN).toBe(5);
    expect(config.PVP_ATK_PENALTY_DMG_RATE).toBe(100);
    expect(config.PVP_ATK_PENALTY_DMG_ADD_RATE).toBe(30);
    expect(config.PVP_HEAL_PENALTY_REDUCE_RATE).toBe(500);
    expect(config.PVP_HEAL_PENALTY_REDUCE_ADD_RATE).toBe(250);
    // Pas une constante du moteur mais un plafond que le calculateur écrit en
    // dur (src/lib/damage/scenario.ts, `clamp(st.lv ?? 120, 1, 120)`) : un
    // patch qui relève le cap doit casser ICI, et l'on corrige le clamp.
    expect(config.MAX_CHARACTER_LEVEL).toBe(120);
    expect([
      config.CHECK_AVOID_VALUE_1,
      config.CHECK_AVOID_VALUE_2,
      config.CHECK_AVOID_VALUE_3,
      config.CHECK_AVOID_VALUE_4,
    ]).toEqual([1000, 1, 100, 1]);
    // Overgrade du main boss de guild raid (spec § 12.13, statAt) :
    // [hp, atk, def] en ‰/grade + borne de l'échelle de stages.
    expect(config.GUILD_RAID_AFTER_10_BOSS_STAT).toEqual([
      GUILD_RAID_OVERGRADE_RATES.hp,
      GUILD_RAID_OVERGRADE_RATES.atk,
      GUILD_RAID_OVERGRADE_RATES.def,
    ]);
    expect(config.GUILD_RAID_MAIN_BOSS_MAX_GRADE).toBe(GUILD_RAID_MAIN_BOSS_MAX_GRADE);
  });

  it('monad : les nœuds ciblés portent un perso du roster et un effet', () => {
    const bad: string[] = [];
    for (const m of growth.monad) {
      if (!m.effect.optionType) bad.push(`${m.id} : sans effet`);
      if (m.characterId && !characters[m.characterId])
        bad.push(`${m.id} : perso ${m.characterId} hors roster`);
    }
    expect(bad).toEqual([]);
  });
});

describe('damage/buffs.json — groupes de buffs', () => {
  it('chaque BT_GROUP* a son groupe, chaque enfant sa ligne, et aucun groupe orphelin', () => {
    const cited = new Set(
      Object.values(buffsFile.buffs)
        .flat()
        .filter((b) => b.type === 'BT_GROUP' || b.type === 'BT_GROUP_CASTER_TOOLTIP_CHECK')
        .map((b) => String(b.value)),
    );
    expect(cited.size).toBeGreaterThan(100);
    expect(Object.keys(buffsFile.groups).sort()).toEqual([...cited].sort());
    const known = new Set([...Object.keys(buffsFile.buffs), ...buffsFile.unresolved]);
    for (const [id, g] of Object.entries(buffsFile.groups)) {
      expect(g.buffIds.length, id).toBeGreaterThan(0);
      expect(
        g.buffIds.filter((b) => !known.has(b)),
        id,
      ).toEqual([]);
      if (g.rates) expect(g.rates.length, id).toBe(g.buffIds.length);
    }
  });

  it('World Boss Venion : CRIT DMG par Striker, ATK par Mage', () => {
    expect(buffsFile.groups['51']).toEqual({ buffIds: ['4086014_5_1_1'] });
    expect(buffsFile.buffs['4086014_5_1_1'][0]).toMatchObject({
      targetType: 'ENEMY_TEAM',
      stat: 'ST_CRITICAL_DMG_RATE',
      value: 5000,
    });
    expect(buffsFile.buffs['4086014_5_2_1'][0]).toMatchObject({ stat: 'ST_ATK', value: 1250 });
  });
});

describe('damage/targets.json — cibles de preset (monstres des rencontres vivantes)', () => {
  it('versionné, et la garde de sortie tient (monstres des presets, jamais le templet brut)', () => {
    expect((targetsData as { resVersion: string }).resVersion).toMatch(/^\d+\.\d+/);
    const n = Object.keys(targetsFile.targets).length;
    // Boss ET renforts depuis le 06/08/2026 (vagues du picker story) — 2443
    // monstres intégrés en 1.10.805.
    expect(n).toBeGreaterThanOrEqual(1500);
    // 4492 lignes au templet 1.10.804 : un compte qui s'en approche signale que
    // le filtre « monstres d'encounters.json » a sauté.
    expect(n).toBeLessThan(3500);
  });

  it('chaque cible a une identité, les stats de combat de base et un kit résolu', () => {
    const bad: string[] = [];
    for (const [id, t] of Object.entries(targetsFile.targets)) {
      if (!t.element || !t.class || !t.race) bad.push(`${id} : identité`);
      for (const stat of ['HP', 'Atk'])
        if (!t.baseStats[stat]) bad.push(`${id} : baseStats.${stat} absent`);
      for (const { slot, id: sid } of t.skills)
        if (!targetsFile.skills[sid]) bad.push(`${id} slot ${slot} → ${sid} absent`);
    }
    expect(bad).toEqual([]);
  });

  it('les skills de monstre sont des niveaux SANS hits (le rapport ne calcule jamais la cible)', () => {
    for (const s of Object.values(targetsFile.skills)) {
      expect('hits' in s, s.id).toBe(false);
      for (let i = 1; i < s.levels.length; i++)
        expect(s.levels[i].level, s.id).toBeGreaterThanOrEqual(s.levels[i - 1].level);
    }
  });

  it('aucun skill de cible vide : ceux de perso se lisent dans les tables de perso', () => {
    // Audit du 27/12 (DG-1) : 101 skills vides, dont le passif défensif d'Eliza.
    const empty = Object.values(targetsFile.skills).filter((s) => !s.type || !s.levels.length);
    expect(empty.map((s) => s.id)).toEqual([]);
    // Un monstre joue un skill de perso au niveau 1.
    expect(targetsFile.skills['6'].levels.map((l) => l.level)).toEqual([1]);
  });

  it('les immunités sont massivement présentes (colonne vivante, pas un champ mort)', () => {
    const withImmune = Object.values(targetsFile.targets).filter((t) => t.buffImmune?.length);
    expect(withImmune.length).toBeGreaterThan(500);
    for (const t of withImmune) for (const b of t.buffImmune ?? []) expect(b, t.id).toMatch(/^BT_/);
  });

  it('témoin Vera (400101) : stats plates du templet, immunités, break', () => {
    const vera = targetsFile.targets['400101'];
    expect(vera).toBeDefined();
    expect(vera.element).toBe('CET_DARK');
    // Boss à stats PLATES (min = max) : l'interpolation de niveau est neutre.
    // (Les valeurs — 91 080 PV, 1500 ‰ de crit DMG au 03/08/2026 — sont
    // l'équilibrage du jeu, pas le contrat de l'extraction.)
    for (const stat of ['HP', 'CriticalDMGRate'] as const) {
      expect(vera.baseStats[stat]?.min, stat).toBeGreaterThan(0);
      expect(vera.baseStats[stat]?.max, stat).toBe(vera.baseStats[stat]?.min);
    }
    expect(vera.buffImmune).toContain('BT_STUN');
    // Le break vit dans RageTemplet même sans enrage (trigger NONE).
    expect(vera.rage?.breakBuffIds).toEqual(['BID_BREAK_1', 'BID_BREAK_2', 'BID_BREAK_3']);
  });

  it('témoin enrage (401201) : déclencheur HP_RATE en ‰ avec durée', () => {
    const rage = targetsFile.targets['401201']?.rage;
    expect(rage?.trigger).toBe('HP_RATE');
    // Un seuil en ‰ de PV (500 = 50 % au 03/08/2026) et une durée en tours.
    expect(rage?.steps.length).toBeGreaterThan(0);
    for (const st of rage?.steps ?? []) {
      expect(st.value).toBeGreaterThan(0);
      expect(st.value).toBeLessThan(1000);
      expect(st.duration).toBeGreaterThan(0);
    }
  });

  it('les buffs de break universels sont dans la fermeture avec leur effet vérifié', () => {
    // BID_BREAK_1 : −200 ‰ de DMG_REDUCE pendant le break — une cible break
    // prend plus de dégâts ; c'est l'entrée du conditionnel « vs break ».
    const b1 = buffsFile.buffs['BID_BREAK_1'][0];
    expect(b1.type).toBe('BT_DMG_REDUCE');
    expect(b1.applyingType).toBe('OAT_RATE');
    expect(b1.value).toBeLessThan(0); // −200 ‰ au 03/08/2026 : le SIGNE est la règle
    expect(b1.createType).toBe('ON_BREAK');
    expect(buffsFile.buffs['BID_BREAK_2'][0].stat).toBe('ST_AVOID');
    expect(buffsFile.buffs['BID_BREAK_3'][0].stat).toBe('ST_BUFF_RESIST');
  });

  it('les PASSIFS de monstre sont TOUS mono-niveau (hypothèse de passives.ts)', () => {
    // La lib applique le niveau UNIQUE d'un passif (650/650 en 1.4.9) : un
    // patch qui introduit un passif multi-niveaux doit CASSER ce test — il
    // faudra alors prouver au binaire quel niveau s'applique.
    const multi = Object.values(targetsFile.skills).filter(
      (s) => s.subType === 'PASSIVE' && s.levels.length !== 1,
    );
    expect(multi.map((s) => s.id)).toEqual([]);
  });

  it('témoin « Starving Devil » (Chimera stage 12) : le passif et ses buffs sont extraits', () => {
    // Le cas qui a motivé les passifs de boss (Sevih 05/08/2026). Attendus
    // dérivés de BuffTemplet — un patch qui les change doit se voir ICI.
    const chimera = targetsFile.targets['403400261'];
    expect(chimera?.skills.map((s) => s.id)).toContain('131113');
    const passive = targetsFile.skills['131113'];
    expect(passive.subType).toBe('PASSIVE');
    const buffIds = passive.levels[0].buffIds;
    for (const id of ['1', '2', '3', '4076007_15_1', '4076007_15_2']) {
      expect(buffIds, id).toContain(id);
      expect(buffsFile.buffs[id], id).toBeDefined();
    }
    // Équipe joueuse : crit +100 % (forcé) et crit dmg −85 %, permanents.
    expect(buffsFile.buffs['4076007_15_1'][0]).toMatchObject({
      type: 'BT_STAT',
      targetType: 'ENEMY_TEAM',
      stat: 'ST_CRITICAL_RATE',
      applyingType: 'OAT_ADD',
      value: 1000,
      createType: 'PASSIVE',
    });
    expect(buffsFile.buffs['4076007_15_2'][0]).toMatchObject({
      stat: 'ST_CRITICAL_DMG_RATE',
      value: -850,
    });
    // Boss : réductions conditionnées à l'élément de l'attaquant (§ 6).
    expect(buffsFile.buffs['1'][0]).toMatchObject({
      type: 'BT_DMG_REDUCE',
      targetType: 'ME',
      value: -150,
      conditionType: 'ATTACKER_ELEMENT_WIN',
    });
    expect(buffsFile.buffs['2'][0]).toMatchObject({
      value: 500,
      conditionType: 'ATTACKER_ELEMENT_LOSE',
    });
  });

  it('les buffs de palier (rangs guilde/singularity) sont collectés et résolus', () => {
    // `CCustomBossLevelTemplet.BuffList` → CreateBuff au changement de palier
    // (vérifié binaire 03/08/2026) — les passifs de rang sont de vrais buffs.
    expect(targetsFile.rankBuffIds.length).toBeGreaterThanOrEqual(40);
    expect(targetsFile.rankBuffIds).toContain('guild_boss_fire_1');
    for (const b of targetsFile.rankBuffIds) expect(buffsFile.buffs[b], b).toBeDefined();
  });
});
