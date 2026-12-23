/**
 * Tests de la logique de PROMOTION (`promote.ts`) — la partie la plus
 * destructive du datagen : l'apply réécrit `data/generated` (le committé).
 * On vérifie donc les invariants qui protègent la donnée validée :
 *   - RÉTENTION : une entité déjà validée n'est JAMAIS supprimée par l'apply ;
 *   - GARDE PERSO : un perso non intégré (clé absente du `characters.json`
 *     validé) ne part JAMAIS avec une promotion — écarté, ou promotion refusée ;
 *     ni un skill NEUF qu'aucun perso promu ne liste (garde skills) ;
 *   - STABILITÉ : re-lancer l'apply ne produit aucun diff (idempotence) ;
 *   - `--only` : rien d'autre que les fichiers cités n'est touché ;
 *   - ORPHELINS : signalés (jamais supprimés), archive de boss exclue.
 *
 * Tout tourne sur des dossiers temporaires via les chemins injectables de
 * `promote()` — les vrais `data/extracted` / `data/generated` ne sont pas lus.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatJson } from './lib/json';
import {
  RETAIN_CATALOGS,
  applyCatalogRetention,
  applyRetention,
  completeLangDicts,
  promote,
  stripUnintegratedCharacters,
  stripUnlistedSkills,
} from './promote';
import { emptyDict } from './lib/lang';

let src: string;
let dst: string;

beforeEach(() => {
  src = mkdtempSync(join(tmpdir(), 'promote-src-'));
  dst = mkdtempSync(join(tmpdir(), 'promote-dst-'));
  // La sortie console de promote (écran de revue) n'est pas l'objet des tests.
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  rmSync(src, { recursive: true, force: true });
  rmSync(dst, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** Écrit un JSON au format CANONIQUE (celui de build/promote) dans `dir`. */
async function put(dir: string, rel: string, data: unknown): Promise<void> {
  const path = join(dir, rel);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, await formatJson(data));
}

const read = (dir: string, rel: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(dir, rel), 'utf8')) as Record<string, unknown>;

describe('applyRetention — cœur pur de la rétention', () => {
  it('réinjecte les clés validées absentes de la proposition, en fin, MARQUÉES retired', () => {
    const committed = { old: { hp: 1 }, kept: { hp: 2 } };
    const extracted = { kept: { hp: 3 }, fresh: { hp: 4 } };
    const { merged, retained } = applyRetention(committed, extracted);
    expect(retained).toEqual(['old']);
    // La proposition fait foi pour les clés communes ; les retenues arrivent APRÈS
    // (ordre stable → diff git minimal), estampillées archives (`retired`).
    expect(Object.keys(merged)).toEqual(['kept', 'fresh', 'old']);
    expect(merged.kept).toEqual({ hp: 3 });
    expect(merged.old).toEqual({ hp: 1, retired: true });
  });

  it('ne retient rien quand la proposition couvre tout le validé', () => {
    const { merged, retained } = applyRetention({ a: 1 }, { a: 2, b: 3 });
    expect(retained).toEqual([]);
    expect(merged).toEqual({ a: 2, b: 3 });
  });

  it('marquage idempotent ; une entité REVENUE dans la proposition perd son flag', () => {
    // Archive déjà marquée, toujours absente → re-marquée à l'identique.
    const again = applyRetention({ old: { hp: 1, retired: true } }, { fresh: { hp: 4 } });
    expect(again.merged.old).toEqual({ hp: 1, retired: true });
    // L'entité réapparaît dans l'extraction → la proposition fait foi (sans flag).
    const back = applyRetention({ old: { hp: 1, retired: true } }, { old: { hp: 5 } });
    expect(back.retained).toEqual([]);
    expect(back.merged.old).toEqual({ hp: 5 });
  });

  it('une valeur retenue NON-objet passe telle quelle (pas de marquage possible)', () => {
    const { merged } = applyRetention({ n: 7 }, {});
    expect(merged.n).toBe(7);
  });

  it('complète à VIDE les langues apparues depuis, dans les dicts retenus seulement', () => {
    // Entité produite avant le 23/09/2026 : 4 langues. Le validé ne doit porter
    // qu'UNE forme de LangDict — sinon le JSON committé ne compile plus.
    const old = { name: { en: 'Ragnakeus', jp: 'ラグナケウス', kr: '라그나', zh: '拉格' }, hp: 1 };
    const { merged } = applyRetention({ old }, { fresh: { hp: 4 } });
    expect(merged.old).toEqual({
      name: { ...emptyDict(), en: 'Ragnakeus', jp: 'ラグナケウス', kr: '라그나', zh: '拉格' },
      hp: 1,
      retired: true,
    });
    // Un objet qui n'a PAS la forme d'un dict de langue est laissé tel quel.
    expect(completeLangDicts({ en: 'x', level: 3 })).toEqual({ en: 'x', level: 3 });
    expect(completeLangDicts({ jp: 'x' })).toEqual({ jp: 'x' }); // sans `en` : pas un dict
    expect(completeLangDicts([{ desc: { en: 'a' } }])).toEqual([
      { desc: { ...emptyDict(), en: 'a' } },
    ]);
  });
});

