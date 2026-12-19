import { tr, locale } from './lang.js';
import { api, items, item as getItem, uid, img, store, FIELDS, post, CFG } from './api.js';
import { html, raw, $, set, icon, clock, runtime, epCode, titleOf, subOf, toast, confirmSheet } from './util.js';

const pct = (i) => i.UserData?.PlayedPercentage || (i.RunTimeTicks && i.UserData?.PlaybackPositionTicks ? i.UserData.PlaybackPositionTicks / i.RunTimeTicks * 100 : 0);
const pic = (src, alt = '') => src ? html`<img src="${src}" alt="${alt}" loading="lazy" decoding="async">` : '';
const bar = (i) => { const p = pct(i); return p > 0 && p < 100 ? html`<span class="bar"><i style="width:${p.toFixed(1)}%"></i></span>` : ''; };
const badge = (i) => i.UserData?.UnplayedItemCount ? html`<span class="badge" title="${tr('Osedda avsnitt')}">${i.UserData.UnplayedItemCount}</span>` : i.UserData?.Played ? html`<span class="badge seen" title="${tr('Sedd')}">${icon('check')}</span>` : '';

export const poster = (i) => { const id = i.Type === 'Episode' && i.SeriesId ? i.SeriesId : i.Id; return html`<div class="poster"><a href="#/titel/${id}"><span class="pic">${pic(img(i, 'poster', 340)) || html`<em>${i.Name}</em>`}${badge(i)}${bar(i)}</span><b>${titleOf(i)}</b><small>${i.Type === 'Episode' ? epCode(i) : i.ProductionYear || ''}</small></a><button class="go" data-play="${i.Id}" data-start="${i.UserData?.PlaybackPositionTicks || 0}" aria-label="${tr('Spela {x}', { x: titleOf(i) })}" title="${tr('Spela')}">${icon('play')}</button></div>`; };
export const wide = (i) => html`<div class="wide"><button class="pic" data-play="${i.Id}" data-start="${i.UserData?.PlaybackPositionTicks || 0}" aria-label="${tr('Spela {x}', { x: titleOf(i) })}">${pic(img(i, 'wide', 560)) || html`<em>${i.Name}</em>`}<span class="go">${icon('play')}</span>${bar(i)}</button><a href="#/titel/${i.Id}"><b>${titleOf(i)}</b><small>${subOf(i)}</small></a></div>`;
const row = (title, list, card, more) => list?.length ? html`<section class="row-s"><h2>${more ? html`<a href="${more}">${title}${icon('right')}</a>` : title}</h2><div class="strip ${card === wide ? 'w' : ''}">${list.map(card)}</div></section>` : '';
const loading = () => html`<div class="load" role="status"><span class="spin"></span><span class="sr">${tr('Laddar')}</span></div>`;
export const failed = (e) => html`<div class="empty"><h2>${tr('Det gick inte att ladda')}</h2><p>${e.message}</p><button class="btn lit" data-act="reload">${tr('Försök igen')}</button></div>`;

let libs;
export const resetLibs = () => { libs = null; };
export async function libraries() {
  libs ||= (await api('/UserViews', { q: { userId: uid() } })).Items.filter((l) => !['music', 'books', 'livetv', 'playlists', 'musicvideos'].includes(l.CollectionType));
  return libs;
}
const TYPES = { movies: 'Movie', tvshows: 'Series', boxsets: 'BoxSet' };

