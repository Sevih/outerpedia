/**
 * quick/ui/monthly-report — le mail du mois, composé d'après les entrées du
 * journal du site.
 *
 * UN FICHIER, DEUX LECTEURS, comme `comics-group.mjs` : l'onglet « Rapport
 * mensuel » le charge tel quel (`/ui/monthly-report.mjs`), `../monthly-report.ts`
 * l'importe pour nettoyer le texte des entrées, et les tests le couvrent. PUR.
 *
 * Le mail est du texte brut en anglais, sa ponctuation ramenée à l'ASCII
 * (`plainText`) : tous les logiciels de messagerie la rendent alors telle quelle.
 */

/**
 * Une entrée du journal, ou un guide mis à jour, prêts pour le mail. `guide` : le guide
 * (`<catégorie>/<slug>`) d'une ligne tirée de sa date ; `covers` : les guides qu'une entrée du
 * journal annonce déjà.
 * @typedef {'characters' | 'guides' | 'updated-guides' | 'pages' | 'tools' | 'news'} MailSection
 * @typedef {{ id: string, date: string, type: string, section: MailSection, keep: boolean, text: string, url: string, guide?: string, covers?: readonly string[] }} MailEntry
 * @typedef {{ visits?: string, views?: string, top?: string, lcp?: string, bots?: boolean }} Traffic — `bots` : les robots sont COMPRIS dans les chiffres
 */

/**
 * Les rubriques du mail, dans l'ordre.
 * @type {readonly { id: MailSection, title: string }[]}
 */
export const MAIL_SECTIONS = [
  { id: 'characters', title: 'New characters' },
  { id: 'guides', title: 'New guides' },
  { id: 'updated-guides', title: 'Updated guides' },
  { id: 'pages', title: 'Updated pages' },
  { id: 'tools', title: 'Tools' },
  { id: 'news', title: 'News' },
];

const INTRO =
  "Here is this month's update summary for Outerpedia (https://outerpedia.com), a community resource site for OUTERPLANE that is available in English, French, Japanese, Korean, Chinese and Spanish.";

/** @type {readonly [RegExp, string][]} */
const PLAIN = [
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/[\u2018\u2019\u201a\u2032]/g, "'"],
  [/[\u201c\u201d\u201e\u2033]/g, '"'],
  [/\u2026/g, '...'],
  [/[\u00a0\u2007\u2009\u202f]/g, ' '],
  [/[\u00ad\u200b-\u200d\u2060\ufe0f\ufeff]/g, ''],
];

/**
 * La ponctuation typographique en ASCII : tirets longs, apostrophes et
 * guillemets courbes, points de suspension, espaces insécables. Une lettre
 * accentuée ou un emoji reste : `mailIssues` le signale.
 * @param {string} text
 */
export function plainText(text) {
  return PLAIN.reduce((t, [from, to]) => t.replace(from, to), text);
}

/** Les mots écartés d'un texte public, et leurs variantes d'écriture. */
const FORBIDDEN =
  /gear[\s_-]*solver|data[\s_-]*min(?:e|ed|es|er|ers|ing)(?![a-z])|game[\s_-]*tables?(?![a-z])|(?<![a-z])templets?(?![a-z])/gi;

/**
 * Ce qui cloche dans un texte, lu comme il sera copié (`plainText`) : `forbidden` interdit la copie, `exotic` (les
 * caractères hors ASCII, qui peuvent arriver illisibles) n'est qu'un avis.
 * @param {string} text
 * @returns {{ forbidden: string[], exotic: string[] }}
 */
export function mailIssues(text) {
  const plain = plainText(text);
  return {
    forbidden: [...new Set((plain.match(FORBIDDEN) ?? []).map((m) => m.toLowerCase()))],
    exotic: [...new Set(plain.match(/[^\n\t -~]/gu) ?? [])],
  };
}

/**
 * Un compte tel que Cloudflare l'affiche ou tel qu'on le tape : `42500`,
 * `42,500`, `42 500`, `42.5k`, `1,2M`. `null` s'il ne se lit pas.
 * @param {string} raw
 * @returns {number | null}
 */
