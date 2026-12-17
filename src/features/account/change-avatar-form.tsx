import { useEffect, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { deviceStatus } from '@/api/devices'
import { changeAvatar, removeAvatar } from '@/api/user'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionMutation } from '@/hooks/use-action-mutation'
import { useDevices } from '@/hooks/use-devices'
import { pairedAccount } from '@/features/chat/device-scope'
import { useDeviceStore } from '@/stores/device'

export function ChangeAvatarForm({
  deviceId,
  canRemove,
}: {
  deviceId: string
  canRemove?: boolean
}) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<string>()
  const queryClient = useQueryClient()
  const account = useDevices().rows.find((device) => device.id === deviceId)?.jid
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  const mutation = useActionMutation((image: File) => changeAvatar(image, deviceId), {
    successMessage: 'Avatar updated',
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['device-avatar', deviceId] })
    },
  })

  const remove = useActionMutation(
    async (confirmed: string) => {
      const current = pairedAccount(deviceId, await deviceStatus(deviceId))
      if (confirmed !== current || useDeviceStore.getState().selectedDeviceId !== deviceId) {
        throw new Error('The paired account changed. Review your profile and try again.')
      }
      await removeAvatar(deviceId)
    },
    {
      successMessage: 'Avatar removed',
      onSuccess: () => queryClient.resetQueries({ queryKey: ['device-avatar', deviceId] }),
    },
  )
  const busy = mutation.isPending || remove.isPending
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (file && !busy) mutation.mutate(file)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <p className="text-muted-foreground text-sm">
        Upload a square image (1:1) at least 400×400 to avoid cropping.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="avatar-file">Avatar image</Label>
        <Input
          id="avatar-file"
          type="file"
          accept="image/png,image/jpg,image/jpeg"
          onChange={(event) => {
            const selected = event.target.files?.[0]
            setFile(selected)
            setPreview(selected ? URL.createObjectURL(selected) : undefined)
          }}
        />
      </div>
      {preview && (
        <img src={preview} alt="Preview" className="max-h-64 self-start rounded-md border" />
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !file}>
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Update avatar
        </Button>
        {canRemove && account && (
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  `Remove the WhatsApp profile photo for ${account} (device ${deviceId})?`,
                )
              )
                remove.mutate(account)
            }}
          >
            {remove.isPending && <Loader2 className="size-4 animate-spin" />}
            Remove avatar
          </Button>
        )}
      </div>
    </form>
  )
}
