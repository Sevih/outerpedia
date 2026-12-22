/**
 * ENCOUNTERS, monstres sans spawn : invocations (heuristique texte, cf. en-tête
 * d'`encounters.ts`) puis liens de kit.
 */
import { loadTable, splitCsv } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import type { MonsterEncounters } from './encounters';

/** Complète `monsters` sur place : `summonedBy` et `linkedTo`. */
export function linkMonsters(
  monsters: Record<string, MonsterEncounters>,
  tchar: ReturnType<typeof loadTextIndex>,
  tskill: ReturnType<typeof loadTextIndex>,
): void {
  // Propriétaires de chaque skill monstre (un skill peut être partagé).
  const ownersBySkill = new Map<string, string[]>();
  const monsterRows = loadTable('MonsterTemplet');
  for (const r of monsterRows) {
    for (let i = 1; i <= 23; i++) {
      const sid = r[`Skill_${i}`];
      if (!sid) continue;
      const list = ownersBySkill.get(sid);
      if (list) list.push(r.ID);
      else ownersBySkill.set(sid, [r.ID]);
    }
  }

  // Skills d'invocation : desc EN contenant « summon ».
  const summonSkills: Array<{ desc: string; owners: string[] }> = [];
  for (const s of loadTable('MonsterSkillTemplet')) {
    const key = splitCsv(s.DescID ?? '')[0];
    if (!key) continue;
    const en = resolveText(tskill, key).en.toLowerCase();
    if (!/\bsummons?\b/.test(en)) continue;
    const owners = ownersBySkill.get(s.ID);
    if (owners?.length) summonSkills.push({ desc: en, owners });
  }

  // Monstres jamais spawnés → rattachés par nom aux skills d'invocation.
  for (const r of monsterRows) {
    if (monsters[r.ID]) continue;
    const name = resolveText(tchar, r.NameID).en.toLowerCase().trim();
    if (name.length < 4) continue;
    const words = name.split(/\s+/);
    // Nom complet, puis sans le premier mot (« Deformed Inferior Core » →
    // « inferior core ») — jamais en dessous de 6 caractères (faux positifs).
    const variants = [name, words.length > 1 ? words.slice(1).join(' ') : ''].filter(
      (v) => v.length >= 6 || v === name,
    );
    const by = new Set<string>();
    for (const sk of summonSkills) {
      if (variants.some((v) => v && sk.desc.includes(v))) {
        for (const o of sk.owners) if (o !== r.ID) by.add(o);
      }
    }
    if (by.size && by.size <= 12) {
      monsters[r.ID] = { spawns: [], summonedBy: [...by].sort() };
    }
  }

  // --- liens de kit STRUCTURELS (tooltips → id de monstre) ------------------------

  // Les skills des adds/variantes portent dans `BuffToolTip` des réfs dont l'id
  // est un ID DE MONSTRE (entrées « marqueur » vides de BuffToolTipTemplet,
  // directes ou via ToolTipGroupTemplet) — elles pointent le boss CANONIQUE de
  // la rencontre (ex. Primordial Sentinel → Ragnakeus). C'est le seul lien
  // structurel entre monstres dans les tables (vérifié : pas de BT_SUMMON) —
  // on s'en sert pour localiser les monstres sans spawn, dans les deux sens.
  const monsterIds = new Set(monsterRows.map((r) => r.ID));
  const groupMembers = new Map(
    loadTable('ToolTipGroupTemplet').map((g) => [g.ID, splitCsv(g.ToolTipMember ?? '')]),
  );
  const pairs = new Set<string>();
  for (const lv of loadTable('MonsterSkillLevelTemplet')) {
    const referenced = new Set<string>();
    for (const t of splitCsv(lv.BuffToolTip ?? '')) {
      if (monsterIds.has(t)) referenced.add(t);
      for (const m of groupMembers.get(t) ?? []) if (monsterIds.has(m)) referenced.add(m);
    }
    if (!referenced.size) continue;
    for (const o of ownersBySkill.get(lv.SkillID) ?? []) {
      for (const target of referenced) if (o !== target) pairs.add(`${o}|${target}`);
    }
  }
  const partnersOf = new Map<string, Set<string>>();
  for (const p of pairs) {
    const [a, b] = p.split('|');
    (partnersOf.get(a) ?? partnersOf.set(a, new Set()).get(a)!).add(b);
    (partnersOf.get(b) ?? partnersOf.set(b, new Set()).get(b)!).add(a);
  }
  for (const [id, partners] of partnersOf) {
    if (monsters[id]?.spawns.length) continue;
    const located = [...partners].filter((p) => monsters[p]?.spawns.length).sort();
    if (!located.length) continue;
    const entry = (monsters[id] ??= { spawns: [] });
    entry.linkedTo = located;
  }
}
