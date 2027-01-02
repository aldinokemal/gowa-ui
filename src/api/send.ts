import { clean, exec, type ApiRequest } from '@/api/request'

export interface SendResult {
  message_id?: string
  status: string
  schedule_id?: string
  scheduled_at?: string
  next_run_at?: string
}

export type ScheduleFields = {
  scheduled_at?: string
  timezone?: string
  recurrence?: 'once' | 'daily' | 'weekly' | 'monthly'
  weekdays?: number[]
  day_of_month?: number
  end_at?: string
  occurrence_limit?: number
}

const SCHEDULE_KEYS = [
  'scheduled_at',
  'timezone',
  'recurrence',
  'weekdays',
  'day_of_month',
  'end_at',
  'occurrence_limit',
] as const

/**
 * `fields` minus the schedule keys, which come back from `source` only for a
 * scheduled send — the draft always carries a timezone and recurrence, and an
 * immediate send must not.
 */
export function withSchedule<T extends object>(fields: T, source: ScheduleFields = fields) {
  const result = { ...fields } as Record<string, unknown>
  for (const key of SCHEDULE_KEYS) {
    delete result[key]
    if (source.scheduled_at) result[key] = source[key]
  }
  return result as Omit<T, keyof ScheduleFields> & ScheduleFields
}

export interface TextPayload extends ScheduleFields {
  background_color?: string
  text_color?: string
  font?: string
  phone: string
  message: string
  reply_message_id?: string
  is_forwarded?: boolean
  duration?: number
  /** Status posts only: let viewers reshare the status */
  allow_reshare?: boolean
  /** Group recipient only: post as a 24-hour status of that group */
  as_group_status?: boolean
}

export function textRequest(payload: TextPayload): ApiRequest {
  return { method: 'POST', path: '/send/message', json: clean(withSchedule(payload)) }
}

export function sendText(payload: TextPayload): Promise<SendResult> {
  return exec(textRequest(payload))
}

export interface MediaPayload extends ScheduleFields {
  phone: string
  caption?: string
  file?: File
  fileUrl?: string
  reply_message_id?: string
  is_forwarded?: boolean
  duration?: number
}

export type MediaQuality = 'standard' | 'hd' | 'original'

function mediaQualityFields(quality?: MediaQuality, compress?: boolean) {
  return quality
    ? { compress: quality !== 'original', hd: quality === 'hd' }
    : { compress, hd: undefined }
}

export type ImagePayload = MediaPayload & {
  view_once?: boolean
  allow_reshare?: boolean
  as_group_status?: boolean
  compress?: boolean
  quality?: MediaQuality
}

export function imageRequest(p: ImagePayload): ApiRequest {
  return {
    method: 'POST',
    path: '/send/image',
    form: withSchedule(
      {
        phone: p.phone,
        caption: p.caption,
        image: p.file,
        image_url: p.fileUrl,
        view_once: p.view_once,
        allow_reshare: p.allow_reshare,
        as_group_status: p.as_group_status,
        ...mediaQualityFields(p.quality, p.compress),
        is_forwarded: p.is_forwarded,
        reply_message_id: p.reply_message_id,
        duration: p.duration,
      },
      p,
    ),
  }
}

export function sendImage(p: ImagePayload): Promise<SendResult> {
  return exec(imageRequest(p))
}

export function fileRequest(p: MediaPayload): ApiRequest {
  return {
    method: 'POST',
    path: '/send/file',
    form: withSchedule(
      {
        phone: p.phone,
        caption: p.caption,
        file: p.file,
        file_url: p.fileUrl,
        reply_message_id: p.reply_message_id,
        is_forwarded: p.is_forwarded,
        duration: p.duration,
      },
      p,
    ),
  }
}

export function sendFile(p: MediaPayload): Promise<SendResult> {
  return exec(fileRequest(p))
}

export type VideoPayload = MediaPayload & {
  view_once?: boolean
  allow_reshare?: boolean
  as_group_status?: boolean
  compress?: boolean
  quality?: MediaQuality
  gif_playback?: boolean
  as_note?: boolean
}

export function videoRequest(p: VideoPayload): ApiRequest {
  return {
    method: 'POST',
    path: '/send/video',
    form: withSchedule(
      {
        phone: p.phone,
        video: p.file,
        video_url: p.fileUrl,
        // Sent even with a video note: the server refuses the pair instead of posting the note in the chat.
        as_group_status: p.as_group_status,
        ...(p.as_note
          ? { as_note: true }
          : {
              caption: p.caption,
              view_once: p.view_once,
              allow_reshare: p.allow_reshare,
              gif_playback: p.gif_playback,
            }),
        ...mediaQualityFields(p.quality, p.compress),
        is_forwarded: p.is_forwarded,
        reply_message_id: p.reply_message_id,
        duration: p.duration,
      },
      p,
    ),
  }
}

