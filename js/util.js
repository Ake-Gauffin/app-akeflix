import { tr, locale } from './lang.js';
import { ICONS } from './icons.js';
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);
const put = (v) => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
// Allt som stoppas in i mallen escapas, utom det som självt kommer från html``.
export const html = (s, ...v) => new Raw(s.reduce((a, p, i) => a + p + (i < v.length ? put(v[i]) : ''), ''));
export const $ = (q, r = document) => r.querySelector(q);
export const $$ = (q, r = document) => [...r.querySelectorAll(q)];
export const set = (el, h) => { if (el) { el.innerHTML = put(h); el.querySelectorAll('img').forEach(shown); } };
// Bilder tonas in när de laddat klart i stället för att poppa upp.
const shown = (i) => { if (i.complete) i.classList.add('ok'); };
document.addEventListener('load', (e) => e.target.tagName === 'IMG' && e.target.classList.add('ok'), true);
document.addEventListener('error', (e) => e.target.tagName === 'IMG' && e.target.classList.add('ok'), true);
// Bilder som redan fanns i minnet laddar direkt, utan load-händelse vi hinner se.
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) (n.tagName === 'IMG' ? [n] : n.querySelectorAll('img')).forEach(shown); }).observe(document.documentElement, { childList: true, subtree: true });

const SOLID = new Set(['play', 'pause', 'stop', 'next', 'prev']);
export const icon = (n) => raw(`<svg class="i${SOLID.has(n) ? ' solid' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`);

export const TICK = 1e7;
export const clock = (ticks) => {
  const s = Math.max(0, Math.floor((ticks || 0) / TICK)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
// Klockslaget då det är slut om man tittar utan paus.
export const ends = (left, rate = 1) => tr('Slutar {x}', { x: new Date(Date.now() + left / 1e4 / rate).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) });
export const endsAt = (left) => html`<span data-ends="${Math.round(left)}">${ends(left)}</span>`;
setInterval(() => document.querySelectorAll('[data-ends]').forEach((e) => { e.textContent = ends(+e.dataset.ends); }), 10000);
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
export function sheet(title, body, onPick, opt = {}) {
  const d = document.createElement('dialog'); d.className = 'sheet ' + (opt.cls || '');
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
  const s = sheet(title, html`<p class="sheet-p">${text}</p><div class="acts"><button class="btn play" data-v="1">${yes}</button><button class="btn" data-x>${tr('Avbryt')}</button></div>`, () => res(true));
  new MutationObserver((_, o) => { if (!s.el.isConnected) { o.disconnect(); res(false); } }).observe(s.el.parentNode, { childList: true });
});