describe('promote — rétention à l’apply', () => {
  it('ne supprime JAMAIS une entité validée absente de la proposition (monsters.json)', async () => {
    await put(dst, 'monsters.json', { boss_old: { name: 'Old' }, boss_shared: { name: 'v1' } });
    await put(src, 'monsters.json', { boss_shared: { name: 'v2' }, boss_new: { name: 'New' } });

    const res = await promote({ src, dst, apply: true });

    const out = read(dst, 'monsters.json');
    // La clé retenue survit (marquée archive), la commune est mise à jour, la
    // nouvelle entre.
    expect(out.boss_old).toEqual({ name: 'Old', retired: true });
    expect(out.boss_shared).toEqual({ name: 'v2' });
    expect(out.boss_new).toEqual({ name: 'New' });
    // Et la rétention est signalée dans l'écran de revue.
    expect(res.diffs.join('\n')).toContain('1 retenue(s), jamais supprimées');
  });

  it('applique la rétention à tous les fichiers RETAIN_ENTITIES', async () => {
    for (const rel of ['monster-skills.json', 'encounters.json']) {
      await put(dst, rel, { kept_key: { v: 1 } });
      await put(src, rel, { other: { v: 2 } });
    }
    await promote({ src, dst, apply: true });
    expect(read(dst, 'monster-skills.json').kept_key).toEqual({ v: 1, retired: true });
    expect(read(dst, 'encounters.json').kept_key).toEqual({ v: 1, retired: true });
  });

  it('supprime bien les clés des fichiers SANS rétention (glossaires & co)', async () => {
    // Contre-épreuve : la rétention est une exception, pas le régime général.
    await put(dst, 'glossary.json', { gone: 1, kept: 2 });
    await put(src, 'glossary.json', { kept: 2 });
    await promote({ src, dst, apply: true });
    expect(read(dst, 'glossary.json')).toEqual({ kept: 2 });
  });
});

describe('applyCatalogRetention — cœur pur de la rétention de catalogue', () => {
  const WP = RETAIN_CATALOGS['wallpapers.json'];
  const BGM = RETAIN_CATALOGS['bgm_mapping.json'];
  /** Garde-fous « tout est sur R2, aucun perso non intégré » (le cas nominal). */
  const open = { hosted: () => true, unreleased: () => false };

  it('réinjecte en fin de liste les wallpapers retirés du jeu, MARQUÉS retired', () => {
    const committed = {
      'Full:Events': [
        { f: 'T_Event_BG_001', w: 2048, h: 1024 },
        { f: 'T_Event_BG_015', w: 2048, h: 1024 },
      ],
      Banner: [{ f: 'T_Banner_A', w: 1, h: 1 }],
    };
    const extracted = {
      'Full:Events': [
        { f: 'T_Event_BG_001', w: 2048, h: 1024 },
        { f: 'T_Event_BG_099', w: 2048, h: 1024 },
      ],
      Banner: [{ f: 'T_Banner_A', w: 1, h: 1 }],
    };
    const { merged, retained, dropped } = applyCatalogRetention(committed, extracted, WP, open);
    expect(retained).toEqual(['Full:Events/T_Event_BG_015']);
    expect(dropped).toEqual([]);
    // La proposition fait foi ; la retenue arrive APRÈS, estampillée archive.
    expect((merged as Record<string, unknown[]>)['Full:Events']).toEqual([
      { f: 'T_Event_BG_001', w: 2048, h: 1024 },
      { f: 'T_Event_BG_099', w: 2048, h: 1024 },
      { f: 'T_Event_BG_015', w: 2048, h: 1024, retired: true },
    ]);
    expect((merged as Record<string, unknown[]>).Banner).toEqual(committed.Banner);
  });

  it('ne retient PAS une entrée dont le fichier n’est pas sur R2 (lien mort)', () => {
    const committed = {
      Banner: [
        { f: 'T_Banner_A', w: 1, h: 1 },
        { f: 'T_Banner_B', w: 1, h: 1 },
      ],
    };
    const extracted = { Banner: [{ f: 'T_Banner_A', w: 1, h: 1 }] };
    const hosted = (key: string) => key === 'images/download/Banner/T_Banner_A.webp';
    const { merged, retained, dropped } = applyCatalogRetention(committed, extracted, WP, {
      ...open,
      hosted,
    });
    expect(retained).toEqual([]);
    expect(dropped).toEqual(['Banner/T_Banner_B (absent de R2)']);
    expect(merged).toEqual(extracted);
  });

  it('ne retient PAS l’asset d’un perso non intégré (c’est le filtre, pas le jeu, qui l’a sorti)', () => {
    const committed = {
      HeroFullArt: [
        { f: 'IMG_3000032', w: 1, h: 1 },
        { f: 'IMG_2710005', w: 1, h: 1 },
      ],
    };
    const extracted = { HeroFullArt: [{ f: 'IMG_2000001', w: 1, h: 1 }] };
    const { merged, retained, dropped } = applyCatalogRetention(committed, extracted, WP, {
      ...open,
      unreleased: (stem) => stem === 'IMG_2710005',
    });
    expect(retained).toEqual(['HeroFullArt/IMG_3000032']);
    expect(dropped).toEqual(['HeroFullArt/IMG_2710005 (perso non intégré)']);
    expect((merged as Record<string, unknown[]>).HeroFullArt).toEqual([
      { f: 'IMG_2000001', w: 1, h: 1 },
      { f: 'IMG_3000032', w: 1, h: 1, retired: true },
    ]);
  });

  it('cherche le bon fichier R2 : HeroFullArt réutilise les full-arts, Full:* partage `Full`', () => {
    const seen: string[] = [];
    const hosted = (key: string) => (seen.push(key), true);
    applyCatalogRetention(
      {
        HeroFullArt: [{ f: 'IMG_3000032', w: 1, h: 1 }],
        'Full:Scenario': [{ f: 'T_ScenarioCG_A0106', w: 1, h: 1 }],
        Cutin: [{ f: 'T_CutIn_2000001', w: 1, h: 1 }],
      },
      {
        HeroFullArt: [{ f: 'x', w: 1, h: 1 }],
        'Full:Scenario': [{ f: 'x', w: 1, h: 1 }],
        Cutin: [{ f: 'x', w: 1, h: 1 }],
      },
      WP,
      { hosted, unreleased: () => false },
    );
    expect(seen).toEqual([
      'images/characters/full/IMG_3000032.webp',
      'images/download/Full/T_ScenarioCG_A0106.webp',
      'images/download/Cutin/T_CutIn_2000001.webp',
    ]);
  });

  it('une version archivée `@n` de HeroFullArt vit dans le namespace wallpaper', () => {
    const seen: string[] = [];
    applyCatalogRetention(
      { HeroFullArt: [{ f: 'IMG_2000035@1', w: 1, h: 1, retired: true }] },
      { HeroFullArt: [{ f: 'IMG_2000035', w: 1, h: 1 }] },
      WP,
      { hosted: (k) => (seen.push(k), true), unreleased: () => false },
    );
    expect(seen).toEqual(['images/download/HeroFullArt/IMG_2000035@1.webp']);
  });

  it('liste proposée VIDE = pool non scanné : le validé passe tel quel, SANS marquage', () => {
    const committed = { Cutin: [{ f: 'T_CutIn_2000001', w: 1, h: 1 }] };
    const extracted = { Cutin: [] };
    const { merged, retained } = applyCatalogRetention(committed, extracted, WP, open);
    expect(retained).toEqual([]);
    expect(merged).toEqual(committed);
  });

  it('idempotent ; une entrée REVENUE dans la proposition perd son flag', () => {
    const committed = {
      Art: [
        { f: 'T_Demi_1', w: 1, h: 1 },
        { f: 'T_Demi_2', w: 1, h: 1, retired: true },
      ],
    };
    // 1) toujours absente : re-marquée à l'identique.
    const again = applyCatalogRetention(
      committed,
      { Art: [{ f: 'T_Demi_1', w: 1, h: 1 }] },
      WP,
      open,
    );
    expect(again.merged).toEqual(committed);
    // 2) revenue : la proposition fait foi, plus de flag.
    const back = applyCatalogRetention(
      committed,
      {
        Art: [
          { f: 'T_Demi_1', w: 1, h: 1 },
          { f: 'T_Demi_2', w: 1, h: 1 },
        ],
      },
      WP,
      open,
    );
    expect(back.retained).toEqual([]);
    expect((back.merged as Record<string, unknown[]>).Art).toEqual([
      { f: 'T_Demi_1', w: 1, h: 1 },
      { f: 'T_Demi_2', w: 1, h: 1 },
    ]);
  });

  it('bgm_mapping.json (tableau nu) : piste retirée retenue en fin, clé R2 `audio/bgm/<file>.mp3`', () => {
    const committed = [
      { file: 'Battle_01', name: 'Battle 01', size: 1, duration: 60 },
      { file: 'Lobby_Old', name: 'Old Lobby', size: 1, duration: 60 },
    ];
    const extracted = [
      { file: 'Battle_01', name: 'Battle 01', size: 1.1, duration: 61 },
      { file: 'Battle_09', name: 'Battle 09', size: 1, duration: 60 },
    ];
    const seen: string[] = [];
    const { merged, retained } = applyCatalogRetention(committed, extracted, BGM, {
      hosted: (k) => (seen.push(k), true),
      unreleased: () => false,
    });
    expect(seen).toEqual(['audio/bgm/Lobby_Old.mp3']);
    expect(retained).toEqual(['Lobby_Old']);
    expect(merged).toEqual([
      ...extracted,
      { file: 'Lobby_Old', name: 'Old Lobby', size: 1, duration: 60, retired: true },
    ]);
  });
});

