import { useState } from 'react'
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

/**
 * The selected device has an API key, so the server refuses the dashboard's Basic Auth for it.
 * Undefined while the device picker still looks for the device on later registry pages.
 */
export function useSelectedDeviceLocked(): boolean | undefined {
  const selectedId = useDeviceStore((state) => state.selectedDeviceId)
  const { rows, isPending, hasNextPage, error } = useDevices()
  // A refresh can move the device to a page that is not loaded. Keep the last answer then,
  // because closing its page would discard a Blast draft or a call.
  const [known, setKnown] = useState<{ id: string | null; locked: boolean }>()
  const last = known?.id === selectedId ? known.locked : undefined
  const device = rows.find(({ id }) => id === selectedId)
  let locked = last
  if (device || (!isPending && !hasNextPage)) locked = !!device?.api_key_scopes
  // The picker stops at a failed page. A refused request then refreshes the registry.
  else if (error) locked ??= false
  if (locked !== undefined && locked !== last) setKnown({ id: selectedId, locked })
  return locked
}

export function useDevices(refetchInterval: number | false = false) {
  const status = useConnection((state) => state.status)
  return useListPages({
    queryKey: ['devices'],
    queryFn: listDevices,
    enabled: status === 'connected',
    refetchInterval,
  })
}
