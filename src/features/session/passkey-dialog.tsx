import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { passkeyConfirm } from '@/api/app'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toApiError } from '@/lib/api-error'
import { useSelectedDeviceLocked } from '@/hooks/use-devices'
import { onWsEvent } from '@/lib/events'
import { useDeviceStore } from '@/stores/device'

interface PasskeyPrompt {
  deviceId: string
  code: string
}

export function PasskeyDialog() {
  const [prompt, setPrompt] = useState<PasskeyPrompt | null>(null)
  const [confirming, setConfirming] = useState(false)

  const selectedId = useDeviceStore((state) => state.selectedDeviceId)
  // The server refuses the confirmation once the device has an API key.
  const deviceId = useSelectedDeviceLocked() ? null : selectedId

  useEffect(() => {
    setPrompt(null)
    return onWsEvent((event) => {
      const result = event.result as {
        device_id?: string
        code?: string
        skip_handoff_ux?: boolean
      } | null
      if (!deviceId || result?.device_id !== deviceId) return
      if (event.code === 'PASSKEY_CONFIRMATION') {
        setPrompt(result.code && !result.skip_handoff_ux ? { deviceId, code: result.code } : null)
      }
      if (event.code === 'PASSKEY_ERROR' || event.code === 'LOGIN_SUCCESS') {
        if (event.code === 'PASSKEY_ERROR') toast.error(event.message || 'Passkey pairing failed')
        setPrompt(null)
      }
    })
  }, [deviceId])

  const confirm = async () => {
    if (!prompt) return
    setConfirming(true)
    try {
      await passkeyConfirm(prompt.deviceId)
      toast.success('Passkey confirmed')
      setPrompt(null)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <Dialog open={prompt !== null} onOpenChange={(open) => !open && setPrompt(null)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Confirm passkey pairing</DialogTitle>
          <DialogDescription>
            Device {prompt?.deviceId} received a passkey request. Confirm only if the code below
            matches the one shown on your phone.
          </DialogDescription>
        </DialogHeader>
        <p className="py-2 text-center font-mono text-3xl font-semibold tracking-widest">
          {prompt?.code}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPrompt(null)}>
            Reject
          </Button>
          <Button onClick={confirm} disabled={confirming}>
            {confirming && <Loader2 className="size-4 animate-spin" />}
            Codes match — confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
