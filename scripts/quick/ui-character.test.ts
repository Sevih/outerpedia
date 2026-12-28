import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assemblePage } from './ui-serve';
import {
  UI,
  readTab,
  shell,
  openWindow,
  ROSTER_DOWN,
  tileLook,
  TILE_FULL,
  TILE_NEUTRAL,
} from './ui-page';

describe('Fiche perso — la page, sur le vrai markup', () => {
  // L'horloge est FACTICE d'un bout à l'autre (cf. `character`) : l'aperçu des
  // textes part 400 ms après une frappe, et un minuteur laissé en vol par un
  // test irait frapper le `fetch` du suivant.
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const AER = '2000055';
  const AIS = '2000096';
  const ALICE = '2000002';
  type Text = Partial<Record<string, string>>;
  /** Un pro du disque, traduit partout : les clés dans l'ordre du fichier. */
  const BEACH: Text = {
    en: 'Strips buffs with {D/BT_REMOVE_BUFF}',
    jp: 'jp {D/BT_REMOVE_BUFF}',
    kr: 'kr {D/BT_REMOVE_BUFF}',
    zh: 'zh {D/BT_REMOVE_BUFF}',
    fr: 'Retire les buffs avec {D/BT_REMOVE_BUFF}',
    es: 'es {D/BT_REMOVE_BUFF}',
  };
  interface Curated {
    rank?: string;
    rankPvp?: string;
    role?: string;
    tags?: string[];
    skillPriority?: { first?: number; second?: number; ultimate?: number };
    rankByTranscend?: Record<string, string>;
    roleByTranscend?: Record<string, string>;
    videos?: {
      platform: string;
      id: string;
      title?: string;
      author?: string;
      uploadDate?: string;
    }[];
    prosCons?: { pros?: Text[]; cons?: Text[] };
    synergies?: { heroes: string[]; reason?: Text }[];
  }
  const ROSTER = [
    { id: AER, name: 'Aer', element: 'fire', class: 'striker', subClass: 'attacker', rarity: 3 },
    {
      id: AIS,
      name: 'Ais Wallenstein',
      element: 'light',
      class: 'striker',
      subClass: 'attacker',
      rarity: 3,
    },
    { id: ALICE, name: 'Alice', element: 'earth', class: 'mage', subClass: 'wizard', rarity: 3 },
  ];
  /** Le curé du disque, par perso : Aer sans palier, Ais avec — et une synergie. */
  const curated = (): Record<string, Curated> => ({
    [AER]: {
      prosCons: { pros: [BEACH, { en: 'strong' }], cons: [{ en: 'slow' }] },
      videos: [
        {
          platform: 'youtube',
          id: 'abc',
          title: 'Slacking Surfer, Aer',
          author: 'Outerplane',
          uploadDate: '2025-09-22T10:00:00Z',
        },
      ],
      rank: 'A',
      rankPvp: 'C',
      role: 'dps',
      tags: ['free'],
      skillPriority: { first: 3, second: 2, ultimate: 1 },
    },
    [AIS]: {
      rank: 'B',
      role: 'dps',
      rankByTranscend: { '3': 'D', '9': 'B', '5': 'C' },
      synergies: [{ heroes: [AER], reason: { en: 'Feeds {B/BT_ADDITIVE_TURN}', fr: 'Nourrit' } }],
    },
  });

  /**
   * Le kit d'Aer, tel que le serveur le sert : deux cartes de skill — la
   * première burstable, une chip héritée de son burst 2 —, la chaîne, le duo ;
   * puis, en lecture, deux bursts et deux paliers de transcendance.
   */
  type Chips = Record<string, string[]>;
  const KIT_CARDS = [
    {
      id: '5501',
      name: 'Whatever!',
      type: 'first',
      desc: 'Attacks with a <color=#28d9ed>40%</color> chance.\\nSecond line.',
      iconSrc: '/images/characters/skills/Skill_First_2000055.webp',
      burst: true,
      chips: [
        { ref: '11', name: 'Increased Crit Hit Chance', icon: 'IG_Buff_Crit', isDebuff: false },
        {
          ref: 'SYS_BUFF_ADDITIVE_TURN',
          name: 'Extra Turn',
          icon: 'SC_Buff_Effect_Extra_Turn',
          isDebuff: false,
          via: [2],
        },
      ],
    },
    {
      id: '5502',
      name: 'To the Beach?',
      type: 'second',
      iconSrc: '/images/characters/skills/Skill_Second_2000055.webp',
      chips: [
        {
          ref: 'SYS_BUFF_REMOVE_BUFF',
          name: 'Buff Removal',
          icon: 'IG_Buff_Remove',
          isDebuff: true,
        },
        { ref: 'SYS_NO_ICON', name: 'Priority Increase', isDebuff: false },
      ],
    },
    {
      id: '5504',
      name: 'Chain Passive',
      type: 'chain_passive',
      iconSrc: 'https://cdn.test/chain.webp',
      chips: [],
    },
    { id: '5504::dual', name: 'Dual', type: 'dual', chips: [] },
  ];
  const KIT_BURSTS = [
    {
      level: 1,
      id: '5519',
      cost: 100,
      desc: 'Inflicts <color=#28d9ed>1</color> more stack\\nWG Reduction +1',
      chips: [
        { ref: '11', name: 'Increased Crit Hit Chance', icon: 'IG_Buff_Crit', isDebuff: false },
      ],
    },
    {
      level: 2,
      id: '5520',
      cost: 150,
      chips: [
        { ref: '11', name: 'Increased Crit Hit Chance', icon: 'IG_Buff_Crit', isDebuff: false },
        {
          ref: 'SYS_BUFF_ADDITIVE_TURN',
          name: 'Extra Turn',
          icon: 'SC_Buff_Effect_Extra_Turn',
          isDebuff: false,
        },
      ],
    },
  ];
  const KIT_TRANSCEND = [
    { label: '4', atkPct: 16, defPct: 16, hpPct: 16, passives: [] },
    {
      label: '5+',
      atkPct: 25,
      defPct: 25,
      hpPct: 22.5,
      passives: ['+100% Effectiveness', 'Burst Level 3 Unlocked'],
    },
  ];
  const KIT_CATALOG = {
    '1': { id: '1', name: 'Burned', icon: 'IG_Buff_Dot_Burn', isDebuff: true },
    '7': { id: '7', name: 'Increased Attack', icon: 'IG_Buff_Atk', isDebuff: false },
    '8': { id: '8', name: 'Immunity', icon: 'IG_Buff_Immune', isDebuff: false },
    '9': {
      id: '9',
      name: 'Immunity',
      icon: 'IG_Buff_Immune_Interruption',
      isDebuff: false,
      irremovable: true,
    },
  };
  /** L'EE d'Aer, tel que le serveur le sert : deux chips AUTO, ses deux passifs. */
  interface EeDisk {
    rank: string;
    rank10: string;
    chipHide: string[];
    chipAdd: string[];
  }
  const EE_ITEM = {
    itemId: AER,
    name: 'Super Board',
    icon: 'TI_Equipment_EX_2000055',
    star: 6,
    grade: 'unique',
    chips: [
      {
        ref: 'SYS_BUFF_ACTION_GAUGE_UP',
        name: 'Priority Increase',
        icon: 'IG_Buff_Action_Gauge_Up',
        isDebuff: false,
        desc: 'Increases the target’s <color=#28d9ed>Priority</color>.',
      },
      { ref: 'SYS_NO_DESC', name: 'Silent', isDebuff: true },
    ],
    passives: [
      {
        level: 1,
        name: 'Aer’s Exclusive Equipment',
        texts: ['Penetration <color=#28d9ed>+20%</color> when using To the Beach?'],
      },
      { level: 10, name: 'Aer’s Exclusive Equipment', texts: ['Line one.\\nLine two.'] },
    ],
  };
  /** Le catalogue de « ＋ effet » de l'EE : celui de Skills, descriptions comprises. */
  const EE_CATALOG = {
    ...KIT_CATALOG,
    '1': { ...KIT_CATALOG['1'], desc: 'Takes damage every turn.' },
  };

  type Call = { path: string; body?: unknown };
  type Saved = { ok: boolean; log: string[]; [more: string]: unknown };

  /** Gear reco : un build tel que le disque l'écrit, les listes et les presets du serveur. */
  interface GearBuild {
    tags?: string[];
    weapons?: { id: string; mainStat?: string }[];
    amulets?: { id: string; mainStat?: string }[];
    talismans?: string[];
    sets?: { preset?: string; pieces?: { set: string; count: number }[] }[];
    substats?: string;
    reactor?: string;
    module?: string[];
    note?: Text;
  }
  const piece = (id: string, label: string, more: object = {}) => ({
    id,
    label,
    icon: `I${id}`,
    classLimits: [] as string[],
    mainStats: [] as string[],
    grade: 'unique',
    star: 6,
    ...more,
  });
  const GEAR_OPTIONS = {
    weapons: [
      piece('4', 'Surefire Greatsword', {
        classLimits: ['striker'],
        mainStats: ['ATK%', 'DEF%', 'HP%'],
      }),
      piece('5', 'Twin B', { classLimits: ['striker'], mainStats: ['ATK%'] }),
      piece('6', 'Sage Staff', { classLimits: ['mage'], mainStats: ['ATK%'] }),
    ],
    amulets: [piece('1010', 'Death’s Hold', { mainStats: ['PEN%', 'CHD'] })],
    talismans: [
      piece('10003', 'Rogue’s Charm', { mode: 'CP' }),
      piece('10011', 'Undertaker’s Charm', { mode: 'AP' }),
    ],
    sets: [
      {
        id: '12',
        label: 'Critical Strike Set',
        short: 'Critical Strike',
        pieceIcons: ['H', 'A', 'G', 'S'],
        has2P: true,
      },
      {
        id: '13',
        label: 'Speed Set',
        short: 'Speed',
        pieceIcons: ['H', 'A', 'G', 'S'],
        has2P: true,
      },
    ],
  };
  const GEAR_PRESETS = {
    talismans: { ru: ['10003', '10011'] } as Record<string, string[]>,
    sets: {
      s4: [{ set: '13', count: 4 }],
      chd4: [{ set: '12', count: 4 }],
    } as Record<string, { set: string; count: number }[]>,
    substats: { dps: 'ATK>CHC>CHD>SPD' } as Record<string, string>,
  };
  /** Les recos du disque : deux builds pour Aer, aucun pour les autres. */
  const gearDisk = (): Record<string, GearBuild[]> => ({
    [AER]: [
      {
        weapons: [{ id: '4', mainStat: 'ATK%' }],
        amulets: [{ id: '1010', mainStat: 'PEN%' }],
        talismans: ['$ru'],
        sets: [{ preset: 's4' }],
        substats: '$dps',
      },
      {
        weapons: [{ id: '4', mainStat: 'ATK%' }],
        talismans: ['$ru'],
        sets: [{ preset: 'chd4' }],
        substats: '$dps',
        note: { en: 'Crit first.', fr: 'Le crit d’abord.' },
      },
    ],
  });
  /** Un build du disque, ses presets dépliés en pièces : ce que l'état sert à côté. */
  const gearPieces = (b: GearBuild) => ({
    ...b,
    talismans: (b.talismans ?? []).flatMap((t) =>
      t.startsWith('$') ? (GEAR_PRESETS.talismans[t.slice(1)] ?? [t]) : [t],
    ),
    sets: (b.sets ?? []).map((c) => ({
      pieces: c.preset ? (GEAR_PRESETS.sets[c.preset] ?? []) : (c.pieces ?? []),
    })),
    substats: b.substats?.startsWith('$')
      ? (GEAR_PRESETS.substats[b.substats.slice(1)] ?? '')
      : (b.substats ?? ''),
  });

  /**
   * Le récap tel que le serveur le calcule, en petit : quatre champs — deux
   * sous-onglets de la fiche, Gear reco, et Noms, une AUTRE section — sur le
   * disque du harnais, relu à chaque appel. Les manquants par nom.
   */
  interface Coverage {
    total: number;
    fields: {
      key: string;
      label: string;
      sub: string;
      hint?: string;
      done: number;
      missing: { id: string; name: string }[];
    }[];
  }
  const coverage = (cur: Record<string, Curated>, gear: Record<string, unknown[]>): Coverage => {
    const field = (key: string, label: string, sub: string, has: (id: string) => boolean) => ({
      key,
      label,
      sub,
      done: ROSTER.filter((c) => has(c.id)).length,
      missing: ROSTER.filter((c) => !has(c.id)).map(({ id, name }) => ({ id, name })),
    });
    return {
      total: ROSTER.length,
      fields: [
        field('prosCons', 'Pros / Cons', 'pros-cons', (id) =>
          Boolean(cur[id]?.prosCons?.pros?.length || cur[id]?.prosCons?.cons?.length),
        ),
        field('rank', 'Rang PvE', 'fiche', (id) => Boolean(cur[id]?.rank)),
        field('gear', 'Gear reco', 'gear', (id) => Boolean(gear[id]?.length)),
        field('shortName', 'Nom court', 'names', () => false),
      ],
    };
  };
  /** Un récap à un seul champ, `n` persos manquants : de quoi dépasser les vingt-quatre montrés. */
  const crowd = (n: number): Coverage => ({
    total: n,
    fields: [
      {
        key: 'tags',
        label: 'Tags',
        sub: 'fiche',
        done: 0,
        missing: Array.from({ length: n }, (_, i) => ({ id: `9${i}`, name: `Perso ${i + 1}` })),
      },
    ],
  });

  /**
   * La page de quick dans un document happy-dom, comme pour Noms et Effets : la
   * VRAIE coquille assemblée, le vrai `lib.js`, le vrai `tabs/character.js`, le
   * vrai `gear-view.mjs` et le vrai `hero-picker.mjs`. `fetch` est factice : il
   * sert le roster et l'état d'un perso d'après `disk.curated` (relu à chaque
   * appel), l'aperçu des textes (une balise `{…/Foo}` y sort `unknown`, les
   * autres en effet) et « Traduire » (`translated`), et note ce que la page
   * demande. L'horloge est factice une fois les modules chargés : `settle`
   * laisse passer les promesses, pas les 400 ms de l'aperçu.
   */
  async function character(
    opts: {
      hash?: string;
      saved?: (
        body: unknown,
        disk: Record<string, Curated>,
        chips: { chipHide: Chips; chipAdd: Chips },
        ee: EeDisk,
      ) => Saved;
      translated?: (texts: string[]) => unknown;
      /** Les textes que le disque sait en retard. */
      late?: [en: string, lang: string, text: string][];
      /** Le curé des chips de skills du disque (Aer), et un kit illisible. */
      chips?: { chipHide?: Chips; chipAdd?: Chips };
      kitError?: string;
      /** Aer sans burst ni palier de transcendance. */
      noBursts?: boolean;
      /** Le curé de l'EE d'Aer sur le disque, et son second porteur — les autres persos n'ont pas d'EE. */
      ee?: Partial<EeDisk>;
      companion?: { id: string; name: string };
      /** Gear reco : la réponse à un enregistrement des builds (d'office, écrit). */
      gearSaved?: (body: unknown) => Saved;
      /** Le récap servi (d'office : celui du disque, cf. `coverage`) ; `null` : le serveur le refuse. */
      coverage?: (() => Coverage) | null;
      /** Aer servi comme une Core Fusion, sa priorité de skills sur le disque ou non. */
      coreFusion?: 'vide' | 'portée';
      /** Pas de clé YouTube sur ce poste (d'office : il y en a une). */
      noYoutube?: boolean;
      /** Ce que répond la recherche sur la chaîne, et la résolution d'une URL (YouTube factice). */
      found?: (q: string) => unknown;
      resolved?: (input: string, title?: string) => unknown;
      /** Les pros d'Aer sur le disque (d'office : BEACH et « strong »). */
      pros?: Text[];
      /** `/api/character/roster` ne répond pas : le moteur, un quick lancé avant l'onglet. */
      rosterDown?: boolean;
      /** Bannières est chargée aussi (`tabs/banners.js`) : une bannière, celle d'Aer. */
      banners?: boolean;
    } = {},
  ) {
    vi.resetModules();
    const window = openWindow({ url: `http://localhost:4747/${opts.hash ?? ''}` });
    const { document } = window;
    const page = assemblePage(shell(), readTab);
    document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '').replace(
      /<script[\s\S]*?<\/script>/g,
      '',
    );

    const disk = {
      curated: curated(),
      chips: { chipHide: {}, chipAdd: {}, ...opts.chips } as { chipHide: Chips; chipAdd: Chips },
      ee: { rank: 'A', rank10: 'S', chipHide: [], chipAdd: [], ...opts.ee } as EeDisk,
      gear: gearDisk(),
    };
    if (opts.coreFusion === 'vide') delete disk.curated[AER].skillPriority;
    if (opts.pros) disk.curated[AER].prosCons = { ...disk.curated[AER].prosCons, pros: opts.pros };
    const calls: Call[] = [];
    // Ce que Gear reco demande, à part : les tests de la fiche comptent les leurs.
    const gearCalls: Call[] = [];
    // L'aperçu attend cette porte : `hold` la ferme, pour voir la requête en vol.
    let gate: Promise<void> = Promise.resolve();
    const confirm = vi.fn(() => true);
    const answer = (data: unknown, status = 200) => {
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      let read = false;
      return {
        ok: status === 200,
        status,
        json: async () => data,
        body: {
          getReader: () => ({
            read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
          }),
        },
      };
    };
    const fetch = vi.fn(async (path: string, init?: { body?: string }) => {
      const body: unknown = init?.body ? JSON.parse(init.body) : undefined;
      const url = new URL(path, 'http://localhost:4747');
      if (url.pathname.startsWith('/api/character')) calls.push(body ? { path, body } : { path });
      if (url.pathname === '/api/character/roster')
        return opts.rosterDown ? ROSTER_DOWN : answer({ roster: ROSTER });
      if (url.pathname === '/api/banners/state')
        return answer({
          banners: [{ id: AER, name: 'Aer', start: '2026-10-13', end: '2026-11-10' }],
          today: '2026-10-13',
          roster: [{ id: AER, name: 'Aer' }],
          game: [],
          missing: [],
          drift: [],
        });
      if (url.pathname === '/api/character/coverage') {
        if (opts.coverage === null) return answer({ error: 'curé illisible' }, 500);
        return answer(opts.coverage?.() ?? coverage(disk.curated, disk.gear));
      }
      if (url.pathname === '/api/character/state') {
        const id = url.searchParams.get('id') ?? '';
        const row = ROSTER.find((c) => c.id === id);
        if (!row) return answer({ error: `perso inconnu : ${id}` }, 404);
        const cu = disk.curated[id] ?? {};
        return answer({
          late: opts.late,
          char: { ...row, chain: 'join', tags: id === AER ? ['ignore-defense'] : [] },
          coreFusion: id === AER && Boolean(opts.coreFusion),
          curated: cu,
          ranks: {
            rank: cu.rank ?? '',
            rankPvp: cu.rankPvp ?? '',
            role: cu.role ?? '',
            rankByTranscend: cu.rankByTranscend ?? {},
            roleByTranscend: cu.roleByTranscend ?? {},
          },
          tiers: ['S', 'A', 'B', 'C', 'D', 'E'],
          eeTiers: ['S', 'A', 'B', 'C', 'D'],
          roles: ['dps', 'support', 'sustain'],
          steps: [
            { key: '3', label: '3★' },
            { key: '4', label: '4★' },
            { key: '6', label: '5★' },
            { key: '9', label: '6★' },
          ],
          humanTags: ['free'],
          videos: cu.videos ?? [],
          refs: {},
          langs: { default: 'en', shown: ['en', 'fr', 'es', 'jp', 'kr', 'zh'] },
          // Seul Aer a des cartes ; un autre perso, un kit vide.
          kit: {
            cards: id === AER && !opts.kitError ? KIT_CARDS : [],
            bursts: id === AER && !opts.kitError && !opts.noBursts ? KIT_BURSTS : [],
            transcend: id === AER && !opts.kitError && !opts.noBursts ? KIT_TRANSCEND : [],
            chipHide: id === AER ? disk.chips.chipHide : {},
            chipAdd: id === AER ? disk.chips.chipAdd : {},
            catalog: KIT_CATALOG,
            sprite: 'images/ui/effect',
            ...(opts.kitError ? { error: opts.kitError } : {}),
          },
          ee:
            id === AER
              ? {
                  ...EE_ITEM,
                  ...(opts.companion ? { companion: opts.companion } : {}),
                  ...disk.ee,
                  catalog: EE_CATALOG,
                }
              : null,
        });
      }
      if (url.pathname === '/api/youtube') {
        calls.push({ path });
        const out = opts.found?.(url.searchParams.get('q') ?? '') ?? { candidates: [] };
        return answer(out, 'candidates' in (out as object) ? 200 : 500);
      }
      if (url.pathname === '/api/character/video-meta') {
        const sent = body as { input: string; title?: string };
        const out = opts.resolved?.(sent.input, sent.title) ?? {
          error: 'vidéo introuvable',
        };
        return answer(out, 'error' in (out as object) ? 400 : 200);
      }
      if (url.pathname === '/api/character/preview') {
        const { texts, lang } = body as { texts: string[]; lang: string };
        await gate;
        return answer({
          segments: texts.map((text) =>
            text.split(/(\{[^}]+\})/).flatMap((part): unknown[] =>
              !part
                ? []
                : !part.startsWith('{')
                  ? [{ t: 'text', s: part }]
                  : part.endsWith('/Foo}')
                    ? [{ t: 'unknown', s: part }]
                    : [
                        {
                          t: 'effect',
                          label: `${part.slice(3, -1)} (${lang})`,
                          color: 'text-buff',
                          isDebuff: false,
                        },
                      ],
            ),
          ),
        });
      }
      if (url.pathname === '/api/translate') {
        calls.push({ path, body });
        const out = opts.translated?.((body as { texts: string[] }).texts) ?? {
          error: 'Pas de clé DEEPL_API_KEY ni ANTHROPIC_API_KEY dans .env.local',
        };
        return answer(out, 'error' in (out as object) ? 500 : 200);
      }
      if (url.pathname.startsWith('/api/gear-reco'))
        gearCalls.push(body ? { path, body } : { path });
      // « Traduire » de Gear reco : sa route sert le même traducteur (`server.ts`).
      if (url.pathname === '/api/gear-reco/translate') {
        const out = opts.translated?.((body as { texts: string[] }).texts) ?? {
          error: 'Pas de clé DEEPL_API_KEY ni ANTHROPIC_API_KEY dans .env.local',
        };
        return answer(out, 'error' in (out as object) ? 500 : 200);
      }
      if (url.pathname === '/api/gear-reco/state') {
        const id = url.searchParams.get('id') ?? '';
        const row = ROSTER.find((c) => c.id === id);
        if (!row) return answer({ error: `perso inconnu : ${id}` }, 404);
        const builds = disk.gear[id] ?? [];
        return answer({
          late: opts.late,
          presets: GEAR_PRESETS,
          options: GEAR_OPTIONS,
          langs: { default: 'en', main: ['en', 'fr', 'es'], extra: ['jp', 'kr', 'zh'] },
          names: {
            tags: [
              { id: 'dps', label: 'DPS' },
              { id: 'pvp', label: 'PvP' },
            ],
            mix: '{set} mix',
          },
          statIcons: {},
          chaos: {
            reactor: ['ELEM DMG UP%', 'ATK%', 'CHD'],
            modules: [
              { id: 'UO_MODULE_ATTACKER_01', class: 'striker', label: 'Ultimate +50%.' },
              { id: 'UO_MODULE_ATTACKER_02', class: 'striker', label: 'Dual Attack +50%.' },
              { id: 'UO_MODULE_MAGE_01', class: 'mage', label: 'AoE +50%.' },
            ],
          },
          id,
          disk: builds,
          builds: builds.map(gearPieces),
        });
      }
      // L'aperçu : les armes par leur nom, la note dans la langue (repli sur l'anglais).
      if (url.pathname === '/api/gear-reco/preview') {
        const { builds, lang } = body as { builds: GearBuild[]; lang: string };
        return answer({
          builds: builds.map((b) => ({
            name: '',
            weapons: (b.weapons ?? []).map((p) => ({
              id: p.id,
              name: GEAR_OPTIONS.weapons.find((o) => o.id === p.id)?.label ?? p.id,
              grade: 'unique',
              mainStat: p.mainStat,
            })),
            amulets: [],
            talismans: [],
            sets: [],
            setEffects: [],
            // Les pièces Chaos, comme le résolveur du site les rend.
            ...(b.reactor
              ? {
                  reactor: {
                    item: {
                      id: '300000',
                      name: 'Chaos Reactor',
                      icon: 'TI_Reactor_Attack',
                      grade: 'unique',
                    },
                    prio: b.reactor,
                  },
                }
              : {}),
            ...(b.module?.length
              ? {
                  module: {
                    effects: b.module.map((effect) => ({ effect, desc: `${effect} (${lang})` })),
                  },
                }
              : {}),
            noteSegments: [{ t: 'text', s: `${lang}: ${b.note?.[lang] ?? b.note?.en ?? ''}` }],
          })),
          labels: {
            weapon: 'Weapon',
            note: 'Notes',
            reactor: 'Réacteur du chaos',
            module: 'Module du chaos',
            reactorElem: 'La ligne de l’élément de la cible.',
          },
        });
      }
      if (url.pathname === '/api/gear-reco') {
        const sent = body as { id: string; builds: GearBuild[] };
        const out = opts.gearSaved?.(body) ?? { ok: true, log: ['fait'], written: true };
        if (out.written) disk.gear[sent.id] = sent.builds;
        return answer(out);
      }
      if (url.pathname === '/api/character')
        return answer(
          opts.saved?.(body, disk.curated, disk.chips, disk.ee) ?? {
            ok: true,
            log: ['fait'],
            written: true,
            stale: false,
            refused: [],
          },
        );
      return answer({
        imgBase: 'https://img.test',
        host: 'banc',
        port: 4747,
        hasYoutubeKey: !opts.noYoutube,
      });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('confirm', confirm);
    // `quick:saved` : happy-dom ne distribue que SES événements, pas l'`Event` de Node.
    vi.stubGlobal('Event', window.Event);

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void; go: (path: string) => void };
    };
    if (opts.banners) await import(/* @vite-ignore */ resolve(UI, 'tabs', 'banners.js'));
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'character.js'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    lib.sections.start();
    const settle = () => vi.advanceTimersByTimeAsync(0);
    await settle();
    await settle();
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string, key?: string) =>
      target.dispatchEvent(
        (key
          ? new window.KeyboardEvent(type, { key, bubbles: true, cancelable: true })
          : new window.Event(type, { bubbles: true })) as unknown as Event,
      );
    /** Choisit une valeur dans un menu, comme le ferait la souris. */
    const pick = (select: HTMLElement, value: string) => {
      (select as unknown as HTMLSelectElement).value = value;
      fire(select, 'change');
    };
    /**
     * La valeur qu'un menu porte à son DESSIN (l'option `selected`) : après un
     * `innerHTML`, happy-dom ne la rend pas par `value` (cf. `picked`, Effets).
     */
    const val = (select: HTMLElement): string =>
      select.querySelector('option[selected]')?.getAttribute('value') ?? '';
    const type = (input: HTMLElement, value: string) => {
      (input as unknown as HTMLInputElement).value = value;
      fire(input, 'input');
    };
    return {
      el,
      all,
      calls,
      confirm,
      disk,
      settle,
      fire,
      pick,
      type,
      val,
      window,
      /** Une venue sur une section, comme d'une autre (`sections.go`). */
      go: (path: string) => lib.sections.go(path),
      /** Combien de fois la page a lu le roster. */
      rosterReads: () => calls.filter((c) => c.path === '/api/character/roster').length,
      /** Le menu d'une cellule de rang : un champ, ou le palier `step` d'une table. */
      cell: (field: string, step?: string) =>
        all(
          `#c-panel select[data-field="${field}"]${step ? `[data-step="${step}"]` : ':not([data-step])'}`,
        )[0] as HTMLSelectElement,
      prio: (key: string) => all(`#c-panel input[data-prio="${key}"]`)[0] as HTMLInputElement,
      tag: (t: string) => all(`#c-panel input[data-tag="${t}"]`)[0] as HTMLInputElement,
      /** Les paliers montrés, tels qu'ils se lisent : palier, rang, rôle. */
      tiers: () =>
        all('#c-tiers tr[data-step]').map((tr) =>
          [...tr.querySelectorAll('select')].map((s) => val(s as unknown as HTMLElement)),
        ),
      subs: () =>
        all('#c-tabs [role="tab"]').map((b) => [
          b.textContent,
          b.getAttribute('aria-selected'),
          (b as unknown as HTMLButtonElement).disabled ? b.title : '',
          b.querySelector('.dot')?.className ?? '',
        ]),
      count: () => el('c-count').textContent,
      /** Le récap : ses lignes telles qu'elles se lisent — libellé, compte, manquants, la suite. */
      recap: () =>
        all('#c-panel .c-cov-row').map((row) => [
          row.querySelector('strong')?.textContent,
          row.querySelector('.badge')?.textContent,
          [...row.querySelectorAll('.c-cov-hero')].map((b) => b.getAttribute('title')),
          row.querySelector('[data-cov-more], .lbl')?.textContent ?? '',
        ]),
      /** La vignette d'un manquant, dans la ligne d'un champ. */
      missing: (key: string, id: string) =>
        all(`#c-panel [data-cov="${key}"] .c-cov-hero`).find((b) => b.dataset.covId === id)!,
      coverages: () => calls.filter((c) => c.path === '/api/character/coverage').length,
      save: async () => {
        el('c-save').click();
        for (let i = 0; i < 6; i++) await settle();
      },
      posted: () => calls.filter((c) => c.path === '/api/character').map((c) => c.body),
      /** La carte Vidéos : ses lignes telles qu'elles se lisent, son formulaire d'ajout. */
      videos: () =>
        all('#c-panel .c-videos li').map((li) =>
          [...li.querySelectorAll('.c-vt, .lbl')].map((x) => x.textContent).join(' — '),
        ),
      va: (name: string) => all(`#c-va [data-va="${name}"]`)[0] as unknown as HTMLInputElement,
      vaErr: () => all('#c-va [data-va-err]')[0].textContent,
      /** Ce que la page a demandé à YouTube, par le serveur : les recherches, les URL résolues. */
      searched: () => calls.filter((c) => c.path.startsWith('/api/youtube')).map((c) => c.path),
      resolved: () =>
        calls.filter((c) => c.path === '/api/character/video-meta').map((c) => c.body),
      states: () => calls.filter((c) => c.path.startsWith('/api/character/state')).length,
      /** Les aperçus demandés, et les appels à « Traduire ». */
      previews: () => calls.filter((c) => c.path === '/api/character/preview').map((c) => c.body),
      translations: () => calls.filter((c) => c.path === '/api/translate').map((c) => c.body),
      sub: (id: string) => el(`c-tab-${id}`).click(),
      /** Les lignes d'une liste à lignes (`synergies`), dans l'ordre. */
      lines: (list: string) => all(`#c-panel [data-list="${list}"][data-k]`),
      /** La textarea d'une colonne de Pros / Cons, dans une langue. */
      col: (list: string, lang = 'en') =>
        all(
          `#c-panel textarea[data-col="${list}"][data-lang="${lang}"]`,
        )[0] as unknown as HTMLTextAreaElement,
      /** Son texte, sans le saut de ligne qui ouvre la balise. */
      colText: (list: string, lang = 'en') =>
        (
          all(
            `#c-panel textarea[data-col="${list}"][data-lang="${lang}"]`,
          )[0] as unknown as HTMLTextAreaElement
        ).value.replace(/^\n/, ''),
      /** Le rendu du site d'une colonne : ses rangs. */
      view: (list: string) => all(`#c-panel [data-view="${list}"] .c-vl`),
      /** Ce rendu tel qu'il se lit : la puce, l'aperçu. */
      rendered: (list: string) =>
        all(`#c-panel [data-view="${list}"] .c-vl`).map((li) => [
          li.querySelector('.c-sign')?.textContent,
          li.querySelector('[data-pv]')?.textContent,
        ]),
      /** La textarea d'une ligne, dans une langue. */
      area: (line: HTMLElement, lang = 'en') =>
        line.querySelector(`textarea[data-lang="${lang}"]`) as unknown as HTMLTextAreaElement,
      act: (name: string, root?: HTMLElement) =>
        ((root ?? el('c-panel')) as unknown as ParentNode).querySelector(
          `[data-act="${name}"]`,
        ) as unknown as HTMLButtonElement,
      text: (root: HTMLElement, selector: string) =>
        root.querySelector(selector)?.textContent ?? '',
      /** Retient la réponse du prochain aperçu ; rend de quoi la lâcher. */
      hold: () => {
        let release = () => {};
        gate = new Promise((done) => (release = done));
        return () => release();
      },
      /** 400 ms après la dernière frappe, puis la réponse. */
      preview: async () => {
        await vi.advanceTimersByTimeAsync(400);
        await settle();
      },
      // ---- Gear reco, le dernier sous-onglet : un module monté dans `#c-gear`.
      /** Vient sur Gear reco, et laisse son état puis son aperçu arriver. */
      gear: async () => {
        el('c-tab-gear').click();
        for (let i = 0; i < 6; i++) await settle();
      },
      gearStates: () =>
        gearCalls.filter((c) => c.path.startsWith('/api/gear-reco/state')).map((c) => c.path),
      gearPreviews: () =>
        gearCalls.filter((c) => c.path === '/api/gear-reco/preview').map((c) => c.body),
      gearPosted: () => gearCalls.filter((c) => c.path === '/api/gear-reco').map((c) => c.body),
      gearTranslations: () =>
        gearCalls.filter((c) => c.path === '/api/gear-reco/translate').map((c) => c.body),
      /** Les onglets de builds : leur nom, s'il est montré, son point. */
      builds: () =>
        all('#g-tabs [role="tab"]').map((b) => [
          b.textContent,
          b.getAttribute('aria-selected'),
          b.querySelector('.dot')?.className ?? '',
        ]),
      /** La carte du build montré. */
      card: () => all('#g-list [data-k]')[0],
      /** Le nom du build montré, et sa note dans une langue. */
      buildName: () => all('#g-list .g-name')[0].textContent,
      /** Pose ou retire une mention du build montré. */
      mention: (id: string) => all(`#g-list [data-act="tag"][data-tag="${id}"]`)[0].click(),
      note: (lang = 'en') =>
        all(`#g-list textarea[data-lang="${lang}"]`)[0] as unknown as HTMLTextAreaElement,
      gearCount: () => el('g-count').textContent,
      gearSave: async () => {
        el('g-save').click();
        for (let i = 0; i < 8; i++) await settle();
      },
      /** Les tuiles du picker de pièces : leur nom, cochée ou non. */
      tiles: () =>
        all('#g-results .g-tile').map((t) => [
          t.querySelector('.g-n')?.textContent,
          t.getAttribute('aria-pressed'),
        ]),
    };
  }

  it('servie dans Éditeurs, EN PREMIER : le groupe s’ouvre sur elle, en pleine largeur', async () => {
    const page = await character();
    expect(
      page.all('#tabs [data-group="editors"]').map((b) => [b.dataset.tab, b.textContent]),
    ).toEqual([
      ['character', 'Fiche perso'],
      ['effects', 'Effets'],
      ['monsters', 'Monstres'],
      ['items', 'Items'],
    ]);
    expect(page.el('tab-character').hidden).toBe(true);
    // Sur un autre onglet, le picker ne s'ouvre pas : il couvrirait sa page.
    expect(page.el('hp-modal')).toBeNull();

    page.all('#groups [data-group="editors"]')[0].click();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.all('main')[0].classList.contains('wide')).toBe(true);
    expect(page.all('#tab-character h2')[0].textContent).toBe('Fiche perso');
  });

  it('sans perso : le récap de la curation, le picker FERMÉ — il ne s’ouvre qu’à son bouton', async () => {
    const page = await character({ hash: '#character' });
    expect(page.el('c-who').textContent).toBe('Aucun perso choisi.');
    expect(page.el('c-pick-label').textContent).toBe('Choisir un perso');
    expect(page.el('c-pick').disabled).toBe(false);
    expect(page.el('c-bar').hidden).toBe(true);
    expect(page.el('c-tabs').hidden).toBe(true);
    // Le roster est lu UNE fois, puis le récap ; aucun état de perso n'est demandé.
    expect(page.calls).toEqual([
      { path: '/api/character/roster' },
      { path: '/api/character/coverage' },
    ]);
    expect(page.el('hp-modal')).toBeNull();

    // Une carte, une ligne par champ : libellé, compte, les manquants par nom.
    expect(page.all('#c-panel .c-recap .card-head strong')[0].textContent).toBe(
      'Curation — 3 persos',
    );
    expect(page.recap()).toEqual([
      ['Pros / Cons', '1 / 3', ['Ais Wallenstein', 'Alice'], ''],
      ['Rang PvE', '2 / 3', ['Alice'], ''],
      ['Gear reco', '1 / 3', ['Ais Wallenstein', 'Alice'], ''],
      ['Nom court', '0 / 3', ['Aer', 'Ais Wallenstein', 'Alice'], ''],
    ]);
    expect(page.all('#c-panel .c-cov-row .badge').map((b) => b.className)).toEqual([
      'badge off',
      'badge off',
      'badge off',
      'badge off',
    ]);
    // Un manquant : la vignette du site en 32 px, dans un bouton que son nom et son champ disent.
    const alice = page.missing('rank', ALICE);
    expect(alice.getAttribute('aria-label')).toBe('Alice — Rang PvE');
    expect(alice.querySelector('.ht')?.getAttribute('style')).toBe('--ht:32px');
    expect(
      ['.ht-bg', '.ht-face', '.ht-el img', '.ht-cls'].map((part) =>
        alice.querySelector(part)?.getAttribute('src'),
      ),
    ).toEqual([
      'https://img.test/images/ui/boss/CT_Slot_Unique.webp',
      `https://img.test/images/characters/faceicon/FI_${ALICE}.webp`,
      'https://img.test/images/ui/boss/CT_Element_Earth.webp',
      'https://img.test/images/ui/boss/CT_Class_Mage.webp',
    ]);
    // Le panneau du récap n'est celui d'aucun sous-onglet.
    expect(page.el('c-panel').hasAttribute('aria-labelledby')).toBe(false);

    // Le picker : à son bouton, et à lui seul.
    page.el('c-pick').click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Choisir un perso');
    expect(page.all('#hp-results .hp-n').map((n) => n.textContent)).toEqual([
      'Aer',
      'Ais Wallenstein',
      'Alice',
    ]);
  });

  it('récap : un champ sans manquant est dit complet, en vert', async () => {
    const page = await character({
      hash: '#character',
      coverage: () => ({
        total: 3,
        fields: [{ key: 'rank', label: 'Rang PvE', sub: 'fiche', done: 3, missing: [] }],
      }),
    });
    expect(page.recap()).toEqual([['Rang PvE', '3 / 3', [], 'complet']]);
    expect(page.all('#c-panel .c-cov-row .badge')[0].className).toBe('badge ok');
  });

  it('récap : un libellé qui porte un `hint` le dit au survol, les autres n’ont pas de `title`', async () => {
    const page = await character({
      hash: '#character',
      coverage: () => ({
        total: 3,
        fields: [
          { key: 'rank', label: 'Rang PvE', sub: 'fiche', done: 3, missing: [] },
          {
            key: 'rankPvp',
            label: 'Rang PvP',
            sub: 'fiche',
            hint: 'parmi les persos de base 3★ (règle du site : pas de rang PvP pour un 1★ ou 2★ natif)',
            done: 2,
            missing: [],
          },
          {
            key: 'release',
            label: 'Date de sortie',
            sub: 'extractor/character',
            hint: 'curée ou dérivée des notes de MAJ',
            done: 3,
            missing: [],
          },
        ],
      }),
    });
    expect(
      page.all('#c-panel .c-cov-row > strong').map((s) => [s.textContent, s.getAttribute('title')]),
    ).toEqual([
      ['Rang PvE', null],
      [
        'Rang PvP',
        'parmi les persos de base 3★ (règle du site : pas de rang PvP pour un 1★ ou 2★ natif)',
      ],
      ['Date de sortie', 'curée ou dérivée des notes de MAJ'],
    ]);
  });

  it('récap : un clic sur un manquant ouvre sa fiche sur le sous-onglet du champ', async () => {
    const page = await character({ hash: '#character' });
    page.missing('prosCons', AIS).click();
    await page.settle();
    await page.settle();
    expect(page.window.location.hash).toBe(`#character/${AIS}/pros-cons`);
    expect(page.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    expect(page.subs().map(([label, on]) => [label, on])).toContainEqual(['Pros / Cons', 'true']);
    expect(page.all('#c-panel .c-recap')).toEqual([]);
    expect(page.el('c-panel').getAttribute('aria-labelledby')).toBe('c-tab-pros-cons');
    expect(page.el('hp-modal')).toBeNull();

    // Gear reco de même : son hôte, monté pour ce perso.
    const gear = await character({ hash: '#character' });
    gear.missing('gear', ALICE).click();
    for (let i = 0; i < 6; i++) await gear.settle();
    expect(gear.window.location.hash).toBe(`#character/${ALICE}/gear`);
    expect(gear.el('c-gear').hidden).toBe(false);
    expect(gear.gearStates()).toEqual([`/api/gear-reco/state?id=${ALICE}`]);
  });

  it('récap : un champ réglé dans une autre section y mène, sur ce perso', async () => {
    const page = await character({ hash: '#character' });
    page.missing('shortName', AIS).click();
    await page.settle();
    // Noms (pas chargé ici) lit ce chemin à son `open()` : la section, et l'adresse.
    expect(page.el('tab-character').hidden).toBe(true);
    expect(page.el('tab-names').hidden).toBe(false);
    expect(page.window.location.hash).toBe(`#names/${AIS}`);
    expect(page.states()).toBe(0);
  });

  it('récap : au-delà de vingt-quatre manquants, « … et n autres », déplié au clic — et qui le reste', async () => {
    const page = await character({ hash: '#character', coverage: () => crowd(30) });
    const [[, count, shown, more]] = page.recap();
    expect(count).toBe('0 / 30');
    expect(shown).toHaveLength(24);
    expect(more).toBe('… et 6 autres');
    page.all('#c-panel [data-cov-more]')[0].click();
    expect(page.recap()[0][2]).toHaveLength(30);
    expect(page.all('#c-panel [data-cov-more]')).toEqual([]);
    // Relu au retour sur l'onglet, le champ déplié le reste.
    page.all('#tabs [data-tab="effects"]')[0].click();
    page.all('#tabs [data-tab="character"]')[0].click();
    await page.settle();
    expect(page.coverages()).toBe(2);
    expect(page.recap()[0][2]).toHaveLength(30);

    // Vingt-quatre tout juste : tous montrés, sans suite ; vingt-cinq : « 1 autre ».
    const exact = await character({ hash: '#character', coverage: () => crowd(24) });
    expect(exact.recap()[0][2]).toHaveLength(24);
    expect(exact.recap()[0][3]).toBe('');
    const one = await character({ hash: '#character', coverage: () => crowd(25) });
    expect(one.recap()[0][2]).toHaveLength(24);
    expect(one.recap()[0][3]).toBe('… et 1 autre');
  });

  it('« ← Récap » ferme la fiche et relit le récap : un enregistrement a bougé les comptes', async () => {
    const page = await character({ hash: `#character/${ALICE}/fiche` });
    expect(page.coverages()).toBe(0);
    const back = () => page.all('#c-who [data-act="recap"]')[0];
    expect(back().textContent).toBe('← Récap');
    // Alice reçoit un rang, sur le disque : le récap relu ne la compte plus manquante.
    page.disk.curated[ALICE] = { rank: 'B' };
    back().click();
    await page.settle();
    expect(page.window.location.hash).toBe('#character');
    expect(page.el('c-who').textContent).toBe('Aucun perso choisi.');
    expect(page.el('c-pick-label').textContent).toBe('Choisir un perso');
    expect(page.el('c-bar').hidden).toBe(true);
    expect(page.el('c-tabs').hidden).toBe(true);
    expect(page.el('c-gear').hidden).toBe(true);
    expect(page.coverages()).toBe(1);
    expect(page.recap()[1]).toEqual(['Rang PvE', '3 / 3', [], 'complet']);
    expect(page.el('hp-modal')).toBeNull();

    // Revenir sur l'onglet le relit encore ; avec une fiche ouverte, non.
    page.all('#tabs [data-tab="effects"]')[0].click();
    page.all('#tabs [data-tab="character"]')[0].click();
    await page.settle();
    expect(page.coverages()).toBe(2);
    page.missing('prosCons', AIS).click();
    await page.settle();
    await page.settle();
    page.all('#tabs [data-tab="effects"]')[0].click();
    page.all('#tabs [data-tab="character"]')[0].click();
    await page.settle();
    expect(page.coverages()).toBe(2);
  });

  it('« ← Récap » avec des changements en attente : sur confirmation, comme pour changer de perso', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.pick(page.cell('rank'), 'S');
    const back = () => page.all('#c-who [data-act="recap"]')[0];

    page.confirm.mockReturnValueOnce(false);
    back().click();
    await page.settle();
    expect(page.confirm).toHaveBeenLastCalledWith(
      'Abandonner 1 changement non enregistré sur Aer ?',
    );
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');
    expect(page.count()).toBe('1 changement');
    expect(page.coverages()).toBe(0);

    back().click();
    await page.settle();
    expect(page.window.location.hash).toBe('#character');
    expect(page.all('#c-panel .c-recap')).toHaveLength(1);
    // La saisie abandonnée ne revient pas avec le perso.
    page.missing('prosCons', AIS).click();
    await page.settle();
    await page.settle();
    page.el('c-pick').click();
    page.all('#hp-results .hp-tile')[0].click();
    await page.settle();
    await page.settle();
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');
    expect(page.count()).toBe('aucune modification');
    expect(page.confirm).toHaveBeenCalledTimes(2);
  });

  it('récap illisible : le journal le dit, le picker reste à son bouton', async () => {
    const page = await character({ hash: '#character', coverage: null });
    expect(page.el('c-panel').innerHTML).toBe('');
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain('Récap illisible');
    expect(page.el('log').textContent).toContain('curé illisible');
    expect(page.el('hp-modal')).toBeNull();
    expect(page.el('c-pick').disabled).toBe(false);
  });

  it('le roster de la page : UNE lecture pour la Fiche et pour les vignettes de Bannières, dans les deux sens', async () => {
    // La page s'ouvre sur Bannières : la Fiche perso lit le roster à son `init`,
    // Bannières le demande en venant à l'écran — la même lecture.
    const page = await character({ hash: '#banners', banners: true });
    expect(page.el('tab-banners').hidden).toBe(false);
    expect(page.rosterReads()).toBe(1);
    // La vignette de Bannières a la ligne entière : rareté, élément, classe.
    expect(page.all('#b-list .b-who > .ht').map(tileLook)).toEqual([TILE_FULL]);

    // De Bannières à la Fiche perso : son picker a le roster, dans l'ordre servi.
    page.go('character');
    await page.settle();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.el('c-pick').disabled).toBe(false);
    page.el('c-pick').click();
    expect(page.all('#hp-results .hp-n').map((n) => n.textContent)).toEqual([
      'Aer',
      'Ais Wallenstein',
      'Alice',
    ]);
    page.all('#hp-results .hp-tile')[0].click();
    await page.settle();
    expect(page.el('c-pick-label').textContent).toBe('Changer de perso');

    // Et retour, puis encore la Fiche : toujours une seule requête.
    page.go('banners');
    await page.settle();
    page.go('character');
    await page.settle();
    expect(page.rosterReads()).toBe(1);
  });

  it('roster illisible : le journal de la Fiche le dit avec sa raison, le picker reste éteint — et la lecture n’est pas retenue', async () => {
    const page = await character({ hash: '#character', rosterDown: true, banners: true });
    expect(page.rosterReads()).toBe(1);
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain(
      'Fiche perso illisible : Error: /api/character/roster : HTTP 500 — roster illisible',
    );
    expect(page.el('c-pick').disabled).toBe(true);
    expect(page.el('c-panel').innerHTML).toBe('');
    // Une section à vignettes redemande en venant à l'écran : nouvelle
    // tentative, sans un mot de plus au journal, ses vignettes neutres.
    page.go('banners');
    await page.settle();
    expect(page.rosterReads()).toBe(2);
    expect(page.all('#b-list .b-who > .ht').map(tileLook)).toEqual([TILE_NEUTRAL]);
    expect(page.all('#log > div')).toHaveLength(1);
  });

  it('un perso choisi dans le picker : sa fiche, son en-tête, et l’adresse qui le dit', async () => {
    const page = await character({ hash: '#character' });
    page.el('c-pick').click();
    page.all('#hp-results .hp-tile')[0].click();
    await page.settle();
    await page.settle();

    expect(page.el('hp-modal').hidden).toBe(true);
    expect(page.window.location.hash).toBe(`#character/${AER}/fiche`);
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');
    expect(page.all('#c-who .c-trait').map((t) => t.textContent)).toEqual([
      'fire',
      'striker',
      'attacker',
    ]);
    expect(page.all('#c-who .c-trait img').map((i) => i.getAttribute('src'))).toEqual([
      'https://img.test/images/ui/elem/IG_Turn_Element_Fire.webp',
      'https://img.test/images/ui/class/IG_Turn_Class_Striker.webp',
      'https://img.test/images/ui/class/CM_Sub_Class_Attacker.webp',
    ]);
    expect(page.all('#c-who .c-stars img')).toHaveLength(3);
    expect(page.all('#c-who .badge.off')[0].textContent).toBe('chaîne join');
    // La vignette du site, 56 px : le fond de sa rareté, son visage, son élément, sa classe.
    const who = page.all('#c-who > .ht')[0];
    expect(who.getAttribute('style')).toBe('--ht:56px');
    expect(
      ['.ht-bg', '.ht-face', '.ht-el img', '.ht-cls'].map((part) =>
        who.querySelector(part)?.getAttribute('src'),
      ),
    ).toEqual([
      'https://img.test/images/ui/boss/CT_Slot_Unique.webp',
      `https://img.test/images/characters/faceicon/FI_${AER}.webp`,
      'https://img.test/images/ui/boss/CT_Element_Fire.webp',
      'https://img.test/images/ui/boss/CT_Class_Striker.webp',
    ]);
    expect(page.all('#c-who .ht-n')).toEqual([]);
    expect(page.el('c-pick-label').textContent).toBe('Changer de perso');
    expect(page.el('c-bar').hidden).toBe(false);
    expect(page.count()).toBe('aucune modification');
    // « Changer de perso » rouvre le picker, l'anneau sur le perso en cours.
    page.el('c-pick').click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.all('#hp-results [aria-current="true"]').map((t) => t.dataset.id)).toEqual([AER]);
  });

  it('`#character/2000055/fiche` ouvre l’onglet sur la fiche, sans picker', async () => {
    const page = await character({ hash: `#character/${AER}/fiche` });
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.all('#tabs [data-tab="character"]')[0].getAttribute('aria-selected')).toBe('true');
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');
    expect(page.el('hp-modal')).toBeNull();
    expect(page.window.location.hash).toBe(`#character/${AER}/fiche`);
    // `#character/<id>` vaut « fiche », un sous-onglet inconnu aussi.
    const bare = await character({ hash: `#character/${AIS}` });
    expect(bare.window.location.hash).toBe(`#character/${AIS}/fiche`);
    const nope = await character({ hash: `#character/${AIS}/nope` });
    expect(nope.window.location.hash).toBe(`#character/${AIS}/fiche`);
    expect(nope.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
  });

  it('un perso que le roster ne connaît pas : le journal le dit, la page reste sans perso, sur le récap', async () => {
    const page = await character({ hash: '#character/nope' });
    expect(page.el('c-who').textContent).toBe('Aucun perso choisi.');
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain('perso inconnu : nope');
    expect(page.recap()).toHaveLength(4);
    expect(page.el('hp-modal')).toBeNull();
  });

  it('les sous-onglets : la rangée entière, Fiche montrée, tous allumés', async () => {
    const page = await character({ hash: `#character/${AER}` });
    expect(page.el('c-tabs').getAttribute('role')).toBe('tablist');
    expect(page.subs()).toEqual([
      ['Fiche', 'true', '', ''],
      ['Pros / Cons', 'false', '', ''],
      ['Synergies', 'false', '', ''],
      ['Skills', 'false', '', ''],
      ['EE', 'false', '', ''],
      ['Gear reco', 'false', '', ''],
    ]);
    expect(page.all('#c-tabs [role="tab"]').map((b) => b.getAttribute('tabindex'))).toEqual([
      '0',
      '-1',
      '-1',
      '-1',
      '-1',
      '-1',
    ]);
    expect(page.el('c-panel').getAttribute('role')).toBe('tabpanel');
    expect(page.el('c-panel').getAttribute('aria-labelledby')).toBe('c-tab-fiche');
    expect(page.el('c-tab-fiche').getAttribute('aria-controls')).toBe('c-panel');
    // Gear reco a son hôte, à côté : rien n'y est monté avant d'y venir.
    expect(page.el('c-tab-gear').getAttribute('aria-controls')).toBe('c-gear');
    expect(page.el('c-gear').getAttribute('aria-labelledby')).toBe('c-tab-gear');
    expect(page.el('c-gear').hidden).toBe(true);
    expect(page.el('c-gear').innerHTML).toBe('');
    expect(page.gearStates()).toEqual([]);
  });

  it('le clavier des sous-onglets : ← → Début Fin, les bouts se rejoignent', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.el('c-tab-fiche').focus();
    // Six sous-onglets : → avance, les bouts se rejoignent, Fin et Début y vont.
    for (const [key, to] of [
      ['ArrowRight', 'pros-cons'],
      ['ArrowRight', 'synergies'],
      ['ArrowRight', 'skills'],
      ['ArrowRight', 'ee'],
      ['ArrowRight', 'gear'],
      ['ArrowRight', 'fiche'],
      ['ArrowLeft', 'gear'],
      ['Home', 'fiche'],
      ['End', 'gear'],
      ['ArrowLeft', 'ee'],
      ['Home', 'fiche'],
    ]) {
      const event = new page.window.KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      });
      page.window.document.activeElement?.dispatchEvent(event);
      // La touche est prise (la page ne défile pas), l'onglet montré a la main.
      expect(event.defaultPrevented, key).toBe(true);
      expect(page.el(`c-tab-${to}`).getAttribute('aria-selected'), key).toBe('true');
      expect(page.window.document.activeElement?.id, key).toBe(`c-tab-${to}`);
      expect(page.window.location.hash, key).toBe(`#character/${AER}/${to}`);
    }
  });

  it('la fiche : trois cartes — Rangs, Kit, Vidéos — remplies du disque', async () => {
    const page = await character({ hash: `#character/${AER}` });
    expect(page.all('#c-panel .c-card > .card-head strong').map((s) => s.textContent)).toEqual([
      'Rangs',
      'Kit',
      'Vidéos',
    ]);
    expect(['rank', 'rankPvp', 'role'].map((f) => page.val(page.cell(f)))).toEqual([
      'A',
      'C',
      'dps',
    ]);
    expect(page.all('#c-panel label[for="c-f-rank"]')[0].textContent).toBe('Rang PvE');
    // L'icône du rang, dans le cadre du menu.
    expect(page.all('#c-panel .c-rkico')[0].getAttribute('src')).toBe(
      'https://img.test/images/ui/rank/IG_Event_Rank_A.webp',
    );
    expect(page.tiers()).toEqual([]);
    expect(page.el('c-tiers').textContent).toContain('Aucun palier');
    expect([
      page.prio('first').value,
      page.prio('second').value,
      page.prio('ultimate').value,
    ]).toEqual(['3', '2', '1']);
    expect(page.prio('first').type).toBe('number');
    expect(page.tag('free').checked).toBe(true);
    // Les tags que le jeu donne : en lecture.
    expect(page.all('#c-panel .c-derived .lbl')[0].textContent).toBe('déduits des données');
    expect(page.all('#c-panel .c-derived .badge.off').map((b) => b.textContent)).toEqual([
      'ignore-defense',
    ]);
    expect(page.all('#c-panel .c-derived input')).toEqual([]);
    // Les vidéos : la miniature, le titre, l'auteur et la date, ✕ — et le formulaire d'ajout dessous.
    expect(page.videos()).toEqual(['Slacking Surfer, Aer — Outerplane · 2025-09-22']);
    expect(page.all('#c-panel .c-videos li img')[0].getAttribute('src')).toBe(
      'https://i.ytimg.com/vi/abc/mqdefault.jpg',
    );
    expect(page.all('#c-panel .c-videos [data-act="del-video"]')).toHaveLength(1);
    expect(
      page
        .all('#c-panel [data-card="videos"] label')
        .map((l) => [l.textContent, l.getAttribute('for')]),
    ).toEqual([
      ['Chercher sur la chaîne officielle', 'c-va-q'],
      ['URL (YouTube, Twitch, Bilibili) ou id YouTube', 'c-va-url'],
    ]);

    const ais = await character({ hash: `#character/${AIS}` });
    expect(ais.all('#c-panel [data-card="videos"] .c-body > .lbl')[0].textContent).toBe(
      'aucune vidéo',
    );
    expect(ais.all('#c-panel .c-derived')[0].textContent).toBe('déduits des données— aucun');
    expect(ais.tag('free').checked).toBe(false);
    expect(ais.prio('first').value).toBe('');
  });

  it('un rang modifié : surligné comme dans Rangs, compté, pointé sur l’onglet ; remis, tout s’efface', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.pick(page.cell('rank'), 'S');

    expect(page.cell('rank').className).toBe('dirty');
    expect(page.all('#c-panel .c-rkico')[0].getAttribute('src')).toBe(
      'https://img.test/images/ui/rank/IG_Event_Rank_S.webp',
    );
    expect(page.count()).toBe('1 changement');
    expect(page.el('c-save').disabled).toBe(false);
    expect(page.el('c-reset').disabled).toBe(false);
    expect(page.all('#c-panel [data-mod="ranks"]')[0].textContent).toBe('modifié');
    expect(page.all('#c-panel [data-mod="kit"]')[0].textContent).toBe('');
    expect(page.subs()[0]).toEqual(['Fiche', 'true', '', 'dot edit']);
    // Le menu n'a pas été redessiné : il garde la main.
    page.pick(page.cell('role'), 'support');
    expect(page.count()).toBe('2 changements');

    page.pick(page.cell('rank'), 'A');
    page.pick(page.cell('role'), 'dps');
    expect(page.cell('rank').className).toBe('');
    expect(page.count()).toBe('aucune modification');
    expect(page.el('c-save').disabled).toBe(true);
    expect(page.subs()[0]).toEqual(['Fiche', 'true', '', '']);
  });

  it('un rang vidé : le cadre perd son icône', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.pick(page.cell('rankPvp'), '');
    const icon = page.cell('rankPvp').parentElement?.querySelector('.c-rkico') as unknown as {
      hidden: boolean;
    };
    expect(icon.hidden).toBe(true);
    expect(page.count()).toBe('1 changement');
  });

  it('les paliers : ceux du disque, dans l’ordre ; un palier hérité hors échelle est dit, pas édité', async () => {
    const page = await character({ hash: `#character/${AIS}` });
    expect(page.tiers()).toEqual([
      ['3', 'D', ''],
      ['9', 'B', ''],
    ]);
    expect(page.all('#c-tiers thead th').map((th) => th.textContent)).toEqual([
      'Transcendance',
      'Rang PvE',
      'Rôle',
      'Retirer',
    ]);
    expect(page.el('c-tiers').textContent).toContain(
      'Hérité hors paliers pleins, conservé tel quel : Rang Trans 5 : C.',
    );
    // Le menu d'un palier : le sien, plus ceux qui sont libres.
    expect(
      [...page.all('#c-tiers select[data-move="3"] option')].map((o) => o.textContent),
    ).toEqual(['3★', '4★', '5★']);
  });

  it('« ＋ palier » ajoute le premier palier libre ; son rang choisi, il compte', async () => {
    const page = await character({ hash: `#character/${AER}` });
    const add = () => page.all('#c-tiers [data-act="add-step"]')[0] as unknown as HTMLButtonElement;
    expect(add().textContent).toBe('＋ palier');
    add().click();
    expect(page.tiers()).toEqual([['3', '', '']]);
    // Un palier ajouté et laissé vide n'est pas un changement.
    expect(page.count()).toBe('aucune modification');

    page.pick(page.cell('rankByTranscend', '3'), 'S');
    page.pick(page.cell('roleByTranscend', '3'), 'support');
    expect(page.count()).toBe('2 changements');
    expect(page.cell('rankByTranscend', '3').className).toBe('dirty');

    add().click();
    add().click();
    add().click();
    expect(page.tiers().map(([step]) => step)).toEqual(['3', '4', '6', '9']);
    expect(add().disabled).toBe(true);
    expect(add().title).toBe('Tous les paliers sont là.');
  });

  it('changer le palier d’une ligne emmène son rang et son rôle', async () => {
    const page = await character({ hash: `#character/${AIS}` });
    page.pick(page.all('#c-tiers select[data-move="3"]')[0], '6');
    expect(page.tiers()).toEqual([
      ['6', 'D', ''],
      ['9', 'B', ''],
    ]);
    // Deux cellules : le palier quitté se vide, celui d'arrivée prend le rang.
    expect(page.count()).toBe('2 changements');
    await page.save();
    expect((page.posted()[0] as { changes: { ranks: unknown[] } }).changes.ranks).toEqual([
      { id: AIS, field: 'rankByTranscend', step: '3', from: 'D', to: '' },
      { id: AIS, field: 'rankByTranscend', step: '6', from: '', to: 'D' },
    ]);
  });

  it('✕ retire un palier : ses deux cellules se vident, la ligne s’en va', async () => {
    const page = await character({ hash: `#character/${AIS}` });
    page.all('#c-tiers [data-act="del-step"][data-step="9"]')[0].click();
    expect(page.tiers()).toEqual([['3', 'D', '']]);
    expect(page.count()).toBe('1 changement');
    // Un palier vidé à la main, lui, reste à l'écran : ✕ le retire.
    page.pick(page.cell('rankByTranscend', '3'), '');
    expect(page.tiers().map(([step]) => step)).toEqual(['3']);
    expect(page.cell('rankByTranscend', '3').className).toBe('dirty');
    expect(page.count()).toBe('2 changements');
  });

  it('une Core Fusion : pas de saisie de priorité de skills, sauf à vider celle du disque', async () => {
    const page = await character({ hash: `#character/${AER}`, coreFusion: 'vide' });
    expect(page.all('#c-panel input[data-prio]')).toEqual([]);
    expect(page.el('c-panel').textContent).toContain('Une Core Fusion monte tous ses skills');
    // Le reste de la carte Kit est là.
    expect(page.tag('free')).toBeTruthy();

    const left = await character({ hash: `#character/${AER}`, coreFusion: 'portée' });
    expect(left.all('#c-panel input[data-prio]')).toHaveLength(3);
  });

  it('une priorité saisie : surlignée, comptée UNE fois pour les trois champs', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.type(page.prio('first'), '1');
    expect(page.prio('first').classList.contains('dirty')).toBe(true);
    expect(page.count()).toBe('1 changement');
    page.type(page.prio('ultimate'), '');
    expect(page.count()).toBe('1 changement');
    expect(page.all('#c-panel [data-mod="kit"]')[0].textContent).toBe('modifié');
    // Le champ n'a pas été redessiné : la frappe garde le curseur.
    expect(page.prio('first').value).toBe('1');

    await page.save();
    expect((page.posted()[0] as { changes: unknown }).changes).toEqual({
      ranks: [],
      // Vide = non renseigné : la clé n'est pas envoyée.
      curated: { skillPriority: { first: 1, second: 2 } },
      was: page.disk.curated[AER],
    });
  });

  it('une priorité hors de 1 à 3 : l’erreur sous le champ, et rien n’est envoyé', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.type(page.prio('second'), '7');
    expect(page.prio('second').classList.contains('refused')).toBe(true);
    expect(page.all('#c-panel [data-err="skillPriority"]')[0].textContent).toBe(
      'Priorité de skills · Skill 2 : entre 1 et 3, ou vide',
    );
    expect(page.all('#c-panel [data-card="kit"]')[0].classList.contains('ko')).toBe(true);
    expect(page.subs()[0][3]).toBe('dot ko');
    expect(page.count()).toContain('1 erreur');

    await page.save();
    expect(page.posted()).toEqual([]);
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain('Rien n’est envoyé tant qu’il reste des erreurs');

    page.type(page.prio('second'), '3');
    expect(page.prio('second').classList.contains('refused')).toBe(false);
    expect(page.all('#c-panel [data-err="skillPriority"]')[0].textContent).toBe('');
    expect(page.subs()[0][3]).toBe('dot edit');
  });

  it('un tag coché ou décoché compte, et part en liste entière', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.tag('free').checked = false;
    page.fire(page.tag('free'), 'change');
    expect(page.count()).toBe('1 changement');
    await page.save();
    expect((page.posted()[0] as { changes: { curated: unknown } }).changes.curated).toEqual({
      tags: [],
    });

    const again = await character({ hash: `#character/${AER}` });
    again.tag('free').checked = false;
    again.fire(again.tag('free'), 'change');
    again.tag('free').checked = true;
    again.fire(again.tag('free'), 'change');
    expect(again.count()).toBe('aucune modification');
  });

  it('« Enregistrer » : UN envoi pour toute la fiche, puis l’état relu du disque', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      saved: (_, disk) => {
        disk[AER] = {
          ...disk[AER],
          rank: 'S',
          skillPriority: { first: 1, second: 2, ultimate: 1 },
        };
        return {
          ok: true,
          log: ['PvE : A → S', 'git : fait'],
          written: true,
          stale: false,
          refused: [],
          git: { branch: 'main', ahead: 1, behind: 0 },
        };
      },
    });
    const was = page.disk.curated[AER];
    page.pick(page.cell('rank'), 'S');
    page.type(page.prio('first'), '1');
    expect(page.count()).toBe('2 changements');
    const before = page.states();
    await page.save();

    expect(page.posted()).toEqual([
      {
        id: AER,
        changes: {
          ranks: [{ id: AER, field: 'rank', from: 'A', to: 'S' }],
          curated: { skillPriority: { first: 1, second: 2, ultimate: 1 } },
          was,
        },
      },
    ]);
    expect(page.states()).toBe(before + 1);
    expect(page.val(page.cell('rank'))).toBe('S');
    expect(page.cell('rank').className).toBe('');
    expect(page.prio('first').classList.contains('dirty')).toBe(false);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[0][3]).toBe('');
    expect(page.el('c-save').classList.contains('busy')).toBe(false);
    // Le compte de « Pousser » suit, par `post`.
    expect(page.el('push-count').textContent).toBe('1');
  });

  it('une cellule refusée : elle montre le disque, cerclée, son refus dessous ; le reste est parti', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      saved: (_, disk) => {
        // Quelqu'un avait posé B entre-temps ; le rôle, lui, est écrit.
        disk[AER] = { ...disk[AER], rank: 'B', role: 'support' };
        return {
          ok: false,
          log: ['REFUSÉ', 'git : fait'],
          written: true,
          stale: false,
          refused: [{ field: 'rank', reason: 'la page avait « A », le disque porte « B »' }],
        };
      },
    });
    page.pick(page.cell('rank'), 'S');
    page.pick(page.cell('role'), 'support');
    await page.save();

    expect(page.val(page.cell('rank'))).toBe('B');
    expect(page.cell('rank').className).toBe('refused');
    expect(page.all('#c-panel [data-err="rank"]')[0].textContent).toBe(
      'la page avait « A », le disque porte « B »',
    );
    expect(page.all('#c-panel [data-card="ranks"]')[0].classList.contains('ko')).toBe(true);
    expect(page.all('#c-panel [data-ko="ranks"]')[0].textContent).toBe('refusé');
    expect(page.val(page.cell('role'))).toBe('support');
    expect(page.cell('role').className).toBe('');
    expect(page.count()).toBe('1 refus');
    expect(page.subs()[0][3]).toBe('dot ko');
    // Y retoucher lève le refus.
    page.pick(page.cell('rank'), 'S');
    expect(page.cell('rank').className).toBe('dirty');
    expect(page.all('#c-panel [data-err="rank"]')[0].textContent).toBe('');
    expect(page.subs()[0][3]).toBe('dot edit');
  });

  it('un palier refusé : cerclé, et dit sous la table', async () => {
    const page = await character({
      hash: `#character/${AIS}`,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ field: 'rankByTranscend', step: '9', reason: 'le disque porte « B »' }],
      }),
    });
    page.pick(page.cell('rankByTranscend', '9'), 'S');
    await page.save();
    expect(page.cell('rankByTranscend', '9').className).toBe('refused');
    expect(page.val(page.cell('rankByTranscend', '9'))).toBe('B');
    expect(page.all('#c-panel [data-err="tiers"]')[0].textContent).toBe(
      '6★ · Rang : le disque porte « B »',
    );
  });

  it('`stale` : le disque avait changé sous un champ — la saisie reste, « Recharger » montre le disque', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      saved: (_, disk) => {
        disk[AER] = { ...disk[AER], skillPriority: { first: 2, second: 2, ultimate: 2 } };
        return {
          ok: false,
          log: ['REFUSÉ'],
          written: false,
          stale: true,
          refused: [{ field: 'skillPriority', reason: 'le disque a changé depuis le chargement' }],
        };
      },
    });
    page.type(page.prio('first'), '1');
    await page.save();

    expect(page.prio('first').value).toBe('1');
    expect(page.prio('first').classList.contains('refused')).toBe(true);
    expect(page.all('#c-panel [data-err="skillPriority"]')[0].textContent).toBe(
      'le disque a changé depuis le chargement',
    );
    expect(page.all('#c-bar .stale-note')).toHaveLength(1);
    expect(page.el('c-save').disabled).toBe(false);
    // Renvoyée telle quelle : refusée encore, un seul avis.
    await page.save();
    expect(page.prio('first').value).toBe('1');
    expect(page.all('#c-bar .stale-note')).toHaveLength(1);

    page.all('.stale-note [data-act="stale-reload"]')[0].click();
    await page.settle();
    expect(page.prio('first').value).toBe('2');
    expect(page.all('.stale-note')).toEqual([]);
    expect(page.el('c-save').disabled).toBe(true);
  });

  it('un champ hors rangs refusé sans que le disque ait bougé garde sa saisie', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ field: 'skillPriority', reason: 'refus du store' }],
      }),
    });
    page.type(page.prio('first'), '1');
    await page.save();
    expect(page.prio('first').value).toBe('1');
    expect(page.prio('first').classList.contains('dirty')).toBe(true);
    expect(page.prio('first').classList.contains('refused')).toBe(true);
    expect(page.count()).toBe('1 changement1 refus');
  });

  it('« Annuler » relit le disque : la saisie et les paliers ajoutés s’en vont', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.pick(page.cell('rank'), 'S');
    page.type(page.prio('first'), '1');
    page.all('#c-tiers [data-act="add-step"]')[0].click();
    const before = page.states();
    page.el('c-reset').click();
    await page.settle();
    await page.settle();

    expect(page.states()).toBe(before + 1);
    expect(page.val(page.cell('rank'))).toBe('A');
    expect(page.prio('first').value).toBe('3');
    expect(page.tiers()).toEqual([]);
    expect(page.count()).toBe('aucune modification');
    expect(page.posted()).toEqual([]);
  });

  it('`dirty` et `canLeave` : des changements en attente retiennent l’onglet, sur confirmation', async () => {
    const page = await character({ hash: `#character/${AER}` });
    const leave = () => page.all('#tabs [data-tab="effects"]')[0].click();
    const unload = () => {
      const event = new page.window.Event('beforeunload', { cancelable: true });
      (page.window.onbeforeunload as unknown as (e: unknown) => void)(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);

    page.pick(page.cell('rank'), 'S');
    expect(unload()).toBe(true);
    page.confirm.mockReturnValueOnce(false);
    leave();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.confirm).toHaveBeenLastCalledWith(
      '1 changement non enregistré sur Aer. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.',
    );

    leave();
    expect(page.el('tab-character').hidden).toBe(true);
    // Revenu, la saisie est toujours là — et la fiche n'a pas été relue par-dessus.
    const before = page.states();
    page.all('#tabs [data-tab="character"]')[0].click();
    await page.settle();
    expect(page.states()).toBe(before);
    expect(page.cell('rank').value).toBe('S');
    expect(page.window.location.hash).toBe(`#character/${AER}/fiche`);
  });

  it('revenir sur l’onglet sans rien en attente relit la fiche : un rang a pu changer dans Rangs', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.all('#tabs [data-tab="effects"]')[0].click();
    expect(page.confirm).not.toHaveBeenCalled();
    page.disk.curated[AER] = { ...page.disk.curated[AER], rank: 'E' };
    page.all('#tabs [data-tab="character"]')[0].click();
    await page.settle();
    await page.settle();
    expect(page.val(page.cell('rank'))).toBe('E');
    expect(page.count()).toBe('aucune modification');
  });

  it('changer de perso avec des changements en attente : sur confirmation, sinon le picker reste', async () => {
    const page = await character({ hash: `#character/${AER}` });
    page.pick(page.cell('rank'), 'S');
    page.el('c-pick').click();
    const other = () => page.all('#hp-results .hp-tile').find((t) => t.dataset.id === AIS)!;

    page.confirm.mockReturnValueOnce(false);
    other().click();
    expect(page.confirm).toHaveBeenLastCalledWith(
      'Abandonner 1 changement non enregistré sur Aer ?',
    );
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');

    other().click();
    await page.settle();
    await page.settle();
    expect(page.el('hp-modal').hidden).toBe(true);
    expect(page.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    expect(page.count()).toBe('aucune modification');
    expect(page.window.location.hash).toBe(`#character/${AIS}/fiche`);
    // Le même perso recliqué : le picker se ferme, rien n'est relu.
    const before = page.states();
    page.el('c-pick').click();
    other().click();
    await page.settle();
    expect(page.el('hp-modal').hidden).toBe(true);
    expect(page.states()).toBe(before);
  });

  // ------------------------------------------------ la carte Vidéos, éditable
  const SURF_ID = 'aaaaaaaaaaa';
  /** YouTube factice : une vidéo par URL collée, son id pris à la fin. */
  const youtube = (input: string) => ({
    video: {
      platform: 'youtube',
      id: input.slice(-11),
      title: `Video ${input.slice(-11)}`,
      author: 'OUTERPLANE',
      uploadDate: '2026-10-01T09:00:00Z',
    },
  });

  it('« ＋ vidéo » par URL : les métadonnées lues du serveur, l’entrée posée en fin de liste, comptée — et rien d’écrit avant « Enregistrer »', async () => {
    const page = await character({ hash: `#character/${AER}`, resolved: youtube });
    page.type(page.va('url'), ` https://youtu.be/${SURF_ID} `);
    page.va('add').click();
    await page.settle();
    await page.settle();
    // Une LECTURE : la route des métadonnées, pas l'enregistrement.
    expect(page.resolved()).toEqual([{ input: `https://youtu.be/${SURF_ID}` }]);
    expect(page.posted()).toEqual([]);
    expect(page.videos()).toEqual([
      'Slacking Surfer, Aer — Outerplane · 2025-09-22',
      `Video ${SURF_ID} — OUTERPLANE · 2026-10-01`,
    ]);
    // La nouvelle porte le filet des lignes modifiées, pas celle du disque.
    expect(page.all('#c-panel .c-videos li').map((li) => li.className)).toEqual(['', 'dirty']);
    expect(page.all('#c-panel [data-card="videos"] .badge.off')[0].textContent).toBe('2');
    expect(page.all('#c-panel [data-mod="videos"]')[0].textContent).toBe('modifié');
    expect(page.count()).toBe('1 changement');
    expect(page.subs()[0][3]).toBe('dot edit');
    // Le champ est vidé, prêt pour la suivante.
    expect(page.va('url').value).toBe('');

    await page.save();
    const sent = page.posted()[0] as {
      changes: { curated: { videos: unknown[] }; was: Curated };
    };
    expect(Object.keys(sent.changes.curated)).toEqual(['videos']);
    expect(sent.changes.curated.videos).toEqual([
      curated()[AER].videos![0],
      {
        platform: 'youtube',
        id: SURF_ID,
        title: `Video ${SURF_ID}`,
        author: 'OUTERPLANE',
        uploadDate: '2026-10-01T09:00:00Z',
      },
    ]);
    expect(sent.changes.was.videos).toEqual(curated()[AER].videos);
  });

  it('✕ retire une vidéo : comptée, envoyée ; rajoutée, la liste du disque revient et plus rien n’attend', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      resolved: () => ({ video: { ...curated()[AER].videos![0] } }),
      saved: (_body, disk) => {
        disk[AER] = { ...disk[AER], videos: [] };
        return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
      },
    });
    page.all('#c-panel [data-act="del-video"]')[0].click();
    expect(page.videos()).toEqual([]);
    expect(page.count()).toBe('1 changement');
    // La même, rajoutée : c'est le disque.
    page.type(page.va('url'), 'abc');
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.videos()).toEqual(['Slacking Surfer, Aer — Outerplane · 2025-09-22']);
    expect(page.count()).toBe('aucune modification');
    expect(page.el('c-save').disabled).toBe(true);

    page.all('#c-panel [data-act="del-video"]')[0].click();
    await page.save();
    expect((page.posted()[0] as { changes: { curated: unknown } }).changes.curated).toEqual({
      videos: [],
    });
    // Enregistré : le disque relu ne porte plus de vidéo, plus rien n'attend.
    expect(page.videos()).toEqual([]);
    expect(page.count()).toBe('aucune modification');
  });

  it('un doublon, une URL vide, un refus du serveur : dits sous le formulaire, la liste ne bouge pas', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      resolved: (input) =>
        input === 'nope'
          ? { error: 'pas un id YouTube : nope' }
          : { video: { id: 'abc', title: 'Dup' } },
    });
    page.va('add').click();
    await page.settle();
    expect(page.vaErr()).toBe('URL ou id requis.');
    // L'id nu d'une vidéo de la liste : refusé sans rien demander au serveur.
    page.type(page.va('url'), 'abc');
    page.va('add').click();
    await page.settle();
    expect(page.vaErr()).toBe('Déjà dans la liste.');
    expect(page.resolved()).toEqual([]);
    // Son URL : le serveur rend l'id, la page reconnaît le doublon.
    page.type(page.va('url'), 'https://youtu.be/xxxxxxxxabc');
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.vaErr()).toBe('Vidéo refusée : déjà dans la liste (Dup)');
    page.type(page.va('url'), 'nope');
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.vaErr()).toBe('Vidéo refusée : pas un id YouTube : nope');
    // La saisie refusée reste dans le champ, à corriger.
    expect(page.va('url').value).toBe('nope');
    expect(page.videos()).toHaveLength(1);
    expect(page.count()).toBe('aucune modification');
  });

  /** Twitch et Bilibili factices : la plateforme et l'id de l'URL, le titre SAISI — comme le serveur. */
  const hosted = (input: string, title?: string) => {
    if (!title) return { error: 'titre requis pour une vidéo Twitch ou Bilibili' };
    return {
      video: {
        platform: input.includes('twitch') ? 'twitch' : 'bilibili',
        id: input.split('/').pop(),
        title,
      },
    };
  };

  it('une URL Twitch ou Bilibili : le champ « Titre » apparaît, obligatoire ; la vidéo se pose avec le badge de sa plateforme, sans miniature', async () => {
    const page = await character({ hash: `#character/${AER}`, resolved: hosted });
    const labels = () => page.all('#c-va label').map((l) => l.textContent);
    // YouTube, ou rien : pas de titre à saisir.
    expect(page.va('title')).toBeUndefined();
    page.type(page.va('url'), `https://youtu.be/${SURF_ID}`);
    expect(page.va('title')).toBeUndefined();
    // Une URL Twitch : le champ vient, la saisie de l'URL reste — et repart avec elle.
    page.type(page.va('url'), 'https://www.twitch.tv/videos/2222222222');
    expect(labels()).toEqual([
      'Chercher sur la chaîne officielle',
      'URL (YouTube, Twitch, Bilibili) ou id YouTube',
      'Titre',
    ]);
    expect(page.va('title').id).toBe('c-va-title');
    expect(page.va('url').value).toBe('https://www.twitch.tv/videos/2222222222');
    expect(page.window.document.activeElement).toBe(page.va('url'));
    page.type(page.va('url'), 'abc');
    expect(page.va('title')).toBeUndefined();

    // Sans titre : refusé sous le formulaire, rien n'est demandé au serveur.
    page.type(page.va('url'), 'https://www.twitch.tv/videos/2222222222');
    page.type(page.va('title'), '   ');
    page.va('add').click();
    await page.settle();
    expect(page.vaErr()).toBe('Titre requis pour une vidéo Twitch ou Bilibili.');
    expect(page.resolved()).toEqual([]);
    expect(page.window.document.activeElement).toBe(page.va('title'));
    expect(page.videos()).toHaveLength(1);

    // Le titre saisi part avec l'URL ; la vidéo rendue est posée, comptée.
    page.type(page.va('title'), ' Guild Raid VOD ');
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.resolved()).toEqual([
      { input: 'https://www.twitch.tv/videos/2222222222', title: 'Guild Raid VOD' },
    ]);
    expect(page.vaErr()).toBe('');
    // Le formulaire est vidé : le champ « Titre » repart avec l'URL.
    expect(page.va('url').value).toBe('');
    expect(page.va('title')).toBeUndefined();

    page.type(page.va('url'), 'https://www.bilibili.com/video/BV11EXHBNEt2');
    page.type(page.va('title'), '异域战记');
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.videos()).toEqual([
      'Slacking Surfer, Aer — Outerplane · 2025-09-22',
      'Guild Raid VOD — ',
      '异域战记 — ',
    ]);
    // Le badge dit la plateforme — rien pour YouTube ; la miniature n'existe que pour YouTube.
    const rows = page.all('#c-panel .c-videos li');
    expect(rows.map((li) => li.querySelector('.badge')?.textContent)).toEqual([
      undefined,
      'twitch',
      'bilibili',
    ]);
    expect(rows.map((li) => li.querySelectorAll('img').length)).toEqual([1, 0, 0]);
    expect(page.count()).toBe('2 changements');

    await page.save();
    const sent = page.posted()[0] as { changes: { curated: { videos: object[] } } };
    // Ni auteur ni date : YouTube seul les rend.
    expect(sent.changes.curated.videos.slice(1)).toEqual([
      { platform: 'twitch', id: '2222222222', title: 'Guild Raid VOD' },
      { platform: 'bilibili', id: 'BV11EXHBNEt2', title: '异域战记' },
    ]);
    expect(sent.changes.curated.videos.slice(1).map((v) => Object.keys(v))).toEqual([
      ['platform', 'id', 'title'],
      ['platform', 'id', 'title'],
    ]);
  });

  it('« Chercher sur la chaîne officielle » : les candidats en cartes, « choisir » pose l’id ; celui de la liste n’est pas proposé', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      found: () => ({
        candidates: [
          {
            id: 'abc',
            title: 'Slacking Surfer, Aer',
            author: 'OUTERPLANE',
            uploadDate: '2025-09-22T10:00:00Z',
          },
          {
            id: SURF_ID,
            title: 'Aer <PV>',
            author: 'OUTERPLANE',
            uploadDate: '2026-10-01T09:00:00Z',
          },
        ],
      }),
      resolved: youtube,
    });
    expect(page.va('search').disabled).toBe(false);
    // Rien à chercher : rien n'est demandé.
    page.va('search').click();
    await page.settle();
    expect(page.searched()).toEqual([]);
    page.type(page.va('q'), ' Aer & co ');
    page.va('search').click();
    await page.settle();
    await page.settle();
    expect(page.searched()).toEqual(['/api/youtube?q=Aer%20%26%20co']);
    const cands = page.all('#c-va .va-cand');
    expect(cands.map((c) => c.querySelector('strong')?.textContent)).toEqual([
      'Slacking Surfer, Aer',
      'Aer <PV>',
    ]);
    expect(cands[1].querySelector('span')?.textContent).toBe('OUTERPLANE · 2026-10-01');
    expect(cands[1].querySelector('img')?.getAttribute('src')).toBe(
      `https://i.ytimg.com/vi/${SURF_ID}/mqdefault.jpg`,
    );
    // Celle que le perso a déjà : dite, sans bouton.
    expect(cands[0].querySelector('.badge')?.textContent).toBe('déjà dans la liste');
    expect(cands[0].querySelector('[data-va="pick"]')).toBeNull();
    // La recherche saisie survit au redessin.
    expect(page.va('q').value).toBe(' Aer & co ');

    (cands[1].querySelector('[data-va="pick"]') as unknown as HTMLElement).click();
    expect(page.va('url').value).toBe(SURF_ID);
    expect(page.all('#c-va .va-cand')).toEqual([]);
    page.va('add').click();
    await page.settle();
    await page.settle();
    expect(page.resolved()).toEqual([{ input: SURF_ID }]);
    expect(page.videos()).toHaveLength(2);
  });

  it('sans clé YouTube la recherche est grisée, et dit pourquoi ; un refus de la recherche se lit sous le formulaire', async () => {
    const off = await character({ hash: `#character/${AER}`, noYoutube: true });
    expect(off.va('search').disabled).toBe(true);
    expect(off.va('q').disabled).toBe(true);
    expect(off.va('search').title).toContain('YOUTUBE_API_KEY absente');
    // L'URL reste saisissable : c'est le serveur qui répondra.
    expect(off.va('url').disabled).toBe(false);

    const down = await character({
      hash: `#character/${AER}`,
      found: () => ({ ok: false, log: ['Error: YouTube API 403 : quotaExceeded'] }),
    });
    down.type(down.va('q'), 'Aer');
    down.va('search').click();
    await down.settle();
    await down.settle();
    expect(down.vaErr()).toBe('Recherche refusée : Error: YouTube API 403 : quotaExceeded');
    expect(down.all('#c-va .va-cand')).toEqual([]);
  });

  it('un autre perso : ses vidéos, et un formulaire vide — une vidéo refusée par le serveur garde sa saisie, cerclée', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      resolved: youtube,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ field: 'videos', reason: '« aaaaaaaaaaa » est en double' }],
      }),
    });
    page.type(page.va('url'), SURF_ID);
    page.va('add').click();
    await page.settle();
    await page.settle();
    await page.save();
    // Le refus se lit sur la carte Vidéos, pas sur celle des rangs ; la saisie reste.
    expect(page.all('#c-panel [data-ko="videos"]')[0].textContent).toBe('refusé');
    expect(page.all('#c-panel [data-ko="ranks"]')[0].textContent).toBe('');
    expect(page.all('#c-panel [data-err="videos"]')[0].textContent).toBe(
      '« aaaaaaaaaaa » est en double',
    );
    expect(page.videos()).toHaveLength(2);
    expect(page.count()).toContain('1 changement');

    page.type(page.va('q'), 'Aer');
    page.el('c-pick').click();
    page
      .all('#hp-results .hp-tile')
      .find((t) => t.dataset.id === AIS)!
      .click();
    await page.settle();
    await page.settle();
    expect(page.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    expect(page.videos()).toEqual([]);
    expect(page.va('q').value).toBe('');
    expect(page.count()).toBe('aucune modification');
  });

  // ------------------------------------------- « Pros / Cons » et « Synergies »
  const PROS = `#character/${AER}/pros-cons`;
  /** Un traducteur factice : chaque langue rend son code devant l'anglais. */
  const deepl = (texts: string[]) => ({
    results: texts.map((t) =>
      Object.fromEntries(['jp', 'kr', 'zh', 'fr', 'es'].map((l) => [l, `${l}:${t}`])),
    ),
    provider: 'deepl',
  });

  it('`#character/2000055/pros-cons` : une carte par colonne — le rendu du site, UN texte anglais (une ligne = un pro), UN aperçu pour l’onglet', async () => {
    const page = await character({ hash: PROS });
    expect(page.window.location.hash).toBe(PROS);
    expect(page.subs().map((t) => t.slice(0, 2))).toEqual([
      ['Fiche', 'false'],
      ['Pros / Cons', 'true'],
      ['Synergies', 'false'],
      ['Skills', 'false'],
      ['EE', 'false'],
      ['Gear reco', 'false'],
    ]);
    expect(page.all('#c-panel .c-card > .card-head strong').map((h) => h.textContent)).toEqual([
      'Pros',
      'Cons',
    ]);
    expect(page.all('#c-panel [data-n]').map((b) => b.textContent)).toEqual(['2', '1']);
    expect(page.all('#c-panel .c-card > .card-head .lbl').map((l) => l.textContent)).toEqual([
      'une ligne par pro ; dans chaque langue, la ligne i traduit le pro i',
      'une ligne par con ; dans chaque langue, la ligne i traduit le con i',
    ]);
    // L'anglais : une textarea par colonne, une ligne par pro.
    expect(page.colText('pros')).toBe(`${BEACH.en}\nstrong`);
    expect(page.colText('cons')).toBe('slow');
    expect(page.col('pros').getAttribute('aria-label')).toBe(
      'Pros, en anglais — une ligne par pro',
    );
    expect(page.col('pros').getAttribute('rows')).toBe('3');
    expect(page.col('cons').getAttribute('placeholder')).toBe('Un con par ligne');
    // Plus de « ＋ pro » ni de ✕ : une ligne s'ajoute ou se retire dans le texte.
    expect(page.all('#c-panel [data-act="add-line"], #c-panel [data-act="del-line"]')).toEqual([]);
    expect(page.count()).toBe('aucune modification');

    // En tête, le rendu du site : la puce du composant, puis l'aperçu de la
    // ligne — UNE requête pour tout l'onglet, pros et cons, dans la langue de la savebar.
    expect(page.previews()).toEqual([{ texts: [BEACH.en, 'strong', 'slow'], lang: 'en' }]);
    expect(page.all('#c-panel .c-view').map((v) => v.className)).toEqual([
      'c-view pros',
      'c-view cons',
    ]);
    expect(page.rendered('pros')).toEqual([
      ['+', 'Strips buffs with BT_REMOVE_BUFF (en)'],
      ['+', 'strong'],
    ]);
    expect(page.rendered('cons')).toEqual([['−', 'slow']]);
    const pv = page.view('pros')[0].querySelector('[data-pv]') as unknown as HTMLElement;
    expect(pv.dataset.pv).toBe('pros:0');
    expect(pv.querySelector('.pv-seg.text-buff .pv-u')?.textContent).toBe('BT_REMOVE_BUFF (en)');
    expect(pv.classList.contains('busy')).toBe(false);

    // Le groupe des langues : dans la savebar, `en` d'office ; absent de « Fiche ».
    expect(page.el('c-pv-lang').hidden).toBe(false);
    expect(
      page.all('#c-pv-lang button').map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    ).toEqual([
      ['en', 'true'],
      ['fr', 'false'],
      ['es', 'false'],
      ['jp', 'false'],
      ['kr', 'false'],
      ['zh', 'false'],
    ]);
    page.sub('fiche');
    expect(page.el('c-pv-lang').hidden).toBe(true);
    expect(page.window.location.hash).toBe(`#character/${AER}/fiche`);
    // Revenu, l'onglet se redessine sur le rendu reçu : la même requête ne repart pas.
    page.sub('pros-cons');
    await page.settle();
    expect(page.previews()).toHaveLength(1);
    expect(page.rendered('pros')[0][1]).toBe('Strips buffs with BT_REMOVE_BUFF (en)');
  });

  it('pendant que l’aperçu court, le rendu précédent reste, atténué ; une ligne nouvelle montre son texte brut', async () => {
    const page = await character({ hash: PROS });
    const pv = (i: number) =>
      page.view('pros')[i].querySelector('[data-pv]') as unknown as HTMLElement;
    expect(pv(1).textContent).toBe('strong');
    const release = page.hold();
    page.type(page.col('pros'), `${BEACH.en}\nstronger\nGrants {B/BT_ADDITIVE_TURN}`);
    // Le rendu suit la frappe : le rang retouché garde son rendu, le rang nouveau son brut.
    expect(pv(1).textContent).toBe('strong');
    expect(pv(2).textContent).toBe('Grants {B/BT_ADDITIVE_TURN}');
    expect(pv(2).classList.contains('busy')).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(page.previews()).toHaveLength(2);
    expect(pv(1).classList.contains('busy')).toBe(true);
    expect(pv(1).textContent).toBe('strong');
    release();
    await page.settle();
    expect(pv(1).classList.contains('busy')).toBe(false);
    expect(pv(1).textContent).toBe('stronger');
    expect(pv(2).textContent).toBe('Grants BT_ADDITIVE_TURN (en)');
  });

  it('une ligne = un pro : les lignes vides ignorées, le compte et le rendu suivent la frappe, l’aperçu part 400 ms après, en UNE requête', async () => {
    const page = await character({ hash: PROS });
    const before = page.previews().length;
    page.type(page.col('pros'), `${BEACH.en}\nstrong\n\nGra`);
    await vi.advanceTimersByTimeAsync(300);
    const typed = `${BEACH.en}\nstrong\n\nGrants {B/Foo} and {B/BT_ADDITIVE_TURN}\n`;
    page.type(page.col('pros'), typed);
    expect(page.all('#c-panel [data-n]').map((b) => b.textContent)).toEqual(['3', '1']);
    expect(page.view('pros').map((li) => li.classList.contains('dirty'))).toEqual([
      false,
      false,
      true,
    ]);
    expect(page.count()).toBe('1 changement');
    expect(page.all('#c-panel [data-mod="pros"]')[0].textContent).toBe('modifié');
    expect(page.all('#c-panel [data-mod="cons"]')[0].textContent).toBe('');
    expect(page.subs().map((t) => t[3])).toEqual(['', 'dot edit', '', '', '', '']);
    await vi.advanceTimersByTimeAsync(399);
    expect(page.previews()).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(1);
    await page.settle();
    expect(page.previews()).toHaveLength(before + 1);
    expect(page.previews().at(-1)).toEqual({
      texts: [BEACH.en, 'strong', 'Grants {B/Foo} and {B/BT_ADDITIVE_TURN}', 'slow'],
      lang: 'en',
    });
    // Un tag que le site ne résout pas sort en ROUGE, comme dans Gear reco.
    expect(page.text(page.view('pros')[2], '[data-pv] .pv-unknown')).toBe('{B/Foo}');
    expect(page.rendered('pros')[2]).toEqual(['+', 'Grants {B/Foo} and BT_ADDITIVE_TURN (en)']);
    // La frappe n'a pas redessiné la textarea : elle garde la main et son texte, lignes vides comprises.
    expect(page.col('pros').value).toBe(typed);
    // La ligne effacée : plus rien en attente.
    page.type(page.col('pros'), `${BEACH.en}\nstrong\n`);
    expect(page.count()).toBe('aucune modification');
    expect(page.view('pros')).toHaveLength(2);
  });

  it('les traductions, repliées : une textarea par langue, ligne à ligne — l’anglais en placeholder, « 1 / 2 » dessous, « à retraduire » par rang', async () => {
    const page = await character({ hash: PROS });
    const card = page.all('#c-panel [data-card="pros"]')[0];
    const fold = card.querySelector('details') as unknown as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(fold.dataset.fold).toBe('pros');
    expect(page.text(card, 'summary .btn')).toBe('Traductions (5)');
    // Les langues complètes : aucune — « strong » n'est traduit nulle part.
    expect(page.text(card, '[data-tally]')).toBe('0 / 5');
    expect(page.all('#c-panel [data-card="pros"] .c-trs label').map((l) => l.textContent)).toEqual([
      'fr',
      'es',
      'jp',
      'kr',
      'zh',
    ]);
    expect(page.colText('pros', 'fr')).toBe(BEACH.fr);
    expect(page.col('pros', 'fr').getAttribute('placeholder')).toBe(`${BEACH.en}\nstrong`);
    expect(page.text(card, '[data-tc="fr"]')).toBe('1 / 2');
    expect(page.text(card, '[data-over="fr"]')).toBe('');
    expect(page.text(card, '[data-stale]')).toBe('');

    // L'anglais du rang 1 retouché : ses traductions datent d'un autre texte.
    page.type(page.col('pros'), 'Removes buffs with {D/BT_REMOVE_BUFF}\nstrong');
    expect(page.text(card, '[data-stale]')).toBe('à retraduire');
    expect(card.querySelector('[data-stale]')?.className).toBe('badge warn');
    expect(page.col('pros', 'fr').placeholder).toBe(
      'Removes buffs with {D/BT_REMOVE_BUFF}\nstrong',
    );
    // Remis, plus rien ; le rang 2, sans traduction, n'a jamais rien à retraduire.
    page.type(page.col('pros'), `${BEACH.en}\nstronger`);
    expect(page.text(card, '[data-stale]')).toBe('');
    expect(page.count()).toBe('1 changement');

    // Réordonner l'anglais : les traductions SUIVENT leur ligne — rien à retraduire.
    page.type(page.col('pros'), `stronger\n${BEACH.en}`);
    expect(page.text(card, '[data-stale]')).toBe('');
    expect(page.col('pros', 'fr').value).toBe(`\n${BEACH.fr}`);
    expect(page.text(card, '[data-tc="fr"]')).toBe('1 / 2');
    expect(page.view('pros').map((li) => li.classList.contains('dirty'))).toEqual([true, true]);
    expect(page.count()).toBe('2 changements');
    page.type(page.col('pros'), `${BEACH.en}\nstronger`);
    expect(page.col('pros', 'fr').value).toBe(BEACH.fr);

    // Une traduction se retouche à la main, ligne à ligne : la ligne 2 va au rang 2.
    page.type(page.col('pros', 'fr'), 'Retire {D/BT_REMOVE_BUFF}\nplus fort');
    expect(page.text(card, '[data-tc="fr"]')).toBe('2 / 2');
    // Le français est complet : une langue sur cinq.
    expect(page.text(card, '[data-tally]')).toBe('1 / 5');
    expect(page.count()).toBe('2 changements');
    // Un rang laissé vide dit « pas traduit » là ; la ligne suivante reste à sa place.
    page.type(page.col('cons'), 'slow\nweak');
    page.type(page.col('cons', 'fr'), '\nfaible');
    expect(page.text(page.all('#c-panel [data-card="cons"]')[0], '[data-tc="fr"]')).toBe('1 / 2');
    expect(page.count()).toBe('3 changements');
    await page.save();
    const sent = (page.posted()[0] as { changes: { curated: { prosCons: Curated['prosCons'] } } })
      .changes.curated;
    expect(sent).toEqual({
      prosCons: {
        pros: [
          { ...BEACH, fr: 'Retire {D/BT_REMOVE_BUFF}' },
          { en: 'stronger', fr: 'plus fort' },
        ],
        cons: [{ en: 'slow' }, { en: 'weak', fr: 'faible' }],
      },
    });
    // Les langues du disque gardent leur ordre dans le fichier.
    expect(Object.keys(sent.prosCons?.pros?.[0] ?? {})).toEqual(Object.keys(BEACH));
  });

  it('une traduction qui a PLUS de lignes que l’anglais : dit en ambre sous elle, sous la carte, et rien ne part', async () => {
    const page = await character({ hash: PROS });
    const card = page.all('#c-panel [data-card="cons"]')[0];
    page.type(page.col('cons', 'fr'), 'lent\nfragile');
    expect(page.text(card, '[data-over="fr"]')).toBe('2 lignes, l’anglais en a 1');
    expect(card.querySelector('[data-over="fr"]')?.className).toBe('badge warn');
    expect(page.text(card, '[data-tc="fr"]')).toBe('1 / 1');
    expect(page.text(card, '.c-err')).toBe('Cons · fr : 2 lignes, l’anglais en a 1');
    expect(card.classList.contains('ko')).toBe(true);
    expect(page.all('#c-panel [data-ko="cons"]')[0].textContent).toBe('refusé');
    expect(page.count()).toBe('2 changements1 erreurCons · fr : 2 lignes, l’anglais en a 1');
    expect(page.subs()[1][3]).toBe('dot ko');
    // Le rendu ne montre que les rangs de l'anglais.
    expect(page.view('cons')).toHaveLength(1);
    page.el('c-save').click();
    await page.settle();
    expect(page.posted()).toEqual([]);
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain('Rien n’est envoyé tant qu’il reste des erreurs');
    // L'anglais rattrape : plus d'écart, et la ligne part à son rang.
    page.type(page.col('cons'), 'slow\nfrail');
    expect(page.text(card, '[data-over="fr"]')).toBe('');
    expect(page.text(card, '.c-err')).toBe('');
    expect(card.classList.contains('ko')).toBe(false);
    expect(page.count()).toBe('2 changements');
    await page.save();
    const sent = (page.posted()[0] as { changes: { curated: { prosCons: Curated['prosCons'] } } })
      .changes.curated;
    expect(sent.prosCons?.cons).toEqual([
      { en: 'slow', fr: 'lent' },
      { en: 'frail', fr: 'fragile' },
    ]);
  });

  it('la langue de l’aperçu : un clic dans la savebar, la requête part aussitôt — une langue absente se replie sur l’anglais', async () => {
    const page = await character({ hash: PROS });
    const fr = page.all('#c-pv-lang button[data-lang="fr"]')[0];
    fr.click();
    await page.settle();
    expect(fr.getAttribute('aria-pressed')).toBe('true');
    expect(page.all('#c-pv-lang button[data-lang="en"]')[0].getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(page.previews().at(-1)).toEqual({ texts: [BEACH.fr, 'strong', 'slow'], lang: 'fr' });
    expect(page.rendered('pros')).toEqual([
      ['+', 'Retire les buffs avec BT_REMOVE_BUFF (fr)'],
      ['+', 'strong'],
    ]);
    // Une traduction tapée : le rang garde son rendu jusqu'à l'aperçu suivant, qui la montre.
    page.type(page.col('pros', 'fr'), `${BEACH.fr}\nfort`);
    expect(page.rendered('pros')[1]).toEqual(['+', 'strong']);
    await page.preview();
    expect(page.previews().at(-1)).toEqual({ texts: [BEACH.fr, 'fort', 'slow'], lang: 'fr' });
    expect(page.rendered('pros')[1]).toEqual(['+', 'fort']);
    // La langue vaut pour toute la fiche : Synergies la garde.
    page.sub('synergies');
    expect(page.all('#c-pv-lang button[data-lang="fr"]')[0].getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('une ligne que le disque sait en retard : « à retraduire » dès le chargement, même déplacée ; « Traduire » la réécrit', async () => {
    const page = await character({
      hash: PROS,
      translated: deepl,
      late: [[String(BEACH.en), 'fr', String(BEACH.fr)]],
    });
    const badge = () => page.text(page.all('#c-panel [data-card="pros"]')[0], '[data-stale]');
    expect(badge()).toBe('à retraduire');
    expect(page.count()).toBe('aucune modification');
    page.type(page.col('pros'), `new\n${BEACH.en}`);
    expect(page.col('pros', 'fr').value).toBe(`\n${BEACH.fr}`);
    expect(badge()).toBe('à retraduire');
    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.colText('pros', 'fr')).toBe(`fr:new\nfr:${BEACH.en}`);
    expect(badge()).toBe('');
  });

  it('« Traduire » : les lignes périmées ou pas encore traduites, d’UN appel — leurs cinq langues ÉCRASÉES, la colonne dépliée', async () => {
    const page = await character({ hash: PROS, translated: deepl });
    const button = page.act('translate');
    expect(button.className).toBe('btn ghost');
    expect(button.title).toContain('les lignes périmées ou pas encore traduites');
    expect(button.title).toContain('ÉCRASE');
    // BEACH est traduit partout et à jour : il ne repart pas ; « strong » et « slow » n'ont rien.
    button.click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.translations()).toEqual([{ texts: ['strong', 'slow'] }]);
    const card = () => page.all('#c-panel [data-card="pros"]')[0];
    expect(page.colText('pros', 'fr')).toBe(`${BEACH.fr}\nfr:strong`);
    expect(page.colText('pros', 'zh')).toBe(`${BEACH.zh}\nzh:strong`);
    expect(page.colText('cons', 'es')).toBe('es:slow');
    expect(page.text(card(), '[data-tally]')).toBe('5 / 5');
    expect(page.text(card(), '[data-tc="fr"]')).toBe('2 / 2');
    // Ce qui vient d'être traduit s'ouvre : c'est à relire — les deux colonnes.
    expect(
      page.all('#c-panel details[data-fold]').map((d) => (d as unknown as HTMLDetailsElement).open),
    ).toEqual([true, true]);
    expect(page.act('translate').disabled).toBe(false);
    expect(page.count()).toBe('2 changements');
    expect(page.el('journal').dataset.state).toBe('ok');
    expect(page.el('log').textContent).toContain('2 textes : 10 traductions posées par DeepL');

    // Rien de périmé ni d'incomplet : rien ne part.
    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.translations()).toHaveLength(1);
    expect(page.el('log').textContent).toContain(
      'Rien à traduire : chaque ligne est traduite partout, et à jour.',
    );

    // L'anglais du rang 1 retouché : lui seul repart, ses cinq langues écrasées.
    page.type(page.col('pros'), 'Removes buffs\nstrong');
    expect(page.text(card(), '[data-stale]')).toBe('à retraduire');
    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.translations().at(-1)).toEqual({ texts: ['Removes buffs'] });
    expect(page.colText('pros', 'fr')).toBe('fr:Removes buffs\nfr:strong');
    expect(page.text(card(), '[data-stale]')).toBe('');

    await page.save();
    const pros = (page.posted()[0] as { changes: { curated: { prosCons: { pros: Text[] } } } })
      .changes.curated.prosCons.pros;
    // Une langue nouvelle se range dans l'ordre du moteur, celui du fichier.
    expect(Object.keys(pros[1])).toEqual(['en', 'jp', 'kr', 'zh', 'fr', 'es']);
    expect(pros[0]).toEqual({
      en: 'Removes buffs',
      jp: 'jp:Removes buffs',
      kr: 'kr:Removes buffs',
      zh: 'zh:Removes buffs',
      fr: 'fr:Removes buffs',
      es: 'es:Removes buffs',
    });
  });

  it('« Traduire » sans clé, ou un moteur qui ne rend rien : le refus va au journal, rien ne bouge', async () => {
    const page = await character({ hash: PROS });
    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.el('journal').dataset.state).toBe('ko');
    expect(page.el('log').textContent).toContain(
      'Traduction refusée : Pas de clé DEEPL_API_KEY ni ANTHROPIC_API_KEY dans .env.local',
    );
    expect(page.text(page.el('c-panel'), '[data-tr-error]')).toContain('Pas de clé');
    expect(page.colText('pros', 'fr')).toBe(BEACH.fr);
    expect(page.count()).toBe('aucune modification');
    expect(page.act('translate').disabled).toBe(false);

    const none = await character({
      hash: PROS,
      translated: (texts) => ({ results: texts.map(() => ({})), provider: 'none' }),
    });
    none.act('translate').click();
    for (let i = 0; i < 4; i++) await none.settle();
    expect(none.el('journal').dataset.state).toBe('ko');
    expect(none.el('log').textContent).toContain('le traducteur n’a rien rendu');
    expect(none.count()).toBe('aucune modification');
  });

  it('une ligne effacée du texte : elle compte par son rang, la liste part ENTIÈRE sans elle ; la suivante n’hérite pas de ses traductions', async () => {
    const page = await character({ hash: PROS });
    const card = page.all('#c-panel [data-card="pros"]')[0];
    page.type(page.col('pros'), BEACH.en ?? '');
    expect(page.view('pros')).toHaveLength(1);
    expect(page.all('#c-panel [data-n]').map((b) => b.textContent)).toEqual(['1', '1']);
    expect(page.count()).toBe('1 changement');
    expect(page.text(card, '[data-shift]')).toBe('');
    // Effacer le PREMIER : « strong » monte au rang 1 SANS les traductions de
    // BEACH — orphelines, dites sous le texte ; rien à retraduire.
    page.type(page.col('pros'), 'strong');
    expect(page.col('pros', 'fr').value).toBe('');
    expect(page.text(card, '[data-stale]')).toBe('');
    expect(page.text(card, '[data-shift]')).toBe('1 traduction orpheline retranchée');
    expect(page.count()).toBe('2 changements');
    page.type(page.col('pros'), BEACH.en ?? '');
    expect(page.col('pros', 'fr').value).toBe(BEACH.fr);
    expect(page.text(card, '[data-shift]')).toBe('');
    expect(page.count()).toBe('1 changement');

    await page.save();
    // Rien à réaligner : la colonne part comme avant, sans `from`.
    expect((page.posted()[0] as { changes: unknown }).changes).toEqual({
      ranks: [],
      curated: { prosCons: { pros: [BEACH], cons: [{ en: 'slow' }] } },
      was: page.disk.curated[AER],
    });
  });

  // Trois pros traduits : ce que l'anglais devient dit où vont leurs traductions.
  const tr = (word: string): Text => ({ en: word, fr: `fr:${word}`, es: `es:${word}` });
  const THREE = [tr('alpha'), tr('beta'), tr('gamma')];
  type SentCols = { pros: Text[]; cons: Text[]; from?: { pros?: (number | null)[] } };
  const sentCols = (body: unknown) =>
    (body as { changes: { curated: { prosCons: SentCols } } }).changes.curated.prosCons;

  it('le compteur sous l’anglais : la 2e de trois effacée, la 3e garde ses traductions — « 1 traduction orpheline retranchée », et `from` part au serveur', async () => {
    const page = await character({ hash: PROS, pros: THREE });
    const card = page.all('#c-panel [data-card="pros"]')[0];
    const shift = () => card.querySelector('[data-shift]') as unknown as HTMLElement;
    expect(shift().className).toBe('c-shift');
    expect(shift().textContent).toBe('');
    expect(page.colText('pros', 'fr')).toBe('fr:alpha\nfr:beta\nfr:gamma');

    page.type(page.col('pros'), 'alpha\ngamma');
    // Les traductions suivent leur ligne, à l'écran aussi ; rien n'est en trop.
    expect(page.col('pros', 'fr').value).toBe('fr:alpha\nfr:gamma');
    expect(page.col('pros', 'es').value).toBe('es:alpha\nes:gamma');
    expect(page.text(card, '[data-tc="fr"]')).toBe('2 / 2');
    expect(page.text(card, '[data-over="fr"]')).toBe('');
    expect(page.text(card, '[data-stale]')).toBe('');
    expect(shift().textContent).toBe('1 traduction orpheline retranchée');
    expect(page.count()).toBe('2 changements');
    expect(page.view('pros').map((li) => li.classList.contains('dirty'))).toEqual([false, true]);

    // Une ligne retouchée est NOUVELLE : sans traduction, celles de l'ancienne orphelines.
    page.type(page.col('pros'), 'alpha!\ngamma\ndelta');
    expect(page.col('pros', 'fr').value).toBe('\nfr:gamma');
    expect(shift().textContent).toBe(
      '2 lignes nouvelles sans traduction, 2 traductions orphelines retranchées',
    );
    expect(page.text(card, '[data-stale]')).toBe('à retraduire');
    // Remise, elle retrouve les siennes : la page n'a rien retranché d'elle-même.
    page.type(page.col('pros'), 'alpha\ngamma');
    expect(page.col('pros', 'fr').value).toBe('fr:alpha\nfr:gamma');
    expect(shift().textContent).toBe('1 traduction orpheline retranchée');

    await page.save();
    // Par rang, tels que la page les tenait ; `from` dit quel rang porte les traductions de chaque ligne.
    expect(sentCols(page.posted()[0])).toEqual({
      pros: [tr('alpha'), { ...tr('beta'), en: 'gamma' }, { fr: 'fr:gamma', es: 'es:gamma' }],
      cons: [{ en: 'slow' }],
      from: { pros: [0, 2] },
    });
  });

  it('une ligne insérée au milieu, deux lignes réordonnées : les traductions suivent, la ligne nouvelle n’en a pas', async () => {
    const page = await character({ hash: PROS, pros: THREE });
    const card = page.all('#c-panel [data-card="pros"]')[0];
    page.type(page.col('pros'), 'alpha\nnew\nbeta\ngamma');
    expect(page.col('pros', 'fr').value).toBe('fr:alpha\n\nfr:beta\nfr:gamma');
    expect(page.text(card, '[data-shift]')).toBe('1 ligne nouvelle sans traduction');
    expect(page.text(card, '[data-stale]')).toBe('');
    expect(page.text(card, '[data-tc="fr"]')).toBe('3 / 4');
    expect(page.count()).toBe('3 changements');
    await page.save();
    expect(sentCols(page.posted()[0])).toMatchObject({
      pros: [
        tr('alpha'),
        { ...tr('beta'), en: 'new' },
        { ...tr('gamma'), en: 'beta' },
        { en: 'gamma' },
      ],
      from: { pros: [0, null, 1, 2] },
    });

    const swap = await character({ hash: PROS, pros: THREE });
    swap.type(swap.col('pros'), 'beta\nalpha\ngamma');
    expect(swap.col('pros', 'fr').value).toBe('fr:beta\nfr:alpha\nfr:gamma');
    expect(swap.text(swap.all('#c-panel [data-card="pros"]')[0], '[data-shift]')).toBe('');
    expect(swap.count()).toBe('2 changements');
    // L'aperçu dans une autre langue montre la traduction de LA ligne, pas celle du rang.
    swap.all('#c-pv-lang button[data-lang="fr"]')[0].click();
    await swap.settle();
    expect(swap.previews().at(-1)).toEqual({
      texts: ['fr:beta', 'fr:alpha', 'fr:gamma', 'slow'],
      lang: 'fr',
    });
    await swap.save();
    expect(sentCols(swap.posted()[0])).toMatchObject({
      pros: [{ ...tr('alpha'), en: 'beta' }, { ...tr('beta'), en: 'alpha' }, tr('gamma')],
      from: { pros: [1, 0, 2] },
    });
  });

  it('une traduction retouchée ou « Traduire » après un anglais déplacé : écrite sur SA ligne, les orphelines restent dites', async () => {
    const page = await character({ hash: PROS, pros: THREE, translated: deepl });
    const card = () => page.all('#c-panel [data-card="pros"]')[0];
    page.type(page.col('pros'), 'alpha\ngamma\ndelta');
    expect(page.col('pros', 'fr').value).toBe('fr:alpha\nfr:gamma');
    // Le français de « gamma », retouché à son rang d'aujourd'hui.
    page.type(page.col('pros', 'fr'), 'fr:alpha\nfr:GAMMA');
    expect(page.col('pros', 'es').value).toBe('es:alpha\nes:gamma');
    expect(page.text(card(), '[data-shift]')).toBe(
      '1 ligne nouvelle sans traduction, 1 traduction orpheline retranchée',
    );
    // « Traduire » comble la ligne nouvelle (et les autres, à qui il manque trois
    // langues) : chacune à SON rang — les traductions de « beta » restent orphelines.
    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.translations()).toEqual([{ texts: ['alpha', 'gamma', 'delta', 'slow'] }]);
    expect(page.text(card(), '[data-shift]')).toBe('1 traduction orpheline retranchée');
    // « beta », retapé : ses traductions du disque reviennent, mises de côté jusque-là.
    page.type(page.col('pros'), 'alpha\ngamma\ndelta\nbeta');
    expect(page.col('pros', 'fr').value).toBe('fr:alpha\nfr:gamma\nfr:delta\nfr:beta');
    expect(page.text(card(), '[data-shift]')).toBe('');
    await page.save();
    // La ligne retapée part à son rang, ses traductions derrière la colonne : `from` les lui rend.
    const sent = sentCols(page.posted()[0]);
    expect(sent.from).toEqual({ pros: [0, 1, 2, 4] });
    expect(sent.pros[2]).toMatchObject({ en: 'delta', fr: 'fr:delta' });
    expect(sent.pros.slice(3)).toEqual([{ en: 'beta' }, { fr: 'fr:beta', es: 'es:beta' }]);
  });

  it('un tag refusé à l’enregistrement : situé sur SON rang — carte cerclée, le rang en rouge dans le rendu, le message sous le texte, saisie gardée', async () => {
    const page = await character({
      hash: PROS,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [
          {
            field: 'prosCons',
            list: 'pros',
            index: 2,
            reason: 'tag inconnu {B/Foo} (effet inconnu)',
          },
        ],
      }),
    });
    // Une ligne vide au milieu : elle ne part pas, le rang du refus est celui de l'envoi.
    page.type(page.col('pros'), `${BEACH.en}\nstrong\n\nGrants {B/Foo}`);
    await page.save();

    const card = page.all('#c-panel [data-card="pros"]')[0];
    expect(page.colText('pros')).toBe(`${BEACH.en}\nstrong\nGrants {B/Foo}`);
    expect(page.col('pros').classList.contains('refused')).toBe(true);
    expect(page.text(card, '.c-err')).toBe('Pro 3 : tag inconnu {B/Foo} (effet inconnu)');
    expect(page.view('pros').map((li) => li.classList.contains('ko'))).toEqual([
      false,
      false,
      true,
    ]);
    expect(card.classList.contains('ko')).toBe(true);
    expect(page.all('#c-panel [data-ko="pros"]')[0].textContent).toBe('refusé');
    expect(page.all('#c-panel [data-card="cons"]')[0].classList.contains('ko')).toBe(false);
    expect(page.count()).toBe('1 changement1 refus');
    expect(page.subs().map((t) => t[3])).toEqual(['', 'dot ko', '', '', '', '']);
    // Y retoucher lève le refus.
    page.type(page.col('pros'), `${BEACH.en}\nstrong\nGrants {B/BT_ADDITIVE_TURN}`);
    expect(page.col('pros').classList.contains('refused')).toBe(false);
    expect(page.text(card, '.c-err')).toBe('');
    expect(page.view('pros')[2].classList.contains('ko')).toBe(false);
    expect(card.classList.contains('ko')).toBe(false);
    expect(page.subs()[1][3]).toBe('dot edit');
  });

  it('« Enregistrer » écrit les pros : la fiche relue du disque, plus rien en attente', async () => {
    const page = await character({
      hash: PROS,
      saved: (body, disk) => {
        const { curated: sent } = (body as { changes: { curated: Curated } }).changes;
        disk[AER] = { ...disk[AER], prosCons: sent.prosCons };
        return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
      },
    });
    page.type(page.col('cons'), 'slower');
    expect(page.count()).toBe('1 changement');
    expect(page.view('cons')[0].classList.contains('dirty')).toBe(true);
    await page.save();
    expect(page.colText('cons')).toBe('slower');
    expect(page.view('cons')[0].classList.contains('dirty')).toBe(false);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[1][3]).toBe('');
  });

  it('`stale` : le disque avait changé sous les pros — la saisie reste, « Recharger » montre le disque', async () => {
    const page = await character({
      hash: PROS,
      saved: (_, disk) => {
        disk[AER] = { ...disk[AER], prosCons: { pros: [{ en: 'from elsewhere' }] } };
        return {
          ok: false,
          log: ['REFUSÉ'],
          written: false,
          stale: true,
          refused: [{ field: 'prosCons', reason: 'le disque a changé depuis le chargement' }],
        };
      },
    });
    page.type(page.col('pros'), `${BEACH.en}\nstronger`);
    await page.save();
    expect(page.colText('pros')).toBe(`${BEACH.en}\nstronger`);
    expect(page.text(page.el('c-panel'), '[data-err="prosCons"]')).toBe(
      'le disque a changé depuis le chargement',
    );
    expect(page.subs()[1][3]).toBe('dot ko');

    page.all('.stale-note [data-act="stale-reload"]')[0].click();
    await page.settle();
    expect(page.colText('pros')).toBe('from elsewhere');
    expect(page.rendered('pros')).toEqual([['+', 'from elsewhere']]);
    expect(page.colText('cons')).toBe('');
    expect(page.view('cons')).toEqual([]);
    expect(page.all('#c-panel [data-view="cons"] .lbl')[0].textContent).toBe('Aucun con.');
    expect(page.all('.stale-note')).toEqual([]);
  });

  it('`#character/2000096/synergies` : une carte par groupe — ses héros en tuiles, sa raison, son aperçu', async () => {
    const page = await character({ hash: `#character/${AIS}/synergies` });
    expect(page.window.location.hash).toBe(`#character/${AIS}/synergies`);
    expect(page.subs()[2].slice(0, 2)).toEqual(['Synergies', 'true']);
    const [group] = page.lines('synergies');
    expect(page.lines('synergies')).toHaveLength(1);
    expect(group.classList.contains('card')).toBe(true);
    expect(page.text(group, '.card-head strong')).toBe('Groupe 1');
    expect(page.act('del-line', group).closest('.card-head')).not.toBeNull();
    expect(page.all('.c-hero').map((h) => h.querySelector('.ht-n')?.textContent)).toEqual(['Aer']);
    // La vignette du site, 44 px, le nom dessous : le fond de rareté, le visage, l'élément.
    const tile = page.all('.c-hero .ht-card > .ht')[0];
    expect(tile.getAttribute('style')).toBe('--ht:44px');
    expect(tile.querySelector('.ht-bg')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/boss/CT_Slot_Unique.webp',
    );
    const face = tile.querySelector('.ht-face') as HTMLElement;
    expect(face.getAttribute('src')).toBe(
      `https://img.test/images/characters/faceicon/FI_${AER}.webp`,
    );
    expect([face.getAttribute('width'), face.getAttribute('height')]).toEqual(['44', '44']);
    expect(tile.querySelector('.ht-el')?.getAttribute('data-el')).toBe('fire');
    expect(page.act('del-hero', group).getAttribute('aria-label')).toBe('Retirer Aer');
    expect(page.act('add-hero', group).textContent).toBe('＋ héros');
    expect(page.area(group).value.trim()).toBe('Feeds {B/BT_ADDITIVE_TURN}');
    expect(page.area(group).getAttribute('aria-label')).toBe('Raison du groupe 1, en anglais');
    expect(page.text(group, '[data-tally]')).toBe('1 / 5');
    expect(page.previews()).toEqual([{ texts: ['Feeds {B/BT_ADDITIVE_TURN}'], lang: 'en' }]);
    expect(page.text(group, '[data-pv]')).toBe('Feeds BT_ADDITIVE_TURN (en)');
    expect(page.all('#c-panel > .c-syn > .c-foot button').map((b) => b.textContent)).toEqual([
      '＋ groupe',
      'Traduire',
    ]);

    // Sans synergie : la phrase, et les deux boutons.
    const aer = await character({ hash: `#character/${AER}/synergies` });
    expect(aer.lines('synergies')).toEqual([]);
    expect(aer.all('#c-panel .c-syn > .lbl')[0].textContent).toBe('Aucune synergie.');
    expect(aer.previews()).toEqual([]);
  });

  it('une synergie à deux héros : « ＋ groupe », le picker partagé en multi, la raison, l’envoi', async () => {
    const page = await character({ hash: `#character/${AER}/synergies` });
    page.act('add-line').click();
    await page.settle();
    const group = () => page.lines('synergies')[0];
    // Un groupe ajouté et laissé vide n'est pas un changement.
    expect(page.count()).toBe('aucune modification');

    page.act('add-hero', group()).click();
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Héros du groupe');
    // Le perso de la fiche n'est pas proposé.
    expect(page.all('#hp-results .hp-n').map((n) => n.textContent)).toEqual([
      'Ais Wallenstein',
      'Alice',
    ]);
    expect(page.el('hp-foot').hidden).toBe(false);
    const tile = (id: string) => page.all('#hp-results .hp-tile').find((t) => t.dataset.id === id)!;
    tile(ALICE).click();
    tile(AIS).click();
    expect(page.el('hp-tally').textContent).toBe('2 choisis sur 2');
    page.all('#hp-foot [data-hp="ok"]')[0].click();
    await page.settle();

    expect(page.el('hp-modal').hidden).toBe(true);
    expect(page.all('.c-hero').map((h) => h.querySelector('.ht-n')?.textContent)).toEqual([
      'Alice',
      'Ais Wallenstein',
    ]);
    expect(page.count()).toBe('1 changement');
    expect(page.text(group(), '[data-mod-line]')).toBe('modifié');
    expect(page.subs().map((t) => t[3])).toEqual(['', '', 'dot edit', '', '', '']);
    // Rouvert, le picker coche les héros du groupe.
    page.act('add-hero', group()).click();
    expect(page.all('#hp-results .hp-tile[aria-pressed="true"]').map((t) => t.dataset.id)).toEqual([
      AIS,
      ALICE,
    ]);
    page.all('#hp-foot [data-hp="cancel"]')[0].click();
    // ✕ sur une tuile retire son héros.
    page.all('.c-hero [data-act="del-hero"]')[0].click();
    expect(page.all('.c-hero').map((h) => h.querySelector('.ht-n')?.textContent)).toEqual([
      'Ais Wallenstein',
    ]);
    page.act('add-hero', group()).click();
    tile(ALICE).click();
    page.all('#hp-foot [data-hp="ok"]')[0].click();

    page.type(page.area(group()), 'Shares {B/BT_ADDITIVE_TURN}');
    await page.preview();
    expect(page.previews().at(-1)).toEqual({ texts: ['Shares {B/BT_ADDITIVE_TURN}'], lang: 'en' });
    await page.save();
    expect((page.posted()[0] as { changes: unknown }).changes).toEqual({
      ranks: [],
      curated: {
        synergies: [{ heroes: [AIS, ALICE], reason: { en: 'Shares {B/BT_ADDITIVE_TURN}' } }],
      },
      was: page.disk.curated[AER],
    });
  });

  it('un groupe refusé : sa carte cerclée, son refus sous la raison ; « Traduire » y vaut pour les raisons', async () => {
    const page = await character({
      hash: `#character/${AIS}/synergies`,
      translated: deepl,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [{ field: 'synergies', list: 'synergies', index: 1, reason: 'groupe sans héros' }],
      }),
    });
    page.act('add-line').click();
    page.type(page.area(page.lines('synergies')[1]), 'alone');
    await page.save();
    const [kept, bad] = page.lines('synergies');
    expect(bad.classList.contains('ko')).toBe(true);
    expect(page.text(bad, '[data-ko-line]')).toBe('refusé');
    expect(page.text(bad, '.c-err')).toBe('groupe sans héros');
    expect(kept.classList.contains('ko')).toBe(false);
    expect(page.subs()[2][3]).toBe('dot ko');

    page.act('translate').click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.translations()).toEqual([{ texts: ['Feeds {B/BT_ADDITIVE_TURN}', 'alone'] }]);
    expect(page.area(page.lines('synergies')[0], 'fr').value.trim()).toBe(
      'fr:Feeds {B/BT_ADDITIVE_TURN}',
    );
    // ✕ en tête de carte retire le groupe.
    page.act('del-line', page.lines('synergies')[0]).click();
    expect(page.lines('synergies')).toHaveLength(1);
    expect(page.text(page.lines('synergies')[0], '.card-head strong')).toBe('Groupe 1');
  });

  it('« Annuler » rend tout, d’un sous-onglet à l’autre ; `canLeave` retient l’onglet', async () => {
    const page = await character({ hash: PROS });
    page.type(page.col('pros'), `${BEACH.en}\nstronger`);
    page.sub('synergies');
    page.act('add-line').click();
    page.type(page.area(page.lines('synergies')[0]), 'with someone');
    page.sub('fiche');
    page.pick(page.cell('rank'), 'S');
    // UNE barre pour toute la fiche : les trois sous-onglets comptés.
    expect(page.count()).toBe('3 changements');
    expect(page.subs().map((t) => t[3])).toEqual(['dot edit', 'dot edit', 'dot edit', '', '', '']);

    page.confirm.mockReturnValueOnce(false);
    page.all('#tabs [data-tab="effects"]')[0].click();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.confirm).toHaveBeenLastCalledWith(
      '3 changements non enregistrés sur Aer. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.',
    );
    // La saisie d'un sous-onglet survit au passage par un autre.
    page.sub('pros-cons');
    expect(page.colText('pros')).toBe(`${BEACH.en}\nstronger`);

    page.el('c-reset').click();
    await page.settle();
    await page.settle();
    expect(page.count()).toBe('aucune modification');
    expect(page.colText('pros')).toBe(`${BEACH.en}\nstrong`);
    page.sub('synergies');
    expect(page.lines('synergies')).toEqual([]);
    expect(page.posted()).toEqual([]);
    expect(page.subs().map((t) => t[3])).toEqual(['', '', '', '', '', '']);
  });

  // ------------------------------------------------------------ « Skills »
  const SKILLS = `#character/${AER}/skills`;
  type Page = Awaited<ReturnType<typeof character>>;
  /** Les cartes de skills, et les chips d'une carte telles qu'elles se lisent. */
  const kitCards = (page: Page) => page.all('#c-panel [data-kit]');
  const kitCard = (page: Page, id: string) => kitCards(page).find((c) => c.dataset.kit === id)!;
  const chips = (card: HTMLElement) =>
    ([...card.querySelectorAll('.c-chip')] as unknown as HTMLElement[]).map((c) => [
      c.querySelector('.c-chn')?.textContent,
      c.className.replace('chip c-chip', '').trim(),
      c.querySelector('button')?.textContent,
    ]);
  const chip = (card: HTMLElement, ref: string, kind = 'auto') =>
    ([...card.querySelectorAll('.c-chip')] as unknown as HTMLElement[]).find(
      (c) => c.dataset.ref === ref && c.dataset.kind === kind,
    )!;
  const tiles = (page: Page) => page.all('#hp-results .hp-tile').map((t) => t.textContent);
  /** Un enregistrement qui écrit les chips envoyées sur le disque factice. */
  const writeChips: NonNullable<Parameters<typeof character>[0]>['saved'] = (body, _, disk) => {
    const { kit } = (body as { changes: { kit?: { chipHide: Chips; chipAdd: Chips } } }).changes;
    for (const section of ['chipHide', 'chipAdd'] as const)
      for (const [card, list] of Object.entries(kit?.[section] ?? {})) {
        if (list.length) disk[section][card] = list;
        else delete disk[section][card];
      }
    return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
  };

  it('`#character/2000055/skills` : une carte par skill — icône, nom, id · type, description, chips, « ＋ effet »', async () => {
    const page = await character({ hash: SKILLS });
    expect(page.window.location.hash).toBe(SKILLS);
    expect(page.subs()[3]).toEqual(['Skills', 'true', '', '']);
    // Pas de texte à tags ici : le groupe « Aperçu » de la savebar s'efface.
    expect(page.el('c-pv-lang').hidden).toBe(true);
    expect(page.previews()).toEqual([]);

    expect(kitCards(page).map((c) => page.text(c, '.card-head strong'))).toEqual([
      'Whatever!',
      'To the Beach?',
      'Chain Passive',
      'Dual',
    ]);
    expect(kitCards(page).map((c) => page.text(c, '.c-skid'))).toEqual([
      '5501 · first',
      '5502 · second',
      '5504 · chain_passive',
      '5504::dual · dual',
    ]);
    // Une icône relative passe sous la base des images ; absolue, elle reste ; le duo n'en a pas.
    expect(kitCards(page).map((c) => c.querySelector('.c-skico')?.getAttribute('src'))).toEqual([
      'https://img.test/images/characters/skills/Skill_First_2000055.webp',
      'https://img.test/images/characters/skills/Skill_Second_2000055.webp',
      'https://cdn.test/chain.webp',
      undefined,
    ]);
    // La description, telle que le jeu l'écrit : sa couleur, son `\n` littéral.
    const [first, second, chain] = kitCards(page);
    expect(first.querySelector('.c-desc')?.innerHTML).toBe(
      'Attacks with a <span style="color:#28d9ed">40%</span> chance.<br>Second line.',
    );
    expect(second.querySelector('.c-desc')).toBeNull();

    expect(chips(first)).toEqual([
      ['Increased Crit Hit Chance', '', '✕'],
      ['Extra Turn', '', '✕'],
    ]);
    expect(chips(second)).toEqual([
      ['Buff Removal', '', '✕'],
      ['Priority Increase', '', '✕'],
    ]);
    expect(chips(chain)).toEqual([]);
    // La tuile du site : l'icône en masque teinté de sa nature ; sans icône, un cadre vide.
    const tile = (ref: string) => chip(second, ref).querySelector('.pv-fx')!;
    expect(tile('SYS_BUFF_REMOVE_BUFF').className).toBe('pv-fx debuff');
    expect(tile('SYS_BUFF_REMOVE_BUFF').getAttribute('style')).toBe(
      "width:22px;height:22px;--x-src:url('https://img.test/images/ui/effect/IG_Buff_Remove.webp')",
    );
    expect(tile('SYS_NO_ICON').className).toBe('pv-fx none');
    expect(chip(first, '11').querySelector('.pv-fx')?.className).toBe('pv-fx buff');
    expect(chip(first, '11').title).toBe('11');
    expect(chip(first, '11').querySelector('button')?.getAttribute('aria-label')).toBe(
      'Masquer Increased Crit Hit Chance',
    );
    // Chaque carte a son « ＋ effet », le duo sans chip compris.
    expect(kitCards(page).map((c) => page.act('add-chip', c)?.textContent)).toEqual(
      Array(4).fill('＋ effet'),
    );
    expect(page.count()).toBe('aucune modification');
  });

  it('✕ masque une chip : barrée, atténuée, « rétablir » — comptée, le point sur l’onglet', async () => {
    const page = await character({ hash: SKILLS });
    const second = () => kitCard(page, '5502');
    chip(second(), 'SYS_BUFF_REMOVE_BUFF').querySelector('button')!.click();

    expect(chips(second())).toEqual([
      ['Buff Removal', 'off dirty', 'rétablir'],
      ['Priority Increase', '', '✕'],
    ]);
    expect(page.text(second(), '.card-head .badge.edit')).toBe('modifié');
    expect(page.count()).toBe('1 changement');
    expect(page.el('c-save').disabled).toBe(false);
    expect(page.subs()[3]).toEqual(['Skills', 'true', '', 'dot edit']);
    // Le focus reste sur la chip : son bouton, devenu « rétablir ».
    const back = chip(second(), 'SYS_BUFF_REMOVE_BUFF').querySelector('button')!;
    expect(page.window.document.activeElement).toBe(back as unknown as Element);
    expect(back.getAttribute('aria-label')).toBe('Rétablir Buff Removal');
    // Les autres cartes n'ont pas bougé.
    expect(page.text(kitCard(page, '5501'), '.card-head .badge.edit')).toBe('');

    chip(second(), 'SYS_NO_ICON').querySelector('button')!.click();
    expect(page.count()).toBe('2 changements');
    // « rétablir » rend la chip : revenue à ce que le disque porte, elle ne compte plus.
    chip(second(), 'SYS_BUFF_REMOVE_BUFF').querySelector('button')!.click();
    chip(second(), 'SYS_NO_ICON').querySelector('button')!.click();
    expect(chips(second()).map((c) => c[1])).toEqual(['', '']);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[3][3]).toBe('');
    expect(page.el('c-save').disabled).toBe(true);
  });

  it('une chip que le disque masque déjà : barrée sans être « modifiée » ; la rétablir compte', async () => {
    const page = await character({
      hash: SKILLS,
      chips: { chipHide: { '5502': ['SYS_NO_ICON', 'legacy'] }, chipAdd: { '5501': ['7', '404'] } },
    });
    const second = () => kitCard(page, '5502');
    expect(chips(second())).toEqual([
      ['Buff Removal', '', '✕'],
      ['Priority Increase', 'off', 'rétablir'],
    ]);
    // Un effet ajouté par le disque : son badge ; hors du catalogue, sa ref pour nom.
    expect(chips(kitCard(page, '5501'))).toEqual([
      ['Increased Crit Hit Chance', '', '✕'],
      ['Extra Turn', '', '✕'],
      ['Increased Attack', '', '✕'],
      ['404', '', '✕'],
    ]);
    expect(
      [...kitCard(page, '5501').querySelectorAll('.c-chip')].map(
        (c) => c.querySelector('.badge')?.textContent ?? '',
      ),
    ).toEqual(['', 'via burst 2', 'ajoutée', 'ajoutée']);
    expect(page.count()).toBe('aucune modification');

    chip(second(), 'SYS_NO_ICON').querySelector('button')!.click();
    expect(chips(second())[1]).toEqual(['Priority Increase', 'dirty', '✕']);
    expect(page.count()).toBe('1 changement');
    await page.save();
    // La liste part ENTIÈRE : la ref héritée, que la carte ne montre pas, y reste.
    expect(page.posted()).toEqual([
      {
        id: AER,
        changes: {
          ranks: [],
          curated: {},
          was: curated()[AER],
          kit: {
            cardIds: ['5501', '5502', '5504', '5504::dual'],
            chipHide: { '5502': ['legacy'] },
            chipAdd: { '5502': [] },
            was: { chipHide: { '5502': ['SYS_NO_ICON', 'legacy'] }, chipAdd: { '5502': [] } },
          },
        },
      },
    ]);
  });

  it('« ＋ effet » : le picker partagé sur le catalogue — recherche, nature, homonymes départagés', async () => {
    const page = await character({ hash: SKILLS, chips: { chipAdd: { '5501': ['7'] } } });
    const first = () => kitCard(page, '5501');
    page.act('add-chip', first()).click();

    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Ajouter un effet — Whatever!');
    expect(page.el('hp-q').placeholder).toBe('Chercher un effet…');
    expect(page.el('hp-results').classList.contains('rows')).toBe(true);
    // Par nom ; l'effet que la carte a déjà en ajout n'est plus proposé.
    expect(tiles(page)).toEqual(['Burned', 'Immunity (buff)', 'Immunity (irremovable, buff)']);
    expect(page.el('hp-tally').textContent).toBe('3 effets');
    // Une tuile : celle de l'effet, et son nom ; les « Interruption » gardent leurs couleurs.
    const [burned, , irremovable] = page.all('#hp-results .hp-tile');
    expect(burned.title).toBe('Burned — 1');
    expect(burned.querySelector('.pv-fx')?.className).toBe('pv-fx debuff');
    // Dans le picker, la tuile fait 28 px.
    expect(burned.querySelector('.pv-fx')?.getAttribute('style')).toMatch(
      /^width:28px;height:28px;/,
    );
    expect(irremovable.querySelector('.pv-fx img')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/effect/IG_Buff_Immune_Interruption.webp',
    );
    // Ni pastille d'élément ni de classe : un effet n'en a pas.
    expect(page.all('#hp-filters .hp-tog')).toEqual([]);

    const seg = () => page.all('#hp-filters .hp-seg button');
    expect(seg().map((b) => b.textContent)).toEqual(['Tous', 'Buffs', 'Debuffs']);
    seg()[2].click();
    expect(tiles(page)).toEqual(['Burned']);
    seg()[1].click();
    expect(tiles(page)).toEqual(['Immunity (buff)', 'Immunity (irremovable, buff)']);
    seg()[0].click();
    page.type(page.el('hp-q'), 'zzz');
    expect(tiles(page)).toEqual([]);
    expect(page.el('hp-none').textContent).toBe('Aucun effet ne correspond.');
    page.type(page.el('hp-q'), 'irrem');
    expect(tiles(page)).toEqual(['Immunity (irremovable, buff)']);

    // La tuile choisie s'ajoute à la carte : son badge, le compte, le focus sur « ＋ effet ».
    page.all('#hp-results .hp-tile')[0].click();
    expect(page.el('hp-modal').hidden).toBe(true);
    expect(chips(first())).toEqual([
      ['Increased Crit Hit Chance', '', '✕'],
      ['Extra Turn', '', '✕'],
      ['Increased Attack', '', '✕'],
      ['Immunity', 'dirty', '✕'],
    ]);
    expect(chip(first(), '9', 'add').querySelector('.badge')?.textContent).toBe('ajoutée');
    expect(chip(first(), '9', 'add').querySelector('button')?.getAttribute('aria-label')).toBe(
      'Retirer Immunity',
    );
    expect(page.count()).toBe('1 changement');
    expect(page.subs()[3][3]).toBe('dot edit');
    expect(page.window.document.activeElement).toBe(
      page.act('add-chip', first()) as unknown as Element,
    );
    // La modale du picker de héros est la même : « Changer de perso » la rouvre sur des persos.
    page.act('add-chip', first()).click();
    expect(tiles(page)).toEqual(['Burned', 'Immunity (buff)']);
    page.el('hp-close').click();
    page.el('c-pick').click();
    expect(page.el('hp-q').placeholder).toBe('Chercher un perso…');
    expect(page.el('hp-results').classList.contains('rows')).toBe(false);
    expect(page.all('#hp-results .ht')).toHaveLength(3);
    page.el('hp-close').click();

    // ✕ sur une chip ajoutée la retire : celle du picker ne compte plus, celle du disque compte.
    chip(first(), '9', 'add').querySelector('button')!.click();
    expect(page.count()).toBe('aucune modification');
    chip(first(), '7', 'add').querySelector('button')!.click();
    expect(chips(first())).toEqual([
      ['Increased Crit Hit Chance', '', '✕'],
      ['Extra Turn', '', '✕'],
    ]);
    expect(page.count()).toBe('1 changement');
  });

  it('« Enregistrer » : les seules cartes modifiées, leurs deux listes ENTIÈRES ; le disque relu n’a plus rien en attente', async () => {
    const page = await character({ hash: SKILLS, saved: writeChips });
    chip(kitCard(page, '5502'), 'SYS_BUFF_REMOVE_BUFF').querySelector('button')!.click();
    page.act('add-chip', kitCard(page, '5504::dual')).click();
    page.all('#hp-results .hp-tile')[0].click();
    expect(page.count()).toBe('2 changements');

    const states = page.states();
    await page.save();
    expect(page.posted()).toEqual([
      {
        id: AER,
        changes: {
          ranks: [],
          curated: {},
          was: curated()[AER],
          kit: {
            cardIds: ['5501', '5502', '5504', '5504::dual'],
            chipHide: { '5502': ['SYS_BUFF_REMOVE_BUFF'], '5504::dual': [] },
            chipAdd: { '5502': [], '5504::dual': ['1'] },
            was: {
              chipHide: { '5502': [], '5504::dual': [] },
              chipAdd: { '5502': [], '5504::dual': [] },
            },
          },
        },
      },
    ]);
    expect(page.states()).toBe(states + 1);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[3][3]).toBe('');
    // Ce que le disque porte maintenant : masquée, ajoutée — plus « modifiées ».
    expect(chips(kitCard(page, '5502'))[0]).toEqual(['Buff Removal', 'off', 'rétablir']);
    expect(chips(kitCard(page, '5504::dual'))).toEqual([['Burned', '', '✕']]);
    expect(page.text(kitCard(page, '5502'), '.card-head .badge.edit')).toBe('');
  });

  it('un refus situé : la carte cerclée, son message dessous, sa saisie gardée ; y retoucher le lève', async () => {
    const page = await character({
      hash: SKILLS,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [
          { field: 'kit', card: '5502', reason: '« x » : pas une chip de cette carte' },
          { field: 'kit', reason: 'kit illisible (tables du jeu absentes)' },
        ],
      }),
    });
    chip(kitCard(page, '5502'), 'SYS_NO_ICON').querySelector('button')!.click();
    chip(kitCard(page, '5501'), '11').querySelector('button')!.click();
    await page.save();

    const second = () => kitCard(page, '5502');
    expect(second().classList.contains('ko')).toBe(true);
    expect(page.text(second(), '.card-head .badge.ko')).toBe('refusé');
    expect(page.text(second(), '.c-err')).toBe('« x » : pas une chip de cette carte');
    expect(kitCard(page, '5501').classList.contains('ko')).toBe(false);
    // Le refus sans carte : sous les cartes.
    expect(page.text(page.el('c-panel'), '[data-err="kit"]')).toBe(
      'kit illisible (tables du jeu absentes)',
    );
    expect(page.count()).toBe('2 changements2 refus');
    expect(page.subs()[3][3]).toBe('dot ko');
    expect(chips(second())[1]).toEqual(['Priority Increase', 'off dirty', 'rétablir']);

    chip(second(), 'SYS_NO_ICON').querySelector('button')!.click();
    expect(second().classList.contains('ko')).toBe(false);
    expect(page.text(second(), '.c-err')).toBe('');
    expect(page.text(page.el('c-panel'), '[data-err="kit"]')).toBe('');
    expect(page.subs()[3][3]).toBe('dot edit');
  });

  it('« Annuler » rend les chips du disque ; changer de sous-onglet garde la saisie', async () => {
    const page = await character({ hash: SKILLS, chips: { chipHide: { '5501': ['11'] } } });
    chip(kitCard(page, '5501'), '11').querySelector('button')!.click();
    page.act('add-chip', kitCard(page, '5504')).click();
    page.all('#hp-results .hp-tile')[1].click();
    expect(page.count()).toBe('2 changements');

    page.sub('fiche');
    expect(page.subs()[3][3]).toBe('dot edit');
    page.sub('skills');
    expect(chips(kitCard(page, '5501'))).toEqual([
      ['Increased Crit Hit Chance', 'dirty', '✕'],
      ['Extra Turn', '', '✕'],
    ]);
    expect(chips(kitCard(page, '5504'))).toEqual([['Immunity', 'dirty', '✕']]);

    page.el('c-reset').click();
    await page.settle();
    await page.settle();
    expect(page.count()).toBe('aucune modification');
    expect(chips(kitCard(page, '5501'))).toEqual([
      ['Increased Crit Hit Chance', 'off', 'rétablir'],
      ['Extra Turn', '', '✕'],
    ]);
    expect(chips(kitCard(page, '5504'))).toEqual([]);
    expect(page.posted()).toEqual([]);
  });

  it('`…/skills/picker/2` ouvre le picker d’effets de la deuxième carte, sans l’écrire dans l’adresse', async () => {
    const page = await character({ hash: `${SKILLS}/picker/2` });
    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Ajouter un effet — To the Beach?');
    expect(page.window.location.hash).toBe(SKILLS);
    // Une carte qui n'existe pas : le sous-onglet, sans picker.
    const none = await character({ hash: `${SKILLS}/picker/9` });
    expect(none.el('hp-modal')).toBeNull();
    expect(kitCards(none)).toHaveLength(4);
  });

  /** Les cartes en lecture sous les skills, par ce qu'elles montrent. */
  const readCard = (page: Page, what: 'bursts' | 'transcend') =>
    page.all(`#c-panel [data-read="${what}"]`)[0];

  it('sous les cartes, en lecture : « Bursts » (coût, texte, chips) et « Transcendance » (une ligne par palier) — sans aucun geste', async () => {
    const page = await character({ hash: SKILLS });
    const bursts = readCard(page, 'bursts');
    const trans = readCard(page, 'transcend');
    // Après les cartes éditables, sur toute la largeur.
    expect(
      page.all('#c-panel .c-cols > .card').map((c) => c.dataset.kit ?? c.dataset.read),
    ).toEqual(['5501', '5502', '5504', '5504::dual', 'bursts', 'transcend']);
    for (const card of [bursts, trans]) {
      expect(card.classList.contains('c-wide')).toBe(true);
      expect(card.querySelectorAll('button, [data-act], [data-kit], [data-ref]').length).toBe(0);
    }
    expect(page.text(bursts, '.card-head strong')).toBe('Bursts');
    const cols = [...bursts.querySelectorAll('.c-burst')] as unknown as HTMLElement[];
    expect(cols.map((c) => page.text(c, 'strong'))).toEqual([
      'Burst 1 · 100 AP',
      'Burst 2 · 150 AP',
    ]);
    expect(cols[0].querySelector('.c-desc')?.innerHTML).toBe(
      'Inflicts <span style="color:#28d9ed">1</span> more stack<br>WG Reduction +1',
    );
    expect(cols[1].querySelector('.c-desc')).toBeNull();
    expect(chips(cols[1])).toEqual([
      ['Increased Crit Hit Chance', '', undefined],
      ['Extra Turn', '', undefined],
    ]);
    expect(cols[1].querySelector('.pv-fx')?.className).toBe('pv-fx buff');

    expect(page.text(trans, '.card-head strong')).toBe('Transcendance');
    const rows = [...trans.querySelectorAll('tbody tr')] as unknown as HTMLElement[];
    expect(
      rows.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent?.trim())),
    ).toEqual([
      ['4', '+16 % ATK · +16 % DEF · +16 % HP', '—'],
      ['5+', '+25 % ATK · +25 % DEF · +22,5 % HP', '+100% EffectivenessBurst Level 3 Unlocked'],
    ]);
    expect(rows[1].querySelectorAll('.c-desc').length).toBe(2);
    expect(page.count()).toBe('aucune modification');
  });

  it('« via burst 2 » sur la chip que le burst apporte au skill burstable ; la masquer compte comme avant', async () => {
    const page = await character({ hash: SKILLS });
    const first = () => kitCard(page, '5501');
    const via = (card: HTMLElement) =>
      ([...card.querySelectorAll('.c-chip')] as unknown as HTMLElement[]).map(
        (c) => c.querySelector('.c-via')?.textContent ?? '',
      );
    expect(via(first())).toEqual(['', 'via burst 2']);
    expect(via(kitCard(page, '5502'))).toEqual(['', '']);
    // Le badge suit le nom de la chip.
    expect(chip(first(), 'SYS_BUFF_ADDITIVE_TURN').querySelector('.c-chn + .c-via')).not.toBeNull();

    chip(first(), 'SYS_BUFF_ADDITIVE_TURN').querySelector('button')!.click();
    expect(chips(first())[1]).toEqual(['Extra Turn', 'off dirty', 'rétablir']);
    expect(via(first())).toEqual(['', 'via burst 2']);
    expect(page.text(first(), '.card-head .badge.edit')).toBe('modifié');
    expect(page.count()).toBe('1 changement');
    // Les cartes en lecture, redessinées ou non, ne bougent pas.
    expect(readCard(page, 'bursts')).toBeDefined();
    expect(readCard(page, 'transcend')).toBeDefined();
  });

  it('un perso sans burst ni palier : ni carte « Bursts » ni carte « Transcendance »', async () => {
    const page = await character({ hash: SKILLS, noBursts: true });
    expect(kitCards(page)).toHaveLength(4);
    expect(page.all('#c-panel [data-read]')).toEqual([]);
  });

  it('un kit illisible, un perso sans carte : la page le dit, le reste de la fiche se lit', async () => {
    const page = await character({ hash: SKILLS, kitError: 'tables du jeu absentes' });
    expect(page.all('#c-panel .empty').map((e) => e.textContent)).toEqual([
      'Kit illisible : tables du jeu absentes.',
    ]);
    expect(kitCards(page)).toEqual([]);
    page.sub('fiche');
    expect(page.val(page.cell('rank'))).toBe('A');

    const ais = await character({ hash: `#character/${AIS}/skills` });
    expect(ais.all('#c-panel .empty').map((e) => e.textContent)).toEqual([
      'Aucune carte de skill.',
    ]);
  });

  // ------------------------------------------------------------------ « EE »
  // L'équipement exclusif du perso : sa tuile, ses deux rangs (des cellules de
  // Rangs), ses passifs en lecture, ses chips réglées comme celles d'un skill.
  const EE = `#character/${AER}/ee`;
  const AUTO = 'SYS_BUFF_ACTION_GAUGE_UP';
  const eeCard = (page: Page, card = 'ee-chips') => page.all(`#c-panel [data-card="${card}"]`)[0];
  /** L'aide-mémoire sous les chips : une ligne par effet décrit. */
  const memo = (page: Page) => page.all('#c-panel .c-memo li').map((li) => li.textContent);
  /** L'entrée curée de l'EE que la page avait chargée, telle qu'elle la renvoie. */
  const eeWas = (over: Partial<EeDisk> = {}) => ({
    rank: 'A',
    rank10: 'S',
    chipHide: [],
    chipAdd: [],
    ...over,
  });
  /** Un enregistrement qui écrit l'EE envoyé — ses rangs, ses chips — sur le disque factice. */
  const writeEe: NonNullable<Parameters<typeof character>[0]>['saved'] = (body, _, __, disk) => {
    const { ranks, ee } = (
      body as {
        changes: {
          ranks: { field: string; to: string }[];
          ee?: { chipHide: string[]; chipAdd: string[] };
        };
      }
    ).changes;
    for (const r of ranks) {
      if (r.field === 'eeRank') disk.rank = r.to;
      if (r.field === 'eeRank10') disk.rank10 = r.to;
    }
    if (ee) Object.assign(disk, { chipHide: ee.chipHide, chipAdd: ee.chipAdd });
    return { ok: true, log: ['fait'], written: true, stale: false, refused: [] };
  };

  it('`#character/2000055/ee` : la tuile de l’EE, ses deux rangs, ses passifs en lecture, ses chips et leur aide-mémoire', async () => {
    const page = await character({ hash: EE });
    expect(page.window.location.hash).toBe(EE);
    expect(page.subs()[4]).toEqual(['EE', 'true', '', '']);
    expect(page.el('c-panel').getAttribute('aria-labelledby')).toBe('c-tab-ee');
    // Pas de texte à tags ici : le groupe « Aperçu » de la savebar s'efface.
    expect(page.el('c-pv-lang').hidden).toBe(true);

    // L'en-tête : un ITEM — son cadre de rareté, son icône, ses étoiles —, son nom dans la couleur du grade.
    const head = page.all('#c-panel .c-ee')[0];
    expect(head.querySelector('.gv-frame')?.getAttribute('src')).toBe(
      'https://img.test/images/ui/bg/TI_Slot_Unique.webp',
    );
    expect(head.querySelector('.gv-icon')?.getAttribute('src')).toBe(
      'https://img.test/images/equipment/TI_Equipment_EX_2000055.webp',
    );
    expect(head.querySelector('.gv-tile')?.getAttribute('style')).toBe('width:56px;height:56px');
    expect(head.querySelectorAll('.gv-stars img')).toHaveLength(6);
    expect(page.text(head, '.c-een')).toBe('Super Board');
    expect(head.querySelector('.c-een')?.getAttribute('style')).toBe('color:var(--item-legendary)');
    expect(head.querySelector('.lbl')).toBeNull();

    // Les rangs : deux cellules de Rangs, sur l'échelle des EE (pas de E) plus vide.
    const ranks = eeCard(page, 'ee-ranks');
    expect([...ranks.querySelectorAll('label')].map((l) => l.textContent)).toEqual([
      'Au déblocage',
      'À +10',
    ]);
    expect(page.val(page.cell('eeRank'))).toBe('A');
    expect(page.val(page.cell('eeRank10'))).toBe('S');
    expect([...page.cell('eeRank').options].map((o) => o.value)).toEqual([
      '',
      'S',
      'A',
      'B',
      'C',
      'D',
    ]);
    expect([...ranks.querySelectorAll('.c-rkico')].map((i) => i.getAttribute('src'))).toEqual([
      'https://img.test/images/ui/rank/IG_Event_Rank_A.webp',
      'https://img.test/images/ui/rank/IG_Event_Rank_S.webp',
    ]);

    // Les passifs, en lecture : le déblocage puis +10, le texte tel que le jeu l'écrit.
    const passives = eeCard(page, 'ee-passives');
    expect([...passives.querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      'Déblocage',
      '+10',
    ]);
    expect([...passives.querySelectorAll('.c-desc')].map((d) => d.innerHTML)).toEqual([
      'Penetration <span style="color:#28d9ed">+20%</span> when using To the Beach?',
      'Line one.<br>Line two.',
    ]);
    expect(passives.querySelector('select, input, button')).toBeNull();

    // Les chips : la rangée d'une carte de Skills, « ＋ effet » au bout.
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', '', '✕'],
      ['Silent', '', '✕'],
    ]);
    expect(chip(eeCard(page), AUTO).querySelector('.pv-fx')?.className).toBe('pv-fx buff');
    expect(chip(eeCard(page), 'SYS_NO_DESC').querySelector('.pv-fx')?.className).toBe('pv-fx none');
    expect(page.act('add-chip', eeCard(page)).textContent).toBe('＋ effet');
    // L'aide-mémoire : une chip sans description n'y est pas.
    expect(memo(page)).toEqual(['Priority Increase — Increases the target’s Priority.']);
    expect(page.all('#c-panel .c-memo li')[0].className).toBe('lbl');
    expect(page.all('#c-panel .c-memo li span span')[0].getAttribute('style')).toBe(
      'color:#28d9ed',
    );
    expect(page.count()).toBe('aucune modification');
  });

  it('un second porteur : « porté aussi par … » sous le nom ; sans chip, la carte le dit', async () => {
    const page = await character({
      hash: EE,
      companion: { id: '2700055', name: 'Core Fusion Aer' },
    });
    expect(page.text(page.all('#c-panel .c-ee')[0], '.lbl')).toBe(
      'porté aussi par Core Fusion Aer',
    );
    // Toutes ses chips masquées restent là, barrées ; l'aide-mémoire s'efface.
    const hidden = await character({
      hash: EE,
      ee: { chipHide: [AUTO, 'SYS_NO_DESC'] },
    });
    expect(chips(eeCard(hidden)).map((c) => c[1])).toEqual(['off', 'off']);
    expect(memo(hidden)).toEqual([]);
    expect(hidden.all('#c-panel .c-memo')).toEqual([]);
  });

  it('un perso sans EE : l’onglet est éteint, son `title` le dit ; `…/ee` vaut `fiche`, le clavier le saute', async () => {
    const page = await character({ hash: `#character/${AIS}/ee` });
    expect(page.subs()[4]).toEqual(['EE', 'false', 'pas d’EE', '']);
    expect(page.window.location.hash).toBe(`#character/${AIS}/fiche`);
    expect(page.subs()[0].slice(0, 2)).toEqual(['Fiche', 'true']);
    // Éteint : un clic n'y mène pas, et → passe de Skills à Gear reco.
    page.el('c-tab-ee').click();
    expect(page.window.location.hash).toBe(`#character/${AIS}/fiche`);
    page.sub('skills');
    page.el('c-tab-skills').focus();
    page.fire(page.el('c-tab-skills'), 'keydown', 'ArrowRight');
    expect(page.window.location.hash).toBe(`#character/${AIS}/gear`);

    // Changer de perso depuis l'EE d'Aer : Ais n'en a pas, sa fiche s'ouvre sur « Fiche ».
    const aer = await character({ hash: EE });
    aer.el('c-pick').click();
    aer.all('#hp-results .hp-tile')[1].click();
    await aer.settle();
    await aer.settle();
    expect(aer.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    expect(aer.window.location.hash).toBe(`#character/${AIS}/fiche`);
    expect(aer.subs()[4]).toEqual(['EE', 'false', 'pas d’EE', '']);
  });

  it('les deux rangs : des cellules de Rangs — surlignées, comptées dans CE sous-onglet, envoyées comme elles', async () => {
    const page = await character({ hash: EE, saved: writeEe });
    page.pick(page.cell('eeRank10'), 'A');

    expect(page.cell('eeRank10').className).toBe('dirty');
    expect(eeCard(page, 'ee-ranks').querySelectorAll('.c-rkico')[1].getAttribute('src')).toBe(
      'https://img.test/images/ui/rank/IG_Event_Rank_A.webp',
    );
    expect(page.count()).toBe('1 changement');
    expect(page.all('#c-panel [data-mod="ee-ranks"]')[0].textContent).toBe('modifié');
    expect(page.all('#c-panel [data-mod="ee-chips"]')[0].textContent).toBe('');
    expect(page.subs()[4]).toEqual(['EE', 'true', '', 'dot edit']);
    // Pas dans Fiche : ni son point, ni le badge de sa carte Rangs.
    expect(page.subs()[0][3]).toBe('');
    page.sub('fiche');
    expect(page.all('#c-panel [data-mod="ranks"]')[0].textContent).toBe('');
    page.pick(page.cell('rank'), 'S');
    expect(page.count()).toBe('2 changements');
    expect(page.subs().map((t) => t[3])).toEqual(['dot edit', '', '', '', 'dot edit', '']);
    page.pick(page.cell('rank'), 'A');
    page.sub('ee');
    expect(page.val(page.cell('eeRank10'))).toBe('A');
    page.pick(page.cell('eeRank'), '');
    expect(page.count()).toBe('2 changements');

    await page.save();
    // Les rangs de l'EE partent en cellules ; sans chip touchée, pas de `ee`.
    expect(page.posted()).toEqual([
      {
        id: AER,
        changes: {
          ranks: [
            { id: AER, field: 'eeRank10', from: 'S', to: 'A' },
            { id: AER, field: 'eeRank', from: 'A', to: '' },
          ],
          curated: {},
          was: curated()[AER],
        },
      },
    ]);
    expect(page.count()).toBe('aucune modification');
    expect(page.val(page.cell('eeRank'))).toBe('');
    expect(page.val(page.cell('eeRank10'))).toBe('A');
    expect(page.cell('eeRank10').className).toBe('');
    // Vidé : le cadre perd son icône.
    expect(
      (eeCard(page, 'ee-ranks').querySelectorAll('.c-rkico')[0] as unknown as HTMLElement).hidden,
    ).toBe(true);
  });

  it('✕ masque une chip : barrée, « rétablir », sortie de l’aide-mémoire — comptée ; rétablie, elle ne compte plus', async () => {
    const page = await character({ hash: EE });
    chip(eeCard(page), AUTO).querySelector('button')!.click();

    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', 'off dirty', 'rétablir'],
      ['Silent', '', '✕'],
    ]);
    expect(memo(page)).toEqual([]);
    expect(page.text(eeCard(page), '.card-head .badge.edit')).toBe('modifié');
    expect(page.all('#c-panel [data-mod="ee-ranks"]')[0].textContent).toBe('');
    expect(page.count()).toBe('1 changement');
    expect(page.subs()[4][3]).toBe('dot edit');
    // Le focus reste sur la chip : son bouton, devenu « rétablir ».
    const back = chip(eeCard(page), AUTO).querySelector('button')!;
    expect(page.window.document.activeElement).toBe(back as unknown as Element);
    expect(back.getAttribute('aria-label')).toBe('Rétablir Priority Increase');

    back.click();
    expect(chips(eeCard(page)).map((c) => c[1])).toEqual(['', '']);
    expect(memo(page)).toHaveLength(1);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[4][3]).toBe('');
    expect(page.el('c-save').disabled).toBe(true);
  });

  it('« ＋ effet » : le picker d’effets de Skills sur le catalogue — l’effet choisi s’ajoute, décrit dessous ; ✕ le retire', async () => {
    const page = await character({ hash: EE, ee: { chipAdd: ['7'] } });
    expect(chips(eeCard(page))[2]).toEqual(['Increased Attack', '', '✕']);
    page.act('add-chip', eeCard(page)).click();

    expect(page.el('hp-modal').hidden).toBe(false);
    expect(page.el('hp-title').textContent).toBe('Ajouter un effet — Super Board');
    expect(page.el('hp-q').placeholder).toBe('Chercher un effet…');
    expect(page.el('hp-results').classList.contains('rows')).toBe(true);
    // Par nom, homonymes départagés ; l'effet déjà ajouté n'est plus proposé.
    expect(tiles(page)).toEqual(['Burned', 'Immunity (buff)', 'Immunity (irremovable, buff)']);
    expect(page.all('#hp-filters .hp-seg button').map((b) => b.textContent)).toEqual([
      'Tous',
      'Buffs',
      'Debuffs',
    ]);

    page.all('#hp-results .hp-tile')[0].click();
    expect(page.el('hp-modal').hidden).toBe(true);
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', '', '✕'],
      ['Silent', '', '✕'],
      ['Increased Attack', '', '✕'],
      ['Burned', 'dirty', '✕'],
    ]);
    expect(chip(eeCard(page), '1', 'add').querySelector('.badge')?.textContent).toBe('ajoutée');
    expect(chip(eeCard(page), '1', 'add').querySelector('button')?.getAttribute('aria-label')).toBe(
      'Retirer Burned',
    );
    // L'aide-mémoire suit : la chip visible, puis l'ajout que le catalogue décrit.
    expect(memo(page)).toEqual([
      'Priority Increase — Increases the target’s Priority.',
      'Burned — Takes damage every turn.',
    ]);
    expect(page.count()).toBe('1 changement');
    expect(page.subs()[4][3]).toBe('dot edit');
    expect(page.window.document.activeElement).toBe(
      page.act('add-chip', eeCard(page)) as unknown as Element,
    );

    // ✕ sur l'ajout du picker : il ne compte plus ; sur celui du disque : il compte.
    chip(eeCard(page), '1', 'add').querySelector('button')!.click();
    expect(page.count()).toBe('aucune modification');
    expect(memo(page)).toHaveLength(1);
    chip(eeCard(page), '7', 'add').querySelector('button')!.click();
    expect(chips(eeCard(page))).toHaveLength(2);
    expect(page.count()).toBe('1 changement');
  });

  it('« Enregistrer » : un rang et des chips en UN envoi — les deux listes ENTIÈRES et l’entrée chargée ; le disque relu n’a plus rien en attente', async () => {
    const page = await character({
      hash: EE,
      saved: writeEe,
      // `legacy` : une ref héritée du fichier, que la carte ne montre pas ; `404`, hors catalogue.
      ee: { chipHide: ['SYS_NO_DESC', 'legacy'], chipAdd: ['404'] },
    });
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', '', '✕'],
      ['Silent', 'off', 'rétablir'],
      ['404', '', '✕'],
    ]);
    expect(page.count()).toBe('aucune modification');

    page.pick(page.cell('eeRank'), 'S');
    chip(eeCard(page), 'SYS_NO_DESC').querySelector('button')!.click();
    chip(eeCard(page), AUTO).querySelector('button')!.click();
    page.act('add-chip', eeCard(page)).click();
    page.all('#hp-results .hp-tile')[0].click();
    expect(page.count()).toBe('4 changements');

    const states = page.states();
    await page.save();
    expect(page.posted()).toEqual([
      {
        id: AER,
        changes: {
          ranks: [{ id: AER, field: 'eeRank', from: 'A', to: 'S' }],
          curated: {},
          was: curated()[AER],
          ee: {
            chipHide: ['legacy', AUTO],
            chipAdd: ['404', '1'],
            was: eeWas({ chipHide: ['SYS_NO_DESC', 'legacy'], chipAdd: ['404'] }),
          },
        },
      },
    ]);
    expect(page.states()).toBe(states + 1);
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[4][3]).toBe('');
    // Ce que le disque porte maintenant n'est plus « modifié ».
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', 'off', 'rétablir'],
      ['Silent', '', '✕'],
      ['404', '', '✕'],
      ['Burned', '', '✕'],
    ]);
    expect(page.val(page.cell('eeRank'))).toBe('S');
    expect(page.text(eeCard(page), '.card-head .badge.edit')).toBe('');
  });

  it('un refus situé : la carte des chips cerclée, son message dessous, sa saisie gardée — la cellule refusée montre le disque', async () => {
    const page = await character({
      hash: EE,
      saved: () => ({
        ok: false,
        log: ['REFUSÉ'],
        written: false,
        stale: false,
        refused: [
          { field: 'ee', reason: '« x » : pas une chip de cet EE' },
          { field: 'eeRank10', reason: 'la page avait « S », le disque porte « A »' },
        ],
      }),
    });
    chip(eeCard(page), AUTO).querySelector('button')!.click();
    page.pick(page.cell('eeRank10'), 'B');
    await page.save();

    expect(eeCard(page).classList.contains('ko')).toBe(true);
    expect(page.text(eeCard(page), '.card-head .badge.ko')).toBe('refusé');
    expect(page.text(eeCard(page), '[data-err="ee"]')).toBe('« x » : pas une chip de cet EE');
    expect(chips(eeCard(page))[0]).toEqual(['Priority Increase', 'off dirty', 'rétablir']);
    // La cellule refusée n'est plus « modifiée » : le disque, cerclé, son refus dessous.
    expect(page.cell('eeRank10').className).toBe('refused');
    expect(page.val(page.cell('eeRank10'))).toBe('S');
    expect(eeCard(page, 'ee-ranks').classList.contains('ko')).toBe(true);
    expect(page.text(eeCard(page, 'ee-ranks'), '[data-err="eeRank10"]')).toBe(
      'la page avait « S », le disque porte « A »',
    );
    expect(page.count()).toBe('1 changement2 refus');
    expect(page.subs()[4][3]).toBe('dot ko');
    // Rien de tout ça n'est de la Fiche.
    expect(page.subs()[0][3]).toBe('');
    page.sub('fiche');
    expect(page.all('#c-panel [data-card="ranks"]')[0].classList.contains('ko')).toBe(false);
    page.sub('ee');

    // Y retoucher lève le refus des chips.
    chip(eeCard(page), 'SYS_NO_DESC').querySelector('button')!.click();
    expect(eeCard(page).classList.contains('ko')).toBe(false);
    expect(page.text(eeCard(page), '[data-err="ee"]')).toBe('');
    expect(page.count()).toBe('2 changements1 refus');
  });

  it('`stale` : l’entrée de l’EE avait changé — la saisie reste, « Recharger » montre le disque', async () => {
    const page = await character({
      hash: EE,
      saved: (_, __, ___, disk) => {
        // L'admin avait masqué l'autre chip entre-temps : rien n'est écrit.
        disk.chipHide = ['SYS_NO_DESC'];
        return {
          ok: false,
          log: ['REFUSÉ'],
          written: false,
          stale: true,
          refused: [{ field: 'ee', reason: 'le disque a changé depuis le chargement' }],
        };
      },
    });
    chip(eeCard(page), AUTO).querySelector('button')!.click();
    await page.save();

    expect(chips(eeCard(page)).map(([, state]) => state)).toEqual(['off dirty', '']);
    expect(page.text(eeCard(page), '[data-err="ee"]')).toBe(
      'le disque a changé depuis le chargement',
    );
    page.all('.stale-note [data-act="stale-reload"]')[0].click();
    await page.settle();
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', '', '✕'],
      ['Silent', 'off', 'rétablir'],
    ]);
    expect(page.el('c-save').disabled).toBe(true);
  });

  it('« Annuler » rend l’EE du disque ; changer de sous-onglet garde la saisie, `canLeave` la retient', async () => {
    const page = await character({ hash: EE, ee: { chipHide: [AUTO] } });
    chip(eeCard(page), AUTO).querySelector('button')!.click();
    page.pick(page.cell('eeRank'), 'C');
    page.act('add-chip', eeCard(page)).click();
    page.all('#hp-results .hp-tile')[1].click();
    expect(page.count()).toBe('3 changements');

    page.sub('skills');
    expect(page.subs()[4][3]).toBe('dot edit');
    page.sub('ee');
    expect(page.val(page.cell('eeRank'))).toBe('C');
    expect(page.cell('eeRank').className).toBe('dirty');
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', 'dirty', '✕'],
      ['Silent', '', '✕'],
      ['Immunity', 'dirty', '✕'],
    ]);
    // Quitter l'onglet avec l'EE en attente : sur confirmation.
    page.confirm.mockReturnValueOnce(false);
    page.all('#tabs [data-tab="effects"]')[0].click();
    expect(page.confirm).toHaveBeenCalledWith(expect.stringContaining('3 changements'));
    expect(page.el('tab-character').hidden).toBe(false);

    page.el('c-reset').click();
    await page.settle();
    await page.settle();
    expect(page.count()).toBe('aucune modification');
    expect(page.val(page.cell('eeRank'))).toBe('A');
    expect(chips(eeCard(page))).toEqual([
      ['Priority Increase', 'off', 'rétablir'],
      ['Silent', '', '✕'],
    ]);
    expect(page.posted()).toEqual([]);
  });

  // ---------------------------------------------------------------- Gear reco
  // Le dernier sous-onglet : l'ancienne section « Gear reco » des Données,
  // devenue un module (`tabs/gear.js`) que la fiche monte pour son perso. Son UI
  // et ses routes n'ont pas bougé ; son en-tête et son picker de perso, si.

  /** La page ouverte sur Gear reco, son état et son premier aperçu arrivés. */
  async function geared(
    hash = `#character/${AER}/gear`,
    opts: Parameters<typeof character>[0] = {},
  ) {
    const page = await character({ ...opts, hash });
    for (let i = 0; i < 6; i++) await page.settle();
    return page;
  }

  it('Gear reco : y venir monte le module pour le perso de la fiche, son état lu une fois', async () => {
    const page = await character({ hash: `#character/${AER}` });
    // Plus de section à lui : ni onglet dans le menu, ni `<section>`.
    expect(page.all('#tabs [data-tab="gear"]')).toEqual([]);
    expect(page.el('tab-gear')).toBeNull();
    expect(page.all('#tabs [data-group="data"]').map((b) => b.dataset.tab)).toEqual([
      'ranks',
      'gamedata',
      'extractor',
    ]);

    await page.gear();
    expect(page.window.location.hash).toBe(`#character/${AER}/gear`);
    expect(page.subs()[5]).toEqual(['Gear reco', 'true', '', '']);
    expect(page.el('c-panel').hidden).toBe(true);
    expect(page.el('c-panel').innerHTML).toBe('');
    expect(page.el('c-gear').hidden).toBe(false);
    expect(page.gearStates()).toEqual([`/api/gear-reco/state?id=${AER}`]);
    // Ni en-tête de perso ni « Changer de perso » à lui : la fiche les a.
    expect(page.el('g-who')).toBeNull();
    expect(page.el('g-pick')).toBeNull();
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');
    // Sa savebar, ses onglets de builds, la carte du premier.
    expect(page.el('g-bar').hidden).toBe(false);
    expect(page.gearCount()).toBe('aucune modification');
    expect(page.builds()).toEqual([
      ['Speed', 'true', ''],
      ['Critical Strike', 'false', ''],
    ]);
    expect(page.buildName()).toBe('Speed');
    expect(page.all('#g-pv-lang button').map((b) => b.textContent)).toEqual([
      'en',
      'fr',
      'es',
      'jp',
      'kr',
      'zh',
    ]);
    // Au-dessus de sa barre, qui enregistre quoi ; la barre de la fiche reste,
    // sans langue d'aperçu (ce sous-onglet a la sienne).
    expect(page.all('#c-gear > p.hint')[0].textContent).toContain(
      '« Enregistrer » de la fiche, au-dessus, ne les envoie pas',
    );
    expect(page.el('c-bar').hidden).toBe(false);
    expect(page.el('c-pv-lang').hidden).toBe(true);

    // Un autre sous-onglet, puis le retour : le module est resté monté, rien n'est relu.
    page.sub('fiche');
    expect(page.el('c-gear').hidden).toBe(true);
    expect(page.el('c-panel').hidden).toBe(false);
    expect(page.all('#c-panel .c-card').length).toBeGreaterThan(0);
    await page.gear();
    expect(page.gearStates()).toHaveLength(1);
    expect(page.builds()).toHaveLength(2);
  });

  it('`#character/<id>/gear/build/2/picker/weapons` : le n-ième build, et son picker d’armes', async () => {
    const page = await geared(`#character/${AER}/gear/build/2/picker/weapons`);
    // L'adresse dit le sous-onglet, pas le build montré.
    expect(page.window.location.hash).toBe(`#character/${AER}/gear`);
    expect(page.builds().map((b) => b.slice(0, 2))).toEqual([
      ['Speed', 'false'],
      ['Critical Strike', 'true'],
    ]);
    expect(page.buildName()).toBe('Critical Strike');
    expect(page.el('g-modal').hidden).toBe(false);
    expect(page.el('g-modal-title').textContent).toBe('Choisir les armes');
    // Les armes de la classe du perso de la fiche (striker), celle du build cochée.
    expect(page.tiles()).toEqual([
      ['Surefire Greatsword', 'true'],
      ['Twin B', 'false'],
    ]);
    expect(page.el('g-tally').textContent).toBe('1 choisie sur 2 · striker');

    // Sans picker ; un rang hors des builds est borné au dernier.
    const far = await geared(`#character/${AER}/gear/build/9`);
    expect(far.builds().map((b) => b[1])).toEqual(['false', 'true']);
    expect(far.el('g-modal').hidden).toBe(true);
  });

  it('les anciens liens : `#gear/<id>…` vaut `#character/<id>/gear…`, mêmes effets', async () => {
    const page = await geared(`#gear/${AER}/build/2/picker/weapons`);
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.all('#tabs [data-tab="character"]')[0].getAttribute('aria-selected')).toBe('true');
    expect(page.window.location.hash).toBe(`#character/${AER}/gear`);
    expect(page.subs()[5].slice(0, 2)).toEqual(['Gear reco', 'true']);
    expect(page.builds().map((b) => b[1])).toEqual(['false', 'true']);
    expect(page.el('g-modal').hidden).toBe(false);
    expect(page.el('g-modal-title').textContent).toBe('Choisir les armes');

    // `#gear/<id>` : le perso, son premier build — ici aucun —, pas de picker.
    const plain = await geared(`#gear/${AIS}`);
    expect(plain.window.location.hash).toBe(`#character/${AIS}/gear`);
    expect(plain.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    expect(plain.gearStates()).toEqual([`/api/gear-reco/state?id=${AIS}`]);
    expect(plain.all('#g-list .empty')[0].textContent).toBe(
      'Aucun build pour ce perso : « ＋ build » en ajoute un.',
    );
    expect(plain.el('g-modal').hidden).toBe(true);

    // `#gear` seul : la fiche, faute de perso sur le récap — le perso choisi s'ouvre sur Gear reco.
    const bare = await geared('#gear');
    expect(bare.el('tab-character').hidden).toBe(false);
    expect(bare.gearStates()).toEqual([]);
    expect(bare.el('hp-modal')).toBeNull();
    expect(bare.all('#c-panel .c-recap')).toHaveLength(1);
    bare.el('c-pick').click();
    bare.all('#hp-results .hp-tile')[0].click();
    for (let i = 0; i < 6; i++) await bare.settle();
    expect(bare.window.location.hash).toBe(`#character/${AER}/gear`);
    expect(bare.builds()).toHaveLength(2);
  });

  it('Gear reco : les onglets de builds — clic, clavier, « ＋ build » — et le point du sous-onglet', async () => {
    const page = await geared();
    const tab = (i: number) => page.all('#g-tabs [role="tab"]')[i];
    tab(1).click();
    expect(page.buildName()).toBe('Critical Strike');
    expect(page.el('g-list').getAttribute('role')).toBe('tabpanel');
    expect(page.el('g-list').getAttribute('aria-labelledby')).toBe(tab(1).id);
    // → depuis le dernier revient au premier ; changer d'onglet ne redemande pas l'aperçu.
    page.fire(tab(1), 'keydown', 'ArrowRight');
    expect(page.builds().map((b) => b[1])).toEqual(['true', 'false']);
    expect(page.gearPreviews()).toHaveLength(1);

    // « ＋ build » : un onglet de plus, montré, en erreur tant qu'il n'a pas de nom.
    page.el('g-add').click();
    expect(page.builds()).toEqual([
      ['Speed', 'false', ''],
      ['Critical Strike', 'false', ''],
      ['Build 3', 'true', 'dot ko'],
    ]);
    expect(page.gearCount()).toContain('1 changement');
    expect(page.gearCount()).toContain('sans nom');
    page.mention('pvp');
    expect(page.builds()[2]).toEqual(['PvP', 'true', 'dot edit']);
    expect(page.gearCount()).toBe('1 changement');
    // Le sous-onglet de la fiche porte le point ; sa savebar ne compte pas les builds.
    expect(page.subs()[5]).toEqual(['Gear reco', 'true', '', 'dot edit']);
    expect(page.count()).toBe('aucune modification');
    expect(page.el('c-save').disabled).toBe(true);

    // « Annuler » de SA barre relit les builds du disque.
    page.el('g-reset').click();
    for (let i = 0; i < 6; i++) await page.settle();
    expect(page.gearStates()).toHaveLength(2);
    expect(page.builds()).toHaveLength(2);
    expect(page.gearCount()).toBe('aucune modification');
    expect(page.subs()[5][3]).toBe('');
  });

  it('Gear reco : l’aperçu — une requête pour tous les builds, la langue de la barre, 400 ms après une frappe', async () => {
    const page = await geared(`#character/${AER}/gear/build/2`);
    // Les builds tels qu'ils partiraient : intacts, ceux du disque.
    expect(page.gearPreviews()).toEqual([{ builds: gearDisk()[AER], lang: 'en' }]);
    const pv = () => page.card().querySelector('[data-pv]')?.textContent ?? '';
    expect(pv()).toContain('Surefire Greatsword');
    expect(pv()).toContain('en: Crit first.');

    // Une autre langue : une requête, aussitôt.
    page.all('#g-pv-lang button[data-lang="fr"]')[0].click();
    await page.settle();
    await page.settle();
    expect(page.gearPreviews()).toHaveLength(2);
    expect(page.gearPreviews()[1]).toMatchObject({ lang: 'fr' });
    expect(pv()).toContain('fr: Le crit d’abord.');

    // Une frappe dans la note : rien avant 400 ms, puis les builds retouchés.
    page.type(page.note(), 'Crit, then speed.');
    expect(page.gearPreviews()).toHaveLength(2);
    await page.preview();
    expect(page.gearPreviews()).toHaveLength(3);
    expect(page.gearPreviews()[2]).toMatchObject({
      lang: 'fr',
      builds: [{}, { note: { en: 'Crit, then speed.' } }],
    });
    expect(page.gearCount()).toBe('1 changement');
  });

  it('Gear reco : un picker de pièces — cocher puis « Valider » pose, Échap ferme sans rien poser', async () => {
    const page = await geared();
    const add = () =>
      page
        .card()
        .querySelector(
          '[data-act="pick"][data-slot="weapons"][data-i="-1"]',
        ) as unknown as HTMLElement;
    const pieces = () => page.all('#g-list .g-gear .g-item-n').map((n) => n.textContent);
    expect(pieces()).toEqual(['Surefire Greatsword', 'Death’s Hold']);

    add().click();
    expect(page.el('g-modal').hidden).toBe(false);
    page.all('#g-results .g-tile')[1].click();
    expect(page.tiles()).toEqual([
      ['Surefire Greatsword', 'true'],
      ['Twin B', 'true'],
    ]);
    page.fire(page.el('g-q'), 'keydown', 'Escape');
    expect(page.el('g-modal').hidden).toBe(true);
    expect(pieces()).toEqual(['Surefire Greatsword', 'Death’s Hold']);
    expect(page.gearCount()).toBe('aucune modification');

    add().click();
    page.all('#g-results .g-tile')[1].click();
    page.all('#g-foot [data-pk="ok"]')[0].click();
    expect(page.el('g-modal').hidden).toBe(true);
    expect(pieces()).toEqual(['Surefire Greatsword', 'Twin B', 'Death’s Hold']);
    expect(page.gearCount()).toBe('1 changement');
    expect(page.builds()[0]).toEqual(['Speed', 'true', 'dot edit']);

    // Les autres slots ouvrent la même modale : les talismans, le mix de sets.
    (
      page
        .card()
        .querySelector('[data-act="pick"][data-slot="talismans"]') as unknown as HTMLElement
    ).click();
    expect(page.el('g-modal-title').textContent).toBe('Choisir les talismans');
    expect(page.tiles()).toEqual([
      ['Rogue’s Charm', 'true'],
      ['Undertaker’s Charm', 'true'],
    ]);
    page.el('g-close').click();
    (
      page.card().querySelector('[data-act="pick"][data-slot="sets"]') as unknown as HTMLElement
    ).click();
    expect(page.el('g-modal-title').textContent).toBe('Composer les sets');
    expect(page.el('g-tally').textContent).toBe('Speed Set · 4 pièces');
    page.el('g-close').click();
    expect(page.el('g-modal').hidden).toBe(true);
  });

  it('Gear reco : « Enregistrer » de SA barre poste les builds, à part ; celle de la fiche ne les envoie pas', async () => {
    const page = await geared();
    page.mention('pvp');
    expect(page.gearCount()).toBe('1 changement');
    expect(page.builds()[0]).toEqual(['Speed (PvP)', 'true', 'dot edit']);
    // La savebar de la fiche ne compte pas les builds : son bouton reste éteint.
    expect(page.count()).toBe('aucune modification');
    expect(page.el('c-save').disabled).toBe(true);
    await page.save();
    expect(page.posted()).toEqual([]);
    expect(page.gearPosted()).toEqual([]);

    // Un rang en plus : la fiche part seule, les builds restent en attente.
    page.sub('fiche');
    page.pick(page.cell('rank'), 'S');
    expect(page.count()).toBe('1 changement');
    await page.save();
    expect(page.posted()).toHaveLength(1);
    expect(page.gearPosted()).toEqual([]);
    expect(page.subs()[5]).toEqual(['Gear reco', 'false', '', 'dot edit']);
    await page.gear();
    expect(page.gearStates()).toHaveLength(1);
    expect(page.gearCount()).toBe('1 changement');

    // Sa barre : la liste entière du perso, un build intact tel que le disque l'écrit.
    await page.gearSave();
    const [speed, crit] = gearDisk()[AER];
    expect(page.gearPosted()).toEqual([
      { id: AER, builds: [{ tags: ['pvp'], ...speed }, crit], was: gearDisk()[AER] },
    ]);
    // Écrit : le disque est relu, le build montré reste le même.
    expect(page.gearStates()).toHaveLength(2);
    expect(page.gearCount()).toBe('aucune modification');
    expect(page.builds()).toEqual([
      ['Speed (PvP)', 'true', ''],
      ['Critical Strike', 'false', ''],
    ]);
    expect(page.subs()[5][3]).toBe('');
    expect(page.posted()).toHaveLength(1);
  });

  it('Gear reco : Réacteur et Module Chaos — jetons ajoutés à l’ordre, effets de la classe dans l’ordre des clics', async () => {
    const page = await geared();
    // Le Module ne propose que les effets de la classe du perso (striker).
    const toggles = () =>
      page
        .all('#g-list [data-act="module"]')
        .map((b) => [b.dataset.effect, b.getAttribute('aria-pressed')]);
    expect(toggles()).toEqual([
      ['UO_MODULE_ATTACKER_01', 'false'],
      ['UO_MODULE_ATTACKER_02', 'false'],
    ]);
    const tok = (t: string) =>
      page.all('#g-list [data-act="reactor-add"]').find((b) => b.dataset.tok === t)!;
    tok('ELEM DMG UP%').click();
    tok('CHD').click();
    const mod = (e: string) =>
      page.all('#g-list [data-act="module"]').find((b) => b.dataset.effect === e)!;
    mod('UO_MODULE_ATTACKER_02').click();
    mod('UO_MODULE_ATTACKER_01').click();
    expect(toggles()).toEqual([
      ['UO_MODULE_ATTACKER_01', 'true'],
      ['UO_MODULE_ATTACKER_02', 'true'],
    ]);
    // Un jeton inconnu tapé à la main : l'erreur retient l'envoi.
    const reactor = () => page.all('#g-list [data-t="reactor"]')[0] as unknown as HTMLInputElement;
    expect(reactor().value).toBe('ELEM DMG UP%>CHD');
    page.type(reactor(), 'ELEM DMG UP%>SPD');
    expect(page.card().textContent).toContain('ligne inconnue « SPD »');
    // Des blancs autour des séparateurs : l'ordre s'écrit sans eux (R-062).
    page.type(reactor(), ' ELEM DMG UP% > CHD ');
    // « Critical Strike » porte une note sur le disque : son module s'écrit AVANT elle.
    page.all('#g-tabs [role="tab"]')[1].click();
    mod('UO_MODULE_ATTACKER_01').click();

    await page.gearSave();
    const [speed, crit] = gearDisk()[AER];
    // Les clés nouvelles à leur place, celle de G_KEYS (R-061).
    const sent = (page.gearPosted()[0] as { builds: Record<string, unknown>[] }).builds;
    expect(Object.keys(sent[0]).slice(-2)).toEqual(['reactor', 'module']);
    expect(Object.keys(sent[1]).slice(-2)).toEqual(['module', 'note']);
    expect(page.gearPosted()).toEqual([
      {
        id: AER,
        builds: [
          {
            ...speed,
            reactor: 'ELEM DMG UP%>CHD',
            module: ['UO_MODULE_ATTACKER_02', 'UO_MODULE_ATTACKER_01'],
          },
          { ...crit, module: ['UO_MODULE_ATTACKER_01'] },
        ],
        was: gearDisk()[AER],
      },
    ]);
  });

  it('Gear reco : l’aperçu montre le Réacteur et le Module saisis, sous les sets', async () => {
    const page = await geared();
    const tok = (t: string) =>
      page.all('#g-list [data-act="reactor-add"]').find((b) => b.dataset.tok === t)!;
    tok('ELEM DMG UP%').click();
    tok('ATK%').click();
    page
      .all('#g-list [data-act="module"]')
      .find((b) => b.dataset.effect === 'UO_MODULE_ATTACKER_02')!
      .click();
    await page.preview();
    const pv = page.card();
    const rows = [...pv.querySelectorAll('.pv-row')].map(
      (r) => r.querySelector('.pv-lbl')?.textContent,
    );
    expect(rows).toEqual(['Weapon', 'Réacteur du chaos', 'Module du chaos', 'Notes']);
    const chips = [...pv.querySelectorAll('.pv-prio .pv-chip')];
    expect(chips.map((c) => c.textContent)).toEqual(['DMG UP%', 'ATK%']);
    // La ligne élémentaire : les cinq éléments, et le tooltip dit laquelle.
    expect(chips[0].getAttribute('title')).toBe('La ligne de l’élément de la cible.');
    expect(chips[0].querySelectorAll('.pv-elems img')).toHaveLength(5);
    expect(pv.querySelector('.pv-mods')?.textContent).toBe('UO_MODULE_ATTACKER_02 (en)');
  });

  it('Gear reco : un build retiré se remet ; une langue refusée laisse la note « à retraduire »', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      translated: (texts) => ({
        results: texts.map((t) => ({ fr: `fr: ${t}` })),
        provider: 'deepl',
      }),
    });
    page.disk.gear[AER][1].note = { en: 'Crit first.', fr: 'Le crit.', kr: '치명 우선.' };
    await page.gear();
    const names = () => page.all('#g-tabs [role="tab"]').map((t) => t.textContent);
    const before = names();
    page.all('#g-tabs [role="tab"]')[1].click();
    page.act('del', page.card()).click();
    expect(names()).toHaveLength(before.length - 1);
    page.all('[data-act="undo-remove"]')[0].click();
    expect(names()).toEqual(before);
    expect(page.gearCount()).toBe('aucune modification');

    page.type(page.note(), 'Crit first, then speed.');
    page.act('translate', page.card()).click();
    expect(page.el('g-save').disabled).toBe(true);
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.el('g-save').disabled).toBe(false);
    expect(page.all('#g-list [data-stale]')[0].textContent).toBe('à retraduire');
    expect(page.el('log').textContent).toContain('kr (1 texte)');
  });

  it('Gear reco : une note que le disque sait en retard est « à retraduire », et repart au traducteur', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      translated: deepl,
      late: [['Crit first.', 'fr', 'Vieux.']],
    });
    page.disk.gear[AER][1].note = { en: 'Crit first.', fr: 'Vieux.' };
    await page.gear();
    page.all('#g-tabs [role="tab"]')[1].click();
    expect(page.all('#g-list [data-stale]')[0].textContent).toBe('à retraduire');
    expect(page.gearCount()).toBe('aucune modification');
    page.act('translate', page.card()).click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.note('fr').value.replace(/^\n/, '')).toBe('fr:Crit first.');
    expect(page.all('#g-list [data-stale]')[0].textContent).toBe('');
  });

  it('Gear reco : un anglais corrigé puis ENREGISTRÉ — « Traduire » n’a rien à faire, « Tout retraduire » réécrit ses cinq langues', async () => {
    const page = await character({
      hash: `#character/${AER}`,
      translated: (texts) => ({
        results: texts.map((t) =>
          Object.fromEntries(['fr', 'es', 'jp', 'kr', 'zh'].map((l) => [l, `${l}: ${t}`])),
        ),
        provider: 'deepl',
      }),
    });
    // « Critical Strike » traduit partout sur le disque, contre l'ancien anglais.
    page.disk.gear[AER][1].note = {
      en: 'Crit first.',
      fr: 'Le crit d’abord.',
      es: 'Crítico primero.',
      jp: 'クリ優先。',
      kr: '치명 우선.',
      zh: '暴击优先。',
    };
    await page.gear();
    page.all('#g-tabs [role="tab"]')[1].click();
    page.type(page.note(), 'Crit first, then speed.');
    await page.gearSave();
    expect(page.disk.gear[AER][1].note).toEqual({
      en: 'Crit first, then speed.',
      fr: 'Le crit d’abord.',
      es: 'Crítico primero.',
      jp: 'クリ優先。',
      kr: '치명 우선.',
      zh: '暴击优先。',
    });
    expect(page.gearCount()).toBe('aucune modification');
    const text = (lang: string) => page.note(lang).value.replace(/^\n/, '');

    // Le disque relu : son anglais fait foi, « Traduire » ne renvoie plus rien.
    page.act('translate', page.card()).click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.gearTranslations()).toEqual([]);
    expect(page.el('log').textContent).toContain('Rien à traduire');

    // « Tout retraduire » : la note part, d'un appel, et ses cinq langues sont réécrites.
    const again = page.act('retranslate', page.card());
    expect(again.textContent).toBe('Tout retraduire');
    expect(again.title).toContain('ÉCRASE les 5 langues');
    again.click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.gearTranslations()).toEqual([{ texts: ['Crit first, then speed.'] }]);
    expect(['fr', 'es', 'jp', 'kr', 'zh'].map(text)).toEqual(
      ['fr', 'es', 'jp', 'kr', 'zh'].map((l) => `${l}: Crit first, then speed.`),
    );
    expect(text('en')).toBe('Crit first, then speed.');
    // Rien n'est écrit avant « Enregistrer » : le build compte, le disque n'a pas bougé.
    expect(page.gearCount()).toBe('1 changement');
    expect(page.disk.gear[AER][1].note?.fr).toBe('Le crit d’abord.');
    expect(page.act('translate', page.card()).disabled).toBe(false);
    expect(page.act('retranslate', page.card()).disabled).toBe(false);
  });

  it('Gear reco : le disque a changé — la saisie reste, « Recharger » montre le disque', async () => {
    const page = await geared(undefined, {
      gearSaved: () => ({ ok: false, log: ['refusé'], written: false, stale: true, issues: [] }),
    });
    page.mention('pvp');
    await page.gearSave();
    expect(page.gearCount()).toBe('1 changement');
    expect(page.all('#g-bar .stale-note')).toHaveLength(1);
    page.all('#g-bar [data-act="stale-reload"]')[0].click();
    for (let i = 0; i < 4; i++) await page.settle();
    expect(page.gearCount()).toBe('aucune modification');
    expect(page.all('#g-bar .stale-note')).toEqual([]);
  });

  it('Gear reco : un refus du serveur se pose sur son build, rien n’est relu ; une erreur retient l’envoi', async () => {
    const page = await geared(undefined, {
      gearSaved: () => ({
        ok: false,
        log: ['refusé'],
        written: false,
        issues: [{ build: 1, slot: 'note', message: 'tag inconnu {B/nope}' }],
      }),
    });
    page.mention('pvp');
    await page.gearSave();
    expect(page.gearPosted()).toHaveLength(1);
    expect(page.gearStates()).toHaveLength(1);
    expect(page.el('journal').dataset.state).toBe('ko');
    // Le build 2 porte l'erreur : son onglet en rouge, la savebar la compte.
    expect(page.builds()).toEqual([
      ['Speed (PvP)', 'true', 'dot edit'],
      ['Critical Strike', 'false', 'dot ko'],
    ]);
    expect(page.gearCount()).toContain('1 erreur');
    page.all('#g-tabs [role="tab"]')[1].click();
    expect(page.card().classList.contains('ko')).toBe(true);
    expect(
      page.all('#g-list .g-iss[data-iss="note"] .badge.error').map((b) => b.textContent),
    ).toEqual(['tag inconnu {B/nope}']);

    // Tant qu'il en reste une, rien n'est envoyé : le journal dit laquelle.
    await page.gearSave();
    expect(page.gearPosted()).toHaveLength(1);
    expect(page.el('log').textContent).toContain('Rien n’est envoyé tant qu’il reste des erreurs');
    expect(page.el('log').textContent).toContain(
      'build 2 « Critical Strike » · Note : tag inconnu',
    );
    // Le build retouché ne porte plus l'erreur du dernier enregistrement.
    page.type(page.note(), 'Crit.');
    expect(page.builds()[1]).toEqual(['Critical Strike', 'true', 'dot edit']);
  });

  it('`dirty` et `canLeave` communs : des builds en attente retiennent l’onglet et le changement de perso', async () => {
    const page = await geared();
    const leave = () => page.all('#tabs [data-tab="effects"]')[0].click();
    const unload = () => {
      const event = new page.window.Event('beforeunload', { cancelable: true });
      (page.window.onbeforeunload as unknown as (e: unknown) => void)(event);
      return event.defaultPrevented;
    };
    const hero = (id: string) => page.all('#hp-results .hp-tile').find((t) => t.dataset.id === id)!;
    expect(unload()).toBe(false);

    page.mention('pvp');
    expect(unload()).toBe(true);
    page.confirm.mockReturnValueOnce(false);
    leave();
    expect(page.el('tab-character').hidden).toBe(false);
    expect(page.confirm).toHaveBeenLastCalledWith(
      '1 changement non enregistré sur Aer. Quitter l’onglet ? Ils restent en attente tant que la page n’est pas rechargée.',
    );

    // « Annuler » de la fiche relit la fiche, pas les builds.
    page.sub('fiche');
    page.pick(page.cell('rank'), 'S');
    page.el('c-reset').click();
    await page.settle();
    await page.settle();
    expect(page.count()).toBe('aucune modification');
    expect(page.subs()[5][3]).toBe('dot edit');
    expect(unload()).toBe(true);

    // Un rang et un build : comptés ensemble avant de changer de perso.
    page.pick(page.cell('rank'), 'S');
    page.el('c-pick').click();
    page.confirm.mockReturnValueOnce(false);
    hero(AIS).click();
    expect(page.confirm).toHaveBeenLastCalledWith(
      'Abandonner 2 changements non enregistrés sur Aer ?',
    );
    expect(page.all('#c-who strong')[0].textContent).toBe('Aer');

    hero(AIS).click();
    for (let i = 0; i < 6; i++) await page.settle();
    expect(page.all('#c-who strong')[0].textContent).toBe('Ais Wallenstein');
    // Les builds d'Aer sont oubliés ; ceux d'Ais ne sont lus qu'en venant sur Gear reco.
    expect(unload()).toBe(false);
    expect(page.subs()[5][3]).toBe('');
    expect(page.gearStates()).toHaveLength(1);
    await page.gear();
    expect(page.gearStates()).toEqual([
      `/api/gear-reco/state?id=${AER}`,
      `/api/gear-reco/state?id=${AIS}`,
    ]);
    expect(page.builds()).toEqual([]);
    expect(page.all('#g-list .empty')[0].textContent).toBe(
      'Aucun build pour ce perso : « ＋ build » en ajoute un.',
    );

    // Retour à Aer, sur Gear reco : ses builds relus du disque, la saisie abandonnée.
    page.el('c-pick').click();
    hero(AER).click();
    for (let i = 0; i < 6; i++) await page.settle();
    expect(page.gearStates()).toHaveLength(3);
    expect(page.builds()).toEqual([
      ['Speed', 'true', ''],
      ['Critical Strike', 'false', ''],
    ]);
  });
});
