# Working on gowa-ui

This repository is a React/TypeScript/Vite dashboard that must ship as one
self-contained `dist/index.html` file. Read the source and the relevant API code
for the requested behavior. Update this guide when the supported response shapes,
cache scoping or build and verification commands change.

## Contracts

- Keep `HashRouter`, bundled assets, and zero runtime network requests for code,
  fonts, and images. Do not add dynamic imports or code splitting.
- Preserve GOWA transport contracts: Basic Auth, `X-Device-Id`, device query
  parameters, `/app/info`, and WebSocket query authentication. Confirm the
  corresponding backend route before changing a client request.
- Keep secrets and server credentials in the existing local-storage flow; do not
  log authorization headers or WebSocket credentials.
- Match the existing React, Tailwind, and component conventions. Keep generated
  `dist/` output out of source edits unless the release process explicitly needs it.

## Account and messaging actions

Use the matching `/app/info` flags for `profile_about`, `group_membership_settings`,
`poll_vote`, `delete_chat`, `status_styling`, `video_note` and `custom_link_preview`. Omit styling
outside text statuses. An empty vote array withdraws a vote, so require an explicit
withdrawal. Confirm the account and chat before deleting history.

Offer **Post as group status** only for a group recipient when `/app/info` reports
`group_status: true`. Older servers ignore `as_group_status` and send an ordinary
message to the group. Never combine it with a reply, View once or a video note.
Stored statuses carry `is_group_status` in `context_metadata`.

Show chat notification actions only with `chat_mute: true`. The chat list
does not report mute state. Offer both mute and unmute. Zero seconds means
permanent mute, and unmute sends only `{"muted":false}`.

Request `include_labels=true` on both chat lists and message pages so
`chat_info` retains the chat's label IDs. Older servers ignore the option.
Only load the label catalog and show controls when `/app/info` returns
`labels: true`. Chat `labels` are optional string IDs. Scope the catalog, filter
and mutations to the current connection and device. Only `NONE`, `CUSTOM` and
`PREDEFINED` support chat assignment. The server enforces immutable labels.

Gate avatar deletion on `remove_avatar` and channel creation and notification
controls on `newsletter_management`. Confirm the paired account before removing
its photo. Channel `viewer_metadata` can be null. When `mute` is missing,
offer both actions without claiming a notification state.

Refresh the active connection’s `/app/info` cache after a WebSocket reconnect.
`GET /devices/{device_id}/status` may include `jid` and `is_business`. Older
servers can omit both. A false Business flag can mean the account is logged out
or its metadata is unavailable. Preserve exact poll labels, including spaces.

## Blast

Show the Blast menu and enable `/blast` only when `/app/info` reports
`blast_sends: true`. Pin every request to the original connection and device.
Remount the wizard on connection, slot or paired account changes. Keep the
CSV, media, preview and retry key in component memory. Use only `recipients_csv`
for the initial header check. Request `include_sender_ref=true` on every
registry page. Older servers ignore this option and may omit `sender_ref`.
Before a full preview, require a confirmed JID or phone and an opaque
`sender_ref` from the selected `/devices` record. Match
the preview reference to that record, show the account near consent, and echo
the reference in the create form. On a mismatch or 409, clear the review and
consent and refresh the registry. A missed WebSocket event or failed registry
refresh must never permit a different sender. The same account and slot keep
their `created_at` and `sender_ref` across a server restart.

Keep database selection on the server. A PostgreSQL session store can coexist
with retained SQLite chat or OAuth files after an upgrade. Do not infer queue
storage or Blast support from `session_store` in `/app/metrics`.

Reuse the same `Idempotency-Key` until inputs actually change. Reselecting a
timezone or reinserting an identical tag preserves the key. Replacing a CSV or
attachment invalidates the preview even if the filename matches. A scheduled
start in the past is allowed only for an unchanged submission retry.

Blast and recipient pages use explicit 25-row offsets with `listPage` validation.
Refresh active rows every two seconds, including paused or cancelled blasts
with a send still in progress. Continue polling empty overview filters and
paused details for new work. Read the summary before its recipient page
so the last refresh includes the final outcome. Keep the summary and controls
available while retrying a failed recipient page. Retain the last successful
rows during temporary errors. Publish the action's returned summary immediately
and refresh in the background so controls stay usable. A 404 clears all filters
and offsets for the job, including in-flight reads. A previously known job
can disappear on slot purge even if the alias already exists again. Refresh
the registry and clear stale Blast pages for that slot generation, as for
`DEVICE_NOT_FOUND`. Never evict a newer generation on a late 404. Use
synthetic recipients in tests.

## Browser calls

Gate the phone controls and status queries on `/app/info` reporting `voice_calls`.
Show optional `voip.state` and `voip.version` in Channels & Calls. Refresh transient
installation state from the shell. Older servers can omit `voip`. Never require the
plugin for native rejection or unrelated pages. Keep call media in the application
shell so navigation preserves calls and changing device or server releases both
tracks. A `CALL_INCOMING` notification refreshes the selected device's status.
Only a user gesture can start capture. Send the one-use `audio_token` from start
or answer as the first text frame
on `/call/audio` before streaming binary 16 kHz mono PCM. The worklet is
bundled as text in the HTML file.

