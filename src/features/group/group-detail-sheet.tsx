import { requireDeviceId } from '@/lib/connection-guard'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { IdText } from '@/components/shared/id-text'
import { GroupOverview } from '@/features/group/info-form'
import { InviteLinkForm } from '@/features/group/invite-link-form'
import { ParticipantRequests } from '@/features/group/participant-requests'
import { ParticipantsPanel } from '@/features/group/participants-panel'
import { SetAnnounceForm } from '@/features/group/set-announce-form'
import { SetLockedForm } from '@/features/group/set-locked-form'
import { SetNameForm } from '@/features/group/set-name-form'
import { SetPhotoForm } from '@/features/group/set-photo-form'
import { SetTopicForm } from '@/features/group/set-topic-form'
import { getGroupInfo, type MyGroup } from '@/api/group'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { usePrivateQuery } from '@/lib/private-query'
import { toApiError } from '@/lib/api-error'

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </div>
  )
}

export function GroupDetailSheet({
  group,
  onOpenChange,
}: {
  group: MyGroup | null
  onOpenChange: (open: boolean) => void
}) {
  const groupJid = group?.jid ?? ''
  const device = useSelectedDevice()
  const info = usePrivateQuery({
    queryKey: ['group-info', device, groupJid],
    queryFn: () => getGroupInfo(groupJid, requireDeviceId(device)),
    enabled: !!device && !!groupJid,
  })

  return (
    <Sheet open={!!group} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="truncate pr-8">
            {info.data?.name || group?.name || 'Group'}
          </SheetTitle>
          <SheetDescription asChild>
            <IdText value={groupJid} />
          </SheetDescription>
        </SheetHeader>
        {group && (
          <div className="px-4 pb-6">
            <Tabs
              defaultValue="overview"
              onValueChange={(tab) => {
                if (tab === 'overview' && device) void info.refetch()
              }}
            >
              <TabsList className="w-full">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="participants">Participants</TabsTrigger>
                <TabsTrigger value="settings">Settings</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="flex flex-col gap-6 pt-4">
                <GroupOverview data={info.data} isLoading={info.isLoading} error={info.error} />
                <Separator />
                <SettingsSection title="Invite link">
                  <InviteLinkForm groupJid={groupJid} />
                </SettingsSection>
              </TabsContent>

              <TabsContent value="participants" className="flex flex-col gap-6 pt-4">
                <ParticipantsPanel groupJid={groupJid} />
                <Separator />
                <SettingsSection title="Join requests">
                  <ParticipantRequests groupJid={groupJid} />
                </SettingsSection>
              </TabsContent>

              <TabsContent value="settings" className="flex flex-col gap-6 pt-4">
                {info.isLoading ? (
                  <p className="text-muted-foreground text-sm">Loading group settings…</p>
                ) : (
                  <>
                    {info.error && (
                      <p className="text-destructive text-sm">
                        {toApiError(info.error).message}. Topic and permissions need the group info;
                        name and photo can still be changed.
                      </p>
                    )}
                    <SettingsSection title="Name">
                      <SetNameForm
                        groupJid={groupJid}
                        initialName={info.data?.name ?? group.name}
                      />
                    </SettingsSection>
                    <Separator />
                    {info.data && (
                      <>
                        <SettingsSection title="Topic">
                          <SetTopicForm groupJid={groupJid} initialTopic={info.data.topic} />
                        </SettingsSection>
                        <Separator />
                      </>
                    )}
                    <SettingsSection title="Photo">
                      <SetPhotoForm groupJid={groupJid} />
                    </SettingsSection>
                    {info.data && (
                      <>
                        <Separator />
                        <SettingsSection title="Permissions">
                          <div className="flex flex-col gap-6">
                            <SetAnnounceForm
                              groupJid={groupJid}
                              initialAnnounce={info.data.is_announce}
                            />
                            <SetLockedForm
                              groupJid={groupJid}
                              initialLocked={info.data.is_locked}
                            />
                          </div>
                        </SettingsSection>
                      </>
                    )}
                  </>
                )}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
