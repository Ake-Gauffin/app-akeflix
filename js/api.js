import { tr, locale } from './lang.js';
const DEMO = window.AKEFLIX_DEMO;
const KEY = DEMO ? 'akeflix-demo' : 'akeflix';
const cfg = window.AKEFLIX || {};
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const store = read();
export const save = (v) => { Object.assign(store, v); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} };

if (DEMO) save(DEMO.state);

const VERSION = '1.0.0';
// randomUUID finns bara på https, men appen ska funka på http hemma också.
if (!store.deviceId) save({ deviceId: 'akeflix-' + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('') });

const ua = navigator.userAgent;
const DEVICE = (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Webbläsare');
export const isPhone = /iPhone|Android.*Mobile/.test(ua);

export const base = () => (store.server || new URL(cfg.jellyfin || '/jf', location.href).href).replace(/\/+$/, '');
export const uid = () => store.userId;
export const url = (path, q = {}) => {
  const u = new URL(base() + path);
  for (const [k, v] of Object.entries(q)) if (v != null && v !== '') u.searchParams.set(k, Array.isArray(v) ? v.join(',') : v);
  return u.href;
};
export const authed = (path, q) => url(path, { ...q, ApiKey: store.token });
export const abs = (p) => DEMO ? new URL(p, location.href).href : /^https?:/.test(p) ? p : base() + (p[0] === '/' ? p : '/' + p);

export const authHeader = () => `MediaBrowser Client="Akeflix", Device="${DEVICE}", DeviceId="${store.deviceId}", Version="${VERSION}"` + (store.token ? `, Token="${store.token}"` : '');

let onAuthLost = () => {};
export const whenAuthLost = (f) => { onAuthLost = f; };

export async function api(path, { method = 'GET', q, body, keepalive } = {}) {
  if (DEMO) return DEMO.api(path, { method, q, body });
  let r;
  try {
    r = await fetch(url(path, q), { method, keepalive, headers: { Authorization: authHeader(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw Object.assign(new Error(tr('Får ingen kontakt med Jellyfin. Kolla att servern är igång.')), { status: 0 }); }
  if (r.status === 401 && store.token) { onAuthLost(); throw Object.assign(new Error(tr('Du har loggats ut. Logga in igen.')), { status: 401 }); }
  if (!r.ok) throw Object.assign(new Error(r.status === 403 ? tr('Ditt konto får inte göra det här.') : r.status >= 502 ? tr('Jellyfin svarar inte just nu. Är servern igång?') : tr('Jellyfin svarade med fel {x}.', { x: r.status })), { status: r.status });
  const t = await r.text();
  if (!t) return null;
  try { return JSON.parse(t); } catch { throw Object.assign(new Error(tr('Adressen svarar, men inte som en Jellyfin-server.')), { status: -1 }); }
}
export const post = (path, body, q) => api(path, { method: 'POST', body, q });

export const FIELDS = 'PrimaryImageAspectRatio,Overview';
export const items = (q) => api('/Items', { q: { userId: uid(), recursive: true, fields: FIELDS, enableTotalRecordCount: true, ...q } });
export const item = (id) => api(`/Items/${id}`, { q: { userId: uid() } });

// Bildadresser. Faller tillbaka på seriens bild när avsnittet saknar egen.
export function img(i, kind, w) {
  if (DEMO) return DEMO.img(i, kind);
  const T = i.ImageTags || {}; let id, type, tag;
  if (kind === 'poster') {
    if (i.Type === 'Episode' && i.SeriesPrimaryImageTag) [id, type, tag] = [i.SeriesId, 'Primary', i.SeriesPrimaryImageTag];
    else if (T.Primary) [id, type, tag] = [i.Id, 'Primary', T.Primary];
    else if (i.PrimaryImageTag) [id, type, tag] = [i.PrimaryImageItemId || i.Id, 'Primary', i.PrimaryImageTag];
  } else if (kind === 'wide' && i.Type === 'Episode' && T.Primary) [id, type, tag] = [i.Id, 'Primary', T.Primary];
  else if (kind === 'wide' && T.Thumb) [id, type, tag] = [i.Id, 'Thumb', T.Thumb];
  if (!id && kind !== 'poster') {
    if (i.BackdropImageTags?.length) [id, type, tag] = [i.Id, 'Backdrop/0', i.BackdropImageTags[0]];
    else if (i.ParentBackdropImageTags?.length) [id, type, tag] = [i.ParentBackdropItemId, 'Backdrop/0', i.ParentBackdropImageTags[0]];
    else if (i.BackdropImageTag) [id, type, tag] = [i.BackdropItemId || i.Id, 'Backdrop/0', i.BackdropImageTag];
    else if (kind === 'wide' && T.Primary) [id, type, tag] = [i.Id, 'Primary', T.Primary];
  }
  return id ? url(`/Items/${id}/Images/${type}`, { fillWidth: w, quality: 88, tag }) : '';
}

export async function finishLogin(r) {
  save({ token: r.AccessToken, userId: r.User.Id, userName: r.User.Name, serverId: r.ServerId, admin: !!r.User.Policy?.IsAdministrator, castApp: r.User.Configuration?.CastReceiverId });
}
export async function logout(silent) {
  if (!silent) await post('/Sessions/Logout').catch(() => {});
  save({ token: null, userId: null, admin: false, target: null });
}

// Vad ska spelas när man trycker på en titel? En serie blir "nästa avsnitt".
export async function resolvePlay(i) {
  if (i.Type === 'Series' || i.Type === 'Season') {
    const seriesId = i.Type === 'Series' ? i.Id : i.SeriesId;
    if (i.Type === 'Series') {
      const n = await api('/Shows/NextUp', { q: { userId: uid(), seriesId, limit: 1, fields: FIELDS, enableResumable: true } });
      if (n.Items[0]) return n.Items[0];
    }
    const e = await api(`/Shows/${seriesId}/Episodes`, { q: { userId: uid(), seasonId: i.Type === 'Season' ? i.Id : null, isMissing: false, fields: FIELDS } });
    return e.Items.find((x) => x.UserData?.PlaybackPositionTicks) || e.Items.find((x) => !x.UserData?.Played) || e.Items[0];
  }
  if (i.Type === 'BoxSet') { const r = await items({ parentId: i.Id, sortBy: 'PremiereDate', recursive: false }); return r.Items.find((x) => !x.UserData?.Played) || r.Items[0]; }
  return i;
}
// Avsnittet plus de som kommer efter, så att nästa rullar igång av sig självt.
export async function queueFrom(i) {
  if (i.Type !== 'Episode' || !i.SeriesId) return [i];
  const r = await api(`/Shows/${i.SeriesId}/Episodes`, { q: { userId: uid(), startItemId: i.Id, isMissing: false, limit: 25, fields: FIELDS } }).catch(() => null);
  const k = r?.Items.findIndex((x) => x.Id === i.Id);
  return k >= 0 ? r.Items.slice(k) : [i];
}
export const CFG = cfg;
export { DEMO };
