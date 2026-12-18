import { http, results } from '@/lib/http'
import { isApiError } from '@/lib/api-error'

export interface ChatwootConfig {
  device_id: string
  device_jid: string
  chatwoot_url: string
  account_id: number
  inbox_id: number
  /** Masked: only the last 4 characters are visible. */
  api_token: string
  enabled: boolean
  /** Set this on the device's Chatwoot inbox; relative when the server has no public base. */
  webhook_url: string
  webhook_secret_set: boolean
  created_at: string
  updated_at: string
  /** Present only after an automatic setup: true when GOWA created the inbox, false when it reused one. */
  inbox_created?: boolean
}

export interface ChatwootConfigPayload {
  chatwoot_url: string
  account_id: number
  /** Omitted with auto_create, so GOWA finds or creates the inbox. */
  inbox_id?: number
  /** Servers reporting chatwoot_device_auto_create in /app/info only. */
  auto_create?: boolean
  /** Name for a new inbox; omitted uses "WhatsApp <number>". */
  inbox_name?: string
  /** Required on create; omitted keeps the stored token. */
  api_token?: string
  enabled: boolean
  /** Omitted keeps the stored secret; an empty string removes it. */
  webhook_secret?: string
}

export interface ChatwootDraft {
  url: string
  accountId: string
  inboxId: string
  autoCreate: boolean
  inboxName: string
  token: string
  secret: string
  removeSecret: boolean
  enabled: boolean
}

/** The save request for a draft: automatic setup sends no inbox ID, manual setup no inbox name. */
export function chatwootPayload(draft: ChatwootDraft): ChatwootConfigPayload {
  const inbox: Pick<ChatwootConfigPayload, 'inbox_id' | 'auto_create' | 'inbox_name'> =
    draft.autoCreate
      ? { auto_create: true, inbox_name: draft.inboxName.trim() || undefined }
      : { inbox_id: Number(draft.inboxId) }
  return {
    chatwoot_url: draft.url.trim(),
    account_id: Number(draft.accountId),
    ...inbox,
    api_token: draft.token.trim() || undefined,
    enabled: draft.enabled,
    webhook_secret: draft.removeSecret ? '' : draft.secret.trim() || undefined,
  }
}

/** How the draft gets its inbox: `choice` stays null until the user picks a mode. */
export interface InboxSetup {
  inboxId: string
  choice: boolean | null
}

/** An existing config starts in manual mode; a new one follows the server until the user picks. */
export function initialInboxSetup(existing: { inbox_id: number } | null): InboxSetup {
  return existing
    ? { inboxId: String(existing.inbox_id), choice: false }
    : { inboxId: '', choice: null }
}

/** Typing an Inbox ID picks manual setup, so a later capability refresh keeps that ID. */
export function editInboxId(setup: InboxSetup, inboxId: string): InboxSetup {
  return { ...setup, inboxId, choice: false }
}

/** Automatic setup runs only where the server offers it; an untouched new draft defaults to it. */
export function usesAutoCreate(setup: InboxSetup, canAutoCreate: boolean): boolean {
  return canAutoCreate && (setup.choice ?? true)
}

/** The default name GOWA gives a new inbox: the paired number, else the device ID. */
export function defaultInboxName(device: { id: string; jid?: string }): string {
  const user = device.jid?.split(/[@:.]/)[0]
  return `WhatsApp ${user || device.id}`
}

const path = (deviceId: string) => `/devices/${encodeURIComponent(deviceId)}/chatwoot/config`

/** The device's config, or null when it has none yet. */
export async function getChatwootConfig(deviceId: string): Promise<ChatwootConfig | null> {
  try {
    return await results<ChatwootConfig>(http.get(path(deviceId)))
  } catch (error) {
    if (isApiError(error) && error.code === 'CONFIG_NOT_FOUND') return null
    throw error
  }
}

export function saveChatwootConfig(
  deviceId: string,
  payload: ChatwootConfigPayload,
): Promise<ChatwootConfig> {
  return results(http.put(path(deviceId), payload))
}

export async function deleteChatwootConfig(deviceId: string): Promise<void> {
  await http.delete(path(deviceId))
}
