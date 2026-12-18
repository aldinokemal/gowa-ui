import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  chatwootPayload,
  defaultInboxName,
  deleteChatwootConfig,
  editInboxId,
  getChatwootConfig,
  initialInboxSetup,
  saveChatwootConfig,
  usesAutoCreate,
  type ChatwootConfig,
} from '@/api/chatwoot'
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
import { Badge } from '@/components/ui/badge'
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
import { Switch } from '@/components/ui/switch'
import { useAppInfo } from '@/hooks/use-app-info'
import { toApiError } from '@/lib/api-error'
import { scopedQueryKey, usePrivateQuery } from '@/lib/private-query'
import { rerootServerUrl, sameOriginBaseUrl } from '@/lib/url'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

export function DeviceChatwootDialog({
  device,
  open,
  onOpenChange,
}: {
  device: RegistryDevice
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Chatwoot for {device.display_name || device.id}</DialogTitle>
          <DialogDescription>
            Route this device&apos;s chats to its own Chatwoot inbox. Once any device has a config,
            devices without one are skipped.
          </DialogDescription>
        </DialogHeader>
        {/* Content unmounts on close, so every open starts a fresh draft. */}
        <ChatwootEditor device={device} />
      </DialogContent>
    </Dialog>
  )
}

function ChatwootEditor({ device }: { device: RegistryDevice }) {
  const queryKey = ['device-chatwoot', device.id]
  const config = usePrivateQuery({ queryKey, queryFn: () => getChatwootConfig(device.id) })

  if (config.isError && config.data === undefined) {
    return <p className="text-destructive text-sm">{toApiError(config.error).message}</p>
  }
  // Seed the form from a fetch made for this open, not from an older cached copy.
  if (!config.isFetchedAfterMount || config.data === undefined) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="text-muted-foreground size-5 animate-spin" />
      </div>
    )
  }
  // Remount when a config is created or deleted so the draft starts from what now exists.
  return (
    <ChatwootForm
      key={config.data ? 'existing' : 'new'}
      device={device}
      queryKey={queryKey}
      existing={config.data}
    />
  )
}

