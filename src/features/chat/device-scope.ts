import type { ChatInfo } from '@/api/chat'
import type { DeviceStatus } from '@/api/types'

export interface ChatListFilters {
  search: string
  hasMedia: boolean
  labelId?: string
  offset: number
}

export interface ChatMessagesFilters {
  search: string
  mediaOnly: boolean
  offset: number
}

export interface ChatSelection {
  deviceId: string
  chat: ChatInfo
}

export function chatListQueryKey(
  deviceId: string,
  filters: ChatListFilters,
  connectionId: string | null,
) {
  return ['chats', deviceId, filters, connectionId] as const
}

export function chatMessagesQueryKey(
  deviceId: string,
  chatJid: string,
  filters: ChatMessagesFilters,
  connectionId: string | null,
) {
  return ['chat-messages', deviceId, chatJid, filters, connectionId] as const
}

export function messageMediaQueryKey(
  deviceId: string,
  messageId: string,
  chatJid: string,
  connectionId: string | null,
) {
  return ['media', deviceId, messageId, chatJid, connectionId] as const
}

export function selectedChatForDevice(
  selection: ChatSelection | null,
  deviceId: string | null,
): ChatInfo | null {
  return selection?.deviceId === deviceId ? selection.chat : null
}

/** Slot names can outlive the account paired to them. */
export function pairedAccount(deviceId: string, status: DeviceStatus | undefined) {
  if (status?.device_id !== deviceId || !status.is_connected || !status.is_logged_in) return null
  return status.jid?.trim() || null
}
