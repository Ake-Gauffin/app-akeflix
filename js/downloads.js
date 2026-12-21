// Nedladdningar i appen: kö, förlopp, paus, återuppta och spela utan nät.
import { api, post, abs, authed, img, store, uid, DEMO } from './api.js';
import { profile } from './player.js';
import { titleOf, subOf, toast } from './util.js';
import { tr } from './lang.js';

// { id, item, title, sub, type, size, got, ms, state, err, at, thumb, subs, pos }
// state: queue, run, pause, done, fail
export const list = [];
const subsr = new Set();
export const onChange = (f) => { subsr.add(f); return () => subsr.delete(f); };
const emit = (big) => subsr.forEach((f) => f(big));
export const active = () => list.filter((d) => ['queue', 'run', 'pause', 'fail'].includes(d.state));
export const find = (id) => list.find((d) => d.id === id || d.item.Id === id);
// Kräver https och en webbläsare som låter appen spara stora filer.
export const supported = () => !!DEMO || window.isSecureContext && !!navigator.storage?.getDirectory && !!window.Worker && !!navigator.locks;

/* ---------- Minnet av vad som laddats ner ---------- */
let dbp;
const db = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open('akeflix', 1); r.onupgradeneeded = () => r.result.createObjectStore('d', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode, f) => { if (DEMO) return; const t = (await db()).transaction('d', mode), q = f(t.objectStore('d')); return new Promise((res, rej) => { t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error); }); };
const keep = (d) => { const { speed, ctl, win, ...r } = d; return tx('readwrite', (s) => s.put(r)).catch(() => {}); };

/* ---------- Disken ---------- */
let w, seq = 0; const wait = new Map();
function disk(op, data = {}, move) {
  if (!w) { w = new Worker(new URL('disk.js', import.meta.url)); w.onmessage = ({ data: m }) => { const p = wait.get(m.n); wait.delete(m.n); m.err ? p[1](new Error(m.err)) : p[0](m.ok); }; w.onerror = () => { for (const p of wait.values()) p[1](new Error('disk')); wait.clear(); w = null; }; }
  return new Promise((res, rej) => { const n = ++seq; wait.set(n, [res, rej]); w.postMessage({ op, n, ...data }, move || []); });
}
export async function file(d) {
  if (DEMO) return null;
  const f = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('filmer')).getFileHandle(d.id).then((x) => x.getFile());
  return f.slice(0, f.size, d.hls || /mp4|m4v|mov/.test(d.type) ? 'video/mp4' : /webm/.test(d.type) ? 'video/webm' : 'video/x-matroska');
}

/* ---------- Starta, pausa, ta bort ---------- */
export async function init() {
  if (!supported() || init.done) return; init.done = true;
  for (const d of await tx('readonly', (s) => s.getAll()).catch(() => []) || []) { if (d.state === 'run') d.state = 'queue'; list.push(d); }
  list.sort((a, b) => b.at - a.at); emit(true); pump();
}
export async function add(i, src) {
  if (find(src.Id)) return false;
  const d = { id: src.Id, item: slim(i), title: titleOf(i), sub: String(subOf(i) || ''), type: (src.Container || 'mkv').split(',')[0].toLowerCase(), size: src.Size || 0, got: 0, ms: 0, state: 'queue', at: Date.now(), subs: [], pos: 0,
    want: (src.MediaStreams || []).filter((x) => x.Type === 'Subtitle' && x.IsTextSubtitleStream).sort((a, b) => /^(swe|sv|eng|en)/.test(b.Language || '') - /^(swe|sv|eng|en)/.test(a.Language || '')).slice(0, 4).map((x) => ({ Index: x.Index, DisplayTitle: x.DisplayTitle, Language: x.Language })) };
  list.unshift(d); navigator.storage?.persist?.().catch(() => {}); await keep(d); emit(true);
  if (!DEMO) fetch(img(i, 'thumb', 480) || img(i, 'still', 480) || img(i, 'back', 480)).then((r) => r.ok ? r.blob() : null).then((b) => { if (b) { d.thumb = b; keep(d); emit(true); } }).catch(() => {});
  pump(); return true;
}
// Bara det spelaren behöver.
const slim = (i) => { const r = {}; for (const k of ['Id', 'Name', 'Type', 'MediaType', 'SeriesId', 'SeriesName', 'ParentIndexNumber', 'IndexNumber', 'ProductionYear', 'RunTimeTicks', 'ServerId', 'ImageTags', 'BackdropImageTags', 'ParentThumbItemId', 'ParentThumbImageTag', 'SeriesThumbImageTag', 'SeriesPrimaryImageTag', 'ParentBackdropItemId', 'ParentBackdropImageTags', 'n']) if (i[k] != null) r[k] = i[k]; return r; };
export function pause(d) { d.state = 'pause'; d.ctl?.abort(); keep(d); emit(true); pump(); }
export function resume(d) { d.state = 'queue'; d.err = ''; keep(d); emit(true); pump(); }
export async function remove(d) {
  d.gone = true; d.ctl?.abort(); const k = list.indexOf(d); if (k >= 0) list.splice(k, 1); emit(true);
  await tx('readwrite', (s) => s.delete(d.id)).catch(() => {});
  if (!DEMO) { if (cur === d) await running; await disk('remove', { id: d.id }).catch(() => {}); }
  pump();
}
// Hämtar om en film som sparats i ett format webbläsaren inte kan spela.
export async function redo(d) { const { item, title, sub, at, thumb, want, id } = d; await remove(d); const n = { id, item, title, sub, at, thumb, want, type: 'mp4', size: 0, got: 0, ms: 0, state: 'queue', subs: [], pos: 0, mode: 'hls' }; list.unshift(n); await keep(n); emit(true); pump(); }
export const savePos = (d, t) => { d.pos = t; keep(d); emit(true); };

