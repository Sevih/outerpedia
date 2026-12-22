import { characterKitCards } from '@/lib/admin/character-kit';
import {
  GEAR_TARGETS,
  gearSheet,
  type GearClassVariantView,
  type GearPassiveView,
  type GearSheet,
} from '@/lib/admin/gear-sheet';
import {
  monsterEncounters,
  monsterRageLabel,
  monsterRelations,
  monsterStatContexts,
  monsterStatsSheet,
  type DungeonSources,
  type MonsterStatsSheet,
} from '@/lib/admin/monster-sheet';
import { monsterQuirkMods } from '@/lib/monster-stats';
import {
  SPRITE_ROUTE,
  monsterBossBadgeSrc,
  monsterIconSrc,
  monsterSlotSrc,
} from '@/lib/admin/monster-icon';
import { RELEASE_CURATED_PATH, type MissingRelease } from '@/lib/admin/release-check';
import { tagDef, tagLabel } from '@/lib/data/tags';
import { monsterKitCards } from '@/lib/admin/monster-kit';
import { characterDisplayName } from '@/lib/data/characters';
import { img } from '@/lib/images';
import { statAbbr } from '@/lib/stats';
import type { Monster, Skill } from '@contracts';
import { diffLabels } from '@/lib/admin/diff-labels';
import { diffTree } from '@/lib/admin/diff-tree';
import { type PinRef } from '@/lib/admin/monster-freeze';
import { type ImageIndex } from '@datagen/assets/source';
import { NO_GAME_DATA, type Report, journal } from './common';
import {
  EXTRACTOR_DEPS,
  type ExtractorDeps,
  type ExtractorOutcome,
  GENERATED_DIR,
  type ReferencedEffect,
  type SheetChip,
  assetLines,
  extractorGate,
  isSheetTarget,
} from './extraction';

// ------------------------------------------------------- fiches d'extraction ----

/** L'adresse d'un sprite brut, sur la route de quick (`GET /api/sprite/<nom>`, `SPRITE_ROUTE`). */
const spriteSrc = (name: string): string => `${SPRITE_ROUTE}/${encodeURIComponent(name)}`;

/** Un nom de sprite : un basename, sans chemin ; l'extension est ignorée. */
const SPRITE_NAME = /^[\w.-]+$/;
const SPRITE_TYPES: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

/**
 * Le fichier d'un sprite brut de `.gamedata/extracted/images`, par basename
 * (la règle de l'ancienne route de sprites du panneau admin : insensible à la casse, extension
 * tolérée) ; `null` pour un nom qui n'en est pas un ou un sprite absent.
 */
export function spriteFile(
  name: string,
  index: ImageIndex = EXTRACTOR_DEPS.spriteIndex(),
): { file: string; type: string } | null {
  if (!SPRITE_NAME.test(name)) return null;
  const file = index.get(name.toLowerCase().replace(/\.(png|webp|jpe?g)$/i, ''));
  if (!file) return null;
  const ext = file.split('.').pop()?.toLowerCase() ?? '';
  return { file, type: SPRITE_TYPES[ext] ?? 'application/octet-stream' };
}

/** Une ligne de stats extraites d'un perso : la fourchette du Lv 1 au Lv 100. */
export interface SheetStat {
  slug: string;
  abbr: string;
  value: string;
}

/** Une carte de skill telle que la fiche la montre : nom, type, description résolue, icône, chips. */
export interface SheetCard {
  id: string;
  name: string;
  type: string;
  /** Le type, et pour un `rage_enterN` le déclencheur réel (« rage_enter — à 70 % PV »). */
  typeLabel: string;
  desc?: string;
  iconSrc?: string;
  chips: SheetChip[];
}

/** Les types de monstres qui portent le badge « BOSS » (les mêmes que l'admin). */
const SLOT_FRAME_GRADE: Record<string, string> = {
  normal: 'normal',
  magic: 'magic',
  rare: 'rare',
  unique: 'unique',
};

/** Ce que l'écran a besoin de savoir d'un perso frais. */
export interface CharacterSheet {
  id: string;
  name: string;
  element: string;
  class: string;
  subClass?: string;
  race: string;
  rarity: number;
  chain?: string;
  portrait: string;
  stats: SheetStat[];
  tags: { slug: string; label: string; group?: string; detail?: string }[];
  cards: SheetCard[];
  effects: ReferencedEffect[];
  costumes: string[];
  /** Les persos sans date de sortie une fois celui-ci intégré : le geste est REFUSÉ tant qu'ils y sont. */
  missing: MissingRelease[];
}

