import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  checkDeviceProxy,
  getDeviceProxy,
  setDeviceProxy,
  type DeviceProxyCheck,
  type DeviceProxySettings,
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
import { toApiError } from '@/lib/api-error'
import { assertActiveConnection } from '@/lib/connection-guard'
import { usePrivateQuery } from '@/lib/private-query'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

export function DeviceProxyDialog({
  device,
  open,
  onOpenChange,
}: {
  device: RegistryDevice
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const connectionId = useConnection((state) => state.connectionId)
  const settings = usePrivateQuery({
    queryKey: ['device-proxy', device.id],
    queryFn: () => getDeviceProxy(device.id),
    enabled: open,
    // A 404 means the server predates per-device proxies; retrying won't help.
    retry: false,
  })
  const loaded =
    open &&
    connectionId !== null &&
    settings.isSuccess &&
    !settings.isPlaceholderData &&
    settings.data !== undefined

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Proxy for {device.display_name || device.id}</DialogTitle>
          <DialogDescription>
            Route this device's WhatsApp connection through its own proxy instead of the server's
            WHATSAPP_PROXY. A connected device reconnects to apply a change.
          </DialogDescription>
        </DialogHeader>
        {loaded ? (
          <ProxyForm
            key={`${connectionId}:${device.id}`}
            device={device}
            connectionId={connectionId}
            current={settings.data}
          />
        ) : settings.isError ? (
          <p className="text-muted-foreground text-sm">
            {toApiError(settings.error).status === 404
              ? 'This server does not support per-device proxies yet (needs gowa v10 or newer).'
              : `Couldn't load this device's proxy: ${toApiError(settings.error).message}`}
          </p>
        ) : (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="text-muted-foreground size-5 animate-spin" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ProxyForm({
  device,
  connectionId,
  current,
}: {
  device: RegistryDevice
  connectionId: string
  current: DeviceProxySettings
}) {
  const queryClient = useQueryClient()
  // Held only in component state: the URL can carry credentials.
  const [proxyUrl, setProxyUrl] = useState('')
  const [check, setCheck] = useState<DeviceProxyCheck | null>(null)

  const save = useMutation({
    mutationFn: (value: string) => {
      assertActiveConnection(connectionId)
      return setDeviceProxy(device.id, value)
    },
    onSuccess: (result) => {
      const target = result.proxy_url ? 'its own proxy' : 'the global proxy'
      toast.success(
        `${device.id} now uses ${target}${result.reconnected ? ' and reconnected' : ''}`,
      )
      setProxyUrl('')
      setCheck(null)
      void queryClient.invalidateQueries({ queryKey: ['device-proxy', device.id] })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const test = useMutation({
    mutationFn: (value: string) => {
      assertActiveConnection(connectionId)
      return checkDeviceProxy(device.id, value || undefined)
    },
    onSuccess: setCheck,
    onError: (error) => toast.error(toApiError(error).message),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate(proxyUrl.trim())
  }

  const busy = save.isPending || test.isPending

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Device proxy</dt>
        <dd className="truncate font-mono text-xs leading-5">
          {current.proxy_url || 'none (uses global)'}
        </dd>
        <dt className="text-muted-foreground">In effect</dt>
        <dd className="truncate font-mono text-xs leading-5">
          {current.effective_proxy_url || 'direct (no proxy)'}
        </dd>
      </dl>
      <div className="flex flex-col gap-2">
        <Label htmlFor="device-proxy-url">New proxy URL</Label>
        <Input
          id="device-proxy-url"
          type="password"
          autoComplete="off"
          placeholder="socks5://user:pass@host:1080"
          value={proxyUrl}
          disabled={busy}
          onChange={(event) => {
            setProxyUrl(event.target.value)
            setCheck(null)
          }}
        />
        <p className="text-muted-foreground text-xs">
          socks5, http or https. Test checks this URL, or the current proxy when it's empty.
        </p>
      </div>
      {check && (
        <p
          role="status"
          className={check.reachable ? 'text-sm text-emerald-600' : 'text-destructive text-sm'}
        >
          {check.reachable
            ? `Reachable${check.status_code ? ` (HTTP ${check.status_code})` : ''} in ${check.latency_ms} ms`
            : `Unreachable after ${check.latency_ms} ms${check.error ? `: ${check.error}` : ''}`}
        </p>
      )}
      <DialogFooter className="gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => {
            test.mutate(proxyUrl.trim())
          }}
        >
          {test.isPending && <Loader2 className="size-4 animate-spin" />}
          Test
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || !current.proxy_url}
          onClick={() => {
            save.mutate('')
          }}
        >
          Use global proxy
        </Button>
        <Button type="submit" disabled={busy || !proxyUrl.trim()}>
          {save.isPending && <Loader2 className="size-4 animate-spin" />}
          Save proxy
        </Button>
      </DialogFooter>
    </form>
  )
}
