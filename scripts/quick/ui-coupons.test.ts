/**
 * L'onglet « Codes promo », sur le VRAI markup : `lib.js` et `tabs/coupons.js`
 * dans un document happy-dom, `fetch` factice. Ce qui compte ici : la liste vit
 * sur R2, un refus ne doit rien coûter à la saisie ni montrer un code qui n'y
 * est pas.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assemblePage } from './ui-serve';

const UI = resolve(import.meta.dirname, 'ui');
const readTab = (name: string): string | null => {
  const file = resolve(UI, 'tabs', `${name}.html`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

interface Code {
  code: string;
  start: string;
  end: string;
  description: Record<string, string>;
}
const OLD: Code = { code: 'OLD', start: '2026-12-01', end: '2099-01-01', description: { g: '1' } };
const STAFF: Code = { ...OLD, code: 'STAFF' };

const windows: Window[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const w of windows.splice(0)) await w.happyDOM.close();
});

async function coupons(saved: (list: Code[], etag: string) => unknown, list = [OLD]) {
  vi.resetModules();
  const window = new Window({ url: 'http://localhost:4747/#coupons' });
  windows.push(window);
  const { document } = window;
  const page = assemblePage(readFileSync(resolve(UI, 'index.html'), 'utf8'), readTab);
  document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '').replace(
    /<script[\s\S]*?<\/script>/g,
    '',
  );
  const live = { list, etag: 'e1' };
  const sent: { list: Code[]; etag: string }[] = [];
  const answer = (data: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let read = false;
    return {
      ok: true,
      status: 200,
      json: async () => data,
      body: {
        getReader: () => ({
          read: async () => (read ? { done: true } : ((read = true), { value: bytes })),
        }),
      },
    };
  };
  const confirm = vi.fn(() => true);
  const fetch = vi.fn(async (path: string, init?: { body?: string }) => {
    if (path === '/api/coupons') {
      const body = JSON.parse(init?.body ?? '{}') as { list: Code[]; etag: string };
      sent.push(body);
      return answer(await saved(body.list, body.etag));
    }
    if (path.startsWith('/api/rewards'))
      return answer({
        hits: [
          { id: 'g', name: 'Gold', icon: '' },
          { id: 'x', name: 'Gold Chest', icon: '' },
        ],
      });
    return answer({
      coupons: live.list,
      couponsEtag: live.etag,
      rewards: [{ id: 'g', name: 'Gold', icon: '' }],
      imgBase: 'https://img.test',
      host: 'banc',
      port: 4747,
    });
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('location', window.location);
  vi.stubGlobal('history', window.history);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('confirm', confirm);
  const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
    sections: { start: () => void };
  };
  await import(/* @vite-ignore */ resolve(UI, 'tabs', 'coupons.js'));
  lib.sections.start();
  const settle = async () => {
    for (let i = 0; i < 8; i++) await new Promise((done) => setTimeout(done, 0));
  };
  await settle();
  const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
  return {
    el,
    sent,
    live,
    confirm,
    settle,
    window,
    all: (q: string) => [...document.querySelectorAll(q)],
    /** Le code, sa période, son état. */
    cells: (row: { querySelector: (q: string) => { textContent: string } | null }) =>
      ['.code', '.period', '.state'].map((c) => row.querySelector(c)?.textContent),
    codes: () => [...document.querySelectorAll('#c-list .code')].map((c) => c.textContent),
    search: async (q: string) => {
      el('c-reward').value = q;
      el('c-reward').dispatchEvent(new window.Event('input') as unknown as Event);
      await settle();
    },
    /** Saisit un code et une récompense, puis « Ajouter le code ». */
    add: async (code: string) => {
      el('c-code').value = code;
      el('c-start').value = '2026-12-22';
      el('c-end').value = '2099-01-01';
      el('c-reward').value = 'gold';
      el('c-reward').dispatchEvent(new window.Event('input') as unknown as Event);
      await settle();
      (el('c-results').children[0] as unknown as HTMLElement).click();
      el('c-add-reward').click();
      el('c-add').click();
      await settle();
    },
    remove: async (code: string) => {
      (document.querySelector(`[data-del="${code}"]`) as unknown as HTMLElement).click();
      await settle();
    },
  };
}