/** Ce que l'écran a besoin de savoir d'un monstre : le frais, ou le committé d'un disparu. */
export interface MonsterSheet {
  id: string;
  name: string;
  nickname?: string;
  type: string;
  element: string;
  class: string;
  subClass?: string;
  race: string;
  rarity: number;
  aiType?: string;
  iconSrc: string;
  slotSrc: string;
  badgeSrc?: string;
  /** Vrai quand seul le committé le connaît : rien à intégrer. */
  committedOnly: boolean;
  stats: MonsterStatsSheet;
  encounters: ReturnType<typeof monsterEncounters>;
  relations: ReturnType<typeof monsterRelations>;
  immunities: { chips: SheetChip[]; unresolved: string[] };
  cards: SheetCard[];
  archives: {
    key: string;
    version: number;
    ref: string;
    committedAt: string;
    gameVersion?: string;
    label?: string;
    skills: number;
    /** Qui l'épingle (l'index inverse des guides) ; vide : orpheline. */
    pinnedBy: PinRef[];
  }[];
}

type SpritedPassive = GearPassiveView & { iconSrc: string };

/** Ce que l'écran a besoin de savoir d'une entité d'équipement fraîche : la fiche, ses sprites adressés. */
export interface GearSheetView extends Omit<GearSheet, 'passives' | 'classVariants' | 'pieces'> {
  iconSrc: string;
  /** Le cadre de rareté du site, derrière le sprite. */
  frame: string;
  passives: SpritedPassive[];
  classVariants?: (Omit<GearClassVariantView, 'passives'> & {
    iconSrc: string;
    passives: SpritedPassive[];
  })[];
  pieces?: { slot: string; icon: string; iconSrc: string }[];
}

/** Ce que « Intégrer » va écrire, en clair, et le message du commit. */
export interface IntegratePlan {
  files: string[];
  commit: string;
}

const integrateMessage = (target: string, name: string, key: string): string =>
  `chore(extractor): ${target} ${name} (${key}) integre`;

/** Les fichiers de `syncDerived`, dits une fois dans un plan. */
const DERIVED_PLAN = 'data/generated/damage/* et data/generated/solver/* (re-dérivés)';

const withSprite = <T extends { icon: string }>(p: T): T & { iconSrc: string } => ({
  ...p,
  iconSrc: spriteSrc(p.icon),
});

/**
 * La fiche d'une entité (`#extractor/<cible>/<clé>`) : son statut de revue et
 * son diff en arbre (celui de F20), la fiche selon la cible — le perso frais
 * (stats, tags détectés, cartes de skills aux icônes du jeu, statuts
 * référencés, costumes, et les dates de sortie qui MANQUERAIENT), le monstre
 * (stats par rencontre, rencontres, relations, immunités, skills, archives
 * figées — le committé en repli pour un monstre disparu), l'équipement par
 * famille depuis le FRAIS —, le PLAN de son intégration, les liens croisés,
 * et `was`, la signature que le geste renverra. Sans tables du jeu, rien ne se
 * lit et la réponse le dit.
 */
