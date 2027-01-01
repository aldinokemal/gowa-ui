import { useState, type FormEvent } from 'react'
import { imageRequest, sendImage, type MediaQuality } from '@/api/send'
import { FormActions } from '@/components/shared/curl-dialog'
import { FileOrUrlInput, type FileOrUrl } from '@/components/shared/file-or-url-input'
import { ResultPanel } from '@/components/shared/result-panel'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { MediaQualityField } from '@/features/send/media-quality-field'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useRecipientJid } from '@/stores/recipient'
import { ScheduleFields } from '@/features/send/schedule-fields'
import { useScheduleDraft } from '@/features/send/use-schedule-draft'
import { GroupStatusSwitch } from '@/features/send/group-status-switch'
import { sameDraft } from '@/features/send/same-draft'
import { useStatusPost } from '@/features/send/use-status-post'

export function SendImageForm() {
  const jid = useRecipientJid()
  const [source, setSource] = useState<FileOrUrl>({ url: '' })
  const [caption, setCaption] = useState('')
  const [viewOnce, setViewOnce] = useState(false)
  const {
    statusPost,
    canPostToGroup,
    asGroupStatus,
    setAsGroupStatus,
    allowReshare,
    setAllowReshare,
  } = useStatusPost()
  const [quality, setQuality] = useState<MediaQuality>('standard')
  const { draft, patch, reset: resetSchedule } = useScheduleDraft()

  const mutation = useActionMutation(sendImage, {
    successMessage: (r, sent) =>
      r.schedule_id ? r.status : sent.as_group_status ? 'Group status posted' : 'Image sent',
    onSuccess: (_result, sent) => {
      if (!sameDraft(sent, payload)) return
      setSource({ url: '' })
      setCaption('')
      setViewOnce(false)
      setAllowReshare(false)
      setAsGroupStatus(false)
      setQuality('standard')
      resetSchedule()
    },
  })

  const payload = {
    phone: jid,
    file: source.file,
    fileUrl: source.url || undefined,
    caption,
    view_once: viewOnce && !asGroupStatus,
    allow_reshare: allowReshare || undefined,
    as_group_status: asGroupStatus || undefined,
    quality,
    // view_once messages cannot be forwarded per the WhatsApp protocol
    is_forwarded: false,
    ...draft,
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate(payload)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <FileOrUrlInput label="Image" accept="image/*" value={source} onChange={setSource} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="image-caption">Caption</Label>
        <Input
          id="image-caption"
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
      {canPostToGroup && (
        <GroupStatusSwitch checked={asGroupStatus} onCheckedChange={setAsGroupStatus} />
      )}
      {!asGroupStatus && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={viewOnce} onCheckedChange={setViewOnce} />
          View once
        </label>
      )}
      {statusPost && (
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={allowReshare} onCheckedChange={setAllowReshare} />
          Allow resharing
        </label>
      )}
      <MediaQualityField value={quality} onChange={setQuality} />
      <ScheduleFields draft={draft} patch={patch} />
      <FormActions
        submitLabel={asGroupStatus ? 'Post group status' : 'Send image'}
        pending={mutation.isPending}
        disabled={!jid}
        request={imageRequest(payload)}
      />
      <ResultPanel result={mutation.data} />
    </form>
  )
}
