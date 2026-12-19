import { tr, locale, ui as prefs } from './lang.js';
// Spelaren för den här enheten.
import { api, post, uid, authed, abs, base, authHeader, store, save, img, queueFrom, item as getItem, DEMO } from './api.js';
import { html, $, $$, set, icon, clock, titleOf, subOf, toast, sheet, TICK } from './util.js';

const root = $('#player');
let v, hls, S = null, run = 0, idle, rep, onEnd = () => {};
export const playerEvents = { closed: (f) => { onEnd = f; } };
export const active = () => S;

/* ---------- Vad klarar webbläsaren? ---------- */
function profile() {
  const el = document.createElement('video');
  const MS = window.ManagedMediaSource || window.MediaSource;
  const ok = (t) => !!el.canPlayType(t).replace('no', '');
  const ms = (t) => MS ? MS.isTypeSupported(t) : ok(t);
  const vc = { h264: 'avc1.640029', hevc: 'hvc1.1.6.L120.90', av1: 'av01.0.08M.08', vp9: 'vp09.00.10.08' };
  const ac = { aac: 'mp4a.40.2', mp3: 'mp3', ac3: 'ac-3', eac3: 'ec-3', opus: 'opus', flac: 'flac' };
  const pick = (o, f) => Object.keys(o).filter((k) => f(`video/mp4; codecs="${o[k]}"`));
  const dv = pick(vc, ok), da = pick(ac, ok), tv = pick(vc, ms), ta = pick(ac, ms);
  const dp = [{ Type: 'Video', Container: 'mp4,m4v', VideoCodec: dv.join(), AudioCodec: da.join() }];
  if (dv.includes('h264')) dp.push({ Type: 'Video', Container: 'mov', VideoCodec: 'h264', AudioCodec: da.join() });
  if (ok('video/webm; codecs="vp9,opus"')) dp.push({ Type: 'Video', Container: 'webm', VideoCodec: 'vp8,vp9,av1', AudioCodec: 'opus,vorbis' });
  if (ok('video/x-matroska')) dp.push({ Type: 'Video', Container: 'mkv', VideoCodec: dv.join(), AudioCodec: da.join() });
  return {
    Name: 'Akeflix', MaxStreamingBitrate: 120e6, MaxStaticBitrate: 120e6, DirectPlayProfiles: dp,
    // mkv packas om till fmp4 utan att bilden omkodas, så länge webbläsaren klarar kodeken. Viktigt på en Pi.
    TranscodingProfiles: [{ Type: 'Video', Container: 'mp4', Protocol: 'hls', Context: 'Streaming', VideoCodec: tv.join() || 'h264', AudioCodec: ta.join() || 'aac', MaxAudioChannels: ta.includes('eac3') ? '6' : '2', MinSegments: 1, BreakOnNonKeyFrames: true }],
    CodecProfiles: [
      { Type: 'VideoAudio', Conditions: [{ Condition: 'Equals', Property: 'IsSecondaryAudio', Value: 'false', IsRequired: false }] },
      { Type: 'Video', Codec: 'h264', Conditions: [{ Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'high|main|baseline|constrained baseline', IsRequired: false }, { Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '52', IsRequired: false }] },
      { Type: 'Video', Codec: 'hevc', Conditions: [{ Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false }, { Condition: 'NotEquals', Property: 'VideoRangeType', Value: 'DOVI', IsRequired: false }] },
    ],
    SubtitleProfiles: [{ Format: 'vtt', Method: 'External' }],
    ResponseProfiles: [],
  };
}

/* ---------- Starta ---------- */
export async function play(first, start = 0) {
  if (S) await stop(false);
  const me = ++run;
  ui(); root.hidden = false; document.body.classList.add('playing'); root.classList.add('busy');
  S = { item: first, queue: [first], at: 0, level: 0, audio: null, sub: null, start };
  labels();
  try { await load(start); } catch (e) { if (me === run) { toast(e.message, true); close(); } return; }
  queueFrom(first).then((q) => { if (me === run && S) { S.queue = q; S.at = 0; labels(); } });
}

