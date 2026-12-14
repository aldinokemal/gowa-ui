import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi } from 'vitest'
import { scopedQueryKey } from '@/lib/private-query'

import BlastPage from '@/pages/blast'
import { Compose } from './compose'
import { CreateBlast } from './create'
import { MessagePreviews } from './preview'
import {
  isActive,
  pollInterval,
  canStart,
  attemptFor,
  insertVariable,
  patchDraft,
  type Review,
} from './draft'
import type { BlastDraft, BlastPreview } from '@/api/blast'

vi.mock('@/hooks/use-device-guard', () => ({ useSelectedDevice: () => 'sample' }))
vi.mock('@/hooks/use-devices', () => ({
  useDevices: () => ({
    rows: [{ id: 'sample', created_at: '2026-01-01T00:00:00Z', jid: '12025550101@s.whatsapp.net' }],
  }),
}))

vi.mock('@/stores/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/connection')>()),
  useConnection: (select: (state: object) => unknown) =>
    select({ connectionId: 'example', status: 'connected' }),
}))

const draft: BlastDraft = {
  name: 'Event',
  template: 'Hi {{name}}',
  message_type: 'text',
  interval_seconds: 2,
  timezone: 'UTC',
}
const preview: BlastPreview = {
  sender_ref: 'sender-a',
  variables: ['phone', 'name'],
  total: 1,
  valid: 1,
  invalid: 0,
  estimated_duration_seconds: 0,
  previews: [{ phone: '12025550101', message: 'Hi *Sam* 👋\n<script>alert(1)</script>' }],
  errors: [],
}

