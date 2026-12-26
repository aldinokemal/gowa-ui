import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { generateDeviceApiKey, revokeDeviceApiKey, rotateDeviceApiKey } from '@/api/devices'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

const permissions = [
  {
    scope: 'whatsapp:read',
    label: 'Read messages',
    hint: 'View chats, contacts, groups, channels and schedules. Download media.',
  },
  {
    scope: 'whatsapp:send',
    label: 'Send messages',
    hint: 'Send, schedule, edit and react to messages. Vote in polls.',
  },
  {
    scope: 'whatsapp:manage',
    label: 'Manage WhatsApp',
    hint: 'Update chats, groups, channels, the profile and schedules.',
  },
  {
    scope: 'whatsapp:privacy',
    label: 'Change privacy',
    hint: 'Change privacy settings and block or unblock users.',
  },
  {
    scope: 'whatsapp:delete',
    label: 'Delete messages',
    hint: 'Revoke messages, leave groups, remove group members and delete labels.',
  },
  {
    scope: 'whatsapp:delete_chat',
    label: 'Delete chats',
    hint: 'Remove entire chats and their local history.',
  },
  {
    scope: 'whatsapp:session',
    label: 'Control the session',
    hint: 'Pair, log out and reconnect the device.',
  },
]

type KeyAction = 'generate' | 'rotate' | 'revoke'

export function DeviceApiKeyDialog({
  device,
  open,
  onOpenChange,
}: {
  device: RegistryDevice
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const connectionId = useConnection((state) => state.connectionId)
  const [confirming, setConfirming] = useState(false)
  // Kept while the confirmation fades out, so its text does not disappear first.
  const [action, setAction] = useState<KeyAction>('generate')
  const [scopes, setScopes] = useState<string[]>([])
  // The server returns the key once. Keep it only here, and only until the dialog closes.
  const [secret, setSecret] = useState('')

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['devices'] })

  const issue = useMutation({
    mutationFn: async (scopes: string[]) => {
      assertActiveConnection(connectionId)
      // Send what was confirmed. A key issued elsewhere meanwhile must not turn this into a rotation.
      const send = action === 'rotate' ? rotateDeviceApiKey : generateDeviceApiKey
      // Not returned, because the mutation cache would keep it.
      setSecret((await send(device.id, scopes)).api_key)
    },
    onError: (error) => toast.error(toApiError(error).message),
    // A failed response can still follow a saved key, so always read the current state.
    onSettled: refresh,
  })

  const revoke = useMutation({
    mutationFn: () => {
      assertActiveConnection(connectionId)
      return revokeDeviceApiKey(device.id)
    },
    onSuccess: () => toast.success(`API key revoked for ${device.id}`),
    onError: (error) => toast.error(toApiError(error).message),
    onSettled: refresh,
  })

  const ask = (next: KeyAction) => {
    setAction(next)
    setConfirming(true)
  }
  const close = () => {
    setSecret('')
    onOpenChange(false)
  }
  // Closing by accident would lose a key that cannot be shown again.
  const hold = issue.isPending || secret !== ''
  const prompt = confirmation(action, device)

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) onOpenChange(true)
          else if (!hold) close()
        }}
      >
        <DialogContent
          className="max-h-[90svh] overflow-y-auto sm:max-w-md"
          showCloseButton={!hold}
        >
          <DialogHeader>
            <DialogTitle>API key for {device.display_name || device.id}</DialogTitle>
            <DialogDescription>
              {secret
                ? 'Copy the key now. The server keeps only a hash and cannot show it again.'
                : device.api_key_scopes
                  ? 'This device accepts only its API key. The checked permissions are active. Rotate the key to change them.'
                  : 'Give one client or AI agent access to this device only, over REST, WebSocket and MCP.'}
            </DialogDescription>
          </DialogHeader>
          {secret ? (
            <IssuedKey secret={secret} onDone={close} />
          ) : (
            <PermissionForm
              key={device.api_key_scopes?.join() ?? ''}
              current={device.api_key_scopes}
              busy={issue.isPending || revoke.isPending}
              onSubmit={(selected) => {
                setScopes(selected)
                ask(device.api_key_scopes ? 'rotate' : 'generate')
              }}
              onRevoke={() => {
                ask('revoke')
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{prompt.title}</AlertDialogTitle>
            <AlertDialogDescription>{prompt.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (action === 'revoke') revoke.mutate()
                else issue.mutate(scopes)
              }}
              className={
                action === 'generate'
                  ? undefined
                  : 'bg-destructive hover:bg-destructive/90 text-white'
              }
            >
              {prompt.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function confirmation(action: KeyAction, device: RegistryDevice) {
  if (action === 'generate')
    return {
      title: `Protect ${device.id} with an API key?`,
      text:
        'This dashboard and OAuth clients lose access to its chats, sending and pairing until you revoke the key. ' +
        'Media and QR links saved earlier stop working for every device.' +
        (device.jid
          ? ''
          : ' This device is not paired yet. Pair it first, unless the client will pair it with Control the session.'),
      action: 'Generate key',
    }
  if (action === 'rotate')
    return {
      title: `Rotate the API key for ${device.id}?`,
      text: 'The current key stops working immediately and its connections close. The device stays protected.',
      action: 'Rotate key',
    }
  return {
    title: `Revoke the API key for ${device.id}?`,
    text: 'Clients using the key lose access. Basic Auth and existing OAuth grants can use this device again. If the key leaked, rotate it instead.',
    action: 'Revoke key',
  }
}

export function PermissionForm({
  current,
  busy,
  onSubmit,
  onRevoke,
}: {
  current?: string[]
  busy: boolean
  onSubmit: (scopes: string[]) => void
  onRevoke: () => void
}) {
  const [selected, setSelected] = useState(current ?? ['whatsapp:read', 'whatsapp:send'])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit(permissions.map(({ scope }) => scope).filter((scope) => selected.includes(scope)))
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <fieldset className="flex flex-col gap-3" disabled={busy}>
        <legend className="mb-3 text-sm font-medium">Permissions</legend>
        {permissions.map(({ scope, label, hint }) => (
          <div key={scope} className="flex items-start gap-2.5">
            <Checkbox
              id={scope}
              className="mt-0.5"
              aria-describedby={`${scope}-hint`}
              checked={selected.includes(scope)}
              onCheckedChange={(checked) => {
                setSelected((scopes) =>
                  checked ? [...scopes, scope] : scopes.filter((item) => item !== scope),
                )
              }}
            />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor={scope}>{label}</Label>
              <p id={`${scope}-hint`} className="text-muted-foreground text-xs">
                {hint}
              </p>
            </div>
          </div>
        ))}
      </fieldset>
      <DialogFooter className={current ? 'sm:justify-between' : undefined}>
        {current && (
          <Button
            type="button"
            variant="outline"
            className="text-destructive"
            disabled={busy}
            onClick={onRevoke}
          >
            Revoke key
          </Button>
        )}
        <Button type="submit" disabled={busy || selected.length === 0}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {current ? 'Rotate key' : 'Generate key'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function IssuedKey({ secret, onDone }: { secret: string; onDone: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      toast.success('API key copied')
    } catch {
      toast.error('Copy failed; select the key and copy it manually')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="device-api-key">API key</Label>
        <div className="flex gap-2">
          <Input
            id="device-api-key"
            className="font-mono text-xs"
            autoComplete="off"
            value={secret}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Copy API key"
            onClick={copy}
          >
            <Copy className="size-4" />
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          Send it as <code>Authorization: Bearer &lt;key&gt;</code>. It selects this device
          automatically, so clients need no device ID.
        </p>
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </div>
  )
}
