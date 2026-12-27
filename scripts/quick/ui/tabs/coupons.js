// Onglet « Codes promo ».
import { $, getJson, hold, itemIcon, log, post, sections, state, stateLoaded } from '../lib.js';

let pending = []; // récompenses du code en cours de saisie

const rewardName = (id) => state.rewards.find((r) => r.id === id)?.name ?? id;
const rewardIcon = (id) => itemIcon(state.rewards.find((r) => r.id === id)?.icon);

function status(c) {
  const today = new Date().toISOString().slice(0, 10);
  if (today < c.start) return ['upcoming', 'à venir'];
  if (today > c.end) return ['expired', 'expiré'];
  return ['active', 'actif'];
}

function renderCoupons() {
  const order = { active: 0, upcoming: 1, expired: 2 };
  const rows = [...state.coupons].sort(
    (a, b) => order[status(a)[0]] - order[status(b)[0]] || b.start.localeCompare(a.start),
  );
  const count = (k) => rows.filter((c) => status(c)[0] === k).length;
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  $('c-summary').innerHTML =
    `<strong>${plural(rows.length, 'code', 'codes')}</strong>` +
    (count('active')
      ? `<span class="badge active">${plural(count('active'), 'actif', 'actifs')}</span>`
      : '') +
    (count('upcoming') ? `<span class="badge upcoming">${count('upcoming')} à venir</span>` : '') +
    (count('expired')
      ? `<span class="badge expired">${plural(count('expired'), 'expiré', 'expirés')}</span>`
      : '');
  $('c-empty').hidden = rows.length > 0;
  $('c-list').innerHTML = rows
    .map((c) => {
      const [cls, label] = status(c);
      const rewards = Object.entries(c.description)
        .map(([k, v]) => `<span class="rw">${rewardIcon(k)}${rewardName(k)} ×${v}</span>`)
        .join(' ');
      return `<tr class="${cls}">
        <td class="code">${c.code}</td>
        <td class="period">${c.start} → ${c.end}</td>
        <td><div class="rws">${rewards}</div></td>
        <td><span class="badge ${cls}">${label}</span></td>
        <td class="actions"><button class="btn icon" data-del="${c.code}" title="Supprimer" aria-label="Supprimer ${c.code}">✕</button></td>
      </tr>`;
    })
    .join('');
  for (const b of $('c-list').querySelectorAll('[data-del]'))
    b.onclick = () => {
      // R2 l'enregistre aussitôt : le site ne l'a plus, sans passer par « Pousser ».
      if (confirm(`Supprimer le code ${b.dataset.del} du site ?`))
        save(state.coupons.filter((c) => c.code !== b.dataset.del));
    };
}

function renderChips() {
  $('c-chips').innerHTML = pending
    .map(
      (p, i) =>
        `<span class="chip">${rewardIcon(p.id)}${rewardName(p.id)} ×${p.qty}<button class="btn icon" data-i="${i}" title="Retirer" aria-label="Retirer ${rewardName(p.id)}">✕</button></span>`,
    )
    .join('');
  for (const b of $('c-chips').querySelectorAll('button'))
    b.onclick = () => {
      pending.splice(Number(b.dataset.i), 1);
      renderChips();
    };
}

let chosen = null;
// Le classement vit côté serveur (`/api/rewards` → `item-search`, partagé
// avec le picker de l'admin) : filtrer ici redonnerait l'ordre du
// CATALOGUE, où « Gold » arrive après les vingt coffres qui le contiennent
// et se retrouve coupé de la liste.
let seq = 0;
$('c-reward').oninput = async () => {
  const q = $('c-reward').value.trim();
  chosen = null;
  // Une frappe rapide lance plusieurs requêtes : seule la DERNIÈRE compte,
  // sinon une réponse en retard réaffiche la recherche précédente (champ vidé
  // compris).
  const mine = ++seq;
  if (q.length < 2) return ($('c-results').hidden = true);
  const { hits } = await (await fetch(`/api/rewards?q=${encodeURIComponent(q)}`)).json();
  if (mine !== seq) return;
  $('c-results').innerHTML = hits
    .map((r) => `<div data-id="${r.id}">${itemIcon(r.icon)}<span>${r.name}</span></div>`)
    .join('');
  $('c-results').hidden = !hits.length;
  for (const d of $('c-results').children)
    d.onclick = () => {
      chosen = d.dataset.id;
      $('c-reward').value = d.textContent;
      $('c-results').hidden = true;
    };
};

$('c-add-reward').onclick = () => {
  if (!chosen) return log(['Choisir une récompense dans la liste.'], false);
  pending.push({ id: chosen, qty: $('c-qty').value.trim() || '1' });
  chosen = null;
  $('c-reward').value = '';
  renderChips();
};

/**
 * Envoie `list`, la liste qu'on VEUT, et ne l'adopte que si R2 l'a prise — ce
 * que dit `etag`, rendu même quand le commit a raté ensuite. Refusée (dates
 * fausses, liste changée depuis Discord), rien ne bouge ici : ni la liste
 * montrée, ni la saisie. La liste vit sur R2 et l'écriture est conditionnelle à
 * `couponsEtag` : après un refus elle est relue, pour que l'essai suivant parte
 * de la bonne. Rend vrai si elle est passée.
 */
async function save(list) {
  $('c-add').disabled = true;
  const release = hold('coupons');
  const data = await post('/api/coupons', { list, etag: state.couponsEtag });
  if (data.etag) {
    state.coupons = list;
    state.couponsEtag = data.etag;
  } else await reread();
  release();
  $('c-add').disabled = !state.couponsEtag;
  renderCoupons();
  return Boolean(data.etag);
}

/** La liste vivante, si elle se lit : sinon celle qu'on avait reste, avec son jeton. */
async function reread() {
  const live = await getJson('/api/state').catch(() => null);
  if (!live?.couponsEtag) return;
  state.coupons = live.coupons;
  state.couponsEtag = live.couponsEtag;
}

$('c-add').onclick = async () => {
  const code = $('c-code').value.trim().toUpperCase();
  if (!code || !$('c-start').value || !$('c-end').value)
    return log(['Code, début et fin sont requis.'], false);
  if (!pending.length) return log(['Au moins une récompense est requise.'], false);
  const added = {
    code,
    start: $('c-start').value,
    end: $('c-end').value,
    description: Object.fromEntries(pending.map((p) => [p.id, String(p.qty)])),
  };
  if (!(await save([added, ...state.coupons.filter((c) => c.code !== code)]))) return;
  pending = [];
  $('c-code').value = '';
  renderChips();
};

sections.register('coupons', {
  async init() {
    await stateLoaded;
    if (state.couponsError) {
      log([`${state.couponsError} — instantané local affiché, enregistrement bloqué.`], false);
      $('c-add').disabled = true;
    } else if (state.couponsRefreshed)
      log(
        [
          'Codes relus du site : data/curated/coupons.json est mis à jour (le dépôt le montre modifié, c’est normal).',
        ],
        true,
      );
    renderCoupons();
  },
});
