/**
 * Équipement Chaos (B80, patch 1.4.23) sur la donnée RÉELLE : les attendus se
 * lisent dans `chaos-reactor.json` / `chaos-module.json`, jamais recopiés ; les
 * valeurs en commentaire sont celles du jour, pour le lecteur.
 */
import { describe, expect, it } from 'vitest';
import { getGems } from '@/lib/data/gems';
import { getCatalogEntry } from '@/lib/data/items';
import {
  allEquipmentSlugs,
  getChaosTabView,
  getGemsTabView,
  getEquipmentDetail,
} from '@/lib/data/equipment-detail';
import {
  getAstralPrisms,
  getChaosModuleFile,
  getChaosModules,
  getChaosReactorFile,
  getChaosReactors,
  moduleEffectValue,
} from '@/lib/data/equipment-chaos';

const REACTORS = getChaosReactors();
const MODULES = getChaosModules();
const POOLS = getChaosReactorFile().pools;

const detail = (slug: string) => {
  const m = getEquipmentDetail(slug, 'en');
  if (!m?.chaos) throw new Error(`fiche Chaos ${slug} introuvable`);
  return m.chaos;
};

describe('Chaos — slugs', () => {
  it('chaque Reactor et chaque Module a un slug, unique dans tout /equipment', () => {
    const all = allEquipmentSlugs();
    expect(new Set(all).size).toBe(all.length);
    for (const x of [...REACTORS, ...MODULES]) expect(all).toContain(x.slug);
  });

  it('les homonymes « Chaos Reactor » se départagent par le grade, puis -fixed', () => {
    const homonyms = REACTORS.filter((r) => r.name.en === 'Chaos Reactor');
    expect(homonyms.length).toBeGreaterThan(1);
    expect(new Set(homonyms.map((r) => r.slug)).size).toBe(homonyms.length);
    // Aujourd'hui : chaos-reactor-legendary, chaos-reactor-epic, chaos-reactor-epic-fixed.
    for (const r of homonyms) {
      expect(r.slug).toMatch(r.grade === 'unique' ? /-legendary/ : /-epic/);
      expect(r.slug.endsWith('-fixed')).toBe(r.fixed);
    }
  });

  it('un nom unique garde le slug nu (Starter Reactor)', () => {
    const starter = REACTORS.find((r) => r.name.en.startsWith('Starter'));
    expect(starter?.slug).toBe('starter-reactor-ver-1-0');
  });
});

describe('Chaos — fiche Reactor', () => {
  it('Reactor à pool tiré : un bloc pour ses lignes au même pool, options groupées par stat', () => {
    const item = REACTORS.find((r) => r.grade === 'unique' && !r.fixed)!;
    const pool = POOLS[item.optionGroups[0]];
    const blocks = detail(item.slug).reactorLines!;
    // 300000 : trois lignes, toutes au pool 32000.
    expect(blocks).toHaveLength(new Set(item.optionGroups).size);
    expect(blocks[0].lines).toEqual(item.optionGroups.map((_, i) => i + 1));
    expect(blocks[0].fixed).toBe(false);

    // Stat simple : plage du rang le plus faible au plus fort (ATK% 2% → 20%).
    const atk = pool.filter((o) => o.kind === 'stat' && o.stat === 'atk');
    const weak = atk.reduce((a, b) => (b.grade > a.grade ? b : a));
    const strong = atk.reduce((a, b) => (b.grade < a.grade ? b : a));
    const row = blocks[0].rows.find((r) => r.kind === 'stat' && r.key === 'ATK%')!;
    expect(row).toMatchObject({
      gradeMin: strong.grade,
      gradeMax: weak.grade,
      low: weak.display,
      high: strong.display,
      elements: [],
    });

    // Bonus élémentaire : une ligne par stat, ses éléments listés (5).
    const elemBoost = pool.filter((o) => o.kind === 'element' && o.stat === 'damage_boost');
    const elemRow = blocks[0].rows.find((r) => r.kind === 'element' && r.key === 'DMG UP%')!;
    expect(new Set(elemRow.elements)).toEqual(new Set(elemBoost.map((o) => o.element)));

    // Chaque option du pool est couverte par une ligne affichée.
    const covered = blocks[0].rows.reduce(
      (n, r) => n + (r.elements.length || 1) * (r.gradeMax - r.gradeMin + 1),
      0,
    );
    expect(covered).toBe(pool.length);
  });

  it('Reactor à lignes fixes : un bloc fixe par ligne, la valeur de son option unique', () => {
    const item = REACTORS.find((r) => r.grade === 'rare' && r.fixed)!;
    const blocks = detail(item.slug).reactorLines!;
    expect(blocks).toHaveLength(item.optionGroups.length);
    item.optionGroups.forEach((g, i) => {
      const [opt] = POOLS[g];
      expect(blocks[i]).toMatchObject({ lines: [i + 1], fixed: true });
      expect(blocks[i].rows).toHaveLength(1);
      expect(blocks[i].rows[0].low).toBe(opt.display);
      expect(blocks[i].rows[0].high).toBe(opt.display);
    });
  });
});