describe('promote — rétention de catalogue à l’apply', () => {
  const guards = { hosted: () => true, unreleased: () => false };

  it('ne supprime JAMAIS un wallpaper validé que le jeu a retiré (wallpapers.json)', async () => {
    await put(dst, 'wallpapers.json', {
      Banner: [
        { f: 'A', w: 1, h: 1 },
        { f: 'B', w: 1, h: 1 },
      ],
    });
    await put(src, 'wallpapers.json', {
      Banner: [
        { f: 'A', w: 1, h: 1 },
        { f: 'C', w: 1, h: 1 },
      ],
    });
    const res = await promote({ src, dst, apply: true, catalogGuards: guards });
    expect(read(dst, 'wallpapers.json').Banner).toEqual([
      { f: 'A', w: 1, h: 1 },
      { f: 'C', w: 1, h: 1 },
      { f: 'B', w: 1, h: 1, retired: true },
    ]);
    expect(res.diffs.join('\n')).toContain('1 retenue(s), jamais supprimées');
  });

  it('signale dans la revue une entrée retirée NON retenue (absente de R2)', async () => {
    await put(dst, 'bgm_mapping.json', [{ file: 'X', name: 'X', size: 1, duration: 1 }]);
    await put(src, 'bgm_mapping.json', [{ file: 'Y', name: 'Y', size: 1, duration: 1 }]);
    const res = await promote({
      src,
      dst,
      apply: true,
      catalogGuards: { hosted: () => false, unreleased: () => false },
    });
    expect(read(dst, 'bgm_mapping.json')).toEqual([{ file: 'Y', name: 'Y', size: 1, duration: 1 }]);
    expect(res.diffs.join('\n')).toContain('1 retirée(s) NON retenue(s) : X (absent de R2)');
  });

  it('un 2e apply après rétention de catalogue ne voit plus aucun diff', async () => {
    await put(dst, 'wallpapers.json', { Art: [{ f: 'gone', w: 1, h: 1 }] });
    await put(src, 'wallpapers.json', { Art: [{ f: 'new', w: 1, h: 1 }] });
    await promote({ src, dst, apply: true, catalogGuards: guards });
    const again = await promote({ src, dst, apply: true, catalogGuards: guards });
    expect(again.diffs).toEqual([]);
    expect(again.identical).toBe(1);
  });
});

