import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { deviceStatus } from '@/api/devices'
import { onWsEvent } from '@/lib/events'

/** Verify login in the pairing slot. Ignore results after its dialog closes. */
export function usePairingStatus(deviceId: string | null, onOpenChange: (open: boolean) => void) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!deviceId) return
    let active = true
    const checkStatus = () => {
      void deviceStatus(deviceId)
        .then((status) => {
          if (!status.is_logged_in || !active) return
          active = false
          toast.success('Device paired successfully')
          void queryClient.invalidateQueries({ queryKey: ['devices'] })
          onOpenChange(false)
        })
        .catch(() => undefined)
    }

    const poll = window.setInterval(checkStatus, 3_000)
    const offLogin = onWsEvent((event) => {
      if (event.code === 'LOGIN_SUCCESS') checkStatus()
    })

    return () => {
      active = false
      window.clearInterval(poll)
      offLogin()
    }
  }, [deviceId, queryClient, onOpenChange])
}