async function load(start) {
  const me = ++run, s = S, i = s.item;
  root.classList.add('busy');
  const info = await post(`/Items/${i.Id}/PlaybackInfo`, {
    UserId: uid(), StartTimeTicks: Math.round(start), MaxStreamingBitrate: store.quality || 120e6, MediaSourceId: s.src?.Id,
    AudioStreamIndex: s.audio, SubtitleStreamIndex: s.sub, DeviceProfile: profile(), AutoOpenLiveStream: true,
    EnableDirectPlay: s.level === 0 && !s.noDirect, EnableDirectStream: s.level < 2, EnableTranscoding: true, AllowVideoStreamCopy: s.level < 2, AllowAudioStreamCopy: s.level < 2,
  }, { userId: uid() });
  if (me !== run) return;
  const src = info.MediaSources?.[0];
  if (!src || info.ErrorCode) throw new Error(info.ErrorCode === 'NoCompatibleStream' ? tr('Filen går inte att spela här, och servern får inte omkoda den.') : tr('Servern hittar ingen spelbar fil för den här titeln.'));
  release();
  s.src = src; s.psid = info.PlaySessionId; s.started = false; s.start = start;
  s.audio ??= src.DefaultAudioStreamIndex ?? null; s.sub ??= src.DefaultSubtitleStreamIndex ?? -1;
  s.runtime = src.RunTimeTicks || i.RunTimeTicks || 0;
  const direct = s.level === 0 && src.SupportsDirectPlay && !s.noDirect;
  const u = DEMO ? DEMO.video : direct ? authed(`/Videos/${i.Id}/stream`, { static: true, mediaSourceId: src.Id, deviceId: store.deviceId, tag: src.ETag }) : src.TranscodingUrl && abs(src.TranscodingUrl);
  if (!u) throw new Error(tr('Servern kunde inte förbereda filen.'));
  s.method = direct ? 'DirectPlay' : 'Transcode';
  // Filen kan ha bytts ut mot en kortare. Demofilmen är bara 90 sekunder, så där skalas positionen om.
  if (s.runtime && start > s.runtime - 5 * TICK) start = s.start = DEMO ? start / (s.item.RunTimeTicks || start) * s.runtime : 0;
  const sec = start / TICK;
  if (!direct && !DEMO && window.Hls?.isSupported()) {
    // Generösa tidsgränser: en Pi kan behöva en stund på sig för första biten.
    hls = new Hls({ startPosition: sec, maxBufferLength: 40, backBufferLength: 60, manifestLoadingTimeOut: 60000, levelLoadingTimeOut: 60000, fragLoadingTimeOut: 90000 });
    hls.on(Hls.Events.ERROR, (_, d) => {
      if (!d.fatal || me !== run) return;
      if (d.type === 'mediaError' && !s.recovered) { s.recovered = true; hls.recoverMediaError(); } else fallback();
    });
    hls.loadSource(u); hls.attachMedia(v);
  } else {
    v.src = u;
    if (sec > 1) v.addEventListener('loadedmetadata', () => { if (me === run) v.currentTime = sec; }, { once: true });
  }
  subtitles(); labels(); segments(i.Id, me);
  v.play().catch((e) => { if (e.name === 'NotAllowedError' && me === run) { root.classList.remove('busy'); wake(); toast(tr('Tryck på play för att starta.')); } });
}

// Om direktspelning fallerar: packa om. Om det också fallerar: koda om.
function fallback() {
  if (!S || S.falling) return;
  if (S.level >= 2) { toast(tr('Filen gick inte att spela upp.'), true); return close(); }
  S.falling = true; S.level++;
  load(now() || S.start).catch((e) => { toast(e.message, true); close(); }).finally(() => { if (S) S.falling = false; });
}
function release() {
  hls?.destroy(); hls = null; $$('track', v).forEach((t) => { URL.revokeObjectURL(t.src); t.remove(); });
  if (S?.psid && S.method === 'Transcode') api('/Videos/ActiveEncodings', { method: 'DELETE', q: { deviceId: store.deviceId, playSessionId: S.psid }, keepalive: true }).catch(() => {});
}

