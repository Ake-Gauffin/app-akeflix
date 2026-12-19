import { tr, ui, saveUi, LANGS } from './lang.js';
import { store, save, api, post, base, whenAuthLost, finishLogin, logout, item as getItem, resolvePlay, img, isPhone, CFG, DEMO } from './api.js';
import { html, raw, $, $$, set, icon, clock, titleOf, subOf, toast, sheet, TICK } from './util.js';
import * as V from './views.js';
import * as R from './remote.js';
import { cast } from './cast.js';
import * as P from './player.js';

const root = $('#app');
let navId = 0, frame, dockKey = '';

/* ---------- Inloggning ---------- */
function login(note) {
  P.active() && P.close(); R.hangup(); frame?.remove(); frame = null; document.body.className = 'out';
  set(root, html`<main class="login"><h1 class="brand">Akeflix</h1>${note ? html`<p class="hint">${note}</p>` : ''}
    <form><label>${tr('Användarnamn')}<input name="u" autocomplete="username" autocapitalize="none" required></label><label>${tr('Lösenord')}<input name="p" type="password" autocomplete="current-password"></label>
    <button class="btn lit big">${tr('Logga in')}</button><p class="err" role="alert"></p></form>
    <button class="btn" data-l="quick" hidden>${tr('Logga in med snabbkod')}</button><div class="qc"></div>
    <details><summary>${tr('Serveradress')}</summary><label>${tr('Adress till Jellyfin')}<input name="srv" inputmode="url" placeholder="${base()}" value="${store.server || ''}"></label><p class="hint">${tr('Lämna tomt för att använda samma adress som appen.')}</p></details><button class="ib look" data-act="look" aria-label="${tr('Färgtema')}, ${tr('Språk')}">${icon('palette')}</button></main>`);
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
  document.body.className = ''; V.resetLibs(); dockKey = '';
  set(root, html`<header class="top"><a class="brand" href="#/">Akeflix</a><nav class="nav" aria-label="${tr('Meny')}"></nav>
    <form class="qs" role="search">${icon('search')}<input type="search" placeholder="${tr('Sök')}" aria-label="${tr('Sök')}" autocomplete="off"><kbd>/</kbd></form>
    <button class="dev" data-act="devices"></button><button class="ib me" data-act="me" aria-label="${tr('Konto')}">${icon('user')}</button></header>
    <main id="view" tabindex="-1"></main><div id="dock"></div>`);
  nav([]); V.libraries().then(nav).catch(() => {});
  const qs = $('.qs'), qi = $('input', qs);
  qi.oninput = () => { V.setQuery(qi.value); if (!location.hash.startsWith('#/sok')) location.hash = '#/sok'; };
  qs.onsubmit = (e) => { e.preventDefault(); qi.blur(); };
  R.listen(P.incoming); R.initCast(); R.poll(); route({ stay: stay === true }); chrome_();
  api('/Users/Me').then((u) => save({ admin: !!u.Policy?.IsAdministrator, castApp: u.Configuration?.CastReceiverId })).catch(() => {});
}
// Biblioteken ligger direkt i menyn. På mobilen får de två första plats, resten finns som knappar på Hem.
function nav(libs) {
  const ic = { movies: 'film', tvshows: 'tv' };
  set($('.nav'), html`${[['#/', 'home', tr('Hem')], ...libs.slice(0, 4).map((l, k) => ['#/bibliotek/' + l.Id, ic[l.CollectionType] || 'folder', l.Name, k > 1 ? 'desk' : '']), ['#/sok', 'search', tr('Sök'), 'mob'], ...(CFG.jellyswipe ? [['#/swipe', 'swipe', 'Jellyswipe']] : []), ...(store.admin ? [['#/server', 'server', 'Server', 'desk']] : [])].map(([h, i, n, c]) => html`<a href="${h}" class="${c}">${icon(i)}<span>${n}</span></a>`)}`);
  mark();
}
// Blocket bakom vald flik glider till nästa.
function mark() {
  const n = $('.nav'); if (!n) return; let cur;
  $$('a', n).forEach((x) => { const on = x.getAttribute('href') === (location.hash || '#/'); x.toggleAttribute('aria-current', on); if (on && x.offsetWidth) cur = x; });
  let m = $('.mark', n); if (!m) { m = document.createElement('i'); m.className = 'mark'; n.prepend(m); }
  m.style.opacity = cur ? 1 : 0; if (cur) { m.style.width = cur.offsetWidth + 'px'; m.style.transform = `translateX(${cur.offsetLeft}px)`; }
}
addEventListener('resize', mark); document.fonts?.ready.then(mark);

