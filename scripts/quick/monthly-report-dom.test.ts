/** L'onglet « Rapport mensuel » sur le vrai markup ; `fetch` et le presse-papiers sont factices. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MailEntry } from './ui/monthly-report.mjs';
import { assemblePage } from './ui-serve';

const UI = resolve(import.meta.dirname, 'ui');
const opened: Window[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const w of opened.splice(0)) await w.happyDOM.close();
});

const entry = (id: string, date: string, over: Partial<MailEntry> = {}): MailEntry => ({
  id,
  date,
  type: 'guide',
  section: 'guides',
  keep: true,
  text: `Guide ${id}`,
  url: `https://outerpedia.com/guides/${id}`,
  ...over,
});
const STATE = {
  today: '2027-01-20',
  sent: { date: '2026-12-20', ids: ['gone'] } as { date: string; ids: string[] } | null,
  subject: '',
  cloudflare: { missing: [] as string[] },
  entries: [
    entry('new', '2027-01-10'),
    entry('news', '2027-01-05', { section: 'news', type: 'news', keep: false }),
    entry('gone', '2026-12-20'),
    entry('old', '2026-12-01'),
  ],
};

async function page(
  state: typeof STATE = STATE,
  traffic: unknown = null,
  printing: () => Promise<void> = async () => {},
) {
  vi.resetModules();
  const window = new Window({ url: 'http://localhost:4747/#monthly-report' });
  opened.push(window);
  const { document } = window;
  const html = assemblePage(readFileSync(resolve(UI, 'index.html'), 'utf8'), (name) => {
    const file = resolve(UI, 'tabs', `${name}.html`);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  });
  document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(html)?.[1] ?? '').replace(
    /<script[\s\S]*?<\/script>/g,
    '',
  );
  const posts: { path: string; body: unknown }[] = [];
  const gets: string[] = [];
  const answer = (data: unknown, status = 200) => ({
    ok: status === 200,
    status,
    json: async () => data,
    body: new Response(JSON.stringify(data)).body,
  });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('location', window.location);
  vi.stubGlobal('history', window.history);
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: { body: string }) => {
      if (init) posts.push({ path, body: JSON.parse(init.body) });
      else gets.push(path);
      if (path === '/api/monthly-report/traffic')
        return traffic ? answer(traffic) : answer({ error: 'Cloudflare refuse' }, 502);
      if (path === '/api/monthly-report/state') return answer(state);
      if (path === '/api/monthly-report/sent')
        return answer({ ok: true, log: ['fait'], sent: { date: '2027-01-20', ids: ['new'] } });
      if (path === '/api/monthly-report/pdf') {
        await printing();
        return answer({ ok: true, log: ['écrit'], month: '2027-01' });
      }
      return answer({});
    }),
  );
  const lib = (await import(/* @vite-ignore */ resolve(UI, 'lib.js'))) as {
    sections: { start: () => void };
  };
  await import(/* @vite-ignore */ resolve(UI, 'tabs', 'monthly-report.js'));
  lib.sections.start();
  const settle = () => new Promise((done) => setTimeout(done, 5));
  await settle();
  const el = (id: string) => document.getElementById(id) as unknown as HTMLInputElement;
  const fire = (target: HTMLElement, type: string) =>
    target.dispatchEvent(new window.Event(type, { bubbles: true }) as unknown as Event);
  const type = (target: HTMLInputElement, value: string, event = 'input') => {
    target.value = value;
    fire(target, event);
  };
  const row = (id: string) => {
    const li = document.querySelector(`#mr-list li[data-id="${id}"]`);
    const [check, text] = [...(li?.querySelectorAll('input') ?? [])];
    return { check, text } as unknown as { check: HTMLInputElement; text: HTMLInputElement };
  };
  // Le téléchargement : compté, jamais suivi.
  const downloads: (string | null)[] = [];
  const link = el('mr-pdf-link');
  link.addEventListener('click', (e) => {
    e.preventDefault();
    downloads.push(link.getAttribute('href'));
  });
  const ids = () =>
    [...document.querySelectorAll('#mr-list li')].map((li) => li.getAttribute('data-id'));
  return { el, type, fire, row, ids, posts, gets, downloads, writeText, settle };
}