/* ---------- Undertexter och ljudspår ---------- */
const streams = (t) => S?.src?.MediaStreams?.filter((x) => x.Type === t) || [];
const isBurned = (n) => { const x = streams('Subtitle').find((y) => y.Index === n); return !!x && x.DeliveryMethod !== 'External'; };
async function subtitles() {
  $$('track', v).forEach((t) => { URL.revokeObjectURL(t.src); t.remove(); });
  const s = S, x = streams('Subtitle').find((y) => y.Index === s.sub);
  if (!x || x.DeliveryMethod !== 'External' || !x.DeliveryUrl) return;
  try {
    const u = new URL(abs(DEMO && prefs.lang === 'en' ? 'demo/film.en.vtt' : x.DeliveryUrl)); if (!/apikey|api_key/i.test(u.search)) u.searchParams.set('ApiKey', store.token);
    const r = await fetch(u); if (!r.ok) throw 0;
    const b = URL.createObjectURL(new Blob([await r.text()], { type: 'text/vtt' }));
    if (S !== s || s.sub !== x.Index) return URL.revokeObjectURL(b);
    const t = document.createElement('track'); t.kind = 'subtitles'; t.label = x.DisplayTitle || tr('Undertext'); t.srclang = (x.Language || 'und').slice(0, 2); t.src = b; t.default = true;
    t.onload = lift; v.append(t); t.track.mode = 'showing';
  } catch { toast(tr('Undertexten gick inte att hämta.'), true); }
}
export function setSub(n) {
  if (!S || S.sub === n) return;
  const reload = isBurned(S.sub) || isBurned(n); S.sub = n;
  if (reload) load(now()).catch((e) => toast(e.message, true)); else { subtitles(); report(); }
}
export function setAudio(n) {
  if (!S || S.audio === n) return;
  S.audio = n; S.noDirect = n !== S.src.DefaultAudioStreamIndex;
  load(now()).catch((e) => toast(e.message, true));
}

/* ---------- Hoppa över intro ---------- */
async function segments(id, me) {
  S.segs = [];
  const r = await api(`/MediaSegments/${id}`).catch(() => null);
  if (me === run && S && r?.Items) S.segs = r.Items.filter((x) => ['Intro', 'Recap', 'Outro'].includes(x.Type));
}

/* ---------- Rapportera till servern, så att "Fortsätt titta" stämmer ---------- */
export const now = () => S ? (S.started ? v.currentTime * TICK : S.start || 0) : 0;
const body = () => ({ ItemId: S.item.Id, MediaSourceId: S.src?.Id, PlaySessionId: S.psid, PositionTicks: Math.round(now()), IsPaused: v.paused, IsMuted: v.muted, VolumeLevel: Math.round(v.volume * 100), CanSeek: true, PlayMethod: S.method, AudioStreamIndex: S.audio, SubtitleStreamIndex: S.sub, RepeatMode: 'RepeatNone' });
function report() { if (S?.started) post('/Sessions/Playing/Progress', body()).catch(() => {}); }
async function stop(wait = true) {
  if (!S) return;
  clearInterval(rep);
  const b = body(), was = S.started; release(); run++; S = null;
  v.pause(); v.removeAttribute('src'); v.load();
  if (was) { const p = post('/Sessions/Playing/Stopped', b).catch(() => {}); if (wait) await p; }
}
addEventListener('pagehide', () => { if (S?.started) api('/Sessions/Playing/Stopped', { method: 'POST', body: body(), keepalive: true }).catch(() => {}); });

export async function close() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  root.hidden = true; document.body.classList.remove('playing');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  await stop(); onEnd();
}
export function step(d) {
  if (!S) return;
  const n = S.queue[S.at + d];
  if (!n) { if (d > 0) close(); else seek(0); return; }
  const q = S.queue, at = S.at + d; stop(false);
  S = { item: n, queue: q, at, level: 0, audio: null, sub: null, start: 0 };
  labels(); load(0).catch((e) => { toast(e.message, true); close(); });
}
export const seek = (t) => { if (S) { v.currentTime = Math.max(0, Math.min(t, S.runtime || t)) / TICK; wake(); tick(); } };
export const toggle = () => v.paused ? v.play().catch(() => {}) : v.pause();
export const setVolume = (n) => { v.volume = Math.min(1, Math.max(0, n)); v.muted = false; save({ volume: v.volume }); };
export const toggleMute = () => { v.muted = !v.muted; };

