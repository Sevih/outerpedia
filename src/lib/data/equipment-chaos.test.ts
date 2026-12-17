/**
 * Équipement Chaos (B80, patch 1.4.23) sur la donnée RÉELLE : les attendus se
 * lisent dans `chaos-reactor.json` / `chaos-module.json`, jamais recopiés ; les
 * valeurs en commentaire sont celles du jour, pour le lecteur.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gamedata } from '@/../datagen/lib/paths';
import { getGems } from '@/lib/data/gems';
import { getCatalogEntry } from '@/lib/data/items';
import {
  allEquipmentSlugs,
  getChaosTabView,
  getGemsTabView,
  getEquipmentDetail,
  moduleEffectViews,
} from '@/lib/data/equipment-detail';
import {
  getAstralPrisms,
  getChaosModuleFile,
  getChaosModules,
  getChaosReactorFile,
  getChaosReactors,
  moduleEffectValue,
  OPTION_GRADE_TEXT,
  optionGradeText,
} from '@/lib/data/equipment-chaos';

const REACTORS = getChaosReactors();
const MODULES = getChaosModules();
const POOLS = getChaosReactorFile().pools;

/**
 * `grade` (rang affiché) ajouté aux options de Module le 17/12/2026 : les cas qui
 * le lisent attendent la promotion de `chaos-module.json`, puis tournent toujours.
 */
const MODULE_GRADES = Object.values(getChaosModuleFile().groups)
  .flat()
  .every((o) => 'grade' in o);

/** Lettre seule d'un libellé de rang (« <color=…>SSS</color> » → « SSS »). */
const letter = (grade: string) => grade.replace(/<[^>]*>/g, '');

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
    // Rangs de tirage, du plus faible au plus fort (comme les effets de Module).
    expect(row.ranks).toEqual(
      [...atk]
        .sort((a, b) => b.grade - a.grade)
        .map((o) => ({ rank: o.grade, grade: optionGradeText(o.grade), value: o.display })),
    );
    expect(row.ranks[0]).toMatchObject({ rank: 10, value: '2%' });
    expect(letter(row.ranks[0].grade)).toBe('E');
    expect(row.ranks.at(-1)).toMatchObject({ rank: 1, value: '20%' });
    expect(letter(row.ranks.at(-1)!.grade)).toBe('SSS');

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
    expect(blocks[0].rows.reduce((n, r) => n + (r.elements.length || 1) * r.ranks.length, 0)).toBe(
      pool.length,
    );
  });

  it("Reactor Epic à pool tiré : seulement les rangs du pool (aujourd'hui 10 → 6)", () => {
    const item = REACTORS.find((r) => r.grade === 'rare' && !r.fixed)!;
    const pool = POOLS[item.optionGroups[0]];
    const grades = [...new Set(pool.map((o) => o.grade))].sort((a, b) => b - a);
    const rows = detail(item.slug).reactorLines![0].rows;
    for (const r of rows) expect(r.ranks.map((x) => x.rank)).toEqual(grades);
    expect(grades).toEqual([10, 9, 8, 7, 6]);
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
      expect(blocks[i].rows[0].ranks).toEqual([
        { rank: opt.grade, grade: optionGradeText(opt.grade), value: opt.display },
      ]);
    });
  });
});