describe('Rapport mensuel — la page', () => {
  it('ouvre sur la période depuis le dernier envoi, news et entrée déjà partie décochées', async () => {
    const p = await page();
    expect([p.el('mr-from').value, p.el('mr-to').value]).toEqual(['2026-12-20', '2027-01-20']);
    expect(p.ids()).toEqual(['new', 'news', 'gone']);
    expect(['new', 'news', 'gone'].map((id) => p.row(id).check.checked)).toEqual([
      true,
      false,
      false,
    ]);
    expect(p.el('mr-count').textContent).toBe('1 gardée sur 3');
    expect(p.el('mr-subject').value).toBe('Outerpedia: monthly update (January 2027)');
    expect(p.el('mr-body').value).toContain(
      'New guides\n- Guide new: https://outerpedia.com/guides/new\n\nThanks!',
    );
  });

  it('aucun envoi connu : la période est à choisir, rien n’est repris d’ici là', async () => {
    const p = await page({ ...STATE, sent: null, subject: 'My start' });
    expect(p.el('mr-from').value).toBe('');
    expect(p.ids()).toEqual([]);
    expect(p.el('mr-empty').textContent).toContain('choisis le début');
    expect(p.el('mr-subject').value).toBe('My start (January 2027)');
    p.type(p.el('mr-from'), '2027-01-01', 'change');
    expect(p.ids()).toEqual(['new', 'news']);
  });

  it('la période, une case, un texte et le trafic refont le mail', async () => {
    const p = await page();
    p.type(p.el('mr-from'), '2026-12-01', 'change');
    expect(p.ids()).toEqual(['new', 'news', 'gone', 'old']);
    p.row('news').check.checked = true;
    p.fire(p.row('news').check, 'change');
    p.type(p.row('old').text, 'My text');
    p.type(p.el('mr-visits'), '42.5k');
    p.type(p.el('mr-views'), 'beaucoup');
    const mail = p.el('mr-body').value;
    expect(mail).toContain('- My text: https://outerpedia.com/guides/old');
    expect(mail).toContain('News\n- Guide news');
    expect(mail).toContain('excluded)\n- 42,500 visits\n');
    expect(p.el('mr-traffic-note').textContent).toContain('Pages vues');
  });

  it('un mail retouché n’est plus réécrit, jusqu’à « Refaire »', async () => {
    const p = await page();
    p.type(p.el('mr-body'), 'à moi');
    p.type(p.row('new').text, 'Other');
    expect(p.el('mr-body').value).toBe('à moi');
    expect(p.el('mr-edited').hidden).toBe(false);
    expect(p.el('mr-exotic').textContent).toContain('à');
    p.el('mr-redo').click();
    expect(p.el('mr-body').value).toContain('- Other: ');
    expect(p.el('mr-edited').hidden).toBe(true);
  });

  it('un mot interdit éteint la copie ; sinon elle copie le texte et l’objet', async () => {
    const p = await page();
    p.type(p.el('mr-body'), 'Try Gear Solver');
    expect(p.el('mr-copy').disabled).toBe(true);
    expect(p.el('mr-forbidden').textContent).toContain('gear solver');
    p.el('mr-redo').click();
    expect(p.el('mr-copy').disabled).toBe(false);
    p.el('mr-copy').click();
    p.el('mr-copy-subject').click();
    expect(p.writeText.mock.calls).toEqual([[p.el('mr-body').value], [p.el('mr-subject').value]]);
    // Un tiret long tapé à la main part en ASCII.
    p.type(p.el('mr-body'), 'A \u2014 B');
    p.el('mr-copy').click();
    expect(p.writeText).toHaveBeenLastCalledWith('A - B');
  });

  it('« Lire chez Cloudflare » remplit les champs, qui restent modifiables ; robots compris, le mail le tait', async () => {
    const p = await page(STATE, {
      visits: 42500,
      views: 251000,
      pages: [{ name: 'Home' }, { name: 'Tier List' }],
      vitals: { lcp: 1900 },
      botsExcluded: false,
      previous: { visits: null, views: null },
      from: '2026-12-21',
      to: '2027-01-19',
    });
    expect(p.gets).not.toContain('/api/monthly-report/traffic');
    p.el('mr-read').click();
    await p.settle();
    expect(p.el('mr-visits').value).toBe('42,500');
    expect(p.el('mr-top').value).toBe('Home, Tier List');
    expect(p.el('mr-body').value).toContain(
      'Site traffic (last 30 days)\n- 42,500 visits and 251,000 page views',
    );
    expect(p.el('mr-read-note').textContent).toContain(
      'du 2026-12-21 au 2027-01-19, robots COMPRIS',
    );
    // Période d'avant illisible : la case cochée n'y peut rien, la page le dit.
    expect(p.el('mr-read-note').textContent).toContain('sans évolution');
    p.type(p.el('mr-visits'), '5');
    expect(p.el('mr-body').value).toContain('- 5 visits and');
  });

  it('le PDF : un clic l’imprime et le télécharge, après une lecture seulement ; un changement le périme', async () => {
    const p = await page(STATE, {
      visits: 1,
      views: 2,
      pages: [],
      vitals: { lcp: null },
      botsExcluded: true,
      previous: { visits: 1, views: 2 },
      from: '2026-12-21',
      to: '2027-01-19',
    });
    expect([p.el('mr-pdf').disabled, p.el('mr-mail').disabled]).toEqual([true, true]);
    p.el('mr-read').click();
    await p.settle();
    expect(p.el('mr-read-note').textContent).not.toContain('sans évolution');
    expect(p.el('mr-pdf').disabled).toBe(false);
    p.el('mr-pdf').click();
    await p.settle();
    expect(p.posts).toEqual([
      {
        path: '/api/monthly-report/pdf',
        body: {
          to: '2027-01-20',
          entries: [
            { section: 'guides', text: 'Guide new', url: 'https://outerpedia.com/guides/new' },
          ],
          change: true,
        },
      },
    ]);
    expect(p.downloads).toEqual(['/api/monthly-report/pdf?month=2027-01']);
    // Le mail s'ouvre une fois le PDF fait ; une retouche du texte ne le périme pas.
    p.type(p.el('mr-body'), 'Hi');
    expect(p.el('mr-mail').disabled).toBe(false);
    p.el('mr-mail').click();
    await p.settle();
    expect(p.posts[1]).toEqual({
      path: '/api/monthly-report/mail',
      body: {
        to: '2027-01-20',
        subject: 'Outerpedia: monthly update (January 2027)',
        body: 'Hi',
      },
    });
    p.type(p.el('mr-body'), 'templets');
    expect(p.el('mr-mail').disabled).toBe(true);
    p.el('mr-redo').click();
    p.type(p.row('new').text, 'Other');
    expect(p.el('mr-mail').disabled).toBe(true);
  });

  it('une entrée changée pendant l’impression : ce PDF ne part pas, et un seul à la fois (R-178)', async () => {
    let finish = () => {};
    const p = await page(
      STATE,
      {
        visits: 1,
        views: 2,
        pages: [],
        vitals: { lcp: null },
        botsExcluded: true,
        previous: { visits: 1, views: 2 },
        from: '2026-12-21',
        to: '2027-01-19',
      },
      () => new Promise<void>((done) => (finish = done)),
    );
    p.el('mr-read').click();
    await p.settle();
    p.el('mr-pdf').click();
    await p.settle();
    p.row('new').check.checked = false;
    p.fire(p.row('new').check, 'change');
    expect(p.el('mr-pdf').disabled).toBe(true);
    p.el('mr-pdf').click();
    finish();
    await p.settle();
    expect(p.posts).toHaveLength(1);
    expect([p.downloads.length, p.el('mr-mail').disabled]).toEqual([0, true]);
    expect(p.el('mr-pdf-note').textContent).toContain('PDF non téléchargé');

    // Refait, il vaut pour l'écran ; le refaire encore éteint le mail le temps de l'impression.
    p.el('mr-pdf').click();
    await p.settle();
    finish();
    await p.settle();
    expect([p.downloads.length, p.el('mr-mail').disabled]).toEqual([1, false]);
    p.el('mr-pdf').click();
    await p.settle();
    expect([p.downloads.length, p.el('mr-mail').disabled]).toEqual([1, true]);
    finish();
    await p.settle();
    expect([p.posts.length, p.downloads.length]).toEqual([3, 2]);

    // L'évolution décochée : le PDF fait ne vaut plus, le suivant part sans elle.
    p.el('mr-change').checked = false;
    p.fire(p.el('mr-change'), 'change');
    expect(p.el('mr-mail').disabled).toBe(true);
    p.el('mr-pdf').click();
    await p.settle();
    finish();
    await p.settle();
    expect(p.posts[3].body).toMatchObject({ change: false });
  });

  it('une lecture refusée le dit et laisse la saisie ; sans jeton, le bouton est éteint', async () => {
    const p = await page();
    p.type(p.el('mr-visits'), '12');
    p.el('mr-read').click();
    await p.settle();
    expect(p.el('mr-read-note').textContent).toContain('Cloudflare refuse');
    expect(p.el('mr-visits').value).toBe('12');
    expect(p.el('mr-read').disabled).toBe(false);

    const off = await page({ ...STATE, cloudflare: { missing: ['CLOUDFLARE_SITE_TAG'] } });
    expect(off.el('mr-read').disabled).toBe(true);
    expect(off.el('mr-read-note').textContent).toContain('CLOUDFLARE_SITE_TAG');
  });

  it('« Marquer comme envoyé » compte avec une entrée les guides qu’elle annonce', async () => {
    const p = await page({
      ...STATE,
      entries: [
        entry('new', '2027-01-10', { covers: ['chaos-rift/deckard'] }),
        entry('stamp', '2027-01-12', { section: 'updated-guides', guide: 'chaos-rift/deckard' }),
        entry('other', '2027-01-12', { section: 'updated-guides', guide: 'general-guides/stats' }),
      ],
    });
    expect(p.ids()).toEqual(['other', 'new']);
    expect(p.el('mr-body').value).toContain('\n\nUpdated guides\n- Guide other: ');
    p.el('mr-sent').click();
    await p.settle();
    expect(p.posts[0].body).toEqual({ to: '2027-01-20', ids: ['other', 'new', 'stamp'] });
  });

  it('« Marquer comme envoyé » poste les entrées gardées et repart sur la période suivante', async () => {
    const p = await page();
    p.type(p.el('mr-visits'), '12');
    p.el('mr-sent').click();
    await p.settle();
    expect(p.posts).toEqual([
      { path: '/api/monthly-report/sent', body: { to: '2027-01-20', ids: ['new'] } },
    ]);
    expect(p.el('mr-last').textContent).toBe('Dernier envoi : jusqu’au 2027-01-20');
    expect(p.el('mr-from').value).toBe('2027-01-20');
    expect(p.ids()).toEqual([]);
    expect(p.el('mr-visits').value).toBe('');
  });
});
