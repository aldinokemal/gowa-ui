import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { PermissionForm } from '@/features/devices/api-key-dialog'
import { DeviceCard } from '@/features/devices/device-card'
import { LockedDeviceRoute } from '@/hooks/use-device-guard'
import { scopedQueryKey } from '@/lib/private-query'
import type { RegistryDevice } from '@/api/types'

vi.mock('@/stores/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/connection')>()),
  useConnection: (select: (state: object) => unknown) =>
    select({ connectionId: 'example', status: 'connected' }),
}))
vi.mock('@/stores/device', () => ({
  useDeviceStore: (select: (state: object) => unknown) =>
    select({ selectedDeviceId: 'sales', selectDevice: () => {} }),
}))

const device: RegistryDevice = {
  id: 'sales',
  state: 'disconnected',
  created_at: '2026-01-01T00:00:00Z',
}
const locked = { ...device, api_key_scopes: ['whatsapp:read'] }

function renderPage(row?: RegistryDevice, total = 1) {
  const client = new QueryClient()
  if (row)
    client.setQueryData(scopedQueryKey(['devices'], 'example'), {
      pages: [{ data: [row], pagination: { limit: 1, offset: 0, total } }],
      pageParams: [0],
    })
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/chats']}>
        <Routes>
          <Route element={<LockedDeviceRoute />}>
            <Route path="/chats" element={<p>Stored chats</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function renderCard(row: RegistryDevice) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <DeviceCard device={row} onLoginQr={() => {}} onLoginCode={() => {}} />
    </QueryClientProvider>,
  )
}

describe('devices with an API key', () => {
  it('explains the lock instead of opening a page the server refuses', () => {
    expect(renderPage(device)).toContain('Stored chats')
    const page = renderPage(locked)
    expect(page).not.toContain('Stored chats')
    expect(page).toContain('sales is protected by an API key')
    // Only the selected device decides.
    expect(renderPage({ ...locked, id: 'support' })).toContain('Stored chats')
  })

  it('waits for the registry page that holds the selected device', () => {
    for (const page of [renderPage(), renderPage({ ...device, id: 'support' }, 2)]) {
      expect(page).not.toContain('Stored chats')
      expect(page).not.toContain('protected by an API key')
    }
    expect(renderPage(device, 2)).toContain('Stored chats')
  })

  it('marks the card and removes pairing, which needs the key', () => {
    expect(renderCard(device)).toContain('Pair')
    expect(renderCard(device)).not.toContain('Protected')
    expect(renderCard(locked)).toContain('Protected')
    expect(renderCard(locked)).not.toContain('Pair')
  })

  it('starts from the active permissions, or read and send for a new key', () => {
    const checked = (current?: string[]) =>
      [
        ...renderToStaticMarkup(
          <PermissionForm current={current} busy={false} onSubmit={() => {}} onRevoke={() => {}} />,
        ).matchAll(/<button[^>]*aria-checked="true"[^>]*>/g),
      ].map(([tag]) => /id="([^"]+)"/.exec(tag)?.[1])
    expect(checked()).toEqual(['whatsapp:read', 'whatsapp:send'])
    expect(checked(['whatsapp:session'])).toEqual(['whatsapp:session'])
  })
})
