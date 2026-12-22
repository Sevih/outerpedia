import { CHANGELOG_ID_RE, loadChangelog, saveChangelog } from '@/lib/admin/changelog-store';
import {
  CHANGELOG_LINK_KINDS,
  CHANGELOG_TEMPLATES,
  CHANGELOG_TYPES,
  CHARACTER_SCOPE,
  fillTemplate,
  templateDefaults,
  UPDATE_MODES,
  updateGuideName,
  unfilledFields,
  type FilledTemplate,
  type TemplateValue,
} from '@/lib/admin/changelog-templates';
import { GUIDE_CATEGORIES } from '@/lib/data/guide-categories';
import {
  resolveChangelogEntry,
  type ChangelogEntry,
  type ChangelogLink,
  type ChangelogType,
  type UnsavedChangelogEntry,
} from '@/lib/data/changelog';
import { characterDisplayName, getCharacterListItems, slugForId } from '@/lib/data/characters';
import { getEEViews } from '@/lib/data/equipment';
import { listGuides } from '@/lib/data/guides';
import { DEFAULT_LANG, LANGS, isValidLang, normalizeLang, type Lang } from '@/lib/i18n/config';
import { getT } from '@/i18n';
import { bulletSegments, type BulletSegment } from '@/lib/changelog-bullets';
import { localePath } from '@/lib/navigation';
import {
  CHANGELOG_TYPE_ICON,
  changelogGotoKey,
  changelogHref,
  changelogThumb,
  formatChangelogDate,
} from '@/components/changelog/presentation';
import {
  ISO_DAY,
  NOTE_LANGS,
  type Outcome,
  type Report,
  STALE_LIST,
  canonJson,
  journal,
  perLang,
} from './common';
import { commitPaths } from './git';

// -------------------------------------------------------- journal du site ----

/** Le seul fichier que l'onglet « Journal du site » écrit et committe. */
const CHANGELOG_PATH = 'data/curated/changelog.json';

/** Les lectures de l'onglet « Journal du site », injectées : le curé, le jour. */
export interface ChangelogDisk {
  loadChangelog: () => ChangelogEntry[];
  /** Le jour UTC — la date d'une entrée est aussi sa mise en ligne. */
  today: () => string;
}

/** Celles de la route : le store de l'admin, l'horloge. */
export const CHANGELOG_DISK: ChangelogDisk = {
  loadChangelog,
  today: () => new Date().toISOString().slice(0, 10),
};

/**
 * Les guides que le gabarit « Mise à jour » propose sous son champ Guide : ceux
 * des catégories de son champ Mode (`UPDATE_MODES`), cachés compris et
 * marqués, dans l'ordre des modes puis par nom. Le nom est le titre anglais du
 * `meta.json` sans « <Mode> Guide » (`updateGuideName`) ; un choix pose nom,
 * mode et slug.
 */
function updateGuides() {
  const rank = new Map<string, number>(UPDATE_MODES.map((m, i) => [m.category, i]));
  return listGuides()
    .filter((g) => rank.has(g.category))
    .map((g) => ({
      name: updateGuideName(g.title[DEFAULT_LANG] ?? ''),
      mode: UPDATE_MODES[rank.get(g.category) ?? 0].mode,
      category: g.category,
      slug: g.slug,
      hidden: Boolean(g.hidden),
    }))
    .sort(
      (a, b) =>
        (rank.get(a.category) ?? 0) - (rank.get(b.category) ?? 0) || a.name.localeCompare(b.name),
    );
}

/**
 * Les guides que le gabarit « Guide » propose sous son champ Guide, filtrés
 * par la page sur la catégorie choisie : tous les guides du site, cachés
 * compris et marqués (un guide neuf l'est souvent encore), dans l'ordre des
 * catégories de la landing puis par nom. Le nom est le titre anglais du
 * `meta.json` ; un choix pose nom, catégorie et slug.
 */
function changelogGuides() {
  const order = (c: string) =>
    GUIDE_CATEGORIES[c as keyof typeof GUIDE_CATEGORIES]?.order ?? Number.MAX_SAFE_INTEGER;
  return listGuides()
    .map((g) => ({
      name: g.title[DEFAULT_LANG] ?? g.slug,
      category: g.category,
      slug: g.slug,
      hidden: Boolean(g.hidden),
    }))
    .sort((a, b) => order(a.category) - order(b.category) || a.name.localeCompare(b.name));
}

