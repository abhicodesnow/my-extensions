# Downloads to Drive

A Brave/Chrome extension. While it's on, each finished download is also uploaded to a
"Browser Downloads" folder in your Google Drive.

## One-time setup (about 5 minutes)

1. Load the extension: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.
   Open its popup and copy the redirect URI it shows.
2. In <https://console.cloud.google.com>: create a project, then go to **APIs & Services → Library**,
   search for **Google Drive API** and click **Enable**.
3. **Google Auth Platform → Get started**: any app name, your email, Audience **External** → Create.
   Then **Audience → Test users → Add users**, and add the Gmail address you want files in.
4. **Clients → Create client**: type **Web application**. Under **Authorised redirect URIs**, paste
   the URI from step 1. Click Create and copy the **Client ID**.
5. In Brave, open `brave://settings/extensions` and turn on **Allow Google login for extensions**.
6. Paste the Client ID into the popup → **Connect Google Drive** → pick the account. Google will say
   it hasn't verified the app; it's your own, so choose Continue.

The extension can only see files it uploads itself (`drive.file` access), not the rest of your Drive.

## Good to know

It uploads the file from your download folder. For that, **Allow access to file URLs** must be on in the extension's
details (it is by default when you load it unpacked). If the file has been moved or deleted, it tries the download link
again, with your cookies. If that can't give the same file, the popup shows a red **!** with the reason.

## Test

`cd test && npm i && npm test` runs it in Chrome against a fake Google.
