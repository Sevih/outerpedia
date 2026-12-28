/**
 * Tests du générateur characters-list (agrégats de filtres de `/characters`) —
 * les DEUX registres actés (TODO 17/07) :
 *
 *   1. CŒURS PURS en synthétique : `buildCharactersList` end-to-end sur des deps
 *      construites à la main (résolution effet→id→clé, repli sur le `group`,
 *      ventilation par source, EE, ZÉRO faux positif sur un effet mécanique sans
 *      tooltip), plus `lastingTeamBuffs` (buffs d'équipe permanents),
 *      `invertKeys` (préférence base sur variante) et `effectId`. Aucune table.
 *
 *   2. INVARIANTS RÉFÉRENTIELS sur `data/generated/characters-list.json` : clés
 *      canoniques RÉSOLUBLES (clé de taxonomie `effectFilters` OU clé-nom présente
 *      dans `effectByKey` — l'identité de filtre = celle de la chip, cf.
 *      `buildEffectGroups`/`resolveEffectKey`), sources connues, effets par source
 *      ⊂ union, teamBonuses dans le vocabulaire STAT_ICON.
 *
 * La suite tourne SANS `.gamedata` (contrainte CI).
 */
import { describe, expect, it, vi } from 'vitest';
import { emptyDict } from '../lib/lang';
import charactersListData from '../../data/generated/characters-list.json';
import charactersData from '../../data/generated/characters.json';
import { resolveEffectKey } from '../../src/lib/data/effects';
import {
  buildCharactersList,
  effectId,
  invertKeys,
  lastingTeamBuffs,
  type CharactersListData,
  type CharactersListDeps,
} from './characters-list';

// ─── 1. Cœurs purs (synthétique) ─────────────────────────────────────────────

describe('lastingTeamBuffs — stats données à l’équipe pour tout le combat', () => {
  const row = (BuffID: string, over: Record<string, string> = {}) => ({
    BuffID,
    Type: 'BT_STAT',
    TargetType: 'MY_TEAM',
    TurnDuration: '-1',
    Value: '30',
    ...over,
  });

  it('garde les buffs de stat permanents de toute l’équipe, rien d’autre', () => {
    const kept = lastingTeamBuffs([
      row('passif'),
      row('premium', { Type: 'BT_STAT_PREMIUM', TargetType: 'MY_TEAM_WITHOUT_ME' }),
      row('sous condition', { BuffConditionType: 'OWNER_ELEMENT' }),
      row('deux tours', { TurnDuration: '2' }),
      row('soi', { TargetType: 'ME' }),
      row('une classe', { TargetType: 'MY_TEAM_PRIEST' }),
      row('dégâts', { Type: 'BT_DMG' }),
    ]);
    expect([...kept]).toEqual([
      ['passif', 'NONE'],
      ['premium', 'NONE'],
      ['sous condition', 'OWNER_ELEMENT'],
    ]);
  });
});

describe('invertKeys — id d’effet → clé de taxonomie', () => {
  it('préfère la clé de BASE à une variante groupée', () => {
    const byKey = {
      buff: new Map([
        ['BT_IMMUNE', 'e1'],
        ['BT_IMMUNE_IR', 'e1'],
      ]),
      debuff: new Map<string, string>(),
    };
    const filters = {
      buff: {
        BT_IMMUNE: { category: 'utility' },
        BT_IMMUNE_IR: { category: 'utility', group: 'BT_IMMUNE' },
      },
      debuff: {},
    } as unknown as CharactersListDeps['effectFilters'];
    expect(invertKeys(byKey, filters).buff.get('e1')).toBe('BT_IMMUNE');
  });

  it('ignore les clés absentes de la taxonomie', () => {
    const byKey = { buff: new Map([['UNKNOWN', 'e1']]), debuff: new Map<string, string>() };
    const filters = { buff: {}, debuff: {} } as unknown as CharactersListDeps['effectFilters'];
    expect(invertKeys(byKey, filters).buff.has('e1')).toBe(false);
  });
});

