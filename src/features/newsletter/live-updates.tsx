import { requireDeviceId } from '@/lib/connection-guard'
import { useEffect, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import {
  listLiveUpdates,
  subscribeLiveUpdates,
  unsubscribeLiveUpdates,
  type LiveUpdatesSubscription,
} from '@/api/newsletter'
import { IdText } from '@/components/shared/id-text'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { toApiError } from '@/lib/api-error'
import { formatDate } from '@/lib/format'
import { useListPages } from '@/hooks/use-list-pages'
import { ListMore } from '@/components/shared/list-more'
import {
  channelName,
  useChannelMembership,
  useFollowedNewsletters,
} from '@/features/newsletter/channel'

function useLiveUpdates() {
  const device = useSelectedDevice()
  return useListPages({
    queryKey: ['newsletter-live-updates', device],
    queryFn: (offset) => listLiveUpdates(offset, requireDeviceId(device)),
    enabled: !!device,
    // GOWA renews each subscription about every 90 seconds
    refetchInterval: 30_000,
  })
}

function useStopLiveUpdates() {
  const queryClient = useQueryClient()
  return useActionMutation(unsubscribeLiveUpdates, {
    successMessage: 'Live updates stopped',
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['newsletter-live-updates'] }),
  })
}

export function LiveUpdatesSwitch({ newsletterId }: { newsletterId: string }) {
  const queryClient = useQueryClient()
  const live = useLiveUpdates()
  const stop = useStopLiveUpdates()
  const start = useActionMutation(subscribeLiveUpdates, {
    successMessage: 'Live updates on',
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['newsletter-live-updates'] }),
  })
  const active = useChannelMembership(live, newsletterId, (item) => item.newsletter_id)
  if (active === undefined) {
    return live.isError ? (
      <Button variant="outline" size="sm" onClick={() => void live.refetch()}>
        Retry live status
      </Button>
    ) : (
      <span className="text-muted-foreground text-sm">Checking live updates…</span>
    )
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <Switch
        checked={active}
        disabled={live.isLoading || start.isPending || stop.isPending}
        onCheckedChange={(on) => (on ? start : stop).mutate(newsletterId)}
      />
      Live updates
    </label>
  )
}

export function LiveUpdatesList() {
  const live = useLiveUpdates()
  const followed = useFollowedNewsletters()
  const names = useMemo(
    () => new Map(followed.rows.map((item) => [item.id, channelName(item)])),
    [followed.rows],
  )
  // Names come from the followed list, which is paged on v10: load further pages
  // until every subscribed channel has its name.
  const unnamed = live.rows.some((item) => !names.has(item.newsletter_id))
  const { hasNextPage, isFetching, isError, fetchNextPage } = followed
  useEffect(() => {
    if (unnamed && hasNextPage && !isFetching && !isError) {
      void fetchNextPage({ cancelRefetch: false })
    }
  }, [unnamed, hasNextPage, isFetching, isError, fetchNextPage])

  if (live.isLoading) return <Skeleton className="h-16" />
  if (live.error && !live.rows.length)
    return <p className="text-destructive text-sm">{toApiError(live.error).message}</p>

  const items = live.rows
  if (items.length === 0)
    return (
      <p className="text-muted-foreground text-sm">
        None running. Turn them on from a channel's messages; counter changes arrive as
        newsletter.message webhooks.
      </p>
    )

  return (
    <>
      {live.error && !live.isFetchNextPageError && (
        <p role="alert" className="text-destructive text-sm">
          {toApiError(live.error).message}
        </p>
      )}
      {unnamed && followed.isError && (
        <div role="alert" className="text-destructive text-sm">
          Could not load channel names. {toApiError(followed.error).message}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={followed.isFetching}
            onClick={() => {
              if (followed.isFetchNextPageError) void followed.fetchNextPage()
              else void followed.refetch()
            }}
          >
            Retry names
          </Button>
        </div>
      )}
      <ul className="flex flex-col divide-y">
        {items.map((item) => (
          <LiveUpdateRow
            key={item.newsletter_id}
            item={item}
            name={names.get(item.newsletter_id)}
          />
        ))}
      </ul>
      <ListMore query={live} />
    </>
  )
}

function LiveUpdateRow({ item, name }: { item: LiveUpdatesSubscription; name?: string }) {
  const stop = useStopLiveUpdates()

  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        {name && <p className="truncate font-medium">{name}</p>}
        <IdText value={item.newsletter_id.split('@')[0]} />
        <p className="text-muted-foreground text-xs">
          Renewed {formatDate(item.renewed_at)} · expires {formatDate(item.expires_at)}
        </p>
        {item.last_error && <p className="text-destructive text-xs">{item.last_error}</p>}
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={stop.isPending}
        onClick={() => stop.mutate(item.newsletter_id)}
      >
        {stop.isPending && <Loader2 className="size-4 animate-spin" />}
        Stop
      </Button>
    </li>
  )
}
