/** Contrat de la synchronisation : envois partiels, cycles, report sur la progression. */
import { describe, expect, it } from 'vitest';
import {
  SYNC_MAX_BYTES,
  SYNC_SETTINGS,
  applySyncSettings,
  applySyncState,
  coerceSyncState,
  currentSyncState,
  currentPreferences,
  markPreferences,
  mergeDeposit,
  mergeSyncState,
  parseDeposit,
  parseSyncCommand,
  parseSyncPayload,
  preferencesStep,
  type SyncState,
} from './sync';
import { TASK_DEFINITIONS } from './tasks';
import {
  EMPTY_PROGRESS,
  createDefaultSettings,
  normalizeSettings,
  reconcileProgress,
  withTaskCount,
} from './tracker';

const DAY = 86_400_000;
const NOON = Date.UTC(2026, 11, 25, 12); // vendredi
const ID = 'free-recruit-custom';
const settings = createDefaultSettings();
const view = reconcileProgress(EMPTY_PROGRESS, settings, NOON);
const payload = (at: number, tasks: object) => parseSyncPayload({ version: 1, at, tasks })!;
const received = (counts: Record<string, number>, at = NOON): SyncState =>
  mergeSyncState({}, payload(at, { daily: counts }));

describe('envoi', () => {
  it('partiel : ids inconnus signalés, cycles absents laissés de côté', () => {
    const p = payload(NOON, { daily: { [ID]: 1, 'nouveau-mode': 2 } });
    expect(p.tasks).toEqual({ daily: { [ID]: 1 } });
    expect(p.unknown).toEqual(['daily/nouveau-mode']);
  });

  it.each([
    ['version', { version: 2, at: NOON, tasks: {} }],
    ['heure absente', { version: 1, tasks: {} }],
    ['tâches en liste', { version: 1, at: NOON, tasks: [] }],
    ['compte négatif', { version: 1, at: NOON, tasks: { daily: { [ID]: -1 } } }],
    ['compte décimal', { version: 1, at: NOON, tasks: { daily: { [ID]: 0.5 } } }],
    ['compte en texte', { version: 1, at: NOON, tasks: { daily: { [ID]: '1' } } }],
    ['nul', null],
  ])('refusé : %s', (_, raw) => expect(parseSyncPayload(raw)).toBeUndefined());

  it('un nom hérité d’Object n’est pas un id', () => {
    const raw = JSON.parse(
      `{"version":1,"at":${NOON},"tasks":{"daily":{"__proto__":1,"constructor":1}}}`,
    );
    expect(parseSyncPayload(raw)!.tasks.daily).toEqual({});
  });

  it('un état complet tient dans la limite', () => {
    const tasks = Object.fromEntries(
      Object.entries(TASK_DEFINITIONS).map(([type, defs]) => [
        type,
        Object.fromEntries(Object.values(defs).map((d) => [d.id, d.maxCount])),
      ]),
    );
    const body = JSON.stringify({ version: 1, at: NOON, tasks });
    expect(parseSyncPayload(JSON.parse(body))!.unknown).toEqual([]);
    expect(body.length).toBeLessThan(SYNC_MAX_BYTES);
    expect(JSON.stringify(mergeSyncState({}, payload(NOON, tasks))).length).toBeLessThan(
      SYNC_MAX_BYTES,
    );
  });
});

