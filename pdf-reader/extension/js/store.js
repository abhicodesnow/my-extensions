// What's remembered about each PDF. The name of a record comes from the file's contents, so the same PDF is recognised
// whether it's opened from a link, another link, or your disk.
export async function keyOf(pdf) {
  const first = await (await pdf.getPage(1)).getTextContent();
  const text = [pdf.fingerprints[0], pdf.numPages, first.items.map((i) => i.str).join('').slice(0, 4000)].join('|');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}
// Your place and your marks are kept apart: two tabs with the same PDF can each have their own place without overwriting marks.
export const get = async (name, fallback) => (await chrome.storage.local.get(name))[name] ?? fallback;
export const set = (name, value) => chrome.storage.local.set({ [name]: value });
export const newId = () => crypto.randomUUID().slice(0, 8);