const refused = () => ({ ok: false, log: ['NEW : fin avant début.'] });

describe('Codes promo — la page, sur le vrai markup', () => {
  it('un code pris par R2 entre dans la liste, et la saisie se vide', async () => {
    const page = await coupons(() => ({ ok: true, log: ['fait'], etag: 'e2' }));
    await page.add('new');
    expect(page.sent[0]).toMatchObject({ etag: 'e1', list: [{ code: 'NEW' }, { code: 'OLD' }] });
    expect(page.codes()).toEqual(expect.arrayContaining(['NEW', 'OLD']));
    expect(page.el('c-code').value).toBe('');
    expect(page.el('c-chips').children).toHaveLength(0);
  });

  it('un ajout refusé : pas de code fantôme, la saisie reste entière', async () => {
    const page = await coupons(refused);
    await page.add('new');
    expect(page.codes()).toEqual(['OLD']);
    expect(page.el('c-code').value).toBe('new');
    expect(page.el('c-chips').children).toHaveLength(1);
    // L'essai suivant ne traîne pas le code refusé en double.
    page.el('c-add').click();
    await page.settle();
    expect(page.sent[1].list.map((c) => c.code)).toEqual(['NEW', 'OLD']);
  });

  it('la liste a changé depuis Discord : elle est relue, l’essai suivant part d’elle', async () => {
    const page = await coupons((_list, etag) =>
      etag === 'e2' ? { ok: true, log: ['fait'], etag: 'e3' } : refused(),
    );
    page.live.list = [STAFF, OLD];
    page.live.etag = 'e2';
    await page.add('new');
    expect(page.codes()).toEqual(['STAFF', 'OLD']);
    page.el('c-add').click();
    await page.settle();
    expect(page.sent[1]).toMatchObject({
      etag: 'e2',
      list: [{ code: 'NEW' }, { code: 'STAFF' }, { code: 'OLD' }],
    });
    expect(page.codes()).toHaveLength(3);
  });

  it('la section est figée pendant l’envoi, rendue après — rien ne s’y tape qui serait effacé', async () => {
    let answer: (value: unknown) => void = () => {};
    const page = await coupons(() => new Promise((done) => (answer = done)));
    await page.add('new');
    expect(page.el('tab-coupons').hasAttribute('inert')).toBe(true);
    answer({ ok: true, log: ['fait'], etag: 'e2' });
    await page.settle();
    expect(page.el('tab-coupons').hasAttribute('inert')).toBe(false);
  });

  it('un ✕ refusé laisse la ligne ; R2 écrit mais commit raté : la ligne part', async () => {
    const asked = await coupons(refused);
    asked.confirm.mockReturnValueOnce(false);
    await asked.remove('OLD');
    expect(asked.sent).toEqual([]);
    const kept = await coupons(refused);
    await kept.remove('OLD');
    expect(kept.codes()).toEqual(['OLD']);
    const gone = await coupons(() => ({ ok: false, log: ['git a échoué'], etag: 'e2' }));
    await gone.remove('OLD');
    expect(gone.codes()).toEqual([]);
  });
});