/* ---------- Övergångar ---------- */
const doc = document.documentElement;
const still = () => ui.calm || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
function transition(kind, swap) {
  if (!document.startViewTransition || still()) { swap(); return Promise.resolve(); }
  doc.classList.add(kind);
  const t = document.startViewTransition(swap); t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
  return t.finished.catch(() => {}).then(() => doc.classList.remove(kind));
}
let cover; // affischen man tryckte på, den flyger till titelsidan och tillbaka
const name = (el, v) => { if (el) el.style.viewTransitionName = v; };

const scroll = {};
let here = '';
async function route(opt = {}) {
  if (!store.token || !$('#view')) return;
  const prev = here; scroll[here] = scrollY; const back = opt.stay || (route.pop && !route.fwd); route.pop = route.fwd = false; here = location.hash || '#/';
  const [, a = '', b] = here.split('/'), id = ++navId, alive = () => id === navId && !!store.token;
  mark(); if (a !== 'sok' && $('.qs input')) $('.qs input').value = '';
  const el = document.createElement('main'); el.id = 'view'; el.tabIndex = -1;
  const view = { '': V.home, bibliotek: V.library, favoriter: (e, _, al) => V.library(e, 'favoriter', al), sok: V.search, titel: V.detail, server: V.server, swipe }[a] || V.home;
  const load = async () => { try { await view(el, b && decodeURIComponent(b), alive); } catch (e) { if (alive() && e.status !== 401) set(el, V.failed(e)); } };
  const place = () => { $('#view').replaceWith(el); if (frame) frame.hidden = a !== 'swipe'; document.body.classList.toggle('swiping', a === 'swipe'); scrollTo(0, back ? scroll[here] || 0 : 0); };
  if (a === 'sok' || a === 'swipe') { place(); return load(); }
  // Hämta först, byt sida sedan. Dröjer det visas laddningssidan så länge.
  document.body.classList.add('going');
  const p = load(); await Promise.race([p, new Promise((r) => setTimeout(r, 450))]);
  if (!alive()) return;
  document.body.classList.remove('going');
  if (opt.stay || !prev) place();
  else {
    const old = $('.t-poster'), hit = cover?.isConnected && cover.closest('a')?.getAttribute('href') === here ? cover : null; cover = null;
    if (hit) { name(old, 'none'); name(hit, 'cover'); }
    let home;
    transition('page', () => {
      name(hit, ''); place();
      if (!$('.t-poster', el) && prev.startsWith('#/titel/')) { home = $$(`.poster a[href="${prev}"] .pic`, el).find((x) => { const r = x.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0; }); name(home, 'cover'); }
    }).then(() => name(home, ''));
  }
  await p; if (alive() && back) scrollTo(0, scroll[here] || 0);
}
document.addEventListener('click', (e) => { const l = e.target.closest('a[href^="#/"]'); if (l) { route.fwd = true; cover = $('.pic', l); } }, true);

