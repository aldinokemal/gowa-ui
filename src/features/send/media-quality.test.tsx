import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SendImageForm } from '@/features/send/image-form'
import { SendVideoForm } from '@/features/send/video-form'
import { composeJid } from '@/lib/jid'
import type { Recipient } from '@/stores/recipient'

const recipient: Recipient = { phone: '', type: 'user' }
vi.mock('@/stores/recipient', () => ({
  useRecipientJid: () => composeJid(recipient.phone, recipient.type),
  useRecipientStore: (select: (state: { recipient: Recipient }) => unknown) =>
    select({ recipient }),
}))

afterEach(() => {
  recipient.type = 'user'
  recipient.phone = ''
})

beforeAll(() => {
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost', pathname: '/' },
  })
})

function renderForm(form: React.ReactNode, videoNote?: boolean) {
  const client = new QueryClient()
  if (videoNote !== undefined) client.setQueryData(['app-info', null], { video_note: videoNote })
  return renderToStaticMarkup(<QueryClientProvider client={client}>{form}</QueryClientProvider>)
}

describe('media quality controls', () => {
  it('labels and describes image quality for assistive technology', () => {
    const html = renderForm(<SendImageForm />)
    const labelTarget = html.match(/for="([^"]+)"[^>]*>Media quality<\/label>/)?.[1]
    const descriptionTarget = html.match(/aria-describedby="([^"]+)"/)?.[1]

    expect(labelTarget).toBeTruthy()
    expect(html).toContain(`id="${labelTarget}"`)
    expect(descriptionTarget).toBeTruthy()
    expect(html).toContain(`id="${descriptionTarget}"`)
  })

  it('offers media quality when sending a video', () => {
    expect(renderForm(<SendVideoForm />)).toContain('Media quality')
  })

  it('offers video notes only when the server advertises support', () => {
    expect(renderForm(<SendVideoForm />)).not.toContain('Video note')
    expect(renderForm(<SendVideoForm />, false)).not.toContain('Video note')
    expect(renderForm(<SendVideoForm />, true)).toContain('Video note')
  })

  it('checks the effective recipient before offering video notes', () => {
    recipient.type = 'newsletter'
    recipient.phone = '123@g.us'
    expect(renderForm(<SendVideoForm />, true)).toContain('Video note')
    recipient.type = 'user'
    recipient.phone = '123@newsletter'
    expect(renderForm(<SendVideoForm />, true)).not.toContain('Video note')
    recipient.phone = 'status@broadcast'
    expect(renderForm(<SendVideoForm />, true)).not.toContain('Video note')
  })
})
