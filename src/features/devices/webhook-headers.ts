import type { DeviceWebhookConfig, UpdateDeviceWebhookPayload } from '@/api/devices'

export interface HeaderRow {
  name: string
  value: string
}

export function headerRows(headers: Record<string, string> | null | undefined): HeaderRow[] {
  return Object.entries(headers ?? {}).map(([name, value]) => ({ name, value }))
}

/** Rows without a name are dropped; the server validates names and reserved headers. */
export function headersFromRows(rows: HeaderRow[]): Record<string, string> {
  return Object.fromEntries(
    rows.filter((row) => row.name.trim()).map((row) => [row.name.trim(), row.value.trim()]),
  )
}

/** Legacy PATCH replaces all fields. Write-only servers keep omitted credentials. */
export function webhookPatch(
  initial: DeviceWebhookConfig,
  {
    removeSecret,
    removeHeaders,
    ...patch
  }: UpdateDeviceWebhookPayload & {
    removeSecret?: boolean
    removeHeaders?: boolean
  },
): UpdateDeviceWebhookPayload {
  const changedUrl = patch.webhook_url !== undefined && patch.webhook_url !== initial.webhook_url
  const previous = new Map(
    Object.entries(initial.webhook_headers ?? {}).map(([key, value]) => [
      key.toLowerCase(),
      value.trim(),
    ]),
  )
  const entries = Object.entries(patch.webhook_headers ?? {})
  const replacements = entries.filter(([key, value]) => previous.get(key.toLowerCase()) !== value)
  const sameSecret = patch.webhook_secret === initial.webhook_secret?.trim()

  // A destination change must never forward untouched fields from the old URL.
  if (changedUrl) {
    if (sameSecret) patch.webhook_secret = ''
    if (patch.webhook_headers) patch.webhook_headers = Object.fromEntries(replacements)
  }
  if (initial.webhook_secret_set === undefined) return patch

  if (removeSecret) patch.webhook_secret = ''
  else if (!patch.webhook_secret || sameSecret) delete patch.webhook_secret
  if (removeHeaders) patch.webhook_headers = {}
  else if (!replacements.length && (changedUrl || entries.length === previous.size))
    delete patch.webhook_headers

  // Pin replacement credentials to the URL the operator saw.
  if (!changedUrl && !patch.webhook_secret && !Object.keys(patch.webhook_headers ?? {}).length)
    delete patch.webhook_url
  if (patch.webhook_events === initial.webhook_events) delete patch.webhook_events
  if (patch.webhook_insecure_skip_verify === initial.webhook_insecure_skip_verify)
    delete patch.webhook_insecure_skip_verify
  return patch
}