/* ---------- Gränssnitt ---------- */
// Vid språkbyte ritas spelarens knappar om.
export const redraw = () => { if (!S) { set(root, ''); v = null; } };
function ui() {
  if (v) return;
  set(root, html`<video playsinline></video><div class="spin"></div>
    <div class="p-top"><button class="ib" data-p="close" aria-label="${tr('Stäng spelaren')}">${icon('back')}</button><div class="p-t"><b></b><span></span></div></div>
    <button class="btn lit p-skip" data-p="skip" hidden></button>
    <div class="p-bot"><div class="p-seek"><div class="p-tip" hidden><i></i><span></span></div><input type="range" min="0" max="1000" value="0" step="0.1" aria-label="${tr('Position')}"></div>
      <div class="p-row"><button class="ib" data-p="toggle" aria-label="${tr('Spela eller pausa')}">${icon('pause')}</button><button class="ib" data-p="b10" aria-label="${tr('Bakåt 10 sekunder')}">${icon('back10')}</button><button class="ib" data-p="f10" aria-label="${tr('Framåt 10 sekunder')}">${icon('fwd10')}</button><button class="ib" data-p="next" aria-label="${tr('Nästa avsnitt')}">${icon('next')}</button>
      <span class="p-time"></span><span class="grow"></span>
      <button class="ib p-vol" data-p="mute" aria-label="${tr('Ljud av eller på')}">${icon('vol')}</button><input class="p-vol" type="range" min="0" max="100" aria-label="${tr('Volym')}">
      <button class="ib" data-p="tracks" aria-label="${tr('Ljud och undertexter')}">${icon('tracks')}</button><button class="ib" data-p="pip" aria-label="${tr('Bild i bild')}">${icon('pip')}</button><button class="ib" data-p="full" aria-label="${tr('Helskärm')}">${icon('full')}</button></div></div>`);
  v = $('video', root);
  v.volume = store.volume ?? 1;
  const sk = $('.p-seek input', root), vol = $('input.p-vol', root), tip = $('.p-tip', root);
  if (!document.pictureInPictureEnabled) $('[data-p=pip]', root).hidden = true;
  v.addEventListener('playing', () => {
    root.classList.remove('busy');
    if (S && !S.started) { S.started = true; post('/Sessions/Playing', body()).catch(() => {}); clearInterval(rep); rep = setInterval(report, 10000); media(); }
  });
  v.addEventListener('waiting', () => root.classList.add('busy'));
  v.addEventListener('canplay', () => root.classList.remove('busy'));
  for (const e of ['play', 'pause']) v.addEventListener(e, () => { set($('[data-p=toggle]', root), icon(v.paused ? 'play' : 'pause')); wake(); report(); });
  v.addEventListener('seeked', report);
  v.addEventListener('volumechange', () => { set($('button.p-vol', root), icon(v.muted ? 'mute' : 'vol')); vol.value = v.muted ? 0 : v.volume * 100; fill(vol); });
  v.addEventListener('timeupdate', tick);
  v.addEventListener('ended', () => step(1));
  v.addEventListener('error', () => { if (S && !hls && v.getAttribute('src')) fallback(); });
  vol.value = v.volume * 100; fill(vol); vol.oninput = () => setVolume(vol.value / 100);
  let drag = false;
  sk.oninput = () => { drag = true; fill(sk); bubble(sk.value / 1000); };
  sk.onchange = () => { drag = false; tip.hidden = true; seek(sk.value / 1000 * S.runtime); };
  sk.onpointermove = (e) => { if (e.pointerType === 'mouse' || drag) { const r = sk.getBoundingClientRect(); bubble(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))); } };
  sk.onpointerleave = () => { if (!drag) tip.hidden = true; };
  ui.drag = () => drag;
  function bubble(f) {
    if (!S?.runtime) return; const t = f * S.runtime, i = $('i', tip); tip.hidden = false; tip.style.left = f * 100 + '%'; $('span', tip).textContent = clock(t);
    // Miniatyrbilder, om servern har skapat dem (Trickplay).
    const tp = S.item.Trickplay?.[S.src?.Id], k = tp && Object.keys(tp)[0], m = tp?.[k];
    i.hidden = !m; if (!m) return;
    const n = Math.floor(t / 1e4 / m.Interval), per = m.TileWidth * m.TileHeight, c = n % per;
    i.style.cssText = `width:${m.Width}px;height:${m.Height}px;background:url("${authed(`/Videos/${S.item.Id}/Trickplay/${k}/${Math.floor(n / per)}.jpg`, { mediaSourceId: S.src.Id })}") -${(c % m.TileWidth) * m.Width}px -${Math.floor(c / m.TileWidth) * m.Height}px`;
  }
  root.onpointermove = wake;
  root.onclick = (e) => {
    const a = e.target.closest('[data-p]')?.dataset.p;
    if (!a) { if (e.target === v || e.target.matches('.p-top,.p-bot')) { if (matchMedia('(hover:hover)').matches && e.target === v) toggle(); else if (e.target === v) { root.classList.toggle('idle'); lift(); } } return; }
    ({ close, toggle, b10: () => seek(now() - 10 * TICK), f10: () => seek(now() + 10 * TICK), next: () => step(1), mute: toggleMute, tracks: menu, full, pip: () => (document.pictureInPictureElement ? document.exitPictureInPicture() : v.requestPictureInPicture()).catch(() => {}), skip: () => { const g = seg(); if (g) g.Type === 'Outro' && S.queue[S.at + 1] ? step(1) : seek(g.EndTicks); } })[a]();
  };
  v.addEventListener('dblclick', full);
}
const full = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
  else v.webkitEnterFullscreen?.(); // iPhone
};
// Lyft undertexten när reglagen syns.
function lift() { const on = !root.classList.contains('idle'); for (const t of v?.textTracks || []) for (const c of t.cues || []) if (c.line === 'auto' || c.line === -4) c.line = on ? -4 : 'auto'; }
function wake() { const was = root.classList.contains('idle'); root.classList.remove('idle'); if (was) lift(); clearTimeout(idle); idle = setTimeout(() => { if (v && !v.paused && !$('dialog', root)) { root.classList.add('idle'); lift(); } }, 3000); }
export const fill = (r) => r.style.setProperty('--f', ((r.value - r.min) / (r.max - r.min) * 100 || 0) + '%');
const seg = () => S?.segs?.find((x) => now() >= x.StartTicks && now() < x.EndTicks - 2 * TICK);
function tick() {
  if (!S) return;
  const t = now(), sk = $('.p-seek input', root);
  if (!ui.drag()) { sk.value = S.runtime ? t / S.runtime * 1000 : 0; fill(sk); }
  $('.p-time', root).textContent = `${clock(t)} / ${clock(S.runtime)}`;
  const g = seg(), b = $('.p-skip', root); b.hidden = !g;
  if (g) b.textContent = g.Type === 'Intro' ? tr('Hoppa över intro') : g.Type === 'Recap' ? tr('Hoppa över tillbakablick') : S.queue[S.at + 1] ? tr('Nästa avsnitt') : tr('Hoppa över eftertexter');
}
function labels() {
  if (!S) return; $('.p-t b', root).textContent = titleOf(S.item); $('.p-t span', root).textContent = subOf(S.item);
  $('[data-p=next]', root).hidden = !S.queue[S.at + 1]; tick(); wake();
}
function media() {
  if (!('mediaSession' in navigator)) return;
  const m = navigator.mediaSession, a = img(S.item, 'poster', 400);
  m.metadata = new MediaMetadata({ title: titleOf(S.item), artist: String(subOf(S.item)), artwork: a ? [{ src: a }] : [] });
  const h = { play: () => v.play(), pause: () => v.pause(), seekbackward: () => seek(now() - 10 * TICK), seekforward: () => seek(now() + 10 * TICK), nexttrack: () => step(1) };
  for (const k in h) try { m.setActionHandler(k, h[k]); } catch {}
}

