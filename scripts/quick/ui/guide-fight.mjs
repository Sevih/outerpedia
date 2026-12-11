// Le panneau « Combat » de l'éditeur de guides : le boss et les adds du donjon
// d'un guide de stage (Adventure, Chaos Rift), À CÔTÉ de la saisie — pour
// relire un skill, une immunité ou une stat sans quitter l'intro.
//
// Le MODÈLE est celui de la Skyward Tower Very Hard du site (`TowerGuide`) :
// le boss en carte COMPACTE (`BossCard compact` : immunités, stats repliées,
// un onglet par skill — son icône —, une description à la fois), puis les adds
// au sélecteur de vignettes (`TowerAddsSelector`), une carte compacte à la
// fois. Les composants React du site ne se montent pas ici (Tailwind, rendu
// serveur) : ce module en reprend la forme, et la DONNÉE vient de la même vue
// que la carte du site (`GET /api/guides/battle`, scripts/quick/guide-battle.ts).
// Lecture seule. Le palier choisi (Tier 1…10 au Chaos Rift) vaut pour toutes
// les cartes et pour les effets de tier.
import { effectTile, gameText } from './gear-view.mjs';

/**
 * @typedef {{ name: string, icon?: string, isDebuff: boolean, desc?: string }} Chip
 * @typedef {{ id: string, name: string, icon?: string, cool?: number, desc?: string, chips: Chip[] }} Skill
 * @typedef {{ slug: string, label: string, values: string[] }} Stat
 * @typedef {{ trigger: string, steps: Array<{ value?: number, duration?: number }> }} Rage
 * @typedef {{ id: string, name: string, element?: string, type?: string, role?: string,
 *   thumb?: string, rage?: Rage, immunities: Chip[], levels: string[], stats: Stat[],
 *   skills: Skill[] }} Monster
 * @typedef {{ tiers: Array<{ tier: number, level: number, desc: string[] }>,
 *   bossEffects: Array<{ icon?: string, desc: string }>, restrictions: string[] }} ChaosRift
 * @typedef {{ id: string, name: string, mode: string, monsters: Monster[], chaosRift?: ChaosRift }} Dungeon
 * @typedef {{ dungeons: Dungeon[], missing: string[] }} Battle
 * @typedef {object} FightEnv
 * @property {(id: string) => HTMLElement | null} $
 * @property {(s: unknown) => string} esc
 * @property {(path: string) => Promise<any>} getJson
 * @property {{ imgBase: string }} state
 */

