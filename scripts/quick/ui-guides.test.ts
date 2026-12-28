import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generalGuideForm } from '@/lib/admin/general-guide-form';
import { assemblePage } from './ui-serve';
import { UI, readTab, shell, openWindow } from './ui-page';

describe('Guides — la page, sur le vrai markup', () => {
  // L'horloge est FACTICE (l'aperçu part 400 ms après une frappe).
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  type Text = Record<string, string>;
  interface Version {
    key: string;
    hidden?: boolean;
    group?: string;
    pinned?: string[];
    dungeons?: string[];
    bossId?: string;
    tipSections: { title?: Text; rawTitle?: unknown; tips: Text[] }[];
    notes: Text[];
    recommended: { characters: string[]; reason?: Text }[];
    recoSections: { title?: Text; groups: { characters: string[]; reason?: Text }[] }[];
    teams: {
      stages?: [number, number];
      title?: Text;
      slots: string[][];
      note?: Text;
      notes?: Text[];
    }[];
    videos: { platform: string; id: string; title: string; author?: string; label?: string }[];
    /** Guild raid (F33) : la version au gabarit, ou ses fichiers en lecture. */
    raid?: RaidDraft | { legacy: string[]; files: Record<string, unknown> };
  }
  interface RaidBoss {
    notes: Text[];
    recommended: { characters: string[]; reason?: Text }[];
    slots: string[][];
    teamNote?: Text;
    video?: { platform: string; id: string; title: string; author?: string };
  }
  interface RaidDraft {
    subA?: string;
    subB?: string;
    main?: string;
    bossA: RaidBoss;
    bossB: RaidBoss;
    teams: {
      title: Text;
      element?: string;
      icon?: string;
      slots: string[][];
      geas: { bonus: string[]; malus: string[] };
      builds: {
        character: string;
        stats?: Record<string, string>;
        prio?: string[];
        equipment?: Record<string, string[]>;
        notes?: Text[];
      }[];
      buildsNote?: Text;
      notes: ({ p: Text } | { ul: Text[] })[];
      video?: { platform: string; id: string; title: string; author?: string };
    }[];
  }
  interface Draft {
    intro: Text;
    versions: Version[];
  }
  const ROSTER = [
    { id: '2000055', name: 'Aer', element: 'fire', class: 'striker', subClass: '', rarity: 3 },
    { id: '2000002', name: 'Alice', element: 'earth', class: 'mage', subClass: '', rarity: 3 },
  ];
  const LANGS = { default: 'en', shown: ['en', 'fr', 'es', 'jp', 'kr', 'zh'] };
  const GROUPS = [
    { group: 'event_boss:A', label: 'Annihilator · Joint Challenge', icon: '/images/a.webp' },
    { group: 'event_boss:B', label: 'Deep Sea Guardian · Joint Challenge' },
  ];
  const SR_GROUPS = [
    { group: 'raid_2:X', label: 'Amadeus · Special Request' },
    { group: 'raid_2:Y', label: 'Ars Nova · Special Request' },
  ];
  const JC_SPEC = {
    versioned: true,
    monster: 'group-config',
    groupModes: ['event_boss'],
    teams: 'slots',
    videos: true,
    notes: true,
    tipTitles: true,
    introRequired: true,
  };
  const SR_SPEC = {
    versioned: false,
    monster: 'group-meta',
    groupModes: ['raid_1', 'raid_2'],
    teams: 'buckets',
    videos: true,
    notes: false,
    tipTitles: false,
    introRequired: true,
  };
  const GR_SPEC = {
    versioned: true,
    raid: true,
    monster: 'raid-config',
    groupModes: ['guild_raid_sub_boss', 'guild_raid_main_boss'],
    teams: 'none',
    videos: false,
    notes: false,
    tipTitles: false,
    introRequired: true,
  };
  const geas = (id: string, points: number, positive: boolean) => ({
    id,
    kill: Number(id),
    text: `Geas ${id}`,
    icon: '/images/ui/geas/G.webp',
    frame: '/images/ui/geas/GD_Slot_Bg_01.webp',
    points,
    bonus: points >= 0,
    positive,
  });
  /** Les options d'un guild raid : ses combats par rôle, le pool de geas de chaque sous-boss. */
  const GR_OPTIONS = {
    subs: [
      { group: 'guild_raid:A', label: 'Sub A · Guild Raid', icon: '/images/sa.webp' },
      { group: 'guild_raid:B', label: 'Sub B · Guild Raid' },
      { group: 'guild_raid:C', label: 'Sub C · Guild Raid' },
    ],
    mains: [{ group: 'guild_raid:M', label: 'Main · Guild Raid' }],
    geas: {
      'guild_raid:A': [geas('1', -250, true), geas('2', 200, false)],
      'guild_raid:B': [geas('3', 400, false)],
      'guild_raid:C': [],
    },
    elements: ['fire', 'water', 'earth', 'light', 'dark'],
    stats: ['spd', 'eff', 'atk', 'def', 'hp', 'chc', 'chd', 'trans'],
    equipment: ['weapon', 'amulet', 'talisman', 'set', 'ee'],
    maxSlots: 4,
  };
  const version = (key: string, over: Partial<Version> = {}): Version => ({
    key,
    group: 'event_boss:A',
    pinned: [],
    tipSections: [],
    notes: [],
    recommended: [],
    recoSections: [],
    teams: [],
    videos: [],
    ...over,
  });
  /** Les deux guides du disque : un joint challenge versionné, un special request plat. */
  const disk = () => ({
    'joint-challenge/annihilator': {
      draft: {
        intro: { en: 'Intro', fr: 'Intro fr' },
        versions: [
          version('2026-10', {
            pinned: ['4318062@1'],
            tipSections: [
              {
                title: { en: 'Phase 1' },
                tips: [{ en: 'Tip one {B/BT_BARRIER}', fr: 'Astuce un' }],
              },
            ],
            notes: [{ en: 'A note' }],
            recommended: [{ characters: ['Aer'], reason: { en: 'Fast' } }],
            teams: [{ slots: [['Aer', 'Alice'], ['Alice']], note: { en: 'Team note' } }],
            videos: [
              { platform: 'youtube', id: 'abc', title: 'Run', author: 'Au', label: 'Legacy' },
            ],
          }),
          version('2026-05'),
        ],
      } as Draft,
      meta: {
        title: { en: 'Annihilator Joint Challenge Guide' },
        description: { en: 'JC desc' },
        hidden: false,
        updating: false,
      },
    },
    // Un guild raid : sa version courante au gabarit (une équipe à geas hors
    // pool, le 9), une version à l'ancien format en lecture.
    'guild-raid/frost-legion': {
      draft: {
        intro: { en: 'GR intro' },
        versions: [
          version('2026-09', {
            group: undefined,
            raid: {
              subA: 'guild_raid:A',
              subB: 'guild_raid:B',
              main: 'guild_raid:M',
              bossA: {
                notes: [{ en: 'Boss note' }],
                recommended: [{ characters: ['Aer'], reason: { en: 'Fast' } }],
                slots: [['Aer']],
                video: { platform: 'youtube', id: 'vid1', title: 'Sub run' },
              },
              bossB: { notes: [], recommended: [], slots: [] },
              teams: [
                {
                  title: { en: 'Burn', fr: 'Brûlure' },
                  element: 'fire',
                  slots: [['Aer'], ['Alice']],
                  geas: { bonus: ['1'], malus: ['3', '9'] },
                  builds: [
                    {
                      character: 'Aer',
                      stats: { spd: '166' },
                      prio: ['{S/ATK}', '{S/CHC}'],
                      equipment: { set: ['{AS/Revenge}'], talisman: ['{I-T/Rogue}'] },
                      notes: [{ en: 'Build note' }],
                    },
                  ],
                  notes: [{ p: { en: 'Para' } }, { ul: [{ en: 'one' }, { en: 'two' }] }],
                },
                {
                  title: { en: 'Solo' },
                  icon: 'IG_Buff_Dot_Burn',
                  slots: [['Alice']],
                  geas: { bonus: [], malus: [] },
                  builds: [],
                  notes: [{ p: { en: 'Solo para' } }],
                },
              ],
            },
          }),
          version('2025-05', {
            group: undefined,
            raid: {
              legacy: ['main.json équipe 1 note 1 : bloc turnOrder'],
              files: {
                config: {},
                subA: { recommended: [{ characters: ['Alice'], reason: { en: 'Old reason' } }] },
                main: {
                  teams: [
                    {
                      title: { en: 'Old team' },
                      slots: [['Aer']],
                      notes: [{ turnOrder: [{ character: 'Aer', speed: 166 }] }],
                    },
                  ],
                },
              },
            },
          }),
        ],
      } as Draft,
      meta: {
        title: { en: 'Frost Legion Guild Raid Guide' },
        description: { en: 'GR desc' },
        hidden: false,
        updating: false,
      },
    },
    'special-request/amadeus': {
      draft: {
        intro: { en: 'SR intro' },
        versions: [
          version('', {
            group: 'raid_2:X',
            pinned: undefined,
            tipSections: [{ tips: [{ en: 'one' }, { en: 'two', fr: 'deux' }] }],
            teams: [{ stages: [1, 5], slots: [['Aer']] }],
          }),
        ],
      } as Draft,
      meta: {
        title: { en: 'Amadeus Special Request Guide' },
        description: { en: 'SR desc' },
        hidden: false,
        updating: false,
      },
    },
  });
  type Disk = ReturnType<typeof disk>;
  const OVERVIEW = {
    categories: [
      {
        slug: 'general-guides',
        label: 'General Guides',
        editable: true,
        versioned: false,
        hidden: 0,
        guides: [
          {
            slug: 'beginner-faq',
            title: 'Beginner FAQ',
            updated: '2026-10-03',
            versions: 0,
            hidden: false,
            battle: '',
            editable: false,
            tier: 'first-steps',
          },
          {
            slug: 'premium-limited',
            title: 'Premium & Limited Guide',
            updated: '2026-10-07',
            versions: 0,
            hidden: false,
            battle: '',
            editable: true,
            tier: 'pulls',
          },
          {
            slug: 'free-heroes-start-banner',
            title: 'Free Heroes & Starter Banners',
            updated: '2026-10-02',
            versions: 0,
            hidden: false,
            battle: '',
            editable: true,
            alert: '1 héros 3★ du pool Custom non traité',
            tier: 'first-steps',
          },
          {
            slug: 'shop-purchase-priorities',
            title: 'Shop Purchase Priorities',
            updated: '2026-10-01',
            versions: 0,
            hidden: false,
            battle: '',
            editable: true,
            tier: 'economy',
          },
        ],
      },
      // Une catégorie dont tout le contenu est en code : servie, jamais ouvrable.
      {
        slug: 'guild-raid',
        label: 'Guild Raid',
        editable: false,
        versioned: false,
        hidden: 0,
        guides: [
          {
            slug: 'frost-legion',
            title: 'Frost Legion Guild Raid Guide',
            updated: '2026-09-12',
            versions: 1,
            newest: '2026-09',
            hidden: false,
            battle: 'Frost Legion · Guild Raid',
            editable: false,
          },
        ],
      },
      {
        slug: 'joint-challenge',
        label: 'Joint Challenge',
        editable: true,
        versioned: true,
        hidden: 0,
        guides: [
          {
            slug: 'annihilator',
            title: 'Annihilator Joint Challenge Guide',
            updated: '2026-10-07',
            versions: 2,
            newest: '2026-10',
            hidden: false,
            battle: 'Annihilator',
          },
        ],
      },
      {
        slug: 'special-request',
        label: 'Special Request',
        editable: true,
        versioned: false,
        hidden: 0,
        guides: [
          {
            slug: 'ars-nova',
            title: 'Ars Nova Special Request Guide',
            updated: '2026-09-23',
            versions: 0,
            hidden: false,
            battle: 'Ars Nova · Special Request',
          },
          {
            slug: 'amadeus',
            title: 'Amadeus Special Request Guide',
            updated: '2026-10-04',
            versions: 0,
            hidden: false,
            battle: 'Amadeus · Special Request',
          },
        ],
      },
    ],
    withHidden: false,
    counts: { guides: 8, hidden: 26, categories: 4 },
    tiers: [
      { key: 'first-steps', label: 'First Steps' },
      { key: 'pulls', label: 'Banners & Pulls' },
      { key: 'economy', label: 'Resources & Daily Loop' },
      { key: 'heroes-gear', label: 'Heroes & Gear' },
    ],
    siteBase: 'https://outerpedia.local/en/guides',
  };
  /** Les quatre guides généraux à fragment éditable, tels que leurs stores les lisent. */
  const impact = () =>
    Object.fromEntries(['3', '4', '5', '6'].map((s) => [s, { pve: '', pvp: '' }]));
  const emptyOrder = () => ({ first: [], second: [], third: [], transcend: [] });
  const general = () => ({
    'premium-limited': {
      reviews: {
        premium: [
          {
            name: 'Aer',
            review: { en: 'Fast {B/BT_BARRIER}', fr: 'Vite' },
            recommendedPve: '4 to 5',
            recommendedPvp: '',
            impact: { ...impact(), '5': { pve: '4', pvp: '3' } },
          },
        ],
        limited: [],
      },
      priorities: {
        premium: {
          ...emptyOrder(),
          first: [
            { name: 'Aer', stars: 3 },
            { name: 'Alice', stars: 4 },
          ],
        },
        limited: emptyOrder(),
      },
    },
    'free-heroes-start-banner': {
      sources: [
        {
          source: { en: 'Start Dash' },
          entries: [{ names: ['Aer'], pickType: 'one', reason: { en: 'Pick' } }],
        },
      ],
      custom: { picks: [{ names: ['Aer'], reason: { en: 'Fast' } }], notRecommended: [] },
    },
    'shop-purchase-priorities': {
      derived: [
        {
          key: 'guild',
          currency: { name: { en: 'Guild Coin' }, icon: 'TI_Guild' },
          rows: [
            {
              key: 'guild/gold-10000/daily',
              name: { en: '10,000 Gold' },
              icon: 'CM_TopMenu_Gold',
              iconKind: 'item',
              grade: 'normal',
              gives: 10000,
              cost: 20,
              limit: { count: 5, period: 'daily' },
              priority: 'A',
            },
            {
              key: 'guild/item-20001/daily',
              name: { en: 'Sandwich' },
              icon: 'TI_Item_Growth_Potion_01',
              iconKind: 'item',
              grade: 'normal',
              gives: 1,
              cost: 10,
              limit: { count: 0, period: 'daily' },
            },
          ],
        },
      ],
      editorial: {
        shopNotes: { joint: { en: 'Save purchases' } },
        textShops: { supply: { paragraphs: [{ en: 'Buy the module' }] } },
        eventItems: [{ name: 'Cosmetic', priority: 'S', label: { en: 'Cosmetic' } }],
        resourceItems: [],
      },
    },
    'core-fusion': {
      reviews: [
        {
          name: 'Aer',
          review: { en: 'Rework {B/BT_BARRIER}', fr: 'Refonte' },
          recommendedLevels: [3, 5],
          changes: { s1: { en: 'New S1' }, passive: { en: 'New passive' } },
        },
      ],
      priorities: {
        first: [
          { name: 'Aer', stars: 3, op: '>' },
          { name: 'Alice', stars: 4, op: null },
        ],
        second: [],
        third: [],
      },
    },
  });
  type General = ReturnType<typeof general>;
  const STEPS = {
    '2000055': [
      { value: 3, label: '3★' },
      { value: 4, label: '4★' },
      { value: 6, label: '5★' },
      { value: 9, label: '6★' },
    ],
    '2000002': [
      { value: 3, label: '3★' },
      { value: 4, label: '4★' },
      { value: 6, label: '5★' },
      { value: 9, label: '6★' },
    ],
  };
  interface SentGeneral {
    slug: keyof General;
    data: Record<string, unknown>;
    was: unknown;
  }
  const HIDDEN_CAT = {
    slug: 'adventure-license',
    label: 'Adventure License',
    editable: true,
    versioned: false,
    hidden: 26,
    guides: [
      {
        slug: 'al-1',
        title: 'AL Guide',
        updated: '2026-10-05',
        versions: 0,
        hidden: true,
        battle: 'Z',
      },
    ],
  };

  type Call = { path: string; body?: unknown };
  interface Sent {
    category: string;
    slug: string;
    draft: Draft;
    meta: { title: Text; description: Text; hidden: boolean; updating: boolean };
    was: unknown;
  }
  type Saved = { ok: boolean; log: string[]; [more: string]: unknown };

  /**
   * La page de quick dans un document happy-dom, comme pour « Monstres » : la
   * VRAIE coquille assemblée, le vrai `lib.js`, le vrai `tabs/guides.js` (qui
   * importe le vrai `tabs/changelog.js`), `gear-view.mjs` et `hero-picker.mjs`.
   * `fetch` est factice : la vue d'ensemble, l'état des deux guides d'après
   * `disk` (relu à chaque appel), l'aperçu (un segment texte par texte), la
   * traduction, l'enregistrement (`saved` ; d'office il écrit le brouillon
   * envoyé dans `disk`) et « ＋ version ».
   */
  async function guides(
    opts: {
      hash?: string;
      /** La dernière catégorie montrée, telle que le navigateur l'a gardée (`quick.guides.cat`). */
      lastCat?: string;
      saved?: (body: Sent, disk: Disk) => Saved;
      savedGeneral?: (body: SentGeneral, disk: General) => Saved;
      imported?: (body: unknown) => Saved;
      translated?: (texts: string[]) => unknown;
      /** Les textes que le disque sait en retard. */
      late?: [en: string, lang: string, text: string][];
      /** YouTube factice : la recherche sur la chaîne, la résolution d'une URL. */
      found?: (q: string) => unknown;
      resolved?: (input: string, title?: string) => unknown;
    } = {},
  ) {
    vi.useFakeTimers();
    vi.resetModules();
    const window = openWindow({ url: `http://localhost:4747/${opts.hash ?? ''}` });
    const { document } = window;
    const page = assemblePage(shell(), readTab);
    document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '').replace(
      /<script[\s\S]*?<\/script>/g,
      '',
    );

    const data = disk();
    const gen = general();
    const calls: Call[] = [];
    const confirm = vi.fn(() => true);
    const answer = (payload: unknown, status = 200) => {
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let read = false;
      return {
        ok: status === 200,
        status,
        json: async () => payload,
        body: {
          getReader: () => ({
            read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
          }),
        },
      };
    };
    const written = (body: Sent): Saved => {
      const key = `${body.category}/${body.slug}` as keyof Disk;
      data[key].draft = JSON.parse(JSON.stringify(body.draft)) as Draft;
      data[key].meta = JSON.parse(JSON.stringify(body.meta)) as Disk[typeof key]['meta'];
      return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
    };
    const writtenGeneral = (body: SentGeneral): Saved => {
      (gen as Record<string, unknown>)[body.slug] = JSON.parse(JSON.stringify(body.data));
      return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
    };
    const fetch = vi.fn(async (path: string, init?: { body?: string }) => {
      const body: unknown = init?.body ? JSON.parse(init.body) : undefined;
      const url = new URL(path, 'http://localhost:4747');
      if (url.pathname.startsWith('/api/guides') || url.pathname === '/api/translate')
        calls.push(body ? { path, body } : { path });
      // « ＋ vidéo » : la recherche et la route des métadonnées, celles de la fiche perso.
      if (url.pathname === '/api/youtube') {
        calls.push({ path });
        return answer(opts.found?.(url.searchParams.get('q') ?? '') ?? { candidates: [] });
      }
      if (url.pathname === '/api/character/video-meta') {
        calls.push({ path, body });
        const sent = body as { input: string; title?: string };
        const out = opts.resolved?.(sent.input, sent.title) ?? {
          error: 'vidéo introuvable',
        };
        return answer(out, 'error' in (out as object) ? 400 : 200);
      }
      if (url.pathname === '/api/guides/general' && !body) {
        const slug = (url.searchParams.get('slug') ?? '') as keyof General;
        const d = gen[slug];
        if (!d) return answer({ error: `guide général non éditable : ${slug}` }, 404);
        return answer({
          late: opts.late,
          guide: {
            category: 'general-guides',
            slug,
            label: 'General Guides',
            title: OVERVIEW.categories[0].guides.find((g) => g.slug === slug)?.title ?? slug,
            updated: '2026-10-07',
            icon: 'I',
            author: 'Shiraen',
            hidden: false,
            versions: [],
          },
          spec: generalGuideForm(slug, d),
          data: JSON.parse(JSON.stringify(d)),
          options: {
            roster: ROSTER,
            steps: slug === 'premium-limited' || slug === 'core-fusion' ? STEPS : {},
            rosters:
              slug === 'premium-limited'
                ? { premium: ['Aer', 'Alice'], limited: ['Alice'] }
                : slug === 'core-fusion'
                  ? { 'core-fusion': ['Aer', 'Alice'] }
                  : {},
            // Le pool Custom de Free Heroes : Aer et Alice (3★), Mene (2★, sans alerte).
            pools:
              slug === 'free-heroes-start-banner'
                ? {
                    custom: [
                      { name: 'Aer', rarity: 3 },
                      { name: 'Alice', rarity: 3 },
                      { name: 'Mene', rarity: 2 },
                    ],
                  }
                : {},
            // Dans ce faux, Aer et Alice sont les fusions du jeu : cinq niveaux chacune.
            levels:
              slug === 'core-fusion'
                ? { '2000055': [1, 2, 3, 4, 5], '2000002': [1, 2, 3, 4, 5] }
                : {},
          },
          refs: {},
          langs: LANGS,
          siteBase: 'https://outerpedia.local/en/guides',
        });
      }
      if (url.pathname === '/api/guides/general')
        return answer(
          opts.savedGeneral?.(body as SentGeneral, gen) ?? writtenGeneral(body as SentGeneral),
        );
      if (url.pathname === '/api/guides/import')
        return answer(
          opts.imported?.(body) ?? {
            ok: true,
            log: ['fait'],
            imported: true,
            kind: 'premium-limited-review',
            errors: [],
          },
        );
      if (url.pathname === '/api/guides' && !body)
        return answer(
          url.searchParams.has('hidden')
            ? {
                ...OVERVIEW,
                withHidden: true,
                categories: [...OVERVIEW.categories, HIDDEN_CAT],
                counts: { ...OVERVIEW.counts, categories: 5 },
              }
            : OVERVIEW,
        );
      if (url.pathname === '/api/guides/state') {
        const key = `${url.searchParams.get('cat')}/${url.searchParams.get('slug')}` as keyof Disk;
        const g = data[key];
        if (!g) return answer({ error: `guide inconnu : ${key}` }, 404);
        const jc = key === 'joint-challenge/annihilator';
        const gr = key === 'guild-raid/frost-legion';
        const [category, slug] = key.split('/');
        return answer({
          late: opts.late,
          guide: {
            category,
            slug,
            label: jc ? 'Joint Challenge' : gr ? 'Guild Raid' : 'Special Request',
            title: g.meta.title.en,
            updated: '2026-10-07',
            icon: 'I',
            author: 'A',
            hidden: g.meta.hidden,
            versions: jc
              ? [{ key: '2026-10' }, { key: '2026-05' }]
              : gr
                ? [{ key: '2026-09' }, { key: '2025-05' }]
                : [],
          },
          spec: jc ? JC_SPEC : gr ? GR_SPEC : SR_SPEC,
          draft: JSON.parse(JSON.stringify(g.draft)),
          meta: JSON.parse(JSON.stringify(g.meta)),
          options: {
            groups: jc ? GROUPS : gr ? [] : SR_GROUPS,
            dungeons: [],
            monsters: [],
            roster: ROSTER,
            ...(gr ? { raid: GR_OPTIONS } : {}),
          },
          refs: gr
            ? {
                stat: [{ value: 'SPD', label: 'Speed' }],
                weapon: [{ value: 'Blade', label: 'Blade' }],
              }
            : {},
          pins: jc
            ? [
                {
                  id: '4318062',
                  name: 'Annihilator (Light)',
                  where: ['Very Hard'],
                  archives: [
                    {
                      key: '4318062@1',
                      version: 1,
                      committedAt: '2026-08-11T10:00:00Z',
                      label: 'before 1.11',
                    },
                  ],
                },
                { id: '4318042', name: 'Annihilator (Light)', where: ['Normal'], archives: [] },
              ]
            : [],
          langs: LANGS,
          siteBase: 'https://outerpedia.local/en/guides',
        });
      }
      if (url.pathname === '/api/guides/preview') {
        const { texts } = body as { texts: string[] };
        return answer({ segments: texts.map((t) => (t ? [{ t: 'text', s: `[${t}]` }] : [])) });
      }
      if (url.pathname === '/api/translate') {
        const { texts } = body as { texts: string[] };
        return answer(
          opts.translated?.(texts) ?? {
            results: texts.map((t) => ({
              fr: `fr ${t}`,
              es: `es ${t}`,
              jp: `jp ${t}`,
              kr: `kr ${t}`,
              zh: `zh ${t}`,
            })),
            provider: 'deepl',
          },
        );
      }
      if (url.pathname === '/api/guides/version') {
        const { newKey } = body as { newKey: string };
        data['joint-challenge/annihilator'].draft.versions.unshift(version(newKey));
        return answer({
          ok: true,
          log: [`version ${newKey} créée — pas committée`],
          draft: JSON.parse(JSON.stringify(data['joint-challenge/annihilator'].draft)),
          version: newKey,
        });
      }
      if (url.pathname === '/api/guides')
        return answer(opts.saved?.(body as Sent, data) ?? written(body as Sent));
      return answer({
        imgBase: 'https://img.test',
        host: 'banc',
        port: 4747,
        hasYoutubeKey: true,
      });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('confirm', confirm);
    vi.stubGlobal('Event', window.Event);
    if (opts.lastCat) window.localStorage.setItem('quick.guides.cat', opts.lastCat);
    vi.stubGlobal('localStorage', window.localStorage);
    // Chaque ligne que le journal a montrée, dans l'ordre : ici le Journal du
    // site (importé par Guides, sans état dans ce faux) y écrit son refus au
    // démarrage, APRÈS une ligne que Guides aurait posée au chargement.
    const journal: string[] = [];
    new window.MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes) if (n.textContent) journal.push(n.textContent);
    }).observe(document.getElementById('journal-last')!, { childList: true });

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void; go: (path: string) => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'guides.js'));
    lib.sections.start();
    const settle = async () => {
      for (let i = 0; i < 6; i++) {
        await vi.advanceTimersByTimeAsync(500);
        await Promise.resolve();
      }
    };
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string) =>
      target.dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
    const type = (field: HTMLInputElement, value: string) => {
      field.value = value;
      fire(field as unknown as HTMLElement, 'input');
    };
    const field = (key: string, lang = 'en') =>
      all(`#gd-panel [data-key="${key}"][data-lang="${lang}"]`)[0] as unknown as HTMLInputElement;
    /** La valeur d'un champ — happy-dom garde le saut de ligne qui ouvre une `<textarea>`, un navigateur le mange. */
    const val = (f: HTMLInputElement) => f.value.replace(/^\n/, '');
    return {
      val,
      el,
      all,
      calls,
      confirm,
      data,
      journal,
      settle,
      window,
      type,
      field,
      come: async () => {
        all('#tabs [data-tab="guides"]')[0].click();
        await settle();
      },
      /** Une venue par un chemin, comme d'une autre section (`sections.go`). */
      go: async (path: string) => {
        lib.sections.go(path);
        await settle();
      },
      /** Le titre du guide ouvert, la version et le sous-onglet montrés. */
      shownGuide: () => [
        all('#gd-head strong')[0]?.textContent,
        all('#gd-versions [data-ver][aria-selected="true"]')[0]?.textContent,
        all('#gd-tabs [aria-selected="true"]')[0]?.dataset.sub,
      ],
      /** Un clic sur une catégorie de la rangée. */
      cat: (slug: string) => all(`#gd-cats [data-cat="${slug}"]`)[0].click(),
      /** La rangée : chaque catégorie, son texte, l'active, les inactives. */
      cats: () =>
        all('#gd-cats [role="tab"]').map((t) => [
          t.dataset.cat,
          t.textContent,
          t.getAttribute('aria-selected') === 'true',
          (t as unknown as HTMLButtonElement).disabled,
        ]),
      /** Les cartes de la liste, par catégorie. */
      shown: () => all('#gd-list .gd-cat').map((c) => c.dataset.cat),
      stored: () => window.localStorage.getItem('quick.guides.cat'),
      open: async (cat: string, slug: string) => {
        all(`#gd-cats [data-cat="${cat}"]`)[0].click();
        all(`#gd-list .gd-open[data-cat="${cat}"][data-slug="${slug}"]`)[0].click();
        await settle();
      },
      sub: async (id: string) => {
        all(`#gd-tabs [data-sub="${id}"]`)[0].click();
        await settle();
      },
      subs: () => all('#gd-tabs [role="tab"]').map((t) => t.dataset.sub),
      dots: () =>
        all('#gd-tabs [role="tab"]')
          .filter((t) => t.querySelector('.dot'))
          .map((t) => [t.dataset.sub, t.querySelector('.dot')!.className]),
      count: () => el('gd-count').textContent,
      states: () => calls.filter((c) => c.path.startsWith('/api/guides/state')).length,
      posted: () =>
        calls.filter((c) => c.path === '/api/guides' && c.body).map((c) => c.body as Sent),
      generalStates: () => calls.filter((c) => c.path.startsWith('/api/guides/general?')).length,
      postedGeneral: () =>
        calls
          .filter((c) => c.path === '/api/guides/general' && c.body)
          .map((c) => c.body as SentGeneral),
      general: gen,
      previews: () =>
        calls
          .filter((c) => c.path === '/api/guides/preview')
          .map((c) => c.body as { texts: string[]; lang: string }),
      /** Le formulaire « Ajouter une vidéo » du sous-onglet Vidéos, et ce qu'il a demandé. */
      va: (name: string) => all(`#gd-va [data-va="${name}"]`)[0] as unknown as HTMLInputElement,
      vaErr: () => all('#gd-va [data-va-err]')[0].textContent,
      resolved: () =>
        calls.filter((c) => c.path === '/api/character/video-meta').map((c) => c.body),
      save: async () => {
        el('gd-save').click();
        await settle();
      },
    };
  }

  const JC = '#guides/joint-challenge/annihilator';

  it('servie dans le groupe Guides, qui n’est plus « à venir », en pleine largeur — la vue d’ensemble lue à la venue', async () => {
    const page = await guides();
    expect(page.calls).toEqual([]);
    const group = page.all('#groups button').find((b) => b.textContent?.includes('Guides'));
    expect(group?.dataset.group).toBe('guides');
    expect(group?.classList.contains('soon')).toBe(false);
    group?.click();
    await page.settle();
    expect(page.el('tab-guides').hidden).toBe(false);
    expect(page.all('main')[0].classList.contains('wide')).toBe(true);
    expect(page.calls).toEqual([{ path: '/api/guides' }]);
    // La première catégorie éditable s'ouvre, et l'adresse la dit.
    expect(page.window.location.hash).toBe('#guides/general-guides');
  });

  it('la vue d’ensemble : une rangée de catégories dans l’ordre du serveur, UNE seule dépliée ; un bouton par guide éditable, « contenu en code » sinon, le compte', async () => {
    const page = await guides();
    await page.come();
    expect(page.cats()).toEqual([
      ['general-guides', 'General Guides4', true, false],
      ['guild-raid', 'Guild Raid1contenu en code', false, true],
      ['joint-challenge', 'Joint Challenge1', false, false],
      ['special-request', 'Special Request2', false, false],
    ]);
    expect(page.shown()).toEqual(['general-guides']);
    expect(page.el('gd-total').textContent).toBe('8 guides dans 4 catégories · 26 cachés');
    const faq = page.all('#gd-list .gd-row[data-slug="beginner-faq"]')[0];
    expect(faq.querySelector('.gd-open')).toBeNull();
    expect(faq.classList.contains('dim')).toBe(true);
    expect([...faq.querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      'contenu en code',
    ]);
    // Une autre catégorie : elle remplace la première, l'adresse et la mémoire suivent.
    page.cat('joint-challenge');
    expect(page.shown()).toEqual(['joint-challenge']);
    expect(page.cats().map(([slug, , on]) => [slug, on])).toEqual([
      ['general-guides', false],
      ['guild-raid', false],
      ['joint-challenge', true],
      ['special-request', false],
    ]);
    expect(page.window.location.hash).toBe('#guides/joint-challenge');
    expect(page.stored()).toBe('joint-challenge');
    expect(page.calls).toEqual([{ path: '/api/guides' }]); // rien n'est relu : la liste tient en une réponse
    const ann = page.all('#gd-list .gd-row[data-slug="annihilator"]')[0];
    expect(ann.querySelector('.gd-open')?.textContent).toBe('Annihilator Joint Challenge Guide');
    expect([...ann.querySelectorAll('td')].map((t) => t.textContent)).toEqual([
      'Annihilator Joint Challenge Guideannihilator',
      'Annihilator',
      '2026-10-07',
      '2 · 2026-10',
      '',
      'site ↗',
    ]);
    expect(ann.querySelector('a')?.getAttribute('href')).toBe(
      'https://outerpedia.local/en/guides/joint-challenge/annihilator',
    );
    // Une catégorie en code ne s'ouvre pas : ni au clic, ni au clavier (les flèches la sautent).
    page.cat('guild-raid');
    expect(page.shown()).toEqual(['joint-challenge']);
    page.el('gd-cats').dispatchEvent(
      Object.assign(new page.window.Event('keydown', { bubbles: true }), {
        key: 'ArrowLeft',
      }) as unknown as Event,
    );
    expect(page.shown()).toEqual(['general-guides']);
    expect(page.window.location.hash).toBe('#guides/general-guides');
  });

  it('`#guides/<cat>` ouvre cette catégorie ; `#guides` la dernière montrée ; une catégorie inconnue ou en code, la première éditable', async () => {
    const direct = await guides({ hash: '#guides/special-request', lastCat: 'joint-challenge' });
    expect(direct.el('tab-guides').hidden).toBe(false);
    expect(direct.shown()).toEqual(['special-request']);
    expect(direct.window.location.hash).toBe('#guides/special-request');
    expect(direct.stored()).toBe('special-request');

    const back = await guides({ hash: '#guides', lastCat: 'joint-challenge' });
    expect(back.shown()).toEqual(['joint-challenge']);
    expect(back.window.location.hash).toBe('#guides/joint-challenge');

    // Quitter l'onglet puis y revenir : la catégorie reste.
    back.cat('special-request');
    back.all('#tabs [data-tab="comics"]')[0].click();
    await back.come();
    expect(back.shown()).toEqual(['special-request']);

    for (const hash of ['#guides/nope', '#guides/guild-raid']) {
      const page = await guides({ hash });
      expect(page.shown()).toEqual(['general-guides']);
      expect(page.window.location.hash).toBe('#guides/general-guides');
    }
    // Une mémoire qui ne vaut plus rien (catégorie disparue) : la première éditable aussi.
    const stale = await guides({ hash: '#guides', lastCat: 'monad-gate' });
    expect(stale.shown()).toEqual(['general-guides']);
  });

  it('les guides généraux rangés par palier, dans l’ordre du serveur : un sous-titre par palier servi qui en a', async () => {
    const page = await guides();
    await page.come();
    expect(
      page
        .all('#gd-list .gd-cat[data-cat="general-guides"] tbody.gd-tier')
        .map((t) => [
          t.dataset.tier,
          t.querySelector('.gd-tier-head th')?.textContent,
          [...t.querySelectorAll('.gd-row')].map((r) => (r as HTMLElement).dataset.slug),
        ]),
    ).toEqual([
      ['first-steps', 'First Stepsfirst-steps', ['beginner-faq', 'free-heroes-start-banner']],
      ['pulls', 'Banners & Pullspulls', ['premium-limited']],
      ['economy', 'Resources & Daily Loopeconomy', ['shop-purchase-priorities']],
    ]);
    // Une catégorie sans palier : une table plate.
    page.cat('special-request');
    expect(page.all('#gd-list .gd-tier')).toEqual([]);
    expect(page.all('#gd-list .gd-row').map((r) => r.dataset.slug)).toEqual([
      'ars-nova',
      'amadeus',
    ]);
  });

  it('la recherche traverse TOUTES les catégories : le début d’un mot du titre ou du slug, une carte par catégorie qui correspond ; vide, une seule catégorie', async () => {
    const page = await guides();
    await page.come();
    page.type(page.el('gd-q'), 'ann');
    expect(page.shown()).toEqual(['joint-challenge']);
    // La rangée reste, sans onglet actif ; l'adresse garde la catégorie dépliée.
    expect(page.cats().map(([slug, , on]) => [slug, on])).toEqual([
      ['general-guides', false],
      ['guild-raid', false],
      ['joint-challenge', false],
      ['special-request', false],
    ]);
    expect(page.window.location.hash).toBe('#guides/general-guides');
    page.type(page.el('gd-q'), 'guide'); // quatre catégories, celle en code comprise
    expect(page.shown()).toEqual([
      'general-guides',
      'guild-raid',
      'joint-challenge',
      'special-request',
    ]);
    expect(page.all('#gd-list .gd-row').map((r) => r.dataset.slug)).toEqual([
      'premium-limited',
      'frost-legion',
      'annihilator',
      'ars-nova',
      'amadeus',
    ]);
    page.type(page.el('gd-q'), 'nih'); // pas un début de mot
    expect(page.all('#gd-list .empty')[0].textContent).toBe('Aucun guide ne correspond.');
    page.type(page.el('gd-q'), 'ars-nov'); // le slug
    expect(page.all('#gd-list .gd-row').map((r) => r.dataset.slug)).toEqual(['ars-nova']);
    page.type(page.el('gd-q'), '');
    expect(page.shown()).toEqual(['general-guides']);
    expect(page.all('#gd-list .gd-row')).toHaveLength(4);
    // Un clic sur une catégorie pendant une recherche : la recherche se lève, la catégorie s'ouvre.
    page.type(page.el('gd-q'), 'ann');
    page.cat('special-request');
    expect(page.el('gd-q').value).toBe('');
    expect(page.shown()).toEqual(['special-request']);
  });

  it('« cachés » relit avec `?hidden=1` : Adventure License entre dans la rangée, ses guides avec le badge « caché »', async () => {
    const page = await guides();
    await page.come();
    expect(page.all('#gd-cats [data-cat="adventure-license"]')).toEqual([]);
    page.el('gd-hidden').checked = true;
    page
      .el('gd-hidden')
      .dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    await page.settle();
    expect(page.calls.map((c) => c.path)).toEqual(['/api/guides', '/api/guides?hidden=1']);
    expect(page.shown()).toEqual(['general-guides']); // la catégorie dépliée ne bouge pas
    page.cat('adventure-license');
    const al = page.all('#gd-list .gd-cat[data-cat="adventure-license"]')[0];
    expect(al.querySelector('.card-head')?.textContent).toContain('26 cachés');
    const row = al.querySelector('.gd-row') as HTMLElement;
    expect(row.classList.contains('off')).toBe(true);
    expect([...row.querySelectorAll('.gd-state .badge')].map((b) => b.textContent)).toEqual([
      'caché',
    ]);
    expect(row.querySelector('.gd-open')).not.toBeNull(); // éditable, même caché
    // Décochée, la catégorie n'est plus servie : la première éditable reprend.
    page.el('gd-hidden').checked = false;
    page
      .el('gd-hidden')
      .dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    await page.settle();
    expect(page.shown()).toEqual(['general-guides']);
    expect(page.window.location.hash).toBe('#guides/general-guides');
  });

  it('un guide plat ouvert au clic : son état lu, l’en-tête, les sous-onglets de sa spec, l’adresse', async () => {
    const page = await guides();
    await page.come();
    await page.open('special-request', 'amadeus');
    expect(page.states()).toBe(1);
    expect(page.el('gd-overview').hidden).toBe(true);
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.all('#gd-head strong')[0].textContent).toBe('Amadeus Special Request Guide');
    expect(page.all('#gd-head .gd-traits')[0].textContent).toContain('Amadeus · Special Request');
    // Special Request : pas de Notes ; plat : pas de barre de versions.
    expect(page.subs()).toEqual(['meta', 'battle', 'intro', 'tips', 'reco', 'team', 'videos']);
    expect(page.el('gd-versions').hidden).toBe(true);
    expect(page.window.location.hash).toBe('#guides/special-request/amadeus');
    expect(page.count()).toBe('aucune modification');
    expect(page.el('gd-save').disabled).toBe(true);
  });

  it('les conseils en BLOC : l’anglais porte la structure — une ligne jp en plus ne crée pas d’entrée', async () => {
    const page = await guides({ hash: '#guides/special-request/amadeus/tips' });
    expect(page.el('tab-guides').hidden).toBe(false);
    const en = page.field('tips.0');
    expect(page.val(en)).toBe('one\ntwo');
    expect(page.val(page.field('tips.0', 'fr'))).toBe('\ndeux');
    // Une ligne de plus en jp : rien de créé, la troisième ligne ignorée.
    page.type(page.field('tips.0', 'jp'), 'ichi\nni\nsan');
    expect(page.count()).toBe('1 onglet modifié');
    page.type(en, 'one\ntwo\nthree');
    await page.settle();
    expect(page.all('#gd-panel [data-pv-list] li')).toHaveLength(3);
    await page.save();
    const sent = page.posted()[0];
    expect(sent.draft.versions[0].tipSections[0].tips).toEqual([
      { en: 'one', jp: 'ichi' },
      { en: 'two', fr: 'deux', jp: 'ni' },
      { en: 'three' },
    ]);
    // Le plat ne parle pas d'épinglage : `pinned` absent de ce qui part.
    expect('pinned' in sent.draft.versions[0]).toBe(false);
    expect(sent.was).toEqual({
      draft: disk()['special-request/amadeus'].draft,
      meta: disk()['special-request/amadeus'].meta,
    });
    // Relu du disque après l'écriture : plus rien en attente.
    expect(page.states()).toBe(2);
    expect(page.count()).toBe('aucune modification');
  });

  describe('F33 — un guild raid', () => {
    const GR = '#guides/guild-raid/frost-legion';
    const raidOf = (sent: Sent, vi = 0) => sent.draft.versions[vi].raid as RaidDraft;

    it('ses sous-onglets : Méta, Combat, Intro, Phase 1, Phase 2 ; Combat montre les trois combats de la version, « Changer… » en change un', async () => {
      const page = await guides({ hash: `${GR}/2026-09/battle` });
      expect(page.subs()).toEqual(['meta', 'battle', 'intro', 'phase1', 'phase2']);
      expect(page.all('#gd-head .gd-traits')[0].textContent).toContain('Main · Guild Raid');
      expect(page.all('#gd-panel [data-rgroup]').map((r) => r.textContent)).toEqual([
        'Sous-boss ASub A · Guild Raidguild_raid:AChanger…',
        'Sous-boss BSub B · Guild Raidguild_raid:BChanger…',
        'Boss principalMain · Guild Raidguild_raid:MChanger…',
      ]);
      expect(page.all('#gd-versions [data-ver]').map((t) => t.textContent)).toEqual([
        '2026-09récente',
        '2025-05ancien format',
      ]);
      expect(page.all('#gd-versions .gd-vtabs > .lbl')[0].textContent).toBe(
        'Méta et Intro valent pour tout le guide ; Combat, Phase 1 et Phase 2 sont ceux de la version.',
      );
      // Le picker ne propose que les sous-boss ; choisi, le combat change et l'onglet compte.
      page.all('#gd-panel [data-do="pick-group"][data-k="subB"]')[0].click();
      const rows = page.all('.hp-modal [data-id]');
      expect(rows.map((r) => r.dataset.id)).toEqual([
        'guild_raid:A',
        'guild_raid:B',
        'guild_raid:C',
      ]);
      rows[2].click();
      expect(page.all('#gd-panel [data-rgroup="subB"] strong')[0].textContent).toBe(
        'Sub C · Guild Raid',
      );
      expect(page.dots()).toEqual([['battle', 'dot edit']]);
      await page.save();
      expect(raidOf(page.posted()[0])).toMatchObject({
        subA: 'guild_raid:A',
        subB: 'guild_raid:C',
      });
    });

    it('« ＋ version » : la clé du mois, et seules les versions au gabarit se dupliquent', async () => {
      const page = await guides({ hash: GR });
      page.all('#gd-versions [data-act="add-version"]')[0].click();
      expect(page.el('gd-newkey').value).toMatch(/^\d{4}-\d{2}$/);
      expect(page.all('#gd-fromkey option').map((o) => o.textContent)).toEqual(['2026-09']);
    });

    it('Phase 1 : les deux sous-boss — notes, persos recommandés, équipe, vidéo et son auteur', async () => {
      const page = await guides({ hash: `${GR}/2026-09/phase1` });
      expect(page.all('#gd-panel [data-card] .card-head').map((h) => h.textContent)).toEqual([
        'Sous-boss ASub A · Guild Raid',
        'Sous-boss BSub B · Guild Raid',
      ]);
      expect(page.val(page.field('p1.0.notes'))).toBe('Boss note');
      expect(page.val(page.field('p1.0.reco.0'))).toBe('Fast');
      // Un poste de plus au sous-boss A, laissé vide : il part tel quel (le serveur le refuse).
      page.all('#gd-panel [data-do="add-slot"][data-path="bossA.slots"]')[0].click();
      // L'auteur de la vidéo se corrige dans son champ.
      page.type(
        page.all('#gd-panel [data-rauthor="bossA"]')[0] as unknown as HTMLInputElement,
        'Tango',
      );
      // Un groupe au sous-boss B, sa raison saisie.
      page.all('#gd-panel [data-do="add-group"][data-path="bossB.recommended"]')[0].click();
      page.type(page.field('p1.1.reco.0'), 'Because');
      expect(page.dots()).toEqual([['phase1', 'dot edit']]);
      await page.save();
      const raid = raidOf(page.posted()[0]);
      expect(raid.bossA.slots).toEqual([['Aer'], []]);
      expect(raid.bossA.video).toEqual({
        platform: 'youtube',
        id: 'vid1',
        title: 'Sub run',
        author: 'Tango',
      });
      expect(raid.bossB.recommended).toEqual([{ characters: [], reason: { en: 'Because' } }]);
      // La version à l'ancien format ne repart pas : un marqueur, le serveur garde le disque.
      expect(page.posted()[0].draft.versions[1].raid).toEqual({ legacy: true });
    });

    it('Phase 2 : une équipe à la fois ; ses geas rangés par le signe des points, pris dans le pool de la version, un geas hors pool montré et retirable', async () => {
      const page = await guides({ hash: `${GR}/2026-09/phase2` });
      expect(
        page.all('#gd-panel .gd-rtab').map((t) => [t.textContent, t.getAttribute('aria-selected')]),
      ).toEqual([
        ['Burn', 'true'],
        ['Solo', 'false'],
      ]);
      expect(page.all('#gd-panel .gd-rtab img').map((i) => i.getAttribute('src'))).toEqual([
        'https://img.test/images/ui/elem/IG_Turn_Element_Fire.webp',
        'https://img.test/images/ui/effect/IG_Buff_Dot_Burn.webp',
      ]);
      const cols = page.all('#gd-panel .gd-gcol');
      expect(cols.map((c) => c.querySelector('.gd-rh')?.textContent)).toEqual([
        'Bonus de score1 / 2',
        'Malus de score1 / 1',
      ]);
      const geasOf = (col: HTMLElement) =>
        [...col.querySelectorAll('.gd-geas')].map((b) => [
          (b as HTMLElement).dataset.id,
          b.getAttribute('aria-pressed'),
          b.querySelector('.gd-gpts')?.textContent,
        ]);
      // Bonus de score : points positifs (2, 3) ; malus : négatifs (1) — pas la liste du fichier.
      expect(geasOf(cols[0])).toEqual([
        ['2', 'false', '+20%'],
        ['3', 'true', '+40%'],
      ]);
      expect(geasOf(cols[1])).toEqual([['1', 'true', '-25%']]);
      expect(page.all('#gd-panel .gd-stray').map((c) => c.textContent)).toEqual([
        'geas 9 — hors du pool de la version✕',
      ]);
      // Activer le 2 (un handicap : la liste `malus` du fichier), retirer le 1 et le 9.
      page.all('#gd-panel .gd-geas[data-id="2"]')[0].click();
      page.all('#gd-panel .gd-geas[data-id="1"]')[0].click();
      page.all('#gd-panel .gd-stray [data-do="geas"]')[0].click();
      expect(page.all('#gd-panel .gd-stray')).toEqual([]);
      await page.save();
      expect(raidOf(page.posted()[0]).teams[0].geas).toEqual({ bonus: [], malus: ['3', '2'] });
    });

    it('Phase 2 : un build — stats, priorité, équipement en tokens (aperçus), notes ; les clés rangées à la saisie', async () => {
      const page = await guides({ hash: `${GR}/2026-09/phase2` });
      const input = (selector: string) =>
        page.all(`#gd-panel ${selector}`)[0] as unknown as HTMLInputElement;
      expect(input('[data-rstat="spd"]').value).toBe('166');
      expect(input('[data-rprio]').value).toBe('{S/ATK} > {S/CHC}');
      expect(page.val(input('[data-requip="set"]'))).toBe('{AS/Revenge}');
      // Les tokens ont leur aperçu, demandés avec les textes de l'onglet.
      const sent = page.previews().at(-1)!.texts;
      expect(sent).toEqual(
        expect.arrayContaining(['{S/ATK} › {S/CHC}', '{AS/Revenge}', 'Build note']),
      );
      expect(page.all('#gd-panel [data-pv="p2.0.b0.set"]')[0].textContent).toBe('[{AS/Revenge}]');
      page.type(input('[data-rstat="trans"]'), '6');
      page.type(input('[data-rstat="eff"]'), '134');
      page.type(input('[data-rprio]'), '{S/SPD} >  {S/EFF} > ');
      page.type(input('[data-requip="weapon"]'), 'T4 {I-W/Blade}\n\n{I-W/Other}');
      page.type(page.field('p2.0.b0.notes'), 'Build note\nSecond note');
      // « ＋ » d'une pièce : le picker pose son token à la suite.
      page.all('#gd-panel [data-do="pick-token"][data-kind="prio"]')[0].click();
      page.all('.hp-modal [data-id="SPD"]')[0].click();
      await page.save();
      expect(raidOf(page.posted()[0]).teams[0].builds).toEqual([
        {
          character: 'Aer',
          stats: { spd: '166', eff: '134', trans: '6' },
          prio: ['{S/SPD}', '{S/EFF}', '{S/SPD}'],
          equipment: {
            weapon: ['T4 {I-W/Blade}', '{I-W/Other}'],
            talisman: ['{I-T/Rogue}'],
            set: ['{AS/Revenge}'],
          },
          notes: [{ en: 'Build note' }, { en: 'Second note' }],
        },
      ]);
    });

    it('Phase 2 : titre, badge, postes, notes en `p` / `ul` ordonnées, équipes réordonnées ; « Traduire » vaut pour toutes les équipes', async () => {
      const page = await guides({ hash: `${GR}/2026-09/phase2` });
      const click = (selector: string) => page.all(`#gd-panel ${selector}`)[0].click();
      // Le badge : un élément, un sprite d'effet, ou rien.
      const kind = page.all('#gd-panel [data-rkind]')[0] as unknown as HTMLSelectElement;
      expect(kind.value).toBe('fire');
      kind.value = 'icon';
      kind.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
      page.type(
        page.all('#gd-panel [data-ricon]')[0] as unknown as HTMLInputElement,
        'SC_Buff_Revenge',
      );
      // Les notes : la liste passe devant le paragraphe, un paragraphe de plus.
      click('[data-do="move"][data-path="teams.0.notes"][data-i="1"][data-d="-1"]');
      click('[data-do="add-p"]');
      page.type(page.field('p2.0.n2'), 'Third');
      // L'équipe montrée recule : Solo passe devant.
      click('[data-do="move-team"][data-d="1"]');
      expect(
        page.all('#gd-panel .gd-rtab').map((t) => [t.textContent, t.getAttribute('aria-selected')]),
      ).toEqual([
        ['Solo', 'false'],
        ['Burn', 'true'],
      ]);
      // « Traduire » : les textes des DEUX équipes, pas de la seule montrée.
      click('[data-act="translate"]');
      await page.settle();
      const asked = page.calls.find((c) => c.path === '/api/translate')!.body as {
        texts: string[];
      };
      expect(asked.texts).toEqual([
        'Solo',
        'Solo para',
        'Burn',
        'Build note',
        'one',
        'two',
        'Para',
        'Third',
      ]);
      await page.save();
      const raid = raidOf(page.posted()[0]);
      expect(raid.teams.map((t) => t.title.en)).toEqual(['Solo', 'Burn']);
      expect(raid.teams[1]).toMatchObject({
        icon: 'SC_Buff_Revenge',
        title: { en: 'Burn', fr: 'Brûlure', jp: 'jp Burn' }, // le fr en place reste
      });
      expect(raid.teams[1]).not.toHaveProperty('element');
      expect(raid.teams[1].notes.map((b) => Object.keys(b)[0])).toEqual(['ul', 'p', 'p']);
      expect(raid.teams[0].notes).toEqual([
        {
          p: {
            en: 'Solo para',
            fr: 'fr Solo para',
            es: 'es Solo para',
            jp: 'jp Solo para',
            kr: 'kr Solo para',
            zh: 'zh Solo para',
          },
        },
      ]);
    });

    it('un refus situé : le point rouge sur Phase 2 et sur l’équipe, sa raison dans la carte', async () => {
      const page = await guides({
        hash: `${GR}/2026-09/phase2`,
        saved: () => ({
          ok: false,
          log: [],
          written: false,
          stale: false,
          refused: [
            {
              version: '2026-09',
              tab: 'phase2',
              index: 0,
              field: 'geas',
              reason: 'geas 9 hors du pool',
            },
            {
              version: '2026-09',
              tab: 'phase2',
              index: 0,
              field: 'build.0',
              reason: 'weapon : tag inconnu',
            },
          ],
        }),
      });
      page.type(page.field('p2.0.title'), 'Burn 2');
      await page.save();
      expect(page.dots()).toEqual([['phase2', 'dot ko']]);
      expect(page.all('#gd-panel .gd-rtab .dot.ko')).toHaveLength(1);
      expect(
        page
          .all('#gd-panel .gd-err')
          .map((e) => e.textContent)
          .filter(Boolean),
      ).toEqual(['geas : geas 9 hors du pool', 'build 1 : weapon : tag inconnu']);
    });

    it('une version à l’ancien format : le bandeau, ses fichiers en lecture, aucun champ ni geste', async () => {
      const page = await guides({ hash: `${GR}/2025-05/phase2` });
      expect(page.all('#gd-panel .gd-legacy strong')[0].textContent).toBe(
        'Version 2025-05 : ancien format, non éditable dans quick.',
      );
      expect(page.all('#gd-panel .gd-legacy .lbl')[0].textContent).toContain(
        'main.json équipe 1 note 1 : bloc turnOrder',
      );
      expect(page.all('#gd-panel .gd-old .card-head').map((h) => h.textContent)).toEqual([
        'Old team1 poste · 0 geas · 0 buildlecture',
      ]);
      expect(page.all('#gd-panel .gd-old .gd-ro')[0].textContent).toBe('turnOrder Aer 166');
      for (const tab of ['phase2', 'phase1', 'battle']) {
        await page.sub(tab);
        expect(page.all('#gd-panel .gd-legacy'), tab).toHaveLength(1);
        expect(
          page.all('#gd-panel input, #gd-panel textarea, #gd-panel select, #gd-panel [data-act]'),
          tab,
        ).toEqual([]);
      }
      expect(page.all('#gd-panel [data-rgroup]').map((r) => r.textContent)).toEqual([
        'Sous-boss Aaucun combat',
        'Sous-boss Baucun combat',
        'Boss principalaucun combat',
      ]);
      expect(page.count()).toBe('aucune modification');
    });
  });

  it('un versionné par le hash, sur sa version : la barre des versions, les pins en lecture, « dépingler » envoie `pinned`', async () => {
    const page = await guides({ hash: `${JC}/2026-05/battle` });
    expect(
      page
        .all('#gd-versions [data-ver]')
        .map((t) => [t.textContent, t.getAttribute('aria-selected')]),
    ).toEqual([
      ['2026-10récente', 'false'],
      ['2026-05', 'true'],
    ]);
    expect(page.window.location.hash).toBe(`${JC}/2026-05`);
    // Le combat, partagé ; l'état du boss de CETTE version : tout en live.
    expect(page.all('#gd-panel .gd-battle strong')[0].textContent).toBe(
      'Annihilator · Joint Challenge',
    );
    expect(page.all('#gd-panel .gd-pin .badge').map((b) => b.textContent)).toEqual([
      'live',
      'live',
    ]);
    // La version récente : un monstre épinglé, « dépingler ».
    page.all('#gd-versions [data-ver="0"]')[0].click();
    await page.settle();
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    expect(page.all('#gd-panel .gd-pin .badge').map((b) => b.textContent)).toEqual([
      'épinglé · v1 · before 1.11',
      'live',
    ]);
    page.all('#gd-panel [data-act="unpin"]')[0].click();
    await page.settle();
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.dots()).toEqual([['battle', 'dot edit']]);
    await page.save();
    const [v1, v2] = page.posted()[0].draft.versions;
    expect(v1.pinned).toEqual([]); // dépinglée : la liste vide fait autorité
    expect('pinned' in v2).toBe(false); // pas touchée : omise
  });

  it('un autre sous-onglet par le hash, pas écrit ; un changement y compte, « Annuler » relit le disque', async () => {
    const page = await guides({ hash: `${JC}/team` });
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('team');
    expect(page.all('#gd-panel .gd-slot .gd-hero .ht-n').map((s) => s.textContent)).toEqual([
      'Aer',
      'Alice',
      'Alice',
    ]);
    page.all('#gd-panel .gd-slot [data-act="del-hero"][data-name="Alice"]')[0].click();
    await page.settle();
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.el('gd-reset').disabled).toBe(false);
    page.el('gd-reset').click();
    await page.settle();
    expect(page.states()).toBe(2);
    expect(page.count()).toBe('aucune modification');
    expect(page.all('#gd-panel .gd-slot').length).toBe(2);
  });

  it('les vidéos : le `label` gardé, ✕ retire la vidéo et ce qui part garde les autres intactes', async () => {
    const page = await guides({ hash: `${JC}/videos` });
    expect(page.all('#gd-panel .gd-videos li .badge').map((b) => b.textContent)).toEqual([
      'Legacy',
    ]);
    expect(page.all('#gd-panel .gd-videos li')).toHaveLength(1);
    expect(page.all('#gd-pv-lang')[0].hidden).toBe(true); // pas de texte ici
    page.all('#gd-panel [data-act="del-video"]')[0].click();
    await page.settle();
    expect(page.count()).toBe('1 onglet modifié');
    await page.save();
    expect(page.posted()[0].draft.versions[0].videos).toEqual([]);
  });

  it('« ＋ vidéo » d’un guide : par URL, avec son libellé d’onglet, sur la version MONTRÉE — une ancienne aussi ; elle part avec « Enregistrer »', async () => {
    const page = await guides({
      hash: `${JC}/videos`,
      resolved: (input) => ({
        video: {
          platform: 'youtube',
          id: input.slice(-11),
          title: `Run ${input.slice(-11)}`,
          author: 'Au',
          uploadDate: '2026-10-01T09:00:00Z',
        },
      }),
    });
    // Le même formulaire que la fiche d'un perso, plus le libellé d'onglet.
    expect(page.all('#gd-va label').map((l) => [l.textContent, l.getAttribute('for')])).toEqual([
      ['Chercher sur la chaîne officielle', 'gd-va-q'],
      ['URL (YouTube, Twitch, Bilibili) ou id YouTube', 'gd-va-url'],
      ['Libellé d’onglet (option)', 'gd-va-tab'],
    ]);
    expect(page.va('search').disabled).toBe(false);

    // La version ancienne (2026-05) n'a pas de vidéo : elle en reçoit une.
    page.all('#gd-versions [data-ver]')[1].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-videos li')).toHaveLength(0);
    page.type(page.va('url'), 'https://youtu.be/bbbbbbbbbbb');
    page.type(page.va('tab'), ' Old run ');
    page.va('add').click();
    await page.settle();
    expect(page.resolved()).toEqual([{ input: 'https://youtu.be/bbbbbbbbbbb' }]);
    expect(page.posted()).toEqual([]);
    expect(page.all('#gd-panel .gd-videos li').map((li) => li.textContent)).toEqual([
      'Run bbbbbbbbbbbAu · youtube · bbbbbbbbbbbOld run✕',
    ]);
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.va('url').value).toBe('');
    expect(page.va('tab').value).toBe('');
    // Un doublon sur CETTE version : refusé à l'écran, sans redemander YouTube.
    page.type(page.va('url'), 'bbbbbbbbbbb');
    page.va('add').click();
    await page.settle();
    expect(page.vaErr()).toBe('Déjà dans la liste.');
    expect(page.resolved()).toHaveLength(1);

    await page.save();
    const sent = page.posted()[0].draft.versions;
    // Ni date ni miniature dans un guide ; le libellé sans ses blancs ; l'autre version intacte.
    expect(sent[1].videos).toEqual([
      {
        platform: 'youtube',
        id: 'bbbbbbbbbbb',
        title: 'Run bbbbbbbbbbb',
        author: 'Au',
        label: 'Old run',
      },
    ]);
    expect(sent[0].videos).toEqual([
      { platform: 'youtube', id: 'abc', title: 'Run', author: 'Au', label: 'Legacy' },
    ]);
  });

  it('« ＋ vidéo » d’un guide, Twitch : le titre saisi, la plateforme gardée, sans auteur — avec son libellé d’onglet', async () => {
    const page = await guides({
      hash: `${JC}/videos`,
      resolved: (input, title) =>
        title
          ? { video: { platform: 'twitch', id: input.split('/').pop(), title } }
          : { error: 'titre requis pour une vidéo Twitch ou Bilibili' },
    });
    expect(page.va('title')).toBeUndefined();
    page.type(page.va('url'), 'https://www.twitch.tv/videos/2222222222');
    // Le titre vient entre l'URL et le libellé d'onglet.
    expect(page.all('#gd-va label').map((l) => l.getAttribute('for'))).toEqual([
      'gd-va-q',
      'gd-va-url',
      'gd-va-title',
      'gd-va-tab',
    ]);
    page.va('add').click();
    await page.settle();
    expect(page.vaErr()).toBe('Titre requis pour une vidéo Twitch ou Bilibili.');
    expect(page.resolved()).toEqual([]);
    page.type(page.va('title'), 'Stream run');
    page.type(page.va('tab'), 'VOD');
    page.va('add').click();
    await page.settle();
    expect(page.resolved()).toEqual([
      { input: 'https://www.twitch.tv/videos/2222222222', title: 'Stream run' },
    ]);
    expect(page.all('#gd-panel .gd-videos li').map((li) => li.textContent)).toEqual([
      'RunAu · youtube · abcLegacy✕',
      'Stream runtwitch · 2222222222VOD✕',
    ]);

    await page.save();
    expect(page.posted()[0].draft.versions[0].videos[1]).toEqual({
      platform: 'twitch',
      id: '2222222222',
      title: 'Stream run',
      label: 'VOD',
    });
    expect(Object.keys(page.posted()[0].draft.versions[0].videos[1])).toEqual([
      'platform',
      'id',
      'title',
      'label',
    ]);
  });

  it('« Traduire » : les textes anglais de l’onglet, d’UN appel ; les cinq langues posées, à relire', async () => {
    const page = await guides({ hash: `${JC}/tips` });
    page.all('#gd-panel [data-act="translate"]')[0].click();
    await page.settle();
    const sent = page.calls.filter((c) => c.path === '/api/translate');
    expect(sent).toHaveLength(1);
    expect((sent[0].body as { texts: string[] }).texts).toEqual([
      'Phase 1',
      'Tip one {B/BT_BARRIER}',
    ]);
    expect(page.field('tips.0.title', 'jp').value).toBe('jp Phase 1');
    expect(page.val(page.field('tips.0', 'jp'))).toBe('jp Tip one {B/BT_BARRIER}');
    expect(page.val(page.field('tips.0', 'fr'))).toBe('Astuce un'); // déjà traduit : gardé
    expect(page.count()).toBe('1 onglet modifié');
    // Ce qui vient d'être traduit s'ouvre.
    expect(page.all('#gd-panel details[open]').length).toBeGreaterThan(0);
    // L'anglais retouché depuis : « à retraduire ».
    page.type(page.field('tips.0'), 'Tip one, edited {B/BT_BARRIER}');
    expect(page.all('#gd-panel [data-text="tips.0"] [data-stale]')[0].textContent).toBe(
      'à retraduire',
    );
  });

  it('un texte que le disque sait en retard : « à retraduire » dès le chargement, réécrit par « Traduire »', async () => {
    const page = await guides({
      hash: `${JC}/tips`,
      late: [['Tip one {B/BT_BARRIER}', 'fr', 'Astuce un']],
    });
    const badge = () => page.all('#gd-panel [data-text="tips.0"] [data-stale]')[0].textContent;
    expect(badge()).toBe('à retraduire');
    expect(page.count()).toBe('aucune modification');
    page.all('#gd-panel [data-act="translate"]')[0].click();
    await page.settle();
    expect(page.val(page.field('tips.0', 'fr'))).toBe('fr Tip one {B/BT_BARRIER}');
    expect(badge()).toBe('');
  });

  it('« Traduire » : un conseil ajouté depuis le chargement garde le français écrit à la main', async () => {
    const page = await guides({ hash: `${JC}/tips` });
    const press = async (act: string) => {
      page.all(`#gd-panel [data-act="${act}"]`)[0].click();
      await page.settle();
    };
    await press('add-section');
    page.type(page.field('tips.1.title'), 'Phase 9');
    page.type(page.field('tips.1.title', 'fr'), 'Phase neuf');
    page.type(page.field('tips.1'), 'New tip');
    page.type(page.field('tips.1', 'fr'), 'Conseil à moi');
    await press('translate');
    expect(page.field('tips.1.title', 'fr').value).toBe('Phase neuf');
    expect(page.field('tips.1.title', 'jp').value).toBe('jp Phase 9');
    expect(page.val(page.field('tips.1', 'fr'))).toBe('Conseil à moi');
    expect(page.val(page.field('tips.1', 'jp'))).toBe('jp New tip');
    // Traduit, il a son anglais de départ : le changer refait toutes ses langues.
    page.type(page.field('tips.1.title'), 'Phase 10');
    await press('translate');
    expect(page.field('tips.1.title', 'fr').value).toBe('fr Phase 10');
  });

  it('un conseil inséré avant un autre : la traduction suit SA ligne, à l’écran et dans l’envoi', async () => {
    const page = await guides({ hash: `${JC}/tips` });
    page.type(page.field('tips.0'), 'New first\nTip one {B/BT_BARRIER}');
    expect(page.val(page.field('tips.0', 'fr'))).toBe('Astuce un');
    await page.save();
    expect(page.posted()[0].draft.versions[0].tipSections[0].tips).toEqual([
      { en: 'New first' },
      { en: 'Tip one {B/BT_BARRIER}', fr: 'Astuce un' },
    ]);
  });

  it('pendant « Traduire », Enregistrer et Annuler attendent ; une langue refusée reste « à retraduire », nommée', async () => {
    const page = await guides({
      hash: `${JC}/tips`,
      translated: (texts) => ({
        results: texts.map((t) => ({ jp: `jp ${t}` })),
        provider: 'deepl',
      }),
    });
    page.type(page.field('tips.0'), 'Tip one, edited {B/BT_BARRIER}');
    expect(page.el('gd-save').disabled).toBe(false);
    page.all('#gd-panel [data-act="translate"]')[0].click();
    expect(page.el('gd-save').disabled).toBe(true);
    expect(page.el('gd-reset').disabled).toBe(true);
    await page.settle();
    expect(page.el('gd-save').disabled).toBe(false);
    expect(page.val(page.field('tips.0', 'jp'))).toBe('jp Tip one, edited {B/BT_BARRIER}');
    // Le français n'est pas revenu : l'ancien reste, et le badge avec lui.
    expect(page.val(page.field('tips.0', 'fr'))).toBe('Astuce un');
    expect(page.all('#gd-panel [data-text="tips.0"] [data-stale]')[0].textContent).toBe(
      'à retraduire',
    );
    expect(page.el('log').textContent).toContain('« à retraduire » : fr (1 texte)');
  });

  it('« Traduire » laisse une traduction corrigée ; « Tout retraduire » l’écrase, sur confirmation', async () => {
    const page = await guides({ hash: `${JC}/tips` });
    const press = async (act: string) => {
      page.all(`#gd-panel [data-act="${act}"]`)[0].click();
      await page.settle();
    };
    const asked = () =>
      page.calls
        .filter((c) => c.path === '/api/translate')
        .map((c) => (c.body as { texts: string[] }).texts);
    await press('translate');
    page.type(page.field('tips.0.title', 'fr'), 'Corrigé à la main');
    page.type(page.field('tips.0.title', 'jp'), '');
    page.type(page.field('tips.0'), 'Tip two');

    // Le titre ne manque que de jp : lui seul est posé. L'anglais du tip a changé : tout est refait.
    await press('translate');
    expect(asked().at(-1)).toEqual(['Phase 1', 'Tip two']);
    expect(page.field('tips.0.title', 'fr').value).toBe('Corrigé à la main');
    expect(page.field('tips.0.title', 'jp').value).toBe('jp Phase 1');
    expect(page.val(page.field('tips.0', 'fr'))).toBe('fr Tip two');

    // Tout est à jour : rien ne part.
    await press('translate');
    expect(asked()).toHaveLength(2);

    page.confirm.mockReturnValueOnce(false);
    await press('translate-all');
    expect(page.confirm).toHaveBeenLastCalledWith(
      'Retraduire tout l’onglet ? Les traductions en place de 2 textes seront remplacées, y compris celles corrigées à la main.',
    );
    expect(asked()).toHaveLength(2);
    expect(page.field('tips.0.title', 'fr').value).toBe('Corrigé à la main');

    await press('translate-all');
    expect(asked()).toHaveLength(3);
    expect(page.field('tips.0.title', 'fr').value).toBe('fr Phase 1');
  });

  it('l’aperçu : UNE requête pour les textes de l’onglet, dans la langue de la savebar, 400 ms après la frappe', async () => {
    const page = await guides({ hash: `${JC}/intro` });
    expect(page.previews()).toEqual([{ texts: ['Intro'], lang: 'en' }]);
    expect(page.all('#gd-panel [data-pv="intro"]')[0].textContent).toBe('[Intro]');
    page.all('#gd-pv-lang [data-lang="fr"]')[0].click();
    await page.settle();
    expect(page.previews()[1]).toEqual({ texts: ['Intro fr'], lang: 'fr' });
    page.type(page.field('intro'), 'Intro 2');
    await page.settle();
    // L'anglais a bougé, pas le français montré : la même demande ne repart pas.
    expect(page.previews()).toHaveLength(2);
    page.all('#gd-pv-lang [data-lang="en"]')[0].click();
    await page.settle();
    expect(page.previews()[2]).toEqual({ texts: ['Intro 2'], lang: 'en' });
    page.type(page.field('intro'), 'Intro 3');
    expect(page.previews()).toHaveLength(3); // pas encore : 400 ms
    await page.settle();
    expect(page.previews()[3]).toEqual({ texts: ['Intro 3'], lang: 'en' });
  });

  it('un refus SITUÉ : la saisie reste, le point rouge sur l’onglet et la version, le message sous la ligne ; `stale` garde la saisie', async () => {
    const page = await guides({
      hash: `${JC}/tips`,
      saved: (body) =>
        body.draft.versions[0].tipSections[0].tips[0].en.includes('bad')
          ? {
              ok: false,
              log: ['REFUSÉ'],
              written: false,
              stale: false,
              refused: [
                { version: '2026-10', tab: 'tips', index: 0, reason: 'tag inconnu {B/NOPE}' },
              ],
            }
          : {
              ok: false,
              log: ['REFUSÉ'],
              written: false,
              stale: true,
              refused: [{ tab: 'guide', reason: 'le disque a changé' }],
            },
    });
    page.type(page.field('tips.0'), 'bad {B/NOPE}');
    await page.save();
    expect(page.val(page.field('tips.0'))).toBe('bad {B/NOPE}');
    expect(page.count()).toBe('1 onglet modifié1 refus');
    expect(page.dots()).toEqual([['tips', 'dot ko']]);
    expect(page.all('#gd-versions [data-ver="0"] .dot')[0].className).toBe('dot ko');
    expect(
      page
        .all('#gd-panel .gd-err')
        .map((e) => e.textContent)
        .filter(Boolean),
    ).toEqual(['tag inconnu {B/NOPE}']);
    // Y retoucher lève le refus.
    page.type(page.field('tips.0'), 'good');
    expect(page.dots()).toEqual([['tips', 'dot edit']]);
    // Le disque avait changé : la saisie reste, « Copier » la rend en JSON.
    await page.save();
    expect(page.states()).toBe(1);
    expect(page.val(page.field('tips.0'))).toBe('good');
    expect(page.count()).toBe('1 onglet modifié1 refus');
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    page.all('.stale-note [data-act="stale-copy"]')[0].click();
    await page.settle();
    const copied = JSON.parse(writeText.mock.calls[0][0]) as {
      draft: { versions: { tipSections: { tips: { en: string }[] }[] }[] };
    };
    expect(copied.draft.versions[0].tipSections[0].tips[0].en).toBe('good');
    // « Recharger » : le disque, la saisie abandonnée, l'avis parti.
    page.all('.stale-note [data-act="stale-reload"]')[0].click();
    await page.settle();
    expect(page.states()).toBe(2);
    expect(page.val(page.field('tips.0'))).toBe('Tip one {B/BT_BARRIER}');
    expect(page.count()).toBe('aucune modification');
    expect(page.all('.stale-note')).toEqual([]);
  });

  it('✕ d’une section : sans question si elle est vide, sur confirmation si elle est rédigée', async () => {
    const page = await guides({ hash: `${JC}/tips` });
    const cards = () => page.all('#gd-panel [data-act="del-section"]');
    const before = cards().length;
    page.all('#gd-panel [data-act="add-section"]')[0].click();
    await page.settle();
    cards()[before].click();
    await page.settle();
    expect(page.confirm).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(before);
    page.confirm.mockReturnValueOnce(false);
    cards()[0].click();
    await page.settle();
    expect(cards()).toHaveLength(before);
    cards()[0].click();
    await page.settle();
    expect(cards()).toHaveLength(before - 1);
    // « Annuler » de même.
    page.confirm.mockReturnValueOnce(false);
    page.el('gd-reset').click();
    await page.settle();
    expect(cards()).toHaveLength(before - 1);
  });

  it('une section titrée sans conseil part, et son refus se pose sur ELLE, une section vide au-dessus ou non', async () => {
    const page = await guides({
      hash: `${JC}/tips`,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ version: '2026-10', tab: 'tips', index: 1, reason: 'section vide' }],
      }),
    });
    const add = () => page.all('#gd-panel [data-act="add-section"]')[0].click();
    add();
    await page.settle();
    expect(page.count()).toBe('aucune modification');
    add();
    await page.settle();
    page.type(page.field('tips.2.title'), 'Phase 3');
    expect(page.count()).toBe('1 onglet modifié');
    await page.save();
    const sent = page.posted()[0].draft.versions[0].tipSections;
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ title: { en: 'Phase 3' }, tips: [] });
    const said = (card: string) =>
      page
        .all(`#gd-panel [data-card="${card}"] .gd-err`)
        .map((e) => e.textContent)
        .filter(Boolean);
    expect(said('tips-1')).toEqual([]);
    expect(said('tips-2')).toEqual(['section vide']);
  });

  it('« ＋ version » : refusé avec des changements en attente ; sinon la version posée, montrée, le Journal proposé', async () => {
    const page = await guides({ hash: JC });
    page.all('#gd-versions [data-act="add-version"]')[0].click();
    expect(page.el('gd-newkey')).not.toBeNull();
    // Le nom de la version choisie est proposé, et suit le choix.
    expect(page.el('gd-newname').value).toBe('');
    page.el('gd-newname').value = 'Legacy';
    page.el('gd-newkey').value = '2026-11';
    page.all('#gd-versions [data-act="create-version"]')[0].click();
    await page.settle();
    const posted = page.calls.filter((c) => c.path === '/api/guides/version');
    expect(posted).toEqual([
      {
        path: '/api/guides/version',
        body: {
          category: 'joint-challenge',
          slug: 'annihilator',
          newKey: '2026-11',
          fromKey: '2026-10',
          name: 'Legacy',
        },
      },
    ]);
    expect(
      page.all('#gd-versions [data-ver]').map((t) => t.textContent?.replace('récente', '')),
    ).toEqual(['2026-11', '2026-10', '2026-05']);
    expect(page.all('#gd-versions [aria-selected="true"]')[0].dataset.ver).toBe('0');
    expect(page.window.location.hash).toBe(`${JC}/2026-11`);
    const link = page.all('#gd-versions .gd-note a')[0];
    expect(link.getAttribute('href')).toBe(
      '#changelog?template=update&guide=Annihilator&mode=Joint+Challenge&month=November+2026&slug=annihilator',
    );
    // Rien en attente : le disque relu porte la version nouvelle.
    expect(page.count()).toBe('aucune modification');
    // Avec un changement en attente, le geste est refusé.
    page.all('#gd-tabs [data-sub="meta"]')[0].click();
    await page.settle();
    page.type(page.field('meta.title'), 'Renamed');
    page.all('#gd-versions [data-act="add-version"]')[0].click();
    page.el('gd-newkey').value = '2026-12';
    page.all('#gd-versions [data-act="create-version"]')[0].click();
    await page.settle();
    expect(page.calls.filter((c) => c.path === '/api/guides/version')).toHaveLength(1);
    expect(page.el('journal-last').textContent).toContain('« Enregistrer » d’abord');
  });

  it('quitter le guide ou l’onglet avec des changements : sur confirmation ; `dirty` les compte', async () => {
    const page = await guides({ hash: `${JC}/meta` });
    page.type(page.field('meta.title'), 'Renamed');
    page.el('gd-hidden'); // la case de la vue d'ensemble n'est pas celle du guide
    const hidden = page.all(
      '#gd-panel input[data-meta="hidden"]',
    )[0] as unknown as HTMLInputElement;
    hidden.checked = true;
    hidden.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.all('#gd-head [data-hidden]')[0].textContent).toBe('caché');
    page.confirm.mockReturnValueOnce(false);
    page.all('#gd-head [data-act="back"]')[0].click();
    await page.settle();
    expect(page.el('gd-guide').hidden).toBe(false);
    page.confirm.mockReturnValueOnce(false);
    page.all('#tabs [data-tab="comics"]')[0].click();
    expect(page.el('tab-guides').hidden).toBe(false);
    expect(page.confirm).toHaveBeenCalledTimes(2);
    // Le retour à la liste PERD la saisie, l'autre onglet la garde : deux questions.
    expect(page.confirm.mock.calls).toEqual([
      ['Abandonner 1 onglet modifié, pas encore enregistré sur joint-challenge/annihilator ?'],
      [
        '1 onglet modifié, pas encore enregistré sur joint-challenge/annihilator. Quitter l’onglet ? Les changements restent en attente tant que la page n’est pas rechargée.',
      ],
    ]);
    await page.save();
    expect(page.posted()[0].meta).toEqual({
      title: { en: 'Renamed' },
      description: { en: 'JC desc' },
      hidden: true,
      updating: false,
    });
    page.all('#gd-head [data-act="back"]')[0].click();
    await page.settle();
    expect(page.el('gd-overview').hidden).toBe(false);
    // « ← Guides » revient sur la catégorie du guide, pas sur la première.
    expect(page.window.location.hash).toBe('#guides/joint-challenge');
    expect(page.shown()).toEqual(['joint-challenge']);
    expect(page.stored()).toBe('joint-challenge');
    expect(page.confirm).toHaveBeenCalledTimes(2);
  });

  it('B66 — Méta : « En cours de mise à jour » sous « Caché », le badge de l’en-tête, la savebar, l’envoi', async () => {
    const page = await guides({ hash: `${JC}/meta` });
    const flags = page.all('#gd-panel [data-card="flags"] input[type="checkbox"]');
    expect(flags.map((b) => b.dataset.meta)).toEqual(['hidden', 'updating']);
    const box = flags[1] as unknown as HTMLInputElement;
    expect(box.closest('label')?.textContent?.trim()).toBe(
      'En cours de mise à jour — le guide reste listé, sa page porte un avertissement',
    );
    expect(page.all('#gd-head [data-updating]')[0].textContent).toBe('');
    box.checked = true;
    box.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.all('#gd-head [data-updating]')[0].textContent).toBe('en mise à jour');
    expect(page.all('#gd-head [data-hidden]')[0].textContent).toBe('');
    // Décochée : plus rien en attente.
    box.checked = false;
    box.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    expect(page.count()).toBe('aucune modification');
    box.checked = true;
    box.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    await page.save();
    expect(page.posted()[0].meta).toEqual({
      title: { en: 'Annihilator Joint Challenge Guide' },
      description: { en: 'JC desc' },
      hidden: false,
      updating: true,
    });
  });

  it('B66 — Versions : la case « Cachée » de la version MONTRÉE, son point, la savebar, le brouillon envoyé', async () => {
    const page = await guides({ hash: JC });
    const box = () =>
      page.all('#gd-versions input[data-vhidden]')[0] as unknown as HTMLInputElement;
    const tick = (on: boolean) => {
      box().checked = on;
      box().dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    };
    expect(box().closest('label')?.textContent?.trim()).toBe(
      'Cachée — hors du sélecteur du site, joignable par #version=2026-10',
    );
    expect(box().checked).toBe(false);
    tick(true);
    expect(page.count()).toBe('1 onglet modifié');
    const tab0 = () => page.all('#gd-versions [data-ver="0"]')[0];
    expect(tab0().textContent).toBe('2026-10récentecachée');
    expect(tab0().querySelector('.dot')?.className).toBe('dot edit');
    expect(box().checked).toBe(true); // redessinée, la case garde son état
    // Une autre version : SA case, décochée.
    page.all('#gd-versions [data-ver="1"]')[0].click();
    await page.settle();
    expect(box().closest('label')?.textContent).toContain('#version=2026-05');
    expect(box().checked).toBe(false);
    // Revenue sur la première, décochée : plus rien en attente.
    tab0().click();
    await page.settle();
    tick(false);
    expect(page.count()).toBe('aucune modification');
    expect(tab0().textContent).toBe('2026-10récente');
    tick(true);
    await page.save();
    expect(page.posted()[0].draft.versions.map((v) => v.hidden)).toEqual([true, undefined]);
  });

  it('B66 — vue d’ensemble : badge « en mise à jour », et « dont k cachée(s) » au compte des versions', async () => {
    const row = OVERVIEW.categories.find((c) => c.slug === 'joint-challenge')!.guides[0] as Record<
      string,
      unknown
    >;
    Object.assign(row, { updating: true, hiddenVersions: 1 });
    try {
      const page = await guides({ hash: '#guides/joint-challenge' });
      const ann = page.all('#gd-list .gd-row[data-slug="annihilator"]')[0];
      const cells = [...ann.querySelectorAll('td')].map((t) => t.textContent);
      expect(cells[3]).toBe('2 · 2026-10 dont 1 cachée');
      expect([...ann.querySelectorAll('.gd-state .badge')].map((b) => b.textContent)).toEqual([
        'en mise à jour',
      ]);
      row.hiddenVersions = 2;
      const again = await guides({ hash: '#guides/joint-challenge' });
      expect(
        [...again.all('#gd-list .gd-row[data-slug="annihilator"]')[0].querySelectorAll('td')][3]
          .textContent,
      ).toBe('2 · 2026-10 dont 2 cachées');
    } finally {
      delete row.updating;
      delete row.hiddenVersions;
    }
  });

  it("une venue par un chemin (`sections.go('guides/<cat>/<slug>')`, « ouvrir dans Guides » de l’Extraction), la page déjà chargée : ce guide, sa version, son sous-onglet", async () => {
    const page = await guides({ hash: '#guides/special-request' });
    expect(page.shown()).toEqual(['special-request']);
    // D'une autre section : l'onglet vient à l'écran sur le guide, pas sur la vue d'ensemble.
    page.all('#tabs [data-tab="comics"]')[0].click();
    expect(page.el('tab-guides').hidden).toBe(true);
    await page.go('guides/joint-challenge/annihilator');
    expect(page.el('tab-guides').hidden).toBe(false);
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.shownGuide()).toEqual([
      'Annihilator Joint Challenge Guide',
      '2026-10récente',
      'meta',
    ]);
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    // Déjà à l'écran, un autre guide ouvert : un chemin en change, sur le sous-onglet qu'il porte.
    await page.go('guides/special-request/amadeus/tips');
    expect(page.shownGuide()).toEqual(['Amadeus Special Request Guide', undefined, 'tips']);
    expect(page.window.location.hash).toBe('#guides/special-request/amadeus');
    // La version et le sous-onglet ; puis le même guide, une autre version : le sous-onglet reste.
    await page.go('guides/joint-challenge/annihilator/2026-05/team');
    expect(page.shownGuide()).toEqual(['Annihilator Joint Challenge Guide', '2026-05', 'team']);
    expect(page.window.location.hash).toBe(`${JC}/2026-05`);
    await page.go('guides/joint-challenge/annihilator/2026-10');
    expect(page.shownGuide()).toEqual([
      'Annihilator Joint Challenge Guide',
      '2026-10récente',
      'team',
    ]);
    // Un guide général, sur un onglet de sa forme.
    await page.go('guides/general-guides/shop-purchase-priorities/event');
    expect(page.all('#gd-head .gd-traits .mono')[0].textContent).toBe(
      'general-guides/shop-purchase-priorities',
    );
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('event');
    // Un guide que le serveur ne connaît pas : le journal le dit, le guide ouvert reste, l'adresse le redit.
    await page.go('guides/joint-challenge/ghost');
    expect(page.el('journal-last').textContent).toBe('Guide inconnu : joint-challenge/ghost');
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.window.location.hash).toBe('#guides/general-guides/shop-purchase-priorities');
    // Une catégorie seule : la vue d'ensemble, sur elle.
    await page.go('guides/joint-challenge');
    expect(page.el('gd-overview').hidden).toBe(false);
    expect(page.shown()).toEqual(['joint-challenge']);
    expect(page.window.location.hash).toBe('#guides/joint-challenge');
    // Sans guide ouvert, un guide inconnu laisse la vue d'ensemble, sur la catégorie demandée.
    await page.go('guides/special-request/ghost');
    expect(page.el('gd-overview').hidden).toBe(false);
    expect(page.shown()).toEqual(['special-request']);
    expect(page.window.location.hash).toBe('#guides/special-request');
    expect(page.confirm).not.toHaveBeenCalled();
  });

  it('un guide inconnu demandé AU CHARGEMENT (`#guides/boss/nexistepas`) : le journal le dit, la vue d’ensemble s’ouvre, plus rien n’est attendu', async () => {
    const page = await guides({ hash: '#guides/boss/nexistepas' });
    expect(page.states()).toBe(1);
    expect(page.journal).toContain('Guide inconnu : boss/nexistepas');
    // La section n'est pas blanche : la vue d'ensemble, sur la première
    // catégorie (le faux n'a pas de `boss`), et l'adresse ne redit plus le guide.
    expect(page.el('gd-overview').hidden).toBe(false);
    expect(page.el('gd-guide').hidden).toBe(true);
    expect(page.shown()).toEqual(['general-guides']);
    expect(page.window.location.hash).toBe('#guides/general-guides');
    // Un retour sur l'onglet n'attend plus « le guide du hash » : la vue d'ensemble, relue.
    page.all('#tabs [data-tab="comics"]')[0].click();
    const overviews = () => page.calls.filter((c) => c.path === '/api/guides').length;
    const before = overviews();
    await page.come();
    expect(overviews()).toBe(before + 1);
    expect(page.shown()).toEqual(['general-guides']);
    // Et un chemin ouvre son guide.
    await page.go('guides/joint-challenge/annihilator');
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.shownGuide()).toEqual([
      'Annihilator Joint Challenge Guide',
      '2026-10récente',
      'meta',
    ]);
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    expect(page.confirm).not.toHaveBeenCalled();

    // La catégorie existe, pas le guide : la vue d'ensemble sur elle, pas sur la dernière montrée.
    const known = await guides({
      hash: '#guides/special-request/ghost',
      lastCat: 'joint-challenge',
    });
    expect(known.journal).toContain('Guide inconnu : special-request/ghost');
    expect(known.shown()).toEqual(['special-request']);
    expect(known.window.location.hash).toBe('#guides/special-request');
    // Un sous-onglet demandé avec ce guide ne traîne pas jusqu'au suivant.
    const sub = await guides({ hash: '#guides/special-request/ghost/tips' });
    await sub.go('guides/special-request/amadeus');
    expect(sub.shownGuide()).toEqual(['Amadeus Special Request Guide', undefined, 'meta']);

    // Un autre refus que « guide inconnu » (ici un général au contenu en code) garde sa cause au journal.
    const code = await guides({ hash: '#guides/general-guides/beginner-faq' });
    expect(code.journal.filter((l) => l.startsWith('Guide'))).toEqual([
      expect.stringContaining('Guide illisible : Error: /api/guides/general?slug=beginner-faq'),
    ]);
    expect(code.journal.join('\n')).toContain('guide général non éditable');
    expect(code.el('gd-overview').hidden).toBe(false);
    expect(code.shown()).toEqual(['general-guides']);
  });

  it('une venue par un chemin sur un guide qui porte des changements : il ne se quitte que sur confirmation, le hash n’emporte rien', async () => {
    const page = await guides({ hash: `${JC}/meta` });
    page.type(page.field('meta.title'), 'Renamed');
    expect(page.count()).toBe('1 onglet modifié');
    // Un autre guide, refusé : le guide reste, sa saisie avec, l'adresse le redit, rien n'est relu.
    page.confirm.mockReturnValueOnce(false);
    await page.go('guides/special-request/amadeus');
    expect(page.confirm).toHaveBeenCalledTimes(1);
    expect(page.confirm.mock.calls[0]).toEqual([
      'Abandonner 1 onglet modifié, pas encore enregistré sur joint-challenge/annihilator ?',
    ]);
    expect(page.field('meta.title').value).toBe('Renamed');
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    expect(page.states()).toBe(1);
    // Une catégorie seule, refusée : pareil.
    page.confirm.mockReturnValueOnce(false);
    await page.go('guides/special-request');
    expect(page.confirm).toHaveBeenCalledTimes(2);
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.window.location.hash).toBe(`${JC}/2026-10`);
    // Le MÊME guide, une autre version, un autre sous-onglet : montrés sur la saisie, sans question ni relecture.
    await page.go('guides/joint-challenge/annihilator/2026-05/tips');
    expect(page.confirm).toHaveBeenCalledTimes(2);
    expect(page.shownGuide()).toEqual(['Renamed', '2026-05', 'tips']);
    expect(page.window.location.hash).toBe(`${JC}/2026-05`);
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.states()).toBe(1);
    // D'une autre section (l'onglet quitté sur confirmation, les changements en attente) : la même garde.
    page.all('#tabs [data-tab="comics"]')[0].click();
    expect(page.confirm).toHaveBeenCalledTimes(3);
    expect(page.el('tab-guides').hidden).toBe(true);
    page.confirm.mockReturnValueOnce(false);
    await page.go('guides/special-request/amadeus');
    expect(page.confirm).toHaveBeenCalledTimes(4);
    expect(page.el('tab-guides').hidden).toBe(false);
    expect(page.shownGuide()).toEqual(['Renamed', '2026-05', 'tips']);
    expect(page.window.location.hash).toBe(`${JC}/2026-05`);
    expect(page.states()).toBe(1);
    // Confirmé : l'autre guide s'ouvre, relu du disque.
    await page.go('guides/special-request/amadeus');
    expect(page.confirm).toHaveBeenCalledTimes(5);
    expect(page.shownGuide()).toEqual(['Amadeus Special Request Guide', undefined, 'meta']);
    expect(page.count()).toBe('aucune modification');
    expect(page.states()).toBe(2);
  });
  // ---------------------------------------------------------- les guides généraux
  const PL = '#guides/general-guides/premium-limited';

  it('un guide général dans la vue d’ensemble : un bouton pour les trois à fragment éditable, « contenu en code » pour les autres ; ouvert, les quatre onglets de sa forme, pas de versions, l’adresse', async () => {
    const page = await guides();
    await page.come();
    const cat = page.all('#gd-list .gd-cat[data-cat="general-guides"]')[0];
    expect(cat.querySelector('.card-head .badge.warn')).toBeNull();
    expect(
      page
        .all('#gd-list .gd-cat[data-cat="general-guides"] .gd-row')
        .map((r) => [
          r.dataset.slug,
          Boolean(r.querySelector('.gd-open')),
          r.classList.contains('dim'),
        ]),
    ).toEqual([
      ['beginner-faq', false, true],
      ['free-heroes-start-banner', true, false],
      ['premium-limited', true, false],
      ['shop-purchase-priorities', true, false],
    ]);
    await page.open('general-guides', 'premium-limited');
    expect(page.calls.map((c) => c.path)).toContain('/api/guides/general?slug=premium-limited');
    expect(page.states()).toBe(0);
    expect(page.el('gd-guide').hidden).toBe(false);
    expect(page.all('#gd-head strong')[0].textContent).toBe('Premium & Limited Guide');
    expect(page.all('#gd-head .gd-traits')[0].textContent).toContain(
      'general-guides/premium-limited',
    );
    expect(page.subs()).toEqual([
      'premium-reviews',
      'premium-priorities',
      'limited-reviews',
      'limited-priorities',
    ]);
    expect(page.all('#gd-tabs [role="tab"]').map((t) => t.textContent)).toEqual([
      'Premium · Reviews',
      'Premium · Priorités',
      'Limited · Reviews',
      'Limited · Priorités',
    ]);
    expect(page.el('gd-versions').hidden).toBe(true);
    expect(page.window.location.hash).toBe(PL);
    expect(page.count()).toBe('aucune modification');
    // Reviews : UNE carte, le compteur et les manquants, une ligne par perso du roster — aucune review dépliée.
    expect(page.all('#gd-panel [data-block]').map((b) => b.dataset.block)).toEqual([
      'premium-reviews',
    ]);
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('1 / 2 reviews');
    expect(page.all('#gd-panel .card-head .badge.warn')[0].textContent).toBe('1 manquante');
    expect(page.all('#gd-panel .gd-missing')[0].textContent).toBe('Sans review : Alice');
    expect(
      page
        .all('#gd-panel .gd-rrow')
        .map((r) => [
          r.dataset.name,
          r.dataset.entry ?? null,
          r.querySelector('.gd-rmark')?.textContent,
          r.querySelector('.gd-rsum')?.textContent,
        ]),
    ).toEqual([
      ['Aer', 'reviews.premium.0', '★', 'PvE 4 to 5 · PvP — · impact –/– · –/– · 4/3 · –/–'],
      ['Alice', null, '☆', '— pas de review'],
    ]);
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
    expect(page.previews()).toEqual([]);
    // La ligne cliquée déplie sa review : le perso en tête, le texte, l'aperçu ; recliquer la replie.
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(page.all('#gd-panel .gd-entry .card-head .gd-hero .ht-n')[0].textContent).toBe('Aer');
    expect(page.val(page.field('reviews.premium.0.review'))).toBe('Fast {B/BT_BARRIER}');
    expect(page.previews()[0].texts).toEqual(['Fast {B/BT_BARRIER}']);
    expect(page.count()).toBe('aucune modification');
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
  });

  it('les cibles en étoiles 3-6 + « Any » + note, l’impact en étoiles : ce qui part est la chaîne du site ; une ligne ☆ cliquée crée la review de ce perso', async () => {
    const page = await guides({ hash: `${PL}/premium-reviews` });
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    const stars = (key: string) =>
      page
        .all(`#gd-panel [data-act="gen-target-star"][data-key="${key}"]`)
        .map((b) => `${b.getAttribute('aria-pressed') === 'true' ? '★' : '☆'}${b.dataset.value}`)
        .join(' ');
    const out = (key: string) =>
      page.all(`#gd-panel [data-tnote="${key}"]`)[0].parentElement?.querySelector('[data-tout]')
        ?.textContent;
    const pve = 'reviews.premium.0.recommendedPve';
    const pvp = 'reviews.premium.0.recommendedPvp';
    expect(stars(pve)).toBe('☆3 ★4 ★5 ☆6');
    expect(out(pve)).toBe('4 to 5');
    expect(stars(pvp)).toBe('☆3 ☆4 ☆5 ☆6');
    expect(out(pvp)).toBe('—');
    // Une borne cliquée se retire (4-5 → 5) ; un clic au-delà étend (5 → 5 to 6).
    page
      .all(`#gd-panel [data-act="gen-target-star"][data-key="${pve}"][data-value="4"]`)[0]
      .click();
    await page.settle();
    expect(stars(pve)).toBe('☆3 ☆4 ★5 ☆6');
    page
      .all(`#gd-panel [data-act="gen-target-star"][data-key="${pve}"][data-value="6"]`)[0]
      .click();
    await page.settle();
    expect(out(pve)).toBe('5 to 6');
    // La note s'ajoute à la chaîne ; « Any » la remplace (et garde la note).
    page.type(page.all(`#gd-panel [data-tnote="${pve}"]`)[0] as unknown as HTMLInputElement, 'dps');
    expect(out(pve)).toBe('5 to 6 dps');
    page.all(`#gd-panel [data-act="gen-target-any"][data-key="${pvp}"]`)[0].click();
    await page.settle();
    expect(out(pvp)).toBe('Any');
    expect(
      page
        .all(`#gd-panel [data-act="gen-target-any"][data-key="${pvp}"]`)[0]
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.dots()).toEqual([['premium-reviews', 'dot edit']]);
    // L'impact : 5★ PvE vaut 4 — quatre étoiles allumées ; un clic sur 2 note 2, un clic sur la note la vide.
    const cell = (key: string) =>
      page
        .all(`#gd-panel [data-act="gen-impact"][data-key="${key}"]`)
        .map((b) => b.textContent)
        .join('');
    expect(cell('reviews.premium.0.impact.5.pve')).toBe('★★★★☆');
    expect(cell('reviews.premium.0.impact.3.pvp')).toBe('☆☆☆☆☆');
    page
      .all(
        '#gd-panel [data-act="gen-impact"][data-key="reviews.premium.0.impact.3.pvp"][data-value="2"]',
      )[0]
      .click();
    await page.settle();
    expect(cell('reviews.premium.0.impact.3.pvp')).toBe('★★☆☆☆');
    page
      .all(
        '#gd-panel [data-act="gen-impact"][data-key="reviews.premium.0.impact.5.pve"][data-value="4"]',
      )[0]
      .click();
    await page.settle();
    expect(cell('reviews.premium.0.impact.5.pve')).toBe('☆☆☆☆☆');
    // Alice (☆) cliquée : son entrée naît, dépliée, la précédente repliée ; le compteur ne la compte pas sans anglais.
    page.all('#gd-panel .gd-rrow[data-name="Alice"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-entry').map((e) => e.dataset.entry)).toEqual([
      'reviews.premium.1',
    ]);
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('1 / 2 reviews');
    page.type(page.field('reviews.premium.1.review'), 'Solid');
    await page.save();
    const data = page.postedGeneral()[0].data as {
      reviews: { premium: Record<string, unknown>[] };
    };
    expect(data.reviews.premium[0]).toMatchObject({
      recommendedPve: '5 to 6 dps',
      recommendedPvp: 'Any',
      impact: { ...impact(), '3': { pve: '', pvp: '2' }, '5': { pve: '', pvp: '3' } },
    });
    expect(data.reviews.premium[1]).toEqual({
      name: 'Alice',
      review: { en: 'Solid' },
      recommendedPve: '',
      recommendedPvp: '',
      impact: impact(),
    });
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('2 / 2 reviews');
  });

  it('Free Heroes › Custom Banner : le badge de la liste, le pool à trier (3★ qui sonnent, 2★ repliés), « Écarter » et « → groupe… »', async () => {
    const list = await guides();
    await list.come();
    expect(
      list.all('#gd-list .gd-row[data-slug="free-heroes-start-banner"] .badge.warn')[0]
        ?.textContent,
    ).toBe('1 héros 3★ du pool Custom non traité');

    const page = await guides({ hash: '#guides/general-guides/free-heroes-start-banner/custom' });
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('custom');
    const pool = () => page.all('#gd-panel .gd-pool-card')[0];
    const names = (root: Element | undefined) =>
      [...(root?.querySelectorAll('.gd-pool-hero .ht-n') ?? [])].map((n) => n.textContent);
    // Aer est recommandé : Alice seule sonne ; Mene (2★) est replié, sans alerte.
    expect(pool().querySelector('.card-head .badge.warn')?.textContent).toMatch(/^1 3★ non traité/);
    expect(names(pool().querySelector('.gd-pool') ?? undefined)).toEqual(['Alice']);
    expect(pool().querySelector('details.gd-pool-quiet')?.textContent).toMatch(/1 héros sous 3★/);
    expect(page.count()).toBe('aucune modification');

    // « Écarter » : Alice passe dans « Vus, pas recommandés », l'alerte s'éteint.
    page.all('#gd-panel [data-act="gen-pool-skip"][data-name="Alice"]')[0].click();
    await page.settle();
    expect(pool().querySelector('.card-head .badge.ok')?.textContent).toBe('3★ : tout est trié');
    expect(
      [...page.all('#gd-panel [data-block="custom-not-recommended"] .gd-hero .ht-n')].map(
        (n) => n.textContent,
      ),
    ).toEqual(['Alice']);
    expect(page.count()).toBe('1 onglet modifié');

    // Retirée des écartés, puis rangée dans le groupe 1 par « → groupe… ».
    page.all('#gd-panel [data-act="gen-del-hero"][data-name="Alice"]')[0].click();
    await page.settle();
    expect(names(pool().querySelector('.gd-pool') ?? undefined)).toEqual(['Alice']);
    page.all('#gd-panel [data-act="gen-pool-to"][data-name="Alice"]')[0].click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.all('#hp-results .hp-tile').map((t) => t.dataset.id)).toEqual(['1', 'new']);
    page.all('#hp-results .hp-tile[data-id="1"]')[0].click();
    await page.settle();
    expect(
      [...page.all('#gd-panel [data-entry="custom.picks.0"] .gd-hero .ht-n')].map(
        (n) => n.textContent,
      ),
    ).toEqual(['Aer', 'Alice']);
    expect(pool().querySelector('.card-head .badge.ok')).not.toBeNull();
  });

  it('Premium & Limited sur Limited › Reviews par le hash : « ＋ review » ouvre le picker sur les persos du roster sans review, le perso choisi ouvre sa review ; « ＋ pas encore sorti » ; « Traduire » ; « Enregistrer » envoie tout à sa route', async () => {
    const page = await guides({ hash: `${PL}/limited-reviews` });
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('limited-reviews');
    expect(page.window.location.hash).toBe(PL);
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('0 / 1 reviews');
    page.all('#gd-panel [data-act="gen-add-review"][data-key="reviews.limited"]')[0].click();
    expect(page.el('hp-modal').hidden).toBe(false);
    // Le roster du bucket seulement : Alice, pas Aer.
    expect(page.all('#hp-results .hp-tile').map((t) => t.dataset.id)).toEqual(['2000002']);
    page.all('#hp-results .hp-tile[data-id="2000002"]')[0].click();
    await page.settle();
    expect(page.el('hp-modal').hidden).toBe(true);
    const card = page.all('#gd-panel .gd-entry[data-entry="reviews.limited.0"]')[0];
    expect(card.querySelector('.card-head .gd-hero .ht-n')?.textContent).toBe('Alice');
    expect(page.all('#gd-panel .gd-rrow[data-name="Alice"]')[0].getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.dots()).toEqual([['limited-reviews', 'dot edit']]);
    page.type(page.field('reviews.limited.0.review'), 'Great {B/BT_BARRIER}');
    await page.settle();
    // Plus personne à proposer : le picker le dit.
    page.all('#gd-panel [data-act="gen-add-review"][data-key="reviews.limited"]')[0].click();
    expect(page.all('#hp-results .hp-tile')).toHaveLength(0);
    expect(page.el('hp-none').hidden).toBe(false);
    expect(page.el('hp-none').textContent).toBe('Tous les persos du roster ont leur review.');
    page.el('hp-close').click();
    // Un perso pas encore sorti : une entrée au nom libre, dépliée, hors roster.
    page.all('#gd-panel [data-act="gen-add-unreleased"][data-key="reviews.limited"]')[0].click();
    await page.settle();
    const free = page.all(
      '#gd-panel .gd-entry[data-entry="reviews.limited.1"] input[data-gen="reviews.limited.1.name"]',
    )[0] as unknown as HTMLInputElement;
    expect(free).toBeDefined();
    page.type(free, 'Future Hero');
    // Sa ligne, après le séparateur, « (sans nom) » tant qu'un redessin n'a pas lu le nom (la saisie ne redessine pas).
    expect(page.all('#gd-panel .gd-roster-sep')).toHaveLength(1);
    expect(
      page
        .all('#gd-panel .gd-rrow')
        .map((r) => [
          r.querySelector('.gd-rname')?.textContent,
          r.querySelector('.badge')?.textContent ?? null,
        ]),
    ).toEqual([
      ['Alice', null],
      ['(sans nom)', 'pas encore sorti'],
    ]);
    page.all('#gd-panel [data-act="gen-del"][data-key="reviews.limited"][data-i="1"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-rrow').map((r) => r.dataset.name)).toEqual(['Alice']);
    page.all('#gd-panel [data-act="gen-add-unreleased"][data-key="reviews.limited"]')[0].click();
    await page.settle();
    page.all('#gd-panel [data-act="gen-del"][data-key="reviews.limited"][data-i="1"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
    page.all('#gd-panel [data-act="translate"]')[0].click();
    await page.settle();
    const sent = page.calls.filter((c) => c.path === '/api/translate');
    expect(sent).toHaveLength(1);
    expect((sent[0].body as { texts: string[] }).texts).toEqual(['Great {B/BT_BARRIER}']);
    page.all('#gd-panel .gd-rrow[data-name="Alice"]')[0].click();
    await page.settle();
    expect(page.val(page.field('reviews.limited.0.review', 'jp'))).toBe('jp Great {B/BT_BARRIER}');
    await page.save();
    const posted = page.postedGeneral()[0];
    expect(posted.slug).toBe('premium-limited');
    expect(posted.was).toEqual(general()['premium-limited']);
    const data = posted.data as { reviews: { limited: Record<string, unknown>[] } };
    expect(data.reviews.limited).toEqual([
      {
        name: 'Alice',
        review: {
          en: 'Great {B/BT_BARRIER}',
          fr: 'fr Great {B/BT_BARRIER}',
          es: 'es Great {B/BT_BARRIER}',
          jp: 'jp Great {B/BT_BARRIER}',
          kr: 'kr Great {B/BT_BARRIER}',
          zh: 'zh Great {B/BT_BARRIER}',
        },
        recommendedPve: '',
        recommendedPvp: '',
        impact: impact(),
      },
    ]);
    // Relu du disque après l'écriture : plus rien en attente, la review repliée.
    expect(page.generalStates()).toBe(2);
    expect(page.count()).toBe('aucune modification');
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('1 / 1 reviews');
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
  });

  it('les paliers de priorité : une rangée de vignettes par palier, le palier parmi les crans pleins du perso, ↓ puis ✕ ; le glisser-déposer, aussi d’un palier à l’autre ; « ＋ » en multi remplace le palier', async () => {
    const page = await guides({ hash: `${PL}/premium-priorities` });
    expect(page.all('#gd-panel [data-block]').map((b) => b.dataset.block)).toEqual([
      'premium-first',
      'premium-second',
      'premium-third',
      'premium-transcend',
    ]);
    const rows = (tier = 'first') =>
      page
        .all(`#gd-panel [data-block="premium-${tier}"] .gd-pick`)
        .map((r) => r.querySelector('.gd-hero .ht-n')?.textContent);
    const tile = (tier: string, i: number) =>
      page.all(`#gd-panel [data-block="premium-${tier}"] .gd-pick[data-i="${i}"]`)[0];
    const drag = (from: HTMLElement, to: HTMLElement) => {
      from.dispatchEvent(new page.window.Event('dragstart', { bubbles: true }) as unknown as Event);
      expect(from.classList.contains('dragging')).toBe(true);
      to.dispatchEvent(
        new page.window.Event('dragover', { bubbles: true, cancelable: true }) as unknown as Event,
      );
      to.dispatchEvent(
        new page.window.Event('drop', { bubbles: true, cancelable: true }) as unknown as Event,
      );
    };
    expect(rows()).toEqual(['Aer', 'Alice']);
    expect(tile('first', 0).getAttribute('draggable')).toBe('true');
    expect(tile('first', 0).querySelector('.gd-pick-n')?.textContent).toBe('1');
    expect(page.all('#gd-panel [data-block="premium-first"] .badge')[0].textContent).toBe('2');
    const stars = page.all(
      '#gd-panel [data-gen="priorities.premium.first.0.stars"] option',
    ) as unknown as HTMLOptionElement[];
    expect(stars.map((o) => [o.value, o.textContent, o.selected])).toEqual([
      ['3', '3★', true],
      ['4', '4★', false],
      ['6', '5★', false],
      ['9', '6★', false],
    ]);
    // ↓ au clavier, puis ↑.
    page
      .all('#gd-panel [data-act="gen-down"][data-key="priorities.premium.first"][data-i="0"]')[0]
      .click();
    await page.settle();
    expect(rows()).toEqual(['Alice', 'Aer']);
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.dots()).toEqual([['premium-priorities', 'dot edit']]);
    page
      .all('#gd-panel [data-act="gen-up"][data-key="priorities.premium.first"][data-i="1"]')[0]
      .click();
    await page.settle();
    expect(rows()).toEqual(['Aer', 'Alice']);
    expect(page.count()).toBe('aucune modification');
    // Glisser Alice sur Aer (sans coordonnées : avant lui).
    drag(tile('first', 1), tile('first', 0));
    await page.settle();
    expect(rows()).toEqual(['Alice', 'Aer']);
    expect(
      page.all('#gd-panel .dragging, #gd-panel .drop-before, #gd-panel .drop-end'),
    ).toHaveLength(0);
    // Glisser Aer sur un AUTRE palier (sa rangée, vide) : il la rejoint, son palier suit.
    drag(
      tile('first', 1),
      page.all('#gd-panel .gd-tiles[data-key="priorities.premium.second"]')[0],
    );
    await page.settle();
    expect(rows()).toEqual(['Alice']);
    expect(rows('second')).toEqual(['Aer']);
    expect(page.all('#gd-panel [data-block="premium-second"] .badge')[0].textContent).toBe('1');
    // « ＋ » du 3e choix : le picker en multi, rien de coché ; Aer puis Alice cochés, « Valider » pose les deux, dans l'ordre des clics.
    page
      .all('#gd-panel [data-act="gen-pick-tiles"][data-key="priorities.premium.third"]')[0]
      .click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-foot').hidden).toBe(false);
    expect(page.all('#hp-results .hp-tile[aria-pressed="true"]')).toHaveLength(0);
    page.all('#hp-results .hp-tile[data-id="2000002"]')[0].click();
    page.all('#hp-results .hp-tile[data-id="2000055"]')[0].click();
    page.all('[data-hp="ok"]')[0].click();
    await page.settle();
    expect(rows('third')).toEqual(['Alice', 'Aer']);
    // Rouvert : les deux cochés ; Alice décochée, « Valider » la retire — Aer garde son palier.
    const sel = page.all(
      '#gd-panel [data-gen="priorities.premium.third.1.stars"]',
    )[0] as unknown as HTMLSelectElement;
    sel.value = '6';
    sel.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    await page.settle();
    page
      .all('#gd-panel [data-act="gen-pick-tiles"][data-key="priorities.premium.third"]')[0]
      .click();
    expect(page.all('#hp-results .hp-tile[aria-pressed="true"]').map((t) => t.dataset.id)).toEqual([
      '2000055',
      '2000002',
    ]);
    page.all('#hp-results .hp-tile[data-id="2000002"]')[0].click();
    page.all('[data-hp="ok"]')[0].click();
    await page.settle();
    expect(rows('third')).toEqual(['Aer']);
    // ✕ sur Alice au 1er choix.
    page
      .all('#gd-panel [data-act="gen-del"][data-key="priorities.premium.first"][data-i="0"]')[0]
      .click();
    await page.settle();
    expect(rows()).toEqual([]);
    await page.save();
    const data = page.postedGeneral()[0].data as {
      priorities: { premium: Record<string, unknown[]> };
    };
    expect(data.priorities.premium).toEqual({
      first: [],
      second: [{ name: 'Aer', stars: 3 }],
      third: [{ name: 'Aer', stars: 6 }],
      transcend: [],
    });
  });

  it('un refus situé à sa clé : la saisie reste, la ligne et le champ cerclés, le point rouge sur l’onglet ; `stale` garde la saisie', async () => {
    const page = await guides({
      hash: `${PL}/premium-reviews`,
      savedGeneral: (body) =>
        JSON.stringify(body.data).includes('bad')
          ? {
              ok: false,
              log: ['REFUSÉ'],
              written: false,
              stale: false,
              refused: [
                {
                  tab: 'premium-reviews',
                  key: 'reviews.premium.0.review',
                  reason: 'tag inconnu {B/NOPE}',
                },
              ],
            }
          : {
              ok: false,
              log: ['REFUSÉ'],
              written: false,
              stale: true,
              refused: [{ tab: 'guide', reason: 'le disque a changé' }],
            },
    });
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    page.type(page.field('reviews.premium.0.review'), 'bad {B/NOPE}');
    await page.save();
    expect(page.val(page.field('reviews.premium.0.review'))).toBe('bad {B/NOPE}');
    expect(page.count()).toBe('1 onglet modifié1 refus');
    expect(page.dots()).toEqual([['premium-reviews', 'dot ko']]);
    expect(page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].classList.contains('ko')).toBe(true);
    expect(
      page
        .all('#gd-panel .gd-text[data-text="reviews.premium.0.review"]')[0]
        .classList.contains('ko'),
    ).toBe(true);
    expect(
      page
        .all('#gd-panel .gd-err')
        .map((e) => e.textContent)
        .filter(Boolean),
    ).toEqual(['tag inconnu {B/NOPE}']);
    page.type(page.field('reviews.premium.0.review'), 'good');
    expect(page.dots()).toEqual([['premium-reviews', 'dot edit']]);
    await page.save();
    expect(page.generalStates()).toBe(1);
    expect(page.val(page.field('reviews.premium.0.review'))).toBe('good');
    page.all('.stale-note [data-act="stale-reload"]')[0].click();
    await page.settle();
    expect(page.generalStates()).toBe(2);
    expect(page.all('.stale-note')).toEqual([]);
    // Relu : la review est repliée, le disque fait foi.
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(0);
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    expect(page.val(page.field('reviews.premium.0.review'))).toBe('Fast {B/BT_BARRIER}');
  });

  const CF = '#guides/general-guides/core-fusion';

  it('Core Fusion › Priorités par le hash : trois paliers en vignettes, le palier et la relation `op` par vignette (« — » = `null`), le glisser-déposer d’un palier à l’autre emporte les deux', async () => {
    const page = await guides({ hash: `${CF}/priorities` });
    expect(page.calls.map((c) => c.path)).toContain('/api/guides/general?slug=core-fusion');
    expect(page.subs()).toEqual(['reviews', 'priorities']);
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('priorities');
    expect(page.window.location.hash).toBe(CF);
    expect(page.all('#gd-panel [data-block]').map((b) => b.dataset.block)).toEqual([
      'first',
      'second',
      'third',
    ]);
    const rows = (tier = 'first') =>
      page
        .all(`#gd-panel [data-block="${tier}"] .gd-pick`)
        .map((r) => r.querySelector('.gd-hero .ht-n')?.textContent);
    const tile = (tier: string, i: number) =>
      page.all(`#gd-panel [data-block="${tier}"] .gd-pick[data-i="${i}"]`)[0];
    const op = (key: string) =>
      page.all(`#gd-panel [data-gen="${key}"]`)[0] as unknown as HTMLSelectElement;
    // L'attribut `selected` du markup, pas la propriété : happy-dom ne rend pas « choisie » une option de valeur vide.
    const opts = (key: string) =>
      (page.all(`#gd-panel [data-gen="${key}"] option`) as unknown as HTMLOptionElement[]).map(
        (o) => [o.value, o.textContent, o.hasAttribute('selected')],
      );
    const pick = async (key: string, value: string) => {
      op(key).value = value;
      op(key).dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
      await page.settle();
    };
    expect(rows()).toEqual(['Aer', 'Alice']);
    // Chaque vignette : son palier parmi les crans pleins, puis sa relation avec la suivante.
    expect(
      page
        .all('#gd-panel [data-block="first"] .gd-pick[data-i="0"] select')
        .map((x) => x.dataset.gen),
    ).toEqual(['priorities.first.0.stars', 'priorities.first.0.op']);
    expect(opts('priorities.first.0.op')).toEqual([
      ['>', '>', true],
      ['>=', '≥', false],
      ['', '—', false],
    ]);
    // `null` sur le disque : l'option vide est la choisie.
    expect(opts('priorities.first.1.op').map((o) => o[2])).toEqual([false, false, true]);
    expect(page.count()).toBe('aucune modification');
    // « ≥ » puis retour à « — » : la valeur vide redevient `null`, plus rien en attente.
    await pick('priorities.first.1.op', '>=');
    expect(page.count()).toBe('1 onglet modifié');
    expect(page.dots()).toEqual([['priorities', 'dot edit']]);
    await pick('priorities.first.1.op', '');
    expect(page.count()).toBe('aucune modification');
    await pick('priorities.first.1.op', '>=');
    await pick('priorities.first.0.op', '');
    // Glisser Aer sur le 2e palier (sa rangée, vide) : il la rejoint, palier et relation avec lui.
    const from = tile('first', 0);
    const to = page.all('#gd-panel .gd-tiles[data-key="priorities.second"]')[0];
    from.dispatchEvent(new page.window.Event('dragstart', { bubbles: true }) as unknown as Event);
    for (const type of ['dragover', 'drop'])
      to.dispatchEvent(
        new page.window.Event(type, { bubbles: true, cancelable: true }) as unknown as Event,
      );
    await page.settle();
    expect(rows()).toEqual(['Alice']);
    expect(rows('second')).toEqual(['Aer']);
    // « ＋ » du 3e palier : une vignette neuve naît sans relation, à son premier cran plein.
    page.all('#gd-panel [data-act="gen-pick-tiles"][data-key="priorities.third"]')[0].click();
    page.all('#hp-results .hp-tile[data-id="2000002"]')[0].click();
    page.all('[data-hp="ok"]')[0].click();
    await page.settle();
    expect(rows('third')).toEqual(['Alice']);
    expect(opts('priorities.third.0.op').map((o) => o[2])).toEqual([false, false, true]);
    await page.save();
    const posted = page.postedGeneral()[0];
    expect(posted.slug).toBe('core-fusion');
    expect(posted.was).toEqual(general()['core-fusion']);
    expect((posted.data as { priorities: unknown }).priorities).toEqual({
      first: [{ name: 'Alice', stars: 4, op: '>=' }],
      second: [{ name: 'Aer', stars: 3, op: null }],
      third: [{ name: 'Alice', stars: 3, op: null }],
    });
    // Les reviews partent telles que le disque les porte : rien n'y a été touché.
    expect((posted.data as { reviews: unknown }).reviews).toEqual(general()['core-fusion'].reviews);
  });

  it('Core Fusion › Reviews : la liste compacte sur les fusions du jeu, sans « pas encore sorti » ; les niveaux cochables de la table du jeu ; `changes` replié en six textes, un texte vidé absent de ce qui part', async () => {
    const page = await guides({ hash: CF });
    expect(page.all('#gd-tabs [aria-selected="true"]')[0].dataset.sub).toBe('reviews');
    expect(page.all('#gd-panel [data-block]').map((b) => b.dataset.block)).toEqual(['reviews']);
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('1 / 2 reviews');
    expect(page.all('#gd-panel .gd-missing')[0].textContent).toBe('Sans review : Alice');
    expect(page.all('#gd-panel [data-act="gen-add-review"]')).toHaveLength(1);
    expect(page.all('#gd-panel [data-act="gen-add-unreleased"]')).toHaveLength(0);
    expect(
      page
        .all('#gd-panel .gd-rrow')
        .map((r) => [
          r.dataset.name,
          r.dataset.entry ?? null,
          r.querySelector('.gd-rmark')?.textContent,
          r.querySelector('.gd-rsum')?.textContent,
        ]),
    ).toEqual([
      ['Aer', 'reviews.0', '★', 'Lv 3, 5 · 2 / 6 changements'],
      ['Alice', null, '☆', '— pas de review'],
    ]);
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    expect(page.val(page.field('reviews.0.review'))).toBe('Rework {B/BT_BARRIER}');
    // Les niveaux : ceux de la table du jeu, 3 et 5 cochés ; 4 coché, 3 décoché.
    const levels = () =>
      page
        .all('#gd-panel [data-act="gen-level"][data-key="reviews.0.recommendedLevels"]')
        .map((b) => `${b.dataset.value}${b.getAttribute('aria-pressed') === 'true' ? '✓' : ''}`)
        .join(' ');
    const level = async (lv: number) => {
      page
        .all(
          `#gd-panel [data-act="gen-level"][data-key="reviews.0.recommendedLevels"][data-value="${lv}"]`,
        )[0]
        .click();
      await page.settle();
    };
    expect(levels()).toBe('1 2 3✓ 4 5✓');
    await level(4);
    await level(3);
    expect(levels()).toBe('1 2 3 4✓ 5✓');
    expect(page.count()).toBe('1 onglet modifié');
    // « Ce qui change à la fusion » : replié, son compte ; ses six textes dedans, dans l'ordre du fichier.
    const group = () =>
      page.all(
        '#gd-panel details.gd-group[data-group="reviews.0.changes"]',
      )[0] as unknown as HTMLDetailsElement;
    expect(group().open).toBe(false);
    expect(group().querySelector('summary')?.textContent).toBe('Ce qui change à la fusion2 / 6');
    expect(
      [...group().querySelectorAll('.gd-text')].map((t) => (t as HTMLElement).dataset.text),
    ).toEqual([
      'reviews.0.changes.s1',
      'reviews.0.changes.s2',
      'reviews.0.changes.s3',
      'reviews.0.changes.chain',
      'reviews.0.changes.passive',
      'reviews.0.changes.transcendence',
    ]);
    expect(page.val(page.field('reviews.0.changes.s1'))).toBe('New S1');
    // Déplié, il le reste d'un dessin à l'autre.
    group().open = true;
    group().dispatchEvent(new page.window.Event('toggle') as unknown as Event);
    await level(1);
    expect(group().open).toBe(true);
    await level(1);
    page.type(page.field('reviews.0.changes.s2'), 'New S2');
    page.type(page.field('reviews.0.changes.passive'), '');
    // « Traduire » atteint les textes du groupe.
    page.all('#gd-panel [data-act="translate"]')[0].click();
    await page.settle();
    const sent = page.calls.filter((c) => c.path === '/api/translate');
    // Ce qui manque de traductions dans l'onglet : la review, et les changements écrits (le vidé n'en est plus).
    expect((sent[0].body as { texts: string[] }).texts).toEqual([
      'Rework {B/BT_BARRIER}',
      'New S1',
      'New S2',
    ]);
    expect(page.val(page.field('reviews.0.changes.s2', 'jp'))).toBe('jp New S2');
    // Alice (☆) cliquée : sa review naît, sans niveau ni changement.
    page.all('#gd-panel .gd-rrow[data-name="Alice"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-entry').map((e) => e.dataset.entry)).toEqual(['reviews.1']);
    page.type(page.field('reviews.1.review'), 'Solid');
    await page.save();
    const data = page.postedGeneral()[0].data as { reviews: Record<string, unknown>[] };
    expect(data.reviews[0]).toMatchObject({
      name: 'Aer',
      recommendedLevels: [4, 5],
      changes: { s1: { en: 'New S1' }, s2: { en: 'New S2', jp: 'jp New S2' } },
    });
    expect(Object.keys(data.reviews[0].changes as object)).toEqual(['s1', 's2']);
    expect(data.reviews[1]).toEqual({
      name: 'Alice',
      review: { en: 'Solid' },
      recommendedLevels: [],
    });
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('2 / 2 reviews');
  });

  /** Les libellés d'un select de la page : ses options, et celle que le markup dit choisie (ce que le select fermé montre). */
  const selectOf = (page: Awaited<ReturnType<typeof guides>>, key: string) => {
    const el = page.all(`#gd-panel [data-gen="${key}"]`)[0];
    const options = [...el.querySelectorAll('option')];
    return {
      cls: el.className,
      options: options.map((o) => o.textContent),
      shown: options.filter((o) => o.hasAttribute('selected')).map((o) => o.textContent),
    };
  };

  it('Core Fusion › Priorités : le select de palier porte « 3★ » — fermé comme dans ses options —, sous `.gd-step`, plus large que la relation restée à 6ch (A46)', async () => {
    const page = await guides({ hash: `${CF}/priorities` });
    expect(selectOf(page, 'priorities.first.0.stars')).toEqual({
      cls: 'w-qty gd-step',
      options: ['3★', '4★', '5★', '6★'],
      shown: ['3★'],
    });
    expect(selectOf(page, 'priorities.first.1.stars').shown).toEqual(['4★']);
    // La relation, un seul signe, garde la largeur de la vignette.
    expect(selectOf(page, 'priorities.first.0.op').cls).toBe('w-qty');
    const css = readFileSync(resolve(UI, 'tabs', 'guides.css'), 'utf8');
    expect(css).toMatch(/#tab-guides \.gd-pick \.w-qty \{\s*width: 6ch;/);
    expect(css).toMatch(/#tab-guides \.gd-pick \.gd-step \{\s*width: 8\.5ch;/);
  });

  it('Core Fusion : une fusion du jeu sans review porte le badge ambre « sans review — le build refusera » sur sa ligne ET sur sa vignette de palier ; sa review écrite, il tombe des deux (A46)', async () => {
    const page = await guides({ hash: CF });
    const SAID = 'sans review — le build refusera';
    const badges = (sel: string) =>
      page
        .all(`#gd-panel ${sel}`)
        .map((r) => [
          r.dataset.name ?? r.querySelector('.gd-hero .ht-n')?.textContent,
          r.querySelector('.badge.warn.gd-unreviewed')?.textContent ?? null,
        ]);
    // La liste : Aer a sa review, Alice non — le compteur et « Sans review : » restent ce qu'ils étaient.
    expect(badges('.gd-rrow')).toEqual([
      ['Aer', null],
      ['Alice', SAID],
    ]);
    expect(page.all('#gd-panel [data-count]')[0].textContent).toBe('1 / 2 reviews');
    expect(page.all('#gd-panel .gd-missing')[0].textContent).toBe('Sans review : Alice');
    // Sa vignette, dans le palier où elle est rangée.
    await page.sub('priorities');
    expect(badges('[data-block="first"] .gd-pick')).toEqual([
      ['Aer', null],
      ['Alice', SAID],
    ]);
    expect(page.count()).toBe('aucune modification');
    // Sa review écrite (la ligne se redessine au clic suivant) : plus de badge, ni là ni dans le palier.
    await page.sub('reviews');
    page.all('#gd-panel .gd-rrow[data-name="Alice"]')[0].click();
    await page.settle();
    expect(badges('.gd-rrow')[1]).toEqual(['Alice', SAID]);
    page.type(page.field('reviews.1.review'), 'Solid');
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    expect(badges('.gd-rrow')).toEqual([
      ['Aer', null],
      ['Alice', null],
    ]);
    await page.sub('priorities');
    expect(badges('[data-block="first"] .gd-pick')).toEqual([
      ['Aer', null],
      ['Alice', null],
    ]);
  });

  it('Premium & Limited : le palier dit « 3★ » lui aussi, et un perso attendu sans review n’y porte AUCUN badge de build (la forme n’en demande pas) (A46)', async () => {
    const page = await guides({ hash: `${PL}/premium-priorities` });
    expect(selectOf(page, 'priorities.premium.first.0.stars')).toMatchObject({
      cls: 'w-qty gd-step',
      shown: ['3★'],
    });
    expect(selectOf(page, 'priorities.premium.first.1.stars').shown).toEqual(['4★']);
    expect(page.all('#gd-panel .gd-unreviewed')).toHaveLength(0);
    await page.sub('premium-reviews');
    expect(page.all('#gd-panel .gd-missing')).toHaveLength(1);
    expect(page.all('#gd-panel .gd-unreviewed')).toHaveLength(0);
  });

  it('Core Fusion : un refus sur un texte de `changes` cercle la ligne de la review et ouvre le groupe sur le champ fautif', async () => {
    const page = await guides({
      hash: CF,
      savedGeneral: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ tab: 'reviews', key: 'reviews.0.changes.s1', reason: 'tag inconnu {B/NOPE}' }],
      }),
    });
    page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].click();
    await page.settle();
    page.type(page.field('reviews.0.changes.s1'), 'bad {B/NOPE}');
    await page.save();
    expect(page.dots()).toEqual([['reviews', 'dot ko']]);
    expect(page.all('#gd-panel .gd-rrow[data-name="Aer"]')[0].classList.contains('ko')).toBe(true);
    const group = page.all(
      '#gd-panel details.gd-group[data-group="reviews.0.changes"]',
    )[0] as unknown as HTMLDetailsElement;
    expect(group.open).toBe(true);
    expect(group.classList.contains('ko')).toBe(true);
    expect(
      page.all('#gd-panel .gd-text[data-text="reviews.0.changes.s1"]')[0].classList.contains('ko'),
    ).toBe(true);
    expect(
      page
        .all('#gd-panel .gd-err')
        .map((e) => e.textContent)
        .filter(Boolean),
    ).toEqual(['tag inconnu {B/NOPE}']);
  });

  it('Free Heroes : « ＋ source » pose une carte, « ＋ entrée » sa sous-liste, « ＋ héros » le picker en multi, le type de choix ; ce qui part', async () => {
    const page = await guides({ hash: '#guides/general-guides/free-heroes-start-banner' });
    expect(page.subs()).toEqual(['sources', 'custom']);
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(1);
    expect(page.all('#gd-panel .gd-nested .gd-hero .ht-n').map((s) => s.textContent)).toEqual([
      'Aer',
    ]);
    page.all('#gd-panel [data-act="gen-add"][data-key="sources"]')[0].click();
    await page.settle();
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(2);
    expect(
      page.all('#gd-panel .gd-entry[data-entry="sources.1"] .card-head strong')[0].textContent,
    ).toBe('Source 2');
    page.type(page.field('sources.1.source'), 'Event');
    page.all('#gd-panel [data-act="gen-add-sub"][data-key="sources.1"]')[0].click();
    await page.settle();
    const entry = page.all('#gd-panel .gd-nested[data-entry="sources.1.entries.0"]')[0];
    expect(entry).toBeDefined();
    (entry.querySelector('[data-act="gen-add-heroes"]') as HTMLElement).click();
    expect(page.el('hp-modal').hidden).toBe(false);
    page.all('#hp-results .hp-tile[data-id="2000055"]')[0].click();
    page.all('#hp-results .hp-tile[data-id="2000002"]')[0].click();
    page.all('#hp-foot [data-hp="ok"]')[0].click();
    await page.settle();
    expect(
      page
        .all('#gd-panel .gd-nested[data-entry="sources.1.entries.0"] .gd-hero .ht-n')
        .map((s) => s.textContent),
    ).toEqual(['Aer', 'Alice']);
    const pick = page.all(
      '#gd-panel [data-gen="sources.1.entries.0.pickType"]',
    )[0] as unknown as HTMLSelectElement;
    pick.value = 'one';
    pick.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    await page.settle();
    expect(page.count()).toBe('1 onglet modifié');
    await page.save();
    const data = page.postedGeneral()[0].data as { sources: unknown[] };
    expect(data.sources[1]).toEqual({
      source: { en: 'Event' },
      entries: [{ names: ['Aer', 'Alice'], pickType: 'one' }],
    });
  });

  it('Shop : un onglet par shop, la priorité S/A/B/C d’une ligne (re-cliquer efface), « ＋ note » ouvre son texte, un item ajouté à Event ; ce qui part', async () => {
    const page = await guides({ hash: '#guides/general-guides/shop-purchase-priorities/guild' });
    expect(page.subs()).toEqual(['guild', 'event', 'resource', 'supply', 'joint']);
    expect(page.all('#gd-panel .gd-prod')).toHaveLength(2);
    expect(page.all('#gd-panel .gd-prod-name').map((n) => n.textContent)).toEqual([
      '10,000 Gold',
      'Sandwich',
    ]);
    expect(page.all('#gd-panel .gd-prod-cost').map((n) => n.textContent)).toEqual(['20', '10']);
    const pressed = (key: string) =>
      page
        .all(`#gd-panel [data-act="gen-prio"][data-key="${key}"]`)
        .filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.dataset.value);
    expect(pressed('derived.0.rows.0.priority')).toEqual(['A']);
    page
      .all(
        '#gd-panel [data-act="gen-prio"][data-key="derived.0.rows.1.priority"][data-value="S"]',
      )[0]
      .click();
    await page.settle();
    expect(pressed('derived.0.rows.1.priority')).toEqual(['S']);
    expect(page.count()).toBe('1 onglet modifié');
    page
      .all(
        '#gd-panel [data-act="gen-prio"][data-key="derived.0.rows.0.priority"][data-value="A"]',
      )[0]
      .click();
    await page.settle();
    expect(pressed('derived.0.rows.0.priority')).toEqual([]);
    expect(page.field('derived.0.rows.1.notes')).toBeUndefined();
    page.all('#gd-panel [data-act="gen-note"][data-key="derived.0.rows.1.notes"]')[0].click();
    await page.settle();
    page.type(page.field('derived.0.rows.1.notes'), 'Daily');
    // La note de shop de l'onglet, vide : un texte aussi.
    expect(page.field('editorial.shopNotes.guild')).toBeDefined();
    await page.sub('event');
    expect(page.all('#gd-panel .gd-entry')).toHaveLength(1);
    page.all('#gd-panel [data-act="gen-add"][data-key="editorial.eventItems"]')[0].click();
    await page.settle();
    expect(pressed('editorial.eventItems.1.priority')).toEqual(['C']);
    page.type(
      page.all(
        '#gd-panel [data-gen="editorial.eventItems.1.name"]',
      )[0] as unknown as HTMLInputElement,
      'Manual',
    );
    expect(page.count()).toBe('2 onglets modifiés');
    await page.save();
    const data = page.postedGeneral()[0].data as {
      derived: { rows: Record<string, unknown>[] }[];
      editorial: { eventItems: Record<string, unknown>[]; shopNotes: Record<string, unknown> };
    };
    expect('priority' in data.derived[0].rows[0]).toBe(false);
    expect(data.derived[0].rows[1]).toMatchObject({ priority: 'S', notes: { en: 'Daily' } });
    expect(data.editorial.eventItems[1]).toEqual({ priority: 'C', name: 'Manual' });
    expect('guild' in data.editorial.shopNotes).toBe(false);
  });

  it('l’import : un fichier JSON choisi part tel quel à `/api/guides/import`, la vue d’ensemble se relit ; un fichier illisible est refusé sans appel', async () => {
    const page = await guides();
    await page.come();
    const contribution = {
      kind: 'premium-limited-review',
      payload: { bucket: 'premium', entry: { name: 'Aer' } },
    };
    const drop = (file: { name: string; text: () => Promise<string> }) => {
      const input = page.el('gd-file');
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new page.window.Event('change', { bubbles: true }) as unknown as Event);
    };
    drop({ name: 'review-aer.json', text: async () => JSON.stringify(contribution) });
    await page.settle();
    const imports = page.calls.filter((c) => c.path === '/api/guides/import');
    expect(imports).toEqual([{ path: '/api/guides/import', body: { contribution } }]);
    expect(page.calls.filter((c) => c.path === '/api/guides')).toHaveLength(2);
    drop({ name: 'nope.json', text: async () => '{nope' });
    await page.settle();
    expect(page.calls.filter((c) => c.path === '/api/guides/import')).toHaveLength(1);
    expect(page.el('journal-last').textContent).toContain('Contribution illisible : nope.json');
  });
});