describe('Chaos — fiche Module', () => {
  it('effets du Module Legendary : valeur à chaque niveau, lue dans le texte du jeu', () => {
    const item = MODULES.find((m) => m.grade === 'unique' && m.class === 'striker' && !m.fixed)!;
    const group = getChaosModuleFile().groups[item.optionGroup];
    const chaos = detail(item.slug);
    expect(chaos.effectTitle).toBe(getChaosModuleFile().effectTitle.en);
    const effects = chaos.moduleEffects!;
    expect(effects).toHaveLength(new Set(group.map((o) => o.effect)).size);
    for (const e of effects) {
      const lines = group.filter((o) => o.effect === e.effect).sort((a, b) => a.level - b.level);
      expect(e.levels.map((l) => l.level)).toEqual(lines.map((o) => o.level));
      expect(e.levels.map((l) => l.value)).toEqual(lines.map((o) => moduleEffectValue(o.desc.en)));
      expect(e.desc).toBe(lines[0].desc.en);
    }
    // Aujourd'hui : « Increases Ultimate Skill damage by 50% » au Lv.1, 5% au Lv.10.
    expect(effects[0].levels[0].value).toMatch(/%$/);
  });

  it('Module Epic à effet fixe : un seul effet, à son niveau du jeu', () => {
    const item = MODULES.find((m) => m.fixed && m.grade === 'rare')!;
    const [opt] = getChaosModuleFile().groups[item.optionGroup];
    const effects = detail(item.slug).moduleEffects!;
    expect(effects).toHaveLength(1);
    expect(effects[0].levels).toEqual([
      { level: opt.level, value: moduleEffectValue(opt.desc.en) },
    ]);
  });

  it('moduleEffectValue lit le premier segment coloré, sinon rend le texte', () => {
    expect(moduleEffectValue('Deals <color=#0D99DA>2.7%</color> of Max HP.')).toBe('2.7%');
    expect(moduleEffectValue('No value')).toBe('No value');
  });
});

describe('onglets Chaos et gemmes de /equipment', () => {
  it('Chaos : tous les Reactors puis tous les Modules, en lignes de carte', () => {
    const rows = getChaosTabView('en', { random: 'Random', lv: 'Lv.' });
    const nR = getChaosReactorFile().items.length;
    expect(rows).toHaveLength(nR + getChaosModuleFile().items.length);
    expect(rows.slice(0, nR).every((r) => r.classLimits.length === 0)).toBe(true);
    expect(rows.slice(nR).every((r) => r.classLimits.length === 1)).toBe(true);
    // Reactor à pool tiré : « Random ×3 » ; à lignes fixes : stat + valeur.
    const legendary = rows.find((r) => r.slug === 'chaos-reactor-legendary')!;
    expect(legendary.effects).toEqual([{ label: 'Random ×3', texts: [] }]);
    const starter = rows.find((r) => r.slug === 'starter-reactor-ver-1-0')!;
    expect(starter.effects.every((e) => !e.label && e.texts.length === 1)).toBe(true);
  });

  it('gemmes : une cellule par gemme (type × rang), nom et icône du catalogue', () => {
    const { gems } = getGemsTabView('en', (c) => c);
    const cells = gems.rows.flatMap((r) => r.cells).filter(Boolean);
    // Aujourd'hui : 54 gemmes, 9 types × 6 rangs.
    expect(cells).toHaveLength(Object.keys(getGems()).length);
    const atk1 = cells.find((c) => c!.id === '15001')!;
    expect(atk1.name).toBe(getCatalogEntry('15001')!.name.en);
    expect(atk1.icon).toBe(getCatalogEntry('15001')!.icon);
    // `v` en dixièmes quand `ap` = OAT_RATE (ATK 3 → 0.3%).
    const raw = getGems()['15001'].v;
    expect(atk1.value).toBe(`${raw / 10}%`);
  });

  it('gemmes : un prisme par cellule, sous les gemmes', () => {
    const view = getGemsTabView('en', (c) => c);
    const cells = view.prisms.flatMap((t) => t.rows.flatMap((r) => r.cells)).filter(Boolean);
    expect(cells).toHaveLength(new Set(cells.map((c) => c!.id)).size);
    // Aujourd'hui : 4 Reactors, 16 Modules, 60 prismes (2 contenus × 6 stats × 5 éléments).
    expect(cells).toHaveLength(getAstralPrisms().prisms.length);
  });
});
