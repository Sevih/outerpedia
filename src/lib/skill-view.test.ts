import { describe, expect, it } from 'vitest';
import { emptyDict } from '@datagen/lib/lang';
import type { Skill } from '@contracts';
import { getGlossaries } from '@/lib/data/glossaries';
import { getSkills } from '@/lib/data/skills';
import {
  buildBurstViews,
  buildChainView,
  buildStatusMap,
  buildTeamKitView,
  cardEffects,
  dedupSkills,
  eeKitEffects,
  immunityChipEffects,
  mainSkills,
  monsterChipMeta,
  monsterSkillViews,
  toClientEffects,
} from '@/lib/skill-view';
import { getCharacter } from '@/lib/data/characters';
import { getSkillSourceTiers } from '@/lib/data/char-progression';

/**
 * Verrous du module de vue « kit de skills » — 741 lignes de règles fines
 * (câblage, transcendance, chips) chacune justifiée par un cas réel en
 * commentaire mais aucune verrouillée jusqu'ici. On teste les règles DÉTERMINISTES
 * en synthétique et on ANCRE les cas positifs sur le glossaire committé (une clé
 * tooltip réelle) — la suite tourne donc sans `.gamedata`.
 */
const G = getGlossaries();
const SKILLS = getSkills();
// Deux tooltips du glossaire committé : n'importe lequel produit une chip (la
// résolution ne teste que l'appartenance à l'index). Calculés, pas codés en dur.
const REAL_TOOLTIP = Object.keys(G.effectByTooltip)[0];
const REAL_TOOLTIP2 = Object.keys(G.effectByTooltip)[1];

type Effect = NonNullable<Skill['effects']>[number];
const NAME = { ...emptyDict(), en: 'x' };

function eff(partial: Partial<Effect>): Effect {
  return { family: 'stat', category: 'buff', type: 'BT_STAT', target: 'me', ...partial } as Effect;
}
function skill(partial: Partial<Skill> & { id: string }): Skill {
  return {
    name: NAME,
    type: 'first',
    subType: 'active',
    offensive: true,
    maxLevel: 1,
    levels: [{ level: 1 }],
    ...partial,
  } as Skill;
}
/** Ids des chips produites (tooltip ou label) — comparaison stable. */
const chipRefs = (s: Skill) => (toClientEffects(s) ?? []).map((c) => c.tooltip ?? c.label);

describe('dedupSkills', () => {
  it('garde la 1re occurrence de chaque id, dans l’ordre', () => {
    const out = dedupSkills([skill({ id: 'a' }), skill({ id: 'b' }), skill({ id: 'a' })]);
    expect(out.map((s) => s.id)).toEqual(['a', 'b']);
  });
});

describe('mainSkills', () => {
  it('rend first/second/ultimate dans l’ordre, en gardant la variante la plus complète', () => {
    const skills = [
      skill({ id: 'f1', type: 'first', levels: [{ level: 1 }] }),
      skill({ id: 'f2', type: 'first', levels: [{ level: 1 }, { level: 2 }] }),
      skill({ id: 's', type: 'second' }),
      skill({ id: 'u', type: 'ultimate' }),
    ];
    const out = mainSkills(skills);
    expect(out.map((s) => s.id)).toEqual(['f2', 's', 'u']);
  });

  it('filtre les types absents (pas de trou dans la liste)', () => {
    const out = mainSkills([skill({ id: 'f', type: 'first' })]);
    expect(out.map((s) => s.type)).toEqual(['first']);
  });
});

