/**
 * Invariants des fichiers AJOUTÉS au patch 1.4.23 (08/12/2026) sur leur version
 * committée : `equipment/chaos-reactor.json`, `equipment/chaos-module.json`,
 * `astral-prisms.json`, `personal-gift.json`. Jointures silencieuses (groupes
 * d'options, buffs, textes) : une dérive laisserait un groupe vide ou un texte
 * blanc sans autre symptôme.
 *
 * Tant que la promotion du patch n'a pas eu lieu (geste de sevih), les fichiers
 * sont absents du committé : chaque bloc est alors sauté, et vérifié dès qu'ils
 * y sont (modèle `AWAITING_PROMOTION` de solver.test.ts). Tourne SANS `.gamedata`,
 * sauf le bloc « tables » de l'élément du Reactor (sauté sans GAMEDATA_ROOT).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildChaosModule,
  buildChaosReactor,
  type ChaosModuleFile,
  type ChaosReactorFile,
} from './chaos-equipment';
import { gamedata } from '../lib/paths';
import type { AstralPrismsFile } from './astral-prisms';
import type { PersonalGiftFile } from './personal-gift';

const path = (f: string): string => resolve('data/generated', f);
const read = <T>(f: string): T => JSON.parse(readFileSync(path(f), 'utf8')) as T;
const ELEMENTS = new Set(['earth', 'water', 'fire', 'light', 'dark']);
const CLASSES = new Set(['defender', 'striker', 'ranger', 'mage', 'healer']);

describe.skipIf(!existsSync(path('equipment/chaos-reactor.json')))('chaos-reactor.json', () => {
  const r = (): ChaosReactorFile => read('equipment/chaos-reactor.json');
  it('chaque Reactor a un nom et des groupes d’options présents et non vides', () => {
    const f = r();
    expect(f.items.length).toBeGreaterThan(0);
    for (const i of f.items) {
      expect(i.name.en, i.id).not.toBe('');
      expect(i.optionGroups.length, i.id).toBeGreaterThan(0);
      for (const g of i.optionGroups) expect(f.pools[g]?.length, `${i.id}/${g}`).toBeGreaterThan(0);
    }
  });
  it('options : stat lisible, valeur, poids ; un bonus d’élément porte son buff et son élément', () => {
    for (const o of Object.values(r().pools).flat()) {
      expect(o.stat, o.id).toMatch(/^[a-z_]+$/);
      expect(o.weight, o.id).toBeGreaterThan(0);
      expect(o.display, o.id).not.toBe('');
      if (o.kind === 'element') {
        expect(o.buffId, o.id).toMatch(/^BID_CHAOS_REACTOR_ELEMENT_/);
        expect(ELEMENTS.has(o.element ?? ''), o.id).toBe(true);
      }
    }
  });
});

// Sur les tables (avec GAMEDATA_ROOT) : l'élément d'un bonus est celui de la
// condition TARGET_ELEMENT du buff, pas de son nom. En 1.4.23 les noms LIGHT et
// DARK sont inversés (constat du 11/12/2026) : si le jeu les remet d'aplomb, ce
// test tombe, et on vérifie à nouveau ce qu'affiche le client.
describe.skipIf(!existsSync(gamedata('files/bundles/manifest.dat')))(
  'chaos-reactor (tables) : élément lu de la condition',
  () => {
    it('…_DARK_… vise la Lumière, …_LIGHT_… les Ténèbres, les trois autres leur nom', () => {
      const named = /^BID_CHAOS_REACTOR_ELEMENT_([A-Z]+)_/;
      const expected: Record<string, string> = {
        FIRE: 'fire',
        WATER: 'water',
        EARTH: 'earth',
        LIGHT: 'dark',
        DARK: 'light',
      };
      const lines = Object.values(buildChaosReactor().pools)
        .flat()
        .filter((o) => o.kind === 'element');
      expect(lines.length).toBeGreaterThan(0);
      for (const o of lines) expect(o.element, o.buffId).toBe(expected[named.exec(o.buffId!)![1]]);
    });
  },
);

// Le rang affiché est `OptionGrade`, pas `Level` (17/12/2026 : les Modules Epic
// s'affichaient SSS…AA au lieu de A…E). Un Legendary tire les dix rangs, un Epic
// les cinq derniers.
describe.skipIf(!existsSync(gamedata('files/bundles/manifest.dat')))(
  'chaos-module (tables) : rang de chaque option',
  () => {
    it('Legendary à effets tirés : rangs 1 à 10 ; Epic : 6 à 10', () => {
      const f = buildChaosModule();
      const drawn = f.items.filter((i) => f.groups[i.optionGroup].length > 1);
      expect(new Set(drawn.map((i) => i.grade))).toEqual(new Set(['unique', 'rare']));
      for (const i of drawn) {
        const ranks = [...new Set(f.groups[i.optionGroup].map((o) => o.grade))];
        expect(
          ranks.sort((a, b) => a - b),
          i.id,
        ).toEqual(i.grade === 'unique' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [6, 7, 8, 9, 10]);
      }
    });
  },
);

describe.skipIf(!existsSync(path('equipment/chaos-module.json')))('chaos-module.json', () => {
  const m = (): ChaosModuleFile => read('equipment/chaos-module.json');
  it('chaque Module : classe canonique, groupe présent, effets à buff et texte', () => {
    const f = m();
    expect(f.effectTitle.en).not.toBe('');
    for (const i of f.items) {
      expect(CLASSES.has(i.class), i.id).toBe(true);
      const g = f.groups[i.optionGroup];
      expect(g?.length, i.id).toBeGreaterThan(0);
      for (const o of g) {
        expect(o.buffId, o.id).toMatch(/^BID_CHAOS_MODULE_/);
        expect(o.desc.en, o.id).not.toBe('');
        expect(o.level, o.id).toBeGreaterThan(0);
      }
    }
  });
});

describe.skipIf(!existsSync(path('astral-prisms.json')))('astral-prisms.json', () => {
  const a = (): AstralPrismsFile => read('astral-prisms.json');
  it('chaque prisme : élément, contenu connu, buff résolu à 3 niveaux', () => {
    const f = a();
    expect(f.prisms.length).toBeGreaterThan(0);
    for (const p of f.prisms) {
      expect(ELEMENTS.has(p.element), p.id).toBe(true);
      expect(['singularity', 'chaosRift'], p.id).toContain(p.content);
      expect(p.name.en, p.id).not.toBe('');
      expect(
        f.buffs[p.buffId]?.map((l) => l.level),
        p.id,
      ).toEqual([1, 2, 3]);
    }
  });
  it('aucun buff que ne porte aucun prisme (pas de WORLD_BOSS orphelin)', () => {
    const f = a();
    const used = new Set(f.prisms.map((p) => p.buffId));
    expect(Object.keys(f.buffs).filter((b) => !used.has(b))).toEqual([]);
  });
});

describe.skipIf(!existsSync(path('personal-gift.json')))('personal-gift.json', () => {
  const g = (): PersonalGiftFile => read('personal-gift.json');
  it('trois arbres attaque/défense/assistance, un main et ses secondaires', () => {
    const f = g();
    expect(f.trees.map((t) => t.key)).toEqual(['attack', 'defense', 'assistance']);
    for (const t of f.trees) {
      const mains = t.nodes.filter((n) => n.type === 'main');
      expect(
        mains.map((n) => n.id),
        t.key,
      ).toEqual([t.mainId]);
      expect(t.nodes.length, t.key).toBeGreaterThan(1);
    }
  });
  it('le main borne les secondaires : sa valeur = son niveau ; un secondaire a une valeur', () => {
    for (const t of g().trees)
      for (const n of t.nodes) {
        expect(n.levels.length, `${n.id}`).toBeGreaterThan(0);
        for (const l of n.levels) {
          if (n.type === 'main') expect(l.value, `${n.id}`).toBe(String(l.level));
          else expect(l.value, `${n.id} lv${l.level}`).toBeTruthy();
        }
      }
  });
});
