import { describe, expect, it } from 'vitest';
import type { ChangelogEntry } from '@/lib/data/changelog';
import {
  coveredGuides,
  guideEntries,
  monthlyReportState,
  entryText,
  mailEntries,
  markSent,
  parseLocal,
  type MonthlyReportDisk,
  type ReportGuide,
} from './monthly-report';
import {
  composeMail,
  mailIssues,
  mailSubject,
  parseCount,
  periodEntries,
  plainText,
  trafficFields,
  trafficLines,
} from './ui/monthly-report.mjs';

const entry = (over: Partial<ChangelogEntry>): ChangelogEntry => ({
  id: '00000001',
  date: '2026-12-08',
  type: 'update',
  title: { en: 'Title' },
  content: { en: ['Some line.'] },
  ...over,
});

const LUNA = entry({
  id: '0000000a',
  type: 'character',
  title: { en: 'Santa Sweetheart Luna' },
  content: {
    en: [
      'Santa Sweetheart Luna has been added to the database with full skills, stats and exclusive equipment.',
    ],
  },
  link: { kind: 'character', slug: 'santa-sweetheart-luna' },
});
const DECKARD = entry({
  id: '0000000b',
  date: '2026-12-11',
  type: 'guide',
  title: { en: 'Chaos Rift: Deckard & Maxwell' },
  content: { en: ['New Chaos Rift guide for Deckard & Maxwell.'] },
  link: { kind: 'guide', href: '/guides/chaos-rift/deckard' },
});
const CHAOS = entry({
  id: '0000000c',
  type: 'feature',
  title: { en: 'Chaos Gear' },
  content: {
    en: [
      'The [Equipment](/equipment?tab=chaos) page now lists **every** stat.',
      'New [tab](/x) too',
    ],
  },
  link: { kind: 'page', href: '/equipment?tab=chaos' },
});
const TOOL = entry({
  id: '0000000d',
  type: 'feature',
  title: { en: 'Tier List Maker' },
  content: { en: ['Build and share a tier list – free'] },
  link: { kind: 'tool', href: '/tier-list-maker' },
});
const NEWS = entry({ id: '0000000e', type: 'news', title: { en: 'Survey' } });

const guide = (
  category: ReportGuide['category'],
  slug: string,
  updated: string,
  over: Partial<ReportGuide> = {},
): ReportGuide => ({ category, slug, updated, title: { en: `Guide : ${slug}` }, ...over });

describe('mailEntries', () => {
  it('range par rubrique, absolutise le lien, écarte news et correctifs d’office', () => {
    const list = [LUNA, DECKARD, CHAOS, TOOL, NEWS, entry({ id: '0000000f', type: 'fix' })];
    expect(mailEntries(list, '2026-12-20').map((e) => [e.section, e.keep, e.text, e.url])).toEqual([
      [
        'characters',
        true,
        'Santa Sweetheart Luna: full skills, stats and exclusive equipment',
        'https://outerpedia.com/characters/santa-sweetheart-luna',
      ],
      [
        'guides',
        true,
        'Chaos Rift: Deckard & Maxwell',
        'https://outerpedia.com/guides/chaos-rift/deckard',
      ],
      [
        'pages',
        true,
        'Chaos Gear: The Equipment page now lists every stat. New tab too',
        'https://outerpedia.com/equipment?tab=chaos',
      ],
      [
        'tools',
        true,
        'Tier List Maker: Build and share a tier list - free',
        'https://outerpedia.com/tier-list-maker',
      ],
      ['news', false, 'Survey: Some line', ''],
      ['pages', false, 'Title: Some line', ''],
    ]);
  });

  it('ne montre ni brouillon ni entrée à venir', () => {
    const list = [entry({ draft: true }), entry({ date: '2026-12-21' }), entry({ id: 'ok' })];
    expect(mailEntries(list, '2026-12-20').map((e) => e.id)).toEqual(['ok']);
  });

  it('écarte d’office une entrée qui porte un mot interdit', () => {
    const e = entry({ content: { en: ['Export to Gear Solver.'] } });
    expect(mailEntries([e], '2026-12-20')[0].keep).toBe(false);
  });

  it('une puce qui commence par le titre se suffit ; sans puce, le titre seul', () => {
    const e = {
      type: 'update' as const,
      title: { en: 'Shichifuja' },
      content: { en: ['Shichifuja Joint Challenge Guide updated.'] },
    };
    expect(entryText(e)).toBe('Shichifuja Joint Challenge Guide updated');
    expect(entryText({ ...e, content: {} })).toBe('Shichifuja');
  });
});

