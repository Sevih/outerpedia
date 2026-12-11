/**
 * Payloads de l'API INTERNE du bot Discord (outerbot) — servis par
 * `src/app/api/bot/*`. Contrat volontairement MINCE et PRÉ-FORMATÉ : le bot ne
 * connaît ni LangDict, ni familles, ni passifs — il affiche des chaînes EN
 * telles quelles dans ses embeds (interfaces `Wiki*` de outerbot/src/wiki/client.ts).
 *
 * Le contrat est ÉCRIT dans `src/lib/data/fixtures/bot-api/*.json` : un extrait
 * réel de chaque route, dont `bot-api.contract.test.ts` vérifie la forme contre
 * le payload complet. Un champ ajouté, retiré ou renommé ici fait échouer ce
 * test : on régénère les extraits (commande en tête du test), et le bot les
 * recopie dans son `test/fixtures/bot-api/`.
 *
 * Les chemins d'images sont RELATIFS (`/images/...`) : le bot préfixe sa
 * propre base (IMG_BASE_URL → R2), comme le site préfixe la sienne. Les liens
 * (`href`) sont des chemins sans préfixe de langue : le bot préfixe l'adresse
 * du site.
 */
import type { PassiveRef } from '@contracts';
import type { TFunction } from '@/i18n';
import {
  characterDisplayName,
  getAllCharacters,
  getCharacter,
  slugForId,
} from '@/lib/data/characters';
import { listGuides } from '@/lib/data/guides';
import { getChangelog, type ChangelogType } from '@/lib/data/changelog';
import { getActiveCoupons } from '@/lib/home';
import { img } from '@/lib/images';
import { COUPON_REDEEM_URL } from '@/lib/data/promo-rules';
import { changelogHref, changelogThumb } from '@/components/changelog/presentation';
import { gameLineBreaks } from '@/components/ui/GameText';
import {
  getAmuletFamilies,
  getEEViews,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  passiveTextAtLevel,
  resolvePassives,
  shopSourceLabel,
  slugifyEquipment,
  withClassSuffix,
  type GearFamily,
  type ResolvedSource,
} from '@/lib/data/equipment';
import { getChaosModuleFile, getChaosModules, getChaosReactors } from '@/lib/data/equipment-chaos';
import { moduleEffectViews, reactorLineBlocks } from '@/lib/data/equipment-detail';
import { getGlossaries } from '@/lib/data/glossaries';

/** Un perso pour le bot (création de post forum + /char) — id (face icon FI_). */
export interface BotCharacter {
  slug: string;
  name: string;
  element: string;
  class: string;
  rarity: number;
  id: string;
  /** Fiche du perso, chemin sans préfixe de langue (`/characters/<slug>`). */
  href: string;
  /** Face icon, chemin relatif comme les autres images. */
  icon: string;
}

/** Un guide pour /guide. */
export interface BotGuide {
  category: string;
  slug: string;
  title: string;
  /** Page du guide, chemin sans préfixe de langue (`/guides/<category>/<slug>`). */
  href: string;
}

/** Un code promo ACTIF pour les annonces Discord — récompenses en texte EN. */
export interface BotCoupon {
  code: string;
  start: string;
  end: string;
  rewards: { name: string; qty: string }[];
  /** Page des codes du site (`/coupons`), sans préfixe de langue. */
  href: string;
  /** Page officielle d'échange (`COUPON_REDEEM_URL`), adresse absolue. */
  redeemUrl: string;
}

/** Une entrée PUBLIÉE du journal du site pour les annonces Discord. */
export interface BotChangelogEntry {
  /** Identité stable (8 hex) : ni le titre ni la date ne la changent — la clé « déjà annoncée ». */
  id: string;
  date: string;
  type: ChangelogType;
  title: string;
  /** Puces EN, markdown `**gras**` tel quel (Discord le rend). */
  content: string[];
  /** Chemin interne sans préfixe de langue (`/changelog` si l'entrée n'a pas de lien). */
  href: string;
  /** Vignette (même règle que la carte du site), chemin relatif comme les autres images. */
  thumb?: string;
}