describe('état du serveur', () => {
  it('un id absent garde sa valeur, un id présent la remplace, même en baisse', () => {
    const a = received({ [ID]: 1, 'chaos-rift': 2 });
    const b = mergeSyncState(a, payload(NOON + 1000, { daily: { 'chaos-rift': 1 } }));
    expect(b.daily!.counts).toEqual({ [ID]: 1, 'chaos-rift': 1 });
  });

  it('un envoi plus ancien est ignoré', () => {
    const a = received({ [ID]: 1 });
    expect(mergeSyncState(a, payload(NOON - 1, { daily: { [ID]: 0 } }))).toEqual(a);
  });

  it('minuit UTC : l’état de la veille n’est plus rendu, le suivant repart de rien', () => {
    const a = received({ [ID]: 1, 'chaos-rift': 1 });
    expect(currentSyncState(a, NOON + DAY)).toEqual({});
    const b = mergeSyncState(a, payload(NOON + DAY, { daily: { 'chaos-rift': 1 } }));
    expect(b.daily!.counts).toEqual({ 'chaos-rift': 1 });
  });

  it('semaine et mois ont leur propre début', () => {
    const s = mergeSyncState({}, payload(NOON, { weekly: {}, monthly: {} }));
    expect(new Date(s.weekly!.cycle).toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(new Date(s.monthly!.cycle).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('un stockage illisible rend un état vide', () => {
    expect(coerceSyncState('x')).toEqual({});
    expect(coerceSyncState({ daily: { cycle: 1, at: 1, counts: { [ID]: 'a' } } })).toEqual({});
  });
});

describe('report dans le navigateur', () => {
  it('coche, sans jamais baisser un compte local', () => {
    const r = applySyncState(view, received({ [ID]: 1, 'story-hard': 5 }), {}, settings, NOON);
    expect(r.changed).toBe(true);
    expect(r.progress.daily[ID].count).toBe(1);
    const local = withTaskCount(view, 'daily', 'story-hard', 12, settings, NOON);
    const kept = applySyncState(local, received({ 'story-hard': 5 }), {}, settings, NOON);
    expect(kept.progress.daily['story-hard'].count).toBe(12);
  });

  it('une case décochée à la main le reste, jusqu’à une nouvelle hausse', () => {
    const first = applySyncState(view, received({ 'story-hard': 5 }), {}, settings, NOON);
    const off = withTaskCount(first.progress, 'daily', 'story-hard', 0, settings, NOON);
    const again = applySyncState(off, received({ 'story-hard': 5 }), first.applied, settings, NOON);
    expect(again.changed).toBe(false);
    expect(again.progress.daily['story-hard'].count).toBe(0);
    const more = applySyncState(off, received({ 'story-hard': 6 }), first.applied, settings, NOON);
    expect(more.progress.daily['story-hard'].count).toBe(6);
  });

  it('borné par les réglages, et rattrapé quand le réglage monte', () => {
    const two = received({ 'chaos-rift': 2 });
    const one = applySyncState(view, two, {}, settings, NOON);
    expect(one.progress.daily['chaos-rift'].count).toBe(1);
    const extra = normalizeSettings({ ...settings, buysChaosRiftExtraEntry: true });
    const after = applySyncState(one.progress, two, one.applied, extra, NOON);
    expect(after.progress.daily['chaos-rift'].count).toBe(2);
  });

  it('un cycle qui n’est pas celui de l’horloge locale est ignoré', () => {
    const late = applySyncState(view, received({ [ID]: 1 }), {}, settings, NOON + DAY);
    expect(late.changed).toBe(false);
  });

  it('le lendemain, les valeurs appliquées la veille ne comptent plus', () => {
    const first = applySyncState(view, received({ [ID]: 1 }), {}, settings, NOON);
    const next = reconcileProgress(first.progress, settings, NOON + DAY);
    const r = applySyncState(
      next,
      received({ [ID]: 1 }, NOON + DAY),
      first.applied,
      settings,
      NOON + DAY,
    );
    expect(r.progress.daily[ID].count).toBe(1);
  });
});

describe('réglages', () => {
  const send = (at: number, values: object) =>
    parseSyncPayload({ version: 1, at, tasks: {}, settings: values })!;
  const got = (values: object) => mergeSyncState({}, send(NOON, values));

  it('noms du contrat', () => {
    expect(SYNC_SETTINGS).toEqual([
      'hasTerminusSupportPack',
      'hasVeronicaPremiumPack',
      'hasCompletedElementalTower',
      'hasAllRegularHeroesSixStar',
    ]);
  });

  it('inconnu signalé, valeur non booléenne refusée', () => {
    const p = send(NOON, { hasTerminusSupportPack: false, buysChaosRiftExtraEntry: true });
    expect(p.settings).toEqual({ hasTerminusSupportPack: false });
    expect(p.unknown).toEqual(['settings/buysChaosRiftExtraEntry']);
    expect(send(NOON, { hasTerminusSupportPack: 1 })).toBeUndefined();
    expect(send(NOON, [])).toBeUndefined();
  });

  it('gardés au-delà du mois, nom par nom, le plus récent l’emporte', () => {
    const a = got({ hasTerminusSupportPack: true, hasVeronicaPremiumPack: true });
    const later = NOON + 40 * DAY;
    const b = mergeSyncState(a, send(later, { hasTerminusSupportPack: false }));
    const values = { hasTerminusSupportPack: false, hasVeronicaPremiumPack: true };
    expect(b.settings).toEqual({ at: later, values });
    expect(mergeSyncState(b, send(NOON, { hasTerminusSupportPack: true }))).toEqual(b);
    // Un envoi sans réglages n'y touche pas ; l'aller-retour par le stockage non plus.
    expect(mergeSyncState(b, payload(later + 1, {})).settings).toEqual(b.settings);
    expect(coerceSyncState(JSON.parse(JSON.stringify(b)))).toEqual(b);
  });

  it('appliqués une fois : la main tient jusqu’au prochain changement reçu', () => {
    const on = got({ hasTerminusSupportPack: true });
    const first = applySyncSettings(settings, on, {});
    expect(first.settings).toEqual({ ...settings, hasTerminusSupportPack: true });
    expect(applySyncSettings(settings, on, first.applied).changed).toBe(false);
    const off = applySyncSettings(
      first.settings,
      got({ hasTerminusSupportPack: false }),
      first.applied,
    );
    expect(off.settings.hasTerminusSupportPack).toBe(false);
    expect(applySyncSettings(off.settings, on, off.applied).settings.hasTerminusSupportPack).toBe(
      true,
    );
  });

  it('les comptes n’effacent pas les réglages appliqués', () => {
    const { applied } = applySyncSettings(settings, got({ hasVeronicaPremiumPack: true }), {});
    const r = applySyncState(view, received({ [ID]: 1 }), applied, settings, NOON);
    expect(r.applied.settings).toEqual({ hasVeronicaPremiumPack: true });
  });
});

describe('préférences', () => {
  const LATE = 'shop-starmem-supply-ticket';
  const shared = (off: string[], extra = false) => ({
    enabledTasks: {
      ...settings.enabledTasks,
      daily: settings.enabledTasks.daily.filter((id) => !off.includes(id)),
    },
    buysChaosRiftExtraEntry: extra,
  });
  const stored = (off: string[], ageMs: number | null = 0): SyncState =>
    mergeDeposit({}, parseDeposit({ version: 1, ageMs, ...shared(off) })!, NOON);

  it('dépôt et état complets : dans les limites', () => {
    const enabledTasks = Object.fromEntries(
      Object.entries(TASK_DEFINITIONS).map(([type, defs]) => [type, Object.keys(defs)]),
    );
    const body = { version: 1, ageMs: 1e12, enabledTasks, buysChaosRiftExtraEntry: false };
    expect(JSON.stringify(body).length).toBeLessThan(SYNC_MAX_BYTES / 2);
    const tasks = Object.fromEntries(
      Object.entries(TASK_DEFINITIONS).map(([type, defs]) => [
        type,
        Object.fromEntries(Object.keys(defs).map((id) => [id, 1000])),
      ]),
    );
    const full = mergeSyncState(mergeDeposit({}, parseDeposit(body)!, NOON), payload(NOON, tasks));
    // Colonne `state` : VARCHAR(16384).
    expect(JSON.stringify(full).length).toBeLessThan(10_000);
  });

  it('l’aller-retour par le stockage ne perd rien, un envoi de comptes non plus', () => {
    const a = stored(['ark-raid', 'shop-starmem-arena']);
    const b = mergeSyncState(a, payload(NOON, { daily: { [ID]: 1 } }));
    expect(coerceSyncState(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(currentPreferences(b)!.enabledTasks.daily).not.toContain('shop-starmem-arena');
  });

  it('tâche ajoutée au site depuis le dépôt : active ; retirée avant : le reste', () => {
    const off = stored([LATE]);
    expect(currentPreferences(off)!.enabledTasks.daily).not.toContain(LATE);
    const older = { preferences: { ...off.preferences!, offeredTasks: [] } };
    expect(currentPreferences(older)!.enabledTasks.daily).toContain(LATE);
  });

  it('page ouverte avant l’ajout d’une tâche : son dépôt ne la masque pas', () => {
    const from = (offeredTasks: unknown) =>
      parseDeposit({ version: 1, ageMs: 0, ...shared([LATE]), offeredTasks });
    const kept = (offeredTasks: string[]) =>
      currentPreferences(mergeDeposit({}, from(offeredTasks)!, NOON))!.enabledTasks.daily;
    expect(kept([])).toContain(LATE);
    expect(kept([LATE])).not.toContain(LATE);
    expect(from('tout')).toBeUndefined();
    expect(from(['inconnue'])!.offeredTasks).toEqual([]);
  });

  it('tâche passée d’un cycle à l’autre : une liste d’avant la garde affichée ou masquée', () => {
    const OLD = 'shop-weekly-survey-gem-chest';
    const NEW = 'shop-monthly-survey-gem-chest';
    const { daily, weekly, monthly } = settings.enabledTasks;
    const lists = (shown: boolean) => ({
      daily,
      weekly: [...weekly, ...(shown ? [OLD] : [])],
      monthly: monthly.filter((id) => id !== NEW),
    });
    for (const shown of [true, false]) {
      // Ligne déjà en base, puis dépôt d'une page ouverte avant la mise à jour.
      const row = { at: NOON, enabledTasks: lists(shown), offeredTasks: [LATE] };
      const kept = coerceSyncState({ preferences: { ...row, buysChaosRiftExtraEntry: false } });
      const body = { version: 1, ageMs: 0, enabledTasks: lists(shown) };
      const deposit = parseDeposit({ ...body, buysChaosRiftExtraEntry: false })!;
      expect(deposit.unknown).toEqual([]);
      for (const state of [kept, mergeDeposit({}, deposit, NOON)])
        expect(currentPreferences(state)!.enabledTasks).toEqual(
          shown ? settings.enabledTasks : { daily, weekly, monthly: lists(false).monthly },
        );
    }
  });

  it('compte gardé ou reçu sous une clé disparue : ignoré, sans erreur', () => {
    const OLD = 'shop-weekly-survey-gem-chest';
    const sent = payload(NOON, { weekly: { [OLD]: 2, 'arena-battle': 3 } });
    expect(sent.unknown).toEqual([`weekly/${OLD}`]);
    const row = {
      cycle: Date.UTC(2026, 11, 21),
      at: NOON,
      counts: { [OLD]: 2, 'arena-battle': 3 },
    };
    for (const state of [mergeSyncState({}, sent), coerceSyncState({ weekly: row })])
      expect(state.weekly!.counts).toEqual({ 'arena-battle': 3 });
  });

  it('que faire après une lecture', () => {
    const server = currentPreferences(stored(['shop-starmem-arena']))!;
    const good = shared(['shop-starmem-arena']);
    const step = (
      prefs: { at: number; pending: boolean } | undefined,
      own: ReturnType<typeof shared>,
      got?: typeof server,
    ) => preferencesStep(prefs, own, got, NOON);
    const mine = shared(['shop-starmem-gold'], true);
    // Jamais réglé : ne dépose rien, reprend ce que le serveur a.
    expect(step(undefined, shared([]))).toBeNull();
    expect(step(undefined, shared([]), server)).toEqual({ adopt: good });
    expect(step(undefined, good, server)).toBeNull();
    // Réglé avant cette version : comble un serveur vide, n'écrase jamais.
    expect(step(undefined, mine)).toEqual({ send: null });
    expect(step(undefined, mine, server)).toBeNull();
    // Changé à la main : part avec son âge, même revenu aux réglages par défaut.
    const changed = { at: NOON - 5000, pending: true };
    expect(step(changed, mine, server)).toEqual({ send: 5000 });
    expect(step(changed, shared([]), server)).toEqual({ send: 5000 });
    expect(step({ ...changed, pending: false }, shared([]), server)).toBeNull();
  });

  it('changé avant d’avoir repris la liste : seules ses cases y sont reportées (R-491)', () => {
    const server = currentPreferences(stored(['shop-starmem-arena', 'shop-fp-gold']))!;
    const first = markPreferences(undefined, shared([]), NOON - 5000);
    expect(first).toEqual({ at: NOON - 5000, pending: true, fresh: true });
    // Un deuxième changement reste « neuf » ; un navigateur déjà réglé ne l'est pas.
    expect(markPreferences(first, shared(['chaos-rift']), NOON).fresh).toBe(true);
    expect(markPreferences(undefined, shared(['shop-fp-gold']), NOON).fresh).toBeUndefined();
    const own = shared(['shop-starmem-gold'], true);
    expect(preferencesStep(first, own, server, NOON)).toEqual({
      send: 5000,
      adopt: shared(['shop-starmem-arena', 'shop-fp-gold', 'shop-starmem-gold'], true),
    });
    // Serveur vide : sa liste part telle quelle.
    expect(preferencesStep(first, own, undefined, NOON)).toEqual({ send: 5000 });
  });
});

it('commande collée à l’import', () => {
  const key = 'k'.repeat(43);
  expect(parseSyncCommand(` sync:${key}\n`)).toEqual({ key });
  expect(parseSyncCommand('sync:')).toEqual({ key: null });
  expect(parseSyncCommand('sync:court')).toBe('invalid');
  expect(parseSyncCommand('{"progress":{}}')).toBeUndefined();
});

it('ids du contrat : renommer ou retirer une tâche casse l’expéditeur', () => {
  const ids = Object.fromEntries(
    Object.entries(TASK_DEFINITIONS).map(([type, defs]) => [type, Object.keys(defs).sort()]),
  );
  expect(ids).toMatchInlineSnapshot(`
    {
      "daily": [
        "ad-stamina",
        "ark-raid",
        "chaos-rift",
        "defeat-doppelganger",
        "dimensional-singularity",
        "elemental-tower",
        "free-recruit-custom",
        "free-recruit-demiurge",
        "guild-raid",
        "guild-security-area",
        "hypnotic-frog-hall",
        "joint-challenge",
        "memorial-match",
        "my-room-stay",
        "shop-arena-gold",
        "shop-arena-stamina",
        "shop-daily-free-gift",
        "shop-event-jc-stamina",
        "shop-fp-arena-ticket",
        "shop-fp-gold",
        "shop-fp-stamina",
        "shop-general-effectium",
        "shop-guild-gold",
        "shop-starmem-arena",
        "shop-starmem-gold",
        "shop-starmem-stamina",
        "shop-starmem-supply-ticket",
        "shop-starmem-ticket",
        "special-request-ecology",
        "special-request-identification",
        "story-hard",
        "terminus-isle",
        "world-boss",
      ],
      "monthly": [
        "craft-monthly-transistone-individual",
        "craft-monthly-transistone-total",
        "irregular-blockbuster",
        "irregular-floor-3",
        "irregular-iron-stretcher",
        "irregular-queen",
        "irregular-wyvre",
        "shop-monthly-free-gift",
        "shop-monthly-jc-refined-glunite",
        "shop-monthly-jc-transistone-individual",
        "shop-monthly-jc-transistone-total",
        "shop-monthly-starmem-glunite",
        "shop-monthly-starmem-transistone-individual",
        "shop-monthly-survey-free-ether",
        "shop-monthly-survey-gem-chest",
        "shop-monthly-survey-glunite",
        "shop-monthly-survey-professional-manual",
        "shop-monthly-survey-recruitment-ticket",
        "shop-monthly-survey-talisman",
        "shop-monthly-survey-transistone-individual",
        "shop-monthly-survey-transistone-total",
        "shop-monthly-worldboss-gold",
        "shop-monthly-worldboss-transistone-individual",
        "shop-monthly-worldboss-transistone-total",
        "skyward-tower-100",
        "skyward-tower-hard-40",
        "skyward-tower-vhard-20",
      ],
      "weekly": [
        "arena-battle",
        "craft-weekly-armor-glunite",
        "craft-weekly-blue-memory-stone",
        "craft-weekly-blue-stardust",
        "craft-weekly-personal-gift",
        "craft-weekly-potentium-armor",
        "craft-weekly-potentium-weapon",
        "shop-weekly-arena-pro-manual",
        "shop-weekly-fp-hero-piece",
        "shop-weekly-free-gift",
        "shop-weekly-gold-basic-manual",
        "shop-weekly-gold-intermediate-manual",
        "shop-weekly-guild-basic-manual",
        "shop-weekly-guild-hero-piece",
        "shop-weekly-guild-intermediate-manual",
        "shop-weekly-guild-professional-manual",
        "shop-weekly-jc-armor-glunite",
        "shop-weekly-jc-gem",
        "shop-weekly-jc-gold",
        "shop-weekly-jc-present",
        "shop-weekly-jc-ticket",
        "shop-weekly-realtime-arena-pro-manual",
        "shop-weekly-starmem-inter-manual",
        "shop-weekly-starmem-pro-manual",
        "shop-weekly-starmem-ticket",
        "shop-weekly-starmem-transistone",
      ],
    }
  `);
});

it('ids retirés ou renommés le 28/12/2026 : dépôt et envoi lus, sans refus', () => {
  const shared = createDefaultSettings();
  const weekly = [
    ...shared.enabledTasks.weekly.filter((id) => !id.startsWith('shop-weekly-gold-')),
    'shop-weekly-general-basic-manual',
    'shop-weekly-arena-basic-manual',
  ];
  const deposit = parseDeposit({
    version: 1,
    ageMs: 0,
    enabledTasks: { ...shared.enabledTasks, weekly },
    buysChaosRiftExtraEntry: false,
  })!;
  expect(deposit.enabledTasks.weekly).toContain('shop-weekly-gold-basic-manual');
  expect(deposit.enabledTasks.weekly).not.toContain('shop-weekly-gold-intermediate-manual');
  expect(deposit.unknown).toEqual(['weekly/shop-weekly-arena-basic-manual']);
  // Un ancien compte groupé ne devient jamais « 1 sur 5 ».
  const sent = parseSyncPayload({
    version: 1,
    at: Date.UTC(2026, 11, 28, 12),
    tasks: { weekly: { 'shop-weekly-general-basic-manual': 1, 'arena-battle': 3 } },
  })!;
  expect(sent.tasks.weekly).toEqual({ 'arena-battle': 3 });
  expect(sent.unknown).toEqual(['weekly/shop-weekly-general-basic-manual']);
});
