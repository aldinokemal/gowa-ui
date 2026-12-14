import type { QueryClient } from '@tanstack/react-query'
import { listDevices } from '@/api/devices'
import { useListPages } from '@/hooks/use-list-pages'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'

// A deleted alias can immediately be registered again, even on the same server.
export function forgetRemovedDevice(client: QueryClient, device?: string) {
  void client.invalidateQueries({ queryKey: ['devices'] })
  if (!device) return
  const { selectedDeviceId, selectDevice } = useDeviceStore.getState()
  if (selectedDeviceId === device) selectDevice(null)
  client.removeQueries({ queryKey: ['blasts', { device }] })
}

export function useDevices() {
  const status = useConnection((state) => state.status)
  return useListPages({
    queryKey: ['devices'],
    queryFn: listDevices,
    enabled: status === 'connected',
  })
}
