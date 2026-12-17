import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { createNewsletter } from '@/api/newsletter'
import { IdText } from '@/components/shared/id-text'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useActionMutation } from '@/hooks/use-action-mutation'

export function CreateChannelForm({ deviceId }: { deviceId: string }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const queryClient = useQueryClient()
  const create = useActionMutation(
    () =>
      createNewsletter(
        { name: name.trim(), description: description.trim() || undefined },
        deviceId,
      ),
    {
      successMessage: 'Channel created',
      onSuccess: () => {
        setName('')
        setDescription('')
        void queryClient.invalidateQueries({ queryKey: ['newsletters', deviceId] })
      },
    },
  )

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim() && !create.isPending) create.mutate()
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="channel-name">Channel name</Label>
        <Input
          id="channel-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          disabled={create.isPending}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="channel-description">Description (optional)</Label>
        <Textarea
          id="channel-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={create.isPending}
        />
      </div>
      <Button type="submit" className="self-start" disabled={!name.trim() || create.isPending}>
        {create.isPending && <Loader2 className="size-4 animate-spin" />}
        Create channel
      </Button>
      {create.data && (
        <div role="status">
          Created channel <IdText value={create.data.id} />
        </div>
      )}
    </form>
  )
}
