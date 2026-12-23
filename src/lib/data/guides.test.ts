import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGuide,
  groupBossMonster,
  guideShareImage,
  guideUpdatedDate,
  listGuides,
  countGuides,
  listGuidesByCategory,
  readGuideFile,
  readGuideVersionFile,
  visibleCategorySlugs,
} from '@/lib/data/guides';
import {
  GUIDE_CATEGORY_SLUGS,
  GUIDE_TIER_KEYS,
  categoryHubWithoutGuides,
  categoryRequires,
} from '@/lib/data/guide-categories';
import { bossWaveMonsters, encountersOfGroup, encountersOfIds } from '@/lib/data/encounters';
import { findCharacterByName } from '@/lib/data/characters';
import { getMonster, monsterOgImage } from '@/lib/data/monsters';
import { img } from '@/lib/images';
import { checkText } from '@/lib/parse-text';

/**
 * Existence d'une cible interne `{L/…|/guides/…}` — injecté dans `checkText`
 * pour que les liens éditoriaux morts CASSENT le test (auparavant `checkTag`
 * validait `{L}` sans condition ; seul `RelatedGuides` jetait). Les hrefs sont
 * SANS préfixe de langue (le rendu les passe bruts). Formes acceptées :
 * `/guides`, `/guides/<catégorie>`, `/guides/<catégorie>/<slug>[/<étage>…]`.
 */