describe('effectId — effet → id de glossaire (tooltip puis label)', () => {
  const byTooltip = new Map([['tt', 'e_tt']]);
  const byLabel = new Map([['lb', 'e_lb']]);
  it('tooltip prioritaire, repli sur label, sinon undefined', () => {
    expect(effectId({ tooltip: 'tt' } as never, byTooltip, byLabel)).toBe('e_tt');
    expect(effectId({ label: 'lb' } as never, byTooltip, byLabel)).toBe('e_lb');
    expect(effectId({ tooltip: 'x', label: 'y' } as never, byTooltip, byLabel)).toBeUndefined();
  });
});

describe('buildCharactersList — agrégation end-to-end (synthétique)', () => {
  const deps = {
    characters: { C1: { id: 'C1', skills: ['S1', 'S2', 'UP', 'MECH'] } },
    skills: {
      // `type` sur chaque effet + `levels` sur chaque skill : la donnée réelle
      // les a toujours, et le constructeur de chips partagé (`cardEffects` →
      // `toChipEffect`/`levelTooltipEffects`) les lit.
      S1: { type: 'first', levels: [], effects: [{ tooltip: 'tt_atk', type: 'BT_STAT' }] },
      S2: {
        type: 'second',
        levels: [],
        effects: [{ tooltip: 'tt_poison', type: 'BT_DOT_POISON' }],
      },
      UP: {
        type: 'unique_passive',
        // Le TEXTE annonce aussi de l'Effectiveness, sans buff derrière (Fortuna).
        levels: [{ level: 1, desc: { ...emptyDict(), en: '+3% Ally Team Effectiveness' } }],
        effects: [{ type: 'BT_STAT', target: 'my_team', buff: 'team_spd', stat: 'speed' }],
      },
      // Mécanique INTERNE sans statut nommé (dégâts proportionnels à une stat,
      // ni tooltip ni label, aucune chip) → JAMAIS comptée (zéro faux positif).
      MECH: { type: 'ultimate', levels: [], effects: [{ type: 'BT_DMG_OWNER_STAT' }] },
    },
    effects: new Map([
      ['e_atk', { isDebuff: false }],
      ['e_poison', { isDebuff: true }],
    ]),
    byTooltip: new Map([
      ['tt_atk', 'e_atk'],
      ['tt_poison', 'e_poison'],
    ]),
    byLabel: new Map<string, string>(),
    byKey: {
      buff: new Map([['BT_STAT|ST_ATK', 'e_atk']]),
      debuff: new Map([['BT_POISON', 'e_poison']]),
    },
    effectFilters: {
      buff: { 'BT_STAT|ST_ATK': { category: 'statBoosts' } },
      debuff: { BT_POISON: { category: 'dot' } },
    },
    // EE lié à C1 : son passif porte le même buff ATK → source exclusiveEquip.
    ee: { E1: { character: 'C1', passives: [{ id: 'p1', level: 1, isAdd: false }] } },
    passives: { p1: { effects: [{ tooltip: 'tt_atk' }] } },
    teamBuffs: new Map([['team_spd', 'NONE']]),
  } as unknown as CharactersListDeps;

  it('résout les statuts nommés par source, ignore le mécanique, agrège le team bonus', () => {
    const out = buildCharactersList(deps);
    expect(out.C1).toEqual({
      buff: ['BT_STAT|ST_ATK'],
      debuff: ['BT_POISON'],
      effectsBySource: {
        s1: { buff: ['BT_STAT|ST_ATK'], debuff: [] },
        s2: { buff: [], debuff: ['BT_POISON'] },
        exclusiveEquip: { buff: ['BT_STAT|ST_ATK'], debuff: [] },
      },
      teamBonuses: ['SPD'],
    });
  });

  it('signale un bonus d’équipe à condition, sans l’écarter', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const out = buildCharactersList({ ...deps, teamBuffs: new Map([['team_spd', 'OWNER_CLASS']]) });
    expect(out.C1.teamBonuses).toEqual(['SPD']);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('OWNER_CLASS'));
    warn.mockRestore();
  });

  it('replie une clé variante sur son `group` canonique', () => {
    const d = {
      characters: { C1: { id: 'C1', skills: ['S'] } },
      skills: { S: { type: 'first', levels: [], effects: [{ tooltip: 'tt', type: 'BT_IMMUNE' }] } },
      effects: new Map([['e', { isDebuff: false }]]),
      byTooltip: new Map([['tt', 'e']]),
      byLabel: new Map<string, string>(),
      byKey: { buff: new Map([['BT_IMMUNE_IR', 'e']]), debuff: new Map<string, string>() },
      effectFilters: {
        buff: {
          BT_IMMUNE: { category: 'utility' },
          BT_IMMUNE_IR: { category: 'utility', group: 'BT_IMMUNE' },
        },
        debuff: {},
      },
      ee: {},
      passives: {},
    } as unknown as CharactersListDeps;
    expect(buildCharactersList(d).C1.buff).toEqual(['BT_IMMUNE']); // variante → base
  });

  // Régression 12/12 (Monad Eva, filtre « Chain Passive » + « WG damage » : 0) :
  // un effet de strike_* SANS tooltip ni label (BT_WG_REVERSE_HEAL) n'est une
  // chip que par le pont curé par TYPE de la fiche (`buildChainView`) ; la liste
  // doit le voir sous la même source. Idem côté duo (backup_*).
  it('chaîne et duo : effet sans texte résolu par le pont curé (WG de Monad Eva)', () => {
    const wg = { type: 'BT_WG_REVERSE_HEAL', category: 'debuff', target: 'enemy' };
    const d = {
      characters: { C1: { id: 'C1', skills: ['CP', 'ST', 'BK'] } },
      skills: {
        CP: { id: 'CP', type: 'chain_passive', maxLevel: 1, levels: [{ level: 1 }] },
        ST: { id: 'ST', type: 'strike_aerial', levels: [{ level: 1 }], effects: [wg] },
        BK: { id: 'BK', type: 'backup_aerial', levels: [{ level: 1 }], effects: [wg] },
      },
      effects: new Map(),
      byTooltip: new Map<string, string>(),
      byLabel: new Map<string, string>(),
      byKey: { buff: new Map<string, string>(), debuff: new Map<string, string>() },
      effectFilters: { buff: {}, debuff: {} },
      ee: {},
      passives: {},
    } as unknown as CharactersListDeps;
    const out = buildCharactersList(d).C1;
    expect(out.debuff).toContain('WEAKNESS_GAUGE_DAMAGE');
    expect(out.effectsBySource.chainPassive?.debuff).toContain('WEAKNESS_GAUGE_DAMAGE');
    expect(out.effectsBySource.dualAttack?.debuff).toContain('WEAKNESS_GAUGE_DAMAGE');
  });

  it('passif d’EE à caller résolu par le pont curé → exclusiveEquip, pas le skill', () => {
    const d = {
      characters: { C1: { id: 'C1', skills: ['S1'] } },
      skills: { S1: { id: 'S1', type: 'first', levels: [{ level: 1 }], effects: [] } },
      effects: new Map(),
      byTooltip: new Map<string, string>(),
      byLabel: new Map<string, string>(),
      byKey: { buff: new Map<string, string>(), debuff: new Map<string, string>() },
      effectFilters: { buff: {}, debuff: {} },
      ee: { E1: { character: 'C1', passives: [{ id: 'p1', level: 10, isAdd: true }] } },
      passives: {
        p1: {
          effects: [
            { type: 'BT_WG_REVERSE_HEAL', category: 'debuff', target: 'enemy', caller: 'first' },
          ],
        },
      },
    } as unknown as CharactersListDeps;
    const out = buildCharactersList(d).C1;
    expect(out.effectsBySource.exclusiveEquip?.debuff).toEqual(['WEAKNESS_GAUGE_DAMAGE']);
    expect(out.effectsBySource.s1).toBeUndefined();
  });
});