describe('stripUnintegratedCharacters — cœur pur de la garde perso', () => {
  const ids = new Set(['2400015']);

  it('écarte une entrée de record par CLÉ, à toute profondeur (progression.premium)', () => {
    const data = {
      '2000001': { hp: 1 },
      '2400015': { hp: 2 },
      premium: { '2000001': { v: 1 }, '2400015': { v: 2 } },
    };
    expect(stripUnintegratedCharacters(data, ids)).toEqual(['2400015']);
    expect(data).toEqual({ '2000001': { hp: 1 }, premium: { '2000001': { v: 1 } } });
  });

  it('écarte une entrée par VALEUR exacte (slug map, y compris le slug vide)', () => {
    // Le vécu du 28/07 : le perso d'un patch à venir n'a pas encore de nom →
    // `"": "2400015"` dans characters-slug-to-id.json.
    const data = { kanna: '2000118', '': '2400015' };
    expect(stripUnintegratedCharacters(data, ids)).toEqual(['2400015']);
    expect(data).toEqual({ kanna: '2000118' });
  });

  it("ne touche PAS une réf dans un tableau — c'est le verrou aval qui la bloque", () => {
    const data = { banner: { chars: ['2000118', '2400015'] } };
    expect(stripUnintegratedCharacters(data, ids)).toEqual([]);
    expect(data.banner.chars).toEqual(['2000118', '2400015']);
  });

  it('écarte la FICHE entière dont un champ vaut l’id, jamais une fiche amputée', () => {
    const data = {
      // hero-growth.json : une Core Fusion à venir d'un perso déjà sorti.
      fusion: [
        { baseId: '2000003', fusionId: '2700003', levels: [{ level: 1 }] },
        { baseId: '2000020', fusionId: '2400015', levels: [{ level: 1 }] },
      ],
      // items.json : son costume.
      COSTUME_1: { name: { en: 'Known' }, characterId: '2000001' },
      COSTUME_2: { name: { en: 'Upcoming' }, characterId: '2400015' },
    };
    expect(stripUnintegratedCharacters(data, ids)).toEqual(['2400015']);
    expect(data).toEqual({
      fusion: [{ baseId: '2000003', fusionId: '2700003', levels: [{ level: 1 }] }],
      COSTUME_1: { name: { en: 'Known' }, characterId: '2000001' },
    });
  });

  it('ne confond pas un id avec un préfixe (2400015 vs clé 24000151)', () => {
    const data = { '24000151': { skill: true } };
    expect(stripUnintegratedCharacters(data, ids)).toEqual([]);
    expect(data['24000151']).toEqual({ skill: true });
  });
});