const guideHrefExists = (href: string): boolean => {
  const path = href.split(/[?#]/)[0].replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'guides') return true; // hors domaine guides → non concerné
  if (parts.length === 1) return true; // /guides (landing racine)
  if (!(GUIDE_CATEGORY_SLUGS as readonly string[]).includes(parts[1])) return false;
  if (parts.length === 2) return true; // /guides/<catégorie> (landing de catégorie)
  return Boolean(getGuide(parts[1], parts[2])); // /guides/<catégorie>/<slug>
};

describe('guideUpdatedDate — résolution de la date de mise à jour', () => {
  it('privilégie le `updated` explicite du meta', () => {
    expect(
      guideUpdatedDate({
        updated: '2026-03-24',
        versions: [{ key: '2026-03' }, { key: '2025-10' }],
      }),
    ).toBe('2026-03-24');
  });

  it('dérive du dossier de version le plus récent quand `updated` est absent', () => {
    expect(
      guideUpdatedDate({ updated: undefined, versions: [{ key: '2026-03' }, { key: '2025-10' }] }),
    ).toBe('2026-03-01');
  });

  it('rend une chaîne vide pour un guide plat sans date (cas exclu par le scan)', () => {
    expect(guideUpdatedDate({ updated: undefined, versions: [] })).toBe('');
  });

  it('tous les guides réels résolvent une date ISO (le scan garantit la résolvabilité)', () => {
    for (const g of listGuides()) {
      expect(guideUpdatedDate(g), `${g.category}/${g.slug}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

/**
 * Un dossier de contenus JETABLE (`GUIDES_CONTENTS_DIR`, lu à l'import du
 * module) : un guide world-boss à trois versions, de quoi lire `version.json`
 * et `meta.json` sans toucher aux guides réels.
 */
async function scanFixture(meta: Record<string, unknown>, versionJson: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'guides-scan-'));
  const dir = join(root, 'world-boss', 'fixture');
  for (const key of ['2026-01', '2026-05', '2026-09'])
    mkdirSync(join(dir, 'versions', key), { recursive: true });
  writeFileSync(join(dir, 'index.tsx'), 'export default null;\n');
  writeFileSync(
    join(dir, 'meta.json'),
    JSON.stringify({
      title: { en: 'Fixture' },
      description: { en: 'Fixture' },
      icon: 'x',
      author: 'Sevih',
      ...meta,
    }),
  );
  writeFileSync(join(dir, 'versions', '2026-09', 'version.json'), JSON.stringify(versionJson));
  vi.stubEnv('GUIDES_CONTENTS_DIR', root);
  vi.resetModules();
  const mod = await import('@/lib/data/guides');
  return { root, mod };
}

describe('guideShareImage — l’image de partage d’un guide (og:image et miniature JSON-LD)', () => {
  it('guide à boss : le portrait du boss (Drakhan → FI_2000062.png)', () => {
    expect(guideShareImage(getGuide('world-boss', 'drakhan')!)).toBe(img.facePng('2000062'));
  });

  it('guild raid sans bossId : le boss de phase 2 de la version la plus récente', () => {
    const g = getGuide('guild-raid', 'dignity-of-the-golden-kingdom')!;
    expect(g.bossId).toBeUndefined();
    const cfg = readGuideVersionFile<{ main: string }>(g, g.versions[0].key, 'config.json')!;
    expect(guideShareImage(g)).toBe(monsterOgImage(groupBossMonster(cfg.main)!));
    expect(guideShareImage(g)).toMatch(/\/images\/ui\/boss\/MT_\d+\.png$/);
  });

  it('guide sans boss : son icône de meta en PNG', () => {
    const g = getGuide('general-guides', 'beginner-faq')!;
    expect(guideShareImage(g)).toBe(img.guideIconPng(g.icon));
    expect(guideShareImage(g)).toMatch(/\.png$/);
  });

  it('`meta.ogImage` prime sur le boss', () => {
    const g = { ...getGuide('world-boss', 'drakhan')!, ogImage: '/images/x.png' };
    expect(guideShareImage(g)).toBe(img.asset('/images/x.png'));
  });
});

describe('meta.updating et version.json { hidden } — lus au scan', () => {
  let root = '';
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
  });

  it('sans index.tsx : refusé en dev et en CI, accepté par le serveur de prod (R-348)', async () => {
    const f = await scanFixture({}, {});
    root = f.root;
    rmSync(join(root, 'world-boss', 'fixture', 'index.tsx'));
    expect(() => f.mod.listGuides()).toThrow(/index\.tsx manquant/);
    vi.stubEnv('NODE_ENV', 'production');
    expect(f.mod.listGuides().map((g) => g.slug)).toEqual(['fixture']);
  });

  it('`version.json { hidden: true }` donne `hidden` sur la version, le label conservé', async () => {
    const fx = await scanFixture({}, { hidden: true, label: { en: 'Draft season' } });
    root = fx.root;
    const g = fx.mod.getGuide('world-boss', 'fixture')!;
    expect(g.versions).toEqual([
      { key: '2026-09', label: { en: 'Draft season' }, hidden: true },
      { key: '2026-05' },
      { key: '2026-01' },
    ]);
    // La date suit toujours le dossier le plus récent, caché ou non.
    expect(fx.mod.guideUpdatedDate(g)).toBe('2026-09-01');
  });

  it('`hidden` faux ou absent : rien sur la version', async () => {
    const fx = await scanFixture({}, { hidden: false });
    root = fx.root;
    expect(fx.mod.getGuide('world-boss', 'fixture')!.versions[0]).toEqual({ key: '2026-09' });
  });

  it('`updating` est accepté par META_KEYS et lu sur le guide', async () => {
    const fx = await scanFixture({ updating: true }, {});
    root = fx.root;
    expect(fx.mod.getGuide('world-boss', 'fixture')!.updating).toBe(true);
  });

  it('`updating` qui n’est pas un booléen casse le scan', async () => {
    const fx = await scanFixture({ updating: 'yes' }, {});
    root = fx.root;
    expect(() => fx.mod.listGuides()).toThrow(/« updating » doit être un booléen/);
  });
});

describe('champs exigés par la vue d’une catégorie (`requires`)', () => {
  it('chaque guide porte les champs que sa catégorie exige', () => {
    for (const g of listGuides()) {
      for (const field of categoryRequires(g.category)) {
        expect(g[field], `${g.category}/${g.slug} : « ${field} » manquant`).toBeDefined();
      }
    }
  });

  /**
   * Le trou d'avant : la map `TIER_BY_SLUG` vivait dans le composant et un
   * guide absent était filtré SANS BRUIT. Ici la vue regroupe par palier
   * déclaré — ce test vérifie qu'aucun guide ne peut tomber hors des paniers.
   */
  it('aucun guide de general-guides ne tombe hors des paliers déclarés', () => {
    const guides = listGuidesByCategory('general-guides');
    const bucketed = GUIDE_TIER_KEYS.flatMap((tier) => guides.filter((g) => g.tier === tier));
    expect(bucketed).toHaveLength(guides.length);
  });
});

describe('special-request — les guides désignent des combats réels, entièrement couverts', () => {
  const guides = listGuidesByCategory('special-request');

  it('les dix échelles portées, chacune sur un combat à plusieurs stages', () => {
    expect(guides).toHaveLength(10);
    // La longueur de l'échelle (13 au 2026-07-16) est celle du jeu : la
    // couverture stage par stage, juste en dessous, la lit dans la donnée.
    for (const g of guides) {
      expect(encountersOfGroup(g.group!).length, `${g.slug} : ${g.group}`).toBeGreaterThan(1);
    }
  });

  /**
   * Les équipes valent par PLAGE de stages (`teams.json`). Une plage mal bornée
   * ne casse rien à l'écran : le stage orphelin n'affiche simplement pas
   * d'équipe, et personne ne le voit. C'est exactement le genre de trou
   * silencieux qu'on attrape ici — chaque stage doit être couvert par
   * exactement UNE plage.
   */
  it('les plages d’équipes couvrent chaque stage, sans trou ni chevauchement', () => {
    for (const g of guides) {
      const teams = readGuideFile<{ buckets: Array<{ stages: [number, number] }> }>(
        g,
        'teams.json',
      );
      expect(teams, `${g.slug} : teams.json`).toBeDefined();
      const count = encountersOfGroup(g.group!).length;
      for (let order = 1; order <= count; order++) {
        const covering = teams!.buckets.filter((b) => order >= b.stages[0] && order <= b.stages[1]);
        expect(covering, `${g.slug} : stage ${order}`).toHaveLength(1);
      }
    }
  });

  it('le boss du meta (og:image) est bien le boss PRINCIPAL du stage le plus haut', () => {
    for (const g of guides) {
      const ladder = encountersOfGroup(g.group!);
      const top = ladder[ladder.length - 1];
      const main = top.monsters.find((m) => m.role === 'boss' && m.hpLines);
      expect(g.bossId, g.slug).toBe(main?.id);
    }
  });
});

describe('irregular-extermination — les guides désignent des combats réels', () => {
  const guides = listGuidesByCategory('irregular-extermination');

  it('les quatre poursuites portées, chacune sur un combat de trois difficultés', () => {
    expect(guides).toHaveLength(4);
    for (const g of guides) {
      expect(encountersOfGroup(g.group!), `${g.slug} : ${g.group}`).toHaveLength(3);
    }
  });

  it('le boss du meta (portrait de la vue, og:image) est celui du Very Hard', () => {
    for (const g of guides) {
      const ladder = encountersOfGroup(g.group!);
      const top = ladder[ladder.length - 1];
      expect(g.bossId, g.slug).toBe(top.monsters[0].id);
    }
  });

  it("l'ordre de la catégorie est celui du jeu (order = GroupID de la poursuite)", () => {
    for (const g of guides) {
      expect(g.group, g.slug).toBe(`irregular_chase:${g.order}`);
    }
  });
});

/**
 * ADVENTURE LICENSE — 26 combats DÉSIGNÉS, chacun seul dans son groupe : ici
 * l'échelle n'est pas faite de donjons frères (poursuite, guild raid) mais des
 * RANGS d'un donjon unique (les stages 1-15, rendus par la glissière de
 * la carte de boss). Le groupe reste le pointeur du guide vers son combat.
 *
 * Le contrôle qui compte vraiment ici est celui de l'ICÔNE : la vue range une
 * carte dans l'onglet Weekly ou Promotion selon que son icône finit par `_Lock`,
 * et elle en dérive la face révélée (`_Open`). Une icône incohérente avec le mode
 * du donjon ne casserait rien — elle rangerait juste la carte dans le mauvais
 * onglet, en silence. C'est exactement le trou d'avant (on lisait le
 * préfixe du slug) et qu'on refuse de rouvrir.
 */
describe('adventure-license — les guides désignent des combats réels', () => {
  // Mode fermé par le patch du 06/10/2026 : ses guides sont MASQUÉS (`hidden`,
  // comme Monad Gate) mais toujours servis en accès direct — on les contrôle
  // donc depuis la liste complète, pas depuis celle des guides visibles.
  const guides = listGuides().filter((g) => g.category === 'adventure-license');

  it('la catégorie est masquée : plus aucun guide visible', () => {
    expect(listGuidesByCategory('adventure-license')).toEqual([]);
    for (const g of guides) expect(g.hidden, g.slug).toBe(true);
  });

  it('les 26 licences portées, chacune sur un combat solitaire et peuplé', () => {
    expect(guides).toHaveLength(26);
    for (const g of guides) {
      const encounters = encountersOfGroup(g.group!);
      expect(encounters, `${g.slug} : ${g.group}`).toHaveLength(1);
      expect(encounters[0].monsters.length, g.slug).toBeGreaterThan(0);
    }
  });

  it('le boss du meta (og:image) est bien le boss du donjon', () => {
    for (const g of guides) {
      const [encounter] = encountersOfGroup(g.group!);
      const boss = encounter.monsters.find((m) => m.role === 'boss');
      expect(g.bossId, g.slug).toBe(boss?.id);
    }
  });

  it("l'icône verrouillée (`_Lock`) désigne exactement les Promotion Challenge", () => {
    for (const g of guides) {
      const [encounter] = encountersOfGroup(g.group!);
      expect(g.icon.endsWith('_Lock'), `${g.slug} : ${g.icon} / ${encounter.ref.mode}`).toBe(
        encounter.ref.mode === 'adventure_challenge',
      );
    }
  });
});

/**
 * ADVENTURE — les stages d'histoire. Le mode n'a AUCUN `group` dans la donnée :
 * chaque guide déclare ses donjons (`meta.dungeons`), et c'est le seul endroit
 * où le Normal et le Hard d'un stage sont reliés. Un id faux ne se verrait nulle
 * part ailleurs qu'au build de prod — d'où ces contrôles.
 */
describe('adventure — les guides désignent des donjons réels', () => {
  const guides = listGuidesByCategory('adventure');

  // Les Very Hard (s1vh-*) arrivent un par un, au gré des publications de sevih
  // dans quick (s1vh-6-5 le 11/12) : le compte en dur ne vise que Normal / Hard.
  it('les vingt-trois stages Normal / Hard, plus les Very Hard publiés, sur des donjons peuplés', () => {
    expect(guides.filter((g) => /^S\d/.test(g.slug))).toHaveLength(23);
    for (const g of guides) {
      const encounters = encountersOfIds(g.dungeons!);
      expect(encounters.length, g.slug).toBeGreaterThan(0);
      for (const e of encounters) expect(e.monsters.length, `${g.slug}/${e.id}`).toBeGreaterThan(0);
    }
  });

  it('les donjons vont du plus facile au plus dur (Normal puis Hard)', () => {
    for (const g of guides) {
      const modes = encountersOfIds(g.dungeons!).map((e) => e.ref.mode);
      // 'normal' < 'normal_hard' < 'normal_very_hard', idem origin (les stages
      // d'avant la refonte sont l'Origin Story depuis le 06/08/2026).
      expect(modes, g.slug).toEqual([...modes].sort());
    }
  });

  it('le boss du meta (og:image) est bien celui de la vague du boss, au mode le plus dur', () => {
    for (const g of guides) {
      const encounters = encountersOfIds(g.dungeons!);
      const hardest = encounters[encounters.length - 1];
      expect(bossWaveMonsters(hardest)[0].id, g.slug).toBe(g.bossId);
    }
  });

  /**
   * `order` n'est pas qu'un tri en adventure : c'est la SEULE source de la saison
   * et de l'épisode affichés (cf. `GuideMeta.order`) — `encounters.season` découpe
   * l'histoire autrement. Un `order` qui ne colle pas au slug déplacerait donc la
   * carte dans une autre saison, sans rien casser d'autre.
   */
  it('order = saison × 100 + épisode, cohérent avec le slug (contrat de la vue)', () => {
    for (const g of guides) {
      // S<saison>-<épisode>-<n> (Normal / Hard), s<saison>vh-<épisode>-<n> (Very Hard).
      const [, story, vh, episode] = /^(?:S(\d+)|s(\d+)vh)-(\d+)-\d+$/.exec(g.slug) ?? [];
      const season = story ?? vh;
      expect(season, `${g.slug} : slug de stage attendu`).toBeDefined();
      expect(g.order, g.slug).toBe(Number(season) * 100 + Number(episode));
    }
  });

  it('chaque guide porte son content.json (le rendu en dépend)', () => {
    for (const g of guides) {
      expect(readGuideFile(g, 'content.json'), `${g.slug} : content.json manquant`).toBeDefined();
    }
  });

  /**
   * `monsters` désigne les cartes quand la vague du boss ne dit pas le combat
   * (Alpha se bat une vague avant Leo). Un id qui ne tombe dans aucun donjon du
   * guide ne casserait rien à l'écran : la carte manquerait, simplement — c'est
   * exactement le genre de trou silencieux qu'on refuse ici.
   */
  it('les monstres désignés appartiennent aux donjons du guide, le boss en tête', () => {
    for (const g of guides.filter((x) => x.monsters)) {
      const encounters = encountersOfIds(g.dungeons!);
      for (const id of g.monsters!) {
        const found = encounters.some((e) => e.monsters.some((m) => m.id === id));
        expect(found, `${g.slug} : monstre « ${id} » absent de ses donjons`).toBe(true);
      }
      expect(g.monsters![0], `${g.slug} : le boss ouvre la liste`).toBe(g.bossId);
    }
  });
});

/** Fichiers de contenu d'un guide (à la racine ou dans une version).
 *  Les trois derniers sont ceux du GUILD RAID (deux sous-boss + boss principal) :
 *  sans eux, tout le contenu de ce mode — cinq guides, builds et geas compris —
 *  n'était contrôlé par rien, et un tag mort n'aurait sauté qu'au build de prod. */
const CONTENT_FILES = [
  'strings.json',
  'tips.json',
  'recommended.json',
  'teams.json',
  'content.json',
  'main.json',
  'subA.json',
  'subB.json',
] as const;

/** Toutes les chaînes d'un JSON de contenu, récursivement. */
function strings(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  if (v && typeof v === 'object') return Object.values(v).flatMap(strings);
  return [];
}

/**
 * Tous les NOMS DE PERSONNAGES d'un JSON de contenu, quelle que soit sa forme.
 *
 * Les modes rangent leurs personnages différemment (`recommended[].characters`,
 * `teams[].slots`, les `buckets` du Special Request, les `sections` du World
 * Boss, les `groups` d'un `content.json`), et une liste de formes finirait par
 * en oublier une — c'est ce qui laissait le Special Request SANS contrôle de
 * noms. On cherche donc les CLÉS qui portent des personnages, partout où elles
 * sont : le contrat est la clé, pas la profondeur. (`character` au singulier
 * porte le sujet d'un build — `requirements.entries[]` du guild raid.)
 */
function characterNames(v: unknown): string[] {
  if (Array.isArray(v)) return v.flatMap(characterNames);
  if (!v || typeof v !== 'object') return [];
  const o = v as Record<string, unknown>;
  const here: string[] = [];
  if (Array.isArray(o.characters)) here.push(...o.characters.filter((c) => typeof c === 'string'));
  if (Array.isArray(o.slots)) here.push(...(o.slots as string[][]).flat());
  if (typeof o.character === 'string') here.push(o.character);
  return [...here, ...Object.values(o).flatMap(characterNames)];
}

/**
 * Le rendu des guides est STRICT : un nom de perso ou un tag `{X/…}` inconnu
 * JETTE au SSG. Mais la gate de dev ne fait pas de build — sans ce contrôle,
 * l'erreur d'un portage n'apparaît qu'au build de prod.
 *
 * Il vaut pour TOUT guide plat, quelle que soit sa catégorie : c'était écrit une
 * fois par catégorie portée (et donc absent des suivantes — le Special Request
 * n'avait aucun contrôle de noms). Le contenu versionné a le sien, plus bas.
 */
describe('contenu des guides — tout perso et tout tag inline résolvent', () => {
  const flat = listGuides().filter((g) => g.versions.length === 0);

  it('il existe des guides plats (le filtre ne masque pas un scan vide)', () => {
    expect(flat.length).toBeGreaterThan(0);
  });

  it('tous les personnages cités existent', () => {
    for (const g of flat) {
      for (const file of CONTENT_FILES) {
        for (const name of characterNames(readGuideFile(g, file))) {
          expect(
            findCharacterByName(name),
            `${g.category}/${g.slug}/${file} : « ${name} » introuvable`,
          ).toBeDefined();
        }
      }
    }
  });

  it('tous les tags inline résolvent (effets, persos, équipement)', () => {
    for (const g of flat) {
      for (const file of CONTENT_FILES) {
        const data = readGuideFile<unknown>(g, file);
        if (!data) continue;
        for (const s of strings(data)) {
          for (const check of checkText(s, { guideHrefExists })) {
            expect(
              check.ok,
              `${g.category}/${g.slug}/${file} : tag {${check.type}/${check.value}} — ${check.reason ?? ''}`,
            ).toBe(true);
          }
        }
      }
    }
  });
});

/**
 * Guides VERSIONNÉS (joint challenge, world boss…) : leur contenu vit dans
 * `versions/<clé>/`, que les contrôles ci-dessus — écrits pour les guides plats
 * — ne lisaient pas. Or c'est là que le contenu ARRIVE : porter une saison de la
 * avant, c'est déposer quatre JSON dont le rendu STRICT jette au SSG si un nom de
 * perso ou un tag est faux. Sans ce garde-fou, l'erreur n'apparaissait qu'au
 * build de prod.
 */
describe('guides versionnés — le contenu de CHAQUE version résout', () => {
  const versioned = listGuides().filter((g) => g.versions.length > 0);

  it('il existe des guides versionnés (le filtre ne masque pas un scan vide)', () => {
    expect(versioned.length).toBeGreaterThan(0);
  });

  it('tous les personnages cités existent, fichier par fichier', () => {
    // Même contrat que les guides plats : on cherche les CLÉS qui portent des
    // personnages, à toute profondeur. L'ancienne version réénumérait ici les
    // formes de `recommended.json` et `teams.json` — donc elle ignorait celles
    // qu'elle ne nommait pas (les builds et les équipes du guild raid).
    for (const g of versioned) {
      for (const v of g.versions) {
        for (const file of CONTENT_FILES) {
          for (const name of characterNames(readGuideVersionFile(g, v.key, file))) {
            expect(
              findCharacterByName(name),
              `${g.slug}/${v.key}/${file} : « ${name} » introuvable`,
            ).toBeDefined();
          }
        }
      }
    }
  });

  it('tous les tags inline résolvent, version par version', () => {
    for (const g of versioned) {
      for (const v of g.versions) {
        for (const file of CONTENT_FILES) {
          const data = readGuideVersionFile<unknown>(g, v.key, file);
          if (!data) continue;
          for (const s of strings(data)) {
            for (const check of checkText(s, { guideHrefExists })) {
              expect(
                check.ok,
                `${g.slug}/${v.key}/${file} : tag {${check.type}/${check.value}} — ${check.reason ?? ''}`,
              ).toBe(true);
            }
          }
        }
      }
    }
  });
});

/**
 * LE BOSS D'UN GUIDE DOIT EXISTER — sinon le rendu JETTE (`BossCard` et
 * `AdventureSeasons` lèvent sur un monstre absent), et l'erreur n'apparaissait
 * qu'au build de prod, une fois le contenu déposé.
 *
 * La règle accepte les DEUX formes de référence, parce que le rendu les accepte :
 * un id VIVANT doit être dans `monsters.json`, un id ÉPINGLÉ `<id>@<n>` doit
 * avoir son fichier d'archive. Sans cette seconde branche, le premier
 * ré-épinglage passerait toute la suite au rouge — l'invariant interdirait
 * précisément le mécanisme qu'il est censé protéger.
 *
 * Le scan lit AUSSI les `pinned` des versions, et c'est le cas qui compte le
 * plus : un guide versionné ne nomme pas son boss, donc TOUTES ses références
 * épinglées passent par là. Le mode de panne visé est concret — déposer les
 * `config.json` sans committer `data/generated/monster-archive/` rend un pin qui
 * ne résout nulle part, et le rendu ne l'apprendrait qu'au build de prod.
 */
describe('boss d’un guide — la référence résout, vivante ou épinglée', () => {
  const refs = listGuides().flatMap((g) => {
    const guide = `${g.category}/${g.slug}`;
    const monsters = (g as { monsters?: string[] }).monsters ?? [];
    const pinned = g.versions.flatMap((v) => {
      const cfg = readGuideVersionFile<{ pinned?: string[] }>(g, v.key, 'config.json');
      return (cfg?.pinned ?? []).map((id) => ({
        guide,
        field: `versions/${v.key}/config.json · pinned`,
        id,
      }));
    });
    return [
      ...(g.bossId ? [{ guide, field: 'meta.bossId', id: g.bossId }] : []),
      ...monsters.map((id) => ({ guide, field: 'meta.monsters', id })),
      ...pinned,
    ];
  });

  it('il y a des références à vérifier (le scan ne rend pas une liste tronquée)', () => {
    // PLANCHER, pas comptage figé : le nombre de guides monte légitimement, et
    // un chiffre gelé ici finirait par échouer pour la bonne raison — la leçon
    // du comptage de `tags.test.ts`. Ce seuil ne garde qu'une chose : que le
    // scan n'a pas silencieusement cessé de trouver les références.
    // CE QU'IL NE GARDE PAS : que la branche `pinned` trouve encore quelque chose —
    // elle est minoritaire en nombre, et zéro pin est un état éditorial légitime
    // (plus aucun boss épinglé). Un plancher dessus échouerait pour une bonne raison.
    expect(refs.length).toBeGreaterThan(50);
  });

  it('chacune désigne un monstre qui existe', () => {
    // `getMonster` LÈVE sur un pin sans archive, en nommant le fichier attendu :
    // on rapporte ce message tel quel, c'est lui qui dit quoi faire.
    const broken = refs.flatMap((r) => {
      try {
        return getMonster(r.id) ? [] : [`${r.guide} · ${r.field} : « ${r.id} » absent`];
      } catch (e) {
        return [`${r.guide} · ${r.field} : ${(e as Error).message}`];
      }
    });
    expect(broken).toEqual([]);
  });
});

describe('visibleCategorySlugs — catégories affichées (R-024)', () => {
  // En mode production, les guides ne sont lus qu'une fois : hors production,
  // chaque `countGuides` ou `listGuidesByCategory` rescanne tout `_contents`, soit
  // une vingtaine de scans par test. Le scan strict de dev est exercé plus haut.
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('une catégorie est affichée si elle a un guide visible, ou si son hub vit sans guide', () => {
    const visible = new Set(visibleCategorySlugs());
    for (const slug of GUIDE_CATEGORY_SLUGS) {
      const expected = countGuides(slug) > 0 || categoryHubWithoutGuides(slug);
      expect(visible.has(slug), slug).toBe(expected);
    }
  });

  it('le hub Chaos Rift est affiché ; ses guides cachés restent hors des listes', () => {
    expect(categoryHubWithoutGuides('chaos-rift')).toBe(true);
    expect(visibleCategorySlugs()).toContain('chaos-rift');
    for (const g of listGuidesByCategory('chaos-rift')) expect(g.hidden, g.slug).not.toBe(true);
    for (const g of listGuides().filter((x) => x.category === 'chaos-rift' && x.hidden)) {
      expect(listGuidesByCategory('chaos-rift'), g.slug).not.toContain(g);
    }
  });

  it('une catégorie sans guide visible ni drapeau reste hors des menus (Adventure License)', () => {
    expect(categoryHubWithoutGuides('adventure-license')).toBe(false);
    expect(countGuides('adventure-license')).toBe(0);
    expect(visibleCategorySlugs()).not.toContain('adventure-license');
  });
});
