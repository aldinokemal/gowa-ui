import type { QueryClient } from '@tanstack/react-query'
import type { ChatInfo, labelChat } from '@/api/chat'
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

// The POST is authoritative even when a subsequent list or message read fails.
export function cacheLabelAssignment(
  client: QueryClient,
  deviceId: string,
  connectionId: string | null,
  { chat_jid, label_id, labeled }: Awaited<ReturnType<typeof labelChat>>,
) {
  const update = (chat: ChatInfo) => {
    if (chat.jid !== chat_jid) return chat
    const labels = new Set(chat.labels)
    if (labeled) labels.add(label_id)
    else labels.delete(label_id)
    return { ...chat, labels: [...labels] }
  }

  // Match every filter and page for this connection, keeping other devices intact.
  client.setQueriesData<{ data: ChatInfo[] }>(
    { queryKey: ['chats', deviceId, {}, connectionId] },
    (page) => page && { ...page, data: page.data.map(update) },
  )
  client.setQueriesData<{ chat_info: ChatInfo }>(
    { queryKey: ['chat-messages', deviceId, chat_jid, {}, connectionId] },
    (page) => page && { ...page, chat_info: update(page.chat_info) },
  )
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
