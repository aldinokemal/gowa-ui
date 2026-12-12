import { requireDeviceId } from '@/lib/connection-guard'
import { useDeferredValue, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, LogOut, RefreshCw, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { leaveGroup, listMyGroups, type MyGroup } from '@/api/group'
import { EmptyState } from '@/components/shared/empty-state'
import { IdText } from '@/components/shared/id-text'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { toApiError } from '@/lib/api-error'
import { useListPages } from '@/hooks/use-list-pages'
import { ListMore } from '@/components/shared/list-more'
import { formatDate } from '@/lib/format'

/** Strip the @server suffix from a JID for compact display. */
function shortId(jid: string): string {
  return jid.split('@')[0]
}

export function GroupDirectory({ onSelect }: { onSelect: (group: MyGroup) => void }) {
  const deviceId = useSelectedDevice()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [leaveTarget, setLeaveTarget] = useState<MyGroup | null>(null)

  const term = useDeferredValue(search.trim())
  const all = useListPages({
    queryKey: ['groups', deviceId],
    queryFn: (offset) => listMyGroups(requireDeviceId(deviceId), offset),
    enabled: !!deviceId,
  })
  const paged = all.data?.pages[0]?.pagination !== undefined
  const matches = useListPages({
    queryKey: ['groups', deviceId, term],
    queryFn: (offset) => listMyGroups(requireDeviceId(deviceId), offset, term),
    enabled: !!deviceId && paged && !!term,
  })
  const list = paged && term ? matches : all
  const { isLoading, isFetching, error, refetch } = list
  const needle = term.toLowerCase()
  const groups =
    !paged && needle
      ? list.rows.filter(
          (group) =>
            group.name.toLowerCase().includes(needle) || group.jid.toLowerCase().includes(needle),
        )
      : list.rows

  const leave = useMutation({
    mutationFn: leaveGroup,
    onSuccess: () => {
      toast.success(`Left ${leaveTarget?.name || 'group'}`)
      setLeaveTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
    },
    onError: (mutationError) => toast.error(toApiError(mutationError).message),
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input
            className="pl-8"
            placeholder="Search groups by name or ID"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? 'size-4 animate-spin' : 'size-4'} />
          Refresh
        </Button>
      </div>

      {error && !list.isFetchNextPageError && (
        <Card className="border-destructive/50">
          <CardContent className="text-destructive py-4 text-sm">
            Failed to load groups: {toApiError(error).message}
          </CardContent>
        </Card>
      )}

      {isLoading && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      )}

      {list.data && !term && groups.length === 0 && (
        <EmptyState
          icon={Users}
          title="No groups yet"
          hint="Create a group or join one with an invite link."
        />
      )}

      {list.data && term && groups.length === 0 && (
        <EmptyState icon={Search} title="No matches" hint={`Nothing matches "${search}".`} />
      )}

      {groups.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {groups.map((group) => (
            <Card key={group.jid} className="card-lift cursor-pointer gap-0 py-0">
              <CardContent
                className="flex items-center gap-3 p-4"
                onClick={() => onSelect(group)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(group)
                  }
                }}
              >
                <div className="bg-accent font-heading text-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-full font-semibold">
                  {(group.name || '#').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{group.name || shortId(group.jid)}</p>
                  <IdText value={shortId(group.jid)} />
                  <p className="text-muted-foreground text-xs">
                    {group.participant_count} participant{group.participant_count === 1 ? '' : 's'}{' '}
                    · {formatDate(group.created_at)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Leave ${group.name || 'group'}`}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={(event) => {
                    event.stopPropagation()
                    setLeaveTarget(group)
                  }}
                >
                  <LogOut className="size-4" />
                </Button>
                <ChevronRight className="text-muted-foreground size-4 shrink-0" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ListMore query={list} />

      <AlertDialog open={!!leaveTarget} onOpenChange={(open) => !open && setLeaveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {leaveTarget?.name || 'this group'}?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be removed from the group. To rejoin you will need a new invite.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (leaveTarget) leave.mutate({ group_id: leaveTarget.jid })
              }}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
