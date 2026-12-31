// Le nom court et les alias d'UN héros, dans sa fiche — les mêmes données que
// l'écran « Noms courts », par les mêmes routes (`/api/names/state`, `/api/names/fit`,
// `/api/names`) et la même garde : le serveur compare le disque à ce que la page avait
// chargé. `character.js` pose la carte, compte sa saisie dans sa barre et l'envoie avec
// le reste. Les alias de tout le roster servent aussi à la recherche de la liste.
import { $, esc, getJson, log, post, staleNote } from '../lib.js';
import { langBar } from '../langs.mjs';
import { textField } from '../text-field.mjs';

const EN = 'en'; // le nom court anglais sert aux langues qui n'en ont pas (`lRec`)
const FIT_DELAY = 300;

let names = null; // la dernière lecture de `/api/names/state`
let reads = 0;
let id = null; // le héros de la fiche
// Sa saisie (`null` : le disque) : `short` par langue, `aliases`, `draft` (le texte encore
// dans le champ d'alias), `was` : ce que le disque portait à la première frappe.
let work = null;
let why = ''; // le refus du dernier enregistrement
let timer = 0;
const verdicts = new Map(); // un texte → tient-il sous la carte ? La règle du site, jugée par le serveur

const rowOf = (hero) => names?.rows.find((r) => r.id === hero);
const now = () => work ?? { ...rowOf(id), draft: '' };
/** Le nom court d'une langue tel que le site l'affiche : le sien, sinon l'anglais. */
const effective = (short, lang) => (short[lang] ?? '').trim() || (short[EN] ?? '').trim();
const shortOut = (w) =>
  Object.fromEntries(
    names.langs.filter((l) => (w.short[l] ?? '').trim()).map((l) => [l, w.short[l]]),
  );
/** Ce qui part : l'alias encore dans son champ en est. */
const aliasesOut = (w) => (w.draft.trim() ? [...w.aliases, w.draft.trim()] : w.aliases);

/** Ce qu'on peut taper pour trouver un héros : ses noms dans les six langues, ses alias. */
export const wordsOf = (hero) => {
  const r = rowOf(hero);
  return r ? [...r.base, ...r.aliases] : [];
};

/** Relit les noms de tout le roster ; une lecture plus récente l'emporte. */
export async function namesRead() {
  const mine = ++reads;
  const s = await getJson('/api/names/state');
  if (mine !== reads) return;
  if (!Array.isArray(s?.rows)) throw new Error('réponse sans héros');
  names = s;
  for (const r of s.rows)
    for (const l of s.langs)
      if (r.fits.short[l] !== null) verdicts.set(effective(r.short, l), r.fits.short[l]);
}

/** La fiche s'ouvre sur `hero` (`null` : aucune) : la saisie en attente est abandonnée. */
export function namesOpen(hero) {
  id = hero;
  work = null;
  why = '';
  clearTimeout(timer);
  staleNote($('c-note-names'));
}

/** 1 si le nom court ou les alias diffèrent du disque. */
export function namesChanges() {
  const r = rowOf(id);
  if (!work || !r) return 0;
  const short = shortOut(work);
  return Number(
    names.langs.some((l) => (short[l] ?? '') !== (r.short[l] ?? '')) ||
      aliasesOut(work).join('\n') !== r.aliases.join('\n'),
  );
}
export const namesRefused = () => why;

function touch() {
  if (!work) {
    const { short, aliases } = rowOf(id);
    work = { short: { ...short }, aliases: [...aliases], draft: '', was: { short, aliases } };
  }
  why = '';
  return work;
}
/** Revenue au disque, la saisie n'en est plus une. */
const settle = () => {
  if (work && !work.draft && !namesChanges()) work = null;
};

const badge = (fits) =>
  fits === undefined
    ? '<span class="badge off" title="Verdict en cours">…</span>'
    : fits
      ? '<span class="badge ok">tient</span>'
      : '<span class="badge ko">déborde</span>';
const verdict = (lang) => {
  const { short } = now();
  const text = effective(short, lang);
  if (!text) return '';
  return `${(short[lang] ?? '').trim() ? '' : `<span class="lbl">= ${esc(text)}</span>`}${badge(verdicts.get(text))}`;
};

const chipsHtml = () => {
  const r = rowOf(id);
  const known = new Set(r.base.map((t) => t.toLowerCase()));
  return now()
    .aliases.map((a, i) => {
      const twin = known.has(a.toLowerCase());
      return `<span class="chip alias${twin ? ' warn' : ''}"${
        twin ? ' title="Déjà cherchable sans cet alias"' : ''
      }>${esc(a)}<button type="button" class="btn icon" data-act="del-alias" data-i="${i}" aria-label="Retirer ${esc(a)}" title="Retirer">✕</button></span>`;
    })
    .join('');
};

