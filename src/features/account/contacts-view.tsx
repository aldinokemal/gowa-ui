import { listContacts } from '@/api/user'
import { Skeleton } from '@/components/ui/skeleton'
import { toApiError } from '@/lib/api-error'
import { useListPages } from '@/hooks/use-list-pages'
import { ListMore } from '@/components/shared/list-more'

export function ContactsView({ device }: { device: string }) {
  const query = useListPages({
    queryKey: ['contacts', device],
    queryFn: (offset) => listContacts(device, offset),
  })

  if (query.isLoading) return <Skeleton className="h-32" />
  if (query.error && !query.data)
    return <p className="text-destructive text-sm">{toApiError(query.error).message}</p>

  const contacts = query.rows
  if (contacts.length === 0)
    return <p className="text-muted-foreground text-sm">No contacts synced.</p>

  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">
        {query.data?.pages[0]?.pagination?.total ?? contacts.length} contacts
      </p>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
        {contacts.map((contact) => (
          <li
            key={contact.jid}
            className="flex items-center justify-between gap-4 px-3 py-2 text-sm"
          >
            <span className="truncate">{contact.name || '—'}</span>
            <span className="text-muted-foreground font-mono text-xs">
              {contact.jid.split('@')[0]}
            </span>
          </li>
        ))}
      </ul>
      <ListMore query={query} />
    </div>
  )
}
