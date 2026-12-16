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
  const customPreview = useAppInfo().data?.custom_link_preview === true
  const [preview, setPreview] = useState({
    preview_title: '',
    preview_description: '',
    preview_thumbnail_url: '',
  })
  const [link, setLink] = useState('')
  const [caption, setCaption] = useState('')
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const titleTooLong = customPreview && Array.from(preview.preview_title).length > 512
  const descriptionTooLong = customPreview && Array.from(preview.preview_description).length > 2048
  const payload = {
    phone: jid,
    link,
    caption,
    ...(customPreview && preview),
    ...draft,
  }

  const mutation = useActionMutation(sendLink, {
    successMessage: (r) => (r.schedule_id ? r.status : 'Link sent'),
    onSuccess: (_result, sent) => {
      if (JSON.stringify(sent) !== JSON.stringify(payload)) return
      setLink('')
      setCaption('')
      setPreview({ preview_title: '', preview_description: '', preview_thumbnail_url: '' })
      resetSchedule()
    },
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!titleTooLong && !descriptionTooLong) mutation.mutate(payload)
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
                aria-invalid={titleTooLong}
                onChange={(e) => {
                  setPreview({ ...preview, preview_title: e.target.value })
                }}
              />
            </label>
            <label className="grid gap-1">
              Description
              <Input
                value={preview.preview_description}
                aria-invalid={descriptionTooLong}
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
      {(titleTooLong || descriptionTooLong) && (
        <p role="alert" className="text-destructive text-sm">
          {titleTooLong
            ? 'Preview titles allow up to 512 characters.'
            : 'Preview descriptions allow up to 2048 characters.'}
        </p>
      )}
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel="Send link"
        pending={mutation.isPending}
        disabled={!jid || titleTooLong || descriptionTooLong}
        request={linkRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
