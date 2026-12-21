// Rutan som frågar vad som ska laddas ner, och sidan som visar hur det går.
import { api, authed, item as getItem, uid, isPhone, img, FIELDS, DEMO } from './api.js';
import { html, raw, $, $$, set, icon, sheet, toast, titleOf, subOf, confirmSheet, TICK } from './util.js';
import { tr, locale } from './lang.js';
import * as D from './downloads.js';
import * as P from './player.js';

const size = (b) => { if (!b) return '0 MB'; const g = b / 1e9; return g >= 1 ? `${g.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB` : `${Math.round(b / 1e6)} MB`; };
const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const click = (href, o = {}) => { const a = Object.assign(document.createElement('a'), { href, ...o }); document.body.append(a); a.click(); a.remove(); };
const span = (ms) => { const s = Math.max(1, Math.round(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} ${tr('tim')} ${m % 60} min` : m ? `${m} min${m < 10 ? ` ${s % 60} s` : ''}` : `${s} s`; };
const goTab = () => { location.hash = '#/nedladdningar'; };
const deny = () => toast(tr('Ditt konto får inte ladda ner. Det slås på under användaren i Jellyfins kontrollpanel.'), true);

export async function download(id) {
  const had = D.find(id); if (had) return goTab();
  const i = await getItem(id); if (i.CanDownload === false) return deny();
  const src = i.MediaSources || [], name = safe([titleOf(i), subOf(i)].filter(Boolean).join(' ')), app = D.supported();
  // Undertexter som ligger i en egen fil följer inte med när webbläsaren laddar ner, så de erbjuds separat.
  const subs = src.flatMap((m) => (m.MediaStreams || []).filter((x) => x.Type === 'Subtitle' && x.IsExternal && x.IsTextSubtitleStream).map((x) => ({ m, x })));
  const what = (m) => [src.length > 1 ? m.Name : '', (m.Container || '').split(',')[0].toUpperCase(), size(m.Size)].filter(Boolean).join(', ');
  sheet(tr('Ladda ner'), html`<p class="sheet-p">${titleOf(i)} ${subOf(i)}</p><div class="opts">
    ${app ? src.map((m, k) => html`<button data-v="a:${k}">${icon('down2')}<span>${tr('Ladda ner i Akeflix')}<small>${what(m)}. ${tr('Visar förloppet och går att se utan internet.')}</small></span></button>`) : ''}
    ${src.map((m, k) => html`<button data-v="f:${k}">${icon('folder')}<span>${tr('Spara som vanlig fil')}<small>${what(m)}. ${tr('Webbläsaren sköter nedladdningen.')}</small></span></button>`)}
    ${subs.map(({ x }, k) => html`<button data-v="s:${k}">${icon('tracks')}<span>${tr('Undertext')}: ${x.DisplayTitle || x.Language}<small>SRT</small></span></button>`)}</div>
    <p class="sheet-p">${!app ? tr('Nedladdning i appen kräver https och en nyare webbläsare.') : isPhone ? tr('Laddar du ner i Akeflix behöver appen vara öppen medan det pågår.') : ''}</p>`,
  (v) => {
    const [k, n] = v.split(':');
    if (k === 'a') { D.add(i, src[n]).then(() => toast(tr('Laddar ner {x}', { x: titleOf(i) }))); return; }
    if (DEMO) { toast(tr('Demon har inga filer att ladda ner.')); return; }
    if (k === 'f') { click(authed(`/Items/${src[n].Id}/Download`), isPhone ? { target: '_blank', rel: 'noopener' } : {}); toast(tr('Nedladdningen startar')); return; }
    const { m, x } = subs[n];
    fetch(authed(`/Videos/${i.Id}/${m.Id}/Subtitles/${x.Index}/0/Stream.srt`)).then((r) => { if (!r.ok) throw 0; return r.blob(); })
      .then((b) => { const u = URL.createObjectURL(b); click(u, { download: `${name}.${x.Language || 'und'}.srt` }); setTimeout(() => URL.revokeObjectURL(u), 60000); })
      .catch(() => toast(tr('Undertexten gick inte att hämta.'), true));
  });
}
export async function downloadSeason(series, season, label) {
  if (!D.supported()) return toast(tr('Nedladdning i appen kräver https och en nyare webbläsare.'), true);
  const r = await api(`/Shows/${series}/Episodes`, { q: { userId: uid(), seasonId: season, isMissing: false, fields: FIELDS + ',MediaSources,CanDownload' } });
  if (r.Items[0]?.CanDownload === false) return deny();
  const l = r.Items.filter((e) => e.MediaSources?.[0] && !D.find(e.MediaSources[0].Id)), sum = l.reduce((a, e) => a + (e.MediaSources[0].Size || 0), 0);
  if (!l.length) return goTab();
  if (!await confirmSheet(tr('Ladda ner {x}?', { x: label }), tr('{n} avsnitt, {s}. De laddas ner ett i taget.', { n: l.length, s: size(sum) }), tr('Ladda ner'))) return;
  for (const e of l) { await D.add(e, e.MediaSources[0]); await new Promise((r) => setTimeout(r, 2)); }
  goTab();
}

/* ---------- Sidan Nedladdningar ---------- */
const thumbs = new Map();
const thumb = (d) => { if (d.thumb) { if (!thumbs.has(d.id)) thumbs.set(d.id, URL.createObjectURL(d.thumb)); return thumbs.get(d.id); } return img(d.item, 'thumb', 480) || img(d.item, 'still', 480) || img(d.item, 'back', 480); };
const pc = (d) => d.state !== 'done' && d.mode === 'hls' ? (d.part || 0) * 100 : d.size ? Math.min(100, d.got / d.size * 100) : 0;
const facts = (d) => {
  const est = d.mode === 'hls' ? '{a} av cirka {b}' : '{a} av {b}', of = () => d.size ? tr(est, { a: size(d.got), b: size(d.size) }) : size(d.got);
  const left = d.speed > 0 && d.size ? (d.size - d.got) / d.speed * 1000 : 0;
  if (d.state === 'run') return { a: `${Math.floor(pc(d))} %`, b: [of(), d.speed ? `${(d.speed / 1e6).toLocaleString(locale(), { maximumFractionDigits: d.speed < 1e7 ? 1 : 0 })} MB/s` : d.ms ? tr('Väntar på servern') : tr('Startar')], c: [tr('Har laddat i {x}', { x: span(d.ms) }), left ? tr('cirka {x} kvar', { x: span(left) }) : ''] };
  if (d.state === 'done') return { a: '', b: [size(d.size), tr('tog {x}', { x: span(d.ms) }), new Date(d.done).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })], c: [] };
  const s = d.state === 'queue' ? tr('I kö') : d.state === 'pause' ? tr('Pausad') : d.err;
  return { a: d.got ? `${Math.floor(pc(d))} %` : '', b: [s], c: d.got ? [of(), tr('Har laddat i {x}', { x: span(d.ms) })] : [size(d.size)] };
};
const dots = (l) => l.filter(Boolean).map((x) => html`<span>${x}</span>`);
const btn = (k, i, l) => html`<button class="rb" data-k="${k}" aria-label="${l}" title="${l}">${icon(i)}</button>`;
const one = (d) => { const f = facts(d), done = d.state === 'done'; return html`<li data-d="${d.id}" class="${d.state}"><${raw(done ? 'button' : 'span')} class="pic" ${raw(done ? `data-k="play" aria-label="${tr('Spela')}"` : '')}><img src="${thumb(d)}" alt="">${done ? html`<span class="go">${icon('play')}</span>${d.pos ? html`<span class="bar"><i style="width:${Math.min(100, d.pos / (d.item.RunTimeTicks || d.pos) * 100)}%"></i></span>` : ''}` : ''}</${raw(done ? 'button' : 'span')}>
  <div class="dx"><div class="dh"><b>${d.title}</b><strong>${f.a}</strong></div>${d.item.Type === 'Episode' ? html`<small>${d.sub}</small>` : ''}${done ? '' : html`<span class="dbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(pc(d))}"><i style="width:${pc(d)}%"></i></span>`}<p class="df b">${dots(f.b)}</p><p class="df c">${dots(f.c)}</p></div>
  <div class="da">${done ? html`${btn('save', 'folder', tr('Spara som vanlig fil'))}` : d.state === 'run' || d.state === 'queue' ? btn('pause', 'pause', tr('Pausa')) : btn('resume', d.state === 'fail' ? 'refresh' : 'down2', tr('Fortsätt ladda ner'))}${btn('del', done ? 'trash' : 'close', done ? tr('Ta bort från enheten') : tr('Avbryt'))}</div></li>`; };
export async function downloadsPage(el, _, alive) {
  await D.init();
  const draw = () => {
    const now = D.active().sort((a, b) => (b.state === 'run') - (a.state === 'run') || a.at - b.at), done = D.list.filter((d) => d.state === 'done').sort((a, b) => b.done - a.done);
    set(el, html`<header class="page-h"><h1>${tr('Nedladdningar')}</h1></header><div class="dl">
      ${!D.supported() ? html`<div class="empty"><h2>${tr('Fungerar inte här')}</h2><p>${tr('Nedladdning i appen kräver https och en nyare webbläsare.')}</p></div>` : !D.list.length ? html`<div class="empty"><h2>${tr('Inget nedladdat än')}</h2><p>${tr('Tryck på nedåtpilen på en film eller ett avsnitt. Här ser du hur långt det har kommit och hur lång tid som är kvar.')}</p><a class="btn play" href="#/">${tr('Hitta något att ladda ner')}</a></div>` : ''}
      ${now.length ? html`<section><h2>${tr('Laddas ner')}</h2><ul>${now.map(one)}</ul></section>` : ''}${done.length ? html`<section><h2>${tr('På den här enheten')}</h2><ul>${done.map(one)}</ul></section>` : ''}<p class="space"></p></div>`);
    if (D.list.length) (DEMO ? Promise.resolve({ usage: D.list.reduce((a, d) => a + d.got, 0), quota: 120e9 }) : navigator.storage.estimate()).then((e) => { const s = $('.space', el); if (s) s.textContent = tr('{a} används, {b} ledigt för appen.', { a: size(e.usage), b: size(e.quota - e.usage) }); }).catch(() => {});
  };
  const off = D.onChange((big) => {
    if (!alive()) return off();
    if (big) return draw();
    $$('[data-d].run', el).forEach((li) => { const d = D.find(li.dataset.d); if (!d) return; const f = facts(d), b = $('.dbar', li); $('strong', li).textContent = f.a; $('i', b).style.width = pc(d) + '%'; b.setAttribute('aria-valuenow', Math.floor(pc(d))); set($('.df.b', li), html`${dots(f.b)}`); set($('.df.c', li), html`${dots(f.c)}`); });
  });
  draw();
  el.onclick = async (e) => {
    const b = e.target.closest('[data-k]'); if (!b || !alive()) return; const d = D.find(b.closest('[data-d]').dataset.d), k = b.dataset.k; if (!d) return;
    if (k === 'pause') D.pause(d);
    if (k === 'resume') D.resume(d);
    if (k === 'del' && (d.state !== 'done' && !d.got || await confirmSheet(d.state === 'done' ? tr('Ta bort nedladdningen?') : tr('Avbryta nedladdningen?'), d.state === 'done' ? tr('Filmen tas bort från den här enheten. Den finns kvar på servern.') : tr('Det som har hämtats tas bort.'), d.state === 'done' ? tr('Ta bort') : tr('Avbryt nedladdningen')))) D.remove(d);
    if (k === 'play') playLocal(d).catch(() => toast(tr('Filen går inte att läsa. Ta bort den och ladda ner igen.'), true));
    if (k === 'save') save(d).catch((x) => { if (x?.name !== 'AbortError') toast(tr('Det gick inte att spara filen.'), true); });
  };
}
async function playLocal(d) {
  const f = await D.file(d), url = f ? URL.createObjectURL(f) : '';
  const onFail = async () => {
    if (d.hls) return toast(tr('Webbläsaren klarar inte det här formatet. Spara filen och öppna den i VLC.'), true);
    if (await confirmSheet(tr('Filen går inte att spela här'), tr('Den är sparad i ett format som webbläsaren inte klarar. Akeflix kan hämta en version som fungerar i stället.'), tr('Hämta om'))) D.redo(d);
  };
  await P.play(d.item, d.pos || 0, { url, subs: d.subs, hls: d.hls && f ? await D.loader(d) : null, onFail, onPos: (t, len) => D.savePos(d, len && t > len * 0.95 ? 0 : t), bye: () => url && URL.revokeObjectURL(url) });
}
async function save(d) {
  if (DEMO) return toast(tr('Demon har inga filer att ladda ner.'));
  const f = await D.file(d), name = `${safe([d.title, d.sub].filter(Boolean).join(' '))}.${d.type}`;
  // På iPhone och iPad är delningsrutan vägen till appen Filer och VLC.
  if (/iPhone|iPad/.test(navigator.userAgent)) { const s = new File([f], name, { type: f.type }); if (navigator.canShare?.({ files: [s] })) return navigator.share({ files: [s] }); }
  const u = URL.createObjectURL(f); click(u, { download: name }); toast(tr('Sparas bland dina nedladdningar')); setTimeout(() => URL.revokeObjectURL(u), 6e5);
}
export { D as downloads };
