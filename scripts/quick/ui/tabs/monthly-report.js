// Onglet « Rapport mensuel » : les nouveautés du site et son trafic, en un mail à copier.
import { $, esc, getJson, log, post, sections } from '../lib.js';
import {
  MAIL_SECTIONS,
  composeMail,
  mailIssues,
  mailSubject,
  parseCount,
  periodEntries,
  plainText,
  trafficFields,
} from '../monthly-report.mjs';

let data = null; // `/api/monthly-report/state`, tel que lu
// Ce qui a été changé à la main, par id d'entrée : survit à une relecture de l'état et
// à un changement de période.
const kept = new Map();
const texts = new Map();
let periodTouched = false;
// Le mail retouché à la main n'est plus réécrit : « Refaire » le rend aux entrées.
let edited = false;
let subjectTouched = false;
// Le PDF reprend les chiffres LUS, pas les champs : sans lecture, pas de PDF.
let reportRead = false;
let printing = false;
// Un PDF a été imprimé, et vaut encore pour ce qui est à l'écran.
let pdfReady = false;
// Augmenté à chaque changement de l'écran : un PDF imprimé avant l'un d'eux ne vaut plus (R-178).
let screen = 0;

const TRAFFIC = { visits: 'mr-visits', views: 'mr-views', top: 'mr-top', lcp: 'mr-lcp' };
const sectionTitle = (id) => MAIL_SECTIONS.find((s) => s.id === id)?.title ?? id;

/** Les entrées de la période, avec ce qui en a été changé. */
const rows = () =>
  periodEntries(data.entries, {
    from: $('mr-from').value,
    to: $('mr-to').value,
    sent: data.sent?.ids ?? [],
  }).map((e) => ({
    ...e,
    keep: kept.get(e.id) ?? e.keep,
    text: texts.get(e.id) ?? e.text,
  }));

function renderMail() {
  const list = rows();
  const chosen = list.filter((e) => e.keep);
  $('mr-count').textContent =
    `${chosen.length} gardée${chosen.length > 1 ? 's' : ''} sur ${list.length}`;
  const traffic = Object.fromEntries(Object.entries(TRAFFIC).map(([k, id]) => [k, $(id).value]));
  if (!edited)
    $('mr-body').value = composeMail(chosen, { ...traffic, bots: !$('mr-nobots').checked });
  if (!subjectTouched)
    $('mr-subject').value = mailSubject($('mr-to').value || data.today, data.subject);
  const unread = [
    ['Visites', traffic.visits],
    ['Pages vues', traffic.views],
  ].filter(([, v]) => v.trim() && parseCount(v) === null);
  $('mr-traffic-note').textContent = unread.length
    ? `Nombre illisible, omis du mail : ${unread.map(([label]) => label).join(', ')}.`
    : 'Un champ vide est omis du mail.';
  renderPdf();
  renderChecks();
}

/** Le PDF fait ne vaut plus pour ce qui est à l'écran. */
function renderPdf() {
  screen++;
  pdfReady = false;
  $('mr-pdf').disabled = !reportRead || printing;
  $('mr-pdf-note').textContent = reportRead
    ? 'Les chiffres lus et les entrées gardées : ce qui est retouché à la main dans les champs ou dans le mail n’y est pas.'
    : 'Lis d’abord les chiffres chez Cloudflare.';
}

/** Ce qui interdit la copie, ce qui n'est qu'un avis, et l'état « retouché ». */
function renderChecks() {
  const { forbidden, exotic } = mailIssues(`${$('mr-subject').value}\n${$('mr-body').value}`);
  $('mr-forbidden').hidden = !forbidden.length;
  $('mr-forbidden').textContent = `À retirer avant de copier : ${forbidden.join(', ')}.`;
  $('mr-exotic').textContent = exotic.length
    ? `Caractères qui peuvent arriver illisibles : ${exotic.join(' ')}`
    : '';
  $('mr-copy').disabled = $('mr-copy-subject').disabled = forbidden.length > 0;
  // Le PDF part avec : il doit être fait, et valoir encore pour ce qui est à l'écran.
  $('mr-mail').disabled = forbidden.length > 0 || !pdfReady;
  $('mr-edited').hidden = $('mr-redo').hidden = !edited;
}

