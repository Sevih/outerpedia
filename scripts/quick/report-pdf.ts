/**
 * report-pdf — le rapport mensuel en fichier : `.quick/reports/<AAAA-MM>.pdf`,
 * hors de git. Imprimé par le navigateur DÉJÀ installé, sans tête : aucune
 * dépendance de rendu. Profil jetable (celui du poste n'est ni lu ni verrouillé)
 * et environnement sans les secrets de `.env.local`.
 */
import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvLocal } from '@datagen/lib/env';
import { childEnv } from './claude-draft';
import { BROWSER, findProgram } from './programs';
import type { Report } from './report-data';
import { reportHtml, type ReportEntry } from './report-html';
import { MAIL_SECTIONS, mailIssues } from './ui/monthly-report.mjs';

const REPORTS = resolve('.quick/reports');
const LOGO = resolve('public/icons/icon-192x192.png');
const TIMEOUT_MS = 60_000;

/** Le fichier d'un mois (`2026-12`) ; `null` si ce n'en est pas un : il vient d'une adresse. */
export const reportPath = (month: string): string | null =>
  /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) ? join(REPORTS, `${month}.pdf`) : null;

/** Les arguments de l'impression. `--no-pdf-header-footer` : ni date ni adresse en marge. */
export const printArgs = (html: string, pdf: string, profile: string): string[] => [
  '--headless',
  '--no-first-run',
  '--disable-extensions',
  '--disable-background-networking',
  `--user-data-dir=${profile}`,
  '--no-pdf-header-footer',
  `--print-to-pdf=${pdf}`,
  pathToFileURL(html).href,
];

/** Imprime `html` dans `target`, remplacé d'un coup. */
export async function printPdf(html: string, target: string): Promise<void> {
  const browser = findProgram(BROWSER);
  mkdirSync(REPORTS, { recursive: true });
  // À côté de la cible : un renommage ne traverse pas les systèmes de fichiers.
  const dir = mkdtempSync(join(REPORTS, 'tmp-'));
  try {
    const [page, pdf] = [join(dir, 'report.html'), join(dir, 'report.pdf')];
    writeFileSync(page, html);
    await new Promise<void>((done, fail) =>
      execFile(
        browser,
        printArgs(page, pdf, join(dir, 'profile')),
        {
          env: childEnv(process.env, Object.keys(loadEnvLocal())) as NodeJS.ProcessEnv,
          timeout: TIMEOUT_MS,
          windowsHide: true,
        },
        (e) => (e ? fail(new Error(`impression du PDF : ${e.message.split('\n')[0]}`)) : done()),
      ),
    );
    if (!existsSync(pdf)) throw new Error('impression du PDF : le navigateur n’a rien écrit');
    renameSync(pdf, target);
  } finally {
    // Sous Windows, le navigateur tient parfois son profil un instant de plus.
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** Les entrées reçues de la page : seulement ce que le rapport montre, liens `https` seuls. */
export function parseEntries(raw: unknown): ReportEntry[] {
  return (Array.isArray(raw) ? raw : []).flatMap((e: Partial<Record<string, unknown>> | null) => {
    const section = MAIL_SECTIONS.find((s) => s.id === e?.section)?.id;
    if (!section || typeof e?.text !== 'string') return [];
    const url = typeof e.url === 'string' && e.url.startsWith('https://') ? e.url : '';
    return [{ section, text: e.text, url }];
  });
}

/**
 * `POST /api/monthly-report/pdf` : le rapport du mois de `to`. Refusé si un mot
 * écarté des textes publics y figure, comme la copie du mail. `change: false` :
 * sans l'évolution sur les 30 jours d'avant.
 */
export async function makeReport(
  report: Report | null,
  { to, entries, change }: { to?: unknown; entries?: unknown; change?: unknown },
  print: (html: string, target: string) => Promise<void> = printPdf,
): Promise<{ ok: boolean; log: string[]; month?: string }> {
  const month = typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to.slice(0, 7) : '';
  const target = reportPath(month);
  if (!target) return { ok: false, log: ['rapport : fin de période illisible'] };
  if (!report) return { ok: false, log: ['rapport : lis d’abord les chiffres chez Cloudflare'] };
  const list = parseEntries(entries);
  const shown = change === false ? { ...report, previous: { visits: null, views: null } } : report;
  const render = (logo: string) => reportHtml(shown, list, { date: `${month}-01`, logo });
  const { forbidden } = mailIssues(render(''));
  if (forbidden.length)
    return { ok: false, log: [`rapport : à retirer d’abord : ${forbidden.join(', ')}`] };
  try {
    const logo = `data:image/png;base64,${readFileSync(LOGO).toString('base64')}`;
    await print(render(logo), target);
  } catch (e: unknown) {
    return { ok: false, log: [e instanceof Error ? e.message : String(e)] };
  }
  return { ok: true, log: [`rapport écrit : .quick/reports/${month}.pdf (local)`], month };
}
