import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { DeleteForm } from '@/features/message/message-forms'

it('does not promise to remove the message for the recipient', () => {
  vi.stubGlobal('window', { location: { origin: 'http://localhost', pathname: '/' } })
  const form = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteForm messageId="ABC" />
    </QueryClientProvider>,
  )
  expect(form).toContain('Delete for me')
  expect(form).not.toContain('everyone')
})