/* ---------- Själva hämtningen, en fil i taget ---------- */
let cur, running, locked, awake;
async function pump() {
  if (cur || !store.token) return;
  // Har man appen öppen i flera flikar laddar bara en av dem.
  if (!locked && !DEMO) { if (locked === false) return; locked = false; navigator.locks.request('akeflix-nedladdning', () => { locked = true; pump(); return new Promise(() => {}); }); return; }
  const d = list.filter((x) => x.state === 'queue').sort((a, b) => a.at - b.at)[0];
  if (!d) { awake?.release().catch(() => {}); awake = null; return; }
  cur = d; d.state = 'run'; d.ctl = new AbortController(); d.win = []; d.speed = 0; emit(true); stayAwake();
  running = (DEMO ? fake : fetchIt)(d).then(async () => { if (d.gone) return; await extras(d); d.state = 'done'; d.done = Date.now(); toast(tr('{x} är nedladdad', { x: [d.title, d.item.Type === 'Episode' ? d.sub : ''].filter(Boolean).join(' ') })); })
    .catch((e) => { if (d.gone || d.state !== 'run') return; d.state = 'fail'; d.err = e.message === 'full' ? tr('Det finns inte plats på enheten.') : e.status === 403 || e.status === 401 ? tr('Ditt konto får inte göra det här.') : tr('Tappade kontakten med servern. Det som är hämtat är sparat.'); });
  await running; cur = null; if (!d.gone) keep(d); emit(true); pump();
}
// Mobilen pausar sidan om skärmen släcks, så håll den tänd medan något laddas.
async function stayAwake() { if (awake || document.hidden) return; try { awake = await navigator.wakeLock?.request('screen'); awake?.addEventListener('release', () => { awake = null; }); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && cur) stayAwake(); });
addEventListener('online', () => list.filter((d) => d.state === 'fail').forEach(resume));