describe('Chaos — fiche Module', () => {
  it('effets du Module Legendary : valeur à chaque rang de tirage, du plus faible au plus fort', () => {
    const item = MODULES.find((m) => m.grade === 'unique' && m.class === 'striker' && !m.fixed)!;
    const group = getChaosModuleFile().groups[item.optionGroup];
    const chaos = detail(item.slug);
    expect(chaos.effectTitle).toBe(getChaosModuleFile().effectTitle.en);
    const effects = chaos.moduleEffects!;
    expect(effects).toHaveLength(new Set(group.map((o) => o.effect)).size);
    for (const e of effects) {
      // Legendary : `level` = rang (`OptionGrade`), 1 = le plus fort ET le plus rare.
      const lines = group.filter((o) => o.effect === e.effect).sort((a, b) => b.level - a.level);
      expect(e.ranks.map((r) => r.rank)).toEqual(lines.map((o) => o.level));
      expect(e.ranks.map((r) => r.value)).toEqual(lines.map((o) => moduleEffectValue(o.desc.en)));
      // Texte du jeu au rang le plus fort (max roll), sans plage.
      expect(e.desc).toBe(lines[lines.length - 1].desc.en);
      expect(e.desc).not.toContain('→');
    }
    // Aujourd'hui (groupe 33000) : rang 10 = +5 % (poids 750), rang 1 = +50 % (poids 25).
    expect(effects[0].ranks[0]).toMatchObject({ rank: 10, value: '5%' });
    expect(effects[0].ranks.at(-1)).toMatchObject({ rank: 1, value: '50%' });
    const w = (lv: number) => group.find((o) => o.effect === effects[0].effect && o.level === lv)!;
    expect(w(1).weight).toBeLessThan(w(10).weight);
  });

  it('le rang affiché vient de `grade`, pas de `level`', () => {
    const item = MODULES.find((m) => m.grade === 'rare' && !m.fixed)!;
    const options = item.options.map((o) => ({ ...o, grade: o.level + 5 }));
    for (const e of moduleEffectViews({ ...item, options }, 'en')) {
      expect(e.ranks.map((r) => r.rank)).toEqual([10, 9, 8, 7, 6]);
      expect(e.ranks.map((r) => letter(r.grade))).toEqual(['E', 'D', 'C', 'B', 'A']);
    }
  });

  it.skipIf(!MODULE_GRADES)(
    'Module Epic à effets tirés : de E à A, aux valeurs du Legendary',
    () => {
      for (const item of MODULES.filter((m) => m.grade === 'rare' && !m.fixed)) {
        const legendary = MODULES.find(
          (m) => m.grade === 'unique' && !m.fixed && m.class === item.class,
        )!;
        const strong = new Map(
          detail(legendary.slug).moduleEffects!.map((e) => [e.effect, e.ranks] as const),
        );
        for (const e of detail(item.slug).moduleEffects!) {
          expect(
            e.ranks.map((r) => letter(r.grade)),
            item.slug,
          ).toEqual(['E', 'D', 'C', 'B', 'A']);
          // Même rang, même valeur que sur le Legendary de la classe.
          expect(e.ranks, item.slug).toEqual(strong.get(e.effect)!.slice(0, 5));
        }
      }
    },
  );

  it.skipIf(!MODULE_GRADES)('Module à effet fixe : un seul effet, à son rang du jeu', () => {
    const fixed = MODULES.filter((m) => m.fixed);
    expect(fixed.length).toBeGreaterThan(0);
    for (const item of fixed) {
      const [opt] = getChaosModuleFile().groups[item.optionGroup];
      const effects = detail(item.slug).moduleEffects!;
      expect(effects, item.slug).toHaveLength(1);
      expect(effects[0].ranks, item.slug).toEqual([
        {
          rank: opt.grade,
          grade: optionGradeText(opt.grade),
          value: moduleEffectValue(opt.desc.en),
        },
      ]);
      expect(effects[0].desc, item.slug).toBe(opt.desc.en);
    }
    // Aujourd'hui : Starter Module rang 6 (A), Modules Epic fixes rang 7 (B).
    const starter = fixed.find((m) => m.grade === 'unique')!;
    expect(letter(detail(starter.slug).moduleEffects![0].ranks[0].grade)).toBe('A');
  });

  it('moduleEffectValue lit le premier segment coloré, sinon rend le texte', () => {
    expect(moduleEffectValue('Deals <color=#0D99DA>2.7%</color> of Max HP.')).toBe('2.7%');
    expect(moduleEffectValue('No value')).toBe('No value');
  });
});