export function sendVideo(p: VideoPayload): Promise<SendResult> {
  return exec(videoRequest(p))
}

export function stickerRequest(p: MediaPayload): ApiRequest {
  return {
    method: 'POST',
    path: '/send/sticker',
    form: withSchedule(
      {
        phone: p.phone,
        sticker: p.file,
        sticker_url: p.fileUrl,
        reply_message_id: p.reply_message_id,
        is_forwarded: p.is_forwarded,
      },
      p,
    ),
  }
}

export function sendSticker(p: MediaPayload): Promise<SendResult> {
  return exec(stickerRequest(p))
}

export type AudioPayload = MediaPayload & { ptt?: boolean }

export function audioRequest(p: AudioPayload): ApiRequest {
  return {
    method: 'POST',
    path: '/send/audio',
    form: withSchedule(
      {
        phone: p.phone,
        audio: p.file,
        audio_url: p.fileUrl,
        ptt: p.ptt,
        reply_message_id: p.reply_message_id,
        is_forwarded: p.is_forwarded,
      },
      p,
    ),
  }
}

export function sendAudio(p: AudioPayload): Promise<SendResult> {
  return exec(audioRequest(p))
}

export interface ContactPayload extends ScheduleFields {
  phone: string
  contact_name: string
  contact_phone: string
}

export function contactRequest(payload: ContactPayload): ApiRequest {
  return { method: 'POST', path: '/send/contact', json: clean(withSchedule(payload)) }
}

export function sendContact(payload: ContactPayload): Promise<SendResult> {
  return exec(contactRequest(payload))
}

export interface LinkPayload extends ScheduleFields {
  preview_title?: string
  preview_description?: string
  preview_thumbnail_url?: string
  phone: string
  link: string
  caption: string
}

export function linkRequest(payload: LinkPayload): ApiRequest {
  return { method: 'POST', path: '/send/link', json: clean(withSchedule(payload)) }
}

export function sendLink(payload: LinkPayload): Promise<SendResult> {
  return exec(linkRequest(payload))
}

export interface LocationPayload extends ScheduleFields {
  phone: string
  latitude: string
  longitude: string
}

export function locationRequest(payload: LocationPayload): ApiRequest {
  return { method: 'POST', path: '/send/location', json: clean(withSchedule(payload)) }
}

export function sendLocation(payload: LocationPayload): Promise<SendResult> {
  return exec(locationRequest(payload))
}

export interface PollPayload extends ScheduleFields {
  phone: string
  question: string
  options: string[]
  max_answer: number
}

export function pollRequest(payload: PollPayload): ApiRequest {
  return { method: 'POST', path: '/send/poll', json: clean(withSchedule(payload)) }
}

export function sendPoll(payload: PollPayload): Promise<SendResult> {
  return exec(pollRequest(payload))
}

export type InteractiveButtonName =
  'quick_reply' | 'cta_url' | 'cta_copy' | 'cta_call' | 'single_select' | 'send_location'

export interface InteractiveButton {
  name: InteractiveButtonName
  params: Record<string, unknown>
}

export interface InteractiveCard {
  image_base64?: string
  title?: string
  body: string
  footer?: string
  buttons: InteractiveButton[]
}

/** Experimental native-flow message; the backend sends it immediately, never scheduled. */
export interface InteractivePayload {
  phone: string
  body: string
  footer?: string
  buttons?: InteractiveButton[]
  cards?: InteractiveCard[]
}

export function interactiveRequest(payload: InteractivePayload): ApiRequest {
  return { method: 'POST', path: '/send/interactive', json: clean(payload) }
}

export function sendInteractive(payload: InteractivePayload): Promise<SendResult> {
  return exec(interactiveRequest(payload))
}

export interface PresencePayload {
  type: string
}

export function presenceRequest(payload: PresencePayload): ApiRequest {
  return { method: 'POST', path: '/send/presence', json: clean(payload) }
}

export function sendPresence(payload: PresencePayload): Promise<SendResult> {
  return exec(presenceRequest(payload))
}

export interface ChatPresencePayload {
  phone: string
  action: string
}

export function chatPresenceRequest(payload: ChatPresencePayload): ApiRequest {
  return { method: 'POST', path: '/send/chat-presence', json: clean(payload) }
}

export function sendChatPresence(payload: ChatPresencePayload): Promise<SendResult> {
  return exec(chatPresenceRequest(payload))
}
