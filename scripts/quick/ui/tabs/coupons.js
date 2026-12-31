// Onglet « Codes promo ».
import { $, getJson, hold, itemIcon, log, post, sections, state, stateLoaded } from '../lib.js';

let pending = []; // récompenses du code en cours de saisie

const rewardName = (id) => state.rewards.find((r) => r.id === id)?.name ?? id;
const rewardIcon = (id) => itemIcon(state.rewards.find((r) => r.id === id)?.icon);

/** Le jour, en UTC : la règle du site. */
const today = () => new Date().toISOString().slice(0, 10);
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const fr = (iso) => iso.split('-').reverse().join('/');
const plural = (n) => `${n} jour${n > 1 ? 's' : ''}`;

/** À venir, actif, expiré — et ce qu'il en reste. Un code qui se termine, c'est normal : pas de couleur. */
function status(c) {
  const now = today();
  if (now < c.start) return ['upcoming', `dans ${plural(days(now, c.start))}`];
  if (now > c.end) return ['expired', 'expiré'];
  const left = days(now, c.end);
  return ['active', ['jusqu’à ce soir', 'jusqu’à demain'][left] ?? `encore ${plural(left)}`];
}

let old = false; // les codes expirés, montrés

function renderCoupons() {
  const order = { active: 0, upcoming: 1, expired: 2 };
  const all = [...state.coupons].sort(
    (a, b) => order[status(a)[0]] - order[status(b)[0]] || b.start.localeCompare(a.start),
  );
  const over = all.filter((c) => status(c)[0] === 'expired').length;
  const rows = old ? all : all.slice(0, all.length - over);
  $('c-old').hidden = !over;
  $('c-old').textContent =
    `${old ? 'Masquer' : 'Voir'} ${over > 1 ? `les ${over} codes expirés` : 'le code expiré'}`;
  $('c-empty').hidden = rows.length > 0;
  $('c-list').innerHTML = rows
    .map((c) => {
      const [cls, label] = status(c);
      const rewards = Object.entries(c.description)
        .map(([k, v]) => `<span class="rw">${rewardIcon(k)}${rewardName(k)} ×${v}</span>`)
        .join(' ');
      return `<tr class="${cls}">
        <td class="code">${c.code}</td>
        <td><div class="rws">${rewards}</div></td>
        <td class="period">${fr(c.start)} au ${fr(c.end)}</td>
        <td class="state">${label}</td>
        <td class="c-del"><button class="btn icon" data-del="${c.code}" title="Supprimer" aria-label="Supprimer ${c.code}">✕</button></td>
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
$('c-old').onclick = () => {
  old = !old;
  renderCoupons();
};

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

/** La récompense choisie passe dans celles du code. */
function takeReward() {
  if (!chosen) return false;
  pending.push({ id: chosen, qty: $('c-qty').value.trim() || '1' });
  chosen = null;
  $('c-reward').value = '';
  renderChips();
  return true;
}
$('c-add-reward').onclick = () => {
  if (!takeReward()) log(['Choisir une récompense dans la liste.'], false);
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
  // Une seule récompense : pas besoin de « ＋ Récompense ». Un nom tapé sans choisir n'est pas perdu en silence.
  if (!takeReward() && $('c-reward').value.trim())
    return log(['Choisir la récompense dans la liste.'], false);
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
    $('c-start').value = today();
    await stateLoaded;
    if (state.couponsError) {
      log([`${state.couponsError} : copie de ce poste affichée, ajout bloqué.`], false);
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