function renderList() {
  const list = rows();
  $('mr-empty').hidden = list.length > 0;
  $('mr-empty').textContent = $('mr-from').value
    ? 'Aucune nouveauté sur cette période.'
    : 'Aucun envoi connu sur ce poste : choisis le début de la période.';
  $('mr-list').innerHTML = list
    .map(
      (e) => `<li data-id="${esc(e.id)}" class="${e.keep ? '' : 'off'}">
        <input type="checkbox" ${e.keep ? 'checked' : ''} aria-label="Garder ${esc(e.text)}" />
        <span class="mr-badges"><span class="badge">${esc(sectionTitle(e.section))}</span>${
          e.sent ? '<span class="badge off">déjà envoyée</span>' : ''
        }</span>
        <span class="mono">${esc(e.date)}</span>
        <input class="mr-text" value="${esc(e.text)}" aria-label="Texte de l’entrée" autocomplete="off" />
        ${e.url ? `<a class="mr-url" href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.url)}</a>` : '<span class="mr-url lbl">sans lien</span>'}
      </li>`,
    )
    .join('');
  for (const li of $('mr-list').querySelectorAll('li')) {
    const [check, text] = li.querySelectorAll('input');
    check.onchange = () => {
      kept.set(li.dataset.id, check.checked);
      li.classList.toggle('off', !check.checked);
      renderMail();
    };
    text.oninput = () => {
      texts.set(li.dataset.id, text.value);
      renderMail();
    };
  }
}

function render() {
  if (!periodTouched) {
    // Le dernier jour couvert est compris : une entrée publiée ce jour-là après
    // l'envoi compte pour le suivant ; celles qui y étaient sont « déjà envoyées ».
    $('mr-from').value = data.sent?.date ?? '';
    $('mr-to').value = data.today;
  }
  $('mr-last').textContent = data.sent ? `Dernier envoi : jusqu’au ${data.sent.date}` : '';
  const { missing } = data.cloudflare;
  $('mr-read').disabled = missing.length > 0;
  if (missing.length)
    $('mr-read-note').textContent =
      `Lecture chez Cloudflare éteinte, absent de .env.local : ${missing.join(', ')}. La saisie à la main marche.`;
  renderList();
  renderMail();
}

async function load() {
  try {
    data = await getJson('/api/monthly-report/state');
  } catch (e) {
    return log([e.message], false);
  }
  render();
}

for (const id of ['mr-from', 'mr-to'])
  $(id).onchange = () => {
    periodTouched = true;
    if (data) {
      renderList();
      renderMail();
    }
  };
for (const id of Object.values(TRAFFIC)) $(id).oninput = () => data && renderMail();
$('mr-nobots').onchange = () => data && renderMail();
// Dans le PDF seulement : le mail ne compare pas.
$('mr-change').onchange = () => {
  renderPdf();
  renderChecks();
};