const QUAL = [[0, 'Original'], ...[20, 10, 6, 3, 1.5].map((n) => [n * 1e6, n])];
export const trackList = (list, cur, kind, off) => html`<div class="opts">${off ? html`<button data-v="${kind}:-1" aria-pressed="${String(cur == null || cur < 0)}">${tr('Av')}</button>` : ''}${list.map((x) => html`<button data-v="${kind}:${x.Index}" aria-pressed="${String(x.Index === cur)}">${x.DisplayTitle || x.Title || x.Language || tr('Spår {x}', { x: x.Index })}</button>`)}</div>`;
function menu() {
  const a = streams('Audio'), t = streams('Subtitle'), copy = /VideoCodec=copy/i.test(S.src?.TranscodingUrl || '');
  const re = [].concat(S.src?.TranscodingReasons || []).join(', ');
  sheet(tr('Ljud och undertexter'), html`
    ${a.length ? html`<h3>${tr('Ljud')}</h3>${trackList(a, S.audio, 'a')}` : ''}
    <h3>${tr('Undertexter')}</h3>${t.length ? trackList(t, S.sub, 's', true) : html`<p class="sheet-p">${tr('Filen har inga undertexter.')}</p>`}
    <h3>${tr('Kvalitet')}</h3><div class="opts">${QUAL.map(([b, n]) => html`<button data-v="q:${b}" aria-pressed="${String((store.quality || 0) === b)}">${b ? `${n.toLocaleString(locale())} Mbit/s` : n}</button>`)}</div>
    <p class="sheet-p">${S.method === 'DirectPlay' ? tr('Filen spelas precis som den är. Servern behöver bara skicka den.') : `${tr('Servern packar om eller kodar om filen medan du tittar{x}.', { x: re ? ` (${re})` : '' })} ${copy ? '' : tr('Hackar det? En Raspberry Pi orkar sällan koda om HD-film, prova Original och en undertext i textformat.')}`}</p>`,
  (val) => {
    const [k, n] = val.split(':');
    if (k === 'a') setAudio(+n); else if (k === 's') setSub(+n);
    else { save({ quality: +n }); S.level = 0; load(now()).catch((e) => toast(e.message, true)); }
  });
}

