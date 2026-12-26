import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  logoutDevice,
  reconnectDevice,
  validateDeviceKey,
  type PairingSession,
} from '@/api/devices'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LoginCodeDialog } from '@/features/session/login-code-dialog'
import { LoginQrDialog } from '@/features/session/login-qr-dialog'
import { toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

const labels = {
  qr: 'Login with QR',
  code: 'Login with code',
  logout: 'Logout',
  reconnect: 'Reconnect',
}
export type SessionAction = keyof typeof labels

export function SessionKeyDialog({
  device,
  action,
  onClose,
  onManageKey,
}: {
  device: RegistryDevice
  action: SessionAction
  onClose: () => void
  onManageKey: () => void
}) {
  const queryClient = useQueryClient()
  const connectionId = useConnection((state) => state.connectionId)
  const [apiKey, setApiKey] = useState('')
  const [pairing, setPairing] = useState<PairingSession>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const scopes = device.api_key_scopes
  const canControl = scopes?.includes('whatsapp:session')
  const label = labels[action]

  useEffect(() => {
    if (!scopes) onClose()
  }, [scopes, onClose])

  const rejectKey = useCallback((err: unknown) => {
    const { status, code, message } = toApiError(err)
    setPairing(undefined)
    setError(
      code === 'ACCESS_DENIED'
        ? 'Use the key for this device with Control the session enabled.'
        : status === 401 && code !== 'AUTHENTICATION_ERROR'
          ? 'Invalid API key. Check the key and try again.'
          : message,
    )
  }, [])

  // Keep the key out of mutation variables, the query cache and the connection store.
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const key = apiKey.trim()
    if (busy || !key || !scopes) return
    setApiKey('')
    setError('')
    try {
      assertActiveConnection(connectionId)
      if (action === 'qr' || action === 'code') {
        validateDeviceKey(key)
        setPairing({ deviceId: device.id, connectionId, apiKey: key })
        return
      }
      setBusy(true)
      const send = action === 'logout' ? logoutDevice : reconnectDevice
      await send(device.id, key)
      toast.success(`${label} requested for ${device.id}`)
      void queryClient.invalidateQueries({ queryKey: ['devices'] })
      onClose()
    } catch (err) {
      rejectKey(err)
    } finally {
      setBusy(false)
    }
  }

  if (!scopes) return null
  if (pairing) {
    const Login = action === 'qr' ? LoginQrDialog : LoginCodeDialog
    return <Login device={device} session={pairing} onKeyError={rejectKey} onOpenChange={onClose} />
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle className="pr-6 break-words">
            {label} · {device.display_name || device.id}
          </DialogTitle>
          <DialogDescription>
            {action === 'logout' &&
              'Logging out unlinks WhatsApp but keeps the device and its API key. '}
            Enter this device’s API key. The dashboard won’t save it.
          </DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="session-key">API key</Label>
            <Input
              id="session-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="gowa_dev_…"
              value={apiKey}
              onChange={(event) => {
                setApiKey(event.target.value)
                setError('')
              }}
              disabled={busy}
              aria-describedby="session-permission"
              required
            />
            <p id="session-permission" className="text-muted-foreground text-xs">
              {canControl ? (
                'Requires Control the session (whatsapp:session).'
              ) : (
                <>
                  The current key lacks <strong>Control the session</strong>.{' '}
                  <button
                    type="button"
                    className="text-primary underline"
                    disabled={busy}
                    onClick={onManageKey}
                  >
                    Manage API key
                  </button>{' '}
                  to enable this permission and rotate the key.
                </>
              )}
            </p>
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={action === 'logout' ? 'destructive' : 'default'}
              disabled={busy || !apiKey.trim()}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {action === 'qr' || action === 'code' ? 'Continue' : label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