describe('guides mis à jour', () => {
  const GUIDES = [
    guide('general-guides', 'stats', '2026-12-13', { title: { en: 'Stats — Combat' } }),
    guide('chaos-rift', 'deckard', '2026-12-13'),
    guide('chaos-rift', 'stella', '2026-12-13', { hidden: true }),
    guide('general-guides', 'gear', '2026-12-12'),
    // Un donjon Very Hard, puis un stage de l'histoire.
    guide('adventure', 's1vh-2-5', '2026-12-13', { dungeons: ['410205'] }),
    guide('adventure', 'S2-3-10', '2026-12-13', { dungeons: ['120311', '121311'] }),
  ];
  const period = { from: '2026-12-01', to: '2026-12-20', sent: [] as string[] };
  const all = (list: ChangelogEntry[], guides = GUIDES) => [
    ...mailEntries(list, '2026-12-20', guides),
    ...guideEntries(guides),
  ];

  it('une ligne par guide visible : titre anglais en ASCII, lien, date de mise à jour', () => {
    const got = guideEntries(GUIDES);
    expect(got).toHaveLength(5);
    expect(got.at(-1)).toMatchObject({
      id: 'general-guides/stats@2026-12-13',
      date: '2026-12-13',
      section: 'updated-guides',
      keep: true,
      text: 'Stats - Combat',
      url: 'https://outerpedia.com/guides/general-guides/stats',
    });
    expect(got.find((e) => e.guide === 'chaos-rift/deckard')?.text).toBe('Guide: deckard');
  });

  it('une entrée vise par son lien, par ses puces, ou par l’onglet Very Hard', () => {
    const covers = (over: Partial<ChangelogEntry>) => coveredGuides(entry(over), GUIDES);
    expect(covers({ link: DECKARD.link })).toEqual(['chaos-rift/deckard']);
    expect(
      covers({ content: { en: ['A new [tab](/guides/general-guides/gear#tab=chaos).'] } }),
    ).toEqual(['general-guides/gear']);
    const hub = (href: string) => covers({ link: { kind: 'guide', href } });
    const tab = { kind: 'guide' as const, href: '/guides/adventure#tab=very-hard' };
    expect(covers({ date: '2026-12-13', link: tab })).toEqual(['adventure/s1vh-2-5']);
    expect(hub('/guides/adventure')).toEqual([]);
    expect(covers({})).toEqual([]);
  });

  it('pas de doublon avec une entrée gardée de la période ; une entrée écartée n’annonce rien', () => {
    const keys = (list: ChangelogEntry[], from = period.from) =>
      periodEntries(all(list), { ...period, from }).map((e) => e.guide ?? e.id);
    expect(keys([DECKARD])).not.toContain('chaos-rift/deckard');
    expect(keys([DECKARD])).toContain(DECKARD.id);
    expect(keys([{ ...DECKARD, type: 'fix' }])).toContain('chaos-rift/deckard');
    // L'entrée est d'avant la période, la mise à jour est dedans.
    expect(keys([DECKARD], '2026-12-12')).toContain('chaos-rift/deckard');
  });

  it('un guide Very Hard publié après l’entrée de la série a sa ligne (R-180)', () => {
    const late = guide('adventure', 's1vh-10-5', '2026-12-18', { dungeons: ['411005'] });
    const series = entry({
      date: '2026-12-15',
      type: 'guide',
      link: { kind: 'guide', href: '/guides/adventure#tab=very-hard' },
    });
    const got = periodEntries(all([series], [...GUIDES, late]), period);
    expect(got.find((e) => e.guide === 'adventure/s1vh-10-5')).toMatchObject({ keep: true });
    expect(got.find((e) => e.id === series.id)?.absorbed).toEqual([
      'adventure/s1vh-2-5@2026-12-13',
    ]);
  });

  it('absorbé puis envoyé, il ne revient pas au mail suivant ; re-daté depuis, il revient', () => {
    const first = periodEntries(all([DECKARD]), { ...period, to: '2026-12-13' });
    const deckard = first.find((e) => e.id === DECKARD.id)!;
    expect(deckard.absorbed).toEqual(['chaos-rift/deckard@2026-12-13']);
    const next = { from: '2026-12-13', to: '2027-01-13', sent: [deckard.id, ...deckard.absorbed] };
    const row = (guides: ReportGuide[]) =>
      periodEntries(all([DECKARD], guides), next).find((e) => e.guide === 'chaos-rift/deckard');
    expect(row(GUIDES)).toMatchObject({ sent: true, keep: false });
    expect(row([guide('chaos-rift', 'deckard', '2027-01-04')])).toMatchObject({ keep: true });
  });

  it('une mise à jour du journal qui vise un guide rejoint « Updated guides »', () => {
    const e = { ...DECKARD, type: 'update' as const, content: { en: ['Deckard guide updated.'] } };
    const mail = composeMail(periodEntries(all([e]), period), {});
    expect(mail).toContain('Updated guides\n- ');
    expect(mail.match(/guides\/chaos-rift\/deckard/g)).toHaveLength(1);
    expect(mail).not.toMatch(/New guides|Updated pages|\u2014/);
  });
});

