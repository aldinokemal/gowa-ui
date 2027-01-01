import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { toast } from 'sonner'
import { expect, it, vi } from 'vitest'
import { useActionMutation } from '@/hooks/use-action-mutation'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// A form can change while its request is pending.
it('words the success notice from what was sent', async () => {
  let send: ((status: boolean) => Promise<string>) | undefined
  function Probe() {
    send = useActionMutation((_status: boolean) => Promise.resolve('ok'), {
      successMessage: (_result, status) => (status ? 'Group status posted' : 'Message sent'),
    }).mutateAsync
    return null
  }
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>,
  )
  await send?.(true)
  expect(toast.success).toHaveBeenLastCalledWith('Group status posted')
  await send?.(false)
  expect(toast.success).toHaveBeenLastCalledWith('Message sent')
})
