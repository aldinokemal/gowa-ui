import { http, results } from '@/lib/http'
import { listPage, type ListPage } from '@/lib/list-page'
import type { Pagination } from '@/api/types'

export interface NewsletterText {
  text: string
  id: string
}

export interface NewsletterThreadMetadata {
  creation_time: string
  invite: string
  name: NewsletterText
  description: NewsletterText
  /** whatsmeow encodes the count as a string */
  subscribers_count: string
  verification: string
}

export interface NewsletterViewerMetadata {
  role: string
  mute: string
}

export interface NewsletterMetadata {
  id: string
  state: { type: string }
  thread_metadata: NewsletterThreadMetadata
  viewer_metadata: NewsletterViewerMetadata | null
}

export interface NewsletterMessage {
  server_id: number
  message_id?: string
  type?: string
  timestamp?: string
  views_count: number
  forwards_count: number
  reaction_counts?: Record<string, number>
  text?: string
}

export interface NewsletterMessagesResponse {
  data: NewsletterMessage[]
  next_before?: number
  next_after?: number
}

export interface NewsletterMessagesParams {
  newsletter_id: string
  count?: number
  before?: number
}

export interface NewsletterMessageUpdatesParams {
  newsletter_id: string
  after: number
  count?: number
  since?: number
}

export interface NewsletterInfoParams {
  newsletter_id?: string
  invite?: string
}

export type DirectoryView = 'RECOMMENDED' | 'TRENDING' | 'POPULAR' | 'NEW' | 'FEATURED'

export interface DirectoryParams {
  view?: DirectoryView
  search_text?: string
  /** comma-separated ISO 3166-1 alpha-2 codes */
  country_codes?: string
  categories?: string
  limit?: number
  cursor?: string
}

export interface DirectoryResponse {
  data: NewsletterMetadata[]
  next_cursor?: string
  has_more: boolean
}

export interface LiveUpdatesSubscription {
  newsletter_id: string
  duration_seconds: number
  expires_at: string
  renewed_at: string
  last_error?: string
}

export interface NewsletterMedia {
  server_id: number
  media_type: string
  mime_type: string
  filename: string
  file_path: string
  file_url?: string
  file_size: number
}

export function createNewsletter(
  channel: { name: string; description?: string },
  deviceId: string,
): Promise<NewsletterMetadata> {
  return results(http.post('/newsletter/create', channel, { headers: deviceHeaders(deviceId) }))
}

export async function setNewsletterMute(
  newsletter_id: string,
  muted: boolean,
  deviceId: string,
): Promise<void> {
  await http.post(
    muted ? '/newsletter/mute' : '/newsletter/unmute',
    { newsletter_id },
    { headers: deviceHeaders(deviceId) },
  )
}

export async function followNewsletter(newsletter_id: string): Promise<void> {
  await http.post('/newsletter/follow', { newsletter_id })
}

export async function unfollowNewsletter(newsletter_id: string): Promise<void> {
  await http.post('/newsletter/unfollow', { newsletter_id })
}

export function getNewsletterInfo(params: NewsletterInfoParams): Promise<NewsletterMetadata> {
  return results<NewsletterMetadata>(http.get('/newsletter/info', { params }))
}

function deviceHeaders(deviceId: string) {
  return { 'X-Device-Id': encodeURIComponent(deviceId) }
}

export async function listNewsletters(
  offset: number,
  deviceId: string,
): Promise<ListPage<NewsletterMetadata>> {
  const response = await results<{ data: NewsletterMetadata[] | null; pagination?: Pagination }>(
    http.get('/user/my/newsletters', {
      params: { limit: 25, offset },
      headers: deviceHeaders(deviceId),
    }),
  )
  return listPage(response.data, response.pagination)
}

export function searchNewsletterDirectory(
  params: DirectoryParams,
  deviceId: string,
): Promise<DirectoryResponse> {
  return results<DirectoryResponse>(
    http.get('/newsletter/directory', { params, headers: deviceHeaders(deviceId) }),
  )
}

export function getNewsletterMessages(
  params: NewsletterMessagesParams,
  deviceId: string,
): Promise<NewsletterMessagesResponse> {
  return results<NewsletterMessagesResponse>(
    http.get('/newsletter/messages', { params, headers: deviceHeaders(deviceId) }),
  )
}

export function getNewsletterMessageUpdates(
  params: NewsletterMessageUpdatesParams,
  deviceId: string,
): Promise<NewsletterMessagesResponse> {
  return results<NewsletterMessagesResponse>(
    http.get('/newsletter/message-updates', { params, headers: deviceHeaders(deviceId) }),
  )
}

export function downloadNewsletterMedia(
  newsletter_id: string,
  serverId: number,
): Promise<NewsletterMedia> {
  return results<NewsletterMedia>(
    http.get(`/newsletter/messages/${serverId}/download`, { params: { newsletter_id } }),
  )
}

export async function listLiveUpdates(
  offset: number,
  deviceId: string,
): Promise<ListPage<LiveUpdatesSubscription>> {
  const response = await results<{
    data: LiveUpdatesSubscription[] | null
    pagination?: Pagination
  }>(
    http.get('/newsletter/live-updates', {
      params: { limit: 25, offset },
      headers: deviceHeaders(deviceId),
    }),
  )
  return listPage(response.data, response.pagination)
}

export function subscribeLiveUpdates(newsletter_id: string): Promise<LiveUpdatesSubscription> {
  return results<LiveUpdatesSubscription>(http.post('/newsletter/live-updates', { newsletter_id }))
}

export async function unsubscribeLiveUpdates(newsletter_id: string): Promise<void> {
  await http.delete('/newsletter/live-updates', { params: { newsletter_id } })
}
