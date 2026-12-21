import { tr, ui, saveUi, LANGS } from './lang.js';
import { store, save, api, post, base, whenAuthLost, finishLogin, logout, item as getItem, resolvePlay, img, isPhone, CFG, DEMO } from './api.js';
import { html, raw, $, $$, set, icon, clock, ends, titleOf, subOf, toast, sheet, TICK } from './util.js';
import * as V from './views.js';
import * as R from './remote.js';
import { cast } from './cast.js';
import * as P from './player.js';
import { download, downloadSeason, downloadsPage, downloads } from './download.js';

const root = $('#app');
let navId = 0, frame, dockKey = '';

/* ---------- Inloggning ---------- */
function login(note) {
  P.active() && P.close(); R.hangup(); frame?.remove(); frame = null; document.body.className = 'out';
  set(root, html`<main class="login"><img class="splash" src="${base()}/Branding/Splashscreen" alt="" data-splash><h1 class="brand">Akeflix</h1>${note ? html`<p class="hint">${note}</p>` : ''}
    <form><label>${tr('Användarnamn')}<input name="u" autocomplete="username" autocapitalize="none" required></label><label>${tr('Lösenord')}<input name="p" type="password" autocomplete="current-password"></label>
    <button class="btn play">${tr('Logga in')}</button><p class="err" role="alert"></p></form>
    <button class="btn" data-l="quick" hidden>${tr('Logga in med snabbkod')}</button><div class="qc"></div>
    <details><summary>${tr('Serveradress')}</summary><label>${tr('Adress till Jellyfin')}<input name="srv" inputmode="url" placeholder="${base()}" value="${store.server || ''}"></label><p class="hint">${tr('Lämna tomt för att använda samma adress som appen.')}</p></details><button class="ib look" data-act="look" aria-label="${tr('Utseende')}, ${tr('Språk')}">${icon('palette')}</button></main>`);
  const sp = $('[data-splash]', root); sp.onerror = () => sp.remove(); // Jellyfins egen startbild, om den är påslagen
  const form = $('form', root), err = $('.err', root), quick = $('[data-l=quick]', root), srv = $('[name=srv]', root);
  const done = async (r) => { await finishLogin(r); location.hash = '#/'; start(); };
  const probe = () => api('/QuickConnect/Enabled').then((x) => { quick.hidden = x !== true; err.textContent = ''; }).catch((e) => { err.textContent = e.message; });
  srv.onchange = () => { const s = srv.value.trim().replace(/\/+$/, ''); save({ server: s ? (/^https?:/.test(s) ? s : 'https://' + s) : null }); if (location.protocol === 'https:' && /^http:/.test(store.server || '')) { err.textContent = tr('Adressen måste börja med https när appen körs på https.'); return; } probe(); };
  form.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = ''; const b = $('button', form); b.disabled = true;
    try { await done(await post('/Users/AuthenticateByName', { Username: form.u.value.trim(), Pw: form.p.value })); }
    catch (x) { err.textContent = x.status === 401 ? tr('Fel användarnamn eller lösenord.') : x.message; b.disabled = false; }
  };
  quick.onclick = async () => {
    quick.hidden = true; const box = $('.qc', root);
    try {
      const q = await post('/QuickConnect/Initiate');
      set(box, html`<b>${q.Code}</b><p>${tr('Öppna Jellyfin där du redan är inloggad, gå till din profil och Snabbkoppling, och skriv in koden.')}</p>`);
      const wait = async () => {
        if (!box.isConnected) return;
        const s = await api('/QuickConnect/Connect', { q: { secret: q.Secret } });
        if (s.Authenticated) return done(await post('/Users/AuthenticateWithQuickConnect', { Secret: q.Secret }));
        setTimeout(() => wait().catch(expired), 2500);
      };
      const expired = () => { set(box, ''); quick.hidden = false; err.textContent = tr('Koden har gått ut. Skapa en ny.'); };
      wait().catch(expired);
    } catch (x) { err.textContent = x.message; quick.hidden = false; }
  };
  probe();
}
whenAuthLost(async () => { await logout(true); login(tr('Du har loggats ut. Logga in igen.')); });