describe('periodEntries', () => {
  it('bornes comprises, récent d’abord, une entrée déjà partie décochée', () => {
    const all = mailEntries([LUNA, DECKARD, CHAOS], '2026-12-20');
    const got = periodEntries(all, { from: '2026-12-08', to: '2026-12-11', sent: [LUNA.id] });
    expect(got.map((e) => [e.id, e.sent, e.keep])).toEqual([
      [DECKARD.id, false, true],
      [LUNA.id, true, false],
      [CHAOS.id, false, true],
    ]);
    expect(periodEntries(all, { from: '2026-12-09', to: '2026-12-10', sent: [] })).toEqual([]);
    expect(periodEntries(all, { from: '', to: '2026-12-11', sent: [] })).toEqual([]);
  });
});

describe('composeMail', () => {
  it('rubriques dans l’ordre, « : » avant les liens, aucun tiret long', () => {
    const entries = mailEntries([TOOL, CHAOS, DECKARD, LUNA], '2026-12-20');
    const mail = composeMail(entries, { visits: '42.5k', views: '251,000' });
    expect(mail).toBe(
      [
        'Hi,',
        "Here is this month's update summary for Outerpedia (https://outerpedia.com), a community resource site for OUTERPLANE that is available in English, French, Japanese, Korean, Chinese and Spanish.",
        'New characters\n- Santa Sweetheart Luna: full skills, stats and exclusive equipment: https://outerpedia.com/characters/santa-sweetheart-luna',
        'New guides\n- Chaos Rift: Deckard & Maxwell: https://outerpedia.com/guides/chaos-rift/deckard',
        'Updated pages\n- Chaos Gear: The Equipment page now lists every stat. New tab too: https://outerpedia.com/equipment?tab=chaos',
        'Tools\n- Tier List Maker: Build and share a tier list - free: https://outerpedia.com/tier-list-maker',
        'Site traffic (last 30 days, bots excluded)\n- 42,500 visits and 251,000 page views, about 6 pages per visit',
        'Thanks!\nSevih',
      ].join('\n\n'),
    );
    expect(mailIssues(mail)).toEqual({ forbidden: [], exotic: [] });
  });

  it('omet les rubriques et le trafic vides, une entrée sans texte, et le lien absent', () => {
    const mail = composeMail(
      [
        { section: 'pages', text: 'A – B', url: '' },
        { section: 'guides', text: '  ', url: 'https://outerpedia.com/x' },
      ],
      {},
    );
    expect(mail).toContain('\n\nUpdated pages\n- A - B\n\nThanks!');
    expect(mail).not.toMatch(/New guides|Site traffic/);
  });

  it('l’objet dit le mois, sans tiret long', () => {
    expect(mailSubject('2026-12-31')).toBe('Outerpedia: monthly update (December 2026)');
    expect(mailSubject('2026-12-31', 'My start')).toBe('My start (December 2026)');
  });
});

describe('trafic', () => {
  it.each([
    ['42500', 42500],
    ['42,500', 42500],
    ['42 500', 42500],
    ['42.5k', 42500],
    ['1,2M', 1200000],
    ['12.5', null],
    ['abc', null],
    ['', null],
  ])('parseCount(%s)', (raw, n) => expect(parseCount(raw)).toBe(n));

  it('une ligne par donnée saisie', () => {
    expect(trafficLines({})).toEqual([]);
    expect(trafficLines({ visits: '1' })).toEqual(['1 visit']);
    expect(trafficLines({ views: '2000', top: 'Tier List,  Characters,', lcp: '1,9' })).toEqual([
      '2,000 page views',
      'Most viewed pages: Tier List, Characters',
      'LCP P75: 1.9 s',
    ]);
    expect(trafficLines({ lcp: '1900 ms' })).toEqual(['LCP P75: 1900 ms']);
  });
});

