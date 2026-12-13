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