describe('toClientEffects — règles de câblage (ce qui n’est PAS une chip)', () => {
  it('exclut les enfants de groupe aléatoire (`choice`)', () => {
    const s = skill({ id: 'x', effects: [eff({ tooltip: REAL_TOOLTIP, choice: true })] });
    expect(chipRefs(s)).toEqual([]);
  });

  it('exclut les buffs arbitrés non-chips (Ais/Astei/Ember)', () => {
    const s = skill({
      id: 'x',
      effects: [eff({ tooltip: REAL_TOOLTIP, buff: '2000096_chain_1_1' })],
    });
    expect(chipRefs(s)).toEqual([]);
  });

  it('exclut les BT_STAT à label seul (magnitude de stat, pas un statut nommé)', () => {
    const s = skill({
      id: 'x',
      effects: [eff({ type: 'BT_STAT', label: 'SYS_BUFF_ADDITIVE_TURN' })],
    });
    expect(chipRefs(s)).toEqual([]);
  });

  it('exclut le label de magnitude générique SYS_BUFF_DMG', () => {
    const s = skill({ id: 'x', effects: [eff({ type: 'BT_DMG_TEST', label: 'SYS_BUFF_DMG' })] });
    expect(chipRefs(s)).toEqual([]);
  });

  it('exclut les dégâts fixes (reverse heal) ciblés sur soi/allié — coût en HP', () => {
    const s = skill({ id: 'x', effects: [eff({ type: 'BT_REVERSE_HEAL', target: 'me' })] });
    expect(chipRefs(s)).toEqual([]);
  });

  it('exclut un tooltip irrésoluble (réf morte)', () => {
    const s = skill({ id: 'x', effects: [eff({ tooltip: '__inexistant__' })] });
    expect(chipRefs(s)).toEqual([]);
  });

  it('PRODUIT une chip pour un tooltip résoluble du glossaire', () => {
    const s = skill({ id: 'x', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    expect(chipRefs(s)).toEqual([REAL_TOOLTIP]);
  });
});

describe('toClientEffects — upgrades de transcendance', () => {
  const transcend = (extra: Partial<Effect>, vars?: Record<string, unknown>) =>
    skill({
      id: 'x',
      levels: [{ level: 1, ...(vars ? { vars } : {}) }] as Skill['levels'],
      effects: [eff({ tooltip: REAL_TOOLTIP, buff: 'trancendent_1', ...extra })],
    });

  it('cantonne un palier autonome (buff `trancendent_*` hors niveau 1, sans caller)', () => {
    expect(chipRefs(transcend({}))).toEqual([]);
  });

  it('GARDE l’effet quand il est rattaché à un skill (`caller`) — il décrit ce skill', () => {
    expect(chipRefs(transcend({ caller: 'first' }))).toEqual([REAL_TOOLTIP]);
  });

  it('GARDE l’effet accordé DÈS le niveau 1 (présent dans les vars) — kit de base', () => {
    expect(chipRefs(transcend({}, { trancendent_1: { v: '5' } }))).toEqual([REAL_TOOLTIP]);
  });
});

describe('monsterChipMeta', () => {
  it('ne produit rien pour les effets WG (jauge, pas un statut)', () => {
    expect(monsterChipMeta(eff({ type: 'BT_WG_ATTACK' }))).toBeNull();
  });

  it('résout nom + nature pour un tooltip du glossaire', () => {
    const meta = monsterChipMeta(eff({ tooltip: REAL_TOOLTIP, category: 'debuff' }));
    expect(meta).not.toBeNull();
    expect(typeof meta!.name).toBe('string');
    expect(meta!.isDebuff).toBe(true);
  });
});

describe('buildBurstViews', () => {
  it('numérote 1..3, hérite le coût AP du skill burstable, prend la variante la plus complète', () => {
    const skills = [
      skill({ id: 'main', type: 'first', burstAP: [3, 4, 5] }),
      skill({ id: 'b1', type: 'burst_1', desc: NAME }),
      skill({ id: 'b2a', type: 'burst_2', desc: NAME, levels: [{ level: 1 }] }),
      skill({ id: 'b2b', type: 'burst_2', desc: NAME, levels: [{ level: 1 }, { level: 2 }] }),
      skill({ id: 'b3', type: 'burst_3', desc: NAME }),
    ];
    const views = buildBurstViews(skills, 'en');
    expect(views.map((v) => v.level)).toEqual([1, 2, 3]);
    expect(views.map((v) => v.cost)).toEqual([3, 4, 5]);
    // burst_2 : la variante à 2 niveaux l’emporte sur celle à 1.
    expect(views[1].vars).toBeUndefined(); // dernier niveau sans vars dans le fixture
  });
});

/** Skill de monstre : nom VIDE par défaut (opt-in via `over.name`) — le nom
 * décide si une carte s'affiche. */
const mon = (id: string, type: string, over: Partial<Skill> = {}): Skill =>
  skill({ id, type, name: emptyDict(), ...over });
/** La vue d'un skill donné dans une liste de vues monstre. */
type MView = ReturnType<typeof monsterSkillViews>[number];
const viewOf = (views: MView[], id: string) => views.find((v) => v.skill.id === id);
const refsOf = (v?: MView) => (v?.effects ?? []).map((e) => e.tooltip ?? e.label);

describe('monsterSkillViews — réattribution du câblage', () => {
  it('DUPLIQUE un effet de passif vers son skill déclencheur (caller) ET le garde', () => {
    // Prototype EX-78 / Irregular Queen : le bloc de buffs est câblé sur un
    // passif qui pointe le skill principal via CallerSkillType.
    const trigger = mon('m', 'first', {
      name: NAME,
      desc: { ...emptyDict(), en: 'triggers' },
    });
    const passive = mon('p', 'monster_2', {
      name: NAME,
      effects: [eff({ buff: 'b1', tooltip: REAL_TOOLTIP, type: 'BT_STUN', caller: 'first' })],
    });
    const views = monsterSkillViews([trigger, passive], {});
    expect(refsOf(viewOf(views, 'm'))).toContain(REAL_TOOLTIP); // dupliqué
    expect(refsOf(viewOf(views, 'p'))).toContain(REAL_TOOLTIP); // conservé
  });

  it('IGNORE le caller sur un skill ACTIF (le buff y est réutilisé d’un autre kit)', () => {
    const active = mon('a', 'first', {
      name: NAME,
      effects: [eff({ buff: 'b1', tooltip: REAL_TOOLTIP, type: 'BT_STUN', caller: 'second' })],
    });
    const other = mon('o', 'second', { name: NAME });
    const views = monsterSkillViews([active, other], {});
    expect(refsOf(viewOf(views, 'o'))).toEqual([]); // pas de duplication
    expect(refsOf(viewOf(views, 'a'))).toContain(REAL_TOOLTIP); // reste sur le sien
  });

  it('DÉPLACE un effet vers le seul skill dont la desc nomme son buff', () => {
    const carrier = mon('a', 'monster_1', {
      name: NAME,
      desc: { ...emptyDict(), en: 'does nothing special' },
      effects: [eff({ buff: 'bx', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const owner = mon('b', 'first', {
      name: NAME,
      desc: { ...emptyDict(), en: 'applies bx to enemies' },
    });
    const views = monsterSkillViews([carrier, owner], {});
    expect(refsOf(viewOf(views, 'a'))).toEqual([]); // parti
    expect(refsOf(viewOf(views, 'b'))).toContain(REAL_TOOLTIP); // arrivé
  });

  it('FUSIONNE les chips d’un rage_finish sans nom/desc dans sa carte rage_enter', () => {
    const enter = mon('e', 'rage_enter1', {
      name: NAME,
      desc: { ...emptyDict(), en: 'enrage begins' },
      effects: [eff({ buff: 'be', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const finish = mon('f', 'rage_finish1', {
      effects: [eff({ buff: 'bf', tooltip: REAL_TOOLTIP2, type: 'BT_STUN' })],
    });
    const views = monsterSkillViews([enter, finish], {});
    expect(viewOf(views, 'f')).toBeUndefined(); // pas de carte finish
    expect(refsOf(viewOf(views, 'e'))).toEqual(
      expect.arrayContaining([REAL_TOOLTIP, REAL_TOOLTIP2]),
    );
  });

  it('SUPPRIME un rage_finish sans son rage_enter jumeau (câblage mort cloné)', () => {
    const finish = mon('f', 'rage_finish1', {
      name: NAME,
      desc: { ...emptyDict(), en: 'orphan' },
      effects: [eff({ tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    expect(monsterSkillViews([finish], {})).toEqual([]);
  });

  it('MASQUE une variante technique (ni nom ni desc, effets déjà portés ailleurs)', () => {
    const documented = mon('d', 'first', {
      name: NAME,
      effects: [eff({ buff: 'bv', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const variant = mon('v', 'backup_aerial', {
      effects: [eff({ buff: 'bv', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const views = monsterSkillViews([documented, variant], {});
    expect(viewOf(views, 'v')).toBeUndefined();
    expect(viewOf(views, 'd')).toBeDefined();
  });

  it('ne fait JAMAIS de chip d’un buff WG côté monstre', () => {
    const s = mon('w', 'first', {
      name: NAME,
      effects: [eff({ buff: 'bw', tooltip: REAL_TOOLTIP, type: 'BT_WG_RECOVER' })],
    });
    const views = monsterSkillViews([s], {});
    expect(refsOf(viewOf(views, 'w'))).toEqual([]);
  });

  it('respecte un porteur imposé par la curation (chipOwner)', () => {
    const carrier = mon('a', 'monster_1', {
      name: NAME,
      desc: { ...emptyDict(), en: 'applies bz' },
      effects: [eff({ buff: 'bz', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const target = mon('b', 'second', { name: NAME });
    // La desc du porteur nomme `bz` (règle c → resterait), mais chipOwner impose 'b'.
    const views = monsterSkillViews([carrier, target], { chipOwner: { bz: ['b'] } });
    expect(refsOf(viewOf(views, 'a'))).toEqual([]);
    expect(refsOf(viewOf(views, 'b'))).toContain(REAL_TOOLTIP);
  });
});

describe('immunityChipEffects', () => {
  const plainType = Object.keys(G.effectByKey.debuff).find(
    (k) => !k.includes('|') && !/\d/.test(k),
  )!;
  const statKey = Object.keys(G.effectByKey.debuff).find((k) => k.startsWith('BT_STAT|'))!;
  const st = statKey.split('|')[1];

  it('résout tooltips, types de mécanique et baisses de stat ; renvoie les réfs mortes', () => {
    const { effects, unresolved } = immunityChipEffects({
      immuneTooltips: [REAL_TOOLTIP],
      buffImmune: [plainType, 'BT_TOTALEMENT_BIDON'],
      statBuffImmune: [st],
    });
    expect(unresolved).toContain('BT_TOTALEMENT_BIDON');
    expect(effects.length).toBeGreaterThan(0);
    expect(effects.every((e) => e.family === 'immunity' && e.category === 'debuff')).toBe(true);
  });

  it('déréférence les déclinaisons numérotées vers la mécanique de base', () => {
    // `BT_COOL2_CHARGE` → base `BT_COOL_CHARGE` si la forme exacte manque : on
    // fabrique une forme numérotée dont le retrait des chiffres redonne un type
    // connu, et on vérifie qu'elle résout quand même (pas dans `unresolved`).
    const numbered = `${plainType.slice(0, 3)}9${plainType.slice(3)}`;
    expect(numbered.replace(/\d+/g, '')).toBe(plainType); // forme bien dérivée
    const { unresolved } = immunityChipEffects({ buffImmune: [numbered] });
    expect(unresolved).not.toContain(numbered);
  });

  it('résout un type sans clé générée par le pont curé, et le fond dans son tooltip', () => {
    // Dégâts fixes : encodés en reverse-heal, sans texte dans les tables — seul
    // `keys` de effects.json les relie au statut 75, que le tooltip affiche déjà.
    const { effects, unresolved } = immunityChipEffects({
      immuneTooltips: ['75'],
      buffImmune: ['BT_REVERSE_HEAL_BASED_TARGET', 'BT_REVERSE_HEAL_BASED_CASTER'],
    });
    expect(unresolved).toEqual([]);
    expect(effects.map((e) => e.tooltip)).toEqual(['75']);
  });
});

describe('buildChainView', () => {
  it('rend null sans chain_passive', () => {
    expect(buildChainView([skill({ id: 'x', type: 'first' })], 'en')).toBeNull();
  });

  it('répartit les chips strike→chaîne et backup→duo, un niveau par palier', () => {
    const cp = skill({
      id: 'cp',
      type: 'chain_passive',
      name: NAME,
      maxLevel: 2,
      levels: [{ level: 1 }, { level: 2 }],
    });
    const strike = skill({
      id: 'st',
      type: 'strike_1',
      effects: [eff({ buff: 'bc', tooltip: REAL_TOOLTIP, type: 'BT_STUN' })],
    });
    const backup = skill({
      id: 'bk',
      type: 'backup_1',
      effects: [eff({ buff: 'bd', tooltip: REAL_TOOLTIP2, type: 'BT_STUN' })],
    });
    const view = buildChainView([cp, strike, backup], 'en', {})!;
    expect(view).not.toBeNull();
    expect(view.maxLevel).toBe(2);
    expect(view.levels).toHaveLength(2);
    expect(view.chainEffects.map((e) => e.tooltip)).toContain(REAL_TOOLTIP);
    expect(view.dualEffects.map((e) => e.tooltip)).toContain(REAL_TOOLTIP2);
  });
});

describe('smoke — tourne sur la donnée committée', () => {
  const sample = Object.values(SKILLS).slice(0, 400);

  it('toClientEffects ne jette sur aucun skill réel', () => {
    expect(() => sample.forEach((s) => toClientEffects(s))).not.toThrow();
  });

  it('buildStatusMap rend une map (statuts nommés) sans jeter', () => {
    const map = buildStatusMap(sample, 'en');
    expect(map).toBeTypeOf('object');
    // Au moins un statut résolu sur 400 skills réels — sinon le pont est cassé.
    expect(Object.keys(map).length).toBeGreaterThan(0);
  });
});

/** Refs des chips de carte (tooltip ou label), curation substituable. */
const cardRefs = (skills: Skill[], s: Skill, cur = {}) =>
  (cardEffects(skills, s, cur) ?? []).map((c) => c.tooltip ?? c.label);

describe('cardEffects — composition de la carte perso', () => {
  it('agrège les effets propres du skill', () => {
    const s = skill({ id: 'first1', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    expect(cardRefs([s], s)).toContain(REAL_TOOLTIP);
  });

  it('unit les VARIANTES du même type (formes / copies)', () => {
    const a = skill({ id: 'a', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    const b = skill({ id: 'b', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP2 })] });
    expect(cardRefs([a, b], a)).toEqual(expect.arrayContaining([REAL_TOOLTIP, REAL_TOOLTIP2]));
  });

  it('un skill BURSTABLE hérite des effets de ses burst_1..3 ; un non-burstable non', () => {
    const burst = skill({ id: 'b1', type: 'burst_1', effects: [eff({ tooltip: REAL_TOOLTIP2 })] });
    const burstable = skill({
      id: 'u',
      type: 'ultimate',
      burstAP: [10],
      effects: [eff({ tooltip: REAL_TOOLTIP })],
    });
    expect(cardRefs([burstable, burst], burstable)).toEqual(
      expect.arrayContaining([REAL_TOOLTIP, REAL_TOOLTIP2]),
    );

    const plain = skill({ id: 'u2', type: 'ultimate', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    expect(cardRefs([plain, burst], plain)).not.toContain(REAL_TOOLTIP2);
  });

  it('un effet de PASSIF rattaché au kit (caller) devient une chip du skill', () => {
    const first = skill({ id: 'f', type: 'first' });
    const passive = skill({
      id: 'p',
      type: 'class_passive',
      effects: [eff({ caller: 'first', tooltip: REAL_TOOLTIP2 })],
    });
    expect(cardRefs([first, passive], first)).toContain(REAL_TOOLTIP2);
  });

  it('curation chipHide masque une chip de LA carte (par cardId)', () => {
    const s = skill({ id: 'first1', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    expect(cardRefs([s], s, { chipHide: { first1: [REAL_TOOLTIP] } })).not.toContain(REAL_TOOLTIP);
  });

  it('curation chipAdd ajoute une réf résoluble ; ignore une réf morte', () => {
    const s = skill({ id: 'first1', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    expect(cardRefs([s], s, { chipAdd: { first1: [REAL_TOOLTIP2] } })).toContain(REAL_TOOLTIP2);
    expect(cardRefs([s], s, { chipAdd: { first1: ['__mort__'] } })).not.toContain('__mort__');
  });

  it('aucune chip → undefined (pas de carte vide)', () => {
    const s = skill({ id: 'x', type: 'first' });
    expect(cardEffects([s], s, {})).toBeUndefined();
  });
});

// Un tooltip RÉEL du glossaire dont l'effet résolu porte une icône ET un vrai nom
// (nom ≠ clé = pas un repli) — requis pour driver `levelTooltipEffects` sur la
// donnée committée. Calculé, jamais codé en dur.
const ICON = (() => {
  for (const t of Object.keys(G.effectByTooltip)) {
    const meta = monsterChipMeta(eff({ tooltip: t }));
    if (meta?.icon && meta.name && meta.name !== t) return { tooltip: t, name: meta.name };
  }
  return undefined;
})();

describe('buildTeamKitView — vue équipe (cibles conservées)', () => {
  /** Refs d'un bucket (tooltip ou label) — comparaison stable. */
  const refs = (chips: { chip: { tooltip?: string; label?: string } }[]) =>
    chips.map((c) => c.chip.tooltip ?? c.chip.label);

  it('sépare base/chaîne/duo et garde la cible de chaque chip', () => {
    const skills = [
      skill({
        id: 'f',
        type: 'first',
        effects: [eff({ tooltip: REAL_TOOLTIP, target: 'my_team' })],
      }),
      skill({ id: 'cp', type: 'chain_passive', name: NAME }),
      skill({
        id: 'st',
        type: 'strike_1',
        effects: [eff({ tooltip: REAL_TOOLTIP2, type: 'BT_STUN', target: 'enemy_team' })],
      }),
      skill({
        id: 'bk',
        type: 'backup_1',
        effects: [eff({ tooltip: REAL_TOOLTIP, type: 'BT_STUN', target: 'enemy' })],
      }),
    ];
    const view = buildTeamKitView(skills);
    expect(view.base).toEqual([
      { chip: expect.objectContaining({ tooltip: REAL_TOOLTIP }), target: 'my_team' },
    ]);
    expect(view.chain).toEqual([
      { chip: expect.objectContaining({ tooltip: REAL_TOOLTIP2 }), target: 'enemy_team' },
    ]);
    expect(view.dual).toEqual([
      { chip: expect.objectContaining({ tooltip: REAL_TOOLTIP }), target: 'enemy' },
    ]);
  });

  it('burst = seulement ce que le burst APPORTE (pas les chips du kit de base)', () => {
    const skills = [
      skill({ id: 'u', type: 'ultimate', effects: [eff({ tooltip: REAL_TOOLTIP })] }),
      skill({
        id: 'b1',
        type: 'burst_1',
        effects: [eff({ tooltip: REAL_TOOLTIP }), eff({ tooltip: REAL_TOOLTIP2 })],
      }),
    ];
    const view = buildTeamKitView(skills);
    expect(refs(view.burst)).toEqual([REAL_TOOLTIP2]);
  });

  it('un passif rattaché au kit (caller) rejoint la base avec sa cible', () => {
    const skills = [
      skill({ id: 'f', type: 'first' }),
      skill({
        id: 'p',
        type: 'class_passive',
        effects: [eff({ caller: 'first', tooltip: REAL_TOOLTIP2, target: 'me' })],
      }),
    ];
    const view = buildTeamKitView(skills);
    expect(view.base).toEqual([
      { chip: expect.objectContaining({ tooltip: REAL_TOOLTIP2 }), target: 'me' },
    ]);
  });

  it('extraBase (passifs d’EE) rejoint le kit de base et se déduplique par (réf, cible)', () => {
    const skills = [
      skill({ id: 'f', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP, target: 'me' })] }),
    ];
    const view = buildTeamKitView(skills, [
      eff({ tooltip: REAL_TOOLTIP, target: 'me' }), // doublon exact → absorbé
      eff({ tooltip: REAL_TOOLTIP2, target: 'enemy' }),
    ]);
    expect(refs(view.base)).toEqual([REAL_TOOLTIP, REAL_TOOLTIP2]);
  });
});

describe('cardEffects — statuts de NIVEAU (levelTooltipEffects)', () => {
  it.skipIf(!ICON)('un tooltip de niveau à icône devient une chip', () => {
    const s = skill({
      id: 'first1',
      type: 'first',
      levels: [{ level: 1, tooltips: [ICON!.tooltip] }],
    });
    expect(cardRefs([s], s)).toContain(ICON!.tooltip);
  });

  it.skipIf(!ICON)('un statut cité comme CONDITION par la desc n’est PAS une chip', () => {
    const s = skill({
      id: 'first1',
      type: 'first',
      desc: { ...emptyDict(), en: `Deals damage. If the caster has ${ICON!.name}, deal more.` },
      levels: [{ level: 1, tooltips: [ICON!.tooltip] }],
    });
    expect(cardRefs([s], s)).not.toContain(ICON!.tooltip);
    expect(cardEffects([s], s, {})).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// SOURCES des chips (B79) : burst, transcendance, EE — la base l'emporte.
// ---------------------------------------------------------------------------
describe('cardEffects — source des chips', () => {
  const T3 = Object.keys(G.effectByTooltip)[2];
  /** Source par réf (absente = le skill lui-même). */
  const sourceOf = (list: ReturnType<typeof cardEffects>, ref: string) =>
    list?.find((c) => (c.tooltip ?? c.label) === ref)?.source;

  it('E.Tamamo (2000086) : le Critical Damage d’équipe du S2 vient du palier 5★ (passif niv. 3)', () => {
    const char = getCharacter('2000086')!;
    const skills = dedupSkills(char.skills.map((id) => SKILLS[id]).filter(Boolean));
    const s2 = mainSkills(skills).find((s) => s.type === 'second')!;
    const cards = cardEffects(skills, s2);
    // Tooltip 1012 = « Increased Critical Damage », buff `trancendent_8_2000086_1`
    // du passif 8608 (caller second), accordé à partir de son niveau 3.
    expect(sourceOf(cards, '1012')).toEqual({ kind: 'transcend', level: 3 });
    // Ses chips propres (Curse 1002 du S2 lui-même) restent sans badge.
    expect(sourceOf(cards, '1002')).toBeUndefined();
    // Correspondance niveau du passif → palier, lue dans transcend.json (3★).
    expect(getSkillSourceTiers(char).transcendLabels).toMatchObject({ 2: '4', 3: '5', 4: '6' });
  });

  it('chips de burst : `Burst N` du plus petit burst ; un effet aussi en base : aucun badge', () => {
    const u = skill({
      id: 'u',
      type: 'ultimate',
      burstAP: [1, 2],
      effects: [eff({ tooltip: REAL_TOOLTIP })],
    });
    const b1 = skill({ id: 'b1', type: 'burst_1', effects: [eff({ tooltip: REAL_TOOLTIP2 })] });
    const b2 = skill({
      id: 'b2',
      type: 'burst_2',
      effects: [
        eff({ tooltip: REAL_TOOLTIP }),
        eff({ tooltip: REAL_TOOLTIP2 }),
        eff({ tooltip: T3 }),
      ],
    });
    const cards = cardEffects([u, b1, b2], u, {});
    expect(sourceOf(cards, REAL_TOOLTIP)).toBeUndefined();
    expect(sourceOf(cards, REAL_TOOLTIP2)).toEqual({ kind: 'burst', level: 1 });
    expect(sourceOf(cards, T3)).toEqual({ kind: 'burst', level: 2 });
  });

  it('le bonus WG synthétique porte le badge du plus petit burst dont le texte le donne', () => {
    const u = skill({ id: 'u', type: 'ultimate', burstAP: [1, 2] });
    const b1 = skill({ id: 'b1', type: 'burst_1', desc: { ...emptyDict(), en: 'Extra hit' } });
    const b2 = skill({ id: 'b2', type: 'burst_2', desc: { ...emptyDict(), en: '+2 WG damage' } });
    expect(sourceOf(cardEffects([u, b1, b2], u, {}), 'WEAKNESS_GAUGE_DAMAGE')).toEqual({
      kind: 'burst',
      level: 2,
    });
  });

  it('passif unique : le niveau 1 est la base, un niveau au-delà est un palier', () => {
    const f = skill({ id: 'f', type: 'first' });
    const p = skill({
      id: 'p',
      type: 'unique_passive',
      levels: [
        { level: 1, vars: { base_buff: {} } },
        { level: 2, vars: { base_buff: {}, trancendent_x: {} } },
      ] as Skill['levels'],
      effects: [
        eff({ buff: 'base_buff', caller: 'first', tooltip: REAL_TOOLTIP }),
        eff({ buff: 'trancendent_x', caller: 'first', tooltip: REAL_TOOLTIP2 }),
      ],
    });
    const cards = cardEffects([f, p], f, {});
    expect(sourceOf(cards, REAL_TOOLTIP)).toBeUndefined();
    expect(sourceOf(cards, REAL_TOOLTIP2)).toEqual({ kind: 'transcend', level: 2 });
  });

  it('EE : routé par caller, `EE` dès le +0, `EE +10` s’il n’existe qu’à ce palier, base prioritaire', () => {
    const f = skill({ id: 'f', type: 'first', effects: [eff({ tooltip: REAL_TOOLTIP })] });
    const ee = [
      { effect: eff({ caller: 'first', tooltip: REAL_TOOLTIP }), level: 1 },
      { effect: eff({ caller: 'first', tooltip: REAL_TOOLTIP2 }), level: 1 },
      { effect: eff({ caller: 'first', tooltip: REAL_TOOLTIP2 }), level: 10 },
      { effect: eff({ caller: 'first', tooltip: T3 }), level: 10 },
    ];
    const cards = cardEffects([f], f, {}, undefined, ee);
    expect(sourceOf(cards, REAL_TOOLTIP)).toBeUndefined();
    expect(sourceOf(cards, REAL_TOOLTIP2)).toEqual({ kind: 'ee', level: 1 });
    expect(sourceOf(cards, T3)).toEqual({ kind: 'ee', level: 10 });
    // Sans caller, ou vers un autre skill : rien sur cette carte.
    const other = [
      { effect: eff({ tooltip: T3 }), level: 1 },
      { effect: eff({ caller: 'second', tooltip: T3 }), level: 1 },
    ];
    const refs = (cardEffects([f], f, {}, undefined, other) ?? []).map((c) => c.tooltip);
    expect(refs).not.toContain(T3);
  });

  it('EE réel : un effet de passif d’EE à caller rejoint la carte avec le badge EE', () => {
    // 2000004 : le passif d'EE (Increased Attack/Defense, caller ultimate) n'est
    // pas dans le kit du S3 — il y arrive avec le badge EE.
    const char = getCharacter('2000004')!;
    const skills = dedupSkills(char.skills.map((k) => SKILLS[k]).filter(Boolean));
    const s3 = mainSkills(skills).find((s) => s.type === 'ultimate')!;
    const found = cardEffects(skills, s3, undefined, undefined, eeKitEffects('2000004'))?.find(
      (x) => x.source?.kind === 'ee',
    );
    expect(found?.source?.kind).toBe('ee');
  });
});

describe('buildChainView — statuts de NIVEAU du chain passive (R-070, R-071)', () => {
  /** Vue chaîne d'un perso réel, règles pures (sans curation). */
  const chainOf = (id: string) => {
    const char = getCharacter(id)!;
    const skills = dedupSkills(char.skills.map((k) => SKILLS[k]).filter(Boolean));
    return buildChainView(skills, 'en', {})!;
  };
  /** Effet résolu de chaque chip (tooltip ou label), pour comparer les identités. */
  const ids = (chips: { tooltip?: string; label?: string }[]) =>
    chips.map((c) =>
      c.tooltip ? (G.effectByTooltip[c.tooltip] ?? c.tooltip) : G.effectByLabel[c.label!],
    );

  it('Skadi (2000114) : le statut de niveau 61 est écarté par la chip duo à label de même effet', () => {
    // Tooltips de niveau ['73', '61'] ; le nom « Priority Increase » n'est pas
    // cité mot pour mot (« increases own Priority ») : c'est la dédup contre
    // SYS_BUFF_ACTION_GAUGE_UP (qui résout 61) qui le retire de la chaîne.
    const view = chainOf('2000114');
    expect(ids(view.chainEffects)).not.toContain('61');
    expect(ids(view.dualEffects).filter((x) => x === '61')).toHaveLength(1);
  });

  it('Tamamo-no-Mae (2000086) : Heavy Strike cité dans les deux moitiés va aux deux', () => {
    const view = chainOf('2000086');
    expect(view.chainEffects.map((c) => c.tooltip)).toContain('87');
    expect(view.dualEffects.map((c) => c.tooltip)).toContain('87');
  });

  it('Nella (2000091) : Heavy Strike aux deux moitiés, comme le dit son texte', () => {
    // « Chain Starter Effect: … Applies Heavy Strike to this attack. » et
    // « Dual Attack Effect: … and applies Heavy Strike. »
    const view = chainOf('2000091');
    expect(view.chainEffects.map((c) => c.tooltip)).toContain('87');
    expect(view.dualEffects.map((c) => c.tooltip)).toContain('87');
  });

  it('un statut de niveau cité dans la moitié duo seule va au duo', () => {
    const cp = skill({
      id: 'cp',
      type: 'chain_passive',
      name: NAME,
      desc: {
        ...emptyDict(),
        en: `<color=#ffd732>A</color>: x.\\n\\n<color=#ffd732>B</color>: grants <color=#28d9ed>${ICON!.name}</color>.`,
      },
      levels: [{ level: 1, tooltips: [ICON!.tooltip] }],
    });
    const view = buildChainView([cp], 'en', {})!;
    expect(view.dualEffects.map((c) => c.tooltip)).toContain(ICON!.tooltip);
    expect(view.chainEffects.map((c) => c.tooltip)).not.toContain(ICON!.tooltip);
  });

  it('un statut de niveau non cité reste sur la chaîne', () => {
    const cp = skill({
      id: 'cp',
      type: 'chain_passive',
      name: NAME,
      desc: {
        ...emptyDict(),
        en: '<color=#ffd732>A</color>: x.\\n\\n<color=#ffd732>B</color>: y.',
      },
      levels: [{ level: 1, tooltips: [ICON!.tooltip] }],
    });
    const view = buildChainView([cp], 'en', {})!;
    expect(view.chainEffects.map((c) => c.tooltip)).toContain(ICON!.tooltip);
    expect(view.dualEffects.map((c) => c.tooltip)).not.toContain(ICON!.tooltip);
  });
});

describe('cardEffects — statut de niveau contre chip à label de même effet', () => {
  it('2000012 S2 : Extra Turn (label SYS_BUFF_ADDITIVE_TURN) ne revient pas par son tooltip 44', () => {
    const char = getCharacter('2000012')!;
    const skills = dedupSkills(char.skills.map((k) => SKILLS[k]).filter(Boolean));
    const s2 = mainSkills(skills).find((s) => s.type === 'second')!;
    const refs = (cardEffects(skills, s2, {}) ?? []).map((c) => c.tooltip ?? c.label);
    expect(refs).toContain('SYS_BUFF_ADDITIVE_TURN');
    expect(refs).not.toContain('44');
  });
});
