// Saves the highlights to your Google Drive with your own Client ID, the same way as the Downloads to Drive extension.
// It only ever sees files it made itself (drive.file). The sign-in lives in memory.
import { get } from './store.js';
export const redirect = () => chrome.identity.getRedirectURL();
let auth = null;
async function token(clientId) {
  if (auth?.expires > Date.now()) return auth.token;
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({ client_id: clientId, response_type: 'token', redirect_uri: redirect(), scope: 'https://www.googleapis.com/auth/drive.file' });
  const p = new URLSearchParams(new URL(await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true })).hash.slice(1));
  if (!p.get('access_token')) throw new Error(`Google said: ${p.get('error')}`);
  auth = { token: p.get('access_token'), expires: Date.now() + (Number(p.get('expires_in')) - 120) * 1000 };
  return auth.token;
}
export async function upload(name, text) {
  const clientId = await get('driveClient'); if (!clientId) return 'setup';
  const body = new FormData();
  body.append('metadata', new Blob([JSON.stringify({ name, mimeType: 'text/markdown' })], { type: 'application/json' }));
  body.append('file', new Blob([text], { type: 'text/markdown' }));
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=webViewLink', { method: 'POST', headers: { Authorization: `Bearer ${await token(clientId)}` }, body });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Drive said: ${answer.error?.message ?? r.status}`);
  return answer.webViewLink;
}