/** Le corps de la carte. */
export function namesHtml() {
  const r = rowOf(id);
  if (!r) return `<p class="lbl">${names ? 'Ce héros n’a pas de nom ici.' : 'Lecture…'}</p>`;
  const w = now();
  const others = names.langs.filter((l) => l !== EN);
  const area = (l) =>
    `<div class="c-short"><input data-short="${esc(l)}" data-lang="${esc(l)}" value="${esc(w.short[l] ?? '')}" placeholder="${esc(r.full[l])}" aria-label="Nom court, ${l === EN ? 'en anglais' : esc(l)}" autocomplete="off" /><span class="c-fit" data-fit="${esc(l)}">${verdict(l)}</span></div>`;
  return `${textField({
    esc,
    def: EN,
    others,
    label: 'Nom court, affiché quand le nom complet déborde',
    attrs: 'data-names',
    stale: false,
    partial: false,
    tally: `${others.filter((l) => w.short[l]?.trim()).length} / ${others.length}`,
    area,
    render: (l) =>
      `<p class="render c-full"><span>${esc(r.full[l])}</span>${badge(r.fits.full[l])}</p>`,
  })}
    <div class="c-alias"><label for="c-alias">Alias de recherche</label><span class="chips" data-aliases>${chipsHtml()}</span><input id="c-alias" value="${esc(w.draft)}" placeholder="Ajouter, puis Entrée" autocomplete="off" /></div>
    <details><summary><span class="btn ghost sm">Déjà cherchable</span></summary><div class="chips">${r.base
      .map((t) => `<span class="chip">${esc(t)}</span>`)
      .join('')}</div></details>
    <p class="c-err" data-err="names">${esc(why)}</p>`;
}
export const namesTools = () => (names ? langBar(names.langs.filter((l) => l !== EN)) : '');

const fitsDraw = () => {
  for (const el of $('c-panel').querySelectorAll('[data-fit]'))
    el.innerHTML = verdict(el.dataset.fit);
};
const chipsDraw = () => {
  $('c-panel').querySelector('[data-aliases]').innerHTML = chipsHtml();
};

/** Le verdict des noms courts saisis, demandé d'un coup ; rien ne part si tous sont jugés. */
async function fetchFits() {
  if (!rowOf(id)) return;
  const texts = [...new Set(names.langs.map((l) => effective(now().short, l)).filter(Boolean))];
  if (texts.every((t) => verdicts.has(t))) return;
  try {
    const res = await fetch('/api/names/fit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts }),
    });
    const { fits } = await res.json();
    texts.forEach((t, i) => verdicts.set(t, fits[i]));
  } catch (e) {
    log([`Verdict du nom court indisponible : ${e}`], false);
    return;
  }
  fitsDraw();
}

const addAlias = (w, raw) => {
  if (raw.trim()) w.aliases.push(raw.trim());
};

/** Une frappe dans la carte ; `true` si elle était pour elle. */
export function namesInput(el) {
  if (!rowOf(id)) return false;
  if (el.dataset.short) {
    touch().short[el.dataset.short] = el.value;
    fitsDraw();
    clearTimeout(timer);
    timer = setTimeout(fetchFits, FIT_DELAY);
  } else if (el.id === 'c-alias') {
    const w = touch();
    // La virgule sépare : chaque morceau devient un alias.
    if (el.value.includes(',')) {
      for (const part of el.value.split(',')) addAlias(w, part);
      el.value = '';
    }
    w.draft = el.value;
    chipsDraw();
  } else return false;
  settle();
  return true;
}

/** Entrée ajoute l'alias, Retour arrière sur un champ vide retire le dernier. */
export function namesKey(e) {
  const el = e.target;
  // Entrée valide aussi une composition (japonais, coréen) : pas un alias.
  if (el.id !== 'c-alias' || e.isComposing || !rowOf(id)) return false;
  if (e.key === 'Enter') {
    e.preventDefault();
    const w = touch();
    addAlias(w, el.value);
    el.value = w.draft = '';
  } else if (e.key === 'Backspace' && !el.value && now().aliases.length) touch().aliases.pop();
  else return false;
  chipsDraw();
  settle();
  return true;
}

export function namesDrop(i) {
  touch().aliases.splice(i, 1);
  chipsDraw();
  settle();
  $('c-alias').focus();
}

/**
 * Envoie le nom court et les alias ; rend `true` s'ils sont au disque. Refusés, la saisie
 * reste. `redraw` : la carte à redessiner après « Recharger ».
 */
export async function namesSave(redraw) {
  const hero = id;
  const w = work;
  const sent = { id: hero, short: shortOut(w), aliases: aliasesOut(w), was: w.was };
  staleNote($('c-note-names'));
  const r = await post('/api/names', { changes: [sent] });
  const refused = (r.refused ?? []).includes(hero);
  if (r.stale?.includes(hero)) {
    why = r.reasons?.[hero] ?? '';
    staleNote($('c-note-names'), {
      copy: () => ({ short: sent.short, aliases: sent.aliases }),
      reload: async () => {
        await namesRead();
        namesOpen(hero);
        redraw();
      },
    });
    return false;
  }
  const wrote = (r.saved ?? []).includes(hero);
  if (wrote || (r.ok && !refused)) await namesRead();
  if (refused || (!r.ok && !wrote)) {
    why = r.reasons?.[hero] ?? 'voir le journal';
    // Écrit à moitié (le nom passé, les alias refusés) : le reste repart du disque relu.
    if (wrote) {
      const { short, aliases } = rowOf(hero);
      work = { ...w, was: { short, aliases } };
    }
    return false;
  }
  work = null;
  return true;
}