export async function extractorEntity(
  target: string,
  key: string,
  deps: ExtractorDeps = EXTRACTOR_DEPS,
) {
  const t = (await deps.targets()).find((x) => x.id === target);
  if (!t) return { error: `cible inconnue : ${target}`, status: 404 } as const;
  if (!isSheetTarget(target))
    return { error: `pas de fiche pour la cible ${target}`, status: 404 } as const;
  const base = { target, label: t.label, file: t.file, key };
  if (!deps.tables()) return { ...base, tables: false as const, reason: NO_GAME_DATA, was: '' };

  const review = await deps.entityReview(target, key);
  const labels = diffLabels(review.fields, await deps.resolvers(target));
  const common = {
    ...base,
    tables: true as const,
    /** Le statut de revue de l'entité : added, changed, removed, same. */
    review: review.status,
    fields: review.fields.length,
    diff: diffTree(review.fields, labels),
    was: deps.signature(t),
  };

  if (target === 'character') {
    const bundle = await deps.characterBundle(key);
    if (!bundle) return { ...common, character: null, plan: null, links: {} };
    const c = bundle.char;
    const skills = Object.values(bundle.skills) as Skill[];
    const cards: SheetCard[] = characterKitCards(bundle, spriteSrc).map((card) => ({
      id: card.id,
      name: card.name,
      type: card.type,
      typeLabel: card.type,
      ...(card.desc ? { desc: card.desc } : {}),
      ...(card.iconSrc ? { iconSrc: card.iconSrc } : {}),
      chips: card.chips,
    }));
    const character: CharacterSheet = {
      id: c.id,
      name: characterDisplayName(c),
      element: c.element,
      class: c.class,
      ...(c.subClass ? { subClass: c.subClass } : {}),
      race: c.race,
      rarity: c.rarity,
      ...(c.chainType ? { chain: c.chainType } : {}),
      portrait: spriteSrc(`CT_${c.id}`),
      stats: Object.entries(c.stats).map(([slug, r]) => ({
        slug,
        abbr: statAbbr(slug),
        value: r.min === r.max ? String(r.max) : `${r.min} – ${r.max}`,
      })),
      tags: (c.tags ?? []).map((slug) => {
        const group = tagDef(slug)?.group;
        return {
          slug,
          label: tagLabel(slug, 'en'),
          ...(group ? { group } : {}),
          ...(slug === 'ignore-defense' && c.ignoreDefense
            ? { detail: c.ignoreDefense.join(' + ') }
            : {}),
        };
      }),
      cards,
      effects: await deps.referencedEffects(skills),
      costumes: (c.costumes ?? []).map((x) => x.name.en),
      missing: await deps.missingReleases(c),
    };
    const plan: IntegratePlan = {
      files: [
        'characters.json',
        'skills.json',
        'characters-slug-to-id.json',
        'character-release.json',
        DERIVED_PLAN,
        'les images du perso et de ses skills, stagées',
      ],
      commit: integrateMessage('character', character.name, key),
    };
    return {
      ...common,
      character,
      plan,
      links: { sheet: `character/${key}` },
    };
  }

  if (target === 'monster') {
    const bundle = await deps.monsterBundle(key);
    const committedM = deps.committed(t)[key] as Monster | undefined;
    const m = bundle?.monster ?? committedM;
    if (!m) return { ...common, monster: null, plan: null, links: {} };
    // Les skills : le frais par-dessus le committé — ceux d'un disparu n'existent que là.
    const catalog: Record<string, Skill | undefined> = {
      ...deps.committedMonsterSkills(),
      ...((bundle?.skills ?? {}) as Record<string, Skill>),
    };
    const enc = await deps.encounters();
    const src: DungeonSources = {
      dungeons: enc.dungeons,
      modes: enc.modes,
      fallback: deps.committedDungeons(),
    };
    const contexts = monsterStatContexts(m, src);
    const optionLabels = await deps.rankOptionLabels(contexts.flatMap((x) => x.options ?? []));
    const allFresh = (await deps.fresh('monster')) as Record<string, Monster>;
    const pinners = deps.pinners();
    // Les cartes sous les RÈGLES SEULES (aucune curation) : la fiche montre ce
    // que le jeu dit ; le câblage des chips est l'onglet Monstres.
    const { cards, chips } = monsterKitCards(m, catalog, {
      chipOwner: {},
      chipHide: {},
      chipAdd: {},
    });
    const chipOf = (buff: string): SheetChip => {
      const c = chips.find((x) => x.buff === buff);
      return {
        ref: buff,
        name: c?.name ?? buff,
        ...(c?.icon ? { icon: c.icon } : {}),
        isDebuff: c?.isDebuff ?? false,
      };
    };
    const monster: MonsterSheet = {
      id: m.id,
      name: m.name.en || '(sans nom)',
      ...(m.nickname?.en ? { nickname: m.nickname.en } : {}),
      type: m.type,
      element: m.element,
      class: m.class,
      ...(m.subClass ? { subClass: m.subClass } : {}),
      race: m.race,
      rarity: m.rarity,
      ...(m.aiType ? { aiType: m.aiType } : {}),
      iconSrc: monsterIconSrc(m.icon, SPRITE_ROUTE),
      slotSrc: monsterSlotSrc(m.type, SPRITE_ROUTE),
      ...(monsterBossBadgeSrc(m.type, SPRITE_ROUTE)
        ? { badgeSrc: monsterBossBadgeSrc(m.type, SPRITE_ROUTE) }
        : {}),
      committedOnly: !bundle,
      stats: monsterStatsSheet(
        m.stats,
        contexts,
        deps.statScales(),
        monsterQuirkMods(m.type, enc.bossQuirkMods),
        optionLabels,
        m.statPremium,
      ),
      encounters: monsterEncounters(m, src),
      relations: monsterRelations(m, allFresh),
      immunities: await deps.immunities(m),
      cards: cards.map((card) => {
        const rage = monsterRageLabel(m, card.type);
        return {
          id: card.id,
          name: card.name || '(sans nom)',
          type: card.type,
          typeLabel: rage ? `${card.type} — ${rage}` : card.type,
          ...(card.desc ? { desc: card.desc } : {}),
          ...(card.icon ? { iconSrc: spriteSrc(card.icon) } : {}),
          chips: card.chips.map(chipOf),
        };
      }),
      archives: (await deps.archives(key)).map((a) => ({
        key: `${a.id}@${a.version}`,
        version: a.version,
        ref: a.ref,
        committedAt: a.committedAt,
        ...(a.gameVersion ? { gameVersion: a.gameVersion } : {}),
        ...(a.label ? { label: a.label } : {}),
        skills: Object.keys(a.skills).length,
        pinnedBy: pinners.get(`${a.id}@${a.version}`) ?? [],
      })),
    };
    const plan: IntegratePlan | null = bundle
      ? {
          files: [
            'monsters.json',
            'monster-skills.json',
            ...(m.spawns?.length ? ['encounters.json (ses donjons)'] : []),
            DERIVED_PLAN,
          ],
          commit: integrateMessage('monster', monster.name, key),
        }
      : null;
    return { ...common, monster, plan, links: { chips: `monsters/${key}` } };
  }

  // L'équipement : la famille, l'EE ou le set, lu du build frais entier.
  const sheet = gearSheet(await deps.equipment(), target, key);
  if (!sheet) return { ...common, gear: null, plan: null, links: {} };
  const { passives, classVariants, pieces, ...rest } = sheet;
  const gear: GearSheetView = {
    ...rest,
    iconSrc: spriteSrc(sheet.icon),
    frame: img.slotFrame(SLOT_FRAME_GRADE[sheet.grade] ?? 'normal'),
    passives: passives.map(withSprite),
    ...(classVariants
      ? {
          classVariants: classVariants.map((v) => ({
            ...withSprite(v),
            passives: v.passives.map(withSprite),
          })),
        }
      : {}),
    ...(pieces ? { pieces: pieces.map(withSprite) } : {}),
  };
  const { kind, familyKey } = GEAR_TARGETS[target];
  const plan: IntegratePlan = {
    files: [
      `equipment/${kind === 'accessory' ? 'accessory' : kind === 'set' ? 'sets' : kind}.json${familyKey ? ' (toute la famille)' : ''}`,
      ...(familyKey ? ['equipment/families.json'] : []),
      ...(kind === 'set'
        ? ['equipment/helmet.json, armor.json, gloves.json, shoes.json (ses pièces)']
        : []),
      'equipment/pools.json, passives.json, breakLimits.json (les records référencés)',
      'les icônes de la famille et de ses passifs, stagées',
    ],
    commit: integrateMessage(target, sheet.name.en, sheet.id),
  };
  return {
    ...common,
    gear,
    plan,
    links: sheet.characterId ? { sheet: `character/${sheet.characterId}/ee` } : {},
  };
}

