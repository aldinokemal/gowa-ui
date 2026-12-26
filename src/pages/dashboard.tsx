import { useCallback, useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/shared/empty-state'
import { PageHeader } from '@/components/shared/page-header'
import { ListMore } from '@/components/shared/list-more'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { CreateDeviceDialog } from '@/features/devices/create-device-dialog'
import { DeviceCard } from '@/features/devices/device-card'
import { LoginCodeDialog } from '@/features/session/login-code-dialog'
import { LoginQrDialog } from '@/features/session/login-qr-dialog'
import { useDevices } from '@/hooks/use-devices'
import { toApiError } from '@/lib/api-error'
import { useConnection } from '@/stores/connection'
import type { RegistryDevice } from '@/api/types'

export default function DashboardPage() {
  const connectionId = useConnection((state) => state.connectionId)
  const query = useDevices()
  const { data, rows: devices, isLoading, error } = query
  const [qrDevice, setQrDevice] = useState<RegistryDevice | null>(null)
  const [codeDevice, setCodeDevice] = useState<RegistryDevice | null>(null)
  // Reconnecting the socket refreshes the registry. Keep login effects stable across that refresh.
  const closePairing = useCallback((open: boolean) => {
    if (!open) {
      setQrDevice(null)
      setCodeDevice(null)
    }
  }, [])
  const pairingId = (qrDevice ?? codeDevice)?.id
  const pairingLocked = devices.some((device) => device.id === pairingId && !!device.api_key_scopes)
  // A key issued elsewhere makes the server refuse every request an open pairing dialog sends.
  useEffect(() => {
    if (!pairingLocked) return
    toast.info(`${pairingId} now has an API key. Pairing stopped in this dashboard.`)
    closePairing(false)
  }, [pairingLocked, pairingId, closePairing])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Devices"
        description="WhatsApp accounts connected to this server"
        actions={<CreateDeviceDialog />}
      />

      {error && !query.isFetchNextPageError && (
        <Card className="border-destructive/50">
          <CardContent className="text-destructive py-4 text-sm">
            Failed to load devices: {toApiError(error).message}
          </CardContent>
        </Card>
      )}

      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      )}

      {data && !error && devices.length === 0 && (
        <EmptyState
          icon={Smartphone}
          title="No devices yet"
          hint="Add a device slot, then pair it with your phone via QR or pairing code."
        />
      )}

      {devices.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {devices.map((device) => (
            <DeviceCard
              key={JSON.stringify([connectionId, device.id, device.created_at])}
              device={device}
              onLoginQr={setQrDevice}
              onLoginCode={setCodeDevice}
            />
          ))}
        </div>
      )}

      <ListMore query={query} label="Load more devices" />

      {/* A late response can only update the dialog that requested it. */}
      {qrDevice && (
        <LoginQrDialog key={qrDevice.id} device={qrDevice} onOpenChange={closePairing} />
      )}
      {codeDevice && (
        <LoginCodeDialog key={codeDevice.id} device={codeDevice} onOpenChange={closePairing} />
      )}
    </div>
  )
}
