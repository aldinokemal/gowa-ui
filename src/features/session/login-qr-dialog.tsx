import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { loginDevice, type PairingSession } from '@/api/devices'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { usePairingStatus } from '@/features/session/use-pairing-status'
import { useStoredFile } from '@/hooks/use-stored-file'
import { isDeviceKeyError, toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import type { LoginQr, RegistryDevice } from '@/api/types'

export function LoginQrDialog({
  device,
  onOpenChange,
  session,
  onKeyError,
}: {
  device: RegistryDevice
  onOpenChange: (open: boolean) => void
  session?: PairingSession
  onKeyError?: (error: unknown) => void
}) {
  const [qr, setQr] = useState<LoginQr | null>(null)
  // Keep checking through QR refreshes, but never count an unverified key as a login.
  const [checking, setChecking] = useState(!session)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const deviceId = device.id
  const requested = useRef(false)
  usePairingStatus(checking ? device : null, onOpenChange)

  const requestQr = useCallback(
    async (id: string) => {
      setError(null)
      try {
        if (session) assertActiveConnection(session.connectionId)
        const response = await loginDevice(id, session?.apiKey)
        setChecking(true)
        setQr(response)
        setSecondsLeft(Math.max(1, Math.round(response.qr_duration)))
      } catch (err) {
        const apiError = toApiError(err)
        if (apiError.code === 'ALREADY_LOGGED_IN') {
          setError('This device is already logged in.')
        } else if (onKeyError && isDeviceKeyError(apiError)) {
          onKeyError(err)
        } else {
          setError(apiError.message)
        }
      }
    },
    [session, onKeyError],
  )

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

  const { src: qrSrc, error: fileError } = useStoredFile(qr?.qr_link, session)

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
          {error || fileError ? (
            <>
              <p role="alert" className="text-destructive text-center text-sm">
                {error || fileError}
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
