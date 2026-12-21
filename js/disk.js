// Skriver nedladdade filer till appens eget utrymme på enheten. Körs vid sidan av, så att appen inte hackar.
let h;
const dir = () => navigator.storage.getDirectory().then((r) => r.getDirectoryHandle('filmer', { create: true }));
const DO = {
  async open({ id }) { h?.close(); h = null; h = await (await (await dir()).getFileHandle(id, { create: true })).createSyncAccessHandle(); return h.getSize(); },
  async write({ buf, at }) { const n = h.write(new Uint8Array(buf), { at }); if (n < buf.byteLength) throw new Error('full'); return n; },
  async cut({ to }) { h.truncate(to); },
  async flush() { h?.flush(); },
  async close() { h?.flush(); h?.close(); h = null; },
  async remove({ id }) { await (await dir()).removeEntry(id).catch(() => {}); },
};
onmessage = async ({ data }) => { try { postMessage({ n: data.n, ok: await DO[data.op](data) }); } catch (e) { postMessage({ n: data.n, err: e.name === 'QuotaExceededError' || e.message === 'full' ? 'full' : String(e.message || e) }); } };