Require `video_calls: true` and H.264 WebCodecs support for experimental
one-to-one video. Check capabilities without requesting a camera. Only the
Video and Answer video buttons may send `video: true` with `browser_audio: true`.
Show Decline for incoming `video: true` even if video is unsupported. Send the
one-use `video_token` as the first text frame on `/call/video`. Wait for `ready`
and the connecting or active state before sending camera frames. Each message
contains one byte of clockwise quarter turns and one H.264 Annex B access unit
up to 180 KiB. Honor `keyframe` requests. While deltas arrive without a decoder,
send the text `keyframe` at most once a second. Keep camera, codec and socket lifetime
bound to the same call as audio. Use synthetic media in tests.

Only request `media_control` when `/app/info` advertises `call_media`.
Keep `media_token` in memory for the originating device, connection and call.
Keep all three tokens out of URLs, logs, storage and cached status.
Use `X-Call-Token` for audio controls and WAV downloads, and confirm
everyone's consent before recording.

## Device API keys

Show **API key** only when `/app/info` reports `device_api_keys: true`. Request
`include_api_key_scopes=true` on every registry page. Older servers ignore it.
`api_key_scopes` is present only on a device with an active key. The server then
answers `403 ACCESS_DENIED` to Basic Auth for that device, so `useSelectedDeviceLocked`
gates device-scoped routes, the WebSocket, voice polling and the avatar.
Register new device-scoped pages under `LockedDeviceRoute`, which waits until the
registry reaches the selected device. Any `ACCESS_DENIED` refreshes the registry, because a key
can be issued outside the dashboard. While the selected device is locked, poll the
registry so a key revoked elsewhere reopens it.

The generate and rotate responses carry the secret once. Keep it in the open
dialog's state. Never return it from a mutation, cache, log or store it. Confirm
before generating, rotating and revoking.

Keep all four session actions in the device menu. For a protected slot, ask
for its key on each action and pin the Bearer header and `X-Device-Id` to
that slot, including signed QR downloads. Keep the key out of mutation
variables, storage and the global connection. A session-only key cannot read
`/status` or open `/ws`, so check pairing via the admin registry. An invalid
key must leave the dashboard signed in.

## Device Chatwoot config

Offer automatic inbox setup only when `/app/info` reports `chatwoot_device_auto_create`
(false when the server has no public `CHATWOOT_WEBHOOK_URL`).
Then send `auto_create: true` and an optional `inbox_name`, and leave out `inbox_id`.
The response's `inbox_created` is present only after GOWA contacted Chatwoot: true
when it created the inbox, false when it reused one. Older servers keep the manual
inbox ID form. Typing an Inbox ID pins the draft to manual setup, so a capability
refresh during editing never drops it. For an existing config with the same URL and
account, GOWA keeps the current inbox and ignores `inbox_name`. Leaving the secret
blank keeps the stored value, even if empty. Only when provisioning an inbox for a
new config or a different URL or account does GOWA use the inbox's signing secret
by default. Hide Remove in automatic mode.

## Lists across server versions

Use [list-page.ts](src/lib/list-page.ts) and [use-list-pages.ts](src/hooks/use-list-pages.ts)
for offset lists. Detect the response shape: some v9 operations return a complete
array or a legacy wrapper, while v10 supplies `data` and `pagination`. Keep query
keys scoped to the connection and device, and pin device-bound requests to that
device. Preserve loaded rows and the selected device when a later page fails.

GOWA v10 returns `/group/info` in snake_case; `toGroupInfo` in
[group.ts](src/api/group.ts) maps the v9 whatsmeow struct to it, so components read
one shape. Device lifecycle calls use `/devices/{device_id}/...`; passkey confirmation
falls back to the v9 `/app/passkey/confirm` route only on a 404.
Select the pairing slot before login so the WebSocket receives its passkey
events. When `/app/info` advertises `login_code_body`, send the phone number
in JSON. Older servers require the query parameter.
Use `useStoredFile` for QR codes and stored media. When `/app/info` reports
`statics_require_auth`, load them through the authenticated client on the
configured server. Keep direct links for public files and older servers.

Device webhook responses with `webhook_secret_set` and `webhook_headers_set`
keep credentials write-only. Omit unchanged fields in PATCH. A destination change
clears stored credentials unless replacements are provided. Older servers
replace the entire configuration.

Use the server's continuation for newsletter directory, history and updates;
the v9 history fallback is in [paging.ts](src/features/newsletter/paging.ts).
For picker changes, verify slot 26 on both server contracts, including reload
with that slot selected and retry after the second page fails.

## Checks

Run from the repository root and choose checks for the changed behavior:

```sh
npm run typecheck
npm run lint
npm run test
npm run build
```

The build must produce the single-file artifact described in `README.md`. Report
the checks actually run; Markdown-only edits need only a diff/link check.