describe('promote — garde perso à l’apply', () => {
  /** Proposition + validé minimaux : `2000001` intégré, `2400015` inconnu du validé. */
  async function seed(): Promise<void> {
    await put(dst, 'characters.json', { '2000001': { name: 'K' } });
    await put(src, 'characters.json', {
      '2000001': { name: 'K', hp: 2 },
      '2400015': { name: '' },
    });
  }

  it('écarte le perso non intégré de tous les fichiers promus (clé ET valeur)', async () => {
    await seed();
    await put(src, 'characters-slug-to-id.json', { k: '2000001', '': '2400015' });
    await put(src, 'damage-scaling.json', { '2400015': { dot: true } });

    const res = await promote({ src, dst, apply: true });

    expect(res.strippedCharacters).toEqual(['2400015']);
    expect(Object.keys(read(dst, 'characters.json'))).toEqual(['2000001']);
    expect(read(dst, 'characters-slug-to-id.json')).toEqual({ k: '2000001' });
    expect(read(dst, 'damage-scaling.json')).toEqual({});
    // L'écran de revue nomme l'écarté.
    expect(res.diffs.join('\n')).toContain('non intégré(s) écarté(s) : 2400015');
  });

  it('RETIENT le fichier où une réf survit au retrait — le reste du lot se promeut', async () => {
    await seed();
    // Forme que le retrait générique ne couvre pas : id dans un tableau. Avant
    // le 2026-08-12 c'était un refus TOUT-OU-RIEN : un perso complet datamined
    // avant sa sortie (bagage aux ids insécables) bloquait toute promotion.
    await put(src, 'recruit.json', { banner: { chars: ['2400015'] } });
    await put(src, 'glossary.json', { g: 1 });

    const res = await promote({ src, dst, apply: true });

    expect(res.violations).toEqual(['recruit.json : 2400015']);
    // Le fichier fautif n'est PAS écrit (« jamais publié », à l'octet près)…
    expect(existsSync(join(dst, 'recruit.json'))).toBe(false);
    expect(res.diffs.join('\n')).toContain('RETENU (non promu)');
    // …mais le reste du lot est promu, écartement compris.
    expect(read(dst, 'glossary.json')).toEqual({ g: 1 });
    expect(Object.keys(read(dst, 'characters.json'))).toEqual(['2000001']);
  });

  it('DRY-RUN : une réf survivante AVERTIT sans échouer (pnpm dev doit démarrer)', async () => {
    await seed();
    // Même forme survivante… mais en revue : rien n'allait être écrit —
    // échouer mettrait `pnpm dev` en panne à chaque MAJ avec un nouveau perso,
    // alors que l'admin (servi par le dev) est l'outil qui permet justement de
    // l'intégrer (cas Saeran 2026-08-12).
    await put(src, 'recruit.json', { banner: { chars: ['2400015'] } });

    const res = await promote({ src, dst, apply: false });
    expect(res.violations).toEqual(['recruit.json : 2400015']);
    // Le validé n'a pas bougé (dry-run).
    expect(read(dst, 'characters.json')).toEqual({ '2000001': { name: 'K' } });
    expect(existsSync(join(dst, 'recruit.json'))).toBe(false);
  });

  it('un id embarqué dans un nombre plus long ne déclenche PAS le verrou', async () => {
    await seed();
    // `24000151` est un id DISTINCT qui contient `2400015` en préfixe — les
    // bornes non-chiffre du verrou doivent l'ignorer. Listé par le perso
    // intégré, pour que la garde skills le laisse passer.
    await put(src, 'characters.json', {
      '2000001': { name: 'K', hp: 2, skills: ['24000151'] },
      '2400015': { name: '' },
    });
    await put(src, 'skills.json', { '24000151': { power: 1 } });

    const res = await promote({ src, dst, apply: true });
    expect(read(dst, 'skills.json')).toEqual({ '24000151': { power: 1 } });
    expect(res.strippedCharacters).toEqual(['2400015']);
  });

  it('sans characters.json validé (bootstrap), aucune garde — rien à comparer', async () => {
    await put(src, 'characters.json', { '2400015': { name: '' } });
    await promote({ src, dst, apply: true });
    expect(Object.keys(read(dst, 'characters.json'))).toEqual(['2400015']);
  });

  it('idempotent : un 2e apply après écartement ne voit plus aucun diff', async () => {
    await seed();
    await promote({ src, dst, apply: true });
    const second = await promote({ src, dst, apply: true });
    expect(second.diffs).toHaveLength(0);
    // L'écarté reste signalé à chaque run (l'écran de revue doit le dire).
    expect(second.strippedCharacters).toEqual(['2400015']);
  });
});

describe('stripUnlistedSkills — cœur pur de la garde skills', () => {
  it('écarte une clé neuve non listée ; garde la listée et la déjà validée', () => {
    const skills = { '1': { a: 1 }, '2': { a: 2 }, '3': { a: 3 } };
    expect(stripUnlistedSkills(skills, new Set(['1']), new Set(['2']))).toEqual(['3']);
    expect(Object.keys(skills)).toEqual(['1', '2']);
  });
});

describe('promote — garde skills', () => {
  /**
   * `2000001` intégré (liste 101 et 102, nouveau), `2400015` non intégré (liste
   * 901, neuf, et 101) ; 500 déjà validé, listé par personne ; 999 neuf, listé
   * par personne.
   */
  async function seed(): Promise<void> {
    await put(dst, 'characters.json', { '2000001': { name: 'K', skills: ['101'] } });
    await put(dst, 'skills.json', { '101': { p: 1 }, '500': { p: 5 } });
    await put(src, 'characters.json', {
      '2000001': { name: 'K', skills: ['101', '102'] },
      '2400015': { name: '', skills: ['901', '101'] },
    });
    await put(src, 'skills.json', {
      '101': { p: 1 },
      '102': { p: 2 },
      '500': { p: 5 },
      '901': { p: 9 },
      '999': { p: 99 },
    });
  }

  it('écarte et nomme le skill d’un perso non intégré et le skill de personne ; promeut le reste', async () => {
    await seed();
    const res = await promote({ src, dst, apply: true });

    expect(res.strippedSkills).toEqual(['901', '999']);
    // 102 (perso intégré) promu, 500 (déjà validé, plus listé) gardé.
    expect(Object.keys(read(dst, 'skills.json'))).toEqual(['101', '102', '500']);
    expect(res.diffs.join('\n')).toContain('2 skill(s) sans perso promu écarté(s) : 901, 999');
    // Un 2e apply : plus de diff, l'écart toujours signalé.
    const again = await promote({ src, dst, apply: true });
    expect(again.diffs).toEqual([]);
    expect(again.strippedSkills).toEqual(['901', '999']);
  });

  it('sans characters.json validé (bootstrap), aucun filtrage', async () => {
    await seed();
    rmSync(join(dst, 'characters.json'));
    const res = await promote({ src, dst, apply: true });
    expect(res.strippedSkills).toEqual([]);
    expect(Object.keys(read(dst, 'skills.json'))).toEqual(['101', '102', '500', '901', '999']);
  });

  it('sans characters.json proposé, aucun filtrage', async () => {
    await seed();
    rmSync(join(src, 'characters.json'));
    const res = await promote({ src, dst, apply: true });
    expect(res.strippedSkills).toEqual([]);
    expect(Object.keys(read(dst, 'skills.json'))).toEqual(['101', '102', '500', '901', '999']);
  });

  it('--only skills.json (characters.json hors du lot) : la garde lit les persos VALIDÉS', async () => {
    await seed();
    const res = await promote({ src, dst, apply: true, only: new Set(['skills.json']) });
    // 102 n'est listé que par la proposition de 2000001, qui n'est pas promue :
    // il attend la promotion (ou l'intégration) de son perso, comme 901 et 999.
    expect(res.strippedSkills).toEqual(['102', '901', '999']);
    expect(Object.keys(read(dst, 'skills.json'))).toEqual(['101', '500']);
    expect(read(dst, 'characters.json')).toEqual({ '2000001': { name: 'K', skills: ['101'] } });
  });
});

