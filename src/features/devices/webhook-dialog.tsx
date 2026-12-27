import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { getDeviceWebhook, updateDeviceWebhook, type DeviceWebhookConfig } from '@/api/devices'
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
import { headerRows, headersFromRows, webhookPatch } from '@/features/devices/webhook-headers'
import { useAppInfo } from '@/hooks/use-app-info'
import { toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import { usePrivateQuery } from '@/lib/private-query'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

export function DeviceWebhookDialog({
  device,
  open,
  onOpenChange,
}: {
  device: RegistryDevice
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const connectionId = useConnection((state) => state.connectionId)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Webhook for {device.display_name || device.id}</DialogTitle>
          <DialogDescription>
            Events from this device are POSTed to the URL below. Leave the URL empty and save to
            disable the webhook.
          </DialogDescription>
        </DialogHeader>
        {open && connectionId !== null && (
          <WebhookEditor
            key={`${connectionId}:${device.id}`}
            device={device}
            connectionId={connectionId}
            onOpenChange={onOpenChange}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

type EditorProps = {
  device: RegistryDevice
  connectionId: string
  onOpenChange: (open: boolean) => void
}

function WebhookEditor(props: EditorProps) {
  const config = usePrivateQuery({
    queryKey: ['device-webhook', props.device.id],
    queryFn: () => getDeviceWebhook(props.device.id),
  })
  // Capture the opening read once. Reconnects must not replace the draft or its comparison baseline.
  const [initial, setInitial] = useState<DeviceWebhookConfig>()
  if (initial) return <WebhookForm {...props} initial={initial} />
  if (config.isFetchedAfterMount && config.isSuccess) setInitial(config.data)
  if (config.isError)
    return (
      <p role="alert" className="text-destructive text-sm">
        Couldn't load this device's webhook from the current server. Save stays disabled until that
        configuration loads.
      </p>
    )
  return (
    <div className="flex items-center justify-center py-8">
      <Loader2 className="text-muted-foreground size-5 animate-spin" />
    </div>
  )
}

function WebhookForm({
  device,
  connectionId,
  initial,
  onOpenChange,
}: EditorProps & { initial: DeviceWebhookConfig }) {
  const queryClient = useQueryClient()
  const [url, setUrl] = useState(initial.webhook_url)
  const [secret, setSecret] = useState(initial.webhook_secret ?? '')
  const [removeSecret, setRemoveSecret] = useState(false)
  const [removeHeaders, setRemoveHeaders] = useState(false)
  const [events, setEvents] = useState(initial.webhook_events)
  const [insecureSkipVerify, setInsecureSkipVerify] = useState(initial.webhook_insecure_skip_verify)
  const [headers, setHeaders] = useState(() => headerRows(initial.webhook_headers))
  // v9 stores the URL field verbatim and ignores headers, so offer both only on v10.
  const v10Webhooks = useAppInfo().data?.webhook_headers ?? false
  const urlChanged = url.trim() !== initial.webhook_url.trim()
  const setHeader = (index: number, field: 'name' | 'value', value: string) => {
    setHeaders((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)))
  }

  const patch = webhookPatch(initial, {
    webhook_url: urlChanged ? url.trim() : initial.webhook_url,
    webhook_events: events.trim(),
    webhook_insecure_skip_verify: insecureSkipVerify,
    webhook_secret: secret.trim(),
    ...((v10Webhooks || initial.webhook_headers) && { webhook_headers: headersFromRows(headers) }),
    removeSecret,
    removeHeaders,
  })

  const save = useMutation({
    mutationFn: () => {
      assertActiveConnection(connectionId)
      return updateDeviceWebhook(device.id, patch)
    },
    onSuccess: () => {
      toast.success(`Webhook updated for ${device.id}`)
      void queryClient.invalidateQueries({ queryKey: ['device-webhook', device.id] })
      onOpenChange(false)
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="device-webhook-url">Webhook URL</Label>
        <Input
          id="device-webhook-url"
          placeholder="https://example.com/webhook"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        {v10Webhooks && (
          <p className="text-muted-foreground text-xs">
            Separate several URLs with commas to deliver each event to all of them.
          </p>
        )}
        {urlChanged &&
          (initial.webhook_secret_set ||
            initial.webhook_headers_set ||
            initial.webhook_secret ||
            Object.keys(initial.webhook_headers ?? {}).length > 0) && (
            <p role="alert" className="text-destructive text-xs">
              Changing the URL clears the stored secret and headers. Enter any credentials needed
              for the new destination.
            </p>
          )}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="device-webhook-secret">Secret (optional)</Label>
          {initial.webhook_secret_set && (!urlChanged || removeSecret) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setRemoveSecret(!removeSecret)
              }}
            >
              {removeSecret ? 'Undo removal' : 'Remove secret'}
            </Button>
          )}
        </div>
        <Input
          id="device-webhook-secret"
          type="password"
          autoComplete="off"
          placeholder={
            removeSecret
              ? 'Removed on save'
              : initial.webhook_secret_set && !urlChanged
                ? 'Stored. Leave blank to keep'
                : 'Used to sign payloads (X-Hub-Signature-256)'
          }
          disabled={removeSecret}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="device-webhook-events">Events (optional)</Label>
        <Input
          id="device-webhook-events"
          placeholder="message, message.ack"
          aria-describedby="device-webhook-events-hint"
          value={events}
          onChange={(event) => setEvents(event.target.value)}
        />
        <p id="device-webhook-events-hint" className="text-muted-foreground text-xs">
          Leave blank to use the global filter. To receive login QR codes, the active filter must
          list <code>device.qr</code>.
        </p>
      </div>
      {v10Webhooks && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Custom headers (optional)</Label>
            {initial.webhook_headers_set && (!urlChanged || removeHeaders) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setRemoveHeaders(!removeHeaders)
                }}
              >
                {removeHeaders ? 'Undo removal' : 'Remove all'}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={removeHeaders}
              onClick={() => {
                setHeaders((rows) => [...rows, { name: '', value: '' }])
              }}
            >
              <Plus className="size-4" />
              Add header
            </Button>
          </div>
          {initial.webhook_headers_set && !urlChanged && (
            <p className="text-muted-foreground text-xs">
              {removeHeaders
                ? 'All stored headers will be removed.'
                : 'Headers are stored. Adding a header replaces the entire set.'}
            </p>
          )}
          {headers.map((header, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                aria-label={`Header ${index + 1} name`}
                required
                pattern=".*\S.*"
                disabled={removeHeaders}
                placeholder="Authorization"
                value={header.name}
                onChange={(event) => {
                  setHeader(index, 'name', event.target.value)
                }}
              />
              <Input
                aria-label={`Header ${index + 1} value`}
                type="password"
                autoComplete="off"
                disabled={removeHeaders}
                placeholder="value"
                value={header.value}
                onChange={(event) => {
                  setHeader(index, 'value', event.target.value)
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove header ${index + 1}`}
                onClick={() => {
                  setHeaders((rows) => rows.filter((_, i) => i !== index))
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          <p className="text-muted-foreground text-xs">
            Sent only to this device's webhook URLs. Content-Type, Host, X-Hub-Signature-256,
            X-Webhook-* and other headers GOWA sets itself are rejected.
          </p>
        </div>
      )}
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="device-webhook-skip-verify" className="font-normal">
          Skip TLS certificate verification (insecure)
        </Label>
        <Switch
          id="device-webhook-skip-verify"
          checked={insecureSkipVerify}
          onCheckedChange={setInsecureSkipVerify}
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={save.isPending || Object.keys(patch).length === 0}>
          {save.isPending && <Loader2 className="size-4 animate-spin" />}
          Save webhook
        </Button>
      </DialogFooter>
    </form>
  )
}
