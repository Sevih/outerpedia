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
let reads = 0;
// Le dernier PDF imprimé : son mois et ce qu'il contient. Il ne vaut que si l'écran demande
// encore la même chose (R-178) ; sinon `freshPdf` le refait avant de s'en servir.
let pdf = null;
// Pourquoi la dernière impression a échoué ; vide sinon.
let pdfError = '';
let printing = null;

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

/** Ce que le PDF de cet écran doit contenir. */
const pdfContent = () => ({
  to: $('mr-to').value || data.today,
  entries: rows()
    .filter((e) => e.keep)
    .map(({ section, text, url }) => ({ section, text, url })),
  change: $('mr-change').checked,
});
// `reads` : les chiffres relus en font un autre PDF.
const pdfKey = (content) => JSON.stringify([reads, content]);
const pdfFresh = () => reportRead && pdf?.key === pdfKey(pdfContent());

/**
 * Le mois d'un PDF conforme à l'écran, imprimé s'il le faut ; vide s'il n'a pas pu l'être.
 * Une seule impression à la fois, refaite si l'écran change pendant qu'elle tourne.
 */
async function freshPdf() {
  if (pdfFresh()) return pdf.month;
  printing ??= (async () => {
    try {
      while (reportRead && !pdfFresh()) {
        const content = pdfContent();
        const key = pdfKey(content);
        // Le fichier du mois va être remplacé : même si la réponse se perd, l'ancien ne vaut plus (R-182).
        pdf = null;
        pdfError = '';
        const out = await post('/api/monthly-report/pdf', content);
        if (!out.ok) {
          pdfError = out.log?.at(-1) || 'voir le journal';
          return '';
        }
        pdf = { key, month: out.month };
      }
      return reportRead ? pdf.month : '';
    } finally {
      printing = null;
      renderPdf();
      renderChecks();
    }
  })();
  renderPdf();
  renderChecks();
  return printing;
}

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

/** Où en est le PDF. */
function renderPdf() {
  $('mr-pdf').disabled = !reportRead || printing !== null;
  $('mr-pdf').classList.toggle('busy', printing !== null);
  $('mr-pdf-note').textContent = !reportRead
    ? 'Lis d’abord les chiffres chez Cloudflare : le PDF se fait avec.'
    : printing
      ? 'Impression du PDF…'
      : pdfFresh()
        ? 'PDF prêt : les chiffres lus et les entrées gardées. Ce qui est retouché à la main dans les champs ou dans le mail n’y est pas.'
        : pdfError
          ? `Le PDF n’a pas pu être fait (${pdfError}). Le clic réessaie.`
          : 'PDF pas à jour : il sera refait au clic.';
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
  // Le PDF part avec : il faut des chiffres lus.
  $('mr-mail').disabled = forbidden.length > 0 || !reportRead || printing !== null;
  $('mr-edited').hidden = $('mr-redo').hidden = !edited;
}

function renderList() {
  const list = rows();
  $('mr-empty').hidden = list.length > 0;
  $('mr-empty').textContent = $('mr-from').value
    ? 'Aucune nouveauté sur cette période.'
    : 'Choisis le début de la période, en haut.';
  $('mr-last').textContent = data.sent
    ? `Dernier envoi : jusqu’au ${data.sent.date}`
    : `Aucun envoi connu sur ce poste${$('mr-from').value ? '' : ' : choisis le début de la période'}.`;
  $('mr-list').innerHTML = list
    .map(
      (e) => `<li data-id="${esc(e.id)}" class="${e.keep ? '' : 'off'}">
        <input type="checkbox" ${e.keep ? 'checked' : ''} aria-label="Garder ${esc(e.text)}" />
        <span class="badge">${esc(sectionTitle(e.section))}</span>
        <span class="mono">${esc(e.date)}</span>
        <input class="mr-text" value="${esc(e.text)}" title="${esc(e.text)}" aria-label="Texte de l’entrée" autocomplete="off" />
        <span class="mr-end">${e.sent ? '<span class="badge off">déjà envoyée</span>' : ''}${e.url ? `<a class="mr-url" href="${esc(e.url)}" title="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.url.replace(/^https:\/\/[^/]+/, ''))}</a>` : '<span class="mr-url lbl">sans lien</span>'}</span>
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
      text.title = text.value;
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

/**
 * Les chiffres de Cloudflare, sur demande : ils remplissent les champs, qui restent à retoucher,
 * et le PDF se fait avec.
 */
$('mr-read').onclick = async () => {
  const btn = $('mr-read');
  btn.disabled = true;
  btn.classList.add('busy');
  try {
    const read = await getJson('/api/monthly-report/traffic');
    reportRead = true;
    reads++;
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
    void freshPdf();
  } catch (e) {
    $('mr-read-note').textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.classList.remove('busy');
  }
};
$('mr-pdf').onclick = async () => {
  const month = await freshPdf();
  if (!month) return;
  $('mr-pdf-link').href = `/api/monthly-report/pdf?month=${month}`;
  $('mr-pdf-link').click();
};
$('mr-mail').onclick = async () => {
  if (!(await freshPdf())) return;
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
