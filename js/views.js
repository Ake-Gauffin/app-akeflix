import { tr, locale } from './lang.js';
import { api, items, item as getItem, uid, img, store, FIELDS, post, CFG } from './api.js';
import { html, raw, $, $$, set, icon, clock, runtime, endsAt, epCode, titleOf, subOf, toast, confirmSheet } from './util.js';

const q0 = () => ({ userId: uid() });
// Alla titlar som ritats, så att förhandsvisningen kan öppnas utan att fråga servern igen.
export const known = new Map();
const keep = (i) => { known.set(i.Id, i); return i; };

/* ---------- Byggstenar ---------- */
const pct = (i) => i.UserData?.PlayedPercentage || (i.RunTimeTicks && i.UserData?.PlaybackPositionTicks ? i.UserData.PlaybackPositionTicks / i.RunTimeTicks * 100 : 0);
export const pic = (src, alt = '') => src ? html`<img src="${src}" alt="${alt}" loading="lazy" decoding="async">` : '';
const bar = (i) => { const p = pct(i); return p > 0 && p < 100 ? html`<span class="bar"><i style="width:${p.toFixed(1)}%"></i></span>` : ''; };
const startOf = (i) => i.UserData?.PlaybackPositionTicks || 0;
const pageOf = (i) => i.Type === 'Episode' && i.SeriesId ? i.SeriesId : i.Id;
// Liggande bild: helst en med titeln i, annars bakgrunden med logotypen ovanpå, annars bara text.
export const art = (i, w = 480) => {
  const th = img(i, 'thumb', w); if (th) return pic(th);
  const b = img(i, 'back', w) || img(i, 'still', w) || img(i, 'poster', w), l = img(i, 'logo', 300);
  return html`${pic(b)}<span class="over">${l ? html`<img src="${l}" alt="" loading="lazy">` : html`<em>${titleOf(i)}</em>`}</span>`;
};
export const logo = (i, tag = 'h1') => { const l = img(i, 'logo', 700), t = titleOf(i); return raw(`<${tag} class="logo">${l ? html`<img src="${l}" alt="${t}">` : html`<span>${t}</span>`}</${tag}>`); };
export const act = {
  play: (i, label, cls = '') => html`<button class="btn play ${cls}" data-play="${i.Id}" data-start="${startOf(i)}">${icon('play')}${label || (startOf(i) ? tr('Fortsätt') : tr('Spela'))}</button>`,
  list: (i) => { const on = !!i.UserData?.IsFavorite; return html`<button class="rb" data-fav="${i.Id}" aria-pressed="${String(on)}" aria-label="${tr('Min lista')}" title="${tr('Min lista')}">${icon('plus')}${icon('check')}</button>`; },
  seen: (i) => html`<button class="rb" data-seen="${i.Id}" aria-pressed="${String(!!i.UserData?.Played)}" aria-label="${tr('Markera som sedd')}" title="${tr('Markera som sedd')}">${icon('eye')}</button>`,
  save: (i) => i.MediaType === 'Video' ? html`<button class="rb" data-dl="${i.Id}" aria-label="${tr('Ladda ner')}" title="${tr('Ladda ner')}">${icon('down2')}</button>` : '',
};
export const facts = (i, seasons, end) => html`<p class="facts">${i.UserData?.Played ? html`<span>${tr('Sedd')}</span>` : ''}${i.ProductionYear ? html`<span>${i.ProductionYear}</span>` : ''}${i.OfficialRating ? html`<span class="age">${i.OfficialRating}</span>` : ''}${seasons ? html`<span>${seasons} ${seasons === 1 ? tr('säsong') : tr('säsonger')}</span>` : i.RunTimeTicks && i.Type !== 'Series' ? html`<span>${runtime(i.RunTimeTicks)}</span>${end ? endsAt(i.RunTimeTicks - startOf(i)) : ''}` : ''}${i.CommunityRating ? html`<span>${i.CommunityRating.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/10</span>` : ''}</p>`;

// Ett kort. På mobil visas affischen, på större skärmar den liggande bilden.
export const card = (i) => { keep(i); const ps = img(i, 'poster', 360); return html`<a class="card ${ps ? 'has-p' : ''}" data-id="${i.Id}" href="#/titel/${pageOf(i)}" aria-label="${titleOf(i)}"><span class="pic">${art(i)}${ps ? html`<img class="p" src="${ps}" alt="" loading="lazy" decoding="async">` : ''}${bar(i)}${i.UserData?.UnplayedItemCount && i.UserData.UnplayedItemCount < 4 ? html`<span class="tag">${tr('{x} kvar att se', { x: i.UserData.UnplayedItemCount })}</span>` : ''}</span></a>`; };
// Ett kort som startar direkt.
const watch = (i) => { keep(i); const ep = i.Type === 'Episode', left = i.RunTimeTicks - startOf(i); return html`<div class="card watch" data-id="${i.Id}"><button class="pic" data-play="${i.Id}" data-start="${startOf(i)}" aria-label="${tr('Spela {x}', { x: `${titleOf(i)} ${ep ? epCode(i) : ''}` })}">${art(i)}<span class="go">${icon('play')}</span>${bar(i)}</button><a class="cap" href="#/titel/${pageOf(i)}"><b>${ep ? `${epCode(i)} ${i.Name}` : titleOf(i)}</b><small>${startOf(i) ? tr('{x} kvar', { x: runtime(left) }) : runtime(i.RunTimeTicks)}</small></a></div>`; };
export const row = (title, list, one = card, more) => list?.length ? html`<section class="row"><h2>${more ? html`<a href="${more}">${title}<span>${tr('Visa alla')}${icon('right')}</span></a>` : title}</h2><div class="rail-w"><button class="pg l" data-pg="-1" aria-label="${tr('Bläddra bakåt')}" hidden>${icon('left')}</button><div class="track">${list.map(one)}</div><button class="pg r" data-pg="1" aria-label="${tr('Bläddra framåt')}" hidden>${icon('right')}</button></div></section>` : '';
// Pilarna vid radens kanter syns bara när det finns mer åt det hållet.
export function rails(el) {
  $$('.rail-w:not([data-on])', el).forEach((w) => {
    w.dataset.on = 1; const t = $('.track', w), [l, r] = $$('.pg', w);
    const upd = () => { l.hidden = t.scrollLeft < 8; r.hidden = t.scrollLeft + t.clientWidth > t.scrollWidth - 8; };
    t.addEventListener('scroll', upd, { passive: true }); new ResizeObserver(upd).observe(t);
    // Raden glider in när man kommer fram till den.
    const ro = w.closest('.row'); if (!ro || !seeRows) return;
    [...t.children].slice(0, 10).forEach((c, k) => c.style.setProperty('--k', k)); ro.classList.add('wait'); seeRows.observe(ro);
  });
}
const seeRows = window.IntersectionObserver && new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.replace('wait', 'seen'); seeRows.unobserve(e.target); } }), { rootMargin: '0px 0px -40px' });
const loading = () => html`<div class="load" role="status"><span class="spin"></span><span class="sr">${tr('Laddar')}</span></div>`;
const bones = () => html`<div class="bones" role="status" aria-label="${tr('Laddar')}"><div class="b-h"></div>${[1, 2].map(() => html`<div class="b-r">${[1, 2, 3, 4, 5, 6, 7].map(() => html`<i></i>`)}</div>`)}</div>`;
export const failed = (e) => html`<div class="empty"><h2>${tr('Det gick inte att ladda')}</h2><p>${e.message}</p><button class="btn play" data-act="reload">${tr('Försök igen')}</button> ${navigator.onLine && e.status !== 0 ? '' : html`<a class="btn" href="#/nedladdningar">${tr('Till nedladdningar')}</a>`}</div>`;