/* ---------- Skal ---------- */
async function start(stay) {
  if (!store.token) return login();
  document.body.className = ''; V.resetLibs(); V.known.clear(); dockKey = ''; here = shown = '';
  set(root, html`<header class="top"><a class="brand" href="#/">Akeflix</a><nav class="nav" aria-label="${tr('Meny')}"></nav>
    <form class="qs" role="search"><button type="button" class="ib" data-act="search" aria-label="${tr('Sök')}">${icon('search')}</button><input type="search" placeholder="${tr('Film, serie, avsnitt')}" aria-label="${tr('Sök')}" autocomplete="off" tabindex="-1"></form>
    <button class="dev" data-act="devices"></button><button class="me" data-act="me" aria-label="${tr('Konto')}">${(store.userName || '?')[0].toUpperCase()}</button></header>
    <main id="view" tabindex="-1"></main><div id="dock"></div><nav class="tabs" aria-label="${tr('Meny')}"></nav>`);
  nav([]); V.libraries().then(nav).catch(() => {});
  const qs = $('.qs'), qi = $('input', qs);
  qi.oninput = () => { V.setQuery(qi.value); if (!location.hash.startsWith('#/sok')) location.hash = '#/sok'; };
  qi.onblur = () => { if (!qi.value) openSearch(false); };
  qi.onkeydown = (e) => { if (e.key === 'Escape') { qi.value = ''; V.setQuery(''); qi.blur(); if (location.hash === '#/sok') location.hash = beforeSearch; } };
  qs.onsubmit = (e) => { e.preventDefault(); qi.blur(); };
  downloads.init(); R.listen(P.incoming); R.initCast(); R.poll(); route({ stay: stay === true }); chrome_();
  api('/Users/Me').then((u) => save({ admin: !!u.Policy?.IsAdministrator, castApp: u.Configuration?.CastReceiverId })).catch(() => {});
}
let beforeSearch = '#/';
function openSearch(on) { const q = $('.qs'); if (!q) return; q.classList.toggle('open', on); const i = $('input', q); i.tabIndex = on ? 0 : -1; if (on) i.focus(); }
function nav(libs) {
  const ic = { movies: 'film', tvshows: 'tv' }, rank = (l) => ['movies', 'tvshows'].indexOf(l.CollectionType) + 1 || 9;
  // Filmer och serier först, så att de får plats på mobilen.
  const L = [...libs].sort((a, b) => rank(a) - rank(b)).map((l) => ['#/bibliotek/' + l.Id, ic[l.CollectionType] || 'folder', l.Name]);
  const my = ['#/favoriter', 'plus', tr('Min lista')], dlt = ['#/nedladdningar', 'down2', tr('Nedladdat')], badge = html`<i class="nb" hidden></i>`, sw = CFG.jellyswipe ? [['#/swipe', 'swipe', 'Jellyswipe']] : [];
  set($('.nav'), html`${[['#/', 'home', tr('Hem')], ...L.slice(0, 5), my, ...sw, dlt].map(([h, , n]) => html`<a href="${h}">${n}${h === dlt[0] ? badge : ''}</a>`)}`);
  set($('.tabs'), html`${[['#/', 'home', tr('Hem')], ...L.slice(0, 2), ['#/sok', 'search', tr('Sök')], ...(sw.length ? sw : [my]), dlt].map(([h, i, n]) => html`<a href="${h}">${icon(i)}<span>${n}</span>${h === dlt[0] ? badge : ''}</a>`)}`);
  count();
  mark();
}
// Siffran på fliken: hur många procent som är klart av det som laddas, annars hur många som väntar.
function count() { const l = downloads.active(), r = l.find((d) => d.state === 'run'), t = r?.size ? Math.floor(r.got / r.size * 100) + '%' : l.length || ''; $$('.nb').forEach((x) => { x.hidden = !t; if (x.textContent !== String(t)) x.textContent = t; }); }
downloads.onChange(count);
function mark() { const h = isTitle(location.hash) ? shown : location.hash || '#/'; $$('.nav a, .tabs a').forEach((x) => x.toggleAttribute('aria-current', x.getAttribute('href') === h)); }
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 24), { passive: true });