describe('promote — images des persos intégrés modifiés', () => {
  /** Un perso intégré modifié (2000001), un inchangé (2000002), un non intégré (2400015, écarté). */
  async function seed(): Promise<void> {
    await put(dst, 'characters.json', {
      2000001: {
        id: '2000001',
        name: { en: 'A' },
        costumes: [{ id: '1', model: '2010001', sort: 1 }],
      },
      2000002: { id: '2000002', name: { en: 'B' } },
    });
    await put(src, 'characters.json', {
      2000001: {
        id: '2000001',
        name: { en: 'A' },
        costumes: [
          { id: '1', model: '2010001', sort: 1 },
          { id: '2', model: '2020001', sort: 2 },
        ],
      },
      2000002: { id: '2000002', name: { en: 'B' } },
      2400015: { id: '2400015', name: { en: 'C' } },
    });
  }

  it('stage les SEULS persos intégrés dont l’entrée change, APRÈS l’écriture', async () => {
    await seed();
    const calls: Array<{ ids: string[]; dir: string; written: Record<string, unknown> }> = [];
    const res = await promote({
      src,
      dst,
      apply: true,
      stageCharacters: async (ids, dir) => {
        calls.push({ ids, dir, written: read(dir, 'characters.json') });
        return { staged: 3, restaged: 0, present: 0, missing: [] };
      },
    });
    // ni 2000002 (inchangé) ni 2400015 (non intégré, écarté par la garde perso)
    expect(res.changedCharacters).toEqual(['2000001']);
    expect(calls).toHaveLength(1);
    expect(calls[0].ids).toEqual(['2000001']);
    expect(calls[0].dir).toBe(dst);
    // Le staging lit le validé DÉJÀ écrit : le costume ajouté y est.
    expect((calls[0].written[2000001] as { costumes: unknown[] }).costumes).toHaveLength(2);
    expect(calls[0].written[2400015]).toBeUndefined();
    expect(res.assets?.staged).toBe(3);
  });

  it('dry-run : persos modifiés listés, jamais stagés ; sans hook, rien non plus', async () => {
    await seed();
    let called = 0;
    const dry = await promote({
      src,
      dst,
      stageCharacters: async () => {
        called++;
        return { staged: 0, restaged: 0, present: 0, missing: [] };
      },
    });
    expect(dry.changedCharacters).toEqual(['2000001']);
    expect(called).toBe(0);
    expect(dry.assets).toBeUndefined();
    const applied = await promote({ src, dst, apply: true });
    expect(applied.changedCharacters).toEqual(['2000001']);
    expect(applied.assets).toBeUndefined();
  });
});