describe('Codes promo — la liste', () => {
  it('les expirés sont repliés, l’état se dit en clair et sans couleur', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-31T12:00:00Z') });
    try {
      const page = await coupons(refused, [
        { ...OLD, code: 'GONE', end: '2026-12-30' },
        { ...OLD, code: 'TODAY', end: '2026-12-31' },
        { ...OLD, code: 'TOMORROW', end: '2027-01-01' },
        { ...OLD, code: 'LONG', end: '2027-01-31' },
        { ...OLD, code: 'NEXT', start: '2027-01-02', end: '2027-01-31' },
      ]);
      const states = () => page.all('#c-list tr').map((r) => page.cells(r));
      expect(states()).toEqual([
        ['TODAY', '01/12/2026 au 31/12/2026', 'jusqu’à ce soir'],
        ['TOMORROW', '01/12/2026 au 01/01/2027', 'jusqu’à demain'],
        ['LONG', '01/12/2026 au 31/01/2027', 'encore 31 jours'],
        ['NEXT', '02/01/2027 au 31/01/2027', 'dans 2 jours'],
      ]);
      expect(page.all('#c-list .badge')).toEqual([]);
      expect(page.el('c-start').value).toBe('2026-12-31');
      expect(page.el('c-old').textContent).toBe('Voir le code expiré');
      page.el('c-old').click();
      expect(states().at(-1)).toEqual(['GONE', '01/12/2026 au 30/12/2026', 'expiré']);
      expect(page.el('c-old').textContent).toBe('Masquer le code expiré');
    } finally {
      vi.useRealTimers();
    }
  });

  it('une seule récompense part sans « ＋ Récompense » ; un nom non choisi est refusé', async () => {
    const page = await coupons(() => ({ ok: true, log: ['fait'], etag: 'e2' }));
    page.el('c-code').value = 'one';
    page.el('c-end').value = '2099-01-01';
    await page.search('gold');
    page.el('c-add').click();
    await page.settle();
    expect(page.sent).toEqual([]);
    (page.el('c-results').children[0] as unknown as HTMLElement).click();
    page.el('c-qty').value = '30';
    page.el('c-add').click();
    await page.settle();
    expect(page.sent[0].list[0]).toMatchObject({ code: 'ONE', description: { g: '30' } });
  });
});

describe('hold — toute section qui enregistre se fige pendant l’envoi', () => {
  const saving = readdirSync(resolve(UI, 'tabs'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => [f, readFileSync(resolve(UI, 'tabs', f), 'utf8')] as const)
    .filter(([, code]) => /-save'\)\.classList\.add\('busy'\)/.test(code));

  // Les builds partent par la barre de la fiche du héros : pas de barre à eux.
  it('dix onglets enregistrent par une barre', () => expect(saving).toHaveLength(10));
  it.each(saving)('%s', (_file, code) => {
    const sent = code.slice(code.search(/-save'\)\.classList\.add\('busy'\)/));
    expect(sent).toMatch(/const release = hold\('[a-z]+'\);[^]*finally \{[^}]*release\(\);/);
  });

  it('la recherche au clavier : ↓ parcourt, Échap ferme, Entrée prend le premier ou le choisi', async () => {
    const page = await coupons(() => ({ ok: true, log: ['fait'], etag: 'e2' }));
    const press = (key: string) => {
      const e = new page.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      page.el('c-reward').dispatchEvent(e as unknown as Event);
      return e.defaultPrevented;
    };
    const on = () => page.el('c-results').querySelector('.on')?.textContent;
    // Liste fermée : la touche garde son sens.
    expect(press('Enter')).toBe(false);

    await page.search('gold');
    expect(press('Enter')).toBe(true);
    expect(page.el('c-reward').value).toBe('Gold');
    expect(page.el('c-results').hidden).toBe(true);

    await page.search('gold');
    press('ArrowDown');
    press('ArrowDown');
    expect(on()).toBe('Gold Chest');
    expect(page.el('c-reward').getAttribute('aria-activedescendant')).toBe('picker-on');
    press('ArrowDown');
    expect(on()).toBe('Gold');
    press('ArrowUp');
    press('Enter');
    expect(page.el('c-reward').value).toBe('Gold Chest');

    await page.search('gold');
    press('Escape');
    expect(page.el('c-results').hidden).toBe(true);
  });

  it('l’issue d’un geste est dite aux lecteurs d’écran, l’échec comme tel', async () => {
    const page = await coupons(refused);
    await page.add('new');
    expect(page.el('journal-say').getAttribute('role')).toBe('status');
    expect(page.el('journal-say').textContent).toBe('Échec : NEW : fin avant début.');
  });
});