describe('onglets Chaos et gemmes de /equipment', () => {
  it('Chaos : tous les Reactors puis tous les Modules, en lignes de carte', () => {
    const rows = getChaosTabView('en', { atRandom: '{n} at random' });
    const nR = getChaosReactorFile().items.length;
    expect(rows).toHaveLength(nR + getChaosModuleFile().items.length);
    expect(rows.slice(0, nR).every((r) => r.classLimits.length === 0)).toBe(true);
    expect(rows.slice(nR).every((r) => r.classLimits.length === 1)).toBe(true);
    // Reactor à pool tiré : « 3 at random », comme sa fiche ; à lignes fixes : stat + valeur.
    const legendary = rows.find((r) => r.slug === 'chaos-reactor-legendary')!;
    // puis chaque option possible à sa valeur max, éléments pour les options élémentaires.
    expect(legendary.effects[0]).toEqual({ label: '3 at random', texts: [] });
    const epic = rows.find((r) => r.slug === 'chaos-reactor-epic')!;
    expect(epic.effects[0]).toEqual({ label: '2 at random', texts: [] });
    const lines = legendary.effects.slice(1);
    expect(lines).toHaveLength(detail('chaos-reactor-legendary').reactorLines![0].rows.length);
    expect(lines).toContainEqual({ texts: ['ATK% 20%'] });
    const elem = lines.find((e) => e.elements && e.texts[0] === 'DMG UP% 40%')!;
    expect(elem.elements).toHaveLength(5);
    const starter = rows.find((r) => r.slug === 'starter-reactor-ver-1-0')!;
    expect(starter.effects.every((e) => !e.label && e.texts.length === 1)).toBe(true);
    // Module : le texte du jeu au rang le plus fort, sans étiquette de rang ni plage.
    const moduleLines = rows.slice(nR).flatMap((r) => r.effects);
    expect(moduleLines.every((e) => !e.label && e.texts.length === 1)).toBe(true);
    expect(moduleLines.some((e) => e.texts[0].includes('→'))).toBe(false);
    expect(
      rows.flatMap((r) => r.effects.flatMap((e) => e.texts)).some((t) => t.includes('→')),
    ).toBe(false);
    const striker = rows.find((r) => r.slug === 'chaos-module-striker-legendary')!;
    expect(striker.effects[0].texts[0]).toContain('50%');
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

  it('prismes : valeur selon la stat et la taille de chaîne seulement (élément et contenu sans effet)', () => {
    const file = getAstralPrisms();
    for (const p of file.prisms) {
      const ref = file.prisms.find((x) => x.stat === p.stat)!;
      expect(file.buffs[p.buffId].map((l) => l.display)).toEqual(
        file.buffs[ref.buffId].map((l) => l.display),
      );
    }
  });

  it('prismes : UNE ligne par effet, trois valeurs (×1, chaîne de 2, chaîne de 3)', () => {
    const { prisms } = getGemsTabView('en', (c) => c);
    const stats = new Set(getAstralPrisms().prisms.map((p) => p.stat));
    expect(prisms.rows).toHaveLength(stats.size);
    expect(prisms.rows.map((r) => r.effect)).toEqual([
      'Smite',
      'Iron Wall',
      'Amplification',
      'Buffer',
      'Vitality',
      'Swiftness',
    ]);
    // Aujourd'hui : 5 % seul, 6,2 % en chaîne de 2 (×1,25), 7,5 % en chaîne de 3 (×1,5).
    expect(prisms.rows.find((r) => r.stat === 'atk')!.values).toEqual(['5%', '6.2%', '7.5%']);
    expect(prisms.rows.every((r) => r.values.length === 3)).toBe(true);
  });

  it('prismes : légende, une série par contenu, un prisme par élément', () => {
    const { prisms } = getGemsTabView('en', (c) => `T:${c}`);
    expect(prisms.series.map((s) => s.title)).toEqual(['T:singularity', 'T:chaosRift']);
    expect(prisms.series[0].items.map((i) => i.name)).toEqual([
      'Crimson Dimension',
      'Azure Dimension',
      'Jade Dimension',
      'Platinum Dimension',
      'Stormcloud Dimension',
    ]);
    expect(prisms.series[1].items.map((i) => i.name)).toEqual([
      'Crimson Chaos',
      'Azure Chaos',
      'Jade Chaos',
      'Platinum Chaos',
      'Stormcloud Chaos',
    ]);
    // Aujourd'hui : 60 prismes = 6 effets × 5 éléments × 2 contenus.
    const perEffect = prisms.series.reduce((n, s) => n + s.items.length, 0);
    expect(prisms.rows.length * perEffect).toBe(getAstralPrisms().prisms.length);
  });

  it("prismes : une icône par élément et par série, celle des données (l'effet ne la change pas)", () => {
    const file = getAstralPrisms();
    const { prisms } = getGemsTabView('en', (c) => c);
    const icons = prisms.series.flatMap((s) => s.items.map((i) => i.icon));
    // Aujourd'hui : 10 icônes, TI_Prism_<Fire|Water|Earth|Light|Dark>_<Singularity|Chaos_Rift>.
    expect(new Set(icons).size).toBe(icons.length);
    expect(new Set(icons)).toEqual(new Set(file.prisms.map((p) => p.icon)));
    for (const s of prisms.series)
      for (const it of s.items)
        for (const p of file.prisms.filter(
          (x) => x.content === s.content && x.element === it.element,
        ))
          expect(p.icon).toBe(it.icon);
  });

  it("prismes : nom d'effet et de série coupés au séparateur du jeu (jp « ： »)", () => {
    const { prisms } = getGemsTabView('jp', (c) => c);
    expect(prisms.rows[0].effect).toBe('強打');
    expect(prisms.series[0].items[0].name).toBe('深紅の次元');
  });
});

describe('Chaos — lettres de rang du jeu', () => {
  it('rang 1 = SSS … rang 10 = E, du plus fort au plus faible', () => {
    expect(Object.keys(OPTION_GRADE_TEXT).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(Object.values(OPTION_GRADE_TEXT).map(letter)).toEqual([
      'SSS',
      'SS',
      'S',
      'AAA',
      'AA',
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
    expect(optionGradeText(11)).toBe('11');
  });

  // Copie de TextSystem `SYS_SPECIAL_EQUIP_OPTION_GRADE_{n}` (texte de `GradeText`
  // dans le client) : vérifiée contre le jeu quand ses données sont là.
  const TEXT = gamedata('parsed/TextSystem.json');
  it.skipIf(!existsSync(TEXT))('identique à TextSystem, dans les six langues', () => {
    const rows = (JSON.parse(readFileSync(TEXT, 'utf8')) as { rows: Record<string, string>[] })
      .rows;
    for (const [n, text] of Object.entries(OPTION_GRADE_TEXT)) {
      const row = rows.find((r) => r.ID === `SYS_SPECIAL_EQUIP_OPTION_GRADE_${n}`)!;
      for (const col of ['English', 'French', 'Spanish', 'Japanese', 'Korean', 'China_Simplified'])
        expect(row[col]).toBe(text);
    }
  });
});
