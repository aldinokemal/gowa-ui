import type { Pagination } from '@/api/types'
import { http, results } from '@/lib/http'
import { listPage } from '@/lib/list-page'

export interface ChatInfo {
  jid: string
  name: string
  last_message_time: string
  ephemeral_expiration: number
  created_at: string
  updated_at: string
  archived: boolean
  labels?: string[]
}

export interface ChatLabel {
  id: string
  name: string
  color: number
  type: string
}

export interface ReactionInfo {
  emoji: string
  sender_jid: string
  sender_display_name?: string
  is_from_me: boolean
  timestamp: string
}

export interface MessageInfo {
  id: string
  chat_jid: string
  sender_jid: string
  sender_display_name?: string
  content: string
  timestamp: string
  is_from_me: boolean
  media_type: string
  reactions?: ReactionInfo[]
  /** JSON with "replied_to_id" for a reply and "is_group_status" for a status posted to the group. */
  context_metadata?: string
  filename: string
  url: string
  file_length: number
}

export interface ListChatsParams {
  limit?: number
  offset?: number
  search?: string
  has_media?: boolean
  label_id?: string
}

export interface ChatMessagesParams {
  limit?: number
  offset?: number
  search?: string
  media_only?: boolean
  is_from_me?: boolean
  start_time?: string
  end_time?: string
}

const enc = encodeURIComponent

function deviceHeaders(deviceId: string) {
  return { 'X-Device-Id': enc(deviceId) }
}

export function listChats(params: ListChatsParams, deviceId: string) {
  return results<{ data: ChatInfo[]; pagination: Pagination }>(
    http.get('/chats', {
      params: { ...params, include_labels: true },
      headers: deviceHeaders(deviceId),
    }),
  )
}

export function getChatMessages(chatJid: string, params: ChatMessagesParams, deviceId: string) {
  return results<{ data: MessageInfo[]; pagination: Pagination; chat_info: ChatInfo }>(
    http.get(`/chat/${enc(chatJid)}/messages`, {
      params: { ...params, include_labels: true },
      headers: deviceHeaders(deviceId),
    }),
  )
}

export function deleteChat(chatJid: string, deviceId: string) {
  return results(
    http.post(`/chat/${enc(chatJid)}/delete`, undefined, {
      headers: deviceHeaders(deviceId),
    }),
  )
}

export function pinChat(chatJid: string, pinned: boolean) {
  return results(http.post(`/chat/${enc(chatJid)}/pin`, { pinned }))
}

export function setChatMute(
  chatJid: string,
  duration: 0 | 28_800 | 604_800 | 'unmute',
  deviceId: string,
) {
  const body =
    duration === 'unmute' ? { muted: false } : { muted: true, duration_seconds: duration }
  return results(
    http.post(`/chat/${enc(chatJid)}/mute`, body, { headers: deviceHeaders(deviceId) }),
  )
}

export function archiveChat(chatJid: string, archived: boolean) {
  return results(http.post(`/chat/${enc(chatJid)}/archive`, { archived }))
}

/** Asks the phone for older messages; they arrive later through history sync. */
export function requestChatHistory(chatJid: string, count: number) {
  return results(http.post(`/chat/${enc(chatJid)}/history`, { count }))
}

export function setDisappearing(chatJid: string, timer_seconds: number) {
  return results(http.post(`/chat/${enc(chatJid)}/disappearing`, { timer_seconds }))
}

export async function listLabels(deviceId: string, offset: number) {
  const page = await results<{ data: ChatLabel[]; pagination: Pagination }>(
    http.get('/labels', { params: { limit: 100, offset }, headers: deviceHeaders(deviceId) }),
  )
  return listPage(page.data, page.pagination)
}

export function createLabel(deviceId: string, body: { name: string; color: number }) {
  return results<ChatLabel>(http.post('/labels', body, { headers: deviceHeaders(deviceId) }))
}

export function updateLabel(deviceId: string, id: string, body: { name?: string; color?: number }) {
  return results<ChatLabel>(
    http.patch(`/labels/${enc(id)}`, body, { headers: deviceHeaders(deviceId) }),
  )
}

export async function deleteLabel(deviceId: string, id: string) {
  await http.delete(`/labels/${enc(id)}`, { headers: deviceHeaders(deviceId) })
}

export function labelChat(deviceId: string, chatJid: string, labelId: string, labeled: boolean) {
  return results<{ chat_jid: string; label_id: string; labeled: boolean }>(
    http.post(
      `/chat/${enc(chatJid)}/label`,
      { label_id: labelId, labeled },
      { headers: deviceHeaders(deviceId) },
    ),
  )
}