// Affischerna lutar efter muspekaren.
if (matchMedia('(hover: hover)').matches) {
  let last;
  const flat = () => { if (last) { last.style.transform = ''; last = null; } };
  document.addEventListener('pointermove', (e) => {
    const x = e.target.closest?.('.poster')?.querySelector('.pic'); if (x !== last) flat(); if (!x || still()) return;
    const r = x.parentNode.getBoundingClientRect(), h = x.offsetHeight, fx = (e.clientX - r.left) / r.width - 0.5, fy = Math.min(1, (e.clientY - r.top) / h) - 0.5;
    last = x; x.style.transform = `perspective(700px) rotateX(${(-fy * 13).toFixed(1)}deg) rotateY(${(fx * 15).toFixed(1)}deg) scale(1.04)`; x.style.setProperty('--gx', (fx + 0.5) * 100 + '%'); x.style.setProperty('--gy', (fy + 0.5) * 100 + '%');
  }, { passive: true });
  document.addEventListener('pointerleave', flat);
}
addEventListener('popstate', () => { route.pop = true; });
addEventListener('hashchange', () => { if (P.active() && !$('#player').hidden && !P.active().keep) P.close(); route(); });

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
P.playerEvents.closed(() => { const a = location.hash.split('/')[1] || ''; if (store.token && ['', tr('titel')].includes(a)) setTimeout(() => route({ stay: true }), 400); });

