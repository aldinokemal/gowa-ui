import { Loader2, ShieldCheck, Smartphone } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'
import { EmptyState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { useSelectedDeviceLocked } from '@/hooks/use-devices'
import { useDeviceStore } from '@/stores/device'

/** Renders a banner when no device is selected; feature pages gate on this. */
export function DeviceGuard() {
  return (
    <EmptyState
      icon={Smartphone}
      title="No device selected"
      hint="Select a device from the top bar to use device-scoped actions."
    />
  )
}

export function useSelectedDevice(): string | null {
  return useDeviceStore((state) => state.selectedDeviceId)
}

/** Wraps device-scoped routes and explains why a device with an API key cannot be used here. */
export function LockedDeviceRoute() {
  const device = useSelectedDevice()
  const locked = useSelectedDeviceLocked()
  if (locked === undefined)
    return <Loader2 className="text-muted-foreground mx-auto size-6 animate-spin" />
  if (!locked) return <Outlet />
  return (
    <EmptyState
      icon={ShieldCheck}
      title={`${device} is protected by an API key`}
      hint="Only clients with its key can read chats, send messages or pair this device. Revoke the key to use the device in this dashboard again."
      action={
        <Button asChild variant="outline">
          <Link to="/">Go to Devices</Link>
        </Button>
      }
    />
  )
}
