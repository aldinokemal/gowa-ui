import type { InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  answerVoiceCall,
  callStatus,
  controlCallMedia,
  getCallRecording,
  startVoiceCall,
} from '@/api/call'
import { http } from '@/lib/http'

describe('voice media controls', () => {
  const original = http.defaults.adapter
  let request: InternalAxiosRequestConfig
  beforeEach(() => {
    http.defaults.adapter = async (config) => {
      request = config
      return {
        data: { code: 'SUCCESS', results: {} },
        headers: {},
        status: 200,
        statusText: 'OK',
        config,
      }
    }
  })
  afterEach(() => {
    http.defaults.adapter = original
  })
  it('only requests media control on compatible servers', async () => {
    await startVoiceCall('desk', '15550000001')
    expect(JSON.parse(request.data)).toEqual({ target: '15550000001', browser_audio: true })
    await startVoiceCall('desk', '15550000001', true)
    expect(JSON.parse(request.data).media_control).toBe(true)
    await answerVoiceCall('desk', 'call1', true)
    expect(JSON.parse(request.data)).toEqual({
      call_id: 'call1',
      browser_audio: true,
      media_control: true,
    })
  })
  it('requests video explicitly together with browser audio for start and answer', async () => {
    await startVoiceCall('desk/1', '15550000001', false, true)
    expect(request.url).toBe('/call/start')
    expect(request.headers['X-Device-Id']).toBe('desk%2F1')
    expect(JSON.parse(request.data)).toEqual({
      target: '15550000001',
      browser_audio: true,
      video: true,
    })
    await answerVoiceCall('desk/1', 'call1', true, true)
    expect(request.url).toBe('/call/answer')
    expect(JSON.parse(request.data)).toEqual({
      call_id: 'call1',
      browser_audio: true,
      media_control: true,
      video: true,
    })
  })
  it('keeps the video flag and frame count without caching any grant', () => {
    const status = {
      state: 'active' as const,
      call_id: 'call1',
      video: true,
      received_video_frames: 3,
    }
    expect(callStatus({ ...status, audio_token: 'a', media_token: 'm', video_token: 'v' })).toEqual(
      status,
    )
  })
  it('keeps the media token in headers for uploads, recording controls and downloads', async () => {
    const check = () => {
      expect(request.headers['X-Device-Id']).toBe('a%2Fb')
      expect(request.headers['X-Call-Token']).toBe('fixture-key')
      expect(request.url).not.toContain('fixture-key')
      expect(JSON.stringify(request.params ?? {})).not.toContain('fixture-key')
    }
    const file = new File(['test'], 'hello.wav', { type: 'audio/wav' })
    await controlCallMedia('a/b', 'call1', 'fixture-key', 'play', file)
    check()
    expect(request.data.get('audio').name).toBe('hello.wav')
    expect(request.data.has('consent')).toBe(false)
    await controlCallMedia('a/b', 'call1', 'fixture-key', 'start_recording')
    check()
    expect(request.data.get('consent')).toBe('true')
    expect(request.data.get('call_id')).toBe('call1')
    await getCallRecording('a/b', 'call1', 'fixture-key')
    check()
    expect(request.params).toEqual({ call_id: 'call1' })
    expect(request.responseType).toBe('blob')
  })
})
