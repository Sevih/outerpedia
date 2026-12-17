// Onglet « Web Vitals » : les mesures des visiteurs, lues chez Cloudflare.
import { $, esc, getJson, log, sections } from '../lib.js';
import { format, slowest, tone } from '../web-vitals.mjs';

const METRICS = ['lcp', 'inp', 'cls'];
const DEVICES = { desktop: 'Ordinateur', mobile: 'Mobile', tablet: 'Tablette' };
const SITE = 'outerpedia.com';

let view = null; // la dernière lecture
let reads = 0; // une réponse en retard ne remplace pas la suivante

const badge = (metric, value) =>
  `<span class="badge ${tone(metric, value)}">${format(metric, value)}</span>`;
const count = (n) => n.toLocaleString('fr-FR');
const deviceLabel = (key) => DEVICES[key.toLowerCase()] ?? key;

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
  const line = (label, r) =>
    `<tr><td>${esc(label)}</td>${METRICS.map((m) => `<td>${badge(m, r[m])}</td>`).join('')}<td class="wv-n">${count(r.views)}</td></tr>`;
  const group = (title, rows) =>
    rows.length
      ? `<tr class="wv-group"><td colspan="5">${title}, ${view.days} jours</td></tr>${rows.join('')}`
      : '';
  $('wv-totals').innerHTML =
    line('7 jours', view.week) +
    line('30 jours', view.month) +
    group(
      'Par appareil',
      view.devices.map((r) => line(deviceLabel(r.key), r)),
    ) +
    group(
      'Par langue',
      view.hosts.map((r) => line(r.label, r)),
    );
}

function renderPages() {
  const min = Number($('wv-min').value) || 0;
  const host = view.host || SITE;
  for (const metric of ['lcp', 'inp']) {
    const rows = slowest(view.pages, metric, min);
    $(`wv-${metric}`).innerHTML =
      rows
        .map(
          (p) => `<tr>
            <td>${badge(metric, p[metric])}</td>
            <td class="wv-page"><a href="${esc(`https://${host}${p.key}`)}" target="_blank" rel="noreferrer">${esc(p.key)}</a></td>
            <td class="wv-n">${count(p.views)} vues</td>
          </tr>`,
        )
        .join('') || `<tr><td class="dim">Aucune page mesurée vue au moins ${min} fois.</td></tr>`;
  }
}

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
  try {
    const got = await getJson(`/api/web-vitals?${new URLSearchParams(asked)}`);
    if (mine !== reads) return;
    view = { ...got, host: asked.host };
    options(
      'wv-device',
      'Tous',
      view.devices.map((r) => [r.key, deviceLabel(r.key)]),
    );
    options(
      'wv-host',
      'Toutes',
      view.hosts.map((r) => [r.key, r.label]),
    );
    renderTotals();
    renderPages();
    $('wv-out').hidden = false;
    $('wv-note').textContent =
      (view.botsExcluded ? 'Robots exclus.' : 'Robots COMPRIS : l’API a refusé de les exclure.') +
      ' Cloudflare échantillonne : les vues sont des estimations.';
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
// Après une première lecture, changer un filtre relit ; avant, rien ne part.
for (const id of ['wv-days', 'wv-device', 'wv-host']) $(id).onchange = () => view && read();
$('wv-min').oninput = () => view && renderPages();

sections.register('web-vitals', {
  async init() {
    options('wv-device', 'Tous', []);
    options('wv-host', 'Toutes', []);
    try {
      const { missing } = await getJson('/api/web-vitals/state');
      $('wv-read').disabled = missing.length > 0;
      $('wv-note').textContent = missing.length
        ? `Absent de .env.local : ${missing.join(', ')}.`
        : 'Une lecture chez Cloudflare par clic, puis à chaque changement de filtre.';
    } catch (e) {
      log([e.message], false);
    }
  },
});
