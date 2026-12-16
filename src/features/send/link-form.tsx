import { useAppInfo } from '@/hooks/use-app-info'
import { useState, type FormEvent } from 'react'
import { linkRequest, sendLink } from '@/api/send'
import { FormActions } from '@/components/shared/curl-dialog'
import { ResultPanel } from '@/components/shared/result-panel'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useRecipientJid } from '@/stores/recipient'
import { ScheduleFields } from '@/features/send/schedule-fields'
import { useScheduleDraft } from '@/features/send/use-schedule-draft'

export function SendLinkForm() {
  const jid = useRecipientJid()
  const customPreview = useAppInfo().data?.custom_link_preview
  const [preview, setPreview] = useState({
    preview_title: '',
    preview_description: '',
    preview_thumbnail_url: '',
  })
  const [link, setLink] = useState('')
  const [caption, setCaption] = useState('')
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const mutation = useActionMutation(sendLink, {
    successMessage: (r) => (r.schedule_id ? r.status : 'Link sent'),
    onSuccess: () => {
      setLink('')
      setCaption('')
      setPreview({ preview_title: '', preview_description: '', preview_thumbnail_url: '' })
      resetSchedule()
    },
  })

  const payload = {
    phone: jid,
    link,
    caption,
    ...(customPreview && preview),
    ...draft,
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate(payload)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="link-url">Link</Label>
        <Input
          id="link-url"
          placeholder="https://example.com"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="link-caption">Caption</Label>
        <Input
          id="link-caption"
          required
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
      {customPreview && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Custom preview</summary>
          <p className="text-muted-foreground my-2">
            Leave all fields blank for the automatic preview. Entering any field replaces it.
          </p>
          <div className="grid gap-3">
            <label className="grid gap-1">
              Title
              <Input
                value={preview.preview_title}
                maxLength={512}
                onChange={(e) => {
                  setPreview({ ...preview, preview_title: e.target.value })
                }}
              />
            </label>
            <label className="grid gap-1">
              Description
              <Input
                value={preview.preview_description}
                maxLength={2048}
                onChange={(e) => {
                  setPreview({ ...preview, preview_description: e.target.value })
                }}
              />
            </label>
            <label className="grid gap-1">
              Thumbnail URL
              <Input
                type="url"
                placeholder="https://example.com/image.jpg"
                value={preview.preview_thumbnail_url}
                onChange={(e) => {
                  setPreview({ ...preview, preview_thumbnail_url: e.target.value })
                }}
              />
            </label>
          </div>
        </details>
      )}
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel="Send link"
        pending={mutation.isPending}
        disabled={!jid}
        request={linkRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