describe('Blast', () => {
  it('gates the direct route for older servers', () => {
    const client = new QueryClient()

    const render = (enabled?: boolean) => {
      client.setQueryData(scopedQueryKey(['app-info'], 'example'), { blast_sends: enabled })
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <BlastPage />
        </QueryClientProvider>,
      )
    }
    expect(render()).not.toContain('Create Blast')
    expect(render(true)).toContain('Create Blast')
    client.clear()
  })
  it('starts with a CSV-only upload and a downloadable UTF-8 template', () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <CreateBlast
          scope={{ connectionId: 'example', device: 'sample', createdAt: '2026-01-01T00:00:00Z' }}
          close={() => {}}
          created={() => {}}
        />
      </QueryClientProvider>,
    )
    expect(html).toContain('accept=".csv"')
    expect(html).toContain('download="blast-template.csv"')
    expect(html).toContain('phone%2Cname')
    expect(html).not.toContain('<textarea')
  })
  it('offers only one-time scheduling and includes the phone variable and caption', () => {
    const html = renderToStaticMarkup(
      <Compose
        draft={{
          ...draft,
          message_type: 'image',
          scheduled_at: '2030-01-01T02:00:00.000Z',
          timezone: 'America/New_York',
        }}
        patch={() => {}}
        variables={preview.variables}
      />,
    )
    expect(html).toContain('{{phone}}')
    expect(html).toContain('Caption (optional)')
    expect(html).toContain('value="21:00"')
    expect(html).toContain('America/New_York')
    expect(html).not.toContain('Recurrence')
  })
  it('replaces only the selection and leaves the cursor immediately after the inserted tag', () => {
    expect(insertVariable('👋 world!', 3, 8, 'phone')).toEqual({
      value: '👋 {{phone}}!',
      cursor: 12,
    })
  })
  it('requires consent, a fully valid preview of the same draft and a future time', () => {
    const review: Review = { draft, preview }
    expect(canStart(draft, review, true)).toBe(true)
    expect(canStart(draft, review, false)).toBe(false)
    for (const sender_ref of [undefined, '', '   ']) {
      expect(canStart(draft, { draft, preview: { ...preview, sender_ref } }, true)).toBe(false)
    }
    expect(canStart({ ...draft, interval_seconds: 3 }, review, true)).toBe(false)
    expect(canStart(draft, { draft, preview: { ...preview, previews: [] } }, true)).toBe(false)
    expect(canStart(draft, { draft, preview: { ...preview, total: 2, invalid: 1 } }, true)).toBe(
      false,
    )
    const expired = { ...draft, scheduled_at: '2001-01-01T00:00:00Z' }
    expect(canStart(expired, { draft: expired, preview }, true)).toBe(false)
  })
  it('keeps the retry key on unchanged input but invalidates it for a replacement file', () => {
    const upload = new File(['a'], 'guide.pdf')
    const scheduled: BlastDraft = {
      ...draft,
      message_type: 'file',
      scheduled_at: '2030-01-01T02:00:00.000Z',
      upload,
    }
    const attempt = attemptFor(scheduled)
    const sameZone = patchDraft(scheduled, {
      timezone: 'UTC',
      scheduled_at: scheduled.scheduled_at,
    })
    const sameTag = insertVariable(sameZone.template, 3, 11, 'name')
    const unchanged = patchDraft(sameZone, { template: sameTag.value })
    expect(attemptFor(unchanged, attempt)).toBe(attempt)
    const replacement = patchDraft(unchanged, { upload: new File(['b'], 'guide.pdf') })
    expect(attemptFor(replacement, attempt).key).not.toBe(attempt.key)
    expect(canStart(replacement, { draft: scheduled, preview }, true, attempt)).toBe(false)
  })
  it('replays only a submitted, unchanged draft after the scheduled time passes', () => {
    const scheduled = { ...draft, scheduled_at: '2030-01-01T00:00:00Z' }
    const review = { draft: scheduled, preview }
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2029-12-31T23:59:59Z'))
      expect(canStart(scheduled, review, true)).toBe(true)
      const sent = attemptFor(scheduled)
      vi.advanceTimersByTime(2000)
      expect(canStart(scheduled, review, true)).toBe(false)
      expect(canStart(scheduled, review, true, sent)).toBe(true)
      expect(attemptFor(scheduled, sent).key).toBe(sent.key)
      expect(canStart(scheduled, review, false, sent)).toBe(false)
      const changed = { ...scheduled, name: 'Different' }
      expect(canStart(changed, { draft: changed, preview }, true, sent)).toBe(false)
      expect(attemptFor(changed, sent).key).not.toBe(sent.key)
    } finally {
      vi.useRealTimers()
    }
  })
  it('refreshes even empty overview filters and paused recipient details', () => {
    expect(pollInterval([], undefined, 'running')).toBe(2000)
    expect(pollInterval([], undefined, 'completed')).toBe(10000)
    expect(pollInterval([{ status: 'paused', sending: 0 }], 'id', 'sent')).toBe(10000)
    expect(pollInterval([{ status: 'completed', sending: 0 }], 'id', 'all')).toBe(false)
    expect(pollInterval([{ status: 'cancelled', sending: 1 }], 'id', 'failed')).toBe(2000)
  })
  it('keeps polling after cancellation or pause until in-flight sends finish', () => {
    for (const status of ['paused', 'cancelled', 'completed'] as const) {
      expect(isActive({ status, sending: 0 })).toBe(false)
      expect(isActive({ status, sending: 1 })).toBe(true)
    }
    expect(isActive({ status: 'queued', sending: 0 })).toBe(true)
    expect(isActive({ status: 'running', sending: 0 })).toBe(true)
  })
  it('renders safe WhatsApp text, preserves line breaks and displays only three samples', () => {
    const samples = Array.from({ length: 4 }, (_, i) => ({
      ...preview.previews[0],
      phone: 'sample' + i,
    }))
    const html = renderToStaticMarkup(<MessagePreviews draft={draft} samples={samples} />)
    expect(html).toContain('<strong>Sam</strong> 👋\n&lt;script&gt;')
    expect(html).toContain('aria-label="Recipient previews"')
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(3)
    expect(html).toContain('Preview message for +sample2')
    expect(html).not.toContain('sample3')
  })
  it.each([
    ['image', 'Photo'],
    ['video', 'Video'],
    ['file', 'guide.pdf'],
  ] as const)('labels %s previews without a caption', (message_type, label) => {
    const html = renderToStaticMarkup(
      <MessagePreviews
        draft={{ ...draft, message_type, upload: new File(['private content'], 'guide.pdf') }}
        samples={[{ phone: '120255501019999', message: '' }]}
      />,
    )
    expect(html).toContain('aria-label="Preview message for +120255501019999"')
    expect(html).toContain('>+120255501019999</button>')
    expect(html).toContain(label)
    expect(html).not.toContain('private content')
  })
  it('shows the shared document without embedding its contents', () => {
    const upload = new File(['private content'], 'list.pdf')
    const html = renderToStaticMarkup(
      <MessagePreviews
        draft={{ ...draft, message_type: 'file', upload }}
        samples={preview.previews}
      />,
    )
    expect(html).toContain('list.pdf')
    expect(html).not.toContain('private content')
  })
})
