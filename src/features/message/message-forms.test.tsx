import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { reactRequest } from '@/api/message'
import { DeleteForm, ReactForm } from './message-forms'

vi.mock('@/stores/recipient', () => ({ useRecipientJid: () => '123@newsletter' }))
vi.mock('@/lib/url', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/url')>()),
  sameOriginBaseUrl: () => 'https://example.com',
}))

it('requires an explicit choice to remove a reaction when the emoji is empty', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ReactForm messageId="post" />
    </QueryClientProvider>,
  )
  expect(html).toContain('Remove my reaction')
  expect(html).toMatch(/<button[^>]*disabled[^>]*>Send reaction<\/button>/)
  expect(reactRequest('post', { phone: '123@newsletter', emoji: '' })).toEqual({
    method: 'POST',
    path: '/message/post/reaction',
    json: { phone: '123@newsletter', emoji: '' },
  })
})

it('does not promise to remove the message for the recipient', () => {
  const form = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteForm messageId="ABC" />
    </QueryClientProvider>,
  )
  expect(form).toContain('Delete for me')
  expect(form).not.toContain('everyone')
})
