import type {
  DirectoryResponse,
  NewsletterMessage,
  NewsletterMessagesResponse,
} from '@/api/newsletter'

export const CHANNEL_PAGE_SIZE = 25

export function directoryContinuation(page: DirectoryResponse, cursors: readonly unknown[]) {
  if (!page.has_more) return {}
  if (!page.next_cursor || cursors.includes(page.next_cursor)) {
    return { error: 'The server did not provide a new directory cursor.' }
  }
  return { cursor: page.next_cursor }
}

export function olderMessagesBefore(page: NewsletterMessagesResponse, before?: number) {
  if (!page.data.length) return undefined
  // v9 supplies no marker. A full page can be continued from its oldest numeric ID.
  const next =
    page.next_before ??
    (page.data.length === CHANNEL_PAGE_SIZE
      ? Math.min(...page.data.map((row) => row.server_id))
      : undefined)
  return next && (before === undefined || next < before) ? next : undefined
}

export async function loadVisibleCounters(
  ids: number[],
  fetchPage: (after: number) => Promise<NewsletterMessagesResponse>,
) {
  const wanted = new Set(ids)
  const updated = new Map<number, NewsletterMessage>()
  if (ids.length === 0) return updated
  // Messages are displayed newest first. Both servers require a positive after ID.
  const newest = ids[0]
  let after = Math.max(1, ids[ids.length - 1] - 1)
  while (after < newest) {
    const page = await fetchPage(after)
    if (!page.data.length) break
    for (const message of page.data) {
      if (wanted.has(message.server_id)) updated.set(message.server_id, message)
    }
    const next =
      page.next_after ??
      (page.data.length === CHANNEL_PAGE_SIZE
        ? Math.max(...page.data.map((row) => row.server_id))
        : undefined)
    if (next === undefined) break
    if (next <= after) throw new Error('The server returned a repeated message update position')
    after = next
  }
  return updated
}