/** Ce que rend « Intégrer » : l'issue, le bilan d'images, les dates manquantes d'un refus. */
export interface IntegrateOutcome extends ExtractorOutcome {
  missing?: MissingRelease[];
}

/** Les fichiers d'un rapport, sous `data/generated/`, plus ceux que `syncDerived` a réécrits. */
const integratedPaths = (files: string[], deps: ExtractorDeps, derived: boolean): string[] => [
  ...new Set([
    ...files.map((f) => `${GENERATED_DIR}/${f}`),
    ...(derived ? deps.derivedFiles() : []),
  ]),
];

/**
 * « Intégrer » (ou « Ré-intégrer ») UNE entité, puis UN commit : le perso
 * (`integrateCharacter` — entité, skills, slugs, dates de sortie, images,
 * `syncDerived`), le monstre (`integrateMonster` — entité, skills, donjons,
 * `syncDerived`), l'équipement (`integrateEquipment` — la famille entière,
 * `families.json`, ou le set et ses pièces, les records référencés, les icônes). Même porte que les
 * gestes de F20 : tables du jeu, signature `was`. Un perso dont la date de
 * sortie manque est REFUSÉ avant d'écrire, avec la clé à ajouter au curé —
 * la garde de `releasesFor`, rendue sans exception. Les fichiers de
 * `syncDerived` (`data/generated/damage`, `solver`) partent dans le même
 * commit ; `data/extracted/solver` n'est pas suivi par git.
 */
