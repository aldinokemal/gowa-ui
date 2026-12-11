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
  const headers: Record<string, string> = {}
  for (const row of rows) {
    const name = row.name.trim()
    if (name) headers[name] = row.value.trim()
  }
  return headers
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
  if (initial.webhook_secret_set === undefined) return patch

  if (removeSecret) patch.webhook_secret = ''
  else if (!patch.webhook_secret) delete patch.webhook_secret
  const addingHeaders = !removeHeaders && Object.keys(patch.webhook_headers ?? {}).length > 0
  if (removeHeaders) patch.webhook_headers = {}
  else if (!addingHeaders) delete patch.webhook_headers
  // Pin new credentials to the URL shown to the operator, even if another tab edits it.
  if (patch.webhook_url === initial.webhook_url && !patch.webhook_secret && !addingHeaders)
    delete patch.webhook_url
  if (patch.webhook_events === initial.webhook_events) delete patch.webhook_events
  if (patch.webhook_insecure_skip_verify === initial.webhook_insecure_skip_verify)
    delete patch.webhook_insecure_skip_verify
  return patch
}
