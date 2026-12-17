/**
 * monthly-report — l'onglet « Rapport mensuel » : ce que la page reçoit pour
 * composer le résumé du mois (les nouveautés du site, les guides mis à jour et
 * son trafic), et où s'arrêtait le dernier envoi.
 *
 * Quick n'envoie rien : le texte se copie, puis « Marquer comme envoyé » retient
 * la période couverte. Cet état est LOCAL (`.quick/monthly-report.json`, hors de
 * git) ; rien n'est committé.
 *
 * La composition du mail est dans `ui/monthly-report.mjs`, que la page charge.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { changelogHref } from '@/components/changelog/presentation';
import { loadChangelog } from '@/lib/admin/changelog-store';
import { bulletSegments, isBulletLink } from '@/lib/changelog-bullets';
import type { ChangelogEntry, ChangelogType } from '@/lib/data/changelog';
import { listGuides, type Guide } from '@/lib/data/guides';
import { veryHardStageOf } from '@/lib/data/very-hard';
import { cloudflareMissing } from './cloudflare';
import { mailIssues, plainText, type MailEntry, type MailSection } from './ui/monthly-report.mjs';

const SITE = 'https://outerpedia.com';
const LOCAL_PATH = resolve('.quick/monthly-report.json');

/**
 * Le dernier envoi : la FIN de la période couverte (pas le jour de l'envoi, une
 * entrée publiée entre les deux serait perdue), et les entrées parties.
 */
export interface SentMail {
  date: string;
  ids: string[];
}

/** Le fichier local. `subject`, posé à la main, remplace le début de l'objet du mail. */
export interface LocalState {
  sent: SentMail | null;
  subject: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Le fichier local ; absent ou illisible, aucun envoi connu. */
export function parseLocal(raw: string | null): LocalState {
  let s: (Partial<SentMail> & { subject?: unknown }) | null = null;
  try {
    s = JSON.parse(raw ?? '');
  } catch {
    /* absent ou illisible */
  }
  return {
    sent:
      typeof s?.date === 'string' && DATE.test(s.date)
        ? {
            date: s.date,
            ids: Array.isArray(s.ids) ? s.ids.filter((id) => typeof id === 'string') : [],
          }
        : null,
    subject: typeof s?.subject === 'string' ? s.subject.trim() : '',
  };
}

const SECTION: Record<ChangelogType, MailSection> = {
  character: 'characters',
  guide: 'guides',
  update: 'pages',
  feature: 'pages',
  fix: 'pages',
  news: 'news',
};

/** Une puce sans son balisage (gras, liens). */
const flat = (line: string): string =>
  bulletSegments(line)
    .map((s) => (isBulletLink(s) ? s.label.map((p) => p.text).join('') : s.text))
    .join('');

/** Un texte du site sur une ligne de mail : ponctuation ASCII, sans espace avant « : ». */
const clean = (s: string): string =>
  plainText(s)
    .replace(/\s+/g, ' ')
    .replace(/ :(?= )/g, ':')
    .trim();

/**
 * La ligne d'une entrée, sans son lien : le titre anglais et TOUTES ses puces,
 * en phrases. Un guide n'a que son titre (sa puce le répète) ; un perso, son
 * titre et ce que la fiche contient ; un texte qui commence par le titre se suffit.
 */
export function entryText(e: Pick<ChangelogEntry, 'type' | 'title' | 'content'>): string {
  const title = clean(e.title.en ?? '');
  const line = (e.content.en ?? [])
    .map((b) => clean(flat(b)))
    .filter(Boolean)
    .map((b) => (/[.!?:;]$/.test(b) ? b : `${b}.`))
    .join(' ')
    .replace(/\.$/, '');
  if (!line || e.type === 'guide') return title;
  if (e.type === 'character') {
    const has = /has been added to the database with (.+)$/.exec(line);
    if (has) return `${title}: ${has[1]}`;
  }
  return line.toLowerCase().startsWith(title.toLowerCase()) ? line : `${title}: ${line}`;
}

/** Ce que la page lit d'un guide. */
export type ReportGuide = Pick<
  Guide,
  'category' | 'slug' | 'title' | 'updated' | 'hidden' | 'order' | 'dungeons'
>;

const guideKey = (g: ReportGuide): string => `${g.category}/${g.slug}`;

/**
 * Les guides (`<catégorie>/<slug>`) qu'une entrée du journal annonce : ceux que
 * visent son lien et ceux de ses puces. Une série Very Hard n'a qu'un lien, celui
 * de l'onglet : il vaut pour les guides de cet onglet datés au plus tard du jour de
 * l'entrée, pas pour un guide publié après elle (R-180). Un lien vers une catégorie
 * entière ne vise aucun guide.
 */
export function coveredGuides(
  e: Pick<ChangelogEntry, 'date' | 'link' | 'content'>,
  guides: readonly ReportGuide[],
): string[] {
  const hrefs = [
    changelogHref(e.link) ?? '',
    ...(e.content.en ?? []).flatMap((b) =>
      bulletSegments(b).flatMap((s) => (isBulletLink(s) ? [s.href] : [])),
    ),
  ].map((href) => new URL(href, SITE));
  return guides
    .filter((g) =>
      hrefs.some(
        ({ pathname, hash }) =>
          pathname === `/guides/${guideKey(g)}` ||
          (pathname === `/guides/${g.category}` &&
            hash === '#tab=very-hard' &&
            (g.updated ?? '') <= e.date &&
            g.dungeons?.some((d) => veryHardStageOf(d))),
      ),
    )
    .map(guideKey);
}

/**
 * Une ligne par guide VISIBLE, à la date de sa dernière mise à jour (`meta.updated`,
 * posée au commit). La date est dans l'id : un guide déjà parti dans un mail revient
 * s'il est re-daté depuis.
 */
export function guideEntries(guides: readonly ReportGuide[]): MailEntry[] {
  return guides
    .filter((g) => !g.hidden && g.updated)
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        (a.order ?? Infinity) - (b.order ?? Infinity) ||
        a.slug.localeCompare(b.slug),
    )
    .map((g) => {
      const guide = guideKey(g);
      const text = clean(g.title.en);
      return {
        id: `${guide}@${g.updated}`,
        date: g.updated!,
        type: 'update',
        section: 'updated-guides',
        keep: !mailIssues(text).forbidden.length,
        text,
        url: `${SITE}/guides/${guide}`,
        guide,
      };
    });
}