describe('promote — images des monstres et équipements validés modifiés', () => {
  /**
   * `monsters.json` : un monstre modifié (4000001), un inchangé, un NOUVEAU
   * (4000009) et un RETENU (4000003, absent de la proposition). `weapon.json` :
   * une arme modifiée. `glossaries.json` change aussi, mais n'a pas d'images.
   */
  async function seed(): Promise<void> {
    await put(dst, 'monsters.json', {
      4000001: { id: '4000001', name: { en: 'Old name' }, icon: '4000001' },
      4000002: { id: '4000002', name: { en: 'Same' }, icon: '4000002' },
      4000003: { id: '4000003', name: { en: 'Purged' }, icon: '4000003' },
    });
    await put(src, 'monsters.json', {
      4000001: { id: '4000001', name: { en: 'New name' }, icon: '4000001' },
      4000002: { id: '4000002', name: { en: 'Same' }, icon: '4000002' },
      4000009: { id: '4000009', name: { en: 'Brand new' }, icon: '4000009' },
    });
    await put(dst, 'equipment/weapon.json', {
      w1: { name: { en: 'Sword' }, icon: 'TI_Equipment_Weapon_06' },
      w2: { name: { en: 'Axe' }, icon: 'TI_Equipment_Weapon_05' },
    });
    await put(src, 'equipment/weapon.json', {
      w1: { name: { en: 'Sword' }, icon: 'TI_Equipment_Weapon_07' },
      w2: { name: { en: 'Axe' }, icon: 'TI_Equipment_Weapon_05' },
    });
    await put(dst, 'glossaries.json', { classes: { striker: { en: 'Striker' } } });
    await put(src, 'glossaries.json', { classes: { striker: { en: 'Attacker' } } });
  }

  it('stage, par fichier, les SEULES entités validées dont l’entrée change, APRÈS l’écriture', async () => {
    await seed();
    const calls: Array<{ file: string; ids: string[]; dir: string; written: unknown }> = [];
    const res = await promote({
      src,
      dst,
      apply: true,
      stageEntities: async (file, ids, dir) => {
        calls.push({ file, ids, dir, written: read(dir, file)[ids[0]] });
        return { staged: ids.length, restaged: 0, present: 0, missing: [] };
      },
    });
    // 4000002 inchangé, 4000009 nouveau : jamais stagés. 4000003 est RETENU —
    // il prend `retired`, donc « change » ; sa vignette, elle, est déjà là.
    expect(res.changedEntities).toEqual({
      'equipment/weapon.json': ['w1'],
      'monsters.json': ['4000001', '4000003'],
    });
    expect(calls.map((c) => c.file).sort()).toEqual(['equipment/weapon.json', 'monsters.json']);
    for (const c of calls) expect(c.dir).toBe(dst);
    // Le staging lit le validé DÉJÀ écrit.
    const monsters = calls.find((c) => c.file === 'monsters.json')!;
    expect(monsters.ids).toEqual(['4000001', '4000003']);
    expect((monsters.written as { name: { en: string } }).name.en).toBe('New name');
    const weapons = calls.find((c) => c.file === 'equipment/weapon.json')!;
    expect((weapons.written as { icon: string }).icon).toBe('TI_Equipment_Weapon_07');
    expect(res.entityAssets).toEqual({
      'equipment/weapon.json': { staged: 1, restaged: 0, present: 0, missing: [] },
      'monsters.json': { staged: 2, restaged: 0, present: 0, missing: [] },
    });
  });

  it('dry-run : entités modifiées listées, jamais stagées ; sans hook, rien non plus', async () => {
    await seed();
    let called = 0;
    const dry = await promote({
      src,
      dst,
      stageEntities: async () => {
        called++;
        return { staged: 0, restaged: 0, present: 0, missing: [] };
      },
    });
    expect(Object.keys(dry.changedEntities).sort()).toEqual([
      'equipment/weapon.json',
      'monsters.json',
    ]);
    expect(called).toBe(0);
    expect(dry.entityAssets).toBeUndefined();
    const applied = await promote({ src, dst, apply: true });
    expect(applied.changedEntities['monsters.json']).toEqual(['4000001', '4000003']);
    expect(applied.entityAssets).toBeUndefined();
  });

  it('fichier NOUVEAU ou identique : aucune entité « modifiée », hook jamais appelé', async () => {
    await put(src, 'monsters.json', { 4000001: { id: '4000001', icon: '4000001' } });
    await put(dst, 'equipment/weapon.json', { w1: { icon: 'TI_Equipment_Weapon_06' } });
    await put(src, 'equipment/weapon.json', { w1: { icon: 'TI_Equipment_Weapon_06' } });
    let called = 0;
    const res = await promote({
      src,
      dst,
      apply: true,
      stageEntities: async () => {
        called++;
        return { staged: 0, restaged: 0, present: 0, missing: [] };
      },
    });
    expect(res.changedEntities).toEqual({});
    expect(called).toBe(0);
    expect(res.entityAssets).toBeUndefined();
  });
});

describe('promote — stabilité au re-run', () => {
  it('un 2e apply ne voit plus aucun diff (y compris avec rétention)', async () => {
    await put(dst, 'monsters.json', { boss_old: { name: 'Old' } });
    await put(src, 'monsters.json', { boss_new: { name: 'New' } });
    await put(src, 'skills.json', { s1: { power: 10 } }); // nouveau fichier

    const first = await promote({ src, dst, apply: true });
    expect(first.diffs).toHaveLength(2);

    const bytes = readFileSync(join(dst, 'monsters.json'), 'utf8');
    const second = await promote({ src, dst, apply: true });
    // Idempotence : la réinjection produit octet à octet le fichier déjà écrit.
    expect(second.diffs).toHaveLength(0);
    expect(second.identical).toBe(2);
    expect(readFileSync(join(dst, 'monsters.json'), 'utf8')).toBe(bytes);
  });
});

describe('promote — proposition périmée', () => {
  it('refuse, à blanc comme à l’apply, sans rien écrire ; passe après un build', async () => {
    const gamedata = join(src, '..', `${basename(src)}-gamedata`);
    try {
      await put(gamedata, 'parsed/ItemTemplet.json', {});
      await put(src, 'items.json', { a: 2 });
      await put(dst, 'items.json', { a: 1 });
      utimesSync(join(src, 'items.json'), new Date(2026, 0, 1), new Date(2026, 0, 1));
      for (const apply of [false, true])
        await expect(promote({ src, dst, apply, gamedata })).rejects.toThrow(/datagen:build/);
      expect(read(dst, 'items.json')).toEqual({ a: 1 });

      await put(src, 'items.json', { a: 2 });
      await promote({ src, dst, apply: true, gamedata });
      expect(read(dst, 'items.json')).toEqual({ a: 2 });
    } finally {
      rmSync(gamedata, { recursive: true, force: true });
    }
  });
});

