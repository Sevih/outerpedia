// Écran « Vitesse du site » : les mesures des visiteurs, lues chez Cloudflare.
import { $, esc, getJson, log, sections } from '../lib.js';
import { format, slowest, tone } from '../web-vitals.mjs';

const METRICS = ['lcp', 'inp', 'cls'];
const LABELS = { lcp: 'Affichage (LCP)', inp: 'Réaction (INP)', cls: 'Stabilité (CLS)' };
const WORDS = { ok: ' bon', warn: ' moyen', ko: ' lent', off: '' };
const DEVICES = { desktop: 'Ordinateur', mobile: 'Téléphone', tablet: 'Tablette' };
const SITE = 'outerpedia.com';
/** Au-delà, les pages sont rapides ou peu vues. */
const SHOWN = 50;

let view = null; // la dernière lecture
let reads = 0; // une réponse en retard ne remplace pas la suivante
let sort = 'lcp'; // la mesure qui range les pages, la plus mauvaise d'abord
let ready = false; // les trois variables de Cloudflare sont là

const badge = (metric, value) => {
  const t = tone(metric, value);
  const word = metric === 'cls' && t === 'ko' ? ' instable' : WORDS[t];
  return `<span class="badge ${t}">${format(metric, value)}${word}</span>`;
};
const count = (n) => n.toLocaleString('fr-FR');
const deviceLabel = (key) => DEVICES[key.toLowerCase()] ?? key;
const line = (label, r, cls = '') =>
  `<tr><td class="${cls}">${label}</td>${METRICS.map((m) => `<td>${badge(m, r[m])}</td>`).join('')}<td class="wv-n">${count(r.views)}</td></tr>`;

/**
 * Les choix d'un filtre. Une lecture filtrée ne rend que la valeur choisie :
 * les choix déjà vus restent, sinon on ne pourrait plus en changer.
 */
const seen = { 'wv-device': new Map(), 'wv-host': new Map() };
function options(id, all, rows) {
  for (const [value, label] of rows) seen[id].set(value, label);
  const now = $(id).value;
  $(id).innerHTML = [['', all], ...seen[id]]
    .map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`)
    .join('');
  $(id).value = now;
}

function renderTotals() {
  const group = (title, rows) =>
    rows.length
      ? `<tr class="wv-group"><td colspan="5">${title}, ${view.days} jours</td></tr>${rows.join('')}`
      : '';
  $('wv-totals').innerHTML =
    group(
      'Par appareil',
      view.devices.map((r) => line(esc(deviceLabel(r.key)), r)),
    ) +
    group(
      'Par langue',
      view.hosts.map((r) => line(esc(r.label), r)),
    );
}

function renderPages() {
  $('wv-head').innerHTML = `<th>Page</th>${METRICS.map(
    (m) =>
      `<th${m === sort ? ' aria-sort="descending"' : ''}><button type="button" data-sort="${m}" title="Les plus mauvaises d’abord">${LABELS[m]}</button></th>`,
  ).join('')}<th class="wv-n">Vues</th>`;
  const min = Number($('wv-min').value) || 0;
  const host = view.host || SITE;
  $('wv-pages').innerHTML =
    line('Tout le site, 7 jours', view.week) +
    line('Tout le site, 30 jours', view.month) +
    (slowest(view.pages, sort, min, SHOWN)
      .map((p) =>
        line(
          `<a href="${esc(`https://${host}${p.key}`)}" target="_blank" rel="noreferrer">${esc(p.key)}</a>`,
          p,
          'wv-page',
        ),
      )
      .join('') ||
      `<tr><td colspan="5" class="dim">Aucune page mesurée vue au moins ${min} fois.</td></tr>`);
}
$('wv-head').onclick = (e) => {
  const to = e.target.closest('[data-sort]')?.dataset.sort;
  if (!to) return;
  sort = to;
  renderPages();
  $('wv-head').querySelector(`[data-sort="${to}"]`).focus();
};

async function read() {
  const mine = ++reads;
  const btn = $('wv-read');
  const asked = {
    days: $('wv-days').value,
    device: $('wv-device').value,
    host: $('wv-host').value,
  };
  btn.disabled = true;
  btn.classList.add('busy');
  if (!view) $('wv-note').textContent = 'Lecture chez Cloudflare…';
  try {
    const got = await getJson(`/api/web-vitals?${new URLSearchParams(asked)}`);
    if (mine !== reads) return;
    view = { ...got, host: asked.host };
    options(
      'wv-device',
      'Tous les appareils',
      view.devices.map((r) => [r.key, deviceLabel(r.key)]),
    );
    options(
      'wv-host',
      'Toutes les langues',
      view.hosts.map((r) => [r.key, r.label]),
    );
    renderTotals();
    renderPages();
    $('wv-out').hidden = false;
    $('wv-note').textContent = view.botsExcluded
      ? ''
      : 'Robots compris : Cloudflare a refusé de les exclure.';
  } catch (e) {
    if (mine === reads) $('wv-note').textContent = e.message;
  } finally {
    if (mine === reads) {
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  }
}

$('wv-read').onclick = read;
for (const id of ['wv-days', 'wv-device', 'wv-host']) $(id).onchange = () => ready && read();
$('wv-min').oninput = () => view && renderPages();

/** Les chiffres se lisent à la première venue à l'écran, jamais au démarrage. */
const first = () => ready && !reads && !$('tab-web-vitals').hidden && read();

sections.register('web-vitals', {
  async init() {
    options('wv-device', 'Tous les appareils', []);
    options('wv-host', 'Toutes les langues', []);
    try {
      const { missing } = await getJson('/api/web-vitals/state');
      ready = !missing.length;
      $('wv-read').disabled = !ready;
      $('wv-note').textContent = ready ? '' : `Absent de .env.local : ${missing.join(', ')}.`;
      first();
    } catch (e) {
      log([e.message], false);
    }
  },
  open: first,
});