/** Un équipement pour /item — champs des embeds, tout est déjà du texte. */
export interface BotItem {
  /** `reactor` et `module` : pièces Chaos (Réacteur, Module de classe). */
  type: 'weapon' | 'amulet' | 'set' | 'talisman' | 'ee' | 'reactor' | 'module';
  slug: string;
  name: string;
  icon: string;
  classLimit?: string;
  effectName?: string;
  effectTiers?: string[];
  source?: string;
  characterName?: string;
  /** Page détail, chemin sans préfixe de langue (`/equipment/<slug>`). */
  href: string;
}

/** Persos PUBLIÉS (ceux qui ont une fiche), nom d'affichage EN, triés par nom. */
export function buildBotCharacters(): BotCharacter[] {
  return getAllCharacters()
    .flatMap((c) => {
      const slug = slugForId(c.id);
      if (!slug) return [];
      return [
        {
          slug,
          name: characterDisplayName(c, 'en'),
          element: c.element,
          class: c.class,
          rarity: c.rarity,
          id: c.id,
          href: `/characters/${slug}`,
          icon: relativeImg(img.face(c.id)),
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Guides visibles (les `hidden` restent hors Discord, comme hors listes). */
export function buildBotGuides(): BotGuide[] {
  return listGuides()
    .filter((g) => !g.hidden)
    .map((g) => ({
      category: g.category,
      slug: g.slug,
      title: g.title.en,
      href: `/guides/${g.category}/${g.slug}`,
    }));
}

/**
 * Codes promo ACTIFS aujourd'hui (UTC) : le bot annonce un code quand il entre
 * dans cette liste, donc un code saisi à l'avance part à sa date de début.
 * Lecture FRAÎCHE de R2 : un code sauvé en admin part dans la minute.
 */
export async function buildBotCoupons(): Promise<BotCoupon[]> {
  const { codes } = await getActiveCoupons('en', undefined, 0);
  return codes.map((c) => ({
    code: c.code,
    start: c.start,
    end: c.end,
    rewards: c.rewards.map((r) => ({ name: r.item.name, qty: r.qty })),
    href: '/coupons',
    redeemUrl: COUPON_REDEEM_URL,
  }));
}

/** Nombre d'entrées servies : le bot n'annonce de toute façon que les plus récentes. */
const BOT_CHANGELOG_LIMIT = 20;

/** `img.*` préfixe la base R2 ; le contrat du bot veut le chemin nu (cf. en-tête). */
const IMG_BASE = process.env.NEXT_PUBLIC_IMG_BASE ?? '';
const relativeImg = (src: string): string =>
  IMG_BASE && src.startsWith(IMG_BASE) ? src.slice(IMG_BASE.length) : src;

/** Entrées publiées du journal (brouillons et dates futures exclus par `getChangelog`). */
export function buildBotChangelog(): BotChangelogEntry[] {
  return getChangelog('en', { limit: BOT_CHANGELOG_LIMIT }).map((e) => {
    const src = changelogThumb(e);
    const thumb = src && relativeImg(src);
    return {
      id: e.id,
      date: e.date,
      type: e.type,
      title: e.title,
      content: e.content,
      href: changelogHref(e.link) ?? '/changelog',
      ...(thumb ? { thumb } : {}),
    };
  });
}

const equipmentHref = (slug: string): string => `/equipment/${slug}`;

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/**
 * Les textes de jeu portent des balises `<color=…>` — un embed Discord n'en veut
 * pas — et des `\n` LITTÉRAUX, convertis en vrais sauts de ligne comme le site.
 */
const embedText = (s: string): string => gameLineBreaks(s.replace(/<\/?color[^>]*>/g, ''));

/**
 * Passifs d'un item en lignes d'embed, une ligne par palier. Armes et
 * amulettes (`byLevel` faux) : valeurs par percée, on montre la MAX (la valeur
 * que le joueur vise — montrer min et max doublerait la taille pour rien, un
 * embed est borné à 1024 caractères par champ). Talismans et EE : valeurs aux
 * niveaux déclarés, chaque palier dit SA valeur, comme la page détail.
 */
function passiveView(
  refs: PassiveRef[],
  byLevel: boolean,
): { effectName?: string; effectTiers?: string[] } {
  const tiers = refs.flatMap((ref) => {
    const [p] = resolvePassives([ref], 'en');
    if (!p) return [];
    const text = byLevel ? passiveTextAtLevel(ref, 'en')! : (p.last ?? p.first);
    return [{ name: p.name, line: `Lv.${p.level}: ${embedText(text)}` }];
  });
  if (!tiers.length) return {};
  return { effectName: tiers[0].name, effectTiers: tiers.map((p) => p.line) };
}

/** Source d'obtention en une chaîne (même assemblage que la page détail). */
function sourceText(source: ResolvedSource | undefined, t: TFunction): string | undefined {
  if (!source) return undefined;
  const parts = [
    ...source.bosses.map((b) => b.name.en),
    ...source.shops.map((s) => shopSourceLabel(s, t)),
    ...(source.label ? [source.label] : []),
  ];
  return parts.length ? parts.join(' · ') : undefined;
}

/**
 * Items d'un slot de familles. Une famille multi-classes (Briareos/Gorgon)
 * s'éclate en UNE entrée PAR variante — comme ses pages détail : nom suffixé
 * `[Defender]`, slug/icône/passif de la variante.
 */
function familyItems(
  type: 'weapon' | 'amulet' | 'talisman',
  families: GearFamily[],
  t: TFunction,
): BotItem[] {
  const byLevel = type === 'talisman';
  return families.flatMap((f) => {
    const source = sourceText(f.source, t);
    if (f.classPassives) {
      return f.classPassives.map((v) => ({
        type,
        slug: v.slug,
        name: withClassSuffix(f.name, v.classLimit).en,
        icon: `/images/equipment/${v.icon}.webp`,
        classLimit: cap(v.classLimit),
        ...passiveView(v.passives, byLevel),
        ...(source ? { source } : {}),
        href: equipmentHref(v.slug),
      }));
    }
    return [
      {
        type,
        slug: f.slug,
        name: f.name.en,
        icon: `/images/equipment/${f.icon}.webp`,
        ...(f.classLimits.length ? { classLimit: f.classLimits.map(cap).join(' / ') } : {}),
        ...passiveView(f.passives, byLevel),
        ...(source ? { source } : {}),
        href: equipmentHref(f.slug),
      },
    ];
  });
}

/**
 * Noms DISTINCTS des pièces Chaos : le bot retrouve un objet par son nom exact,
 * or le jeu a trois « Chaos Reactor » et trois « Chaos Module – <classe> ». Un
 * homonyme prend son grade (« [Legendary] »), puis « Fixed » s'il en reste deux
 * (lignes fixes), comme les slugs (`equipment-chaos.ts`) ; même forme crochetée
 * que les variantes de classe.
 */
function chaosNames(
  items: { id: string; name: string; grade: string; fixed: boolean }[],
): Map<string, string> {
  const grades = getGlossaries().grades;
  const homonyms = (names: string[]) => {
    const count = new Map<string, number>();
    for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
    return names.map((n) => count.get(n)! > 1);
  };
  const tags: string[][] = items.map(() => []);
  const label = (i: number) =>
    tags[i].length ? `${items[i].name} [${tags[i].join(', ')}]` : items[i].name;
  homonyms(items.map((x) => x.name)).forEach((dup, i) => {
    if (dup) tags[i].push(grades[items[i].grade]?.en ?? items[i].grade);
  });
  homonyms(items.map((_, i) => label(i))).forEach((dup, i) => {
    if (dup && items[i].fixed) tags[i].push('Fixed');
  });
  return new Map(items.map((x, i) => [x.id, label(i)]));
}

const ELEMENT_NOTE = 'vs. one element';

/**
 * Réacteurs pour /item, en lignes COURTES (le pool Legendary a 190 options) :
 * une ligne par stat à sa valeur max, les dix lignes élémentaires résumées en
 * deux (« Elemental DMG Increase 40% (vs. one element) ») ; un réacteur à
 * lignes fixes dit chaque ligne et sa valeur.
 */
function reactorItems(): BotItem[] {
  const reactors = getChaosReactors();
  const names = chaosNames(reactors.map((r) => ({ ...r, name: r.name.en })));
  return reactors.map((r) => {
    const blocks = reactorLineBlocks(r, 'en');
    const row = (x: (typeof blocks)[number]['rows'][number]) =>
      x.kind === 'element'
        ? `Elemental ${x.label} ${x.high} (${ELEMENT_NOTE})`
        : `${x.label} ${x.high}`;
    const effectTiers = blocks.flatMap((b) =>
      b.fixed
        ? b.lines.map((n) => `Line ${n}: ${b.rows.map(row).join(' / ')}`)
        : [
            `${b.lines.length} line${b.lines.length > 1 ? 's' : ''} at random, max values:`,
            ...b.rows.map(row),
          ],
    );
    return {
      type: 'reactor',
      slug: r.slug,
      name: names.get(r.id)!,
      icon: `/images/items/${r.icon}.webp`,
      effectName: 'Reactor Lines',
      effectTiers,
      href: equipmentHref(r.slug),
    };
  });
}

/** Modules pour /item : chaque effet au rang le plus fort (texte du jeu). */
function moduleItems(): BotItem[] {
  const modules = getChaosModules();
  const names = chaosNames(modules.map((m) => ({ ...m, name: m.name.en })));
  const title = getChaosModuleFile().effectTitle.en;
  return modules.map((m) => {
    const effects = moduleEffectViews(m, 'en').map((e) => embedText(e.desc));
    return {
      type: 'module',
      slug: m.slug,
      name: names.get(m.id)!,
      icon: `/images/items/${m.icon}.webp`,
      classLimit: cap(m.class),
      effectName: title,
      effectTiers: m.fixed ? effects : ['1 effect at random, max values:', ...effects],
      href: equipmentHref(m.slug),
    };
  });
}

/** Tout le catalogue /item : armes, amulettes, sets, talismans, EE, pièces Chaos. */
export function buildBotItems(t: TFunction): BotItem[] {
  const sets: BotItem[] = getSetViews('en').map((s) => {
    const source = sourceText(s.source, t);
    return {
      type: 'set',
      slug: s.slug,
      name: s.name.en,
      icon: `/images/equipment/${s.icon}.webp`,
      effectName: 'Set Effects',
      // Palier 0 = base, palier 1 = set enchanté (mêmes libellés que le site).
      effectTiers: s.tiers.flatMap((tier, i) => {
        const tag = i === 0 ? '' : ' (enchanted)';
        return [
          ...(tier.p2 ? [`2-Set${tag}: ${embedText(tier.p2)}`] : []),
          ...(tier.p4 ? [`4-Set${tag}: ${embedText(tier.p4)}`] : []),
        ];
      }),
      ...(source ? { source } : {}),
      href: equipmentHref(s.slug),
    };
  });

  const ee: BotItem[] = getEEViews().map((e) => {
    const owner = getCharacter(e.characterId);
    const slug = slugifyEquipment(e.name.en);
    return {
      type: 'ee',
      slug,
      name: e.name.en,
      icon: `/images/characters/ee/${e.characterId}.webp`,
      ...(owner ? { classLimit: cap(owner.class) } : {}),
      ...passiveView(e.passives, true),
      ...(owner ? { characterName: characterDisplayName(owner, 'en') } : {}),
      href: equipmentHref(slug),
    };
  });

  return [
    ...familyItems('weapon', getWeaponFamilies(), t),
    ...familyItems('amulet', getAmuletFamilies(), t),
    ...sets,
    ...familyItems('talisman', getTalismanFamilies(), t),
    ...ee,
    ...reactorItems(),
    ...moduleItems(),
  ].sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
}
