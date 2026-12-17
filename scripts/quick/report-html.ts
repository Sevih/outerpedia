/**
 * report-html — le rapport mensuel en un document A4 complet (HTML, styles et
 * courbe SVG compris), que `report-pdf.ts` imprime. PUR.
 *
 * Papier blanc, l'encre et le bleu du site ; un bleu plus soutenu que son accent
 * (`#38bdf8`), trop pâle sur du blanc. Une seule teinte : chaque figure n'a
 * qu'une série. Le texte reste à l'encre, jamais à la couleur des données.
 *
 * Les marges de page sont les en-tête et pied d'un tableau, que l'impression
 * répète : avec `@page { margin: 0 }` le navigateur n'ajoute ni date ni adresse.
 */
import type { Report, Share } from './report-data';
import { MAIL_SECTIONS, monthLabel, plainText, type MailEntry } from './ui/monthly-report.mjs';
import { format, tone } from './ui/web-vitals.mjs';

/** Une nouveauté retenue dans le mail. */
export type ReportEntry = Pick<MailEntry, 'section' | 'text' | 'url'>;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const esc = (v: string): string => plainText(v).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const count = (n: number): string => n.toLocaleString('en-US');

const day = (
  date: string,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
): string =>
  new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** L'évolution d'un total, signée ; vide sans période d'avant. */