document.addEventListener('keydown', (e) => {
  if (!S || root.hidden || $('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  const inRange = e.target.matches?.('input');
  const k = { ' ': toggle, k: toggle, ArrowLeft: () => seek(now() - 10 * TICK), j: () => seek(now() - 10 * TICK), ArrowRight: () => seek(now() + 10 * TICK), l: () => seek(now() + 10 * TICK), ArrowUp: () => setVolume(v.volume + 0.05), ArrowDown: () => setVolume(v.volume - 0.05), f: full, m: toggleMute, n: () => step(1), c: menu, Escape: close }[e.key];
  if (!k || (inRange && e.target.matches('.p-vol') && e.key.startsWith('Arrow'))) return;
  if (e.key === ' ' && e.target.matches?.('button')) return;
  e.preventDefault(); k(); wake();
});

// Kommandon från andra enheter.
export const incoming = {
  async Play(d) { if (!d.ItemIds?.length) return; const i = await getItem(d.ItemIds[d.StartIndex || 0]); play(i, d.StartPositionTicks || 0); },
  Playstate(d) { if (!S) return; ({ PlayPause: toggle, Pause: () => v.pause(), Unpause: () => v.play().catch(() => {}), Stop: close, Seek: () => seek(d.SeekPositionTicks || 0), NextTrack: () => step(1), PreviousTrack: () => step(-1), FastForward: () => seek(now() + 30 * TICK), Rewind: () => seek(now() - 10 * TICK) })[d.Command]?.(); },
  GeneralCommand(d) {
    const a = d.Arguments || {};
    if (d.Name === 'DisplayMessage') return toast([a.Header, a.Text].filter(Boolean).join(': '));
    if (d.Name === 'DisplayContent' && a.ItemId) { location.hash = '#/titel/' + a.ItemId; return; }
    if (d.Name === 'GoHome') { location.hash = '#/'; return; }
    if (!S) return;
    ({ SetVolume: () => setVolume(+a.Volume / 100), VolumeUp: () => setVolume(v.volume + 0.05), VolumeDown: () => setVolume(v.volume - 0.05), ToggleMute: toggleMute, Mute: () => { v.muted = true; }, Unmute: () => { v.muted = false; }, SetAudioStreamIndex: () => setAudio(+a.Index), SetSubtitleStreamIndex: () => setSub(+a.Index) })[d.Name]?.();
  },
};