// ─── 2. Invariants sur la donnée committée ───────────────────────────────────

const list = charactersListData as unknown as CharactersListData;
const characterIds = new Set(Object.keys(charactersData as Record<string, unknown>));
// Clé de FILTRE résoluble = EXACTEMENT ce que `resolveEffectKey` accepte (index
// généré OU création curée synthétique — WG, discharge AP…) : c'est ce que
// `buildEffectGroups` rendra sans dropper. Résolution runtime réelle, pas un
// sous-ensemble (`effectByKey` seul ratait les créations curées).
const resolvable = (side: 'buff' | 'debuff', k: string) => Boolean(resolveEffectKey(side, k));
const VALID_SOURCES = new Set([
  's1',
  's2',
  'ultimate',
  'chainPassive',
  'dualAttack',
  'fusionPassive',
  'exclusiveEquip',
]);
const TEAM_KEYS = new Set([
  'SPD',
  'ATK',
  'HP',
  'DEF',
  'CHD',
  'CHC',
  'DMG UP%',
  'DMG RED%',
  'CDMG RED%',
  'PEN%',
  'EFF',
  'RES',
  'LS',
]);
const entries = Object.entries(list);

describe('characters-list.json — invariants', () => {
  it('chaque entrée est un perso réel', () => {
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.filter(([id]) => !characterIds.has(id)).map(([id]) => id)).toEqual([]);
  });

  it('clés canoniques résolubles (taxonomie ou clé-nom), arrays triés', () => {
    const bad: string[] = [];
    for (const [id, c] of entries) {
      for (const k of c.buff) if (!resolvable('buff', k)) bad.push(`${id} buff ${k}`);
      for (const k of c.debuff) if (!resolvable('debuff', k)) bad.push(`${id} debuff ${k}`);
      if ([...c.buff].sort().join() !== c.buff.join()) bad.push(`${id} buff non trié`);
      if ([...c.debuff].sort().join() !== c.debuff.join()) bad.push(`${id} debuff non trié`);
    }
    expect(bad).toEqual([]);
  });

  it('effectsBySource : sources connues, effets ⊂ union du perso', () => {
    const bad: string[] = [];
    for (const [id, c] of entries) {
      const ub = new Set(c.buff);
      const ud = new Set(c.debuff);
      for (const [src, sides] of Object.entries(c.effectsBySource)) {
        if (!VALID_SOURCES.has(src)) bad.push(`${id} : source « ${src} »`);
        for (const k of sides.buff) if (!ub.has(k)) bad.push(`${id}/${src} buff ${k} hors union`);
        for (const k of sides.debuff)
          if (!ud.has(k)) bad.push(`${id}/${src} debuff ${k} hors union`);
      }
    }
    expect(bad).toEqual([]);
  });

  // Régression 12/12 : filtre « Chain Passive » + « WG damage » vide alors que
  // la chaîne de Monad Eva affiche la chip WG (BT_WG_REVERSE_HEAL sans texte,
  // nommé par le pont curé par type).
  it('Monad Eva (2000084) : WEAKNESS_GAUGE_DAMAGE en chainPassive', () => {
    expect(list['2000084']?.effectsBySource.chainPassive?.debuff).toContain(
      'WEAKNESS_GAUGE_DAMAGE',
    );
  });

  // R-070/R-071 (12/12) : les statuts de niveau du chain passive vont à la
  // moitié (chaîne ou duo) qui les cite, comme sur la fiche.
  it('Skadi (2000114) sans BT_ACTION_GAUGE en chaîne, Nella (2000091) Heavy Strike en duo', () => {
    expect(list['2000114']?.effectsBySource.chainPassive?.buff ?? []).not.toContain(
      'BT_ACTION_GAUGE',
    );
    expect(list['2000091']?.effectsBySource.dualAttack?.buff).toContain('HEAVY_STRIKE');
  });

  it('teamBonuses dans le vocabulaire STAT_ICON', () => {
    const bad: string[] = [];
    for (const [id, c] of entries) {
      for (const t of c.teamBonuses) if (!TEAM_KEYS.has(t)) bad.push(`${id} : ${t}`);
    }
    expect(bad).toEqual([]);
  });
});
