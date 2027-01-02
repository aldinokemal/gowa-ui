# gowa-ui

A web dashboard for [go-whatsapp-web-multidevice](https://github.com/aldinokemal/go-whatsapp-web-multidevice) (gowa).

The whole app builds into **one HTML file** with no external dependencies. Host it anywhere (or just open it in a browser) and point it at your gowa server. The backend stays a pure API; the UI ships separately — same idea as [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) and its [Management Center](https://github.com/router-for-me/Cli-Proxy-API-Management-Center).

Built with React 19, TypeScript, Vite, Tailwind CSS 4, and shadcn/ui.

> **Status**: feature parity with gowa's embedded dashboard. Tagging a `v*` release publishes `gowa-ui.html`.

## How to use it

Pick one:

1. **Served by gowa** — gowa downloads the latest `gowa-ui.html` release and serves it at `/`.
2. **Host it yourself** — put the built file on any static host (GitHub Pages works). On first load, enter your server URL and basic-auth credentials; they're saved in `localStorage`.
3. **Open the file directly** — download `gowa-ui.html` from a release and open it in a browser. Read-only: gowa never trusts the `null` origin a `file://` page sends, so sending, settings changes and the live WebSocket are refused. Host it for anything else.

## What your gowa server needs

The dashboard talks to gowa from the browser, so the server needs a few cross-origin features:

- **CORS** — allow `Authorization`, `X-Device-Id` and, for Blast, `Idempotency-Key`.
- **Trusted origin** — when the dashboard is hosted on a different origin than gowa, list that origin in `APP_TRUSTED_ORIGINS` (or a specific `APP_CORS_ALLOWED_ORIGINS` entry; a `*` wildcard doesn't count). Without it, gowa rejects every change and the `/ws` connection with `CROSS_SITE_REQUEST_BLOCKED`.
- **REST auth** — `Authorization: Basic <base64(user:pass)>` header.
- **Device selection** — `X-Device-Id` header (URL-encoded) or `?device_id=` query.
- **WebSocket auth** — `/ws?device_id=<id>&authorization=<base64(user:pass)>`. Browsers can't set headers on WebSocket connections, so the credential goes in the query string — use TLS.
- **Server info** — `GET /app/info` (version, media size limits).

## Reactions and channel polls

In **Messaging → Act on a message → React**, enter an emoji to send it. To remove your reaction, check **Remove my reaction** and select **Remove reaction**.

GOWA v10.11.0 supports reactions on a channel's latest 100 posts. You can post a poll to a channel, but voting is available only in chats and groups.

## GOWA v10.6.0

Use gowa-ui 1.19.0 with the signed v0.2.0 worker for [one-to-one video](#one-to-one-video-experimental).
An older voice-only worker keeps the voice dialer. Video controls require
`results.video_calls` in `GET /app/info` and WebCodecs support for H.264.

Select a paired device. The dashboard shows these actions when `GET /app/info` reports the matching flag.

| Task | Where to find it | Required flag |
| --- | --- | --- |
| Remove your profile photo | **Account → My profile → Change avatar → Remove avatar** | `remove_avatar` |
| Create a WhatsApp channel | **Channels & Calls → Following → Create channel** | `newsletter_management` |
| Mute or unmute channel notifications | **Channels & Calls → Following → Newsletters** | `newsletter_management` |

Check the account and device before confirming removal. WhatsApp may ask you to accept its channel terms in the mobile app before you can create a channel. Muting notifications leaves the channel in your list.

## Video notes

In **Messaging → Compose → Video**, choose a private chat or group, upload a
video or enter its URL, then turn on **Video note**. Choose the media quality
and select **Send video note**. You can also schedule it.

The switch requires `results.video_note: true` in `GET /app/info`. Video notes
appear as round videos. They cannot include a caption, View once or GIF
playback, and cannot go to a channel or Status.

## Group status

In **Messaging → Compose**, choose a group, open **Text**, **Image** or
**Video** and turn on **Post as group status**. Only that group's members see
the status, for 24 hours. Text colors, fonts and **Allow resharing** work as they
do for your own Status. Replies, View once and video notes are unavailable.
You can also schedule it.

The switch requires `results.group_status: true` in `GET /app/info`. In a group
where only admins can send messages, the account must be an admin. **Chats**
labels these posts **Group status**. To remove one, use its message ID in
**Messaging → Act on a message → Revoke**.

## Chat notifications

When `/app/info` reports `chat_mute: true`, open a direct or group conversation
and choose **Chat actions → Notifications**. Mute for 8 hours, 1 week or always.
Choose **Unmute** to turn notifications back on.

## Device API keys

When `/app/info` reports `device_api_keys: true`, open **Devices → Device
actions → API key**. Choose the permissions, generate the key and copy it.
The server shows it once. The dashboard keeps it only until you close the dialog.

The device card then shows **Protected**. Choose **Login with QR**, **Login
with code**, **Reconnect** or **Logout** and enter that device's key each time.
The key needs **Control the session** (`whatsapp:session`). The dashboard
uses it only for that action. Logging out keeps the device and its key.

The dashboard still uses Basic Auth for administration. You can change webhook,
proxy and Chatwoot settings or delete the device. Chats, sending and live
updates remain unavailable for protected devices.

Use **Rotate key** to replace a leaked key or change its permissions. The
device stays protected. **Revoke key** opens the device to Basic Auth and
existing OAuth grants again. Older servers hide these controls.

## Chat labels

When `/app/info` reports `labels: true`, open **Chats → Manage** to create,
rename, recolor or delete a WhatsApp label. Deletion removes the label from
all chats on the selected account. To remove it from just one conversation,
open the chat and uncheck it in **Chat labels** beside the chat actions.

The chat list shows label badges. Choose a label from **All labels** to
combine it with search and the media filter. Chat lists and message pages
request label IDs with `include_labels=true`. Older servers ignore this
option, and the dashboard skips the label catalog and controls.

## GOWA v10.5.0

Select a paired device. gowa-ui 1.18.0 reads the flags in `GET /app/info` and hides controls the server does not support. An older dashboard may lack the controls even after you update the server.

| Task | Where to find it | Required flag |
| --- | --- | --- |
| Edit profile text | **Account → My profile → Change About** | `profile_about` |
| Vote or withdraw | **Messaging → Act on a message → Vote in poll** | `poll_vote` |
| Delete a conversation | **Chats → Chat actions → Delete chat** | `delete_chat` |
| Restrict who adds members | **Groups → Settings → Permissions → Only admins can add members** | `group_membership_settings` |
| Approve new members | **Groups → Settings → Permissions → Require admin approval to join** | `group_membership_settings` |
| Choose colors and font | **Messaging → Status → Compose → Text → Status style** | `status_styling` |
| Set a title, description or thumbnail | **Messaging → Compose → Link → Custom preview** | `custom_link_preview` |

For a poll, select the original chat, paste the poll creation message ID and enter one exact option name per line. Choose **Withdraw my vote** to clear your selection. For a custom preview, leave all three fields blank to use automatic page metadata. Provide a caption in either mode.

Group permission switches take effect individually. Only group admins can change them. Before confirming **Delete chat**, check the device ID and chat JID. Deletion affects the account's linked devices and local history. Downloaded files, call logs, schedules and the other participants' copies remain.

The REST response from `GET /devices/{device_id}/status` also includes `results.is_business`. A true value indicates Business metadata on a logged-in account. False may mean the account is logged out or metadata is missing. The dashboard does not display an account-type badge.

## Blast

gowa-ui 1.17.0 adds CSV Blast for GOWA 10.3.0. The dashboard shows Blast
when the server reports `blast_sends: true` in `/app/info`. Select a device
and open **Messaging → Blast → Create Blast**.

1. Download the CSV template and add one consenting recipient per row. Use
   comma-separated UTF-8. The CSV, Blast name and template cannot contain NUL bytes. Each CSV can contain up to 100,000 data rows and
   256 columns, with a maximum of 256 KiB per record and 10 MiB per file.
   The required `phone` column accepts
   international numbers such as `+12025550101`. Groups and duplicate numbers
   are invalid. Correct any row errors and upload the file again.
2. Name the blast and choose text, image, video or file. Select a CSV header
   to insert a variable such as `{{name}}` at the cursor. Media uses one
   shared upload with an optional caption. The template and each rendered
   message are limited to 64 KiB each, with a 32 MiB total for all rendered
   messages. Choose **Now** or **Schedule once**
   and a timezone. The interval is 2–60 seconds after each attempt, including
   failures. The default is two seconds.
3. Review up to three personalized messages and the minimum duration.
   Select a recipient to see the full message and any shared media.
   Check the account beside the consent checkbox, confirm recipient consent
   and choose **Start Blast**. The dashboard verifies the sender against the
   selected device before showing the preview. The server checks it again
   at submission. If verification fails, check the paired account and preview
   again. Switching devices, accounts or servers discards the draft.

If the request times out, retry from the same preview to reuse the request
key, even after a scheduled start has passed. Selecting the same timezone or
replacing a tag with itself keeps the key. Edits that change the message,
settings or files start a new request. A server restart preserves the retry
while this page stays open and the same account remains paired to the same
slot. Deleting and recreating a slot discards the draft.

Open **Details** to filter recipient outcomes. If a recipient page temporarily
fails to load, its summary, controls and previously loaded rows stay available
while the dashboard retries. If the server reports that a blast is gone, the
dashboard clears its recipient data across all filters and pages. Sent means
the WhatsApp server acknowledged the message.
Delivery and reading are unconfirmed. Unknown outcomes
are never retried automatically. Pausing holds up later blasts on the same device.
Cancelling stops pending sends. A message already in progress can still finish.

### Storage and restarts

Blast uses the server's chat database. On fresh installations with
`--chat-storage-uri` support, a PostgreSQL `DB_URI` stores the queue,
recipient outcomes and chat history by default. On upgrade, GOWA automatically
keeps each existing `storages/chatstorage.db` and `storages/oauth.db` file
unless you set its corresponding `CHAT_STORAGE_URI` or `MCP_OAUTH_DB_URI`.
The session store shown by `/app/metrics` can therefore differ from the chat
database. The dashboard only needs the server URL and API credentials.

A database switch does not copy drafts or queued work. Back up the database
and the matching `storages/blasts/` and `storages/scheduled/` attachments.
See [storage settings](https://docs.gowaoss.dev/configuration#storage)
before switching an existing installation.

## Browser voice calls (beta)

gowa-ui 1.16.0 supports one-to-one voice calls with GOWA 10.2.0 or later.
Use HTTPS or localhost for both the dashboard and GOWA. Set
`WHATSAPP_VOIP_ENABLED=true` on the server and restart. Official GOWA Docker
images include the signed plugin. Open **Channels & Calls → Calls** to check
the plugin status and version. Native call rejection remains available when
voice is disabled. Older servers can still report `voice_calls` and `call_media`
without the optional `voip` object. The phone button appears when `/app/info` reports `voice_calls: true`.

Select a logged-in device and open the dialer in the header, a direct chat,
or **Channels & Calls → Calls**. Enter the international phone number, choose
**Voice** (**Call** on voice-only servers) and allow microphone access.
The call bar also lets you answer or
decline a ringing call, mute your microphone and hang up. You can move
between pages while talking. Switching devices, refreshing the page or
closing the tab ends your browser call.

The proxy must pass upgrades for both `/ws` and `/call/audio`. Set a trusted
browser origin if you host the UI separately. Use a direct connection for the
WhatsApp device because the voice relay uses UDP.

### One-to-one video (experimental)

The dialer offers **Video** when the server advertises `video_calls: true`
alongside `voice_calls`. Use a browser with H.264 encoding and decoding through
WebCodecs. If you use a reverse proxy, also forward WebSocket upgrades for
`/call/video`.

Choose **Video** to place a call or **Answer video** to accept an incoming
video call. Allow camera and microphone access when prompted. You can
**Decline** even when the browser cannot handle video. An incoming call
never opens your camera automatically.

Your preview stays local while the call rings. Once the connection starts,
the dashboard sends H.264 at 640 × 360 and up to 15 frames per second.
The dashboard automatically rotates incoming video using the orientation
reported by the worker. This leaves your preview and outgoing video unchanged.
Use **Maximize video** in the upper-right corner or double-click the remote
video to fill the screen. Choose **Restore video** or press Escape to return.
The call controls and your preview stay visible. If browser fullscreen is
unavailable, the call fills the dashboard window instead.

**Turn camera off** pauses the picture while audio continues. Use **Mute**
to silence the microphone separately. **End call** releases both tracks.
Recording on a video call saves audio only.

### Playback and recording

With `call_media` enabled, choose **Play audio** to send a WAV or MP3 in
place of the microphone. **Stop playback** restores the microphone's previous
mute setting. The server requires FFmpeg. Use clips up to 8 MiB and 2 minutes.

Choose **Record** only with everyone's consent. Stop it manually or end the
call. **Download WAV** saves both sides as stereo audio. The server holds one
completed recording in memory per device for up to 10 minutes. Download it
before a new call, disconnect, refresh or device change. Use **Delete recording**
to remove the server copy sooner. Recording is off by default and limited to
5 minutes.

## List compatibility

On a v10 server, the device dashboard and device picker load the first 25 slots.
Choose **Load more devices** to reach the next page. The dashboard keeps a saved
device selection while it looks for that slot on later pages. Each registry
page requests `include_sender_ref=true` for the Blast sender check and
`include_api_key_scopes=true` for protected devices. Older servers ignore
these options and still support device selection.

On a v9 server, the device registry and joined groups arrive as complete lists.
The dashboard recognizes those response shapes automatically. Group search uses
the loaded list on v9 and searches across server pages on v10.

## Development

```bash
cp .env.example .env   # set VITE_DEFAULT_SERVER_URL if your gowa isn't on :3000
npm install
npm run dev
```

Then connect the app to your server, either way:

- **Directly** — enter `http://localhost:3000` on the connect screen (needs a gowa build with the CORS features above).
- **Via the dev proxy** — enter `http://localhost:5173/gowa` instead; Vite forwards everything (WebSocket included) to `VITE_DEFAULT_SERVER_URL`, so CORS doesn't matter.

Other scripts: `npm run build` (single-file production build into `dist/index.html`), `typecheck`, `lint`, `format`, `preview`.

Before opening a change, run the checks relevant to it. UI and API changes should
pass `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build`; the
build confirms the single-file release contract.

### Single-file rules

The build must stay one file with zero external requests:

- No `import()` or `React.lazy` — code splitting breaks single-file output.
- No CDN scripts, external fonts, or remote images — everything is bundled and inlined.
- `HashRouter` only — it survives `file://` and any mount path.

CI checks that `dist/` contains exactly one file.

### Regenerating the logo

The source logo lives in the backend repo: [`src/views/assets/gowa.svg`](https://github.com/aldinokemal/go-whatsapp-web-multidevice/blob/main/src/views/assets/gowa.svg). It's ~864 KB (an SVG wrapping embedded 1024px rasters), so we don't inline it — we bundle rasterized copies instead. To regenerate them after a branding change:

```bash
rsvg-convert -w 128 -h 128 gowa.svg -o /tmp/gowa-logo.png
cwebp -q 90 /tmp/gowa-logo.png -o src/assets/gowa-logo.webp   # sidebar logo
rsvg-convert -w 64 -h 64 gowa.svg -o /tmp/gowa-favicon.png     # then re-embed as the
                                                               # base64 favicon in index.html
```

## Releases

Every `v*` tag publishes exactly one asset named **`gowa-ui.html`** (plus a `.sha256` checksum). The gowa backend fetches `releases/latest` by that exact name, verifies the checksum, caches the file, and serves it at `/`. Don't rename the asset.

## Roadmap

- [x] **M0** — scaffold: single-file build, app shell, dark mode, CI/release workflows
- [x] **M1** — connect screen, device manager, QR/pair-code login, logout/reconnect, WebSocket events
- [x] **M2** — send suite (message, image, file, video, sticker, contact, location, audio, poll, link, presence)
- [x] **M3** — message actions (delete, revoke, react, update, read, star, forward) + call reject
- [x] **M4** — groups (create, join, info, participants, settings, invite links)
- [x] **M5** — account (avatar, push name, privacy, contacts) + newsletters
- [x] **M6** — chats (list, message viewer, composer, pin, archive, disappearing timers)
- [x] **M7** — parity audit vs the embedded dashboard → v1.0.0
- [x] **v1.1.0** — per-device webhook editor (URL, secret, events, TLS verify) on the device card
- [x] **v1.1.1** — group participants viewer: table with admin badges + inline add/promote/demote/remove

- [x] **gowa v9.8 parity** — experimental interactive messages (buttons, lists, location requests, image carousels), channel directory/lookup/follow with live counters, presence subscribe, server health from `/app/metrics`, per-device Chatwoot config (incl. webhook secret), reply quotes and on-demand history in chats, sticker replies, audio played receipts, participants CSV export, temporary-ban / reach-out timelock alerts

Still to do: full WebAuthn passkey flow.
