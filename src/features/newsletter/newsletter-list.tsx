import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, MessageSquareText } from 'lucide-react'
import { setNewsletterMute, unfollowNewsletter, type NewsletterMetadata } from '@/api/newsletter'
import { Button } from '@/components/ui/button'
import { ListMore } from '@/components/shared/list-more'
import { Skeleton } from '@/components/ui/skeleton'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { toApiError } from '@/lib/api-error'
import { ChannelMessagesSheet } from '@/features/newsletter/channel-messages-sheet'
import { useFollowedNewsletters } from '@/features/newsletter/channel'
import { ChannelSummary } from '@/features/newsletter/channel-summary'

export function NewsletterList({ manageDevice }: { manageDevice?: string }) {
  const query = useFollowedNewsletters()
  const { rows: items, isLoading, error } = query
  const [openChannel, setOpenChannel] = useState<NewsletterMetadata | null>(null)

  if (isLoading) return <Skeleton className="h-24" />
  if (error && !items.length)
    return <p className="text-destructive text-sm">{toApiError(error).message}</p>

  if (items.length === 0)
    return <p className="text-muted-foreground text-sm">No newsletters followed.</p>

  return (
    <>
      {error && !query.isFetchNextPageError && (
        <p role="alert" className="text-destructive text-sm">
          {toApiError(error).message}
        </p>
      )}
      <ul className="flex flex-col divide-y">
        {items.map((item) => (
          <FollowedChannel
            manageDevice={manageDevice}
            key={item.id}
            channel={item}
            onOpen={() => setOpenChannel(item)}
          />
        ))}
      </ul>
      <ListMore query={query} />
      <ChannelMessagesSheet
        channel={openChannel}
        onOpenChange={(open) => !open && setOpenChannel(null)}
      />
    </>
  )
}

function FollowedChannel({
  channel,
  onOpen,
  manageDevice,
}: {
  channel: NewsletterMetadata
  onOpen: () => void
  manageDevice?: string
}) {
  const queryClient = useQueryClient()
  const unfollow = useActionMutation(unfollowNewsletter, {
    successMessage: 'Unfollowed newsletter',
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['newsletters'] }),
  })

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <ChannelSummary channel={channel} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onOpen}>
          <MessageSquareText className="size-4" />
          Messages
        </Button>
        {manageDevice && <ChannelNotifications channel={channel} deviceId={manageDevice} />}
        <Button
          variant="outline"
          size="sm"
          disabled={unfollow.isPending}
          onClick={() => unfollow.mutate(channel.id)}
        >
          {unfollow.isPending && <Loader2 className="size-4 animate-spin" />}
          Unfollow
        </Button>
      </div>
    </li>
  )
}

function ChannelNotifications({
  channel,
  deviceId,
}: {
  channel: NewsletterMetadata
  deviceId: string
}) {
  const queryClient = useQueryClient()
  const update = useActionMutation(
    (muted: boolean) => setNewsletterMute(channel.id, muted, deviceId),
    {
      successMessage: 'Channel notifications updated',
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['newsletters', deviceId] }),
    },
  )
  const mute = channel.viewer_metadata?.mute
  // Without viewer metadata either action is valid. Don't infer a mute state.
  return (
    <>
      {mute !== 'on' && (
        <Button
          variant="outline"
          size="sm"
          disabled={update.isPending}
          onClick={() => update.mutate(true)}
        >
          Mute
        </Button>
      )}
      {mute !== 'off' && (
        <Button
          variant="outline"
          size="sm"
          disabled={update.isPending}
          onClick={() => update.mutate(false)}
        >
          Unmute
        </Button>
      )}
    </>
  )
}
