// Håller reda på vilka enheter som finns och vilken av dem du styr.
import { api, post, uid, store, save, base, queueFrom, DEMO } from './api.js';
import { cast, onCastAttach } from './cast.js';

let sessions = [], timer;
const subs = new Set();
export const onChange = (f) => { subs.add(f); return () => subs.delete(f); };
const emit = () => subs.forEach((f) => f());

// Andra fönster på servern som går att fjärrstyra, plus Chromecasten om den är ansluten.
export const devices = () => [cast.asSession(), ...sessions].filter(Boolean);
export const target = () => store.target ? devices().find((s) => s.Id === store.target) || null : null;
export function setTarget(id) { save({ target: id || null }); emit(); poll(); }

export async function poll() {
  clearTimeout(timer);
  if (store.token && !document.hidden) {
    try {
      const r = await api('/Sessions', { q: { controllableByUserId: uid(), activeWithinSeconds: 900 } });
      const t0 = Date.now();
      sessions = r.filter((s) => s.DeviceId !== store.deviceId && s.SupportsRemoteControl)
        .map((s) => ({ ...s, _at: t0 })).sort((a, b) => !!b.NowPlayingItem - !!a.NowPlayingItem || a.DeviceName.localeCompare(b.DeviceName, 'sv'));
      emit();
    } catch {}
  }
  clearTimeout(timer);
  timer = setTimeout(poll, target() ? 2000 : 12000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

// Servern rapporterar position med några sekunders mellanrum; däremellan räknar vi själva.
export function position(s) {
  const p = s?.PlayState; if (!p) return 0;
  const t = (p.PositionTicks || 0) + (p.IsPaused ? 0 : (Date.now() - s._at) * 1e4);
  return Math.min(t, s.NowPlayingItem?.RunTimeTicks || t);
}
export const can = (s, c) => !!s?.SupportedCommands?.includes(c);

export async function command(s, name, arg) {
  // Visa ändringen direkt, rätta vid nästa avläsning.
  const p = s.PlayState || {};
  if (name === 'PlayPause') { p.PositionTicks = position(s); s._at = Date.now(); p.IsPaused = !p.IsPaused; }
  if (name === 'Seek') { p.PositionTicks = arg; s._at = Date.now(); }
  if (name === 'SetVolume') p.VolumeLevel = arg;
  if (name === 'ToggleMute' && !s.isCast) p.IsMuted = !p.IsMuted;
  if (name === 'SetAudioStreamIndex') p.AudioStreamIndex = arg;
  if (name === 'SetSubtitleStreamIndex') p.SubtitleStreamIndex = arg;
  if (s.isCast) await cast.command(name, arg);
  else if (['PlayPause', 'Stop', 'NextTrack', 'PreviousTrack'].includes(name)) await post(`/Sessions/${s.Id}/Playing/${name}`);
  else if (name === 'Seek') await post(`/Sessions/${s.Id}/Playing/Seek`, undefined, { seekPositionTicks: Math.round(arg) });
  else if (name === 'SetVolume') await post(`/Sessions/${s.Id}/Command`, { Name: name, Arguments: { Volume: String(arg) } });
  else if (name.endsWith('StreamIndex')) await post(`/Sessions/${s.Id}/Command`, { Name: name, Arguments: { Index: String(arg) } });
  else await post(`/Sessions/${s.Id}/Command/${name}`);
  emit();
  clearTimeout(timer); timer = setTimeout(poll, 900);
}

export async function playOn(s, i, start = 0) {
  const q = await queueFrom(i);
  if (s.isCast) await cast.play(q, Math.round(start));
  else await post(`/Sessions/${s.Id}/Playing`, undefined, { playCommand: "PlayNow", itemIds: q.map((x) => x.Id), startPositionTicks: Math.round(start) });
  clearTimeout(timer); timer = setTimeout(poll, 1500);
}

// Tvärtom: gör att den här fliken går att styra från andra enheter.
let ws, wsTimer, alive;
export function listen(handlers) {
  clearTimeout(wsTimer); ws?.close();
  if (!store.token || DEMO) return;
  const u = new URL(base() + '/socket'); u.protocol = u.protocol.replace('http', 'ws');
  u.searchParams.set('ApiKey', store.token); u.searchParams.set('deviceId', store.deviceId);
  const me = ws = new WebSocket(u);
  me.onopen = () => post('/Sessions/Capabilities/Full', {
    PlayableMediaTypes: ['Video'], SupportsMediaControl: true, SupportsPersistentIdentifier: true,
    SupportedCommands: ['SetVolume', 'ToggleMute', 'Mute', 'Unmute', 'VolumeUp', 'VolumeDown', 'SetAudioStreamIndex', 'SetSubtitleStreamIndex', 'DisplayMessage', 'DisplayContent', 'PlayNext', 'PlayState', 'Play', 'GoHome'],
  }).catch(() => {});
  me.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.MessageType === 'ForceKeepAlive') { clearInterval(alive); alive = setInterval(() => me.readyState === 1 && me.send('{"MessageType":"KeepAlive"}'), (m.Data || 60) * 500); }
    handlers[m.MessageType]?.(m.Data || {});
  };
  me.onclose = () => { if (ws === me) { clearInterval(alive); wsTimer = setTimeout(() => listen(handlers), 6000); } };
}
export function hangup() { clearTimeout(wsTimer); const w = ws; ws = null; w?.close(); sessions = []; }

export const initCast = () => { if (DEMO) return; cast.init(emit); onCastAttach(() => setTarget('cast')); };