export function change(now: number | null, before: number | null): string {
  if (now === null || !before) return '';
  const pct = ((now - before) / before) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}% vs previous 30 days`;
}

/** Des graduations rondes de 0 à au moins `max`. */
export function ticks(max: number): number[] {
  const raw = Math.max(max, 1) / 4;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, ([1, 2, 5].find((m) => m * unit >= raw) ?? 10) * unit);
  return Array.from({ length: Math.ceil(Math.max(max, 1) / step) + 1 }, (_, i) => i * step);
}

/** La courbe des visites par jour : le maximum et le dernier jour seuls chiffrés. */
function chart(days: Report['days']): string {
  const [W, H, left, right, top, bottom] = [700, 190, 44, 44, 18, 24];
  const marks = ticks(Math.max(...days.map((d) => d.visits)));
  const high = marks[marks.length - 1];
  const x = (i: number) => left + (i * (W - left - right)) / Math.max(days.length - 1, 1);
  const y = (v: number) => H - bottom - (v / high) * (H - top - bottom);
  const tick = (v: number) => (high >= 10_000 && v ? `${v / 1000}K` : count(v));
  const line = days.map((d, i) => `${x(i).toFixed(1)},${y(d.visits).toFixed(1)}`).join(' L');
  const last = days.length - 1;
  const peak = days.reduce((best, d, i) => (d.visits > days[best].visits ? i : best), 0);
  const dot = (i: number, at: string) =>
    `<circle cx="${x(i).toFixed(1)}" cy="${y(days[i].visits).toFixed(1)}" r="4" class="dot"/><text class="value" ${at}>${count(days[i].visits)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visits per day, from ${esc(day(days[0].date))} to ${esc(day(days[last].date))}">
${marks.map((v) => `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${left - 8}" y="${y(v) + 3.5}" text-anchor="end">${tick(v)}</text>`).join('')}
${days.map((d, i) => ((last - i) % 7 ? '' : `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(day(d.date))}</text>`)).join('')}
<path d="M${line} L${x(last)},${y(0)} L${x(0)},${y(0)} Z" class="area"/><path d="M${line}" class="line"/>
${dot(last, `x="${x(last) + 8}" y="${y(days[last].visits) + 4}"`)}
${
  // Trop près du dernier jour, les deux chiffres se toucheraient.
  last - peak > 2
    ? dot(peak, `x="${x(peak).toFixed(1)}" y="${y(days[peak].visits) - 8}" text-anchor="middle"`)
    : ''
}
</svg>`;
}

/** Un découpage en barres ; la part est celle du total des pages vues. */
function bars(title: string, rows: readonly Share[], total: number | null): string {
  if (!rows.length) return '';
  const high = Math.max(...rows.map((r) => r.views), 1);
  return `<section class="bars"><h2>${esc(title)}</h2><table>${rows
    .map((r) => {
      const pct = total ? (r.views / total) * 100 : null;
      const label =
        pct === null ? count(r.views) : pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`;
      return `<tr><td class="name">${esc(r.name)}</td><td class="track"><i style="width:${((r.views / high) * 100).toFixed(1)}%"></i></td><td class="num">${esc(label)}</td></tr>`;
    })
    .join('')}</table></section>`;
}

const RATING = { ok: 'Good', warn: 'Needs improvement', ko: 'Poor', off: 'Not measured' } as const;
const METRICS = [
  ['lcp', 'Loading', 'Largest Contentful Paint', '2.5 s'],
  ['inp', 'Responsiveness', 'Interaction to Next Paint', '200 ms'],
  ['cls', 'Visual stability', 'Cumulative Layout Shift', '0.1'],
] as const;

const CSS = `
@page { size: A4; margin: 0 }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { margin: 0 auto; width: 210mm; background: #fff; color: #0b1120; font: 10pt/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif }
table { width: 100%; border-collapse: collapse }
td { padding: 0; vertical-align: middle }
.sheet > thead td, .sheet > tfoot td { height: 13mm }
.sheet > tbody > tr > td { padding: 0 14mm; vertical-align: top }
header { display: flex; align-items: center; gap: 14px; padding: 16px 20px; border-radius: 10px; background: #0b1120; color: #fff }
header img { width: 48px; height: 48px }
header p { margin: 2px 0 0; color: #cbd5e1; font-size: 9pt }
h1 { margin: 0; font-size: 17pt; line-height: 1.2 }
h2 { margin: 0 0 8px; font-size: 11pt; break-after: avoid }
h3 { margin: 10px 0 2px; font-size: 9.5pt; color: #475569; break-after: avoid }
section { margin-top: 20px }
section, li { break-inside: avoid }
section.content { break-inside: auto }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px }
.tile { padding: 12px 16px; border: 1px solid #cbd5e1; border-radius: 10px }
.tile span, .tile small { display: block; color: #475569; font-size: 9pt }
.tile strong { display: block; font-size: 19pt; line-height: 1.25 }
.state { display: flex; align-items: center; gap: 6px; font-weight: 600 }
.state::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #64748b }
.state.ok::before { background: #16a34a }
.state.warn::before { background: #d97706 }
.state.ko::before { background: #dc2626 }
svg { display: block; width: 100% }
svg text { fill: #475569; font-size: 10px }
svg .value { fill: #0b1120; font-weight: 600 }
.grid { stroke: #e2e8f0; stroke-width: 1 }
.line { fill: none; stroke: #0284c7; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round }
.area { fill: #0284c7; opacity: 0.1 }
.dot { fill: #0284c7; stroke: #fff; stroke-width: 2 }
.split { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 24px }
.split:empty { display: none }
.bars td { padding: 3px 0; font-size: 9pt }
.bars .name { padding-right: 8px; white-space: nowrap }
.bars .track { width: 45% }
.bars .track i { display: block; height: 9px; min-width: 2px; border-radius: 0 4px 4px 0; background: #0284c7 }
.bars .num { width: 4.5em; padding-left: 8px; text-align: right; font-variant-numeric: tabular-nums }
ul { margin: 0; padding: 0; list-style: none }
li { padding: 3px 0 }
li a { display: block; color: #0369a1; font-size: 8.5pt; overflow-wrap: anywhere; text-decoration: none }
.note { margin-top: 20px; color: #475569; font-size: 8pt }
`;

/** Le document complet. `date` donne le mois du titre ; `logo`, l'adresse de l'image. */
export function reportHtml(
  report: Report,
  entries: readonly ReportEntry[],
  { date, logo }: { date: string; logo: string },
): string {
  const { visits, views, previous, vitals } = report;
  const title = `Monthly report: ${monthLabel(date)}`;
  const full: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric', year: 'numeric' };
  const tile = (label: string, value: string, note: string) =>
    `<div class="tile"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
  const tiles = [
    visits === null ? '' : tile('Visits', count(visits), change(visits, previous.visits)),
    views === null ? '' : tile('Page views', count(views), change(views, previous.views)),
    visits && views ? tile('Pages per visit', (views / visits).toFixed(1), '') : '',
  ].join('');
  const published = MAIL_SECTIONS.flatMap((s) => {
    const items = entries.filter((e) => e.section === s.id && e.text.trim());
    if (!items.length) return [];
    return `<h3>${esc(s.title)}</h3><ul>${items
      .map(
        (e) =>
          `<li>${esc(e.text.trim())}${e.url ? `<a href="${esc(e.url)}">${esc(e.url.replace(/^https:\/\//, ''))}</a>` : ''}</li>`,
      )
      .join('')}</ul>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(`Outerpedia ${title.replace(':', '')}`)}</title><style>${CSS}</style></head>
<body><table class="sheet"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
<header><img src="${esc(logo)}" alt=""><div><h1>${esc(title)}</h1><p>Outerpedia, community site for OUTERPLANE (outerpedia.com)</p><p>Traffic from ${esc(day(report.from, full))} to ${esc(day(report.to, full))}${report.botsExcluded ? ', bots excluded' : ''}</p></div></header>
${tiles ? `<section class="tiles">${tiles}</section>` : ''}
${report.days.some((d) => d.visits) ? `<section><h2>Visits per day</h2>${chart(report.days)}</section>` : ''}
<div class="split">${bars('Page views by language', report.languages, views)}${bars('Page views by country', report.countries, views)}${bars('Page views by device', report.devices, views)}</div>
${bars('Most viewed pages', report.pages, null)}
<section><h2>Site quality, as measured by visitors</h2><div class="tiles">${METRICS.map(
    ([key, label, name, good]) =>
      `<div class="tile"><span>${label}</span><strong>${esc(format(key, vitals[key]))}</strong><div class="state ${tone(key, vitals[key])}">${RATING[tone(key, vitals[key])]}</div><small>${name}, good up to ${good}</small></div>`,
  ).join('')}</div></section>
${published ? `<section class="content"><h2>Published on Outerpedia</h2>${published}</section>` : ''}
<p class="note">Traffic figures are estimates: Cloudflare Web Analytics measures a sample of page views.${report.botsExcluded ? '' : ' Automated traffic is included.'} Quality figures are 75th percentiles, rated against Google's Core Web Vitals thresholds.</p>
</td></tr></tbody></table></body></html>`;
}
