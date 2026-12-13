import { http, results } from '@/lib/http'

export function rejectCall({
  deviceId,
  ...payload
}: {
  caller_jid: string
  call_id: string
  deviceId?: string
}) {
  return results<{ status: string }>(
    http.post('/call/reject', payload, deviceId ? scope(deviceId) : undefined),
  )
}

export interface VoiceStatus {
  call_id?: string
  peer_jid?: string
  playing?: boolean
  recording?: boolean
  recording_ready?: boolean
  direction?: 'incoming' | 'outgoing'
  state: 'idle' | 'calling' | 'ringing' | 'connecting' | 'active' | 'ended'
}

type AudioGrant = VoiceStatus & { audio_token?: string; media_token?: string }

function scope(deviceId: string) {
  return { headers: { 'X-Device-Id': encodeURIComponent(deviceId) } }
}

export function voiceStatus(deviceId: string) {
  return results<VoiceStatus>(http.get('/call/status', scope(deviceId)))
}

export function startVoiceCall(deviceId: string, target: string, mediaControl = false) {
  return results<AudioGrant>(
    http.post(
      '/call/start',
      { target, browser_audio: true, media_control: mediaControl || undefined },
      scope(deviceId),
    ),
  )
}

export function answerVoiceCall(deviceId: string, callId: string, mediaControl = false) {
  return results<AudioGrant>(
    http.post(
      '/call/answer',
      { call_id: callId, browser_audio: true, media_control: mediaControl || undefined },
      scope(deviceId),
    ),
  )
}

export function hangupVoiceCall(deviceId: string, callId: string) {
  return results<VoiceStatus>(http.post('/call/hangup', { call_id: callId }, scope(deviceId)))
}

export type MediaAction =
  'play' | 'stop_playback' | 'start_recording' | 'stop_recording' | 'discard_recording'

function mediaHeaders(deviceId: string, token: string) {
  return { ...scope(deviceId).headers, 'X-Call-Token': token }
}

export function controlCallMedia(
  deviceId: string,
  callId: string,
  token: string,
  action: MediaAction,
  file?: File,
) {
  const form = new FormData()
  form.set('call_id', callId)
  form.set('action', action)
  if (file) form.set('audio', file)
  if (action === 'start_recording') form.set('consent', 'true')
  return results<VoiceStatus>(
    http.post('/call/media', form, { headers: mediaHeaders(deviceId, token) }),
  )
}

export async function getCallRecording(deviceId: string, callId: string, token: string) {
  const response = await http.get<Blob>('/call/recording', {
    params: { call_id: callId },
    headers: mediaHeaders(deviceId, token),
    responseType: 'blob',
  })
  return response.data
}