/** @param {FightEnv} env */
export function guideFight(env) {
  const { $, esc, getJson, state } = env;
  let key = ''; // les donjons montrés (`a,b`)
  /** @type {Battle | null} */
  let data = null;
  let error = '';
  let level = 0; // l'index du palier choisi
  let seq = 0; // la dernière demande : une réponse plus ancienne est jetée
  /** L'onglet de skill ouvert, par monstre. @type {Map<string, string>} */
  const skillOf = new Map();
  /** L'add montré, par donjon. @type {Map<string, string>} */
  const addOf = new Map();
  /** Les replis ouverts (stats, Boss Effects), par clé. @type {Set<string>} */
  const open = new Set();

  const viewEnv = () => ({ imgBase: state.imgBase, esc });
  /** @param {string} path */
  const src = (path) => esc(path.startsWith('/') ? `${state.imgBase}${path}` : path);
  /** @param {string | undefined} t */
  const text = (t) => gameText(viewEnv(), String(t ?? '').replace(/(?:\\n|\s)+$/, ''));
  /** @param {string} t */
  const plain = (t) => t.replace(/<[^>]+>/g, '').replace(/\\n/g, ' ');
  /** @param {Chip} c */
  const chip = (c) =>
    `<span class="chip gd-fx" title="${esc(c.desc ? `${c.name} — ${plain(c.desc)}` : c.name)}">${effectTile(
      viewEnv(),
      c.icon,
      c.isDebuff,
      20,
    )}<span>${esc(c.name)}</span></span>`;
  /** @param {string} k */
  const isOpen = (k) => (open.has(k) ? ' open' : '');

  /** @param {Monster} m */
  function rageHtml(m) {
    if (!m.rage) return '';
    const steps = (m.rage.steps ?? [])
      .map((s) =>
        [s.value !== undefined ? `valeur ${s.value}` : '', s.duration ? `durée ${s.duration}` : '']
          .filter(Boolean)
          .join(', '),
      )
      .filter(Boolean)
      .join(' ; ');
    return `<p class="lbl">Rage : ${esc(m.rage.trigger)}${steps ? ` — ${esc(steps)}` : ''}</p>`;
  }

  /** Les stats, repliées comme sur la carte compacte du site. @param {Monster} m */
  function statsHtml(m) {
    if (!m.stats.length) return '';
    const i = Math.min(level, m.levels.length - 1);
    const k = `stats:${m.id}`;
    return `<details class="gd-fight-fold" data-fold="${esc(k)}"${isOpen(k)}><summary>Stats · ${esc(
      m.levels[i] ?? '',
    )}</summary><div class="gd-fight-stats">${m.stats
      .map(
        (s) =>
          `<span class="lbl">${esc(s.label)}</span><span class="mono">${esc(s.values[i])}</span>`,
      )
      .join('')}</div></details>`;
  }

  /** Les skills : un onglet par skill (son icône), une description à la fois. @param {Monster} m */
  function skillsHtml(m) {
    if (!m.skills.length) return '';
    const on = m.skills.find((s) => s.id === skillOf.get(m.id)) ?? m.skills[0];
    const tabs = m.skills
      .map(
        (s) =>
          `<button class="gd-fight-sktab" type="button" role="tab" aria-selected="${s.id === on.id}" data-skill="${esc(
            s.id,
          )}" data-mon="${esc(m.id)}" title="${esc(s.name)}">${
            s.icon
              ? `<img src="${src(s.icon)}" alt="${esc(s.name)}" width="36" height="36" loading="lazy" />`
              : esc(s.name)
          }</button>`,
      )
      .join('');
    return `<div class="gd-fight-sktabs" role="tablist" aria-label="Skills de ${esc(m.name)}">${tabs}</div><div class="gd-fight-skill" role="tabpanel"><div class="gd-fight-skhead"><strong>${esc(
      on.name,
    )}</strong>${on.cool ? `<span class="badge off">CD ${esc(on.cool)}</span>` : ''}</div>${
      on.chips.length ? `<div class="gd-fight-chips">${on.chips.map(chip).join('')}</div>` : ''
    }${on.desc ? `<p class="gd-fight-desc">${text(on.desc)}</p>` : ''}</div>`;
  }

  /** La carte compacte d'un monstre. @param {Monster} m */
  function cardHtml(m) {
    const i = Math.min(level, m.levels.length - 1);
    return `<div class="gd-fight-card"><div class="gd-fight-who">${
      m.thumb
        ? `<img src="${src(m.thumb)}" alt="" aria-hidden="true" width="40" height="40" loading="lazy" />`
        : ''
    }<strong>${esc(m.name)}</strong>${
      m.element
        ? `<span class="badge gd-el" data-el="${esc(m.element)}">${esc(m.element)}</span>`
        : ''
    }<span class="lbl">${esc(m.role === 'add' ? 'add' : 'boss')} · ${esc(m.levels[i] ?? '')}</span></div>${rageHtml(
      m,
    )}${
      m.immunities.length
        ? `<div class="gd-fight-imm"><span class="lbl">Immunités</span><div class="gd-fight-chips">${m.immunities
            .map(chip)
            .join('')}</div></div>`
        : ''
    }${statsHtml(m)}${skillsHtml(m)}</div>`;
  }

  /**
   * Les adds au sélecteur de vignettes, une carte à la fois.
   * @param {Dungeon} d
   * @param {Monster[]} adds
   */
  function addsHtml(d, adds) {
    if (!adds.length) return '';
    const on = adds.find((a) => a.id === addOf.get(d.id)) ?? adds[0];
    return `<p class="gd-fight-h">Adds</p><div class="gd-fight-adds" role="tablist" aria-label="Adds">${adds
      .map(
        (a) =>
          `<button class="gd-fight-add" type="button" role="tab" aria-selected="${a.id === on.id}" data-add="${esc(
            a.id,
          )}" data-dg="${esc(d.id)}">${
            a.thumb
              ? `<img src="${src(a.thumb)}" alt="" aria-hidden="true" width="44" height="44" loading="lazy" />`
              : ''
          }<span>${esc(a.name)}</span></button>`,
      )
      .join('')}</div>${cardHtml(on)}`;
  }

  /** @param {Dungeon} d */
  function chaosHtml(d) {
    const cr = d.chaosRift;
    if (!cr) return '';
    const t = cr.tiers[Math.min(level, cr.tiers.length - 1)];
    const k = `be:${d.id}`;
    return `${cr.restrictions.length ? `<p class="gd-fight-rule">${cr.restrictions.map(esc).join(' · ')}</p>` : ''}${
      t
        ? `<div class="gd-fight-tier"><p class="lbl">Tier ${esc(t.tier)} — niveau ${esc(t.level)}, à tous les ennemis</p>${t.desc
            .map((x) => `<p>${text(x)}</p>`)
            .join('')}</div>`
        : ''
    }<details class="gd-fight-fold" data-fold="${esc(k)}"${isOpen(k)}><summary>Boss Effects possibles (${
      cr.bossEffects.length
    })</summary>${cr.bossEffects
      .map(
        (b) =>
          `<p class="gd-fight-be">${b.icon ? `<img src="${src(b.icon)}" alt="" aria-hidden="true" width="22" height="22" loading="lazy" />` : ''}<span>${text(b.desc)}</span></p>`,
      )
      .join('')}</details>`;
  }

  /** @param {Dungeon} d */
  function dungeonHtml(d) {
    const bosses = d.monsters.filter((m) => m.role !== 'add');
    const adds = d.monsters.filter((m) => m.role === 'add');
    return `<section class="gd-fight-dg"><p class="gd-fight-name">${esc(d.name)}</p>${chaosHtml(d)}${bosses
      .map((b) => `<p class="gd-fight-h">${esc(b.name)}</p>${cardHtml(b)}`)
      .join('')}${addsHtml(d, adds)}</section>`;
  }

  function draw() {
    const el = $('gd-fight');
    if (!el) return;
    el.hidden = !key;
    if (!key) {
      el.innerHTML = '';
      return;
    }
    const head =
      '<div class="card-head"><strong>Combat</strong><span class="lbl">lecture seule</span></div>';
    if (error) {
      el.innerHTML = `${head}<p class="gd-fight-err">${esc(error)}</p>`;
      return;
    }
    if (!data) {
      el.innerHTML = `${head}<p class="lbl">chargement…</p>`;
      return;
    }
    const n = levelNames().length;
    el.innerHTML = `${head}${
      n > 1
        ? `<label class="gd-fight-lv"><span class="lbl" data-fight-lv>${esc(levelNames()[level] ?? '')}</span><input type="range" min="0" max="${
            n - 1
          }" value="${level}" data-fight-level aria-label="Palier" /></label>`
        : ''
    }<div data-fight-body>${bodyHtml()}</div>`;
  }

  /** Les noms des paliers : ceux du monstre qui en a le plus (au moins un). */
  function levelNames() {
    const all = data?.dungeons.flatMap((d) => d.monsters) ?? [];
    const n = Math.max(1, ...all.map((m) => m.levels.length));
    return all.find((m) => m.levels.length === n)?.levels ?? [''];
  }

  /** Ce qui suit le curseur : les donjons et leurs cartes. */
  function bodyHtml() {
    if (!data) return '';
    return `${data.missing.length ? `<p class="gd-fight-err">Donjon inconnu : ${data.missing.map(esc).join(', ')}</p>` : ''}${data.dungeons
      .map(dungeonHtml)
      .join('')}`;
  }

  /**
   * Redessine le contenu SOUS le curseur, sans toucher au curseur : un
   * glissement à la souris n'est pas interrompu à chaque pas (R-033).
   */
  function drawBody() {
    const el = $('gd-fight');
    const body = el?.querySelector('[data-fight-body]');
    if (!el || !body) return draw();
    body.innerHTML = bodyHtml();
    const name = el.querySelector('[data-fight-lv]');
    if (name) name.textContent = levelNames()[level] ?? '';
  }

  /**
   * Montre le combat des donjons `ids` (vide : le panneau se cache).
   * @param {readonly string[] | undefined} ids
   */
  async function show(ids) {
    const next = (ids ?? []).filter(Boolean).join(',');
    if (next === key) return;
    key = next;
    data = null;
    error = '';
    level = 0;
    draw();
    if (!key) return;
    const mine = ++seq;
    try {
      const out = await getJson(`/api/guides/battle?dungeons=${encodeURIComponent(key)}`);
      if (mine !== seq) return;
      if (!Array.isArray(out?.dungeons)) throw new Error('quick lancé avant ce code : le relancer');
      data = out;
    } catch (e) {
      if (mine !== seq) return;
      error = `Combat illisible : ${e instanceof Error ? e.message : e}`;
    }
    draw();
  }

  /** Les gestes du panneau, délégués et posés une fois : palier, onglet de skill, add, replis. */
  function wire() {
    const el = $('gd-fight');
    if (!el || el.dataset.wired) return;
    el.dataset.wired = '1';
    el.addEventListener('input', (e) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement) || !t.matches('[data-fight-level]')) return;
      level = Number(t.value) || 0;
      drawBody();
    });
    el.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const sk = t?.closest('[data-skill]');
      if (sk instanceof HTMLElement && sk.dataset.mon && sk.dataset.skill) {
        skillOf.set(sk.dataset.mon, sk.dataset.skill);
        drawBody();
        return;
      }
      const add = t?.closest('[data-add]');
      if (add instanceof HTMLElement && add.dataset.dg && add.dataset.add) {
        addOf.set(add.dataset.dg, add.dataset.add);
        drawBody();
      }
    });
    // Un repli ouvert ou fermé à la main le reste quand le panneau se redessine.
    el.addEventListener(
      'toggle',
      (e) => {
        const d = e.target;
        if (!(d instanceof HTMLDetailsElement) || !d.dataset.fold) return;
        if (d.open) open.add(d.dataset.fold);
        else open.delete(d.dataset.fold);
      },
      true,
    );
  }

  return { show, wire };
}
