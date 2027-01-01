import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { MessageInfo } from '@/api/chat'
import { formFields } from '@/api/request'
import { imageRequest, textRequest, videoRequest } from '@/api/send'
import { MessageBubble } from '@/features/chat/message-view'
import { SendAudioForm } from '@/features/send/audio-form'
import { SendImageForm } from '@/features/send/image-form'
import { SendTextForm } from '@/features/send/text-form'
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

  it('sends the flag with text, images and videos, and never with a video note', () => {
    const payload = { phone: GROUP, as_group_status: true }
    expect(textRequest({ ...payload, message: 'hi' }).json).toMatchObject({ as_group_status: true })
    for (const request of [imageRequest(payload), videoRequest(payload)]) {
      expect(Object.fromEntries(formFields(request.form ?? {}))).toMatchObject({
        as_group_status: true,
      })
    }
    expect(
      Object.fromEntries(formFields(videoRequest({ ...payload, as_note: true }).form ?? {})),
    ).not.toHaveProperty('as_group_status')
    expect(textRequest({ phone: GROUP, message: 'hi' }).json).not.toHaveProperty('as_group_status')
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
