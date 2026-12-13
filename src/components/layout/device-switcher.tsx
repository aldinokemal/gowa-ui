import { useEffect } from 'react'
import { ChevronDown, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDevices } from '@/hooks/use-devices'
import { toApiError } from '@/lib/api-error'
import { cn } from '@/lib/utils'
import { useDeviceStore } from '@/stores/device'
import type { DeviceState } from '@/api/types'

const stateDots: Record<DeviceState, string> = {
  logged_in: 'bg-emerald-500',
  connected: 'bg-sky-500',
  connecting: 'bg-amber-500',
  disconnected: 'bg-muted-foreground/40',
}

export function DeviceSwitcher() {
  const { data, rows, isFetching, error, hasNextPage, fetchNextPage } = useDevices()
  const selectedId = useDeviceStore((state) => state.selectedDeviceId)
  const selectDevice = useDeviceStore((state) => state.selectDevice)
  const selected = rows.find((device) => device.id === selectedId)

  useEffect(() => {
    if (!data || isFetching || error || selected) return
    // A restored or newly created slot can be beyond the pages loaded so far.
    if (selectedId && hasNextPage) {
      void fetchNextPage()
      return
    }
    const first = rows[0]?.id ?? null
    if (selectedId !== first) selectDevice(first)
  }, [
    data,
    isFetching,
    error,
    selected,
    selectedId,
    hasNextPage,
    fetchNextPage,
    rows,
    selectDevice,
  ])

  if (!rows.length) return null
  const label = selected?.display_name || selectedId || 'Select device'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={selectedId ? `Select device (current: ${label})` : 'Select device'}
          className="w-36 justify-start max-[365px]:w-28 sm:w-44 md:w-56"
        >
          <Smartphone className="text-muted-foreground size-4 shrink-0" />
          <span className="truncate">{label}</span>
          <ChevronDown className="ml-auto size-4 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
        <DropdownMenuRadioGroup value={selectedId ?? ''} onValueChange={selectDevice}>
          {rows.map((device) => (
            <DropdownMenuRadioItem key={device.id} value={device.id}>
              <span className={cn('size-2 shrink-0 rounded-full', stateDots[device.state])} />
              <span className="truncate">{device.display_name || device.id}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {hasNextPage && (
          <>
            <DropdownMenuSeparator />
            {error && (
              <DropdownMenuLabel className="text-destructive">
                {toApiError(error).message}
              </DropdownMenuLabel>
            )}
            <DropdownMenuItem
              disabled={isFetching}
              onSelect={(event) => {
                event.preventDefault()
                void fetchNextPage()
              }}
            >
              {isFetching ? 'Loading…' : 'Load more devices'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
