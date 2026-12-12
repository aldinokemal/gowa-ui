import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { loginDevice } from '@/api/devices'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { usePairingStatus } from '@/features/session/use-pairing-status'
import { useAppInfo } from '@/hooks/use-app-info'
import { toApiError } from '@/lib/api-error'
import { rerootServerUrl } from '@/lib/url'
import { useConnection } from '@/stores/connection'
import type { LoginQr, RegistryDevice } from '@/api/types'

export function LoginQrDialog({
  device,
  onOpenChange,
}: {
  device: RegistryDevice
  onOpenChange: (open: boolean) => void
}) {
  const baseUrl = useConnection((state) => state.baseUrl)
  const { data: info } = useAppInfo()
  const [qr, setQr] = useState<LoginQr | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const deviceId = device.id
  const requested = useRef(false)
  usePairingStatus(deviceId, onOpenChange)

  const requestQr = useCallback(async (id: string) => {
    setError(null)
    try {
      const response = await loginDevice(id)
      setQr(response)
      setSecondsLeft(Math.max(1, Math.round(response.qr_duration)))
    } catch (err) {
      const apiError = toApiError(err)
      if (apiError.code === 'ALREADY_LOGGED_IN') {
        setError('This device is already logged in.')
      } else {
        setError(apiError.message)
      }
    }
  }, [])

  useEffect(() => {
    // React StrictMode can restart this effect. Request only one QR per opening.
    if (!requested.current) {
      requested.current = true
      void requestQr(deviceId)
    }
  }, [deviceId, requestQr])

  useEffect(() => {
    if (!qr) return
    if (secondsLeft === 0) {
      setQr(null)
      void requestQr(deviceId)
      return
    }
    const timer = window.setTimeout(() => {
      setSecondsLeft(secondsLeft - 1)
    }, 1_000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [deviceId, qr, secondsLeft, requestQr])

  const qrSrc = useMemo(() => {
    if (!qr || !baseUrl) return null
    return rerootServerUrl(baseUrl, qr.qr_link, info?.base_path ?? '')
  }, [qr, baseUrl, info?.base_path])

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Scan QR code</DialogTitle>
          <DialogDescription>
            WhatsApp → Settings → Linked devices → Link a device
            {' — pairing '}
            {device.display_name || device.id}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          {error ? (
            <>
              <p role="alert" className="text-destructive text-center text-sm">
                {error}
              </p>
              <Button type="button" variant="outline" onClick={() => void requestQr(deviceId)}>
                Retry
              </Button>
            </>
          ) : qrSrc ? (
            <>
              <img
                src={qrSrc}
                alt="WhatsApp pairing QR code"
                className="size-64 rounded-md bg-white p-2"
              />
              <p className="text-muted-foreground text-sm">
                Refreshes in {secondsLeft}s — waiting for scan…
              </p>
            </>
          ) : (
            <div className="flex size-64 items-center justify-center">
              <Loader2 className="text-muted-foreground size-6 animate-spin" />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