/* ---------- Konto, färger och språk ---------- */
const THEMES = { norrsken: 'Norrsken', kobolt: 'Kobolt', arkad: 'Arkad', salong: 'Salong', svartvit: 'Svartvit', dagsljus: 'Dagsljus' };
const chromeColor = () => { $('meta[name=theme-color]').content = getComputedStyle(doc).getPropertyValue('--bg').trim(); };
function settings(only) {
  const pr = (x) => raw(`aria-pressed="${x}"`);
  const body = () => html`${only ? '' : html`<div class="opts"><button data-v="fav">${icon('heart')}<span>${tr('Favoriter')}</span></button>${store.admin ? html`<button data-v="server">${icon('server')}<span>Server</span></button>` : ''}</div>`}
    <h3>${tr('Färgtema')}</h3><div class="themes">${Object.entries(THEMES).map(([k, n]) => html`<button data-v="t:${k}" data-theme="${k}" ${pr(ui.theme === k)}><i></i><span>${tr(n)}</span></button>`)}</div>
    <h3>${tr('Språk')}</h3><div class="seg">${Object.entries(LANGS).map(([k, n]) => html`<button data-v="l:${k}" lang="${k}" ${pr(ui.lang === k)}>${n}</button>`)}</div>
    <h3>${tr('Animationer')}</h3><div class="seg"><button data-v="c:" ${pr(!ui.calm)}>${tr('På')}</button><button data-v="c:1" ${pr(!!ui.calm)}>${tr('Av')}</button></div>
    ${only ? '' : html`<div class="opts end"><button data-v="out">${icon('out')}<span>${tr('Logga ut')}</span></button></div>`}`;
  const s = sheet(only ? tr('Färgtema') : store.userName, body(), (v) => {
    const [k, x] = v.split(':');
    if (k === 't') { if (x !== ui.theme) transition('wipe', () => { saveUi({ theme: x }); doc.dataset.theme = x; chromeColor(); set($('.sheet-b', s.el), body()); }); return false; }
    if (k === 'c') { saveUi({ calm: !!x }); doc.classList.toggle('calm', !!x); set($('.sheet-b', s.el), body()); return false; }
    if (k === 'l') {
      if (x === ui.lang) return false;
      saveUi({ lang: x }); doc.lang = x; P.redraw(); dockKey = '';
      try { localStorage.setItem('jellyswipe-lang', x); } catch {} frame?.remove(); frame = null; // Jellyswipe följer med
      if (store.token) start(true); else login(); return;
    }
    if (v === 'server') location.hash = '#/server'; else if (v === 'fav') location.hash = '#/favoriter'; else if (DEMO) toast(tr('Demon har ingen inloggning.')); else logout().then(() => login());
  });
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
  const p = e.target.closest('[data-play]');
  if (p) { p.disabled = true; go(p.dataset.play, +p.dataset.start || 0).catch((x) => toast(x.message, true)).finally(() => { p.disabled = false; }); return; }
  const c = e.target.closest('[data-c]');
  if (c) { const s = R.devices().find((x) => x.Id === c.closest('[data-sid]').dataset.sid); if (s) act(s, c.dataset.c).catch((x) => toast(x.message, true)); return; }
  const a = e.target.closest('[data-act]')?.dataset.act;
  if (a === 'devices') pickDevice();
  if (a === 'reload') route({ stay: true });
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
    set(el, on ? html`<div class="rail ${fresh ? 'new' : ''}" data-sid="${s.Id}">${n ? html`<input class="seek" type="range" min="0" max="1000" step="0.1" aria-label="${tr('Position')}">` : ''}
      <button class="stub" data-act="devices" aria-label="${tr('Spelar på {x}. Byt enhet', { x: s.DeviceName })}">${n ? html`<i class="eq ${p.IsPaused ? 'off' : ''}"><b></b><b></b><b></b><b></b></i>` : icon(devIcon(s))}<span>${s.DeviceName}</span></button>
      ${n ? html`<a class="tk" href="#/titel/${n.Id}"><b>${titleOf(n)}</b><small>${subOf(n)}</small></a>
      <div class="tc">${cb('PreviousTrack', 'prev', tr('Föregående'), 'desk')}${cb('b10', 'back10', tr('Bakåt 10 sekunder'))}${cb('PlayPause', p.IsPaused ? 'play' : 'pause', tr('Spela eller pausa'), 'pp')}${cb('f10', 'fwd10', tr('Framåt 10 sekunder'))}${cb('NextTrack', 'next', tr('Nästa'), 'desk')}</div>
      <span class="times desk"></span><div class="tc">${R.can(s, 'SetVolume') ? html`${cb('ToggleMute', p.IsMuted ? 'mute' : 'vol', tr('Ljud av eller på'), 'desk')}<input class="vol desk" type="range" min="0" max="100" value="${p.VolumeLevel ?? 100}" aria-label="${tr('Volym')}">` : ''}${cb('tracks', 'tracks', tr('Ljud, text och volym'))}${cb('Stop', 'stop', tr('Stoppa'), 'desk')}</div>` : html`<div class="tk"><b>${tr('Redo att spela')}</b><small>${tr('Välj något så startar det här')}</small></div>`}</div>` : '');
    volume($('.vol', el), s?.Id);
    const sk = $('.seek', el);
    if (sk) { sk.oninput = () => { drag = true; P.fill(sk); $('.times', el).textContent = clock(sk.value / 1000 * n.RunTimeTicks); }; sk.onchange = () => { drag = false; const c = R.target(); if (c) R.command(c, 'Seek', sk.value / 1000 * n.RunTimeTicks).catch((e) => toast(e.message, true)); }; }
  }
  if (!on || !n) return;
  const t = R.position(s), sk = $('.seek', el), vo = $('.vol', el);
  sk.value = n.RunTimeTicks ? t / n.RunTimeTicks * 1000 : 0; P.fill(sk); $('.times', el).textContent = `${clock(t)} / ${clock(n.RunTimeTicks)}`;
  if (vo && p.VolumeLevel != null && document.activeElement !== vo) { vo.value = p.VolumeLevel; P.fill(vo); }
}
function chrome_() {
  const b = $('.dev'), s = R.target(); if (!b) return;
  const k = s?.Id + s?.DeviceName; if (b.dataset.k !== k) { b.dataset.k = k; b.classList.toggle('on', !!s); set(b, html`${icon(s ? devIcon(s) : 'cast')}<span>${s ? s.DeviceName : tr('Spela på')}</span>`); b.setAttribute('aria-label', s ? tr('Styr {x}. Byt enhet', { x: s.DeviceName }) : tr('Välj var det ska spelas')); }
  dock();
}
R.onChange(chrome_); addEventListener('hashchange', () => setTimeout(chrome_)); setInterval(dock, 1000);

document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || P.active() || $('dialog[open]') || e.target.matches?.('input,select,textarea') || e.ctrlKey || e.metaKey) return;
  const q = $('.qs input'); if (q?.offsetParent) { e.preventDefault(); q.focus(); }
});

start();
