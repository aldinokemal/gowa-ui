import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { changeAbout, changePushName } from '@/api/user'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionMutation } from '@/hooks/use-action-mutation'

export function ProfileTextForm({ about = false }: { about?: boolean }) {
  const field = about ? 'About' : 'push name'
  const id = about ? 'profile-about' : 'push-name'
  const [text, setText] = useState('')
  const tooLong = about && Array.from(text.trim()).length > 139
  const queryClient = useQueryClient()

  const mutation = useActionMutation(about ? changeAbout : changePushName, {
    successMessage: about ? 'About updated' : 'Push name updated',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['devices'] })
    },
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!tooLong && text.trim()) mutation.mutate(about ? text.trim() : text)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>New {field}</Label>
        <Input
          id={id}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? 'about-error' : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
          placeholder={about ? 'Available on weekdays' : 'Your display name'}
          required
        />
        {tooLong && (
          <p id="about-error" role="alert" className="text-destructive text-sm">
            About must be 139 characters or fewer.
          </p>
        )}
      </div>
      <Button
        type="submit"
        disabled={mutation.isPending || !text.trim() || tooLong}
        className="self-start"
      >
        {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
        Update {field}
      </Button>
    </form>
  )
}
