import { listDevices } from '@/api/devices'
import { useListPages } from '@/hooks/use-list-pages'
import { useConnection } from '@/stores/connection'

export function useDevices() {
  const status = useConnection((state) => state.status)
  return useListPages({
    queryKey: ['devices'],
    queryFn: listDevices,
    enabled: status === 'connected',
  })
}