let libs;
export const resetLibs = () => { libs = null; picks = null; };
export async function libraries() {
  libs ||= (await api('/UserViews', { q: q0() })).Items.filter((l) => !['music', 'books', 'livetv', 'playlists', 'musicvideos'].includes(l.CollectionType));
  return libs;
}
const TYPES = { movies: 'Movie', tvshows: 'Series', boxsets: 'BoxSet' };

/* ---------- Hem ---------- */
let picks, at = 0; // dagens stora titlar, samma tills appen laddas om
const billboard = (h, dir = '') => html`<section class="bill ${dir}" aria-roledescription="karusell"><div class="bill-bg">${raw(`<img src="${img(h, 'back', 1920).replace(/"/g, '&quot;')}" alt="" fetchpriority="high">`)}</div><div class="bill-p">${pic(img(h, 'poster', 700))}</div>
  <div class="bill-t">${logo(h)}<p class="plot">${h.Overview}</p><p class="gen">${(h.Genres || []).slice(0, 3).map((g) => html`<span>${g}</span>`)}</p><div class="acts">${act.play(h)}<a class="btn" href="#/titel/${h.Id}">${icon('info')}${tr('Mer info')}</a></div>${picks.length > 1 ? html`<div class="bill-dots">${picks.map((p, k) => html`<button data-b="${k}" class="${k === at ? 'on' : ''}" aria-label="${titleOf(p)}" aria-current="${k === at}"></button>`)}</div>` : ''}</div>
  ${picks.length > 1 ? html`<button class="bill-go prev" data-b="-" aria-label="${tr('Föregående')}">${icon('left')}</button><button class="bill-go next" data-b="+" aria-label="${tr('Nästa')}">${icon('right')}</button>` : ''}</section>`;
// Dra åt sidan, eller tryck på pilarna och prickarna, för att byta titel.
function carousel(sec) {
  if (!sec || picks.length < 2) return;
  const n = picks.length, go = (k, dir) => {
    at = (k + n) % n; const t = document.createElement('template'); t.innerHTML = billboard(keep(picks[at]), dir); const nu = t.content.firstElementChild;
    sec.replaceWith(nu); carousel(nu); [at + 1, at - 1].forEach((j) => { const p = picks[(j + n) % n]; new Image().src = img(p, innerWidth < 860 ? 'poster' : 'back', innerWidth < 860 ? 700 : 1920); });
  };
  let x0, y0, dx = 0, on = false, moved = false;
  sec.addEventListener('pointerdown', (e) => { if (e.button) return; x0 = e.clientX; y0 = e.clientY; dx = 0; on = true; moved = false; });
  sec.addEventListener('pointermove', (e) => {
    if (!on) return; dx = e.clientX - x0;
    if (!moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - y0)) { moved = true; sec.setPointerCapture(e.pointerId); sec.classList.add('drag'); }
    if (moved) sec.style.setProperty('--dx', `${dx * 0.5}px`);
  });
  const end = () => { if (!on) return; on = false; sec.classList.remove('drag'); sec.style.removeProperty('--dx'); if (moved && Math.abs(dx) > 50) go(at + (dx < 0 ? 1 : -1), dx < 0 ? 'in-r' : 'in-l'); };
  sec.addEventListener('pointerup', end); sec.addEventListener('pointercancel', end);
  sec.addEventListener('click', (e) => {
    if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; return; } // ett drag är inget klick
    const b = e.target.closest('[data-b]'); if (!b) return; const v = b.dataset.b;
    go(v === '+' ? at + 1 : v === '-' ? at - 1 : +v, v === '-' || +v < at ? 'in-l' : 'in-r');
  }, true);
  sec.addEventListener('dragstart', (e) => e.preventDefault());
}
export async function home(el, _, alive) {
  set(el, bones()); el.classList.add('has-bill');
  const u = q0();
  const [L, res, next, rnd] = await Promise.all([libraries(),
    api('/UserItems/Resume', { q: { ...u, limit: 20, mediaTypes: 'Video', fields: FIELDS } }),
    api('/Shows/NextUp', { q: { ...u, limit: 20, fields: FIELDS, enableResumable: false } }),
    picks ? null : items({ includeItemTypes: 'Movie,Series', sortBy: 'Random', limit: 12, imageTypes: 'Backdrop', isPlayed: false }).catch(() => ({ Items: [] }))]);
  const latest = await Promise.all(L.filter((l) => l.CollectionType !== 'boxsets').map((l) => api('/Items/Latest', { q: { ...u, parentId: l.Id, limit: 20, fields: FIELDS } }).then((r) => [l, r]).catch(() => [l, []])));
  if (!alive()) return;
  const cand = [...(rnd?.Items || []), ...latest.flatMap((x) => x[1])].filter((i) => img(i, 'back', 10));
  if (!picks) {
    const seen = new Set(), ok = cand.filter((i) => !seen.has(i.Id) && seen.add(i.Id));
    picks = [...ok.filter((i) => img(i, 'logo', 10) && i.Overview), ...ok.filter((i) => !(img(i, 'logo', 10) && i.Overview))].slice(0, 6);
    if (!picks.length && res.Items[0]) picks = [res.Items[0]];
    at = 0;
  }
  const pick = picks[at];
  el.classList.toggle('has-bill', !!pick);
  set(el, html`${pick ? billboard(keep(pick)) : html`<div class="empty"><h2>${tr('Inget att visa än')}</h2><p>${tr('Lägg in film eller serier i Jellyfin så dyker de upp här.')}</p></div>`}
    <div class="rows">${row(tr('Fortsätt titta'), res.Items, watch)}${row(tr('Nästa avsnitt'), next.Items, watch)}${latest.map(([l, r]) => row(tr('Nytt i {x}', { x: l.Name }), r, card, `#/bibliotek/${l.Id}`))}</div><div class="tail"></div>`);
  rails(el); carousel($('.bill', el));
  // Resten av raderna hämtas först när man närmar sig dem.
  const rows = $('.rows', el), tail = $('.tail', el), shown = new Set();
  const add = (title, list, more) => { if (alive() && list.length > 2) { rows.insertAdjacentHTML('beforeend', row(title, list, card, more)); rails(rows); } };
  const jobs = [
    () => items({ includeItemTypes: 'Movie,Series', isFavorite: true, sortBy: 'DateCreated', sortOrder: 'Descending', limit: 24 }).then((r) => { if (r.Items.length && alive()) { rows.insertAdjacentHTML('beforeend', row(tr('Min lista'), r.Items, card, '#/favoriter')); rails(rows); } }),
    () => api('/Movies/Recommendations', { q: { ...u, categoryLimit: 5, itemLimit: 16, fields: FIELDS } }).then((r) => r.filter((x) => /^SimilarTo/.test(x.RecommendationType) && !shown.has(x.BaselineItemName) && shown.add(x.BaselineItemName)).slice(0, 2).forEach((x) => add(tr('Eftersom du såg {x}', { x: x.BaselineItemName }), x.Items))),
    ...(await Promise.all(L.filter((l) => TYPES[l.CollectionType] && l.CollectionType !== 'boxsets').map((l) => api('/Genres', { q: { ...u, parentId: l.Id, includeItemTypes: TYPES[l.CollectionType] } }).then((g) => g.Items.sort(() => Math.random() - 0.5).slice(0, 5).map((x) => [l, x.Name])).catch(() => []))))
      .flat().sort(() => Math.random() - 0.5).map(([l, g]) => () => items({ parentId: l.Id, includeItemTypes: TYPES[l.CollectionType], genres: g, sortBy: 'Random', limit: 20 }).then((r) => add(`${g}, ${l.Name.toLocaleLowerCase(locale())}`, r.Items))),
  ];
  let busy = false;
  const more = async () => { if (busy) return; busy = true; while (jobs.length && alive() && tail.getBoundingClientRect().top < innerHeight + 700) await jobs.shift()().catch(() => {}); busy = false; if (!jobs.length) io.disconnect(); };
  const io = new IntersectionObserver((e) => { if (!alive()) return io.disconnect(); if (e[0].isIntersecting) more(); }, { rootMargin: '700px' });
  io.observe(tail);
}

/* ---------- Bibliotek ---------- */
const SORT = { ny: ['Senast tillagt', 'DateCreated,SortName', 'Descending'], namn: ['A till Ö', 'SortName', 'Ascending'], ar: ['Nyast premiär', 'PremiereDate,SortName', 'Descending'], betyg: ['Högst betyg', 'CommunityRating,SortName', 'Descending'], slump: ['Slumpa', 'Random', 'Ascending'] };
const F = {};
export async function library(el, id, alive) {
  const fav = id === 'favoriter';
  const lib = fav ? { Name: tr('Min lista') } : (await libraries()).find((l) => l.Id === id) || await getItem(id);
  const type = TYPES[lib.CollectionType] || 'Movie,Series';
  const f = F[id] ||= { sort: 'ny', genre: '', unseen: false };
  const g = fav ? { Items: [] } : await api('/Genres', { q: { ...q0(), parentId: id, includeItemTypes: type, sortBy: 'SortName' } }).catch(() => ({ Items: [] }));
  if (!alive()) return;
  set(el, html`<header class="page-h"><h1>${lib.Name}</h1><form class="filter">
    ${g.Items.length ? html`<label class="sel"><span class="sr">${tr('Genre')}</span><select name="genre"><option value="">${tr('Alla genrer')}</option>${g.Items.map((x) => html`<option ${raw(f.genre === x.Name ? 'selected' : '')}>${x.Name}</option>`)}</select>${icon('down')}</label>` : ''}
    <label class="sel"><span class="sr">${tr('Sortering')}</span><select name="sort">${Object.entries(SORT).map(([k, s]) => html`<option value="${k}" ${raw(f.sort === k ? 'selected' : '')}>${tr(s[0])}</option>`)}</select>${icon('down')}</label>
    <label class="tog"><input type="checkbox" name="unseen" ${raw(f.unseen ? 'checked' : '')}><span>${tr('Osedda')}</span></label></form></header>
    <div class="grid"></div><div class="more"></div>`);
  const grid = $('.grid', el), more = $('.more', el);
  let n = 0, total = 1, busy = false, gen = 0;
  async function page() {
    if (busy || n >= total) return; busy = true; const my = gen; set(more, loading());
    try {
      const s = SORT[f.sort];
      const r = await items({ parentId: fav ? null : id, includeItemTypes: type, sortBy: s[1], sortOrder: s[2], genres: f.genre || null, isPlayed: f.unseen ? false : null, isFavorite: fav ? true : null, startIndex: n, limit: 60 });
      if (my !== gen || !alive()) return;
      total = f.sort === 'slump' ? r.Items.length : r.TotalRecordCount; n += r.Items.length;
      grid.insertAdjacentHTML('beforeend', r.Items.map(card).join('')); set(more, '');
      if (!total) set(more, html`<div class="empty"><h2>${tr('Inget här')}</h2><p>${fav ? tr('Tryck på plustecknet på en film eller serie så hamnar den här.') : tr('Ändra filtren för att se fler titlar.')}</p></div>`);
    } catch (e) { if (my === gen) set(more, failed(e)); } finally { if (my === gen) busy = false; }
  }
  $('.filter', el).onsubmit = (e) => e.preventDefault();
  $('.filter', el).onchange = (e) => { const t = e.target; f[t.name] = t.type === 'checkbox' ? t.checked : t.value; gen++; n = 0; total = 1; busy = false; set(grid, ''); page(); };
  const io = new IntersectionObserver((e) => { if (!alive()) return io.disconnect(); if (e[0].isIntersecting) page(); }, { rootMargin: '900px' });
  await page(); io.observe(more);
}

/* ---------- Sök ---------- */
let lastQ = '', rerun;
export const query = () => lastQ;
export function setQuery(q) { lastQ = q; rerun?.(); }
export function search(el, _, alive) {
  // På datorn skriver man i menyns sökfält, på mobilen visas ett eget här.
  set(el, html`<form class="search" role="search">${icon('search')}<input type="search" placeholder="${tr('Sök film, serie eller avsnitt')}" aria-label="${tr('Sök')}" value="${lastQ}" autocomplete="off" enterkeyhint="search"></form><div class="res"></div>`);
  const inp = $('input', el), out = $('.res', el); let t, k = 0, idea;
  const run = async () => {
    const q = lastQ.trim(), my = ++k;
    try {
      if (q.length < 2) { idea ||= await items({ includeItemTypes: 'Movie,Series', sortBy: 'Random', limit: 18, isPlayed: false }); if (my === k && alive()) { set(out, html`<h2 class="res-h">${tr('Kanske något av det här?')}</h2><div class="grid">${idea.Items.map(card)}</div>`); } return; }
      const go = (type, limit) => items({ searchTerm: q, includeItemTypes: type, limit });
      const [a, b] = await Promise.all([go('Movie,Series,BoxSet', 40), go('Episode', 16)]);
      if (my !== k || !alive()) return;
      set(out, a.Items.length + b.Items.length ? html`${a.Items.length ? html`<div class="grid">${a.Items.map(card)}</div>` : ''}${row(tr('Avsnitt'), b.Items, watch)}` : html`<div class="empty"><h2>${tr('Ingen träff på ”{x}”', { x: q })}</h2><p>${tr('Testa ett kortare ord eller originaltiteln.')}</p></div>`); rails(out);
    } catch (e) { if (my === k) set(out, failed(e)); }
  };
  rerun = () => { clearTimeout(t); if (alive()) t = setTimeout(run, 200); };
  inp.oninput = () => setQuery(inp.value);
  $('form', el).onsubmit = (e) => { e.preventDefault(); inp.blur(); };
  run(); if (inp.offsetParent) inp.focus();
}

/* ---------- Titel, öppnas ovanpå sidan ---------- */
export async function detail(el, id, alive) {
  const pre = known.get(id);
  // Visa det vi redan vet direkt, resten fylls i när servern svarat.
  set(el, html`<div class="d-hero">${pre ? pic(img(pre, 'back', 1280)) : ''}<div class="d-t">${pre && pre.Type !== 'Episode' ? logo(pre, 'h2') : ''}</div></div>${loading()}`);
  const i = keep(await getItem(id)), ser = i.Type === 'Series', coll = ['BoxSet', 'Folder', 'CollectionFolder'].includes(i.Type), q = q0();
  const [seasons, next, sim, kids] = await Promise.all([
    ser ? api(`/Shows/${id}/Seasons`, { q: { ...q, isMissing: false } }).then((r) => r.Items) : [],
    ser ? api('/Shows/NextUp', { q: { ...q, seriesId: id, limit: 1, enableResumable: true } }).then((r) => r.Items[0]).catch(() => null) : null,
    coll || i.Type === 'Episode' ? [] : api(`/Items/${id}/Similar`, { q: { ...q, limit: 12, fields: FIELDS } }).then((r) => r.Items).catch(() => []),
    coll ? items({ parentId: id, recursive: false, sortBy: 'PremiereDate,SortName' }).then((r) => r.Items) : []]);
  if (!alive()) return;
  const p = ser ? next || i : i, pos = startOf(p), by = (t) => (i.People || []).filter((x) => x.Type === t).map((x) => x.Name), cast = by('Actor'), dir = by('Director');
  const vs = i.MediaStreams?.find((s) => s.Type === 'Video'), hd = vs ? (vs.Width > 3000 ? '4K' : vs.Width > 1800 ? 'Full HD' : vs.Width > 1200 ? 'HD' : '') : '';
  set(el, html`<div class="d-hero">${pic(img(i, 'back', 1280) || img(i, 'still', 1280) || img(i, 'poster', 900))}<div class="d-t">${logo(i, 'h2')}
      ${pos ? html`<div class="prog"><span class="bar"><i style="width:${(pos / p.RunTimeTicks * 100).toFixed(1)}%"></i></span><small>${tr('{x} kvar', { x: runtime(p.RunTimeTicks - pos) })}</small></div>` : ''}
      <div class="acts">${coll ? '' : act.play(p, `${pos ? tr('Fortsätt') : tr('Spela')}${ser && p.Type === 'Episode' ? ` ${epCode(p)}` : ''}`)}${pos ? html`<button class="btn" data-play="${p.Id}" data-start="0">${icon('back10')}${tr('Från början')}</button>` : ''}${act.list(i)}${act.seen(i)}${act.save(i)}</div></div></div>
    <div class="d-b"><div class="d-c"><div>${facts(i, seasons.length, true)}${i.Type === 'Episode' ? html`<h3 class="ep-h">${epCode(i)} ${i.Name}</h3>` : ''}<p class="plot">${i.Overview || tr('Beskrivning saknas.')}</p></div>
      <dl>${cast.length ? html`<dt>${tr('Medverkande')}</dt><dd>${cast.slice(0, 4).join(', ')}</dd>` : ''}${i.Genres?.length ? html`<dt>${tr('Genre')}</dt><dd>${i.Genres.join(', ')}</dd>` : ''}${dir.length ? html`<dt>${tr('Regi')}</dt><dd>${dir.slice(0, 3).join(', ')}</dd>` : ''}${hd ? html`<dt>${tr('Bild')}</dt><dd>${hd}</dd>` : ''}${i.Type === 'Episode' ? html`<dt>${tr('Serie')}</dt><dd><a href="#/titel/${i.SeriesId}">${i.SeriesName}</a></dd>` : ''}</dl></div>
    ${ser && seasons.length ? html`<section class="eps"><header><h3>${tr('Avsnitt')}</h3>${seasons.length > 1 ? html`<label class="sel"><span class="sr">${tr('Säsong')}</span><select>${seasons.map((s) => html`<option value="${s.Id}">${s.Name}</option>`)}</select>${icon('down')}</label>` : html`<span class="one">${seasons[0].Name}</span>`}<button class="rb" data-dls="${i.Id}" aria-label="${tr('Ladda ner säsongen')}" title="${tr('Ladda ner säsongen')}">${icon('down2')}</button></header><ol></ol></section>` : ''}
    ${coll ? html`<section><h3>${tr('I samlingen')}</h3><div class="grid">${kids.map(card)}</div></section>` : ''}
    ${sim.length ? html`<section><h3>${tr('Liknande')}</h3><div class="grid">${sim.map(card)}</div></section>` : ''}
    ${cast.length > 4 ? html`<section class="about"><h3>${tr('Om {x}', { x: titleOf(i) })}</h3><p><span>${tr('Medverkande')}</span> ${(i.People || []).filter((x) => x.Type === 'Actor').slice(0, 20).map((x) => x.Role ? `${x.Name} (${x.Role})` : x.Name).join(', ')}</p></section>` : ''}</div>`);
  if (!ser || !seasons.length) return;
  const ol = $('.eps ol', el), sel = $('.eps select', el);
  const show = async (sid) => {
    const sb = $('[data-dls]', el); sb.dataset.season = sid; sb.dataset.label = `${i.Name}, ${seasons.find((s) => s.Id === sid)?.Name}`;
    set(ol, loading());
    const r = await api(`/Shows/${id}/Episodes`, { q: { ...q, seasonId: sid, isMissing: false, fields: FIELDS } }).catch((e) => e);
    if (!alive() || sel && sel.value !== sid) return;
    if (r instanceof Error) return set(ol, failed(r));
    set(ol, html`${r.Items.map((e) => html`<li class="${next?.Id === e.Id ? 'cur' : ''}"><span class="n">${e.IndexNumber}</span><button class="pic" data-play="${e.Id}" data-start="${startOf(e)}" aria-label="${tr('Spela {x}', { x: e.Name })}">${pic(img(e, 'still', 420) || img(i, 'back', 420))}<span class="go">${icon('play')}</span>${bar(e)}</button><div class="x"><div class="xh"><b>${e.Name}</b><small>${runtime(e.RunTimeTicks)}</small></div><p>${e.Overview}</p></div><div class="xa">${act.seen(e)}${act.save(e)}</div></li>`)}`);
  };
  const first = (seasons.find((s) => s.Id === next?.SeasonId) || seasons.find((s) => s.IndexNumber > 0) || seasons[0]).Id;
  if (sel) { sel.value = first; sel.onchange = () => show(sel.value); } show(first);
}

/* ---------- Förhandsvisning när man håller muspekaren på ett kort ---------- */
export const preview = (i) => { const s = i.Type === 'Episode' ? 0 : i.ChildCount; return html`<a class="pic" href="#/titel/${pageOf(i)}" tabindex="-1">${art(i, 640)}${bar(i)}</a><div class="pop-b"><div class="acts">${html`<button class="rb lit" data-play="${i.Id}" data-start="${startOf(i)}" aria-label="${tr('Spela')}" title="${tr('Spela')}">${icon('play')}</button>`}${act.list(i)}${act.seen(i)}<a class="rb end" href="#/titel/${pageOf(i)}" aria-label="${tr('Mer info')}" title="${tr('Mer info')}">${icon('down')}</a></div>${i.Type === 'Episode' ? html`<b>${epCode(i)} ${i.Name}</b>` : ''}${facts(i, i.Type === 'Series' ? s : 0)}<p class="gen">${(i.Genres || []).slice(0, 3).map((g) => html`<span>${g}</span>`)}</p></div>`; };

/* ---------- Server ---------- */
const num = (n) => (n || 0).toLocaleString(locale());
const ago = (d) => { const m = Math.round((Date.now() - new Date(d)) / 6e4), h = Math.round(m / 60), D = Math.round(m / 1440); return m < 1 ? tr('nyss') : m < 60 ? tr('för {x} min sedan', { x: m }) : m < 1440 ? tr('för {x} tim sedan', { x: h }) : D === 1 ? tr('för {x} dag sedan', { x: D }) : tr('för {x} dagar sedan', { x: D }); };
export async function server(el, _, alive) {
  if (!store.admin) return set(el, html`<header class="page-h"><h1>Server</h1></header><div class="empty"><h2>${tr('Kräver administratör')}</h2><p>${tr('Logga in med ett Jellyfin-konto som är administratör för att styra servern.')}</p></div>`);
  set(el, loading());
  const [inf, cnt] = await Promise.all([api('/System/Info'), api('/Items/Counts', { q: { userId: uid() } })]);
  if (!alive()) return;
  set(el, html`<header class="page-h"><h1>${inf.ServerName}</h1><span class="count">Jellyfin ${inf.Version}</span></header>
    <p class="lead">${tr('{f} filmer, {s} serier och {e} avsnitt.', { f: num(cnt.MovieCount), s: num(cnt.SeriesCount), e: num(cnt.EpisodeCount) })}</p>
    <div class="row"><button class="btn play" data-s="scan">${icon('refresh')}${tr('Sök efter nya filer')}</button><button class="btn" data-s="restart">${tr('Starta om Jellyfin')}</button></div>
    <section class="panel"><h2>${tr('Tittar just nu')}</h2><div class="now"></div></section><section class="panel"><h2>${tr('Schemalagda jobb')}</h2><div class="tasks"></div></section>`);
  const tick = async () => {
    if (!alive()) return;
    if (!document.hidden) try {
      const [s, t] = await Promise.all([api('/Sessions', { q: { activeWithinSeconds: 900 } }), api('/ScheduledTasks', { q: { isHidden: false } })]);
      if (!alive()) return;
      const on = s.filter((x) => x.NowPlayingItem);
      set($('.now', el), on.length ? html`${on.map((x) => html`<div class="line">${pic(img(x.NowPlayingItem, 'poster', 120) || img(x.NowPlayingItem, 'still', 120))}<div><b>${titleOf(x.NowPlayingItem)}</b><small>${tr('{u} på {d}', { u: x.UserName, d: x.DeviceName })}${x.PlayState?.IsPaused ? tr(', pausad') : ''}</small><small class="${x.TranscodingInfo && !x.TranscodingInfo.IsVideoDirect ? 'warn' : ''}">${!x.TranscodingInfo ? tr('Spelas direkt') : x.TranscodingInfo.IsVideoDirect ? tr('Packas om, bilden är orörd') : x.TranscodingInfo.Framerate ? tr('Bilden kodas om i {x} bilder/s', { x: Math.round(x.TranscodingInfo.Framerate) }) : tr('Bilden kodas om')}</small></div></div>`)}` : html`<p class="hint">${tr('Ingen tittar på något.')}</p>`);
      t.sort((a, b) => (b.State !== 'Idle') - (a.State !== 'Idle') || a.Name.localeCompare(b.Name, 'sv'));
      if (!$('.tasks :focus', el)) set($('.tasks', el), html`${t.map((x) => html`<div class="line"><div><b>${x.Name}</b><small>${x.State === 'Running' ? tr('Kör, {x} %', { x: Math.round(x.CurrentProgressPercentage || 0) }) : x.State === 'Cancelling' ? tr('Avbryter') : x.LastExecutionResult ? `${{ Completed: tr('Klar'), Failed: tr('Misslyckades'), Cancelled: tr('Avbröts'), Aborted: tr('Avbröts') }[x.LastExecutionResult.Status] || ''} ${ago(x.LastExecutionResult.EndTimeUtc)}` : tr('Har inte körts')}</small>${x.State === 'Running' ? html`<span class="bar"><i style="width:${x.CurrentProgressPercentage || 0}%"></i></span>` : ''}</div><button class="btn sm" data-task="${x.Id}" data-on="${x.State === 'Idle' ? '' : 1}">${x.State === 'Idle' ? tr('Kör') : tr('Avbryt')}</button></div>`)}`);
    } catch {}
    setTimeout(tick, 3000);
  };
  tick();
  el.onclick = async (e) => {
    const b = e.target.closest('[data-s],[data-task]'); if (!b || !alive()) return;
    try {
      if (b.dataset.task) { await api(`/ScheduledTasks/Running/${b.dataset.task}`, { method: b.dataset.on ? 'DELETE' : 'POST' }); b.blur(); toast(b.dataset.on ? tr('Avbryter jobbet') : tr('Jobbet startat')); }
      if (b.dataset.s === 'scan') { await post('/Library/Refresh'); toast(tr('Söker efter nya filer')); }
      if (b.dataset.s === 'restart' && await confirmSheet(tr('Starta om Jellyfin?'), tr('All uppspelning avbryts och servern är borta i någon minut.'), tr('Starta om'))) { await post('/System/Restart'); toast(tr('Jellyfin startar om')); }
    } catch (x) { toast(x.message, true); }
  };
}
export { CFG };
