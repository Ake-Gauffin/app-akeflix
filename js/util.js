import { tr, locale } from './lang.js';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
const put = (v) => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
// Allt som stoppas in i mallen escapas, utom det som självt kommer från html``.
export const html = (s, ...v) => new Raw(s.reduce((a, p, i) => a + p + (i < v.length ? put(v[i]) : ''), ''));
export const $ = (q, r = document) => r.querySelector(q);
export const $$ = (q, r = document) => [...r.querySelectorAll(q)];
export const set = (el, h) => { if (el) el.innerHTML = put(h); };

const P = {
  home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', search: 'M10.5 3a7.5 7.5 0 1 0 4.6 13.4L20 21.3l1.3-1.3-4.9-4.9A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z',
  remote: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm4 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-2.5 9v2h2v-2zm3 0v2h2v-2zm-3 3.5v2h2v-2zm3 0v2h2v-2z',
  server: 'M3 4h18v7H3zm0 9h18v7H3zm3-6.5v2h2v-2zm0 9v2h2v-2zm5-9v2h7v-2zm0 9v2h7v-2z',
  swipe: 'M12 21s-8.5-5.3-8.5-11.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.6C20.5 15.700 12 21 12 21z',
  play: 'M7 4l13 8-13 8z', pause: 'M6 4h4.500v16H6zm7.500 0H18v16h-4.500z', stop: 'M5 5h14v14H5z', next: 'M5 4l10 8-10 8zm11 0h3v16h-3z', prev: 'M19 4L9 12l10 8zM5 4h3v16H5z',
  back: 'M14.500 4L6.500 12l8 8 1.600-1.600L9.700 12l6.400-6.400z', close: 'M5.500 4L4 5.500 10.500 12 4 18.500 5.500 20 12 13.500 18.500 20l1.500-1.500L13.500 12 20 5.500 18.500 4 12 10.500z',
  check: 'M9 18.500L3 12.500l1.800-1.800L9 14.900 19.200 4.700 21 6.500z', heart: 'M12 21s-8.500-5.300-8.500-11.400A4.600 4.600 0 0 1 12 7a4.600 4.600 0 0 1 8.500 2.600C20.500 15.700 12 21 12 21z',
  vol: 'M3 9v6h4l6 5V4L7 9zm12.500-1v8a4.500 4.500 0 0 0 0-8z', mute: 'M3 9v6h4l6 5V4L7 9zm12.400 0L14 10.400 15.600 12 14 13.600l1.400 1.400L17 13.400l1.600 1.600 1.400-1.400L18.400 12l1.600-1.600L18.600 9 17 10.600z',
  full: 'M3 3h7v2.500H5.500V10H3zm11 0h7v7h-2.500V5.500H14zM3 14h2.500v4.500H10V21H3zm15.500 0H21v7h-7v-2.500h4.500z', pip: 'M2 4h20v16H2zm2 2v12h16V6zm7 5h7v5h-7z',
  tracks: 'M3 4h18v14h-7l-4 4v-4H3zm3 4v2h8V8zm10 0v2h2V8zM6 12v2h3v-2zm5 0v2h7v-2z',
  screen: 'M2 4h20v13H2zm2 2v9h16V6zm4 13h8v2H8z', phone: 'M7 2h10v20H7zm2 2v14h6V4z', tv: 'M2 5h20v12H2zm5 14h10v2H7z',
  cast: 'M2 5h20v15h-7v-2h5V7H4v3H2zm0 7a8 8 0 0 1 8 8H8a6 6 0 0 0-6-6zm0 4a4 4 0 0 1 4 4H2z',
  back10: 'M12 5V1L6.500 6 12 11V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z', fwd10: 'M12 5V1l5.500 5L12 11V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z',
  up: 'M12 7l8 8-1.800 1.800L12 10.600l-6.200 6.200L4 15z', down: 'M12 17l8-8-1.800-1.800L12 13.400 5.800 7.200 4 9z', left: 'M7 12l8-8 1.800 1.800L10.600 12l6.200 6.200L15 20z', right: 'M17 12l-8 8-1.800-1.800L13.400 12 7.200 5.800 9 4z',
  palette: 'M3 3h8v18H3zm2 13v3h4v-3zM13 6.500L17.500 2 22 6.500 13 15.500zM13 21l6-6h2v6z',
  film: 'M3 4h18v16H3zm2 2v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2zM17 6v2h2V6zm0 5v2h2v-2zm0 5v2h2v-2zM9 6v5h6V6zm0 7v5h6v-5z', folder: 'M2 5h8l2 2h10v13H2z',
  undo: 'M9 4L3.500 9.500 9 15v-4h5.500a3.500 3.500 0 0 1 0 7H8v2h6.500a5.500 5.500 0 0 0 0-11H9z',
  refresh: 'M12 4a8 8 0 0 1 6.900 4H15v2h7V3h-2v3.300A10 10 0 1 0 22 12h-2a8 8 0 1 1-8-8z', msg: 'M3 4h18v13H9l-6 5z', user: 'M12 3a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM3.500 21a8.500 7 0 0 1 17 0z', out: 'M4 3h9v2H6v14h7v2H4zm11.500 4.500L20 12l-4.500 4.500-1.400-1.400L16.200 13H9v-2h7.200l-2.100-2.100z',
};
export const icon = (n) => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n] || ''}"/></svg>`);

export const TICK = 1e7;
export const clock = (ticks) => {
  const s = Math.max(0, Math.floor((ticks || 0) / TICK)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
export const runtime = (ticks) => {
  const m = Math.round((ticks || 0) / TICK / 60); if (!m) return '';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} ${tr('tim')}${m % 60 ? ` ${m % 60} min` : ''}`;
};
export const epCode = (i) => i.ParentIndexNumber != null && i.IndexNumber != null ? `S${i.ParentIndexNumber}:E${i.IndexNumber}` : '';
export const titleOf = (i) => i?.Type === 'Episode' ? i.SeriesName || i.Name : i?.Name || '';
export const subOf = (i) => i?.Type === 'Episode' ? [epCode(i), i.Name].filter(Boolean).join(' ') : i?.ProductionYear || '';

let tt;
export function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = bad ? 'on bad' : 'on';
  // En öppen <dialog> ligger överst, så flytta in toasten dit om det behövs.
  const d = $$('dialog[open]').pop(); (d || document.fullscreenElement || document.body).append(t);
  clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3000);
}

// Panel som glider upp. onClick får elementet med data-v.
export function sheet(title, body, onPick) {
  const d = document.createElement('dialog'); d.className = 'sheet';
  set(d, html`<header><h2>${title}</h2><button class="ib" data-x aria-label="${tr('Stäng')}">${icon('close')}</button></header><div class="sheet-b">${body}</div>`);
  const close = () => { const t = $('#toast', d); if (t) document.body.append(t); if (d.open) d.close(); d.remove(); };
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-x]')) return close();
    const b = e.target.closest('[data-v]');
    if (b && onPick(b.dataset.v, b, d) !== false) close();
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  (document.fullscreenElement || document.body).append(d); d.showModal();
  return { el: d, close };
}
export const confirmSheet = (title, text, yes) => new Promise((res) => {
  const s = sheet(title, html`<p class="sheet-p">${text}</p><div class="row"><button class="btn lit" data-v="1">${yes}</button><button class="btn" data-x>${tr('Avbryt')}</button></div>`, () => res(true));
  new MutationObserver((_, o) => { if (!s.el.isConnected) { o.disconnect(); res(false); } }).observe(s.el.parentNode, { childList: true });
});