function ChatwootForm({
  device,
  queryKey,
  existing,
}: {
  device: RegistryDevice
  queryKey: string[]
  existing: ChatwootConfig | null
}) {
  const queryClient = useQueryClient()
  const connectionId = useConnection((state) => state.connectionId)
  const { data: info } = useAppInfo()
  const canAutoCreate = info?.chatwoot_device_auto_create === true
  // Seeded once: later query updates must not overwrite what the user is editing.
  const [url, setUrl] = useState(existing?.chatwoot_url ?? '')
  const [accountId, setAccountId] = useState(existing ? String(existing.account_id) : '')
  const [setup, setSetup] = useState(() => initialInboxSetup(existing))
  const autoCreate = usesAutoCreate(setup, canAutoCreate)
  const [inboxName, setInboxName] = useState('')
  const [token, setToken] = useState('')
  const [secret, setSecret] = useState('')
  const [removeSecret, setRemoveSecret] = useState(false)
  const [enabled, setEnabled] = useState(existing?.enabled ?? true)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = useMutation({
    mutationFn: () =>
      saveChatwootConfig(
        device.id,
        chatwootPayload({
          url,
          accountId,
          inboxId: setup.inboxId,
          autoCreate,
          inboxName,
          token,
          secret,
          removeSecret,
          enabled,
        }),
      ),
    onSuccess: (saved) => {
      toast.success(savedMessage(device.id, saved))
      queryClient.setQueryData(scopedQueryKey(queryKey, connectionId), saved)
      // Moving an existing config can assign a different inbox without remounting the form.
      if (saved.inbox_created !== undefined) {
        setSetup(initialInboxSetup(saved))
        setInboxName('')
      }
      setToken('')
      setSecret('')
      setRemoveSecret(false)
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const remove = useMutation({
    mutationFn: () => deleteChatwootConfig(device.id),
    onSuccess: () => {
      toast.success(`Chatwoot config removed for ${device.id}`)
      queryClient.setQueryData(scopedQueryKey(queryKey, connectionId), null)
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const busy = save.isPending || remove.isPending

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <>
      <form className="flex flex-col gap-4" onSubmit={onSubmit} inert={busy} aria-busy={busy}>
        {existing && <WebhookUrl config={existing} />}
        <div className="flex flex-col gap-2">
          <Label htmlFor="chatwoot-url">Chatwoot URL</Label>
          <Input
            id="chatwoot-url"
            placeholder="https://app.chatwoot.com"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="chatwoot-account">Account ID</Label>
            <Input
              id="chatwoot-account"
              type="number"
              min={1}
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
              required
            />
          </div>
          {!autoCreate && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="chatwoot-inbox">Inbox ID</Label>
              <Input
                id="chatwoot-inbox"
                type="number"
                min={1}
                value={setup.inboxId}
                onChange={(event) => {
                  const inboxId = event.target.value
                  setSetup((current) => editInboxId(current, inboxId))
                }}
                required
              />
            </div>
          )}
        </div>
        {canAutoCreate && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="chatwoot-auto-create" className="font-normal">
                Create the inbox automatically
              </Label>
              <Switch
                id="chatwoot-auto-create"
                checked={autoCreate}
                onCheckedChange={(choice) => {
                  setSetup((current) => ({ ...current, choice }))
                  // Automatic setup never explicitly removes the secret.
                  if (choice) setRemoveSecret(false)
                }}
              />
            </div>
            <p className="text-muted-foreground text-xs">
              {autoCreate
                ? existing
                  ? 'With the same Chatwoot URL and account, GOWA keeps the current inbox and ignores the name. Otherwise it reuses or creates an inbox as for a new config. Use an administrator token.'
                  : "GOWA reuses the API inbox already pointing at this device's webhook, or creates one with the webhook and secret set. Use an administrator token."
                : 'Enter the ID of an API inbox you created in Chatwoot.'}
            </p>
          </div>
        )}
        {autoCreate && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="chatwoot-inbox-name">Inbox name (optional)</Label>
            <Input
              id="chatwoot-inbox-name"
              placeholder={defaultInboxName(device)}
              value={inboxName}
              onChange={(event) => {
                setInboxName(event.target.value)
              }}
            />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="chatwoot-token">API token</Label>
          <Input
            id="chatwoot-token"
            type="password"
            autoComplete="off"
            placeholder={
              existing ? `stored (${existing.api_token}) — leave blank to keep` : undefined
            }
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required={!existing}
          />
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="chatwoot-secret">Webhook secret (optional)</Label>
            {removeSecret ? (
              <Badge variant="destructive">Removed on save</Badge>
            ) : (
              <Badge variant={existing?.webhook_secret_set ? 'secondary' : 'outline'}>
                {existing?.webhook_secret_set ? 'Set' : 'Not set'}
              </Badge>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              id="chatwoot-secret"
              type="password"
              autoComplete="off"
              placeholder={
                autoCreate
                  ? 'optional signing secret'
                  : existing?.webhook_secret_set
                    ? 'leave blank to keep the stored secret'
                    : "the inbox API channel's secret"
              }
              value={secret}
              disabled={removeSecret}
              onChange={(event) => setSecret(event.target.value)}
            />
            {existing?.webhook_secret_set && !autoCreate && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSecret('')
                  setRemoveSecret(!removeSecret)
                }}
              >
                {removeSecret ? 'Keep' : 'Remove'}
              </Button>
            )}
          </div>
          <p className="text-muted-foreground text-xs">
            {autoCreate
              ? existing
                ? "Leave blank to keep the current secret, even if empty. If you change the URL or account, GOWA uses the destination inbox's signing secret instead."
                : 'Leave blank to use the signing secret of the inbox GOWA creates or reuses.'
              : "Without one, the global CHATWOOT_WEBHOOK_SECRET protects this device's webhooks."}
          </p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="chatwoot-enabled" className="font-normal">
            Enabled
          </Label>
          <Switch id="chatwoot-enabled" checked={enabled} onCheckedChange={setEnabled} />
        </div>
        <DialogFooter className="sm:justify-between">
          {existing ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              {remove.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Delete config
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={busy}>
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            Save config
          </Button>
        </DialogFooter>
      </form>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Chatwoot config for {device.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              This also removes the links between its WhatsApp messages and Chatwoot conversations.
              The action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => remove.mutate()}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function savedMessage(deviceId: string, saved: ChatwootConfig): string {
  if (saved.inbox_created === true)
    return `Chatwoot inbox ${saved.inbox_id} created for ${deviceId}`
  if (saved.inbox_created === false)
    return `Existing Chatwoot inbox ${saved.inbox_id} linked to ${deviceId}`
  return `Chatwoot config saved for ${deviceId}`
}

/** The per-device URL to paste into the Chatwoot inbox, made absolute when the server sent a path. */
function WebhookUrl({ config }: { config: ChatwootConfig }) {
  const baseUrl = useConnection((state) => state.baseUrl)
  const { data: info } = useAppInfo()
  const webhookUrl = config.webhook_url.startsWith('/')
    ? rerootServerUrl(baseUrl ?? sameOriginBaseUrl(), config.webhook_url, info?.base_path ?? '')
    : config.webhook_url

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl)
      toast.success('Webhook URL copied')
    } catch {
      toast.error('Copy failed; select the URL and copy it manually')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="chatwoot-webhook-url">Inbox webhook URL</Label>
      <div className="flex gap-2">
        <Input
          id="chatwoot-webhook-url"
          className="font-mono text-xs"
          value={webhookUrl}
          readOnly
        />
        <Button type="button" variant="outline" size="icon" aria-label="Copy" onClick={copy}>
          <Copy className="size-4" />
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Set this on the Chatwoot inbox so agent replies route back to this device.
      </p>
    </div>
  )
}