/* ---------- Sidor ---------- */
const doc = document.documentElement, modal = $('#modal');
const still = () => ui.calm || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
const isTitle = (h) => h.startsWith('#/titel/');
const scroll = {};
let here = '', shown = '', viewId = 0, stale = false;
function fade(swap) {
  if (!document.startViewTransition || still()) return swap();
  const t = document.startViewTransition(swap); t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {}); t.finished.catch(() => {});
}
async function route(opt = {}) {
  if (!store.token || !$('#view')) return;
  const back = route.pop && !route.fwd; route.pop = route.fwd = false; here = location.hash || '#/'; closePop();
  // En titel öppnas som ett lager ovanpå sidan man kom från. Sidan under ligger kvar orörd.
  if (isTitle(here)) { if (!shown) page('#/', opt, false); openTitle(decodeURIComponent(here.split('/')[2])); mark(); return; }
  const wasOpen = !modal.hidden; closeTitle();
  if (here === shown && !opt.stay && !stale) { mark(); return; }
  await page(here, { ...opt, stay: opt.stay || (wasOpen && here === shown) }, back);
}
async function page(hash, opt, back) {
  if (shown && !opt.stay) scroll[shown] = modal.hidden ? scrollY : scroll[shown] ?? scrollY;
  const y = opt.stay ? scrollY : back ? scroll[hash] || 0 : 0, first = !shown;
  if (hash === '#/sok' && shown !== '#/sok') beforeSearch = shown || '#/';
  shown = hash; stale = false; mark();
  const [, a = '', b] = hash.split('/'), id = ++viewId, alive = () => id === viewId && !!store.token;
  if (a !== 'sok' && $('.qs input')?.value) { $('.qs input').value = ''; V.setQuery(''); openSearch(false); }
  const el = document.createElement('main'); el.id = 'view'; el.tabIndex = -1;
  const view = { '': V.home, bibliotek: V.library, favoriter: (e, _, al) => V.library(e, 'favoriter', al), sok: V.search, server: V.server, nedladdningar: downloadsPage, swipe }[a] || V.home;
  const load = async () => { try { await view(el, b && decodeURIComponent(b), alive); } catch (e) { if (alive() && e.status !== 401) set(el, V.failed(e)); } };
  const place = () => { $('#view').replaceWith(el); if (frame) frame.hidden = a !== 'swipe'; document.body.classList.toggle('swiping', a === 'swipe'); scrollTo(0, y); };
  if (a === 'sok' || a === 'swipe') { place(); return load(); }
  const p = load(); await Promise.race([p, new Promise((r) => setTimeout(r, opt.stay ? 4000 : first ? 0 : 250))]);
  if (!alive()) return;
  if (opt.stay || first) place(); else fade(place);
  await p; if (alive() && y && Math.abs(scrollY - y) > 4) scrollTo(0, y);
}
let titleId = 0, lastFocus;
function openTitle(id) {
  const my = ++titleId, fresh = modal.hidden, alive = () => my === titleId && !!store.token;
  if (fresh) { lastFocus = document.activeElement; scroll[shown] = scrollY; doc.style.setProperty('--sb', innerWidth - doc.clientWidth + 'px'); doc.classList.add('locked'); modal.hidden = false; $('#app').inert = true; }
  set(modal, html`<article class="d ${fresh ? 'in' : ''}" role="dialog" aria-modal="true" tabindex="-1"><button class="rb x-btn" data-act="close" aria-label="${tr('Stäng')}">${icon('close')}</button><div class="d-in"></div></article>`);
  modal.scrollTop = 0; const el = $('.d-in', modal); $('.d', modal).focus({ preventScroll: true });
  V.detail(el, id, alive).then(() => { if (alive()) $('.d', modal).setAttribute('aria-label', $('.logo', el)?.textContent.trim() || $('.logo img', el)?.alt || ''); }).catch((e) => { if (alive() && e.status !== 401) set(el, V.failed(e)); });
}
function closeTitle() {
  if (modal.hidden) return; titleId++; $('#app').inert = false; doc.classList.remove('locked');
  const d = $('.d', modal), done = () => { if (!isTitle(location.hash)) { modal.hidden = true; modal.className = ''; set(modal, ''); } };
  if (still()) done(); else { modal.className = 'out'; setTimeout(done, 180); }
  lastFocus?.isConnected && lastFocus.focus({ preventScroll: true });
}
const leaveTitle = () => { route.fwd = true; location.hash = shown || '#/'; };
modal.addEventListener('click', (e) => { if (e.target === modal) leaveTitle(); });
document.addEventListener('click', (e) => { if (e.target.closest('a[href^="#/"]')) route.fwd = true; }, true);
addEventListener('popstate', () => { route.pop = true; });
addEventListener('hashchange', () => { if (P.active() && !$('#player').hidden) P.close(); route(); });