/** Les chiffres de Cloudflare, sur demande ; ils remplissent les champs, qui restent à retoucher. */
$('mr-read').onclick = async () => {
  const btn = $('mr-read');
  btn.disabled = true;
  btn.classList.add('busy');
  try {
    const read = await getJson('/api/monthly-report/traffic');
    reportRead = true;
    for (const [k, v] of Object.entries(trafficFields(read))) $(TRAFFIC[k]).value = v;
    $('mr-nobots').checked = read.botsExcluded;
    $('mr-read-note').textContent =
      `Lu chez Cloudflare : du ${read.from} au ${read.to}, ` +
      (read.botsExcluded
        ? 'robots exclus'
        : 'robots COMPRIS (l’API a refusé de les exclure : le mail ne dit plus « bots excluded »)') +
      '. Des estimations, Cloudflare échantillonne.' +
      (read.previous.visits === null && read.previous.views === null
        ? ' Les 30 jours d’avant n’ont pas pu être lus : le PDF sortira sans évolution.'
        : '');
    renderMail();
  } catch (e) {
    $('mr-read-note').textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.classList.remove('busy');
  }
};
/** Imprime le PDF puis le télécharge, d'un seul clic ; le mail l'a alors en pièce jointe. */
$('mr-pdf').onclick = async () => {
  if (!data) return;
  const to = $('mr-to').value || data.today;
  const entries = rows()
    .filter((e) => e.keep)
    .map(({ section, text, url }) => ({ section, text, url }));
  printing = true;
  renderPdf();
  renderChecks();
  const asked = screen;
  $('mr-pdf').classList.add('busy');
  const out = await post('/api/monthly-report/pdf', {
    to,
    entries,
    change: $('mr-change').checked,
  });
  printing = false;
  $('mr-pdf').classList.remove('busy');
  $('mr-pdf').disabled = !reportRead;
  if (!out.ok) return;
  if (asked !== screen) {
    $('mr-pdf-note').textContent =
      'Le contenu a changé pendant l’impression : PDF non téléchargé, reclique.';
    return;
  }
  $('mr-pdf-link').href = `/api/monthly-report/pdf?month=${out.month}`;
  $('mr-pdf-link').click();
  pdfReady = true;
  renderChecks();
};
$('mr-mail').onclick = async () => {
  if (!data) return;
  $('mr-mail').disabled = true;
  await post('/api/monthly-report/mail', {
    to: $('mr-to').value || data.today,
    subject: $('mr-subject').value,
    body: $('mr-body').value,
  });
  renderChecks();
};
$('mr-subject').oninput = () => {
  subjectTouched = true;
  renderChecks();
};
$('mr-body').oninput = () => {
  edited = true;
  renderChecks();
};
$('mr-redo').onclick = () => {
  edited = false;
  renderMail();
};

/** Copie un champ ; le bouton dit deux secondes ce qu'il en a été. */
function copyWire(button, field) {
  const label = $(button).textContent;
  let timer;
  $(button).onclick = async () => {
    let said = 'copié';
    try {
      await navigator.clipboard.writeText(plainText($(field).value));
    } catch {
      said = 'impossible';
    }
    $(button).textContent = said;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const btn = globalThis.document?.getElementById(button);
      if (btn) btn.textContent = label;
    }, 2000);
  };
}
copyWire('mr-copy', 'mr-body');
copyWire('mr-copy-subject', 'mr-subject');

$('mr-sent').onclick = async () => {
  if (!data) return;
  const to = $('mr-to').value || data.today;
  const chosen = rows().filter((e) => e.keep);
  const ids = chosen.flatMap((e) => [e.id, ...e.absorbed]);
  if (
    !confirm(
      `Marquer comme envoyé jusqu’au ${to}, avec ${chosen.length} entrée(s) ? Le prochain mail repartira de ce jour.`,
    )
  )
    return;
  $('mr-sent').disabled = true;
  const out = await post('/api/monthly-report/sent', { to, ids });
  $('mr-sent').disabled = false;
  if (!out.ok) return;
  // Ce mail est parti : la page repart sur le suivant, sans rien garder de lui.
  data.sent = out.sent;
  kept.clear();
  texts.clear();
  periodTouched = edited = subjectTouched = reportRead = false;
  for (const id of Object.values(TRAFFIC)) $(id).value = '';
  $('mr-nobots').checked = $('mr-change').checked = true;
  $('mr-read-note').textContent = '';
  render();
};

sections.register('monthly-report', {
  // Relu à chaque venue : une entrée du journal vient peut-être d'être posée.
  open: load,
  dirty: () => edited || texts.size > 0,
});
