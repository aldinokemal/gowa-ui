import { useCallback, useState, type FormEvent } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { loginDeviceWithCode, type PairingSession } from '@/api/devices'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { usePairingStatus } from '@/features/session/use-pairing-status'
import { useAppInfo } from '@/hooks/use-app-info'
import { isDeviceKeyError, toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import type { RegistryDevice } from '@/api/types'

export function LoginCodeDialog({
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
  const info = useAppInfo()
  const [phone, setPhone] = useState('')
  const [pairCode, setPairCode] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [copied, setCopied] = useState(false)
  const deviceId = device.id

  usePairingStatus(pairCode ? device : null, onOpenChange)

  const onSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault()
      if (submitting || !info.data) return
      setSubmitting(true)
      try {
        if (session) assertActiveConnection(session.connectionId)
        const response = await loginDeviceWithCode(
          deviceId,
          phone.trim(),
          !!info.data.login_code_body,
          session?.apiKey,
        )
        setPairCode(response.pair_code)
      } catch (err) {
        const error = toApiError(err)
        if (onKeyError && isDeviceKeyError(error)) {
          onKeyError(err)
        } else {
          toast.error(error.message)
        }
      } finally {
        setSubmitting(false)
      }
    },
    [deviceId, phone, info.data, session, onKeyError, submitting],
  )

  const copyCode = async () => {
    if (!pairCode) return
    await navigator.clipboard.writeText(pairCode)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2_000)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Login with pairing code</DialogTitle>
          <DialogDescription>
            WhatsApp → Linked devices → Link a device → Link with phone number instead — pairing{' '}
            {device.display_name || device.id}
          </DialogDescription>
        </DialogHeader>
        {pairCode ? (
          <div className="flex flex-col items-center gap-4 py-4">
            <p className="font-mono text-3xl font-semibold tracking-widest">{pairCode}</p>
            <Button variant="outline" size="sm" onClick={copyCode}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? 'Copied' : 'Copy code'}
            </Button>
            <p className="text-muted-foreground text-center text-sm">
              Enter this code on your phone — waiting for pairing…
            </p>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="pair-phone">Phone number (international format)</Label>
              <Input
                id="pair-phone"
                placeholder="628960561XXXX"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
              />
            </div>
            {info.isError && (
              <Button type="button" variant="outline" onClick={() => void info.refetch()}>
                Couldn't load server settings. Retry
              </Button>
            )}
            <Button type="submit" disabled={submitting || !phone.trim() || !info.data}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Get pairing code
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