/* ---------- Kort som växer ---------- */
const pop = $('#pop');
let popT, popCard;
function closePop() { clearTimeout(popT); if (pop.hidden) return; pop.hidden = true; popCard = null; set(pop, ''); }
function openPop(c) {
  const i = V.known.get(c.dataset.id); if (!i || !c.isConnected || !modal.hidden && !modal.contains(c)) return;
  const r = $('.pic', c).getBoundingClientRect(), w = Math.max(300, Math.min(r.width * 1.42, 420)), left = Math.min(innerWidth - w - 14, Math.max(14, r.left + r.width / 2 - w / 2)), h = w * 9 / 16 + 132;
  const top = Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2));
  popCard = c; set(pop, html`<div class="pop-c" style="width:${w}px;left:${left}px;top:${top}px;--ox:${r.left + r.width / 2 - left}px;--oy:${r.top + r.height / 2 - top}px;--s:${(r.width / w).toFixed(3)}">${V.preview(i)}</div>`); pop.hidden = false;
}
if (matchMedia('(hover: hover) and (min-width: 861px)').matches) {
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || P.active()) return;
    if (!pop.hidden) { if (!pop.contains(e.target) && !popCard?.contains(e.target)) closePop(); else return; }
    const c = e.target.closest?.('a.card'); clearTimeout(popT); if (c) popT = setTimeout(() => openPop(c), 420);
  });
  for (const t of [window, modal]) t.addEventListener('scroll', closePop, { passive: true });
  addEventListener('blur', closePop);
}

