import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { MessageInfo } from '@/api/chat'
import { formFields } from '@/api/request'
import { imageRequest, textRequest, videoRequest } from '@/api/send'
import { MessageBubble } from '@/features/chat/message-view'
import { SendAudioForm } from '@/features/send/audio-form'
import { SendImageForm } from '@/features/send/image-form'
import { SendTextForm } from '@/features/send/text-form'
import { sameDraft } from '@/features/send/same-draft'
import { useStatusPost } from '@/features/send/use-status-post'
import { SendVideoForm } from '@/features/send/video-form'
import { composeJid } from '@/lib/jid'
import type { Recipient } from '@/stores/recipient'

const GROUP = '120363000000001158@g.us'
const recipient: Recipient = { phone: GROUP, type: 'group' }
vi.mock('@/stores/recipient', () => ({
  useRecipientJid: () => composeJid(recipient.phone, recipient.type),
  useRecipientStore: (select: (state: { recipient: Recipient }) => unknown) =>
    select({ recipient }),
}))

beforeAll(() => {
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost', pathname: '/' },
  })
})

function render(node: React.ReactNode, info?: object) {
  const client = new QueryClient()
  if (info) client.setQueryData(['app-info', null], info)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}

const label = 'Post as group status'
const forms = [SendTextForm, SendImageForm, SendVideoForm]

describe('group status', () => {
  it('is offered for a group on a server that supports it', () => {
    for (const Form of forms) {
      Object.assign(recipient, { phone: GROUP, type: 'group' })
      expect(render(<Form />, { group_status: true })).toContain(label)
      expect(render(<Form />, { group_status: false })).not.toContain(label)
      expect(render(<Form />)).not.toContain(label)

      // A pasted JID decides, whatever the recipient type says.
      Object.assign(recipient, { phone: GROUP, type: 'user' })
      expect(render(<Form />, { group_status: true })).toContain(label)
      Object.assign(recipient, { phone: '628123', type: 'user' })
      expect(render(<Form />, { group_status: true })).not.toContain(label)
      Object.assign(recipient, { phone: '', type: 'status' })
      expect(render(<Form />, { group_status: true })).not.toContain(label)
    }
    Object.assign(recipient, { phone: GROUP, type: 'group' })
    expect(render(<SendAudioForm />, { group_status: true })).not.toContain(label)
  })

  it('sends the flag with text, images and videos', () => {
    const payload = { phone: GROUP, as_group_status: true }
    expect(textRequest({ ...payload, message: 'hi' }).json).toMatchObject({ as_group_status: true })
    for (const request of [imageRequest(payload), videoRequest(payload)]) {
      expect(Object.fromEntries(formFields(request.form ?? {}))).toMatchObject({
        as_group_status: true,
      })
    }
    // The server refuses this pair. Without the flag it would post the note in the chat.
    const note = videoRequest({ ...payload, as_note: true }).form ?? {}
    expect(Object.fromEntries(formFields(note))).toMatchObject({
      as_group_status: true,
      as_note: true,
    })
    expect(textRequest({ phone: GROUP, message: 'hi' }).json).not.toHaveProperty('as_group_status')
  })

  it('leaves a draft alone when an older send finishes', () => {
    const file = new File(['a'], 'a.png')
    const sent = { phone: GROUP, file, caption: 'hi' }
    expect(sameDraft(sent, { ...sent })).toBe(true)
    expect(sameDraft(sent, { ...sent, file: new File(['a'], 'a.png') })).toBe(false)
    expect(sameDraft(sent, { ...sent, phone: '628123' })).toBe(false)
  })

  it('asks about resharing again when the audience changes', () => {
    Object.assign(recipient, { phone: GROUP, type: 'group' })
    const steps = [
      (post: ReturnType<typeof useStatusPost>) => {
        post.setAsGroupStatus(true)
        post.setAllowReshare(true)
      },
      () => Object.assign(recipient, { phone: '120363000000002222@g.us' }),
      () => undefined, // the reset settles before anyone can click again
      (post: ReturnType<typeof useStatusPost>) => post.setAllowReshare(true),
      () => Object.assign(recipient, { phone: '', type: 'status' }),
    ]
    const seen: [statusPost: boolean, allowReshare: boolean][] = []
    // An update during render runs Probe again, so each step acts on the state before it.
    function Probe() {
      const post = useStatusPost()
      const [step, setStep] = useState(0)
      seen.push([post.statusPost, post.allowReshare])
      const act = steps.at(step)
      if (act) {
        act(post)
        setStep(step + 1)
      }
      return null
    }
    render(<Probe />, { group_status: true })
    // Another group keeps the status switch on, the own Status does not need it.
    const settled = seen.filter((state, i) => String(state) !== String(seen[i - 1]))
    expect(settled).toEqual([
      [false, false],
      [true, true],
      [true, false],
      [true, true],
      [true, false],
    ])
  })

  it('is labelled in a conversation', () => {
    const message = (context_metadata?: string) =>
      ({
        id: '1',
        chat_jid: GROUP,
        sender_jid: '628123@s.whatsapp.net',
        content: 'highlight',
        timestamp: '2027-01-01T10:00:00Z',
        is_from_me: false,
        media_type: '',
        context_metadata,
      }) as MessageInfo
    const bubble = (metadata?: string) =>
      render(<MessageBubble message={message(metadata)} deviceId="a" />)
    expect(bubble('{"is_group_status":true}')).toContain('Group status')
    for (const metadata of [undefined, 'broken', 'null', '{"replied_to_id":"2"}']) {
      expect(bubble(metadata)).not.toContain('Group status')
    }
  })
})