/* ---------- Hem ---------- */
export async function home(el) {
  set(el, loading());
  const u = { userId: uid() };
  const [L, res, next] = await Promise.all([libraries(),
    api('/UserItems/Resume', { q: { ...u, limit: 14, mediaTypes: 'Video', fields: FIELDS } }),
    api('/Shows/NextUp', { q: { ...u, limit: 14, fields: FIELDS, enableResumable: false } })]);
  const latest = await Promise.all(L.filter((l) => l.CollectionType !== 'boxsets').map((l) => api('/Items/Latest', { q: { ...u, parentId: l.Id, limit: 18, fields: FIELDS } }).then((r) => [l, r]).catch(() => [l, []])));
  // Upp till fem titlar turas om högst upp: det du håller på med först, sedan det nyaste.
  const seen = new Set(), feat = [...res.Items.slice(0, 2), ...next.Items.slice(0, 1), ...latest.flatMap((x) => x[1].slice(0, 2))].filter((i) => img(i, 'back', 1920) && !seen.has(titleOf(i)) && seen.add(titleOf(i))).slice(0, 5);
  const slide = (h, k) => { const left = h.UserData?.PlaybackPositionTicks || 0; return html`<div class="slide ${k ? '' : 'on'}" ${raw(k ? 'inert' : '')}><div class="bg">${pic(img(h, 'back', 1920))}</div><div class="hero-t">${k ? html`<h2>${titleOf(h)}</h2>` : html`<h1>${titleOf(h)}</h1>`}
      <p>${h.Type === 'Episode' ? subOf(h) : h.Overview}</p>
      <div class="row"><button class="btn lit big" data-play="${h.Id}" data-start="${left}">${icon('play')}${left ? tr('Fortsätt titta') : tr('Spela')}</button><a class="btn big" href="#/titel/${h.Id}">${h.Type === 'Episode' ? tr('Om avsnittet') : h.Type === 'Series' ? tr('Om serien') : tr('Om filmen')}</a></div>
      <span class="left">${left ? tr('{x} kvar', { x: runtime(h.RunTimeTicks - left) }) : ''}</span></div></div>`; };
  set(el, html`
    ${feat.length ? html`<section class="hero" aria-label="${tr('Utvalt')}">${feat.map(slide)}${feat.length > 1 ? html`<div class="pips">${feat.map((h, k) => html`<button data-k="${k}" aria-label="${tr('Visa {x}', { x: titleOf(h) })}" aria-pressed="${String(!k)}"><i></i></button>`)}</div>` : ''}</section>` : html`<div class="empty"><h2>${tr('Inget att visa än')}</h2><p>${tr('Lägg in film eller serier i Jellyfin så dyker de upp här.')}</p></div>`}
    ${L.length > 2 ? html`<nav class="chips libs" aria-label="${tr('Fler bibliotek')}">${L.slice(2).map((l) => html`<a class="chip" href="#/bibliotek/${l.Id}">${l.Name}</a>`)}</nav>` : ''}
    ${row(tr('Fortsätt titta'), res.Items, wide)}
    ${row(tr('Nästa avsnitt'), next.Items, wide)}
    ${latest.map(([l, r]) => row(tr('Nytt i {x}', { x: l.Name }), r, poster, `#/bibliotek/${l.Id}`))}`);
  el.classList.toggle('has-hero', !!feat.length);
  const pips = [...el.querySelectorAll('.pips button')], sl = [...el.querySelectorAll('.slide')];
  const show = (k) => sl.forEach((x, n) => { const on = n === k; x.classList.toggle('was', x.classList.contains('on') && !on); x.classList.toggle('on', on); x.inert = !on; pips[n].setAttribute('aria-pressed', on); });
  pips.forEach((b, k) => {
    b.onclick = () => { $('.hero', el).classList.add('still'); show(k); }; // eget val stoppar bildspelet
    $('i', b).onanimationend = () => show((k + 1) % sl.length); // mätaren i knappen är också klockan
  });
}

/* ---------- Bibliotek ---------- */
const SORT = { ny: ['Senast tillagt', 'DateCreated,SortName', 'Descending'], namn: ['A till Ö', 'SortName', 'Ascending'], ar: ['Nyast premiär', 'PremiereDate,SortName', 'Descending'], betyg: ['Högst betyg', 'CommunityRating,SortName', 'Descending'], slump: ['Slumpa', 'Random', 'Ascending'] };
const F = {};
export async function library(el, id, alive) {
  const fav = id === 'favoriter';
  const lib = fav ? { Name: tr('Favoriter') } : (await libraries()).find((l) => l.Id === id) || await getItem(id);
  const type = TYPES[lib.CollectionType] || 'Movie,Series';
  const f = F[id] ||= { sort: 'ny', genre: '', unseen: false, fav: false };
  const g = fav ? { Items: [] } : await api('/Genres', { q: { userId: uid(), parentId: id, includeItemTypes: type, sortBy: 'SortName' } }).catch(() => ({ Items: [] }));
  if (!alive()) return;
  set(el, html`<header class="page-h"><h1>${lib.Name}</h1><span class="count"></span></header>
    <form class="filter"><label><span class="sr">${tr('Sortering')}</span><select name="sort">${Object.entries(SORT).map(([k, s]) => html`<option value="${k}" ${raw(f.sort === k ? 'selected' : '')}>${tr(s[0])}</option>`)}</select></label>
    ${g.Items.length ? html`<label><span class="sr">${tr('Genre')}</span><select name="genre"><option value="">${tr('Alla genrer')}</option>${g.Items.map((x) => html`<option ${raw(f.genre === x.Name ? 'selected' : '')}>${x.Name}</option>`)}</select></label>` : ''}
    <label class="chk"><input type="checkbox" name="unseen" ${raw(f.unseen ? 'checked' : '')}><span>${tr('Osedda')}</span></label>${fav ? '' : html`<label class="chk"><input type="checkbox" name="fav" ${raw(f.fav ? 'checked' : '')}><span>${tr('Favoriter')}</span></label>`}</form>
    <div class="grid"></div><div class="more"></div>`);
  const grid = $('.grid', el), more = $('.more', el);
  let n = 0, total = 1, busy = false, gen = 0;
  async function page() {
    if (busy || n >= total) return; busy = true; const my = gen; set(more, loading());
    try {
      const s = SORT[f.sort];
      const r = await items({ parentId: fav ? null : id, includeItemTypes: type, sortBy: s[1], sortOrder: s[2], genres: f.genre || null, isPlayed: f.unseen ? false : null, isFavorite: fav || f.fav ? true : null, startIndex: n, limit: 60 });
      if (my !== gen || !alive()) return;
      total = f.sort === 'slump' ? r.Items.length : r.TotalRecordCount; n += r.Items.length;
      grid.insertAdjacentHTML('beforeend', r.Items.map(poster).join('')); set(more, '');
      $('.count', el).textContent = `${total} ${total === 1 ? tr('titel') : tr('titlar')}`;
      if (!total) set(more, html`<div class="empty"><h2>${tr('Inget här')}</h2><p>${fav ? tr('Tryck på hjärtat på en film eller serie så hamnar den här.') : tr('Ändra filtren för att se fler titlar.')}</p></div>`);
    } catch (e) { if (my === gen) set(more, failed(e)); } finally { if (my === gen) busy = false; }
  }
  $('.filter', el).onsubmit = (e) => e.preventDefault();
  $('.filter', el).onchange = (e) => { const t = e.target; f[t.name] = t.type === 'checkbox' ? t.checked : t.value; gen++; n = 0; total = 1; busy = false; set(grid, ''); page(); };
  const io = new IntersectionObserver((e) => { if (!alive()) return io.disconnect(); if (e[0].isIntersecting) page(); }, { rootMargin: '900px' });
  await page(); io.observe(more);
}

/* ---------- Sök ---------- */
let lastQ = '', rerun;
export function setQuery(q) { lastQ = q; rerun?.(); }
export function search(el, _, alive) {
  // På datorn skriver man i menyns sökfält, på mobilen visas ett eget här.
  set(el, html`<form class="search" role="search">${icon('search')}<input type="search" placeholder="${tr('Sök film, serie eller avsnitt')}" aria-label="${tr('Sök')}" value="${lastQ}" autocomplete="off" enterkeyhint="search"></form><div class="res"></div>`);
  const inp = $('input', el), out = $('.res', el), top = $('.qs input'); let t, k = 0;
  const run = async () => {
    const q = lastQ.trim(), my = ++k;
    if (q.length < 2) return set(out, html`<p class="hint">${tr('Skriv minst två tecken.')}</p>`);
    try {
      const go = (type, limit) => items({ searchTerm: q, includeItemTypes: type, limit });
      const [a, b] = await Promise.all([go('Movie,Series,BoxSet', 40), go('Episode', 16)]);
      if (my !== k || !alive()) return;
      set(out, a.Items.length + b.Items.length ? html`${a.Items.length ? html`<div class="grid">${a.Items.map(poster)}</div>` : ''}${row(tr('Avsnitt'), b.Items, wide)}` : html`<div class="empty"><h2>${tr('Ingen träff på ”{x}”', { x: q })}</h2><p>${tr('Testa ett kortare ord eller originaltiteln.')}</p></div>`);
    } catch (e) { if (my === k) set(out, failed(e)); }
  };
  rerun = () => { clearTimeout(t); if (alive()) t = setTimeout(run, 220); };
  inp.oninput = () => setQuery(inp.value);
  $('form', el).onsubmit = (e) => { e.preventDefault(); inp.blur(); run(); };
  if (top) top.value = lastQ;
  run(); if (inp.offsetParent) inp.focus(); else if (document.activeElement !== top) top?.focus();
}

/* ---------- Titel ---------- */
export async function detail(el, id, alive) {
  set(el, loading());
  let i = await getItem(id);
  const eps = i.Type === 'Series', coll = i.Type === 'BoxSet' || i.Type === 'Folder' || i.Type === 'CollectionFolder';
  const q = { userId: uid() };
  const [seasons, next, sim, kids] = await Promise.all([
    eps ? api(`/Shows/${id}/Seasons`, { q: { ...q, isMissing: false } }).then((r) => r.Items) : [],
    eps ? api('/Shows/NextUp', { q: { ...q, seriesId: id, limit: 1, enableResumable: true } }).then((r) => r.Items[0]).catch(() => null) : null,
    coll || i.Type === 'Episode' ? [] : api(`/Items/${id}/Similar`, { q: { ...q, limit: 14, fields: FIELDS } }).then((r) => r.Items).catch(() => []),
    coll ? items({ parentId: id, recursive: false, sortBy: 'PremiereDate,SortName' }).then((r) => r.Items) : []]);
  if (!alive()) return;
  const p = eps ? next : i, pos = p?.UserData?.PlaybackPositionTicks || 0, u = i.UserData || {};
  const dir = (i.People || []).filter((x) => x.Type === 'Director').map((x) => x.Name).slice(0, 3);
  const cast = (i.People || []).filter((x) => x.Type === 'Actor' || x.Type === 'GuestStar').slice(0, 16);
  const vs = i.MediaStreams?.find((s) => s.Type === 'Video');
  const meta = [i.ProductionYear, runtime(i.RunTimeTicks && !eps ? i.RunTimeTicks : 0), eps && seasons.length ? `${seasons.length} ${seasons.length === 1 ? tr('säsong') : tr('säsonger')}` : '', i.OfficialRating, vs ? (vs.Width > 3000 ? '4K' : vs.Width > 1800 ? '1080p' : vs.Width > 1200 ? '720p' : '') : ''].filter(Boolean);
  set(el, html`<article class="title"><div class="back">${pic(img(i, 'back', 1920))}</div>
    <div class="t-main"><div class="t-poster">${pic(img(i, 'poster', 520), '') || html`<em>${i.Name}</em>`}</div><div class="t-info">
      ${i.Type === 'Episode' ? html`<a class="up" href="#/titel/${i.SeriesId}">${i.SeriesName}</a>` : ''}
      <h1>${i.Name}</h1>
      <ul class="meta">${i.Type === 'Episode' ? html`<li>${tr('Säsong {s}, avsnitt {e}', { s: i.ParentIndexNumber, e: i.IndexNumber })}</li>` : ''}${meta.map((m) => html`<li>${m}</li>`)}${i.CommunityRating ? html`<li>${tr('Betyg {x}', { x: i.CommunityRating.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</li>` : ''}</ul>
      <div class="row acts"><button class="btn lit big" data-play="${p?.Id || i.Id}" data-start="${pos}">${icon('play')}${pos ? tr('Fortsätt') : tr('Spela')}${eps && p ? ` ${epCode(p)}` : pos ? ` ${tr('från {x}', { x: clock(pos) })}` : ''}</button>
        ${pos ? html`<button class="btn big" data-play="${p.Id}" data-start="0">${tr('Från början')}</button>` : ''}
        <button class="btn sq" data-act="seen" aria-pressed="${String(!!u.Played)}" title="${tr('Markera som sedd')}" aria-label="${tr('Markera som sedd')}">${icon('check')}</button>
        <button class="btn sq" data-act="fav" aria-pressed="${String(!!u.IsFavorite)}" title="${tr('Favorit')}" aria-label="${tr('Favorit')}">${icon('heart')}</button></div>
      <p class="plot">${i.Overview}</p>
      <dl>${i.Genres?.length ? html`<dt>${tr('Genre')}</dt><dd>${i.Genres.join(', ')}</dd>` : ''}${dir.length ? html`<dt>${tr('Regi')}</dt><dd>${dir.join(', ')}</dd>` : ''}</dl></div></div>
    ${eps && seasons.length ? html`<section class="eps"><div class="chips" role="group" aria-label="${tr('Säsonger')}">${seasons.map((s) => html`<button class="chip" data-season="${s.Id}">${s.Name}</button>`)}</div><ol class="ep-l"></ol></section>` : ''}
    ${coll ? html`<div class="grid in">${kids.map(poster)}</div>` : ''}
    ${cast.length ? html`<section class="row-s"><h2>${tr('Medverkande')}</h2><div class="strip cast">${cast.map((c) => html`<div class="actor"><span class="pic">${pic(img({ Id: c.Id, ImageTags: c.PrimaryImageTag ? { Primary: c.PrimaryImageTag } : {} }, 'poster', 200)) || icon('user')}</span><b>${c.Name}</b><small>${c.Role}</small></div>`)}</div></section>` : ''}
    ${row(tr('Liknande'), sim, poster)}</article>`);

  const flag = async (b, path, key) => {
    const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); b.classList.add('pop');
    try { await api(`/${path}/${id}`, { method: on ? 'POST' : 'DELETE', q }); toast(key === 'fav' ? (on ? tr('Tillagd i favoriter') : tr('Borttagen från favoriter')) : on ? tr('Markerad som sedd') : tr('Markerad som osedd')); }
    catch (e) { b.setAttribute('aria-pressed', !on); toast(e.message, true); }
  };
  $('[data-act=seen]', el).onclick = (e) => flag(e.currentTarget, 'UserPlayedItems', 'seen');
  $('[data-act=fav]', el).onclick = (e) => flag(e.currentTarget, 'UserFavoriteItems', 'fav');

  if (eps && seasons.length) {
    const ol = $('.ep-l', el);
    const show = async (sid) => {
      el.querySelectorAll('[data-season]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.season === sid));
      set(ol, loading());
      const r = await api(`/Shows/${id}/Episodes`, { q: { ...q, seasonId: sid, isMissing: false, fields: FIELDS } }).catch((e) => e);
      if (!alive() || $('[data-season][aria-pressed=true]', el)?.dataset.season !== sid) return;
      if (r instanceof Error) return set(ol, failed(r));
      set(ol, html`${r.Items.map((e) => html`<li class="ep"><button class="pic" data-play="${e.Id}" data-start="${e.UserData?.PlaybackPositionTicks || 0}" aria-label="${tr('Spela {x}', { x: e.Name })}">${pic(img(e, 'wide', 420))}<span class="go">${icon('play')}</span>${badge(e)}${bar(e)}</button><div><a href="#/titel/${e.Id}"><b>${e.IndexNumber}. ${e.Name}</b></a><small>${runtime(e.RunTimeTicks)}</small><p>${e.Overview}</p></div></li>`)}`);
    };
    el.querySelectorAll('[data-season]').forEach((b) => { b.onclick = () => show(b.dataset.season); });
    show((seasons.find((s) => s.Id === next?.SeasonId) || seasons.find((s) => s.IndexNumber > 0) || seasons[0]).Id);
  }
}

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
    <div class="row"><button class="btn lit" data-s="scan">${icon('refresh')}${tr('Sök efter nya filer')}</button><button class="btn" data-s="restart">${tr('Starta om Jellyfin')}</button></div>
    <section class="panel"><h2>${tr('Tittar just nu')}</h2><div class="now"></div></section><section class="panel"><h2>${tr('Schemalagda jobb')}</h2><div class="tasks"></div></section>`);
  const tick = async () => {
    if (!alive()) return;
    if (!document.hidden) try {
      const [s, t] = await Promise.all([api('/Sessions', { q: { activeWithinSeconds: 900 } }), api('/ScheduledTasks', { q: { isHidden: false } })]);
      if (!alive()) return;
      const on = s.filter((x) => x.NowPlayingItem);
      set($('.now', el), on.length ? html`${on.map((x) => html`<div class="line">${pic(img(x.NowPlayingItem, 'poster', 120))}<div><b>${titleOf(x.NowPlayingItem)}</b><small>${tr('{u} på {d}', { u: x.UserName, d: x.DeviceName })}${x.PlayState?.IsPaused ? tr(', pausad') : ''}</small><small class="${x.TranscodingInfo && !x.TranscodingInfo.IsVideoDirect ? 'warn' : ''}">${!x.TranscodingInfo ? tr('Spelas direkt') : x.TranscodingInfo.IsVideoDirect ? tr('Packas om, bilden är orörd') : x.TranscodingInfo.Framerate ? tr('Bilden kodas om i {x} bilder/s', { x: Math.round(x.TranscodingInfo.Framerate) }) : tr('Bilden kodas om')}</small></div></div>`)}` : html`<p class="hint">${tr('Ingen tittar på något.')}</p>`);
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