/**
 * Les entrées PUBLIÉES au jour `today` (ni brouillon, ni date à venir), prêtes
 * pour le mail. Gardées d'office sauf les news, les correctifs, et une entrée
 * dont le texte porte un mot qui ne doit pas partir.
 */
export function mailEntries(
  list: readonly ChangelogEntry[],
  today: string,
  guides: readonly ReportGuide[] = [],
): MailEntry[] {
  return list
    .filter((e) => !e.draft && e.date <= today)
    .map((e) => {
      const text = entryText(e);
      const href = changelogHref(e.link);
      const section = SECTION[e.type];
      return {
        id: e.id,
        date: e.date,
        type: e.type,
        section:
          e.link?.kind === 'tool'
            ? 'tools'
            : section === 'pages' && e.link?.kind === 'guide'
              ? 'updated-guides'
              : section,
        keep: e.type !== 'news' && e.type !== 'fix' && !mailIssues(text).forbidden.length,
        text,
        url: href ? new URL(href, SITE).href : '',
        covers: coveredGuides(e, guides),
      };
    });
}

/** Les lectures et l'écriture de l'onglet, injectées : le journal, les guides, le jour, le fichier local. */
export interface MonthlyReportDisk {
  loadChangelog: () => ChangelogEntry[];
  listGuides: () => readonly ReportGuide[];
  today: () => string;
  readLocal: () => string | null;
  writeLocal: (text: string) => void;
}

export const MONTHLY_REPORT_DISK: MonthlyReportDisk = {
  loadChangelog,
  listGuides,
  today: () => new Date().toISOString().slice(0, 10),
  readLocal: () => {
    try {
      return readFileSync(LOCAL_PATH, 'utf8');
    } catch {
      return null;
    }
  },
  // À côté puis renommé, comme l'historique Discord : jamais de fichier tronqué.
  writeLocal: (text) => {
    mkdirSync(dirname(LOCAL_PATH), { recursive: true });
    const tmp = `${LOCAL_PATH}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, LOCAL_PATH);
  },
};

/** `GET /api/monthly-report/state`. De Cloudflare, seulement ce qui manque pour le lire. */
export function monthlyReportState(
  disk: MonthlyReportDisk = MONTHLY_REPORT_DISK,
  env: Record<string, string | undefined> = process.env,
) {
  const today = disk.today();
  const guides = disk.listGuides();
  return {
    today,
    ...parseLocal(disk.readLocal()),
    entries: [...mailEntries(disk.loadChangelog(), today, guides), ...guideEntries(guides)],
    cloudflare: { missing: cloudflareMissing(env) },
  };
}

/**
 * « Marquer comme envoyé » : la fin de la période du mail et ses entrées. La
 * suivante repart de ce jour COMPRIS. Une période qui n'avance pas (un second
 * clic, un ancien mail refait) AJOUTE ses entrées sans faire reculer la date.
 * `to` absent, illisible ou à venir : aujourd'hui.
 */
export function markSent(
  to: unknown,
  ids: string[],
  disk: MonthlyReportDisk = MONTHLY_REPORT_DISK,
) {
  const today = disk.today();
  const end = typeof to === 'string' && DATE.test(to) && to < today ? to : today;
  const { sent: before, subject } = parseLocal(disk.readLocal());
  const sent: SentMail =
    !before || end > before.date
      ? { date: end, ids: [...new Set(ids)] }
      : { date: before.date, ids: [...new Set([...before.ids, ...ids])] };
  disk.writeLocal(`${JSON.stringify({ ...sent, ...(subject && { subject }) }, null, 2)}\n`);
  return {
    ok: true,
    log: [`envoi marqué jusqu’au ${end} (local, rien à pousser)`],
    sent,
  };
}