/* ---------- Jellyswipe ---------- */
function swipe() {
  if (frame) return;
  // Ramen ligger kvar i bakgrunden, så att rummet lever när man går till en annan flik.
  frame = document.createElement('iframe'); frame.id = 'swipe'; frame.title = 'Jellyswipe'; frame.src = CFG.jellyswipe; frame.allow = 'clipboard-write; web-share';
  frame.onload = () => {
    let d; try { d = frame.contentDocument; } catch { return; }
    d?.addEventListener('click', (e) => {
      if (DEMO) {
        const x = e.target.closest?.('a.jf, a:has(.primary)'), t = x?.closest('li, .match-card')?.querySelector('h3, h4')?.textContent.replace(/ \(\d{4}\)$/, '').trim(), id = t && DEMO.idByName(t);
        if (id) { e.preventDefault(); e.stopPropagation(); location.hash = '#/titel/' + id; }
        return;
      }
      const m = e.target.closest?.('a[href]')?.href.match(/\/web\/(?:index\.html)?#!?\/(?:details|item)[^?]*\?(?:.*&)?id=([0-9a-f-]{32,36})/i);
      if (m) { e.preventDefault(); e.stopPropagation(); location.hash = '#/titel/' + m[1]; }
    }, true);
  };
  document.body.append(frame);
}

/* ---------- Spela ---------- */
async function go(id, start) {
  let i = await getItem(id);
  if (i.Type !== 'Movie' && i.Type !== 'Episode') { const r = await resolvePlay(i); if (!r) return toast(tr('Det finns inget att spela här.'), true); if (r.Id !== i.Id) { start = r.UserData?.PlaybackPositionTicks || 0; i = await getItem(r.Id); } }
  const t = R.target();
  if (!t) return P.play(i, start);
  toast(tr('Startar på {x}', { x: t.DeviceName })); await R.playOn(t, i, start);
}
// Efter en film: uppdatera "Fortsätt titta" och titeln man står på.
P.playerEvents.closed(() => { if (!store.token) return; setTimeout(() => { if (isTitle(location.hash)) { stale = true; openTitle(decodeURIComponent(location.hash.split('/')[2])); } else if (shown === '#/') page('#/', { stay: true }, false); }, 400); });

// Min lista och sedd: ändra direkt överallt där knappen syns.
async function flag(b, kind) {
  const id = b.dataset[kind], on = b.getAttribute('aria-pressed') !== 'true', all = (v) => $$(`[data-${kind}="${id}"]`).forEach((x) => x.setAttribute('aria-pressed', v)), k = V.known.get(id), key = kind === 'fav' ? 'IsFavorite' : 'Played';
  all(on); b.classList.add('tap'); if (k) k.UserData = { ...k.UserData, [key]: on };
  try { await api(`/${kind === 'fav' ? 'UserFavoriteItems' : 'UserPlayedItems'}/${id}`, { method: on ? 'POST' : 'DELETE', q: { userId: store.userId } }); stale = true; toast(kind === 'fav' ? on ? tr('Tillagd i Min lista') : tr('Borttagen från Min lista') : on ? tr('Markerad som sedd') : tr('Markerad som osedd')); }
  catch (e) { all(!on); if (k) k.UserData[key] = !on; toast(e.message, true); }
}

/* ---------- Konto, färger och språk ---------- */
// Varje tema har en färg som passar, men den går att byta ut.
const THEMES = { morkt: ['Mörkt', 'orange'], svart: ['Svart', 'rod'], midnatt: ['Midnatt', 'bla'], skog: ['Skog', 'gron'], vin: ['Vin', 'rosa'], plommon: ['Plommon', 'lila'], kaffe: ['Kaffe', 'gul'], ljust: ['Ljust', 'orange'], gradde: ['Grädde', 'rod'] };
const FONTS = { urbanist: 'Urbanist', albert: 'Albert', nunito: 'Nunito', serif: 'Source Serif' };
const ACC = { orange: 'Orange', rod: 'Röd', gul: 'Gul', gron: 'Grön', turkos: 'Turkos', bla: 'Blå', lila: 'Lila', rosa: 'Rosa' };
const chromeColor = () => { $('meta[name=theme-color]').content = getComputedStyle(doc).getPropertyValue('--bg').trim(); };
function settings(only) {
  const pr = (x) => raw(`aria-pressed="${x}"`);
  const body = () => html`${only ? '' : html`<div class="opts"><button data-v="fav">${icon('plus')}<span>${tr('Min lista')}</span></button>${store.admin ? html`<button data-v="server">${icon('server')}<span>Server</span></button>` : ''}</div>`}
    <h3>${tr('Färgtema')}</h3><div class="themes">${Object.entries(THEMES).map(([k, n]) => html`<button data-v="t:${k}" data-theme="${k}" ${pr(ui.theme === k)}>${tr(n[0])}</button>`)}</div>
    <h3>${tr('Färg')}</h3><div class="acc">${Object.entries(ACC).map(([k, n]) => html`<button data-v="a:${k}" data-accent="${k}" ${pr(ui.accent === k)} aria-label="${tr(n)}" title="${tr(n)}">${icon('check')}</button>`)}</div>
    <h3>${tr('Typsnitt')}</h3><div class="fonts">${Object.entries(FONTS).map(([k, n]) => html`<button data-v="f:${k}" data-font="${k}" ${pr(ui.font === k)}>${n}</button>`)}</div>
    <h3>${tr('Språk')}</h3><div class="seg">${Object.entries(LANGS).map(([k, n]) => html`<button data-v="l:${k}" lang="${k}" ${pr(ui.lang === k)}>${n}</button>`)}</div>
    <h3>${tr('Animationer')}</h3><div class="seg"><button data-v="c:" ${pr(!ui.calm)}>${tr('På')}</button><button data-v="c:1" ${pr(!!ui.calm)}>${tr('Av')}</button></div>
    ${only ? '' : html`<div class="opts end"><button data-v="out">${icon('out')}<span>${tr('Logga ut')}</span></button></div>`}`;
  const s = sheet(only ? tr('Utseende') : store.userName, body(), (v) => {
    const [k, x] = v.split(':'), re = () => set($('.sheet-b', s.el), body());
    if (k === 't') { saveUi({ theme: x, accent: THEMES[x][1] }); ui.apply(); chromeColor(); re(); return false; }
    if (k === 'f') { saveUi({ font: x }); ui.apply(); re(); return false; }
    if (k === 'a') { saveUi({ accent: x }); ui.apply(); re(); return false; }
    if (k === 'c') { saveUi({ calm: !!x }); doc.classList.toggle('calm', !!x); re(); return false; }
    if (k === 'l') {
      if (x === ui.lang) return false;
      saveUi({ lang: x }); doc.lang = x; P.redraw(); dockKey = '';
      try { localStorage.setItem('jellyswipe-lang', x); } catch {} frame?.remove(); frame = null; // Jellyswipe följer med
      if (store.token) start(true); else login(); return;
    }
    if (v === 'server') location.hash = '#/server'; else if (v === 'fav') location.hash = '#/favoriter'; else if (DEMO) toast(tr('Demon har ingen inloggning.')); else logout().then(() => login());
  }, { cls: 'side' });
}
chromeColor();

const devIcon = (s) => s.isCast ? 'cast' : /tv|shield|roku|chromecast|bravia/i.test(s.DeviceName + s.Client) ? 'tv' : /iphone|android|phone|mobile|swiftfin|streamyfin|pixel|galaxy/i.test(s.DeviceName + s.Client) ? 'phone' : 'screen';
async function pickDevice() {
  await R.poll();
  const cur = R.target()?.Id || '', list = R.devices();
  const s = sheet(tr('Spela på'), html`<div class="opts dv"><button data-v="" aria-pressed="${String(!cur)}">${icon(isPhone ? 'phone' : 'screen')}<span>${tr('Den här enheten')}</span></button>
    ${list.map((d) => html`<button data-v="${d.Id}" aria-pressed="${String(d.Id === cur)}">${icon(devIcon(d))}<span>${d.DeviceName}<small>${d.NowPlayingItem ? tr('Spelar {x}', { x: titleOf(d.NowPlayingItem) }) : d.Client}</small></span></button>`)}
    ${cast.supported && !cast.connected ? html`<button data-v="+cast">${icon('cast')}<span>Chromecast<small>${tr('Välj en på nätverket')}</small></span></button>` : ''}
    ${cast.connected ? html`<button data-v="-cast">${icon('close')}<span>${tr('Koppla från {x}', { x: cast.name })}</span></button>` : ''}</div>
    <p class="sheet-p">${!list.length ? tr('Öppna Jellyfin, Swiftfin eller Akeflix på en annan enhet så dyker den upp här.') : ''}${DEMO ? tr('Det här är en demo med påhittade enheter.') : !cast.supported ? (!cast.secure ? tr('Chromecast kräver att du öppnar appen via https.') : /iPhone|iPad/.test(navigator.userAgent) ? tr('Chromecast går inte att starta från iPhone eller iPad, bara från Chrome på dator eller Android.') : tr('Chromecast kräver Chrome eller Edge.')) : ''}</p>`,
  (v) => {
    if (v === '+cast') { cast.connect().catch((e) => e.message && toast(e.message, true)); return; }
    if (v === '-cast') { cast.end(); R.setTarget(null); return; }
    R.setTarget(v); if (v) toast(tr('Styr {x}', { x: R.target()?.DeviceName }));
  });
  return s;
}

document.addEventListener('click', (e) => {
  const pg = e.target.closest('[data-pg]');
  if (pg) { const t = $('.track', pg.parentNode); t.scrollBy({ left: pg.dataset.pg * t.clientWidth * 0.92, behavior: still() ? 'auto' : 'smooth' }); return; }
  const fv = e.target.closest('[data-fav]'), sn = e.target.closest('[data-seen]');
  if (fv || sn) { flag(fv || sn, fv ? 'fav' : 'seen'); return; }
  const p = e.target.closest('[data-play]');
  if (p) { closePop(); p.disabled = true; go(p.dataset.play, +p.dataset.start || 0).catch((x) => toast(x.message, true)).finally(() => { p.disabled = false; }); return; }
  const ds = e.target.closest('[data-dls]');
  if (ds) { downloadSeason(ds.dataset.dls, ds.dataset.season, ds.dataset.label).catch((x) => toast(x.message, true)); return; }
  const dl = e.target.closest('[data-dl]');
  if (dl) { download(dl.dataset.dl).catch((x) => toast(x.message, true)); return; }
  const c = e.target.closest('[data-c]');
  if (c) { const s = R.devices().find((x) => x.Id === c.closest('[data-sid]').dataset.sid); if (s) act(s, c.dataset.c).catch((x) => toast(x.message, true)); return; }
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (a === 'devices') pickDevice();
  if (a === 'reload') route({ stay: true });
  if (a === 'close') leaveTitle();
  if (a === 'search') openSearch(true);
  if (a === 'me' || a === 'look') settings(a === 'look');
});

/* ---------- Styra vald enhet ---------- */
async function act(s, c) {
  const pos = R.position(s);
  if (c === 'b10') return R.command(s, 'Seek', Math.max(0, pos - 10 * TICK));
  if (c === 'f10') return R.command(s, 'Seek', pos + 10 * TICK);
  if (c === 'tracks') {
    const st = s.NowPlayingItem?.MediaStreams || [], A = st.filter((x) => x.Type === 'Audio'), T = st.filter((x) => x.Type === 'Subtitle');
    const d = sheet(s.DeviceName, html`${R.can(s, 'SetVolume') ? html`<h3>${tr('Volym')}</h3><input class="vol" type="range" min="0" max="100" value="${s.PlayState.VolumeLevel ?? 100}" aria-label="${tr('Volym')}">` : ''}${A.length ? html`<h3>${tr('Ljud')}</h3>${P.trackList(A, s.PlayState.AudioStreamIndex, 'SetAudioStreamIndex')}` : ''}<h3>${tr('Undertexter')}</h3>${T.length ? P.trackList(T, s.PlayState.SubtitleStreamIndex, 'SetSubtitleStreamIndex', true) : html`<p class="sheet-p">${tr('Filen har inga undertexter.')}</p>`}<h3>${tr('Uppspelning')}</h3><div class="opts"><button data-v="Stop">${icon('stop')}<span>${tr('Stoppa')}</span></button></div>`,
      (v) => { const [k, n] = v.split(':'); R.command(s, k, +n).catch((e) => toast(e.message, true)); });
    return volume($('.vol', d.el), s.Id);
  }
  await R.command(s, c);
}
function volume(el, id) {
  if (!el) return; P.fill(el); el.oninput = () => P.fill(el);
  el.onchange = () => { const s = R.devices().find((x) => x.Id === id); if (s) R.command(s, 'SetVolume', +el.value).catch((e) => toast(e.message, true)); };
}
const cb = (c, i, l, cls = '') => html`<button class="ib ${cls}" data-c="${c}" aria-label="${l}" title="${l}">${icon(i)}</button>`;

// Raden längst ner: syns bara när du har valt en annan enhet under "Spela på".
let drag = false;
function dock() {
  const el = $('#dock'), s = R.target(); if (!el || drag) return;
  const on = s && location.hash !== '#/swipe', n = s?.NowPlayingItem, p = s?.PlayState || {};
  const key = on ? [s.Id, n?.Id, p.IsPaused, p.IsMuted].join() : '';
  document.body.classList.toggle('docked', !!on);
  if (key !== dockKey || !el.firstChild && on) {
    dockKey = key; const fresh = !el.firstChild;
    set(el, on ? html`<div class="rem ${fresh ? 'new' : ''}" data-sid="${s.Id}">${n ? html`<input class="seek" type="range" min="0" max="1000" step="0.1" aria-label="${tr('Position')}">` : ''}
      <button class="stub" data-act="devices" aria-label="${tr('Spelar på {x}. Byt enhet', { x: s.DeviceName })}">${icon(devIcon(s))}<span>${s.DeviceName}</span></button>
      ${n ? html`<a class="tk" href="#/titel/${n.Type === 'Episode' && n.SeriesId ? n.SeriesId : n.Id}"><b>${titleOf(n)}</b><small>${subOf(n)}</small></a>
      <div class="tc">${cb('PreviousTrack', 'prev', tr('Föregående'), 'desk')}${cb('b10', 'back10', tr('Bakåt 10 sekunder'))}${cb('PlayPause', p.IsPaused ? 'play' : 'pause', tr('Spela eller pausa'), 'pp')}${cb('f10', 'fwd10', tr('Framåt 10 sekunder'))}${cb('NextTrack', 'next', tr('Nästa'), 'desk')}</div>
      <span class="times desk"></span><div class="tc">${R.can(s, 'SetVolume') ? html`${cb('ToggleMute', p.IsMuted ? 'mute' : 'vol', tr('Ljud av eller på'), 'desk')}<input class="vol desk" type="range" min="0" max="100" value="${p.VolumeLevel ?? 100}" aria-label="${tr('Volym')}">` : ''}${cb('tracks', 'tracks', tr('Ljud, text och volym'))}${cb('Stop', 'stop', tr('Stoppa'), 'desk')}</div>` : html`<div class="tk"><b>${tr('Redo att spela')}</b><small>${tr('Välj något så startar det här')}</small></div>`}</div>` : '');
    volume($('.vol', el), s?.Id);
    const sk = $('.seek', el);
    if (sk) { sk.oninput = () => { drag = true; P.fill(sk); $('.times', el).textContent = clock(sk.value / 1000 * n.RunTimeTicks); }; sk.onchange = () => { drag = false; const c = R.target(); if (c) R.command(c, 'Seek', sk.value / 1000 * n.RunTimeTicks).catch((e) => toast(e.message, true)); }; }
  }
  if (!on || !n) return;
  const t = R.position(s), sk = $('.seek', el), vo = $('.vol', el);
  sk.value = n.RunTimeTicks ? t / n.RunTimeTicks * 1000 : 0; P.fill(sk); $('.times', el).textContent = n.RunTimeTicks ? `${clock(t)} / ${clock(n.RunTimeTicks)}, ${ends(n.RunTimeTicks - t).toLowerCase()}` : clock(t);
  if (vo && p.VolumeLevel != null && document.activeElement !== vo) { vo.value = p.VolumeLevel; P.fill(vo); }
}
function chrome_() {
  const b = $('.dev'), s = R.target(); if (!b) return;
  const k = s?.Id + s?.DeviceName; if (b.dataset.k !== k) { b.dataset.k = k; b.classList.toggle('on', !!s); set(b, html`${icon('cast')}${s ? html`<span>${s.DeviceName}</span>` : ''}`); b.setAttribute('aria-label', s ? tr('Styr {x}. Byt enhet', { x: s.DeviceName }) : tr('Välj var det ska spelas')); b.title = tr('Spela på'); }
  dock();
}
R.onChange(chrome_); addEventListener('hashchange', () => setTimeout(chrome_)); setInterval(dock, 1000);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !P.active() && !$('dialog[open]') && !modal.hidden) { e.preventDefault(); leaveTitle(); return; }
  if (e.key !== '/' || P.active() || $('dialog[open]') || e.target.matches?.('input,select,textarea') || e.ctrlKey || e.metaKey) return;
  if ($('.qs')?.offsetParent && modal.hidden) { e.preventDefault(); openSearch(true); }
});

start();
if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
