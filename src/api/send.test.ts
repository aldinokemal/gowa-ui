import { describe, expect, it } from 'vitest'
import { forwardRequest, pollVoteRequest } from '@/api/message'
import { formFields, type ApiRequest } from '@/api/request'
import { imageRequest, linkRequest, textRequest, videoRequest, type MediaQuality } from '@/api/send'

type QualityInput = {
  quality?: MediaQuality
  compress?: boolean
}

const builders: [string, (input: QualityInput) => ApiRequest][] = [
  ['image', (input) => imageRequest({ phone: '628123@s.whatsapp.net', ...input })],
  ['video', (input) => videoRequest({ phone: '628123@s.whatsapp.net', ...input })],
]

const qualityCases: { quality: MediaQuality; expected: Record<string, boolean> }[] = [
  { quality: 'standard', expected: { compress: true, hd: false } },
  { quality: 'hd', expected: { compress: true, hd: true } },
  { quality: 'original', expected: { compress: false, hd: false } },
]

function mediaFields(request: ApiRequest) {
  return Object.fromEntries(
    formFields(request.form ?? {}).filter(([key]) => key === 'compress' || key === 'hd'),
  )
}

describe.each(builders)('%sRequest', (_name, buildRequest) => {
  it.each(qualityCases)(
    'maps $quality quality to exact backend fields',
    ({ quality, expected }) => {
      expect(mediaFields(buildRequest({ quality }))).toEqual(expected)
    },
  )

  it.each([true, false])('preserves legacy compress=$compress callers', (compress) => {
    expect(mediaFields(buildRequest({ compress }))).toEqual({ compress })
  })
})

describe('video notes', () => {
  const video = {
    phone: '123@g.us',
    caption: 'Preview',
    view_once: true,
    gif_playback: true,
    fileUrl: 'https://example.com/demo.mp4',
  }

  it('omits the note flag for regular videos', () => {
    expect(Object.fromEntries(formFields(videoRequest(video).form ?? {}))).toEqual({
      phone: video.phone,
      video_url: video.fileUrl,
      caption: video.caption,
      view_once: true,
      gif_playback: true,
    })
  })

  it('keeps the source, quality and schedule but drops hidden video options', () => {
    const request = videoRequest({
      ...video,
      as_note: true,
      quality: 'hd',
      scheduled_at: '2030-01-01T09:00:00Z',
      timezone: 'UTC',
    })
    expect(request.path).toBe('/send/video')
    expect(Object.fromEntries(formFields(request.form ?? {}))).toEqual({
      phone: video.phone,
      video_url: video.fileUrl,
      as_note: true,
      compress: true,
      hd: true,
      scheduled_at: '2030-01-01T09:00:00Z',
      timezone: 'UTC',
    })
  })
})

describe('schedule fields', () => {
  const schedule = {
    scheduled_at: '2026-09-22T03:00:00.000Z',
    timezone: 'Asia/Jakarta',
    recurrence: 'weekly' as const,
    weekdays: [1, 3],
    end_at: '2026-10-01T03:00:00.000Z',
    occurrence_limit: 4,
  }
  // What an untouched draft carries: a timezone and recurrence, but no send time.
  const unscheduled = { timezone: 'Asia/Jakarta', recurrence: 'once' as const }
  const scheduleKeys = [...Object.keys(schedule), 'day_of_month']

  it('includes scheduling metadata in JSON requests', () => {
    expect(textRequest({ phone: '628', message: 'hello', ...schedule }).json).toMatchObject(
      schedule,
    )
  })

  it('includes scheduling metadata in multipart requests', () => {
    const entries = formFields(imageRequest({ phone: '628', ...schedule }).form ?? {})
    const { weekdays, ...scalars } = schedule
    expect(Object.fromEntries(entries)).toMatchObject(scalars)
    // Weekdays go out as one repeated field per day.
    expect(entries.filter(([key]) => key === 'weekdays').map(([, value]) => value)).toEqual(
      weekdays,
    )
  })

  it('includes scheduling metadata in forward requests', () => {
    expect(forwardRequest('msg', { phone: '628', ...schedule }).json).toMatchObject(schedule)
  })

  it('leaves scheduling metadata out of unscheduled requests', () => {
    const requests = [
      textRequest({ phone: '628', message: 'hello', ...unscheduled }).json,
      Object.fromEntries(formFields(imageRequest({ phone: '628', ...unscheduled }).form ?? {})),
      forwardRequest('msg', { phone: '628', ...unscheduled }).json,
    ]
    for (const body of requests) {
      expect(Object.keys(body ?? {}).filter((key) => scheduleKeys.includes(key))).toEqual([])
    }
  })
})

describe('allow_reshare', () => {
  it('sends allow_reshare on text, image, and video requests', () => {
    const phone = 'status@broadcast'
    expect(textRequest({ phone, message: 'hi', allow_reshare: true }).json).toMatchObject({
      allow_reshare: true,
    })
    for (const request of [
      imageRequest({ phone, allow_reshare: true }),
      videoRequest({ phone, allow_reshare: true }),
    ]) {
      expect(Object.fromEntries(formFields(request.form ?? {}))).toMatchObject({
        allow_reshare: true,
      })
    }
  })
})

it('preserves status style, custom preview fields and an explicit vote withdrawal', () => {
  const status = {
    phone: 'status@broadcast',
    message: 'Hello',
    background_color: '#000000',
    text_color: '#ffffff',
    font: 'system',
  }
  expect(textRequest(status).json).toEqual(status)
  const link = {
    phone: '123',
    caption: 'See',
    link: 'https://example.com',
    preview_title: 'Offer',
    preview_thumbnail_url: 'https://example.com/image.png',
  }
  expect(linkRequest(link).json).toEqual(link)
  expect(pollVoteRequest('a/b', { phone: '123', options: [] })).toEqual({
    method: 'POST',
    path: '/message/a%2Fb/poll-vote',
    json: { phone: '123', options: [] },
  })
})
