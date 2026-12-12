import { requireDeviceId } from '@/lib/connection-guard'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, X } from 'lucide-react'
import {
  approveParticipantRequests,
  listParticipantRequests,
  rejectParticipantRequests,
} from '@/api/group'
import { Button } from '@/components/ui/button'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { formatDate } from '@/lib/format'
import { toApiError } from '@/lib/api-error'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { useListPages } from '@/hooks/use-list-pages'
import { ListMore } from '@/components/shared/list-more'

/** Strip the @server suffix from a JID for compact display. */
function shortId(jid: string): string {
  return jid.split('@')[0]
}

export function ParticipantRequests({ groupJid }: { groupJid: string }) {
  const [requested, setRequested] = useState(false)
  const device = useSelectedDevice()
  const queryClient = useQueryClient()
  const key = ['group-requests', groupJid, device]
  const list = useListPages({
    queryKey: key,
    queryFn: (offset) => listParticipantRequests(groupJid, requireDeviceId(device), offset),
    enabled: requested && !!device && !!groupJid,
  })

  const decide = useActionMutation(
    ({ action, jid }: { action: 'approve' | 'reject'; jid: string }) =>
      (action === 'approve' ? approveParticipantRequests : rejectParticipantRequests)({
        group_id: groupJid,
        participants: [jid],
      }),
    {
      successMessage: 'Request handled',
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: key })
      },
    },
  )

  const requests = list.data && list.rows
  const pendingJid = decide.isPending ? decide.variables?.jid : undefined

  return (
    <div className="flex flex-col gap-4">
      <Button
        type="button"
        disabled={list.isFetching}
        className="self-start"
        onClick={() => {
          if (requested) void list.refetch()
          else setRequested(true)
        }}
      >
        {list.isFetching && <Loader2 className="size-4 animate-spin" />}
        Load requests
      </Button>
      {list.error && !list.isFetchNextPageError && (
        <p className="text-destructive text-sm">{toApiError(list.error).message}</p>
      )}

      {requests && requests.length === 0 && (
        <p className="text-muted-foreground text-sm">No pending requests.</p>
      )}

      {requests && requests.length > 0 && (
        <ul className="flex flex-col gap-2">
          {requests.map((request) => (
            <li
              key={`${request.jid}/${request.requested_at}`}
              className="flex items-center justify-between gap-2 rounded-md border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {request.display_name || request.phone_number || shortId(request.jid)}
                </p>
                <p className="text-muted-foreground truncate font-mono text-xs">
                  {shortId(request.jid)} · {formatDate(request.requested_at)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ action: 'approve', jid: request.jid })}
                >
                  {pendingJid === request.jid ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Check className="size-4" />
                  )}
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ action: 'reject', jid: request.jid })}
                >
                  <X className="size-4" />
                  Reject
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ListMore query={list} />
    </div>
  )
}
