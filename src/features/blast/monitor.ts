import type { Query, QueryClient, QueryFunctionContext, QueryKey } from '@tanstack/react-query'
import {
  blastAction,
  getBlast,
  listBlasts,
  listRecipients,
  type Blast,
  type BlastAction,
  type BlastScope,
  type Recipient,
} from '@/api/blast'
import type { ApiError, Pagination, RegistryDevice } from '@/api/types'
import { toApiError } from '@/lib/api-error'

// Login can change the account without changing the alias. Purge can reuse both.
export function blastScope(connectionId: string, slot: RegistryDevice) {
  return {
    connectionId,
    device: slot.id,
    createdAt: slot.created_at,
    account: slot.jid || slot.phone_number,
    senderRef: slot.sender_ref,
  }
}

export interface BlastPageData {
  blasts: Blast[]
  recipients: Recipient[]
  pagination?: Pagination
  error?: ApiError
}

// The POST already has the new summary. Don't wait for a slow recipient page
// to let the operator pause or cancel, or let an older poll undo the action.
export async function runBlastAction(
  client: QueryClient,
  scope: BlastScope,
  id: string,
  action: BlastAction,
) {
  const updated = await blastAction(scope, id, action)
  const filter = { queryKey: ['blasts', scope] }
  await client.cancelQueries(filter)
  client.setQueriesData<BlastPageData>(filter, (page) => {
    if (!page?.blasts.some((blast) => blast.id === id)) return
    return { ...page, blasts: page.blasts.map((blast) => (blast.id === id ? updated : blast)) }
  })
  void client.invalidateQueries(filter)
}

// A confirmed deletion applies to every cached filter and offset, including requests
// still in flight. The read that saw the 404 will return the empty page itself.
export function forgetMissingBlast(
  client: QueryClient,
  scope: BlastScope,
  id: string | undefined,
  error: ApiError,
  current?: QueryKey,
): BlastPageData {
  const missingDevice = error.code === 'DEVICE_NOT_FOUND'
  const { connectionId, device, createdAt } = scope
  const generation = ['blasts', { connectionId, device, createdAt }]
  // Jobs only disappear on slot purge. If the alias was already recreated,
  // the server reports NOT_FOUND for the old job instead of DEVICE_NOT_FOUND.
  const knownJob =
    id &&
    error.code === 'NOT_FOUND' &&
    client
      .getQueriesData<BlastPageData>({ queryKey: generation })
      .some(([, page]) => page?.blasts?.some((blast) => blast.id === id))
  if (knownJob && !missingDevice) {
    const related = { queryKey: generation, predicate: (query: Query) => query.queryKey[2] !== id }
    client.removeQueries({ ...related, type: 'inactive' })
    void client.resetQueries(related)
  }
  const filter = {
    queryKey: missingDevice ? generation : [...generation, id],
    predicate: (query: Query) => query.queryKey !== current,
  }
  const empty = { blasts: [], recipients: [], error }
  client.removeQueries({ ...filter, type: 'inactive' })
  // An action or late response can also invalidate the page currently on screen.
  void client.cancelQueries(filter)
  client.setQueriesData(filter, empty)
  if (missingDevice || knownJob)
    void client.invalidateQueries({ queryKey: ['devices', connectionId] })
  return empty
}

export async function readBlastPage(
  scope: BlastScope,
  id: string | undefined,
  status: string,
  offset: number,
  ctx: QueryFunctionContext,
): Promise<BlastPageData> {
  const { client, queryKey } = ctx
  let blast: Blast | undefined
  try {
    if (!id) {
      const page = await listBlasts(scope, status, offset)
      return { blasts: page.data, recipients: [], pagination: page.pagination }
    }
    // Read rows after the summary so the final poll reflects any finishing send.
    blast = await getBlast(scope, id)
    const page = await listRecipients(scope, id, status, offset)
    return { blasts: [blast], recipients: page.data, pagination: page.pagination }
  } catch (err) {
    const error = toApiError(err)
    if (error.status === 404) {
      // A cancelled poll cannot publish its empty result. Clear its replacement too,
      // even when both requests share a query key.
      return forgetMissingBlast(client, scope, id, error, ctx.signal.aborted ? undefined : queryKey)
    }
    if (!blast) throw err
    const previous = client.getQueryData<BlastPageData>(queryKey)
    return {
      blasts: [blast],
      recipients: previous?.recipients ?? [],
      pagination: previous?.pagination,
      error,
    }
  }
}