describe('chiffres lus chez Cloudflare', () => {
  it('deviennent les champs, et le bloc du mail', () => {
    const f = trafficFields({
      visits: 42500,
      views: 251000,
      pages: [{ name: 'Home' }, { name: 'Rock, Paper' }],
      vitals: { lcp: 1940 },
    });
    expect(f).toEqual({
      visits: '42,500',
      views: '251,000',
      top: 'Home, Rock Paper',
      lcp: '1.9',
    });
    expect(trafficLines(f)).toHaveLength(3);
    expect(trafficFields({ visits: null, views: null, pages: [], vitals: { lcp: null } })).toEqual({
      visits: '',
      views: '',
      top: '',
      lcp: '',
    });
  });

  it('robots compris : le mail ne dit pas « bots excluded »', () => {
    const mail = composeMail([], { visits: '10', bots: true });
    expect(mail).toContain('Site traffic (last 30 days)\n- 10 visits');
  });
});

describe('plainText, mailIssues', () => {
  it('ramène la ponctuation à l’ASCII, signale le reste', () => {
    expect(plainText('“A” — it’s\u00a0…')).toBe('"A" - it\'s ...');
    expect(mailIssues('é 🎉\n').exotic).toEqual(['é', '🎉']);
  });

  it.each([
    'Gear Solver',
    'gear-solver',
    'gear_solver',
    'GearSolver',
    'datamined',
    'dataminer',
    'datamines',
    'data mining',
    'game tables',
    'game_table',
    'templets',
  ])('%s est interdit', (word) =>
    expect(mailIssues(`see ${word}.`).forbidden).toEqual([word.toLowerCase()]),
  );

  it('lit le texte comme il sera copié : tiret insécable, césure invisible', () => {
    expect(mailIssues('Gear\u2011Solver').forbidden).toEqual(['gear-solver']);
    expect(mailIssues('data\u00admined').forbidden).toEqual(['datamined']);
    expect(mailIssues('contemplets, data mineral')).toEqual({ forbidden: [], exotic: [] });
  });
});

describe('dernier envoi', () => {
  const disk = (today: string, list = [LUNA]): MonthlyReportDisk & { file: string | null } => ({
    file: null,
    today: () => today,
    loadChangelog: () => list,
    listGuides: () => [],
    readLocal() {
      return this.file;
    },
    writeLocal(text) {
      this.file = text;
    },
  });

  it('absent ou illisible : aucun envoi connu', () => {
    for (const raw of [null, '', '{', 'null', '{"date":"hier","ids":[]}'])
      expect(parseLocal(raw), String(raw)).toEqual({ sent: null, subject: '' });
    expect(parseLocal('{"date":"2026-01-02"}').sent).toEqual({ date: '2026-01-02', ids: [] });
  });

  it('retient la fin de la période, pas le jour du clic : rien ne se perd entre deux mails (R-172)', () => {
    const in18 = entry({ id: '00000018', date: '2027-01-18' });
    const in21 = entry({ id: '00000021', date: '2027-01-21' });
    const d = disk('2027-01-22', [in18, in21]);
    markSent('2027-01-20', [in18.id], d);
    const { sent, entries } = monthlyReportState(d, {});
    expect(sent).toEqual({ date: '2027-01-20', ids: [in18.id] });
    const next = periodEntries(entries, { from: sent!.date, to: '2027-02-20', sent: sent!.ids });
    expect(next.map((e) => [e.id, e.keep])).toEqual([[in21.id, true]]);
  });

  it('une période qui n’avance pas ajoute ; un jour à venir ou illisible vaut aujourd’hui', () => {
    const d = disk('2027-01-20');
    expect(markSent('2027-03-01', ['a'], d).sent).toEqual({ date: '2027-01-20', ids: ['a'] });
    markSent('2027-01-20', ['b', 'a'], d);
    expect(markSent('2027-01-02', ['c'], d).sent).toEqual({
      date: '2027-01-20',
      ids: ['a', 'b', 'c'],
    });
    d.today = () => '2027-02-20';
    expect(markSent(undefined, ['d'], d).sent).toEqual({ date: '2027-02-20', ids: ['d'] });
  });

  it('l’objet posé à la main dans le fichier survit à un envoi', () => {
    const d = disk('2027-01-20');
    d.file = '{"subject":"My start"}';
    expect(monthlyReportState(d, {})).toMatchObject({ sent: null, subject: 'My start' });
    markSent('2027-01-20', ['a'], d);
    expect(monthlyReportState(d, {})).toMatchObject({
      sent: { date: '2027-01-20' },
      subject: 'My start',
    });
  });
});
