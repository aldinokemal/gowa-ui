import { requireDeviceId } from '@/lib/connection-guard'
import { useEffect } from 'react'
import { listNewsletters, type NewsletterMetadata } from '@/api/newsletter'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { useListPages } from '@/hooks/use-list-pages'

export function channelName(channel: NewsletterMetadata): string {
  return channel.thread_metadata?.name?.text || channel.id.split('@')[0]
}

export function useFollowedNewsletters() {
  const device = useSelectedDevice()
  return useListPages({
    queryKey: ['newsletters', device],
    queryFn: (offset) => listNewsletters(offset, requireDeviceId(device)),
    enabled: !!device,
  })
}

/** A sorted v10 list proves absence only after pagination reaches the target JID. */
export function channelMembership<T>(
  rows: T[],
  hasNext: boolean,
  newsletterId: string,
  id: (row: T) => string,
): boolean | undefined {
  if (rows.some((item) => id(item) === newsletterId)) return true
  const last = rows.at(-1)
  return hasNext && (!last || id(last) < newsletterId) ? undefined : false
}

export function useChannelMembership<T>(
  query: ReturnType<typeof useListPages<T>>,
  newsletterId: string,
  id: (row: T) => string,
) {
  const member = query.data
    ? channelMembership(query.rows, query.hasNextPage, newsletterId, id)
    : undefined
  const { hasNextPage, fetchNextPage, isFetching, isError } = query
  useEffect(() => {
    if (member === undefined && hasNextPage && !isFetching && !isError) {
      void fetchNextPage({ cancelRefetch: false })
    }
  }, [member, hasNextPage, fetchNextPage, isFetching, isError])

  // Loaded rows still answer the question after a failed background refetch.
  return member
}
