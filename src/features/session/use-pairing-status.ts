import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { deviceStatus } from '@/api/devices'
import type { RegistryDevice } from '@/api/types'
import { useDevices } from '@/hooks/use-devices'
import { onWsEvent } from '@/lib/events'

/** Verify login in the pairing slot. Ignore results after its dialog closes. */
export function usePairingStatus(
  device: RegistryDevice | null,
  onOpenChange: (open: boolean) => void,
) {
  const queryClient = useQueryClient()
  const { refetch } = useDevices()
  const deviceId = device?.id
  const createdAt = device?.created_at
  const protectedDevice = !!device?.api_key_scopes
  useEffect(() => {
    if (!deviceId) return
    let active = true
    const isPaired = async () => {
      if (!protectedDevice) return (await deviceStatus(deviceId)).is_logged_in
      // A session-only key cannot read /status or open /ws. The admin registry
      // reports live state for each slot, including those on later pages.
      const registry = await refetch({ cancelRefetch: false })
      return (
        registry.isSuccess &&
        registry.data.pages.some((page) =>
          page.data.some(
            (row) =>
              row.id === deviceId && row.created_at === createdAt && row.state === 'logged_in',
          ),
        )
      )
    }
    const checkStatus = () => {
      void isPaired()
        .then((paired) => {
          if (!paired || !active) return
          active = false
          toast.success('Device paired successfully')
          if (!protectedDevice) void queryClient.invalidateQueries({ queryKey: ['devices'] })
          onOpenChange(false)
        })
        .catch(() => undefined)
    }

    const poll = window.setInterval(checkStatus, 3_000)
    const offLogin =
      !protectedDevice &&
      onWsEvent((event) => {
        if (event.code === 'LOGIN_SUCCESS') checkStatus()
      })

    return () => {
      active = false
      window.clearInterval(poll)
      if (offLogin) offLogin()
    }
  }, [deviceId, createdAt, protectedDevice, refetch, queryClient, onOpenChange])
}