export function parseCount(raw) {
  const t = raw.replace(/\s/g, '');
  const short = /^(\d+(?:[.,]\d+)?)([km])$/i.exec(t);
  if (short)
    return Math.round(
      Number(short[1].replace(',', '.')) * (short[2].toLowerCase() === 'k' ? 1e3 : 1e6),
    );
  return /^(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(t) ? Number(t.replace(/[.,]/g, '')) : null;
}

/** @param {number} n */
const count = (n) => n.toLocaleString('en-US');
/** @param {number} n @param {string} one */
const many = (n, one) => `${count(n)} ${one}${n === 1 ? '' : 's'}`;

/**
 * Les lignes du bloc de trafic ; une valeur vide ou illisible n'en fait pas.
 * @param {Traffic} traffic
 * @returns {string[]}
 */
export function trafficLines({ visits = '', views = '', top = '', lcp = '' }) {
  const v = parseCount(visits);
  const p = parseCount(views);
  const lines = [];
  const counts = [];
  if (v !== null) counts.push(many(v, 'visit'));
  if (p !== null) counts.push(many(p, 'page view'));
  if (counts.length) {
    const each = v && p ? Math.round(p / v) : 0;
    lines.push(counts.join(' and ') + (each ? `, about ${many(each, 'page')} per visit` : ''));
  }
  const pages = top
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (pages.length) lines.push(`Most viewed pages: ${pages.join(', ')}`);
  const speed = lcp.trim();
  if (speed) {
    const bare = /^\d+(?:[.,]\d+)?$/.test(speed);
    lines.push(`LCP P75: ${bare ? `${speed.replace(',', '.')} s` : speed}`);
  }
  return lines;
}

/**
 * Les chiffres lus chez Cloudflare, tels qu'on les taperait dans les champs ;
 * vide pour ce qui n'a pas été mesuré.
 * @param {{ visits: number | null, views: number | null, pages: readonly { name: string }[], vitals: { lcp: number | null } }} read
 */
export function trafficFields({ visits, views, pages, vitals }) {
  return {
    visits: visits === null ? '' : count(visits),
    views: views === null ? '' : count(views),
    // La virgule sépare les pages dans le champ : un nom qui en porte une la perd.
    top: pages
      .slice(0, 5)
      .map((p) => p.name.replace(/,/g, ''))
      .join(', '),
    lcp: vitals.lcp === null ? '' : (vitals.lcp / 1000).toFixed(1),
  };
}

/**
 * L'objet du mail, au mois de `date` (`YYYY-MM-DD`) ; `start` remplace son début.
 * @param {string} date
 * @param {string} [start]
 */
export function mailSubject(date, start) {
  return `${start || 'Outerpedia: monthly update'} (${monthLabel(date)})`;
}

/**
 * `2026-12-31` : « December 2026 ».
 * @param {string} date
 */
export function monthLabel(date) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/**
 * Le corps du mail : les entrées reçues (déjà triées et gardées), par rubrique,
 * puis le trafic. Une rubrique ou un bloc vide est omis.
 * @param {readonly Pick<MailEntry, 'section' | 'text' | 'url'>[]} entries
 * @param {Traffic} traffic
 */
export function composeMail(entries, traffic) {
  /** @param {string} title @param {string[]} lines */
  const block = (title, lines) =>
    lines.length ? [[title, ...lines.map((l) => `- ${l}`)].join('\n')] : [];
  return plainText(
    [
      'Hi,',
      INTRO,
      ...MAIL_SECTIONS.flatMap((s) =>
        block(
          s.title,
          entries
            .filter((e) => e.section === s.id && e.text.trim())
            .map((e) => e.text.trim() + (e.url ? `: ${e.url}` : '')),
        ),
      ),
      ...block(
        `Site traffic (last 30 days${traffic.bots ? '' : ', bots excluded'})`,
        trafficLines(traffic),
      ),
      'Thanks!\nSevih',
    ].join('\n\n'),
  );
}

/**
 * Les entrées de la période (aucune sans début), récent → ancien, avec leur sort par défaut : une
 * entrée déjà partie dans un mail (`sent`) est écartée, comme celles dont le
 * type l'est d'office (`keep`).
 *
 * Un guide qu'une entrée gardée d'office annonce déjà n'a pas sa ligne : son id passe dans
 * `absorbed` de cette entrée, pour partir avec elle dans « déjà envoyé » (sans quoi il
 * reviendrait au mail suivant, dont la période reprend le dernier jour couvert).
 * @param {readonly MailEntry[]} entries
 * @param {{ from: string, to: string, sent: readonly string[] }} period
 * @returns {(MailEntry & { sent: boolean, absorbed: string[] })[]}
 */
export function periodEntries(entries, { from, to, sent }) {
  const list = entries
    .filter((e) => from && e.date >= from && (!to || e.date <= to))
    .map((e) => {
      const gone = sent.includes(e.id);
      return { ...e, sent: gone, keep: e.keep && !gone, absorbed: /** @type {string[]} */ ([]) };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return list.filter(({ id, guide }) => {
    const by = guide && list.find((e) => e.keep && e.covers?.includes(guide));
    if (by) by.absorbed.push(id);
    return !by;
  });
}