/**
 * L'onglet « Journal du site » : `changelog.json` tel que le disque le porte,
 * dans l'ordre du fichier, le jour UTC, le roster (id, nom complet anglais,
 * slug — la recherche du gabarit Perso et du lien d'une entrée), les guides du
 * gabarit « Mise à jour » (`updateGuides`) et ceux du gabarit « Guide »
 * (`catalog`, `changelogGuides`), les gabarits avec leurs champs
 * préremplis au jour, et les libellés des types et des sortes de lien : la
 * page n'en recopie aucun.
 *
 * `langs.file` est l'ordre des langues dans le fichier (celui de `LANGS`),
 * `langs.shown` celui de l'écran, comme Gear reco : l'anglais, puis le français
 * et l'espagnol que Sevih relit, puis le reste.
 */
export function changelogState(disk: ChangelogDisk = CHANGELOG_DISK) {
  const today = disk.today();
  return {
    entries: disk.loadChangelog(),
    today,
    roster: getCharacterListItems()
      .map((c) => ({ id: c.id, name: characterDisplayName(c), slug: slugForId(c.id) ?? '' }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    guides: updateGuides(),
    catalog: changelogGuides(),
    templates: CHANGELOG_TEMPLATES.map((t) => {
      const defaults = templateDefaults(t, today);
      return {
        id: t.id,
        label: t.label,
        type: t.type,
        fields: t.fields.map((f) => ({
          key: f.key,
          label: f.label,
          kind: f.kind,
          value: defaults[f.key] ?? '',
          placeholder: f.placeholder ?? '',
          options: (f.options ?? []).map((o) => ({ value: o.value, label: o.label ?? o.value })),
        })),
      };
    }),
    types: CHANGELOG_TYPES,
    linkKinds: CHANGELOG_LINK_KINDS,
    langs: {
      default: DEFAULT_LANG,
      file: LANGS,
      shown: [...NOTE_LANGS, ...LANGS.filter((l) => !NOTE_LANGS.includes(l))],
    },
  };
}

/**
 * Un gabarit rempli, prêt à poser en tête de liste : `fillTemplate`, appelé
 * ICI — la page n'a ni les noms du roster dans les six langues ni la règle de
 * remplissage, et une seule copie ne peut pas diverger de l'autre. Rien ne
 * s'écrit.
 *
 * `values` : les champs saisis dans le formulaire du gabarit. Pour le gabarit
 * Perso, `character` est l'id du perso choisi : son nom par langue
 * (`characterDisplayName`), son slug (`slugForId`), et la variante « exclusive
 * equipment » quand le jeu lui en connaît un. Un champ laissé vide n'est PAS
 * une erreur : il reste écrit dans l'entrée (`{guide}`), refusé seulement à
 * l'enregistrement.
 */
export function fillChangelogTemplate(
  templateId: unknown,
  values: unknown,
  today: string,
): (FilledTemplate & { date: string }) | { error: string } {
  const template = CHANGELOG_TEMPLATES.find((t) => t.id === templateId);
  if (!template) return { error: `gabarit inconnu : ${String(templateId ?? '')}` };
  const given: Record<string, TemplateValue> = {};
  if (values && typeof values === 'object')
    for (const [key, value] of Object.entries(values))
      if (typeof value === 'string') given[key] = value;

  const picked: Record<string, TemplateValue> = {};
  const who = template.fields.find((f) => f.kind === 'character');
  if (who) {
    const c = getCharacterListItems().find((x) => x.id === given.character);
    if (!c) return { error: `perso inconnu : ${String(given.character ?? '') || '(aucun)'}` };
    picked[who.key] = perLang((l) => characterDisplayName(c, l));
    picked.slug = slugForId(c.id) ?? '';
    given.scope ??= getEEViews().some((e) => e.characterId === c.id)
      ? CHARACTER_SCOPE.ee
      : CHARACTER_SCOPE.base;
  }
  return {
    ...fillTemplate(template, { ...templateDefaults(template, today), ...given, ...picked }),
    date: today,
  };
}

/** Les sortes de lien qu'une entrée peut porter. */
const CHANGELOG_LINKS = new Set<string>(CHANGELOG_LINK_KINDS.map((k) => k.value).filter(Boolean));

/** Le lien d'une entrée reçue : une sorte connue et une valeur, sinon aucun. */
function cleanChangelogLink(raw: unknown): ChangelogLink | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { kind, slug, href } = raw as Record<string, unknown>;
  if (typeof kind !== 'string' || !CHANGELOG_LINKS.has(kind)) return undefined;
  const value = kind === 'character' ? slug : href;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return kind === 'character'
    ? { kind, slug: value.trim() }
    : { kind: kind as Exclude<ChangelogLink['kind'], 'character'>, href: value.trim() };
}

/**
 * Une entrée reçue de la page, réduite à ce que le fichier porte — la règle de
 * l'éditeur de l'admin (`toEntry`) : les clés du fichier et elles seules, dans
 * son ordre ; un titre vide ou une langue sans puce ne s'écrivent pas ; `draft`
 * seulement s'il est vrai. L'ordre des langues reçu est gardé : une entrée du
 * disque renvoyée intacte se réécrit à l'identique, id compris (aucun diff sur
 * ce que la page n'a pas touché). `image`, que l'éditeur de l'admin perdait,
 * est gardée. Un `id` bien formé est gardé ; une entrée de gabarit n'en a pas,
 * `saveChangelog` le lui attribue.
 */
function cleanChangelogEntry(raw: unknown): UnsavedChangelogEntry {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const perKnownLang = <T>(map: unknown, keep: (v: unknown) => T | undefined) => {
    const out: Partial<Record<Lang, T>> = {};
    if (map && typeof map === 'object')
      for (const [lang, v] of Object.entries(map)) {
        const kept = isValidLang(lang) ? keep(v) : undefined;
        if (kept !== undefined) out[lang as Lang] = kept;
      }
    return out;
  };
  const text = (v: unknown): string | undefined =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;
  const lines = (v: unknown): string[] | undefined => {
    const kept = Array.isArray(v) ? v.flatMap((x) => text(x) ?? []) : [];
    return kept.length ? kept : undefined;
  };
  const link = cleanChangelogLink(e.link);
  const image = text(e.image);
  const id = typeof e.id === 'string' && CHANGELOG_ID_RE.test(e.id) ? e.id : undefined;
  return {
    ...(id && { id }),
    date: String(e.date ?? ''),
    type: String(e.type ?? '') as ChangelogType,
    title: perKnownLang(e.title, text),
    content: perKnownLang(e.content, lines),
    ...(link && { link }),
    ...(image && { image }),
    ...(e.draft === true && { draft: true }),
  };
}

/** Un refus situé : `index` est le rang de l'entrée dans la liste envoyée. */
export interface ChangelogIssue {
  index: number | null;
  message: string;
}

/** Situe un refus de `saveChangelog` (« Entrée 3 : titre EN requis. »). */
function locateChangelogError(error: string): ChangelogIssue {
  const m = /^Entrée (\d+) /.exec(error);
  return { index: m ? Number(m[1]) - 1 : null, message: error };
}

/** La lecture et les deux écritures de `saveChangelogList`, injectées : le store, git. */
export interface ChangelogDeps {
  loadChangelog: () => ChangelogEntry[];
  saveChangelog: (list: UnsavedChangelogEntry[]) => Promise<string[]>;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
}

/** Celles de la route : le store de l'admin, le vrai `commitPaths`. */
export const CHANGELOG_DEPS: ChangelogDeps = { loadChangelog, saveChangelog, commitPaths };

/** Au-delà, le message de commit compte les entrées au lieu de les nommer. */
const CHANGELOG_NAMED = 3;

/** `chore(changelog): Demiurge Lambda, Annihilator` — ou leur nombre, au-delà de trois. */
function changelogCommitMessage(changed: string[]): string {
  if (changed.length > CHANGELOG_NAMED) return `chore(changelog): ${changed.length} entrées`;
  const titles = changed.map((t) => t.trim()).filter(Boolean);
  return `chore(changelog): ${titles.join(', ') || 'mise à jour du journal'}`;
}

/**
 * Enregistre la LISTE complète du journal (même contrat que la route admin :
 * l'écran est l'éditeur, il renvoie son état) : `saveChangelog` — la validation
 * de l'admin, puis le fichier —, puis un commit sur ce seul fichier. `changed`
 * porte les titres anglais des entrées qui ont bougé (ajoutées, modifiées,
 * retirées) : la page les connaît, le message de commit les dit.
 *
 * Pas de R2 : le site lit `changelog.json` par import statique, une entrée
 * n'est en ligne qu'après « Pousser » et le build de la CI.
 *
 * `was`, la liste telle que la page l'avait chargée, doit être ce que le disque
 * porte encore, sinon `stale` et rien n'est écrit (la règle des Bannières).
 *
 * Deux refus, qui n'écrivent ni ne committent RIEN, situés par rang (`issues`) :
 * un champ de gabarit encore écrit dans une entrée (`{guide}` — vu d'abord, le
 * store ne le connaît pas), puis la validation du store (titre anglais, type,
 * date).
 */
export async function saveChangelogList(
  list: unknown,
  was: unknown,
  changed: string[],
  deps: ChangelogDeps,
  report?: Report,
): Promise<Outcome & { issues: ChangelogIssue[]; written: boolean; stale: boolean }> {
  const refuse = (log: string[], issues: ChangelogIssue[] = [], stale = false) => ({
    ok: false,
    log,
    issues,
    written: false,
    stale,
  });
  if (!Array.isArray(list)) return refuse(['Liste d’entrées attendue.']);
  if (canonJson(was) !== canonJson(deps.loadChangelog())) return refuse([STALE_LIST], [], true);
  const entries = list.map(cleanChangelogEntry);

  const unfilled = entries.flatMap((e, index): ChangelogIssue[] => {
    const fields = unfilledFields(e);
    if (!fields.length) return [];
    const many = fields.length > 1 ? 's' : '';
    return [
      {
        index,
        message: `Entrée ${index + 1} : champ${many} de gabarit non rempli${many} — ${fields.map((f) => `{${f}}`).join(', ')}.`,
      },
    ];
  });
  const issues = unfilled.length
    ? unfilled
    : (await deps.saveChangelog(entries)).map(locateChangelogError);
  if (issues.length)
    return refuse(
      issues.map((i) => `REFUSÉ — ${i.message}`),
      issues,
    );

  const j = journal(report);
  const n = entries.length;
  j.done(
    `${n} entrée${n > 1 ? 's écrites' : ' écrite'} dans ${CHANGELOG_PATH} — lu au build : en ligne après « Pousser » et la CI.`,
  );
  const commit = deps.commitPaths([CHANGELOG_PATH], changelogCommitMessage(changed), report);
  return {
    ok: commit.ok,
    log: [...j.lines, ...commit.log],
    issues: [],
    written: true,
    stale: false,
  };
}

/** Ce que la page `/changelog` montrerait d'une entrée, dans une langue. */
export interface ChangelogPreview {
  type: ChangelogType;
  /** Le libellé du badge de type, dans la langue (`changelog.type.*`). */
  badge: string;
  /** L'emoji du type : la vignette de repli, quand `image` est `null`. */
  icon: string;
  /** La date comme la carte l'écrit ; telle que saisie si elle n'en est pas une. */
  date: string;
  title: string;
  /** Une puce = ses segments (`bulletSegments` : le gras et les liens `[libellé](cible)`). */
  bullets: BulletSegment[][];
  link: { kind: ChangelogLink['kind']; label: string; href: string } | null;
  /** L'adresse de la vignette — relative à la base des images quand elle commence par `/`. */
  image: string | null;
}

/**
 * L'aperçu de l'onglet « Journal du site » : une entrée EN COURS d'édition,
 * rendue par les fonctions de la page — `resolveChangelogEntry` (la langue,
 * repli anglais), `bulletSegments` (le gras, les liens), et la présentation de la carte
 * (`changelogThumb` : l'image explicite, sinon le portrait du perso ou la carte
 * du guide ; `changelogHref` ; les libellés i18n du badge et du lien). Rien ne
 * s'écrit, rien n'est validé : c'est un aperçu, un titre vide passe.
 *
 * Seul un type inconnu est refusé (la carte n'aurait ni badge ni icône). Tout
 * refus est RENDU, jamais levé.
 */
export async function previewChangelogEntry(
  entry: unknown,
  lang: unknown,
): Promise<ChangelogPreview | { error: string }> {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry))
    return { error: 'entry : une entrée du journal attendue' };
  const clean = cleanChangelogEntry(entry);
  if (!CHANGELOG_TYPES.some((t) => t.value === clean.type))
    return { error: `type inconnu : ${clean.type || '(vide)'}` };
  try {
    const l = normalizeLang(typeof lang === 'string' ? lang : DEFAULT_LANG);
    const t = await getT(l);
    // L'id ne s'affiche pas : une entrée de gabarit, qui n'en a pas encore, s'aperçoit pareil.
    const resolved = resolveChangelogEntry({ id: '', ...clean }, l);
    const href = changelogHref(resolved.link);
    const dated = ISO_DAY.test(resolved.date) && !Number.isNaN(Date.parse(resolved.date));
    return {
      type: resolved.type,
      badge: t(`changelog.type.${resolved.type}`),
      icon: CHANGELOG_TYPE_ICON[resolved.type],
      date: dated ? formatChangelogDate(resolved.date, l) : resolved.date,
      title: resolved.title,
      bullets: resolved.content.map(bulletSegments),
      link:
        resolved.link && href
          ? {
              kind: resolved.link.kind,
              label: t(changelogGotoKey(resolved.link.kind)),
              href: localePath(l, href),
            }
          : null,
      image: changelogThumb(resolved) ?? null,
    };
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
