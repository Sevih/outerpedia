import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assemblePage } from './ui-serve';
import { UI, readTab, shell, openWindow } from './ui-page';

describe('Extraction — la page, sur le vrai markup', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const EMPTY = { new: 0, diff: 0, minor: 0, typo: 0, removed: 0 };
  const seg = (kind: 'same' | 'removed' | 'added', text: string, color?: string) => ({
    kind,
    text,
    ...(color ? { color } : {}),
  });
  /** Les entités d'une cible, telles que le serveur les rend. */
  /** Le dépliant d'une NOUVELLE, tel que le serveur le rend : toutes ses feuilles, en ajout. */
  const LAMBDA_DIFF = [
    {
      key: 'name',
      title: 'name',
      fields: [
        {
          path: 'name.en',
          name: 'en',
          kind: 'tree',
          existing: [{ depth: 0, key: '', value: [seg('same', '(absent)')], absent: true }],
          extracted: [{ depth: 0, key: '', value: [seg('same', 'Lambda')] }],
        },
      ],
    },
    {
      key: 'skills',
      title: 'skills',
      fields: [
        {
          path: 'skills[0]',
          name: '0',
          kind: 'tree',
          existing: [{ depth: 0, key: '', value: [seg('same', '(absent)')], absent: true }],
          extracted: [{ depth: 0, key: '', value: [seg('same', '101')], label: 'S1 · first' }],
        },
      ],
    },
  ];
  const ENTITIES = [
    {
      key: '2000001',
      name: 'Aer',
      status: 'diff',
      fields: 3,
      diff: [
        {
          key: 'skills[#103]',
          title: 'skills › Fire Strike · second',
          fields: [
            {
              path: 'skills[#103].desc.en',
              name: 'desc › en',
              kind: 'text',
              existing: [
                seg('same', 'Deal '),
                seg('removed', '30%', '#ff0000'),
                seg('same', ' damage'),
              ],
              extracted: [
                seg('same', 'Deal '),
                seg('added', '50%', '#ff0000'),
                seg('same', ' damage'),
              ],
            },
          ],
        },
        {
          key: 'costumes[#9]',
          title: 'costumes › #9',
          fields: [
            {
              path: 'costumes[#9]',
              name: '(entier)',
              kind: 'tree',
              existing: [{ depth: 0, key: '', value: [seg('same', '(absent)')], absent: true }],
              extracted: [
                { depth: 0, key: 'id', value: [seg('same', '9')] },
                { depth: 0, key: 'name', count: 1 },
                { depth: 1, key: 'en', value: [seg('same', 'Summer')] },
                { depth: 0, key: 'model', value: [seg('same', '2010009')], label: 'Summer skin' },
              ],
            },
          ],
        },
      ],
    },
    { key: '2000003', name: 'Lambda', status: 'new', fields: 0, diff: LAMBDA_DIFF },
    { key: '2000002', name: 'Old Hero', status: 'removed', fields: 0, diff: [] },
    { key: '2000004', name: 'Rin', status: 'minor', fields: 1, diff: [] },
  ];
  const TARGETS = [
    {
      id: 'character',
      label: 'Personnages',
      file: 'characters.json',
      site: false,
      committed: 129,
      buckets: { new: 1, diff: 1, minor: 1, typo: 0, removed: 1 },
      actionable: 3,
      soft: 1,
    },
    {
      id: 'effect',
      label: 'Effets',
      file: 'glossaries.json',
      site: false,
      committed: 212,
      buckets: EMPTY,
      actionable: 0,
      soft: 0,
    },
    {
      id: 'monster',
      label: 'Monstres',
      file: 'monsters.json',
      site: true,
      committed: 2451,
      buckets: { ...EMPTY, minor: 2 },
      actionable: 0,
      soft: 2,
    },
    {
      id: 'item',
      label: 'Items',
      file: 'items.json',
      site: false,
      committed: 1208,
      buckets: { ...EMPTY, new: 1, removed: 1 },
      actionable: 2,
      soft: 0,
    },
  ];
  const ITEM_ENTITIES = [
    { key: '15003', name: 'Stamina', status: 'new', fields: 0, diff: [] },
    { key: '15002', name: 'Gone Gem', status: 'removed', fields: 0, diff: [] },
  ];
  // --- le hors-site et la cible en lecture (`opts.offSite`) ---
  /** Les deux retouches que le site sert : les comptes de la ligne des monstres. */
  const MONSTER_ENTITIES = [
    { key: '400101', name: 'Slime', status: 'minor', fields: 1, diff: [] },
    { key: '400103', name: 'Bat', status: 'minor', fields: 1, diff: [] },
  ];
  /** Ce que le diff porte en plus, sous la bascule « hors site ». */
  const OFF_SITE_ENTITIES = [
    {
      key: '55300006',
      name: 'Doppelakeus',
      status: 'diff',
      fields: 2,
      diff: ENTITIES[0].diff,
      offSite: true,
    },
    { key: '55300018', name: 'Doppelakeus', status: 'new', fields: 0, diff: [], offSite: true },
  ];
  const SKILL_TARGET = {
    id: 'monster-skill',
    label: 'Skills de monstres',
    file: 'monster-skills.json',
    site: false,
    readOnly: true,
    committed: 4064,
    buckets: { ...EMPTY, new: 1, minor: 1 },
    actionable: 1,
    soft: 1,
  };
  const SKILL_ENTITIES = [
    { key: '1120923', name: 'Mirror Slash · monster_1', status: 'new', fields: 0, diff: [] },
    { key: '1120001', name: 'Bite · monster_1', status: 'minor', fields: 1, diff: [] },
  ];
  /** Les cibles qui ont une fiche (`isSheetTarget` du serveur). */
  const SHEET_TARGETS = ['character', 'monster', 'ee', 'weapon', 'amulet', 'talisman', 'set'];
  /** Les cibles sans « Confirmer l'extraction » (`WHOLE_ACCEPT_REFUSED` du serveur). */
  const WHOLE_REFUSED = ['character', 'monster'];
  const MODES = [{ value: 'joint_challenge', label: 'Joint Challenge' }];
  const MODE_PLAN = {
    mode: 'joint_challenge',
    label: 'Joint Challenge',
    ids: [
      { id: '400101', name: 'Slime', add: false },
      { id: '400109', name: 'Slime add', add: true },
    ],
    count: 2,
    commit: 'chore(extractor): mode joint_challenge — 2 monstres integres',
    was: 'sig:monster:v1',
  };
  const CARD = {
    id: '101',
    name: 'S1',
    type: 'first',
    typeLabel: 'first',
    desc: 'Deal <color=#ff0000>30%</color> damage',
    iconSrc: '/api/sprite/IC_101',
    chips: [{ ref: 'Burn', name: 'Burn', icon: 'IC_Burn', isDebuff: true }],
  };
  const sheetBase = (target: string, key: string, review: string, fields = 0) => ({
    target,
    label: TARGETS.find((t) => t.id === target)?.label ?? 'Armes',
    file: TARGETS.find((t) => t.id === target)?.file ?? 'equipment/weapon.json',
    key,
    tables: true,
    review,
    fields,
    diff: fields ? ENTITIES[0].diff : [],
    was: `sig:${target}:v1`,
  });
  /** Le plan de « Figer et ré-épingler » de Slime : un plat édité, une version épinglée, deux gardés, un en attente. */
  const FREEZE_PLAN = {
    id: '400101',
    name: 'Slime',
    key: '400101@3',
    version: 3,
    file: 'data/generated/monster-archive/400101@3.json',
    head: { ref: 'abc1234', committedAt: '2026-10-12T09:00:00+02:00', gameVersion: '1.4.14' },
    edits: [
      { guide: 'special-request/flat', field: 'meta.bossId', before: '400101', after: '400101@3' },
    ],
    pins: [{ guide: 'joint-challenge/slime', version: '2026-10', group: 'jc-slime' }],
    kept: [
      {
        guide: 'joint-challenge/slime',
        field: 'meta.bossId',
        why: 'guide versionné : son bossId porte le portrait et le titre, il suit l’entité courante — jamais épinglé',
      },
      {
        guide: 'joint-challenge/slime',
        field: 'version.pinned',
        version: '2026-08',
        why: 'version déjà figée sur ce monstre : elle garde l’archive où elle est épinglée',
      },
    ],
    pending: [{ guide: 'adventure/S1-1-1', group: 'g-flat', go: 'guides/adventure/S1-1-1' }],
    stamps: ['special-request/flat', 'joint-challenge/slime'],
    guides: 2,
    commit: 'chore(monsters): Slime (400101) fige en v3, 2 guides re-epingles',
    dirty: [] as string[],
    was: 'plan:v1',
  };
  /** Le même monstre que personne ne désigne plus en live : rien à ré-épingler. */
  const FREEZE_QUIET = {
    ...FREEZE_PLAN,
    edits: [],
    pins: [],
    pending: [],
    stamps: [],
    guides: 0,
    commit: 'chore(monsters): Slime (400101) fige en v3, 0 guide re-epingle',
  };
  const FREEZE_REPORT = {
    key: '400101@3',
    version: 3,
    file: 'data/generated/monster-archive/400101@3.json',
    skills: 6,
    edits: FREEZE_PLAN.edits,
    pinned: [{ guide: 'joint-challenge/slime', version: '2026-10' }],
    kept: FREEZE_PLAN.kept,
    pending: FREEZE_PLAN.pending,
    skipped: [],
    stamped: ['special-request/flat', 'joint-challenge/slime'],
  };
  const CHARACTER = (missing: boolean) => ({
    ...sheetBase('character', '2000003', 'added'),
    fields: 2,
    diff: LAMBDA_DIFF,
    character: {
      id: '2000003',
      name: 'Demiurge Lambda',
      element: 'fire',
      class: 'striker',
      race: 'human',
      rarity: 3,
      chain: 'start',
      portrait: '/api/sprite/CT_2000003',
      stats: [
        { slug: 'atk', abbr: 'ATK', value: '100 – 1000' },
        { slug: 'hp', abbr: 'HP', value: '50' },
      ],
      tags: [{ slug: 'festival', label: 'Festival', group: 'limited' }],
      cards: [CARD],
      effects: [{ id: '12', name: 'Burn', icon: 'IC_Burn', isDebuff: true, hidden: true }],
      costumes: ['Base', 'Summer'],
      missing: missing ? [{ id: '2000003', label: 'Lambda' }] : [],
    },
    plan: {
      files: [
        'characters.json',
        'skills.json',
        'data/generated/damage/* et data/generated/solver/* (re-dérivés)',
      ],
      commit: 'chore(extractor): character Demiurge Lambda (2000003) integre',
    },
    links: { sheet: 'character/2000003' },
  });
  const SHEETS: Record<string, unknown> = {
    'character/2000001': {
      ...sheetBase('character', '2000001', 'changed', 3),
      character: { ...CHARACTER(false).character, id: '2000001', name: 'Aer', missing: [] },
      plan: {
        files: ['characters.json'],
        commit: 'chore(extractor): character Aer (2000001) integre',
      },
      links: { sheet: 'character/2000001' },
    },
    'monster/400101': {
      ...sheetBase('monster', '400101', 'same'),
      monster: {
        id: '400101',
        name: 'Slime',
        nickname: 'The Blob',
        type: 'boss',
        element: 'water',
        class: 'defender',
        race: 'beast',
        rarity: 3,
        aiType: 'attack',
        iconSrc: '/api/sprite/MT_1',
        slotSrc: '/api/sprite/GD_Slot_Bg_03',
        badgeSrc: '/api/sprite/CT_Slot_Boss',
        committedOnly: false,
        stats: {
          options: [
            {
              label: 'E · Lv 80',
              where: 'Singularity · Urd (palier E)',
              cells: [{ slug: 'hp', abbr: 'HP', value: '8000' }],
              context: ['Lv 80', 'dégâts : 0 – 99 999'],
              passives: ['DMG UP +30%'],
            },
            {
              label: 'SSS · Lv 120',
              where: 'Singularity · Urd (palier SSS)',
              cells: [{ slug: 'hp', abbr: 'HP', value: '12000', bars: 3 }],
              context: ['Lv 120'],
              passives: [],
            },
          ],
          selected: 1,
          template: false,
        },
        encounters: {
          rows: [{ mode: 'Singularity', name: 'Urd', area: 'Singularity', level: 80 }],
          more: 1,
          total: 2,
        },
        relations: { summonedBy: [], linkedTo: [], summons: [{ id: '400109', name: 'Slime add' }] },
        immunities: {
          chips: [{ ref: 'Stun', name: 'Stun', icon: 'IC_Stun', isDebuff: true }],
          unresolved: ['64 “Freeze”'],
        },
        cards: [
          {
            ...CARD,
            id: 'm1',
            name: 'Bite',
            type: 'rage_enter',
            typeLabel: 'rage_enter — à 70 % PV',
            iconSrc: '/api/sprite/IC_m1',
          },
        ],
        archives: [
          {
            key: '400101@1',
            version: 1,
            ref: 'abc1234',
            committedAt: '2026-10-01T10:00:00+02:00',
            gameVersion: '1.4.14',
            label: 'avant la refonte',
            skills: 1,
            pinnedBy: [
              { guide: 'joint-challenge/slime', field: 'version.pinned', version: '2026-08' },
              { guide: 'special-request/blob', field: 'meta.bossId' },
            ],
          },
          {
            key: '400101@2',
            version: 2,
            ref: 'def5678',
            committedAt: '2026-10-05T10:00:00+02:00',
            skills: 2,
            pinnedBy: [],
          },
        ],
      },
      plan: {
        files: ['monsters.json', 'monster-skills.json'],
        commit: 'chore(extractor): monster Slime (400101) integre',
      },
      links: { chips: 'monsters/400101' },
    },
    'ee/e1': {
      ...sheetBase('ee', 'e1', 'added'),
      gear: {
        kind: 'ee',
        id: 'e1',
        name: { en: 'Blade of Aer' },
        icon: 'TI_Equipment_EX_2000001',
        iconSrc: '/api/sprite/TI_Equipment_EX_2000001',
        frame: '/images/ui/bg/TI_Slot_Unique.webp',
        grade: 'unique',
        stars: [5],
        classLimits: [],
        mainStats: ['ATK%', 'CHC%'],
        passives: [
          {
            level: 1,
            isAdd: false,
            name: 'Charge',
            icon: 'IC_pc',
            iconSrc: '/api/sprite/IC_pc',
            first: 'Gain <color=#28d9ed>2</color> AP',
            last: 'Gain <color=#28d9ed>4</color> AP',
            levels: 2,
          },
        ],
        effects: ['ap/buff'],
        members: ['e1'],
        characterId: '2000001',
        trustLevel: 3,
      },
      plan: {
        files: ['equipment/ee.json'],
        commit: 'chore(extractor): ee Blade of Aer (e1) integre',
      },
      links: { sheet: 'character/2000001/ee' },
    },
  };

  interface Call {
    path: string;
    body?: unknown;
  }

  /**
   * La page avec l'onglet « Extraction » : la coquille assemblée, `lib.js` et
   * `extractor.js` chargés, `fetch` factice. `opts.tables` à faux : un poste
   * sans tables du jeu. `opts.posted` : la réponse d'un geste.
   */
  async function extractor(
    opts: {
      hash?: string;
      tables?: boolean;
      posted?: (body: unknown) => unknown;
      /** Le perso nouveau n'a pas de date de sortie. */
      missing?: boolean;
      /** Le plan de figeage servi, lecture après lecture (le dernier reste) ; `null` : pas encore committé. */
      freeze?: unknown[];
      /** Le statut de revue de la fiche de Slime (`same` d'office). */
      review?: string;
      /**
       * Le serveur d'après A40 : la ligne des monstres porte ce compte « hors
       * site » (et la cible sa bascule), « Skills de monstres » suit, en lecture.
       */
      offSite?: number;
      /** `GET /api/extractor` répond en échec. */
      overviewFails?: boolean;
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
    const tables = opts.tables ?? true;
    const withOffSite = opts.offSite !== undefined;
    const targets: Array<(typeof TARGETS)[number] & { offSite?: number; readOnly?: boolean }> =
      withOffSite
        ? TARGETS.flatMap((t) =>
            t.id === 'monster' ? [{ ...t, offSite: opts.offSite }, SKILL_TARGET] : [t],
          )
        : TARGETS;
    const calls: Call[] = [];
    let freezeReads = 0;
    const answer = (data: unknown) => {
      const bytes = new TextEncoder().encode(JSON.stringify(data));
      let read = false;
      return {
        ok: true,
        json: async () => data,
        body: {
          getReader: () => ({
            read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
          }),
        },
      };
    };
    const fetch = vi.fn(async (path: string, init?: { body?: string; method?: string }) => {
      const body: unknown = init?.body ? JSON.parse(init.body) : undefined;
      const url = new URL(path, 'http://localhost:4747');
      const posting = init?.method === 'POST';
      if (url.pathname.startsWith('/api/extractor')) calls.push(body ? { path, body } : { path });
      if (url.pathname === '/api/extractor/entity') {
        const target = url.searchParams.get('target') ?? '';
        const key = url.searchParams.get('key') ?? '';
        if (!SHEET_TARGETS.includes(target))
          return {
            ok: false,
            status: 404,
            json: async () => ({ error: `pas de fiche pour la cible ${target}` }),
          };
        if (!tables)
          return answer({
            target,
            label: TARGETS.find((t) => t.id === target)?.label ?? target,
            file: '',
            key,
            tables: false,
            reason: 'Pas de données du jeu : lancer un patch (pull) d’abord.',
            was: '',
          });
        if (target === 'character' && key === '2000003')
          return answer(CHARACTER(Boolean(opts.missing)));
        if (opts.review && `${target}/${key}` === 'monster/400101')
          return answer({
            ...(SHEETS['monster/400101'] as Record<string, unknown>),
            review: opts.review,
            fields: 3,
            diff: ENTITIES[0].diff,
          });
        return answer(
          SHEETS[`${target}/${key}`] ?? {
            ...sheetBase(target, key, 'same'),
            [target === 'character' ? 'character' : target === 'monster' ? 'monster' : 'gear']:
              null,
            plan: null,
            links: {},
          },
        );
      }
      if (url.pathname === '/api/extractor/freeze' && !posting) {
        const plans = opts.freeze ?? [FREEZE_PLAN];
        const plan = plans[Math.min(freezeReads++, plans.length - 1)];
        if (plan === null || url.searchParams.get('id') !== '400101')
          return {
            ok: false,
            status: 404,
            json: async () => ({ error: 'monstre absent du committé : rien à figer' }),
          };
        return answer(plan);
      }
      if (url.pathname === '/api/extractor/mode' && !posting) {
        const mode = url.searchParams.get('mode') ?? '';
        return answer(
          mode === 'joint_challenge'
            ? MODE_PLAN
            : {
                mode,
                label: mode,
                ids: [],
                count: 0,
                commit: `chore(extractor): mode ${mode} — 0 monstre integre`,
                was: 'sig:monster:v1',
              },
        );
      }
      if (url.pathname === '/api/extractor' && opts.overviewFails)
        return { ok: false, status: 500, json: async () => ({ error: 'tables illisibles' }) };
      if (url.pathname === '/api/extractor')
        return answer({
          tables,
          ...(tables ? {} : { reason: 'Pas de données du jeu : lancer un patch (pull) d’abord.' }),
          targets: tables
            ? targets
            : targets.map((t) => ({ ...t, buckets: EMPTY, actionable: 0, soft: 0 })),
        });
      if (url.pathname === '/api/extractor/target') {
        const id = url.searchParams.get('id') ?? '';
        const t = targets.find((x) => x.id === id);
        if (!t)
          return {
            ok: false,
            status: 404,
            json: async () => ({ error: `cible inconnue : ${id}` }),
          };
        const status = url.searchParams.get('status');
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        // La bascule « hors site » : ces entités à la place, tous statuts confondus.
        const off = id === 'monster' && withOffSite && status === 'offsite';
        const outside = OFF_SITE_ENTITIES.slice(0, opts.offSite ?? 0);
        const all =
          id === 'item'
            ? ITEM_ENTITIES
            : id === 'character'
              ? ENTITIES
              : id === 'monster-skill'
                ? SKILL_ENTITIES
                : id === 'monster' && withOffSite
                  ? MONSTER_ENTITIES
                  : [];
        if (!tables)
          return answer({
            id,
            label: t.label,
            file: t.file,
            site: t.site,
            tables: false,
            reason: 'Pas de données du jeu : lancer un patch (pull) d’abord.',
            buckets: EMPTY,
            total: 0,
            shown: 0,
            entities: [],
            was: '',
          });
        const entities = (off ? outside : all)
          .filter((e) => off || !status || e.status === status)
          .filter((e) => !q || e.name.toLowerCase().startsWith(q) || e.key.startsWith(q));
        return answer({
          id,
          label: t.label,
          file: t.file,
          site: t.site,
          ...(t.readOnly ? { readOnly: true } : {}),
          sheet: SHEET_TARGETS.includes(id),
          whole: !t.readOnly && !WHOLE_REFUSED.includes(id),
          tables: true,
          buckets: t.buckets,
          total: all.length,
          shown: entities.length,
          ...(t.offSite === undefined ? {} : { offSite: outside.length }),
          entities,
          was: `sig:${id}:v1`,
          ...(id === 'monster' ? { modes: MODES } : {}),
        });
      }
      if (
        url.pathname === '/api/extractor/accept' ||
        url.pathname === '/api/extractor/item' ||
        url.pathname === '/api/extractor/integrate' ||
        url.pathname === '/api/extractor/freeze' ||
        url.pathname === '/api/extractor/mode'
      )
        return answer(
          opts.posted?.(body) ?? {
            ok: true,
            log: ['fait'],
            git: { branch: 'main', ahead: 1, behind: 0 },
          },
        );
      return answer({ imgBase: 'https://img.test', host: 'banc', port: 4747 });
    });

    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', window.location);
    vi.stubGlobal('history', window.history);
    vi.stubGlobal('fetch', fetch);
    // `post()` annonce un commit par un `Event` sur `document` : celui du document.
    vi.stubGlobal('Event', window.Event);

    const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
      sections: { start: () => void; go: (tab: string) => void };
    };
    await import(/* @vite-ignore */ resolve(UI, 'tabs', 'extractor.js'));
    lib.sections.start();
    const settle = async () => {
      for (let i = 0; i < 4; i++) await new Promise((done) => setTimeout(done, 0));
    };
    await settle();

    const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
    const all = (selector: string) =>
      [...document.querySelectorAll(selector)] as unknown as HTMLElement[];
    const fire = (target: HTMLElement, type: string) =>
      target.dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
    return {
      el,
      all,
      calls,
      settle,
      go: lib.sections.go,
      hash: () => window.location.hash,
      /** Les lignes de la vue d'ensemble : la cible, le fichier, ses comptes, « rien à revoir ». */
      overview: () =>
        all('#ex-tbody tr').map((tr) => ({
          id: tr.dataset.id,
          quiet: tr.classList.contains('ex-quiet'),
          cells: [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim()),
        })),
      /** Les entités dessinées : clé, badge, nom, « n champs », dépliée, geste d'item. */
      rows: () =>
        all('#ex-rows .ex-row').map((r) => ({
          key: r.dataset.key,
          badge: r.querySelector('.badge')?.textContent,
          name: r.querySelector('.ex-name')?.textContent,
          fields: r.querySelector('.ex-fields')?.textContent,
          open: r.querySelector('.ex-toggle')?.getAttribute('aria-expanded') === 'true',
          item: r.querySelector('[data-item]')?.textContent ?? null,
        })),
      open: (key: string) =>
        all('#ex-rows .ex-toggle')
          .find((b) => b.dataset.key === key)
          ?.click(),
      fire,
      /** « Fiche » d'une ligne de la cible. */
      sheetOf: (key: string) =>
        all('#ex-rows [data-sheet]')
          .find((b) => b.dataset.sheet === key)
          ?.click(),
      /** La fiche ouverte : son en-tête, son geste, ses cartes. */
      sheet: () => ({
        back: el('ex-entity-target').textContent,
        title: el('ex-entity-title').textContent,
        meta: el('ex-entity-meta').textContent,
        badges: [...el('ex-entity-badges').querySelectorAll('.badge')].map((b) => b.textContent),
        links: [...el('ex-entity-links').querySelectorAll('[data-go]')].map((a) => [
          a.textContent,
          (a as unknown as HTMLElement).dataset.go,
        ]),
        note: el('ex-entity-note').textContent,
        button: {
          hidden: el('ex-integrate').hidden,
          text: el('ex-integrate').textContent,
          disabled: el('ex-integrate').disabled,
        },
        missing: el('ex-missing').hidden ? null : el('ex-missing').textContent,
        diff: el('ex-entity-diff').hidden ? null : el('ex-entity-fields').textContent,
        sections: all('#ex-sheet .ex-sec').map(
          (s) => s.querySelector('.ex-sec-head strong')?.textContent,
        ),
        cells: all('#ex-sheet .ex-cell').map(
          (c) =>
            `${c.querySelector('.ex-cell-k')?.textContent}=${c.querySelector('.ex-cell-v')?.textContent}`,
        ),
        cards: all('#ex-sheet .ex-skill').map((c) => ({
          id: (c as unknown as HTMLElement).dataset.kit,
          head: c.querySelector('.card-head')?.textContent?.trim(),
          icon: c.querySelector('.ex-skico')?.getAttribute('src'),
          desc: c.querySelector('.ex-desc')?.innerHTML,
          chips: [...c.querySelectorAll('.ex-chip')].map((x) => x.textContent),
        })),
      }),
      /** Le bloc « Versions » : ses archives, la ligne du live, le geste, le plan, le rapport. */
      versions: () => {
        const groups = (root: string) =>
          all(`${root} .ex-fgroup`).map((g) => ({
            title: g.querySelector('.ex-fgroup-head strong')?.textContent,
            count: g.querySelector('.ex-fgroup-head .badge')?.textContent,
            lines: [...g.querySelectorAll('li, p.lbl')].map((l) => l.textContent),
          }));
        return {
          hidden: el('ex-versions').hidden,
          count: el('ex-ver-count').textContent,
          live: el('ex-ver-live').textContent,
          note: el('ex-ver-note').textContent,
          archives: all('#ex-archives li').map((l) => l.textContent?.replace(/\s+/g, ' ').trim()),
          button: { hidden: el('ex-freeze').hidden, disabled: el('ex-freeze').disabled },
          plan: el('ex-fplan').hidden
            ? null
            : {
                text: el('ex-fplan-text').textContent,
                groups: groups('#ex-fplan-body'),
                dirty: el('ex-fdirty').hidden ? null : el('ex-fdirty').textContent,
                commit: el('ex-fplan-commit').textContent,
                go: el('ex-fplan-go').disabled,
              },
          report: el('ex-freport').hidden
            ? null
            : {
                head: el('ex-freport').querySelector('p')?.textContent,
                groups: groups('#ex-freport'),
              },
          order: el('ex-order').hidden
            ? null
            : all('#ex-order .btn')
                .filter((b) => !b.hidden)
                .map((b) => b.textContent?.replace(/\s+/g, ' ').trim()),
        };
      },
      status: (value: string) =>
        all('#ex-status button')
          .find((b) => b.dataset.status === value)
          ?.click(),
      /** Cherche, et attend la réponse (200 ms après la dernière frappe). */
      search: async (q: string) => {
        vi.useFakeTimers();
        el('ex-q').value = q;
        fire(el('ex-q'), 'input');
        await vi.advanceTimersByTimeAsync(200);
        vi.useRealTimers();
        await settle();
      },
      /** Le diff déplié d'une ligne : ses groupes, leurs champs, le texte des segments. */
      diff: (key: string) => {
        const r = all('#ex-rows .ex-row').find((x) => x.dataset.key === key);
        return [...(r?.querySelectorAll('.ex-group') ?? [])].map((g) => ({
          title: g.querySelector('.ex-gtitle')?.textContent,
          fields: [...g.querySelectorAll('.ex-field')].map((f) => ({
            name: f.querySelector('.ex-fname')?.textContent,
            text: [...f.querySelectorAll('.ex-text')].map((t) =>
              [...t.querySelectorAll('.ex-w')]
                .map(
                  (w) =>
                    `${w.classList.contains('rm') ? '-' : w.classList.contains('ad') ? '+' : ''}${w.textContent}${(w as HTMLElement).style.color ? `{${(w as HTMLElement).style.color}}` : ''}`,
                )
                .join('|'),
            ),
            trees: [...f.querySelectorAll('.ex-tree')].map((t) =>
              [...t.querySelectorAll('.ex-tl')].map(
                (l) =>
                  `${(l as HTMLElement).style.getPropertyValue('--d')}:${l.querySelector('.ex-tk')?.textContent ?? ''}${l.querySelector('.ex-tv')?.textContent ?? l.querySelector('.ex-tcount')?.textContent ?? ''}`,
              ),
            ),
          })),
        }));
      },
    };
  }

  it('le groupe Données a sa troisième section, en pleine largeur, et la vue d’ensemble s’y lit', async () => {
    const page = await extractor({ hash: '#extractor' });
    expect(page.all('#tabs [data-tab="extractor"]')[0].textContent).toBe('Extraction');
    expect(page.all('#tabs [data-tab="extractor"]')[0].getAttribute('aria-selected')).toBe('true');
    expect(page.all('main')[0].classList.contains('wide')).toBe(true);
    expect(page.el('tab-extractor').hidden).toBe(false);
    expect(page.el('ex-overview').hidden).toBe(false);
    expect(page.el('ex-target').hidden).toBe(true);
    expect(page.calls).toEqual([{ path: '/api/extractor' }]);
    expect(page.el('ex-tables').textContent).toBe('tables du jeu présentes');
    // L'en-tête se compte sur la réponse : quatre cibles, aucune en lecture.
    expect(page.el('ex-ov-title').textContent).toBe('4 cibles');
    expect(page.overview()).toEqual([
      {
        id: 'character',
        quiet: false,
        cells: ['Personnages', 'characters.json', '1', '1', '1', '0', '1', '129', 'Ouvrir'],
      },
      {
        id: 'effect',
        quiet: true,
        cells: [
          'Effets',
          'glossaries.json',
          '0',
          '0',
          '0',
          '0',
          '0',
          '212',
          'rien à revoir Ouvrir',
        ],
      },
      {
        id: 'monster',
        quiet: false,
        cells: [
          'Monstrespérimètre du site',
          'monsters.json',
          '0',
          '0',
          '2',
          '0',
          '0',
          '2451',
          'Ouvrir',
        ],
      },
      {
        id: 'item',
        quiet: false,
        cells: ['Items', 'items.json', '1', '0', '0', '0', '1', '1208', 'Ouvrir'],
      },
    ]);
    expect(page.el('ex-ov-empty').hidden).toBe(true);
  });

  it('sans tables du jeu : la raison en badge, des zéros, et une cible se lit vide avec la raison', async () => {
    const page = await extractor({ hash: '#extractor', tables: false });
    expect(page.el('ex-tables').textContent).toBe(
      'Pas de données du jeu : lancer un patch (pull) d’abord.',
    );
    // Les cibles sont servies à zéro : l'en-tête les compte quand même.
    expect(page.el('ex-ov-title').textContent).toBe('4 cibles');
    expect(page.overview().map((r) => r.quiet)).toEqual([true, true, true, true]);
    // Pas de « rien à revoir » quand rien n'a pu être lu.
    expect(page.overview()[1].cells.at(-1)).toBe('Ouvrir');
    page.all('[data-open="character"]')[0].click();
    await page.settle();
    expect(page.el('ex-target').hidden).toBe(false);
    expect(page.el('ex-badges').textContent).toBe(
      'Pas de données du jeu : lancer un patch (pull) d’abord.',
    );
    expect(page.el('ex-minor').hidden).toBe(true);
    expect(page.el('ex-accept').hidden).toBe(true);
    expect(page.el('ex-empty').hidden).toBe(false);
    expect(page.el('ex-empty').textContent).toBe(
      'Pas de données du jeu : lancer un patch (pull) d’abord.',
    );
  });

  it('la vue d’ensemble en échec : l’en-tête reste « Cibles »', async () => {
    const page = await extractor({ hash: '#extractor', overviewFails: true });
    expect(page.calls).toEqual([{ path: '/api/extractor' }]);
    expect(page.el('ex-ov-title').textContent).toBe('Cibles');
  });

  it('une cible : l’en-tête, ses gestes, les statuts comptés, les entités repliées, l’adresse', async () => {
    const page = await extractor({ hash: '#extractor' });
    page.all('[data-open="character"]')[0].click();
    await page.settle();
    expect(page.hash()).toBe('#extractor/character');
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=character' });
    expect(page.el('ex-overview').hidden).toBe(true);
    expect(page.el('ex-title').textContent).toBe('Personnages');
    expect(page.el('ex-meta').textContent).toBe('data/generated/characters.json');
    expect([...page.el('ex-badges').querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      '1 new',
      '1 diff',
      '1 minor',
      '1 removed',
    ]);
    expect(page.el('ex-minor').hidden).toBe(false);
    expect(page.el('ex-minor').textContent).toBe('Appliquer les retouches mineures (1)');
    // Personnages n'a pas « Confirmer l'extraction » (`whole: false`), malgré ses écarts.
    expect(page.el('ex-accept').hidden).toBe(true);
    expect(
      page
        .all('#ex-status button')
        .map((b) => `${b.dataset.status}:${b.textContent}:${b.getAttribute('aria-pressed')}`),
    ).toEqual([
      ':tout4:true',
      'new:new1:false',
      'diff:diff1:false',
      'minor:minor1:false',
      'typo:typo0:false',
      'removed:removed1:false',
    ]);
    expect(page.el('ex-total').textContent).toBe('4 entités à revoir');
    expect(page.rows()).toEqual([
      { key: '2000001', badge: 'diff', name: 'Aer', fields: '3 champs', open: false, item: null },
      { key: '2000003', badge: 'new', name: 'Lambda', fields: '', open: false, item: null },
      { key: '2000002', badge: 'removed', name: 'Old Hero', fields: '', open: false, item: null },
      { key: '2000004', badge: 'minor', name: 'Rin', fields: '1 champ', open: false, item: null },
    ]);
    expect(page.el('ex-foot').hidden).toBe(true);
    // « ← Extraction » rend la vue d'ensemble, relue.
    page.el('ex-back').click();
    await page.settle();
    expect(page.hash()).toBe('#extractor');
    expect(page.el('ex-overview').hidden).toBe(false);
    expect(page.calls.filter((c) => c.path === '/api/extractor')).toHaveLength(2);
  });

  it('la vue d’ensemble dit le hors-site des monstres, et range « Skills de monstres » dessous, en lecture', async () => {
    const page = await extractor({ hash: '#extractor', offSite: 2 });
    expect(page.el('ex-ov-title').textContent).toBe('5 cibles, 1 en lecture');
    const rows = page.overview();
    expect(rows.map((r) => r.id)).toEqual([
      'character',
      'effect',
      'monster',
      'monster-skill',
      'item',
    ]);
    // Les comptes de la ligne restent ceux du site ; « +2 hors site » s'y ajoute, discret.
    expect(rows[2].cells).toEqual([
      'Monstrespérimètre du site · +2 hors site',
      'monsters.json',
      '0',
      '0',
      '2',
      '0',
      '0',
      '2451',
      'Ouvrir',
    ]);
    const more = page.all('#ex-tbody tr[data-id="monster"] .ex-scope .ex-quiet');
    expect(more.map((x) => x.textContent)).toEqual(['+2 hors site']);
    expect(more[0].title).toBe(
      '2 monstres nouveaux, modifiés ou retirés que le site ne sert pas : la bascule « hors site » de la cible les montre.',
    );
    expect(rows[3].cells).toEqual([
      'Skills de monstresen lecture — promu avec Monstres',
      'monster-skills.json',
      '1',
      '0',
      '1',
      '0',
      '0',
      '4064',
      'Ouvrir',
    ]);
    // Rien hors site : la ligne ne dit que son périmètre.
    const none = await extractor({ hash: '#extractor', offSite: 0 });
    expect(none.overview()[2].cells[0]).toBe('Monstrespérimètre du site');
    expect(none.all('#ex-tbody .ex-scope .ex-quiet')).toEqual([]);
  });

  it('la bascule « hors site » de la cible monster : ces entités, leur diff, sans « Fiche », et pourquoi au survol', async () => {
    const page = await extractor({ hash: '#extractor/monster', offSite: 2 });
    expect([...page.el('ex-badges').querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      '2 minor',
      '+2 hors site',
    ]);
    expect(
      page
        .all('#ex-status button')
        .map((b) => `${b.dataset.status}:${b.textContent}:${b.getAttribute('aria-pressed')}`),
    ).toEqual([
      ':tout2:true',
      'new:new0:false',
      'diff:diff0:false',
      'minor:minor2:false',
      'typo:typo0:false',
      'removed:removed0:false',
      'offsite:hors site2:false',
    ]);
    // Au périmètre du site, chaque ligne a sa fiche.
    expect(page.all('#ex-rows [data-sheet]').map((b) => b.dataset.sheet)).toEqual([
      '400101',
      '400103',
    ]);
    expect(page.all('#ex-rows .ex-line').map((l) => l.title)).toEqual(['', '']);
    expect(page.el('ex-total').textContent).toBe('2 entités à revoir');

    page.status('offsite');
    await page.settle();
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=monster&status=offsite' });
    expect(page.all('#ex-status button[aria-pressed="true"]')[0].dataset.status).toBe('offsite');
    expect(page.rows().map((r) => [r.key, r.badge, r.name, r.fields])).toEqual([
      ['55300006', 'diff', 'Doppelakeus', '2 champs'],
      ['55300018', 'new', 'Doppelakeus', ''],
    ]);
    // Le total de la bascule est celui du hors-site ; les badges du site ne bougent pas.
    expect(page.el('ex-total').textContent).toBe('2 entités hors site');
    expect([...page.el('ex-badges').querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      '2 minor',
      '+2 hors site',
    ]);
    // Ni fiche ni intégration : la ligne se lit, et dit pourquoi.
    expect(page.all('#ex-rows [data-sheet]')).toEqual([]);
    expect(page.all('#ex-rows [data-item]')).toEqual([]);
    expect(page.all('#ex-rows .ex-line').map((l) => l.title)).toEqual([
      'Hors périmètre du site : aucune page ne sert ce monstre — ni fiche, ni intégration ici. Il part avec « Promouvoir » de la section Patch.',
      'Hors périmètre du site : aucune page ne sert ce monstre — ni fiche, ni intégration ici. Il part avec « Promouvoir » de la section Patch.',
    ]);
    // Le diff se déplie comme ailleurs, et la ligne dépliée reste sans geste.
    page.open('55300006');
    expect(page.rows()[0].open).toBe(true);
    expect(page.diff('55300006').map((g) => g.title)).toEqual([
      'skills › Fire Strike · second',
      'costumes › #9',
    ]);
    expect(page.all('#ex-rows [data-sheet]')).toEqual([]);
    // La recherche joue dans la bascule.
    await page.search('zzz');
    expect(page.calls.at(-1)).toEqual({
      path: '/api/extractor/target?id=monster&status=offsite&q=zzz',
    });
    expect(page.el('ex-total').textContent).toBe('0 sur 2 entités hors site');

    // Pas de « Confirmer l'extraction » sur les monstres : le hors-site part avec la promotion.
    expect(page.el('ex-accept').hidden).toBe(true);
    expect(page.calls.filter((c) => c.body)).toEqual([]);

    // Rien hors site : pas de bascule, pas de badge.
    const none = await extractor({ hash: '#extractor/monster', offSite: 0 });
    expect(none.all('#ex-status button').map((b) => b.dataset.status)).toEqual([
      '',
      'new',
      'diff',
      'minor',
      'typo',
      'removed',
    ]);
    expect([...none.el('ex-badges').querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      '2 minor',
    ]);
  });

  it('« Skills de monstres », en lecture : les entités se lisent, aucun geste n’est à l’écran', async () => {
    const page = await extractor({ hash: '#extractor/monster-skill', offSite: 0 });
    expect(page.el('ex-title').textContent).toBe('Skills de monstres');
    expect(page.el('ex-meta').textContent).toBe('data/generated/monster-skills.json');
    expect([...page.el('ex-badges').querySelectorAll('.badge')].map((b) => b.textContent)).toEqual([
      'en lecture',
      '1 new',
      '1 minor',
    ]);
    // Des retouches et des écarts sont là : sur une cible qui s'écrit, les deux gestes seraient montrés.
    expect(page.el('ex-minor').hidden).toBe(true);
    expect(page.el('ex-accept').hidden).toBe(true);
    expect(page.el('ex-mode').hidden).toBe(true);
    expect(page.el('ex-note').textContent).toBe(
      'À lire seulement : ce que l’extraction fraîche changerait à data/generated/monster-skills.json. Rien ne se confirme ici — le fichier part avec ses monstres : « Promouvoir » de la section Patch (monsters, monster-skills et encounters, le trio à rétention), ou « Intégrer » d’un monstre, qui écrit ses skills avec lui.',
    );
    expect(page.rows().map((r) => [r.key, r.badge, r.name, r.item])).toEqual([
      ['1120923', 'new', 'Mirror Slash · monster_1', null],
      ['1120001', 'minor', 'Bite · monster_1', null],
    ]);
    expect(page.all('#ex-rows [data-sheet]')).toEqual([]);
    expect(page.all('#ex-status button').map((b) => b.dataset.status)).not.toContain('offsite');
    expect(page.calls.filter((c) => c.body)).toEqual([]);
  });

  it('les filtres sont joués au serveur : le statut, puis la recherche après la dernière frappe', async () => {
    const page = await extractor({ hash: '#extractor/character' });
    page.status('minor');
    await page.settle();
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=character&status=minor' });
    expect(page.rows().map((r) => r.key)).toEqual(['2000004']);
    expect(page.el('ex-total').textContent).toBe('1 sur 4 entités');
    expect(page.all('#ex-status button[aria-pressed="true"]')[0].dataset.status).toBe('minor');
    page.status('');
    await page.search('lam');
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=character&q=lam' });
    expect(page.rows().map((r) => r.key)).toEqual(['2000003']);
    await page.search('zzz');
    expect(page.rows()).toEqual([]);
    expect(page.el('ex-empty').hidden).toBe(false);
    expect(page.el('ex-empty').textContent).toBe('Aucune entité ne correspond.');
  });

  it('une entité dépliée montre son diff : les groupes, un texte en mots colorés, deux arbres ; l’adresse la nomme', async () => {
    const page = await extractor({ hash: '#extractor/character' });
    page.open('2000001');
    expect(page.hash()).toBe('#extractor/character/2000001');
    expect(page.rows()[0].open).toBe(true);
    expect(page.diff('2000001')).toEqual([
      {
        title: 'skills › Fire Strike · second',
        fields: [
          {
            name: 'desc › en',
            text: ['Deal |-30%{#ff0000}| damage', 'Deal |+50%{#ff0000}| damage'],
            trees: [],
          },
        ],
      },
      {
        title: 'costumes › #9',
        fields: [
          {
            name: '(entier)',
            text: [],
            trees: [
              ['0:(absent)'],
              ['0:id:9', '0:name(1)', '1:en:Summer', '0:model:2010009 — Summer skin'],
            ],
          },
        ],
      },
    ]);
    // Le côté existant d'un côté vide est dit absent ; une branche n'a pas de valeur.
    const tree = page.all('#ex-rows .ex-tree.del .ex-tl')[0];
    expect(tree.classList.contains('absent')).toBe(true);
    expect(page.all('#ex-rows .ex-tree.add .ex-tl.branch').map((l) => l.textContent)).toEqual([
      'name(1)',
    ]);
    // Replier rend l'adresse de la cible, et la ligne reste.
    page.open('2000001');
    expect(page.hash()).toBe('#extractor/character');
    expect(page.rows()[0].open).toBe(false);
    expect(page.diff('2000001')).toEqual([]);
    // Un replié n'a rien de dessiné ; la nouvelle, sans diff, montre toutes ses
    // feuilles en ajout (B49) : absentes du committé, l'id de skill résolu.
    expect(page.diff('2000003')).toEqual([]);
    page.open('2000003');
    expect(page.diff('2000003')).toEqual([
      { title: 'name', fields: [{ name: 'en', text: [], trees: [['0:(absent)'], ['0:Lambda']] }] },
      {
        title: 'skills',
        fields: [{ name: '0', text: [], trees: [['0:(absent)'], ['0:101 — S1 · first']] }],
      },
    ]);
  });

  it('« Confirmer l’extraction » dit d’abord ce qu’il va écrire, puis poste `all` avec `was` ; annuler ne poste rien', async () => {
    const page = await extractor({ hash: '#extractor/item' });
    expect(page.el('ex-accept').hidden).toBe(false);
    page.el('ex-accept').click();
    expect(page.el('ex-plan').hidden).toBe(false);
    expect(page.el('ex-plan-text').textContent).toBe(
      'Écrire l’extraction fraîche ENTIÈRE dans data/generated/items.json : 1 entité nouvelle écrite, 1 entité retirée SUPPRIMÉE — tout ou rien, puis un commit « chore(extractor): item — extraction confirmee ».',
    );
    page.el('ex-plan-cancel').click();
    expect(page.el('ex-plan').hidden).toBe(true);
    expect(page.calls.filter((c) => c.body)).toEqual([]);
    page.el('ex-accept').click();
    page.el('ex-plan-go').click();
    await page.settle();
    expect(page.el('ex-plan').hidden).toBe(true);
    expect(page.calls.filter((c) => c.body)).toEqual([
      {
        path: '/api/extractor/accept',
        body: { id: 'item', mode: 'all', was: 'sig:item:v1' },
      },
    ]);
    // Le disque fait foi : la cible est relue après le geste.
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=item' });
  });

  it('Personnages : pas de « Confirmer l’extraction », les retouches mineures restent, la note dit « Fiche » puis « Intégrer » ou Patch', async () => {
    const page = await extractor({ hash: '#extractor/character' });
    expect(page.el('ex-title').textContent).toBe('Personnages');
    expect(page.el('ex-accept').hidden).toBe(true);
    expect(page.el('ex-minor').hidden).toBe(false);
    expect(page.el('ex-note').textContent).toBe(
      'Les retouches mineures (texte reformulé sans nombre changé, costume ajouté, coquille) s’appliquent d’un geste ; les vrais écarts s’intègrent entité par entité — « Fiche », puis « Intégrer » — ou partent avec la section Patch. Pas de « Confirmer l’extraction » : il réécrirait le fichier entier, persos non intégrés compris.',
    );
    // Les lignes gardent leur « Fiche ».
    expect(page.all('#ex-rows [data-sheet]').length).toBeGreaterThan(0);
    // Une cible ordinaire, avec des écarts : le bouton est là.
    const item = await extractor({ hash: '#extractor/item' });
    expect(item.el('ex-accept').hidden).toBe(false);
  });

  it('« Appliquer les retouches mineures » poste `minor` sans confirmation ; le bilan d’images se lit après', async () => {
    const page = await extractor({
      hash: '#extractor/monster',
      posted: () => ({
        ok: true,
        log: ['fait'],
        git: { branch: 'main', ahead: 1, behind: 0 },
        assets: {
          staged: 2,
          restaged: 0,
          present: 1,
          missing: [{ key: 'images/monsters/MT_x.webp', reason: 'absente du jeu' }],
        },
      }),
    });
    expect(page.el('ex-note').textContent).toMatch(/périmètre du SITE/);
    expect(page.el('ex-accept').hidden).toBe(true); // rien d'actionnable : total 0
    expect(page.el('ex-assets').hidden).toBe(true);
    page.el('ex-minor').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      {
        path: '/api/extractor/accept',
        body: { id: 'monster', mode: 'minor', was: 'sig:monster:v1' },
      },
    ]);
    expect(page.el('ex-assets').hidden).toBe(false);
    expect(page.el('ex-assets-text').textContent).toBe(
      '2 produites, 0 refaite, 1 déjà là, 1 manquante.',
    );
    expect(page.all('#ex-assets-missing li').map((l) => l.textContent)).toEqual([
      'images/monsters/MT_x.webp — absente du jeu',
    ]);
    // « Ouvrir Patch » renvoie à la section — un lien, pas un geste.
    expect(page.all('#ex-assets [data-go="patch"]')).toHaveLength(1);
    page.el('ex-assets-close').click();
    expect(page.el('ex-assets').hidden).toBe(true);
  });

  it('les items : « Intégrer » ou « Retirer » par ligne, postés avec `was`', async () => {
    const page = await extractor({ hash: '#extractor/item' });
    expect(page.rows()).toEqual([
      { key: '15003', badge: 'new', name: 'Stamina', fields: '', open: false, item: 'Intégrer' },
      {
        key: '15002',
        badge: 'removed',
        name: 'Gone Gem',
        fields: '',
        open: false,
        item: 'Retirer',
      },
    ]);
    expect(page.el('ex-note').textContent).toMatch(/un par un/);
    page.all('[data-item="15002"]')[0].click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      { path: '/api/extractor/item', body: { key: '15002', was: 'sig:item:v1' } },
    ]);
  });

  it('les trois formes de l’adresse : la cible, l’entité (sa fiche, ou dépliée sans fiche), et le chemin que le tableau de bord ouvre', async () => {
    // Une cible à fiches : la clé ouvre la FICHE (F21).
    const sheet = await extractor({ hash: '#extractor/character/2000001' });
    expect(sheet.el('tab-extractor').hidden).toBe(false);
    expect(sheet.el('ex-entity').hidden).toBe(false);
    expect(sheet.el('ex-target').hidden).toBe(true);
    expect(sheet.sheet().title).toBe('Aer');
    expect(sheet.hash()).toBe('#extractor/character/2000001');
    expect(sheet.calls).toEqual([{ path: '/api/extractor/entity?target=character&key=2000001' }]);
    // Une cible sans fiche (les items) : la clé est l'entité dépliée (F20).
    const entity = await extractor({ hash: '#extractor/item/15003' });
    expect(entity.el('ex-target').hidden).toBe(false);
    expect(entity.el('ex-entity').hidden).toBe(true);
    expect(entity.rows()[0]).toMatchObject({ key: '15003', open: true });
    expect(entity.hash()).toBe('#extractor/item/15003');
    expect(entity.calls.map((c) => c.path)).toEqual([
      '/api/extractor/entity?target=item&key=15003',
      '/api/extractor/target?id=item',
    ]);

    const page = await extractor();
    expect(page.el('tab-extractor').hidden).toBe(true);
    // Le tableau de bord : `sections.go('extractor/item')`, depuis une autre section.
    page.go('extractor/item');
    await page.settle();
    expect(page.el('tab-extractor').hidden).toBe(false);
    expect(page.el('ex-title').textContent).toBe('Items');
    expect(page.hash()).toBe('#extractor/item');
    // Déjà sur l'onglet : un autre chemin ouvre l'autre cible, sans quitter la section.
    page.go('extractor/character');
    await page.settle();
    expect(page.el('ex-title').textContent).toBe('Personnages');
    expect(page.hash()).toBe('#extractor/character');
    // Et un chemin à clé ouvre la fiche, depuis la cible (le lien « extraction » des éditeurs).
    page.go('extractor/monster/400101');
    await page.settle();
    expect(page.el('ex-entity').hidden).toBe(false);
    expect(page.sheet().title).toBe('Slime — The Blob');
  });

  // --- les fiches (F21) ---
  it('une ligne a « Fiche » sur une cible à fiches, pas sur les items ; elle ouvre la fiche, « ← » revient à la cible', async () => {
    const page = await extractor({ hash: '#extractor/character' });
    expect(page.all('#ex-rows [data-sheet]').map((b) => b.dataset.sheet)).toEqual([
      '2000001',
      '2000003',
      '2000002',
      '2000004',
    ]);
    page.sheetOf('2000003');
    await page.settle();
    expect(page.el('ex-entity').hidden).toBe(false);
    expect(page.hash()).toBe('#extractor/character/2000003');
    expect(page.sheet().back).toBe('Personnages');
    page.el('ex-entity-back').click();
    await page.settle();
    expect(page.el('ex-target').hidden).toBe(false);
    expect(page.el('ex-entity').hidden).toBe(true);
    expect(page.hash()).toBe('#extractor/character');

    const items = await extractor({ hash: '#extractor/item' });
    expect(items.all('#ex-rows [data-sheet]')).toEqual([]);
    expect(items.rows().map((r) => r.item)).toEqual(['Intégrer', 'Retirer']);
  });

  it('« Fiche » recliquée pendant sa lecture, après un retour à la cible : elle s’ouvre', async () => {
    const page = await extractor({ hash: '#extractor/monster' });
    // La première lecture de la fiche ne répond jamais.
    const served = fetch;
    let held = false;
    vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
      if (held || !path.startsWith('/api/extractor/entity')) return served(path, init);
      held = true;
      return new Promise(() => {});
    });
    const open = () => (page.all('#ex-rows [data-sheet]')[0] as HTMLButtonElement).click();
    open();
    await page.settle();
    expect(page.el('ex-entity-empty').hidden).toBe(false);
    page.el('ex-entity-back').click();
    await page.settle();
    open();
    await page.settle();
    expect(page.el('ex-entity').hidden).toBe(false);
    expect(page.el('ex-entity-empty').hidden).toBe(true);
  });

  it('la fiche d’un perso NOUVEAU : l’en-tête aux sprites du jeu, le statut, « Intégrer », le lien vers la Fiche perso, les cartes', async () => {
    const page = await extractor({ hash: '#extractor/character/2000003' });
    const s = page.sheet();
    expect(s.title).toBe('Demiurge Lambda');
    expect(page.el('ex-face').querySelector('img')?.getAttribute('src')).toBe(
      '/api/sprite/CT_2000003',
    );
    expect(s.meta).toBe('2000003firestrikerhumanchaîne start');
    expect(s.badges).toEqual(['new — pas encore intégré']);
    expect(s.links).toEqual([['fiche perso', 'character/2000003']]);
    expect(s.button).toEqual({ hidden: false, text: 'Intégrer', disabled: false });
    expect(s.missing).toBeNull();
    // Pas de diff pour une nouvelle : ses feuilles, en ajout, dans le même bloc.
    expect(s.diff).toBe('2 champs');
    expect(page.all('#ex-entity-diff .ex-gtitle').map((g) => g.textContent)).toEqual([
      'name',
      'skills',
    ]);
    expect(s.sections).toEqual([
      'Stats extraites',
      'Tags détectés',
      'Skills',
      'Statuts référencés',
      'Costumes',
    ]);
    expect(s.cells).toEqual(['ATK=100 – 1000', 'HP=50']);
    expect(page.all('#ex-sheet .ex-tag').map((t) => t.textContent)).toEqual([
      'festival · Festival · groupe limited',
    ]);
    expect(s.cards).toEqual([
      {
        id: '101',
        head: 'S1101 · first',
        icon: '/api/sprite/IC_101',
        desc: 'Deal <span style="color:#ff0000">30%</span> damage',
        chips: ['Burn'],
      },
    ]);
    // La tuile d'une chip, celle du site (`effectTile`), 22 px : l'icône en masque, sous `imgBase`.
    expect(page.all('#ex-sheet .ex-skill .pv-fx')[0].className).toBe('pv-fx debuff');
    expect(page.all('#ex-sheet .ex-skill .pv-fx')[0].getAttribute('style')).toBe(
      "width:22px;height:22px;--x-src:url('https://img.test/images/ui/effect/IC_Burn.webp')",
    );
    // Un statut référencé mène à sa fiche dans Effets, et dit s'il est caché du live.
    const fx = page.all('#ex-sheet .ex-fxlist .ex-chip')[0];
    expect(fx.querySelector('[data-go]')?.getAttribute('data-go')).toBe('effects/12');
    expect(fx.querySelector('.badge')?.textContent).toBe('caché du live');
    expect(page.all('#ex-sheet .ex-ul li').map((l) => l.textContent)).toEqual(['Base', 'Summer']);
  });

  it('un perso sans date de sortie : le refus situé, la clé à ajouter, « Intégrer » éteint', async () => {
    const page = await extractor({ hash: '#extractor/character/2000003', missing: true });
    const s = page.sheet();
    expect(s.button).toMatchObject({ hidden: false, disabled: true });
    expect(s.missing).toContain('Intégration refusée avant d’écrire');
    expect(s.missing).toContain('2000003 Lambda');
    expect(s.missing).toContain('data/curated/character-release.json');
    expect(s.missing).toContain('"2000003": "AAAA-MM-JJ"');
  });

  it('un perso MODIFIÉ : le diff de la cible en tête, « Ré-intégrer », son plan puis le geste, la fiche relue, le bilan d’images', async () => {
    const page = await extractor({
      hash: '#extractor/character/2000001',
      posted: () => ({
        ok: true,
        log: ['fait'],
        assets: {
          staged: 2,
          restaged: 0,
          present: 1,
          missing: [{ key: 'images/x.webp', reason: 'absente du jeu' }],
        },
        git: { branch: 'main', ahead: 1, behind: 0 },
      }),
    });
    const s = page.sheet();
    expect(s.badges).toEqual(['3 champs divergent']);
    expect(s.diff).toBe('3 champs');
    expect(page.all('#ex-entity-diff .ex-gtitle').map((g) => g.textContent)).toEqual([
      'skills › Fire Strike · second',
      'costumes › #9',
    ]);
    expect(s.button.text).toBe('Ré-intégrer');
    // Le plan : les fichiers et le commit, avant le geste.
    expect(page.el('ex-iplan').hidden).toBe(true);
    page.el('ex-integrate').click();
    expect(page.el('ex-iplan').hidden).toBe(false);
    expect(page.all('#ex-iplan-files li').map((l) => l.textContent)).toEqual([
      'characters.json',
      'puis UN commit « chore(extractor): character Aer (2000001) integre »',
    ]);
    page.el('ex-iplan-cancel').click();
    expect(page.el('ex-iplan').hidden).toBe(true);
    page.el('ex-integrate').click();
    page.el('ex-iplan-go').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      {
        path: '/api/extractor/integrate',
        body: { target: 'character', key: '2000001', was: 'sig:character:v1' },
      },
    ]);
    // Le disque fait foi : la fiche est relue ; le bilan d'images dans sa carte.
    expect(page.calls.filter((c) => !c.body).map((c) => c.path)).toEqual([
      '/api/extractor/entity?target=character&key=2000001',
      '/api/extractor/entity?target=character&key=2000001',
    ]);
    expect(page.el('ex-assets').hidden).toBe(false);
    expect(page.el('ex-assets-text').textContent).toBe(
      '2 produites, 0 refaite, 1 déjà là, 1 manquante.',
    );
  });

  it('la fiche d’un monstre : le slot et le badge boss, le select de la rencontre qui redessine la grille, les rencontres, les immunités, les archives, le lien vers Monstres', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101' });
    const s = page.sheet();
    expect(s.title).toBe('Slime — The Blob');
    expect(page.all('#ex-face img').map((i) => i.getAttribute('src'))).toEqual([
      '/api/sprite/GD_Slot_Bg_03',
      '/api/sprite/MT_1',
      '/api/sprite/CT_Slot_Boss',
    ]);
    expect(s.meta).toBe('400101bosswaterdefenderbeastIA attack');
    expect(s.badges).toEqual(['à jour — le committé est l’extraction']);
    expect(s.links).toEqual([['câbler les chips', 'monsters/400101']]);
    // À jour : rien à intégrer pour un monstre (la règle de l'admin).
    expect(s.button.hidden).toBe(true);
    expect(s.note).toContain('Figer une version et ré-épingler ses guides : le bloc « Versions ».');
    // Les archives ont quitté les cartes de la fiche pour le bloc « Versions ».
    expect(s.sections).toEqual(['Stats à la rencontre', 'Rencontres', 'Immunités', 'Skills']);
    // Le select : le palier le plus haut d'abord ; l'autre option redessine la grille.
    const select = page.el('ex-enc');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'E · Lv 80 — Singularity · Urd (palier E)',
      'SSS · Lv 120 — Singularity · Urd (palier SSS)',
    ]);
    expect(select.value).toBe('1');
    expect(page.sheet().cells).toEqual(['HP=12000 × 3 barres']);
    select.value = '0';
    page.fire(page.el('ex-enc'), 'change');
    expect(page.sheet().cells).toEqual(['HP=8000']);
    expect(page.all('#ex-enc-body .ex-ctx p').map((p) => p.textContent)).toEqual([
      'Lv 80',
      'dégâts : 0 – 99 999',
      'Passifs du palier : DMG UP +30%',
    ]);
    // Les rencontres, plafonnées ; ce qu'il invoque.
    expect(page.all('#ex-sheet .ex-enc li').map((l) => l.textContent)).toEqual([
      'Singularity · Urd (Singularity) · Lv 80',
      '… 1 de plus',
    ]);
    expect(
      page.all('#ex-sheet .ex-link[data-go="extractor/monster/400109"]').map((a) => a.textContent),
    ).toEqual(['Slime add']);
    // Les immunités : une chip, une réf sans glossaire.
    expect(page.all('#ex-sheet .ex-warn')[0].textContent).toBe(
      '⚠ sans entrée au glossaire des effets : 64 “Freeze”',
    );
    // Le skill d'enrage porte son déclencheur réel.
    expect(page.sheet().cards[0].head).toBe('Bitem1 · rage_enter — à 70 % PV');
    expect(page.all('#ex-archives li code').map((c) => c.textContent)).toEqual([
      '400101@1',
      '400101@2',
    ]);
    // La fiche et le plan de figeage sont lus ensemble.
    expect(page.calls.map((c) => c.path)).toEqual([
      '/api/extractor/entity?target=monster&key=400101',
      '/api/extractor/freeze?id=400101',
    ]);
  });

  it('la fiche d’un EE : la tuile sur son cadre, l’identité, les mains, le passif base → +10, le lien vers la Fiche perso › EE', async () => {
    const page = await extractor({ hash: '#extractor/ee/e1' });
    const s = page.sheet();
    expect(s.title).toBe('Blade of Aer');
    expect(page.all('#ex-face img').map((i) => i.getAttribute('src'))).toEqual([
      'https://img.test/images/ui/bg/TI_Slot_Unique.webp',
      '/api/sprite/TI_Equipment_EX_2000001',
    ]);
    expect(s.meta).toBe('e1eeunique★ 5EE de 2000001 · confiance 3');
    expect(s.links).toEqual([['fiche perso › EE', 'character/2000001/ee']]);
    expect(s.button).toMatchObject({ hidden: false, text: 'Intégrer' });
    expect(s.sections).toEqual(['Main stats', 'Passif (base → +10)']);
    expect(page.all('#ex-sheet .ex-pill').map((p) => p.textContent)).toEqual([
      'ATK%',
      'CHC%',
      'ap/buff',
    ]);
    expect(page.all('#ex-sheet .ex-passive .ex-desc').map((p) => p.innerHTML)).toEqual([
      'Gain <span style="color:#28d9ed">2</span> AP',
      '<span class="lbl">max :</span> Gain <span style="color:#28d9ed">4</span> AP',
    ]);
  });

  it('une entité absente du frais, et un poste sans tables : la fiche le dit, sans geste', async () => {
    const gone = await extractor({ hash: '#extractor/weapon/9999' });
    expect(gone.sheet().badges).toEqual(['à jour — le committé est l’extraction']);
    expect(gone.sheet().button.hidden).toBe(true);
    expect(gone.sheet().note).toBe(
      'Cette entité n’est pas dans l’extraction fraîche : rien à intégrer.',
    );
    const dark = await extractor({ hash: '#extractor/character/2000003', tables: false });
    expect(dark.sheet().badges).toEqual([
      'Pas de données du jeu : lancer un patch (pull) d’abord.',
    ]);
    expect(dark.sheet().button.hidden).toBe(true);
    expect(dark.sheet().sections).toEqual([]);
  });

  it('« Intégrer un mode » sur la cible monster : le select, le plan AVANT le geste, la confirmation, le geste, la cible relue', async () => {
    const page = await extractor({ hash: '#extractor/monster' });
    expect(page.el('ex-mode').hidden).toBe(false);
    expect(
      [...page.el('ex-mode-select').querySelectorAll('option')].map((o) => [
        o.getAttribute('value'),
        o.textContent,
      ]),
    ).toEqual([['joint_challenge', 'Joint Challenge']]);
    expect(page.el('ex-mode-box').hidden).toBe(true);
    page.el('ex-mode-plan').click();
    await page.settle();
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/mode?mode=joint_challenge' });
    expect(page.el('ex-mode-box').hidden).toBe(false);
    expect(page.el('ex-mode-text').textContent).toBe(
      'Écrire 2 monstres du mode Joint Challenge dans data/generated/monsters.json, monster-skills.json et encounters.json (les spawnés, puis leurs adds), re-dériver damage et solver, puis un commit « chore(extractor): mode joint_challenge — 2 monstres integres ».',
    );
    expect(
      page.all('#ex-mode-ids .ex-mode-id').map((m) => [m.textContent, m.classList.contains('add')]),
    ).toEqual([
      ['400101 Slime', false],
      ['400109 Slime add', true],
    ]);
    page.el('ex-mode-cancel').click();
    expect(page.el('ex-mode-box').hidden).toBe(true);
    page.el('ex-mode-plan').click();
    await page.settle();
    page.el('ex-mode-go').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      { path: '/api/extractor/mode', body: { mode: 'joint_challenge', was: 'sig:monster:v1' } },
    ]);
    expect(page.calls.at(-1)).toEqual({ path: '/api/extractor/target?id=monster' });
    expect(page.el('ex-mode-box').hidden).toBe(true);
    // Pas de mode ailleurs que sur les monstres.
    const chars = await extractor({ hash: '#extractor/character' });
    expect(chars.el('ex-mode').hidden).toBe(true);
  });

  // --- le versionnage (F22) ---
  it('le bloc « Versions » : les archives avec qui les épingle, « orpheline » sinon, et ce que le figeage ré-épinglerait', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101' });
    const v = page.versions();
    expect(v.hidden).toBe(false);
    expect(v.count).toBe('2');
    expect(v.archives).toEqual([
      '400101@1 — 2026-10-01, source abc1234, jeu 1.4.14 — avant la refonte · 1 skill épinglée par joint-challenge/slime · 2026-08, special-request/blob · bossId',
      '400101@2 — 2026-10-05, source def5678 · 2 skills orpheline',
    ]);
    // Qui épingle mène à Guides, sur la version.
    expect(page.all('#ex-archives [data-go]').map((a) => a.dataset.go)).toEqual([
      'guides/joint-challenge/slime/2026-08',
      'guides/special-request/blob',
    ]);
    expect(v.live).toBe('2 guides le désignent encore en live');
    expect(v.button).toEqual({ hidden: false, disabled: false });
    expect(v.note).toContain('fige l’état COMMITTÉ (HEAD), pas l’extraction fraîche');
    // Le plan ne s'ouvre qu'au geste, et rien n'est en cours.
    expect([v.plan, v.report, v.order]).toEqual([null, null, null]);
    // Pas de bloc sur une fiche qui n'est pas un monstre.
    const hero = await extractor({ hash: '#extractor/character/2000003' });
    expect(hero.versions().hidden).toBe(true);
    expect(hero.calls.map((c) => c.path)).toEqual([
      '/api/extractor/entity?target=character&key=2000003',
    ]);
  });

  it('« Figer et ré-épingler » montre le PLAN avant de figer : la clé, HEAD, les guides rangés, le commit ; annuler ne poste rien', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101' });
    page.el('ex-freeze').click();
    const plan = page.versions().plan;
    expect(plan?.text).toBe(
      'Créer 400101@3 : l’état COMMITTÉ de Slime — HEAD abc1234 du 2026-10-12, jeu 1.4.14 — figé dans data/generated/monster-archive/400101@3.json. Les guides touchés :',
    );
    expect(plan?.groups).toEqual([
      {
        title: 'Guides ré-épinglés',
        count: '2',
        lines: [
          'special-request/flat · meta.bossId : 400101 → 400101@3',
          'joint-challenge/slime · version 2026-10 (combat jc-slime) : pinned + 400101@3',
        ],
      },
      {
        title: 'Laissés en live',
        count: '2',
        lines: [
          'joint-challenge/slime — guide versionné : son bossId porte le portrait et le titre, il suit l’entité courante — jamais épinglé',
          'joint-challenge/slime · version 2026-08 — version déjà figée sur ce monstre : elle garde l’archive où elle est épinglée',
        ],
      },
      {
        title: 'En attente',
        count: '1',
        lines: [
          'adventure/S1-1-1 · combat g-flat — guide plat, rien d’automatique : ouvrir dans Guides',
        ],
      },
      {
        title: 'Re-datés (meta.updated)',
        count: '2',
        lines: ['special-request/flat', 'joint-challenge/slime'],
      },
    ]);
    // Le guide plat en attente s'ouvre dans Guides.
    expect(
      page
        .all('#ex-fplan-body [data-go="guides/adventure/S1-1-1"]')
        .map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([['ouvrir dans Guides', '#guides/adventure/S1-1-1']]);
    expect(plan?.dirty).toBeNull();
    expect(plan?.commit).toBe(
      'Puis UN commit « chore(monsters): Slime (400101) fige en v3, 2 guides re-epingles » : l’archive, les meta.json et les config.json touchés, les meta.json re-datés.',
    );
    expect(plan?.go).toBe(false);
    page.el('ex-fplan-cancel').click();
    expect(page.versions().plan).toBeNull();
    expect(page.calls.filter((c) => c.body)).toEqual([]);
  });

  it('`#extractor/monster/<id>/freeze` ouvre la fiche sur le plan du figeage, sans rien poster', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101/freeze' });
    expect(page.sheet().title).toBe('Slime — The Blob');
    expect(page.versions().plan?.text).toContain('Créer 400101@3');
    expect(page.calls).toEqual([
      { path: '/api/extractor/entity?target=monster&key=400101' },
      { path: '/api/extractor/freeze?id=400101' },
    ]);
    // Une autre cible n'a pas de plan : la clé reste entière.
    const hero = await extractor({ hash: '#extractor/character/2000003/freeze' });
    expect(hero.calls[0].path).toBe('/api/extractor/entity?target=character&key=2000003%2Ffreeze');
  });

  it('« Figer » confirmé : la note et `was` postés, puis le rapport, la fiche et le plan relus', async () => {
    const page = await extractor({
      hash: '#extractor/monster/400101',
      freeze: [FREEZE_PLAN, FREEZE_QUIET],
      posted: () => ({
        ok: true,
        log: ['fait'],
        report: FREEZE_REPORT,
        git: { branch: 'main', ahead: 1, behind: 0 },
      }),
    });
    page.el('ex-freeze').click();
    page.el('ex-fnote').value = 'avant la refonte 1.11';
    page.el('ex-fplan-go').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      {
        path: '/api/extractor/freeze',
        body: { id: '400101', label: 'avant la refonte 1.11', was: 'plan:v1' },
      },
    ]);
    // Le disque fait foi : la fiche et le plan sont relus après le geste.
    expect(page.calls.filter((c) => !c.body).map((c) => c.path)).toEqual([
      '/api/extractor/entity?target=monster&key=400101',
      '/api/extractor/freeze?id=400101',
      '/api/extractor/entity?target=monster&key=400101',
      '/api/extractor/freeze?id=400101',
    ]);
    const v = page.versions();
    expect(v.plan).toBeNull();
    expect(page.el('ex-fnote').value).toBe('');
    expect(v.live).toBe('aucun guide à ré-épingler');
    expect(v.report?.head).toBe(
      'figé 400101@3 — 6 skills, data/generated/monster-archive/400101@3.json. Dépingler une version : dans Guides, onglet Combat.',
    );
    expect(v.report?.groups.map((g) => [g.title, g.count])).toEqual([
      ['Guides ré-épinglés', '2'],
      ['Laissés en live', '2'],
      ['En attente', '1'],
      ['Re-datés (meta.updated)', '2'],
    ]);
    expect(v.report?.groups[0].lines).toEqual([
      'special-request/flat · meta.bossId : 400101 → 400101@3',
      'joint-challenge/slime · version 2026-10 épinglée',
    ]);
  });

  it('un plan périmé : le refus `stale` laisse le plan RELU à l’écran, sans rapport', async () => {
    const page = await extractor({
      hash: '#extractor/monster/400101',
      freeze: [FREEZE_PLAN, { ...FREEZE_QUIET, key: '400101@4', version: 4, was: 'plan:v2' }],
      posted: () => ({ ok: false, stale: true, log: ['Rien n’est figé — le plan a changé'] }),
    });
    page.el('ex-freeze').click();
    page.el('ex-fplan-go').click();
    await page.settle();
    const v = page.versions();
    expect(v.report).toBeNull();
    expect(v.plan?.text).toContain('Créer 400101@4');
    expect(v.plan?.groups).toEqual([
      {
        title: 'Guides ré-épinglés',
        count: '0',
        lines: ['Aucun guide à ré-épingler : l’archive naîtra orpheline.'],
      },
      { title: 'Laissés en live', count: '2', lines: expect.any(Array) },
    ]);
  });

  it('un monstre qui diffère de HEAD : le plan porte l’avertissement ambre, « Figer » reste actif et poste', async () => {
    const page = await extractor({
      hash: '#extractor/monster/400101',
      freeze: [
        {
          ...FREEZE_PLAN,
          dirty: ['data/generated/monsters.json', 'data/generated/monster-skills.json'],
        },
        FREEZE_QUIET,
      ],
      posted: () => ({ ok: true, log: ['fait'], report: FREEZE_REPORT }),
    });
    page.el('ex-freeze').click();
    const plan = page.versions().plan;
    expect(plan?.dirty).toBe(
      'Le disque diffère de HEAD pour ce monstre (data/generated/monsters.json, data/generated/monster-skills.json) — l’archive figera l’état committé, abc1234 du 2026-10-12, pas ce qui est sur le disque. C’est le flux voulu après « Promouvoir » : figer, puis committer la promotion.',
    );
    // Un avertissement, pas un refus : l'ambre de `.ex-warn`, plus le cadre rouge.
    expect(page.el('ex-fdirty').className).toBe('ex-warn');
    expect(plan?.go).toBe(false);
    page.el('ex-fplan-go').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      { path: '/api/extractor/freeze', body: { id: '400101', label: '', was: 'plan:v1' } },
    ]);
    expect(page.versions().report?.head).toContain('figé 400101@3');
  });

  it('l’ordre quand le monstre a changé sur le DISQUE, pas dans la revue : « 1. Figer », « 2. Committer la promotion (Patch) »', async () => {
    const dirty = { ...FREEZE_PLAN, dirty: ['data/generated/monsters.json'] };
    // La revue dit « à jour » (le disque EST l'extraction, promue) : le second pas renvoie à Patch.
    const page = await extractor({ hash: '#extractor/monster/400101', freeze: [dirty] });
    expect(page.versions().order).toEqual([
      "1. Figer l'état actuel",
      '2. Committer la promotion (Patch)',
    ]);
    expect(page.el('ex-order-disk').textContent).toContain(
      'a changé sur le disque — une promotion pas encore committée',
    );
    expect([page.el('ex-order-disk').hidden, page.el('ex-order-changed').hidden]).toEqual([
      false,
      true,
    ]);
    expect(page.sheet().button.hidden).toBe(true);
    // 1 : le plan du figeage, avec l'avertissement ; rien de posté.
    page.el('ex-order-freeze').click();
    expect(page.versions().plan?.dirty).toContain('Le disque diffère de HEAD');
    // 2 : un lien vers la section Patch, pas un geste.
    expect(page.el('ex-order-commit').dataset.go).toBe('patch');
    expect(page.calls.filter((c) => c.body)).toEqual([]);
    // Changé AUSSI dans la revue : le second pas reste « Intégrer l'extraction ».
    const both = await extractor({
      hash: '#extractor/monster/400101',
      review: 'changed',
      freeze: [dirty],
    });
    expect(both.versions().order).toEqual(["1. Figer l'état actuel", "2. Intégrer l'extraction"]);
    expect([both.el('ex-order-disk').hidden, both.el('ex-order-changed').hidden]).toEqual([
      true,
      false,
    ]);
    // Sale, mais plus aucun guide à ré-épingler : pas d'ordre.
    const quiet = await extractor({
      hash: '#extractor/monster/400101',
      freeze: [{ ...FREEZE_QUIET, dirty: ['data/generated/monsters.json'] }],
    });
    expect(quiet.versions().order).toBeNull();
  });

  it('l’ordre du flux type : un monstre qui a changé ET que des guides désignent — « 1. Figer », « 2. Intégrer », chacun son plan', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101', review: 'changed' });
    // Les deux gestes dans cet ordre, à la place du seul « Ré-intégrer ».
    expect(page.versions().order).toEqual(["1. Figer l'état actuel", "2. Intégrer l'extraction"]);
    expect(page.sheet().button.hidden).toBe(true);
    // 1 : le plan du figeage, rien de posté.
    page.el('ex-order-freeze').click();
    expect(page.versions().plan?.text).toContain('Créer 400101@3');
    expect(page.el('ex-iplan').hidden).toBe(true);
    // 2 : le plan de l'intégration ; rien ne s'enchaîne tout seul.
    page.el('ex-order-integrate').click();
    expect(page.el('ex-iplan').hidden).toBe(false);
    expect(page.calls.filter((c) => c.body)).toEqual([]);
    page.el('ex-iplan-go').click();
    await page.settle();
    expect(page.calls.filter((c) => c.body)).toEqual([
      {
        path: '/api/extractor/integrate',
        body: { target: 'monster', key: '400101', was: 'sig:monster:v1' },
      },
    ]);
    // Un monstre qui a changé mais que le figeage ne ré-épinglerait plus : « Ré-intégrer » seul.
    const quiet = await extractor({
      hash: '#extractor/monster/400101',
      review: 'changed',
      freeze: [FREEZE_QUIET],
    });
    expect(quiet.versions().order).toBeNull();
    expect(quiet.sheet().button).toMatchObject({ hidden: false, text: 'Ré-intégrer' });
    // Et un monstre à jour que des guides désignent : pas d'ordre non plus, rien à intégrer.
    const same = await extractor({ hash: '#extractor/monster/400101' });
    expect(same.versions().order).toBeNull();
  });

  it('un monstre pas encore committé : pas de geste, le bloc le dit', async () => {
    const page = await extractor({ hash: '#extractor/monster/400101', freeze: [null] });
    const v = page.versions();
    expect(v.button.hidden).toBe(true);
    expect(v.live).toBe('');
    expect(v.note).toBe(
      'Ce monstre n’est pas encore committé : rien à figer — l’intégrer d’abord.',
    );
  });
});
