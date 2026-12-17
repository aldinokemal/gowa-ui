import { CallButton } from '@/features/call/voice-phone'
import { useAppInfo } from '@/hooks/use-app-info'
import { useConnection } from '@/stores/connection'
import { Compass, Newspaper, PhoneOff } from 'lucide-react'
import { ActionCard } from '@/components/shared/action-card'
import { PageHeader } from '@/components/shared/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CallRejectForm } from '@/features/call/call-reject-form'
import { CreateChannelForm } from '@/features/newsletter/create-channel-form'
import { ChannelDirectory } from '@/features/newsletter/channel-directory'
import { ChannelLookupForm } from '@/features/newsletter/channel-lookup-form'
import { LiveUpdatesList } from '@/features/newsletter/live-updates'
import { NewsletterList } from '@/features/newsletter/newsletter-list'
import { DeviceGuard, useSelectedDevice } from '@/hooks/use-device-guard'

const voiceStatus = {
  disabled: 'Voice calls are disabled on this server.',
  checking: 'Checking the voice plugin…',
  downloading: 'Downloading the voice plugin…',
  available: 'Voice calls available',
  unavailable: 'Voice plugin unavailable. Check the server installation.',
  incompatible: 'This voice plugin is incompatible with the server.',
  failed: 'Voice plugin failed. Check its signature and the server logs.',
}

function VoiceControls() {
  const { data, refetch } = useAppInfo()
  const plugin = data?.voip
  const label = data?.video_calls ? 'New call' : 'New voice call'
  if (!plugin) return <CallButton label={label} />
  return (
    <div className="flex w-full flex-wrap items-center gap-3">
      <CallButton label={label} />
      <span className="text-muted-foreground text-sm" role="status">
        {plugin.available && data.video_calls
          ? 'Voice and experimental video calls available'
          : (voiceStatus[plugin.state] ?? voiceStatus.unavailable)}
        {plugin.available && plugin.version && ` · v${plugin.version}`}
      </span>
      {plugin.enabled &&
        !plugin.available &&
        !['checking', 'downloading'].includes(plugin.state) && (
          <button
            className="text-primary cursor-pointer text-sm underline"
            onClick={() => void refetch()}
          >
            Refresh status
          </button>
        )}
    </div>
  )
}

export default function MiscPage() {
  const device = useSelectedDevice()
  const canManage = useAppInfo().data?.newsletter_management
  const connectionId = useConnection((state) => state.connectionId)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Channels & Calls"
        description="Follow and find channels, read their posts and engagement, and handle calls."
      />

      {!device ? (
        <DeviceGuard />
      ) : (
        <Tabs key={JSON.stringify([connectionId, device])} defaultValue="following">
          <TabsList>
            <TabsTrigger value="following">
              <Newspaper className="size-4" />
              Following
            </TabsTrigger>
            <TabsTrigger value="discover">
              <Compass className="size-4" />
              Discover
            </TabsTrigger>
            <TabsTrigger value="calls">
              <PhoneOff className="size-4" />
              Calls
            </TabsTrigger>
          </TabsList>
          <TabsContent value="following" className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
            <ActionCard title="Newsletters" description="Channels this device follows or owns.">
              <NewsletterList manageDevice={canManage ? device : undefined} />
            </ActionCard>
            <div className="flex flex-col gap-4">
              {canManage && (
                <ActionCard
                  title="Create channel"
                  description="You may need to accept the channel terms in WhatsApp first."
                >
                  <CreateChannelForm deviceId={device} />
                </ActionCard>
              )}
              <ActionCard
                title="Live updates"
                description="Counter subscriptions GOWA keeps renewing until stopped or restarted."
              >
                <LiveUpdatesList />
              </ActionCard>
            </div>
          </TabsContent>
          <TabsContent value="discover" className="grid items-start gap-4 lg:grid-cols-2">
            <ActionCard
              title="Find channels"
              description="Browse WhatsApp's channel directory or search it by name."
            >
              <ChannelDirectory />
            </ActionCard>
            <ActionCard
              title="Look up channel"
              description="Get a channel's details by ID or invite link, without following it."
            >
              <ChannelLookupForm />
            </ActionCard>
          </TabsContent>
          <TabsContent value="calls" className="flex max-w-xl flex-col items-start gap-4">
            <VoiceControls />
            <ActionCard
              title="Reject call"
              description="Reject an incoming call using the caller JID and call ID from the webhook."
            >
              <CallRejectForm />
            </ActionCard>
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
