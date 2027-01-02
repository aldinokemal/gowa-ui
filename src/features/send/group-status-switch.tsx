import { Switch } from '@/components/ui/switch'

export function GroupStatusSwitch({
  checked,
  onCheckedChange,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={checked} onCheckedChange={onCheckedChange} />
        Post as group status
      </label>
      {checked && (
        <p className="text-muted-foreground text-xs">
          Only members of this group can see it, for 24 hours. If only admins can send messages
          here, this account must be an admin.
        </p>
      )}
    </div>
  )
}
