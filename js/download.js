// Ladda ner originalfilen till enheten man sitter vid.
import { authed, item as getItem, isPhone, DEMO } from './api.js';
import { html, icon, sheet, toast, titleOf, subOf } from './util.js';
import { tr, locale } from './lang.js';

const size = (b) => { if (!b) return ''; const g = b / 1e9; return g >= 1 ? `${g.toLocaleString(locale(), { maximumFractionDigits: 1 })} GB` : `${Math.round(b / 1e6)} MB`; };
const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const click = (href, o = {}) => { const a = Object.assign(document.createElement('a'), { href, ...o }); document.body.append(a); a.click(); a.remove(); };

export async function download(id) {
  const i = await getItem(id);
  if (i.CanDownload === false) return toast(tr('Ditt konto får inte ladda ner. Det slås på under användaren i Jellyfins kontrollpanel.'), true);
  const src = i.MediaSources || [], name = safe([titleOf(i), subOf(i)].filter(Boolean).join(' '));
  // Undertexter som ligger i en egen fil följer inte med filmen, så de erbjuds separat.
  const subs = src.flatMap((m) => (m.MediaStreams || []).filter((x) => x.Type === 'Subtitle' && x.IsExternal && x.IsTextSubtitleStream).map((x) => ({ m, x })));
  const odd = src.some((m) => !/mp4|m4v|mov/i.test(m.Container || ''));
  sheet(tr('Ladda ner'), html`<p class="sheet-p">${titleOf(i)} ${subOf(i)}</p>
    <div class="opts">${src.map((m, k) => html`<button data-v="f:${k}">${icon('down2')}<span>${src.length > 1 ? m.Name : tr('Filmfilen')}<small>${[(m.Container || '').split(',')[0].toUpperCase(), size(m.Size)].filter(Boolean).join(', ')}</small></span></button>`)}
    ${subs.map(({ x }, k) => html`<button data-v="s:${k}">${icon('tracks')}<span>${tr('Undertext')}: ${x.DisplayTitle || x.Language}<small>SRT</small></span></button>`)}</div>
    <p class="sheet-p">${tr('Filen sparas bland dina nedladdningar i originalkvalitet.')} ${isPhone && odd ? tr('Telefonens egen spelare klarar inte alltid formatet. Appen VLC är gratis och spelar det mesta.') : ''} ${isPhone ? tr('Använd wifi om filen är stor.') : ''}</p>`,
  (v) => {
    const [k, n] = v.split(':');
    if (DEMO) { toast(tr('Demon har inga filer att ladda ner.')); return; }
    if (k === 'f') { click(authed(`/Items/${src[n].Id}/Download`), isPhone ? { target: '_blank', rel: 'noopener' } : {}); toast(tr('Nedladdningen startar')); return; }
    const { m, x } = subs[n];
    fetch(authed(`/Videos/${i.Id}/${m.Id}/Subtitles/${x.Index}/0/Stream.srt`)).then((r) => { if (!r.ok) throw 0; return r.blob(); })
      .then((b) => { const u = URL.createObjectURL(b); click(u, { download: `${name}.${x.Language || 'und'}.srt` }); setTimeout(() => URL.revokeObjectURL(u), 60000); })
      .catch(() => toast(tr('Undertexten gick inte att hämta.'), true));
  });
}
