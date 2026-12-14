import type { Pagination } from '@/api/types'
import { assertActiveConnection, requireDeviceId } from '@/lib/connection-guard'
import { http, results } from '@/lib/http'
import { listPage } from '@/lib/list-page'

export const blastStatuses = ['queued', 'running', 'paused', 'completed', 'cancelled'] as const
export const recipientStatuses = [
  'pending',
  'sending',
  'sent',
  'failed',
  'unknown',
  'cancelled',
] as const
export const messageTypes = ['text', 'image', 'video', 'file'] as const
export type BlastAction = 'pause' | 'resume' | 'cancel'
export interface BlastScope {
  connectionId: string
  device: string
  createdAt: string
  account?: string
  senderRef?: string
}

export interface BlastDraft {
  name: string
  message_type: (typeof messageTypes)[number]
  template: string
  interval_seconds: number
  timezone: string
  scheduled_at?: string
  upload?: File
}
export interface BlastPreview {
  sender_ref?: string
  total: number
  valid: number
  invalid: number
  estimated_duration_seconds: number
  variables: string[]
  previews: { phone: string; message: string }[]
  errors: { row: number; message: string }[]
}

export interface Blast extends Record<(typeof recipientStatuses)[number], number> {
  id: string
  name: string
  message_type: BlastDraft['message_type']
  interval_seconds: number
  scheduled_at: string
  created_at: string
  updated_at: string
  status: (typeof blastStatuses)[number]
  total: number
  last_error?: string
}

export interface Recipient {
  row: number
  phone: string
  message: string
  status: (typeof recipientStatuses)[number]
  message_id?: string
  last_error?: string
  sent_at?: string
}

const path = '/send/blasts'
const itemPath = (id: string) => path + '/' + encodeURIComponent(id)
function headers(scope: BlastScope) {
  assertActiveConnection(scope.connectionId)
  return { 'X-Device-Id': encodeURIComponent(requireDeviceId(scope.device)) }
}

function multipart(csv: File, draft?: BlastDraft) {
  const form = new FormData()
  form.append('recipients_csv', csv)
  if (!draft) return form
  form.append('name', draft.name)
  form.append('message_type', draft.message_type)
  form.append('template', draft.template)
  form.append('interval_seconds', String(draft.interval_seconds))
  if (draft.scheduled_at) {
    form.append('scheduled_at', draft.scheduled_at)
    form.append('timezone', draft.timezone)
  }
  if (draft.message_type !== 'text' && draft.upload) form.append(draft.message_type, draft.upload)
  return form
}

export class BlastSenderError extends Error {}

function expectedSender(scope: BlastScope) {
  if (!scope.account?.trim() || !scope.senderRef?.trim()) {
    throw new BlastSenderError(
      'Pair the sending account and preview again. If already paired, update GOWA.',
    )
  }
  return scope.senderRef
}

function checkSender(expected: string, actual?: string) {
  if (actual !== expected) {
    throw new BlastSenderError(
      'Could not verify the sending account. Check the device and preview again.',
    )
  }
}

export async function previewBlast(scope: BlastScope, csv: File, draft?: BlastDraft) {
  // A missed login event can leave this alias pointing at a different account.
  const expected = draft && expectedSender(scope)
  const preview = await results<BlastPreview>(
    http.post(path + '/preview', multipart(csv, draft), { headers: headers(scope) }),
  )
  if (expected) checkSender(expected, preview?.sender_ref)
  return preview
}
export async function createBlast(
  scope: BlastScope,
  csv: File,
  draft: BlastDraft,
  key: string,
  senderRef: string,
) {
  checkSender(expectedSender(scope), senderRef)
  const form = multipart(csv, draft)
  form.append('sender_ref', senderRef)
  return results<Blast>(
    http.post(path, form, {
      headers: { ...headers(scope), 'Idempotency-Key': key },
    }),
  )
}
export async function blastAction(scope: BlastScope, id: string, action: BlastAction) {
  return results<Blast>(
    http.post(itemPath(id) + '/' + action, undefined, { headers: headers(scope) }),
  )
}
export async function getBlast(scope: BlastScope, id: string) {
  return results<Blast>(http.get(itemPath(id), { headers: headers(scope) }))
}

export const PAGE_SIZE = 25
async function page<T>(scope: BlastScope, url: string, status: string, offset: number) {
  const result = await results<{ data: T[]; pagination: Pagination }>(
    http.get(url, {
      headers: headers(scope),
      params: { status: status === 'all' ? undefined : status, limit: PAGE_SIZE, offset },
    }),
  )
  return listPage(result.data, result.pagination)
}
export function listBlasts(scope: BlastScope, status: string, offset: number) {
  return page<Blast>(scope, path, status, offset)
}
export function listRecipients(scope: BlastScope, id: string, status: string, offset: number) {
  return page<Recipient>(scope, itemPath(id) + '/recipients', status, offset)
}
