import { tr, locale } from './lang.js';
// Chromecast. Pratar med Jellyfins officiella mottagarapp, som själv hämtar filmen från servern.
import { store, CFG, post } from './api.js';
import { toast, TICK } from './util.js';

const NS = 'urn:x-cast:com.connectsdk';
const FALLBACK_APP = 'F007D354';
let session = null, state = null, stateAt = 0, available = false, info = null, identifiedAt = 0, notify = () => {};
export const cast = {
  // Cast finns bara i Chrome/Edge (dator, Android) och bara på https.
  get supported() { return available; },
  get secure() { return window.isSecureContext; },
  get connected() { return !!session; },
  get name() { return session?.receiver?.friendlyName || 'Chromecast'; },
  address() { const c = CFG.cast || {}; return (c[location.hostname] || store.server || c['*'] || '').replace(/\/+$/, ''); },

  init(onChange) {
    notify = onChange;
    if (!window.isSecureContext || !window.chrome || document.querySelector('[data-cast]')) return;
    window.__onGCastApiAvailable = (ok) => {
      if (!ok) return;
      const c = chrome.cast;
      c.initialize(new c.ApiConfig(new c.SessionRequest(store.castApp || FALLBACK_APP), attach, () => {}), () => { available = true; notify(); }, () => {});
    };
    const s = document.createElement('script');
    s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js'; s.dataset.cast = 1;
    document.head.append(s);
  },

  connect() {
    return new Promise((res, rej) => chrome.cast.requestSession((s) => { attach(s); res(); }, (e) => rej(Object.assign(new Error(
      e.code === 'cancel' ? '' : e.code === 'receiver_unavailable' ? tr('Hittar ingen Chromecast på nätverket. Är den på, och på samma wifi?') : tr('Det gick inte att ansluta till Chromecasten.')), { code: e.code }))));
  },
  end() { session?.stop(() => {}, () => {}); detach(); },

  async send(command, options = {}) {
    if (!session) throw new Error(tr('Ingen Chromecast är ansluten.'));
    info ||= await fetch(new URL((CFG.jellyfin || '/jf') + '/System/Info/Public', location.href)).then((r) => r.json()).catch(() => null);
    const msg = { command, options, userId: store.userId, deviceId: store.deviceId, accessToken: store.token, serverAddress: cast.address(), serverId: store.serverId, serverVersion: info?.Version, receiverName: cast.name };
    return new Promise((res, rej) => session.sendMessage(NS, JSON.stringify(msg), res, () => rej(new Error(tr('Chromecasten svarade inte.')))));
  },
  play(list, start = 0) {
    return cast.send('PlayNow', { startPositionTicks: start, items: list.map((i) => ({ Id: i.Id, ServerId: i.ServerId, Name: i.Name, Type: i.Type, MediaType: i.MediaType, IsFolder: !!i.IsFolder })) });
  },
  volume(v) { session?.setReceiverVolumeLevel(Math.min(1, Math.max(0, v / 100)), () => {}, () => {}); },
  mute(m) { session?.setReceiverMuted(m, () => {}, () => {}); },

  // Samma form som en Jellyfin-session, så att fjärrkontrollen kan visa båda likadant.
  asSession() {
    if (!session) return null;
    const ps = state?.PlayState || {}, vol = session.receiver?.volume || {};
    const playing = !!state?.NowPlayingItem?.Id;
    return {
      Id: 'cast', DeviceName: cast.name, Client: 'Chromecast', isCast: true, _at: stateAt,
      NowPlayingItem: playing ? state.NowPlayingItem : null,
      PlayState: { ...ps, VolumeLevel: Math.round((vol.level ?? 1) * 100), IsMuted: !!vol.muted, CanSeek: true },
      SupportedCommands: ['SetVolume', 'ToggleMute', 'SetAudioStreamIndex', 'SetSubtitleStreamIndex'],
    };
  },
  async command(name, arg) {
    const s = cast.asSession();
    if (name === 'Seek') return cast.send('Seek', { position: arg / TICK });
    if (name === 'SetVolume') { cast.volume(arg); return; }
    if (name === 'ToggleMute') { cast.mute(!s.PlayState.IsMuted); return; }
    if (name.endsWith('StreamIndex')) return cast.send(name, { index: arg });
    return cast.send(name);
  },
};

function attach(s) {
  if (session === s) return;
  session = s;
  s.addMessageListener(NS, (_, m) => {
    try { if (typeof m === 'string') m = JSON.parse(m); } catch { return; }
    if (m.type === 'connectionerror') return toast(tr('Chromecasten når inte servern på {x}. Se "Chromecast hemma" i guiden.', { x: cast.address() || tr('den adressen') }), true);
    if (m.type === 'playbackerror') return toast(tr('Chromecasten kunde inte spela den här filen.'), true);
    if (m.type === 'playbackstop') { 
      // Mottagaren svarar på Identify med just "playbackstop" om något redan spelas.
      state = Date.now() - identifiedAt < 4000 && m.data?.ItemId ? m.data : null; stateAt = Date.now(); return notify(); }
    if (m.data?.ItemId) { state = m.data; stateAt = Date.now(); notify(); }
  });
  s.addUpdateListener((alive) => { if (!alive) detach(); else notify(); });
  if (!cast.address()) toast(tr('Ingen Chromecast-adress är angiven i config.js.'), true);
  identifiedAt = Date.now();
  cast.send('Identify').catch(() => {});
  attached(); notify();
}
let attached = () => {};
export const onCastAttach = (f) => { attached = f; };
function detach() { session = null; state = null; notify(); }
