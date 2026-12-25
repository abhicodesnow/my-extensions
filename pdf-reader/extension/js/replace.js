// Replacing the original file. The browser can't write to it, so a small helper does (helper/replace.py); Brave starts it for this extension only.
export const sha = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const pathOf = (source) => (/^file:/i.test(source) ? decodeURIComponent(source.replace(/^file:\/\/[^/]*/i, '').split(/[?#]/)[0]) : null);
const base64 = (blob) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result.split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });

// Gives back { ok }, { changed } (the file isn't what was opened any more), { missing } (no helper) or { error }.
export async function replaceFile(path, was, bytes) {
  const port = chrome.runtime.connectNative('clean_pdf_reader'); let over = false;
  const answer = new Promise((done) => {
    port.onMessage.addListener((m) => { over = true; done(m); port.disconnect(); });
    port.onDisconnect.addListener(() => { over = true; const e = chrome.runtime.lastError?.message ?? 'The helper stopped'; done(/not found|forbidden/i.test(e) ? { missing: true } : { error: e }); });
  });
  port.postMessage({ path, was, now: await sha(bytes) });
  for (let i = 0; i < bytes.length && !over; i += 3e6) { const part = await base64(new Blob([bytes.subarray(i, i + 3e6)])); if (!over) port.postMessage({ part }); }
  if (!over) port.postMessage({ end: true });
  return answer;
}