export async function integrateEntity(
  target: string,
  key: unknown,
  was: unknown,
  deps: ExtractorDeps = EXTRACTOR_DEPS,
  report?: Report,
): Promise<IntegrateOutcome> {
  const id = typeof key === 'string' ? key.trim() : '';
  if (!id) return { ok: false, log: ['Aucune entité.'] };
  if (!isSheetTarget(target)) return { ok: false, log: [`pas de fiche pour la cible ${target}`] };
  const gate = await extractorGate(target, was, deps);
  if ('refused' in gate) return gate.refused;
  const j = journal(report);

  if (target === 'character') {
    const bundle = await deps.characterBundle(id);
    if (!bundle) return { ok: false, log: [`perso ${id} absent de l’extraction fraîche`] };
    const name = characterDisplayName(bundle.char);
    const missing = await deps.missingReleases(bundle.char);
    if (missing.length)
      return {
        ok: false,
        missing,
        log: [
          `Rien n’est écrit — ${missing.length > 1 ? `${missing.length} persos n’ont` : `${missing[0].label || missing[0].id} (${missing[0].id}) n’a`} de date de sortie d’aucune source : ajouter ${missing.map((m) => `« ${m.id} »`).join(', ')} à ${RELEASE_CURATED_PATH} (à la main, « id » : « AAAA-MM-JJ »), puis relire la fiche.`,
        ],
      };
    j.doing(
      `${name} (${id}) : intégration dans ${GENERATED_DIR} (entité, skills, slugs, dates de sortie), images, re-dérivation damage et solver`,
    );
    const r = await deps.integrateCharacter(id);
    j.done(`${name} (${id}) : intégré — ${r.files.join(', ')} ; damage et solver re-dérivés.`);
    for (const l of assetLines(r.assets)) j.done(l);
    const commit = deps.commitPaths(
      integratedPaths(r.files, deps, true),
      integrateMessage('character', name, id),
      report,
    );
    return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: r.assets };
  }

  if (target === 'monster') {
    const bundle = await deps.monsterBundle(id);
    if (!bundle) return { ok: false, log: [`monstre ${id} absent de l’extraction fraîche`] };
    const name = bundle.monster.name.en || id;
    j.doing(
      `${name} (${id}) : intégration dans ${GENERATED_DIR} (entité, skills, donjons), re-dérivation damage et solver`,
    );
    const r = await deps.integrateMonster(id);
    j.done(`${name} (${id}) : intégré — ${r.files.join(', ')} ; damage et solver re-dérivés.`);
    const commit = deps.commitPaths(
      integratedPaths(r.files, deps, true),
      integrateMessage('monster', name, id),
      report,
    );
    return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: null };
  }

  const sheet = gearSheet(await deps.equipment(), target, id);
  if (!sheet) return { ok: false, log: [`${target} ${id} absent de l’extraction fraîche`] };
  const name = sheet.name.en || sheet.id;
  const { kind } = GEAR_TARGETS[target];
  j.doing(
    `${name} (${sheet.id}) : intégration dans ${GENERATED_DIR}/equipment (${sheet.kind === 'family' ? 'la famille entière, families.json' : sheet.kind === 'set' ? 'le set et ses pièces' : sheet.kind}, les records référencés), icônes`,
  );
  const r = await deps.integrateEquipment(kind, sheet.id);
  j.done(`${name} (${sheet.id}) : intégré — ${r.files.join(', ')}.`);
  for (const l of assetLines(r.assets)) j.done(l);
  const commit = deps.commitPaths(
    integratedPaths(r.files, deps, false),
    integrateMessage(target, name, sheet.id),
    report,
  );
  return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: r.assets };
}