describe('promote — --only', () => {
  it('ne touche pas les autres fichiers et suspend le signalement orphelin', async () => {
    await put(src, 'unlock-content.json', { u1: { v: 2 } });
    await put(src, 'glossary.json', { g1: { v: 2 } });
    await put(dst, 'unlock-content.json', { u1: { v: 1 } });
    await put(dst, 'glossary.json', { g1: { v: 1 } });
    await put(dst, 'orphan.json', { o: 1 });

    const res = await promote({ src, dst, apply: true, only: new Set(['unlock-content.json']) });

    expect(read(dst, 'unlock-content.json')).toEqual({ u1: { v: 2 } });
    // Hors périmètre : ni écrit, ni signalé.
    expect(read(dst, 'glossary.json')).toEqual({ g1: { v: 1 } });
    expect(res.orphans).toEqual([]);
  });

  it('signale un fichier de solver/ promu sans solver/version.json (R-357)', async () => {
    await put(src, 'solver/characters.json', { c1: { v: 2 } });
    await put(src, 'solver/version.json', { hash: 'b' });
    await put(dst, 'solver/characters.json', { c1: { v: 1 } });
    await put(dst, 'solver/version.json', { hash: 'a' });

    const seul = await promote({ src, dst, only: new Set(['solver/characters.json']) });
    expect(seul.staleSolverHash).toEqual(['solver/characters.json']);
    const avec = await promote({
      src,
      dst,
      apply: true,
      only: new Set(['solver/characters.json', 'solver/version.json']),
    });
    expect(avec.staleSolverHash).toEqual([]);
    // Fichier déjà identique : rien à signaler.
    const rien = await promote({ src, dst, only: new Set(['solver/characters.json']) });
    expect(rien.staleSolverHash).toEqual([]);
  });

  it('refuse un fichier --only inconnu de la proposition', async () => {
    await put(src, 'a.json', {});
    await expect(promote({ src, dst, only: new Set(['nope.json']) })).rejects.toThrow(
      /introuvable/,
    );
  });

  it('citer UN membre du trio à rétention entraîne les deux autres (unité référentielle)', async () => {
    // Le vécu du 21/07 : monsters.json promu seul = donjons orphelins + skills
    // pendants. Le garde-fou élargit le périmètre aux jumeaux présents.
    for (const rel of ['monsters.json', 'monster-skills.json', 'encounters.json']) {
      await put(src, rel, { fresh: { v: 2 } });
      await put(dst, rel, { fresh: { v: 1 } });
    }
    await put(src, 'glossary.json', { g: { v: 2 } });
    await put(dst, 'glossary.json', { g: { v: 1 } });

    await promote({ src, dst, apply: true, only: new Set(['monsters.json']) });

    expect(read(dst, 'monsters.json').fresh).toEqual({ v: 2 });
    expect(read(dst, 'monster-skills.json').fresh).toEqual({ v: 2 }); // entraîné
    expect(read(dst, 'encounters.json').fresh).toEqual({ v: 2 }); // entraîné
    expect(read(dst, 'glossary.json').g).toEqual({ v: 1 }); // hors périmètre
  });
});

describe('promote — orphelins', () => {
  it('signale les fichiers validés sans équivalent extrait, sans les supprimer', async () => {
    await put(src, 'a.json', { x: 1 });
    await put(dst, 'a.json', { x: 1 });
    await put(dst, 'orphan.json', { o: 1 });

    const res = await promote({ src, dst, apply: true });
    expect(res.orphans).toEqual(['orphan.json']);
    // Signalé pour décision humaine, jamais supprimé d'office.
    expect(read(dst, 'orphan.json')).toEqual({ o: 1 });
  });

  it('exclut monster-archive/ du signalement (états figés, sans équivalent par construction)', async () => {
    await put(src, 'a.json', { x: 1 });
    await put(dst, 'monster-archive/boss-2024.json', { frozen: true });
    await put(dst, 'orphan.json', { o: 1 });

    const res = await promote({ src, dst });
    expect(res.orphans).toEqual(['orphan.json']);
  });
});

describe('promote — copies d’essai', () => {
  it('ignore `promote-<hash>/`, y compris sans --only', async () => {
    await put(src, 'items.json', { a: { v: 1 } });
    await put(src, 'promote-abc123/characters.json', { x: { v: 1 } });
    await promote({ src, dst, apply: true });
    expect(existsSync(join(dst, 'items.json'))).toBe(true);
    expect(existsSync(join(dst, 'promote-abc123'))).toBe(false);
  });
});

describe('promote — dry-run et entrées invalides', () => {
  it('sans --apply, ne modifie rien sur disque', async () => {
    await put(src, 'a.json', { x: 2 });
    await put(dst, 'a.json', { x: 1 });
    const res = await promote({ src, dst });
    expect(res.diffs).toHaveLength(1);
    expect(read(dst, 'a.json')).toEqual({ x: 1 });
  });

  it('lève si le dossier source est absent', async () => {
    await expect(promote({ src: join(src, 'nope'), dst })).rejects.toThrow(/absent/);
  });
});

describe('promote — valeurs reprises d’un patch antérieur (R-105)', () => {
  const ether = (resVersion: string, since: string | null, value: number | null): unknown => ({
    resVersion,
    missionEventSince: since,
    sources: { 'daily.missionEvent': value },
  });
  const logged = (): string[] => vi.mocked(console.log).mock.calls.map((c) => String(c[0]));

  it('missionEventSince ≠ resVersion : une ligne dans le résumé, à blanc comme à l’apply', async () => {
    await put(src, 'ether-income.json', ether('1.11.810', '1.11.802', 20));
    for (const apply of [false, true]) {
      vi.mocked(console.log).mockClear();
      const res = await promote({ src, dst, apply });
      const line = 'valeur reprise : ether-income daily.missionEvent = 20 (lue en 1.11.802)';
      expect(res.carriedOver).toEqual([line]);
      expect(logged()).toContain(`  ⚠ ${line}`);
    }
    // Toujours signalé, même quand le fichier promu est déjà identique.
    const again = await promote({ src, dst });
    expect(again.diffs).toEqual([]);
    expect(again.carriedOver).toHaveLength(1);
  });

  it('valeur lue dans le patch, ou jamais lue (null) : aucune ligne', async () => {
    await put(src, 'ether-income.json', ether('1.11.810', '1.11.810', 20));
    expect((await promote({ src, dst })).carriedOver).toEqual([]);
    await put(src, 'ether-income.json', ether('1.11.810', null, null));
    expect((await promote({ src, dst })).carriedOver).toEqual([]);
  });
});