function tickOf(d) {
  let last = performance.now(), saved = last;
  return (n) => {
    const t = performance.now(); d.got += n; d.ms += Math.min(t - last, 5000); last = t;
    d.win.push([t, d.got]); while (d.win.length > 2 && t - d.win[0][0] > 6000) d.win.shift();
    const [a, g] = d.win[0]; d.speed = t - a > 400 ? (d.got - g) / (t - a) * 1000 : d.speed;
    if (t - saved > 3000) { saved = t; keep(d); if (!DEMO) disk('flush').catch(() => {}); }
  };
}
// Kan webbläsaren spela originalfilen hämtas den rakt av. Annars hämtas samma ompackade version som vid streaming,
// i små bitar som läggs efter varandra i en mp4.
async function fetchIt(d) {
  if (d.mode === 'raw' || !d.mode && d.got) return get(d); // påbörjad före den här versionen, eller redan avgjort
  const info = await post(`/Items/${d.item.Id}/PlaybackInfo`, { UserId: uid(), MediaSourceId: d.id, StartTimeTicks: 0, MaxStreamingBitrate: 120e6, SubtitleStreamIndex: -1, DeviceProfile: profile(), EnableDirectPlay: d.mode !== 'hls', EnableDirectStream: true, EnableTranscoding: true, AllowVideoStreamCopy: true, AllowAudioStreamCopy: true }, { userId: uid() });
  const m = info.MediaSources?.find((x) => x.Id === d.id) || info.MediaSources?.[0];
  if (!d.mode) d.mode = m?.SupportsDirectPlay || !m?.TranscodingUrl ? 'raw' : 'hls';
  if (d.mode === 'raw') return get(d);
  if (!m?.TranscodingUrl) throw Object.assign(new Error('http'), { status: 415, hard: true });
  const stop = () => api('/Videos/ActiveEncodings', { method: 'DELETE', q: { deviceId: store.deviceId, playSessionId: info.PlaySessionId } }).catch(() => {});
  try { await pieces(d, abs(m.TranscodingUrl)); } finally { stop(); }
}
const bad = (r) => Object.assign(new Error('http'), { status: r.status, hard: r.status === 401 || r.status === 403 });
async function playlist(u, sig) {
  for (let k = 0; k < 2; k++) {
    const r = await fetch(u, { signal: sig }); if (!r.ok) throw bad(r);
    const t = await r.text(), base = r.url || u;
    if (!/#EXTINF/.test(t)) { u = new URL(t.split(/\r?\n/).find((l) => l && l[0] !== '#'), base).href; continue; }
    const out = { init: null, segs: [] }; let dur = 0;
    for (const l of t.split(/\r?\n/)) {
      if (l.startsWith('#EXT-X-MAP')) out.init = new URL(/URI="([^"]+)"/.exec(l)[1], base).href;
      else if (l.startsWith('#EXTINF')) dur = parseFloat(l.slice(8));
      else if (l && l[0] !== '#') out.segs.push([new URL(l, base).href, dur]);
    }
    return out;
  }
  throw new Error('spellista');
}
async function pieces(d, u) {
  const tick = tickOf(d), sig = d.ctl.signal, tries = async (f) => { for (let miss = 0; ; ) try { return await f(); } catch (e) { if (sig.aborted || e.hard || ++miss > 5) throw e; d.speed = 0; emit(false); await new Promise((r) => setTimeout(r, miss * 3000)); if (sig.aborted) throw e; } };
  const grab = async (x) => { const r = await fetch(x, { signal: sig }); if (!r.ok) throw bad(r); return r.arrayBuffer(); };
  const pl = await tries(() => playlist(u, sig)), total = pl.segs.reduce((a, s) => a + s[1], 0);
  await disk('open', { id: d.id });
  try {
    // Fortsätt efter sista hela biten. Ser listan annorlunda ut än sist börjar vi om.
    if (!d.hls || d.hls.n !== pl.segs.length) { d.hls = { n: pl.segs.length, init: 0, segs: [] }; d.got = 0; }
    d.got = d.hls.segs.reduce((a, s) => a + s[1], d.hls.init); await disk('cut', { to: d.got });
    const put = async (b) => { const n = b.byteLength; await disk('write', { buf: b, at: d.got }, [b]); tick(n); return n; };
    if (!d.hls.init && pl.init) { d.got = 0; d.hls.init = await put(await tries(() => grab(pl.init))); }
    let sec = d.hls.segs.reduce((a, s) => a + s[0], 0);
    for (let k = d.hls.segs.length; k < pl.segs.length; k++) {
      const b = await tries(() => grab(pl.segs[k][0])); if (sig.aborted) throw new Error('stopp');
      d.hls.segs.push([pl.segs[k][1], await put(b)]); sec += pl.segs[k][1]; d.part = sec / total; d.size = Math.round(d.got / d.part); show();
    }
    d.size = d.got; d.part = 1; d.type = 'mp4';
  } finally { await disk('close').catch(() => {}); }
}
// Läser bitarna från enheten åt spelaren (hls.js).
export async function loader(d) {
  const f = await file(d), at = [d.hls.init]; d.hls.segs.forEach((s) => at.push(at.at(-1) + s[1]));
  const text = `#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-TARGETDURATION:${Math.ceil(Math.max(...d.hls.segs.map((s) => s[0])))}\n${d.hls.init ? '#EXT-X-MAP:URI="start"\n' : ''}${d.hls.segs.map((s, k) => `#EXTINF:${s[0]},\n${k}`).join('\n')}\n#EXT-X-ENDLIST`;
  return class {
    constructor() { const z = () => ({ start: 0, first: 0, end: 0 }); this.stats = { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0, loading: z(), parsing: { start: 0, end: 0 }, buffering: z() }; }
    async load(ctx, _, cb) {
      this.context = ctx; const s = this.stats, n = ctx.url.split('/').pop(); s.loading.start = performance.now();
      await new Promise((r) => setTimeout(r)); // hls.js räknar med att svaret aldrig kommer direkt
      try {
        const data = n === 'film.m3u8' ? text : await (n === 'start' ? f.slice(0, d.hls.init) : f.slice(at[+n], at[+n + 1])).arrayBuffer();
        if (this.dead) return; s.loaded = s.total = data.byteLength || data.length; s.loading.first = s.loading.end = performance.now();
        cb.onSuccess({ url: ctx.url, data, code: 200 }, s, ctx, null);
      } catch (e) { if (!this.dead) cb.onError({ code: 0, text: String(e) }, ctx, null, s); }
    }
    abort() { this.dead = this.stats.aborted = true; } destroy() { this.dead = true; } getCacheAge() { return null; } getResponseHeader() { return null; }
  };
}
let shown = 0; const show = () => { const t = performance.now(); if (t - shown > 300) { shown = t; emit(false); } };
async function get(d) {
  const tick = tickOf(d), sig = d.ctl.signal;
  d.got = await disk('open', { id: d.id });
  try {
    const free = await navigator.storage.estimate().then((e) => e.quota - e.usage).catch(() => Infinity);
    if (d.size && d.size - d.got > free) throw new Error('full');
    for (let miss = 0; ; ) {
      if (d.size && d.got >= d.size) return;
      const from = d.got;
      try {
        const r = await fetch(authed(`/Items/${d.id}/Download`), { signal: sig, headers: from ? { Range: `bytes=${from}-` } : {} });
        if (r.status === 416) return;
        if (!r.ok) throw Object.assign(new Error('http'), { status: r.status, hard: r.status < 500 });
        if (from && r.status !== 206) { await disk('cut', { to: 0 }); d.got = 0; } // servern började om från början
        const len = +r.headers.get('Content-Length'); if (len) d.size = d.got + len;
        const rd = r.body.getReader(); d.win = []; let at = d.got;
        for (;;) { const { done, value } = await rd.read(); if (done) break; const n = value.byteLength, buf = value.byteLength === value.buffer.byteLength ? value.buffer : value.slice().buffer; await disk('write', { buf, at }, [buf]); at += n; miss = 0; tick(n); show(); }
        if (!d.size || d.got >= d.size) return;
        throw new Error('kort');
      } catch (e) {
        if (sig.aborted || e.hard || e.message === 'full' || ++miss > 5) throw e;
        d.speed = 0; emit(false); await new Promise((r) => setTimeout(r, miss * 3000));
        if (sig.aborted) throw e;
      }
    }
  } finally { await disk('close').catch(() => {}); }
}
async function extras(d) {
  if (DEMO) return;
  for (const x of d.want || []) try { const r = await fetch(authed(`/Videos/${d.item.Id}/${d.id}/Subtitles/${x.Index}/0/Stream.vtt`), { signal: AbortSignal.timeout(90000) }); if (r.ok) d.subs.push({ ...x, vtt: await r.text() }); } catch {}
}
// I demon räknas bara siffrorna upp.
async function fake(d) { const tick = tickOf(d); while (d.got < d.size) { await new Promise((r) => setTimeout(r, 250)); if (d.ctl.signal.aborted) throw new Error('stopp'); tick(Math.min(d.size - d.got, (85 + Math.random() * 50) * 1e6 / 4)); show(); } }