/** Le PLAN d'« Intégrer un mode » : les monstres qui seraient écrits. */
export interface ModePlan {
  mode: string;
  label: string;
  /** Les spawnés du mode, puis leurs adds, par id. */
  ids: { id: string; name: string; add: boolean }[];
  count: number;
  commit: string;
  was: string;
}

const modeMessage = (mode: string, n: number): string =>
  `chore(extractor): mode ${mode} — ${n} monstre${n > 1 ? 's' : ''} integre${n > 1 ? 's' : ''}`;

/** Les ids qu'`integrateMonsterMode` écrirait : les spawnés du mode et leurs adds (sa règle, rejouée). */
async function modeIds(
  mode: string,
  deps: ExtractorDeps,
): Promise<{ label: string; ids: ModePlan['ids'] }> {
  const fresh = (await deps.fresh('monster')) as Record<string, Monster>;
  const enc = await deps.encounters();
  const spawned = new Set<string>();
  for (const m of Object.values(fresh))
    if ((m.spawns ?? []).some((s) => enc.dungeons[s.dungeon]?.mode === mode)) spawned.add(m.id);
  const adds = new Set<string>();
  if (spawned.size)
    for (const m of Object.values(fresh)) {
      if (spawned.has(m.id)) continue;
      const anchors = [...(m.summonedBy ?? []), ...(m.linkedTo ?? [])];
      if (anchors.some((a) => spawned.has(a))) adds.add(m.id);
    }
  const name = (id: string): string => fresh[id]?.name.en || '(sans nom)';
  const ids = [...spawned, ...adds].sort().map((id) => ({ id, name: name(id), add: adds.has(id) }));
  return { label: enc.modes[mode]?.en ?? mode, ids };
}

/**
 * Le plan d'« Intégrer un mode » (`GET /api/extractor/mode?mode=`) : les ids
 * qui seraient écrits et leur nombre, AVANT le geste ; `was`, la signature de
 * la cible monster, que le geste renverra.
 */
export async function planMode(mode: unknown, deps: ExtractorDeps = EXTRACTOR_DEPS) {
  const slug = typeof mode === 'string' ? mode.trim() : '';
  if (!slug) return { error: 'mode manquant', status: 400 } as const;
  const target = (await deps.targets()).find((t) => t.id === 'monster');
  if (!target) return { error: 'cible inconnue : monster', status: 404 } as const;
  if (!deps.tables()) return { error: NO_GAME_DATA, status: 409 } as const;
  const { label, ids } = await modeIds(slug, deps);
  const plan: ModePlan = {
    mode: slug,
    label,
    ids,
    count: ids.length,
    commit: modeMessage(slug, ids.length),
    was: deps.signature(target),
  };
  return plan;
}

/**
 * « Intégrer un mode » (`integrateMonsterMode` : tous les spawnés du mode et
 * leurs adds — entités, skills, donjons —, `syncDerived`), puis UN commit.
 * Même porte : tables, signature. Un mode sans monstre est refusé avant
 * d'écrire.
 */
export async function integrateMode(
  mode: unknown,
  was: unknown,
  deps: ExtractorDeps = EXTRACTOR_DEPS,
  report?: Report,
): Promise<ExtractorOutcome & { ids?: string[] }> {
  const slug = typeof mode === 'string' ? mode.trim() : '';
  if (!slug) return { ok: false, log: ['Aucun mode.'] };
  const gate = await extractorGate('monster', was, deps);
  if ('refused' in gate) return gate.refused;
  const { label, ids } = await modeIds(slug, deps);
  if (!ids.length)
    return {
      ok: false,
      log: [`Rien n’est écrit — aucun monstre ne spawne dans le mode « ${slug} ».`],
    };
  const j = journal(report);
  j.doing(
    `mode ${label} : intégration de ${ids.length} monstre${ids.length > 1 ? 's' : ''} dans ${GENERATED_DIR} (entités, skills, donjons), re-dérivation damage et solver`,
  );
  const r = await deps.integrateMode(slug);
  j.done(
    `mode ${label} : ${r.ids.length} monstre${r.ids.length > 1 ? 's' : ''} intégré${r.ids.length > 1 ? 's' : ''} — ${r.files.join(', ')} ; damage et solver re-dérivés.`,
  );
  const commit = deps.commitPaths(
    integratedPaths(r.files, deps, true),
    modeMessage(slug, r.ids.length),
    report,
  );
  return { ok: commit.ok, log: [...j.lines, ...commit.log], assets: null, ids: r.ids };
}
