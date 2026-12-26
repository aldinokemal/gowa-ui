import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Delete,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  Video,
  VideoOff,
} from 'lucide-react'
import { toast } from 'sonner'
import { create } from 'zustand'
import {
  answerVoiceCall,
  callStatus,
  hangupVoiceCall,
  rejectCall,
  startVoiceCall,
  voiceStatus,
  type VoiceStatus,
} from '@/api/call'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAppInfo } from '@/hooks/use-app-info'
import { useSelectedDevice } from '@/hooks/use-device-guard'
import { useDevices, useSelectedDeviceLocked } from '@/hooks/use-devices'
import { toApiError } from '@/lib/api-error'
import { onWsEvent } from '@/lib/events'
import { scopedQueryKey, trackedQueryFn } from '@/lib/private-query'
import { cn } from '@/lib/utils'
import { useWsStore } from '@/lib/ws'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'
import { BrowserAudio } from './browser-audio'
import { BrowserVideo, cameraConstraints, videoUnavailable } from './browser-video'
import { VideoStage } from './video-stage'
import { CallMedia } from './call-media'

// The header, Calls tab and direct chats all open the same dialer.
const useDialer = create<{ target: string | null; busy: boolean }>(() => ({
  target: null,
  busy: false,
}))
const dismiss = () => useDialer.setState({ target: null })

export function CallButton({ target = '', label }: { target?: string; label?: string }) {
  const { data: info } = useAppInfo()
  const device = useSelectedDevice()
  const busy = useDialer((state) => state.busy)
  const locked = useSelectedDeviceLocked()
  if (
    !info?.voice_calls ||
    !device ||
    locked ||
    (target && !/^\d+@(s\.whatsapp\.net|lid)$/.test(target))
  )
    return null
  const title =
    label ?? (target ? 'Call this contact' : info.video_calls ? 'New call' : 'New voice call')
  return (
    <Button
      type="button"
      className="cursor-pointer"
      variant={label ? 'default' : 'outline'}
      size={label ? 'default' : 'icon-sm'}
      title={title}
      aria-label={title}
      disabled={busy}
      onClick={() => useDialer.setState({ target })}
    >
      <Phone />
      {label}
    </Button>
  )
}

export function VoicePhone() {
  const { data: info, dataUpdatedAt, refetch } = useAppInfo()
  const state = info?.voip?.state
  const loading = state === 'checking' || state === 'downloading'
  const check = loading ? dataUpdatedAt : 0
  useEffect(() => {
    if (!loading && state !== 'failed') return
    // A failed worker gets one server-side recovery probe.
    const timer = window.setTimeout(() => void refetch(), loading ? 1500 : 7000)
    return () => window.clearTimeout(timer)
  }, [state, refetch, check, loading])
  const device = useSelectedDevice()
  const connectionId = useConnection((state) => state.connectionId)
  const locked = useSelectedDeviceLocked()
  if (!info?.voice_calls || !device || !connectionId || locked !== false) return null
  return (
    <PhoneSession
      key={JSON.stringify([connectionId, device])}
      device={device}
      connectionId={connectionId}
      mediaControl={!!info.call_media}
      videoCalls={info.video_calls === true}
    />
  )
}

function ongoing(status?: VoiceStatus) {
  return !!status?.call_id && status.state !== 'idle' && status.state !== 'ended'
}

// An empty ID represents the outgoing dialer while waiting for permission.
function preparingCall(id: string, status: VoiceStatus | undefined, target: string | null) {
  return id
    ? status?.state === 'ringing' && status.call_id === id
    : !ongoing(status) && target !== null
}

function displayNumber(value: string) {
  return value.replace(/@s\.whatsapp\.net$/, '')
}

// Keep the same canvas, preview and controls mounted across size changes.
// Fullscreen the document so portalled playback and recording dialogs stay visible.
function useVideoSize(video: BrowserVideo | undefined) {
  const [expanded, setExpanded] = useState(false)
  const requested = useRef(false)
  const panel = useRef<HTMLElement>(null)
  const maximized = !!video && expanded

  useEffect(() => {
    if (!maximized) return
    // Leave portalled dialogs outside the app root interactive.
    const hidden: HTMLElement[] = []
    for (
      let el = panel.current;
      el?.parentElement && el.parentElement !== document.body;
      el = el.parentElement
    ) {
      for (const sibling of Array.from(el.parentElement.children)) {
        if (sibling instanceof HTMLElement && sibling !== el && !sibling.inert) {
          sibling.inert = true
          hidden.push(sibling)
        }
      }
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const restore = () => {
      if (requested.current && !document.fullscreenElement) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('[role="dialog"]')
      )
        setExpanded(false)
    }
    document.addEventListener('fullscreenchange', restore)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', restore)
      window.removeEventListener('keydown', escape)
      for (const el of hidden) el.inert = false
      document.body.style.overflow = previousOverflow
      if (requested.current && document.fullscreenElement === document.documentElement) {
        void document.exitFullscreen().catch(() => {})
      }
      requested.current = false
    }
  }, [maximized])

  useEffect(() => {
    if (!video) setExpanded(false)
  }, [video])

  async function toggle() {
    setExpanded(!maximized)
    if (maximized || !document.fullscreenEnabled || document.fullscreenElement) return
    requested.current = true
    try {
      await document.documentElement.requestFullscreen()
      // The call may have ended while the browser was entering fullscreen.
      if (!requested.current && document.fullscreenElement === document.documentElement)
        await document.exitFullscreen()
    } catch {
      // The in-page layout still fills the viewport when fullscreen is denied.
      requested.current = false
    }
  }

  return { maximized, toggle, panel }
}

function PhoneSession({
  device,
  connectionId,
  mediaControl,
  videoCalls,
}: {
  device: string
  connectionId: string
  mediaControl: boolean
  videoCalls: boolean
}) {
  const target = useDialer((state) => state.target)
  const { rows } = useDevices()
  const deviceName = rows.find((row) => row.id === device)?.display_name || device
  const ws = useWsStore((state) => state.status)
  const client = useQueryClient()
  const queryKey = scopedQueryKey(['voice-call', device], connectionId)
  const {
    data: call,
    error,
    refetch,
  } = useQuery<VoiceStatus>({
    queryKey,
    queryFn: trackedQueryFn(connectionId, () => voiceStatus(device)),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (ongoing(q.state.data) ? 1000 : ws !== 'connected' ? 5000 : false),
    refetchIntervalInBackground: true,
  })
  const session = useRef<{ audio: BrowserAudio; video?: BrowserVideo; preparing?: string } | null>(
    null,
  )
  const stopMedia = useCallback(() => {
    session.current?.video?.close()
    session.current?.audio.close()
    session.current = null
  }, [])
  const [videoProblem, setVideoProblem] = useState('Checking video support…')
  const [cameraOn, setCameraOn] = useState(false)
  const [pending, setPending] = useState(false)
  const [muted, setMuted] = useState(false)
  const [mediaGrant, setMediaGrant] = useState<{ id: string; token: string } | null>(null)
  const [owned, setOwned] = useState<{ id: string; video?: BrowserVideo } | null>(null)
  const [problem, setProblem] = useState('')
  const ringing = call?.state === 'ringing'
  const live = ongoing(call)
  const current = () =>
    useConnection.getState().connectionId === connectionId &&
    useDeviceStore.getState().selectedDeviceId === device

  useEffect(() => {
    if (!videoCalls) return
    let active = true
    void videoUnavailable().then((reason) => {
      if (active) setVideoProblem(reason)
    })
    return () => {
      active = false
    }
  }, [videoCalls])

  useEffect(() => {
    if (error)
      void client.invalidateQueries({ queryKey: scopedQueryKey(['app-info'], connectionId) })
  }, [error, client, connectionId])

  useEffect(() => {
    const stop = () => {
      stopMedia()
      useDialer.setState({ target: null, busy: false })
    }
    window.addEventListener('pagehide', stop)
    const off = onWsEvent((event) => {
      if (
        event.code === 'CALL_INCOMING' ||
        event.code === 'LIST_DEVICES' ||
        event.code === 'LOGIN_SUCCESS'
      )
        void refetch()
    })
    return () => {
      window.removeEventListener('pagehide', stop)
      off()
      stop()
    }
  }, [refetch, stopMedia])

  useEffect(() => {
    if (target !== null) {
      setProblem('')
      void refetch()
    }
  }, [target, refetch])

  useEffect(() => {
    useDialer.setState({ busy: live })
    // Permission prompts can outlive the offer or dialer that opened them.
    const preparing = session.current?.preparing
    if (preparing !== undefined && !preparingCall(preparing, call, target)) {
      stopMedia()
      setPending(false)
    }
    if (live && target !== null) dismiss()
    if (owned && (call?.call_id !== owned.id || !live)) {
      stopMedia()
      setOwned(null)
    }
  }, [live, call, owned, target, stopMedia])

  const mine = !!owned && call?.call_id === owned.id
  const video = mine ? owned.video : undefined
  const { maximized, toggle, panel } = useVideoSize(video)
  useEffect(() => {
    video?.allowSend(call?.state === 'connecting' || call?.state === 'active')
  }, [video, call?.state])

  const begin = async (number: string | undefined, withVideo: boolean) => {
    if (pending || session.current || !current() || (withVideo && (!videoCalls || videoProblem)))
      return
    const incoming = ringing ? call.call_id : undefined
    if (incoming ? number !== undefined || !!call?.video !== withVideo : !number || live) return
    const audio = new BrowserAudio()
    session.current = { audio, preparing: incoming ?? '' }
    const active = () => current() && session.current?.audio === audio
    setProblem('')
    setPending(true)
    setMuted(false)
    setCameraOn(withVideo)
    let granted: string | undefined
    try {
      // Request the camera and mic together, only after an explicit video action.
      const camera = await audio.prepare(withVideo ? cameraConstraints : undefined)
      if (!active()) return audio.close()
      const latest = client.getQueryData<VoiceStatus>(queryKey)
      if (!preparingCall(incoming ?? '', latest, useDialer.getState().target))
        throw new Error('The call has already ended.')
      // Once the POST starts, polling may already see our own outgoing call.
      session.current = { audio }
      const grant = incoming
        ? await answerVoiceCall(device, incoming, mediaControl, withVideo)
        : await startVoiceCall(device, number!, mediaControl, withVideo)
      if (!active()) return audio.close()
      const { audio_token, media_token, video_token } = grant
      const status = callStatus(grant)
      if (!status.call_id || !ongoing(status)) throw new Error('The call has already ended.')
      granted = status.call_id
      if (!audio_token || !!status.video !== withVideo || (withVideo && !video_token))
        throw new Error('The server did not authorize the requested call media.')
      await client.cancelQueries({ queryKey })
      if (!active()) return audio.close()
      const cameraVideo = withVideo ? new BrowserVideo(camera) : undefined
      session.current = { audio, video: cameraVideo }
      client.setQueryData(queryKey, status)
      setMediaGrant(media_token ? { id: status.call_id, token: media_token } : null)
      setOwned({ id: status.call_id, video: cameraVideo })
      dismiss()
      const disconnected = (message?: string) => {
        if (!active()) return
        stopMedia()
        setOwned(null)
        if (message) toast.error(message)
        void refetch()
      }
      audio.connect(device, status.call_id, audio_token, (connected) => {
        disconnected(
          connected ? undefined : 'Could not connect call audio. Check the WebSocket connection.',
        )
      })
      if (cameraVideo && video_token) {
        cameraVideo.connect(device, status.call_id, video_token, disconnected)
      }
    } catch (err) {
      audio.close()
      if (!active()) return
      stopMedia()
      setPending(false)
      setOwned(null)
      if (granted) void hangupVoiceCall(device, granted).catch(() => refetch())
      const text =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? withVideo
            ? 'Allow camera and microphone access in your browser, then try again.'
            : 'Allow microphone access in your browser, then try again.'
          : toApiError(err).message
      setProblem(text)
      if (incoming || useDialer.getState().target === null) toast.error(text)
      void refetch()
    } finally {
      if (active()) setPending(false)
    }
  }
  const end = async () => {
    if (!current() || !call?.call_id || pending) return
    setPending(true)
    session.current?.audio.mute(true)
    video?.enableCamera(false)
    try {
      if (ringing && call.peer_jid)
        await rejectCall({ caller_jid: call.peer_jid, call_id: call.call_id, deviceId: device })
      else await hangupVoiceCall(device, call.call_id)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      stopMedia()
      if (current()) {
        setOwned(null)
        setPending(false)
        void refetch()
      }
    }
  }
  const controls =
    call && mediaGrant && mediaGrant.id === call.call_id ? (
      <CallMedia
        key={mediaGrant.id}
        device={device}
        connectionId={connectionId}
        call={call}
        token={mediaGrant.token}
        refresh={refetch}
      />
    ) : null
  return (
    <>
      {target !== null && !live && (
        <Dialer
          initial={target}
          videoCalls={videoCalls}
          videoProblem={videoProblem}
          device={deviceName}
          pending={pending}
          problem={problem || (error ? toApiError(error).message : '')}
          onDial={begin}
        />
      )}
      {call?.state === 'ended' && call.recording_ready && controls}
      {live && call && (
        <section
          ref={panel}
          aria-label={call.video ? 'Video call' : 'Voice call'}
          className={
            maximized
              ? 'dark text-foreground fixed inset-0 z-50 flex flex-col overflow-hidden bg-zinc-950'
              : 'bg-card sticky top-0 z-40 max-h-[90dvh] overflow-y-auto border-b px-4 py-3 shadow-xs'
          }
        >
          {video && (
            <VideoStage
              video={video}
              cameraOn={cameraOn}
              calling={call.state === 'calling'}
              maximized={maximized}
              onToggleSize={toggle}
            />
          )}
          <div
            className={cn(
              'mx-auto flex w-full flex-wrap items-center justify-between gap-3',
              maximized
                ? 'shrink-0 border-t border-white/10 bg-zinc-900 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6'
                : 'max-w-5xl',
            )}
          >
            <div className={cn('flex min-w-0 items-center gap-3', maximized && 'md:flex-1')}>
              <div className="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-full">
                {call.video ? (
                  <Video className="size-5" />
                ) : ringing ? (
                  <PhoneIncoming className="size-5 motion-safe:animate-pulse" />
                ) : call.state === 'calling' ? (
                  <PhoneOutgoing className="size-5" />
                ) : (
                  <PhoneCall className="size-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {displayNumber(call.peer_jid || 'WhatsApp call')}
                </div>
                <p className="text-muted-foreground truncate text-sm" role="status">
                  {ringing
                    ? call.video
                      ? 'Incoming video call'
                      : 'Incoming voice call'
                    : !mine
                      ? 'Call on another client'
                      : call.state === 'calling'
                        ? 'Calling…'
                        : call.state === 'connecting'
                          ? call.video
                            ? 'Connecting video…'
                            : 'Connecting audio…'
                          : 'In call'}
                  {mine && call.state === 'active' && <Duration />} · {deviceName}
                </p>
                {ringing && call.video && (
                  <p className="text-muted-foreground text-xs">
                    {!videoCalls
                      ? 'Video is unavailable on this server.'
                      : videoProblem ||
                        'Experimental · Answering shares your camera and microphone.'}
                  </p>
                )}
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {mine && controls}
              {ringing && (
                <Button
                  className="cursor-pointer"
                  disabled={pending || (!!call.video && (!videoCalls || !!videoProblem))}
                  onClick={() => void begin(undefined, !!call.video)}
                >
                  {pending ? (
                    <Loader2 className="animate-spin" />
                  ) : call.video ? (
                    <Video />
                  ) : (
                    <Phone />
                  )}
                  {call.video ? 'Answer video' : 'Answer'}
                </Button>
              )}
              {video && (
                <Button
                  className="cursor-pointer"
                  variant="outline"
                  aria-pressed={cameraOn}
                  disabled={pending}
                  onClick={() => {
                    video.enableCamera(!cameraOn)
                    setCameraOn(!cameraOn)
                  }}
                >
                  {cameraOn ? <VideoOff /> : <Video />}
                  {cameraOn ? 'Turn camera off' : 'Turn camera on'}
                </Button>
              )}
              {mine && (
                <Button
                  className="cursor-pointer"
                  variant="outline"
                  aria-pressed={muted}
                  disabled={pending}
                  onClick={() => {
                    session.current?.audio.mute(!muted)
                    setMuted(!muted)
                  }}
                >
                  {muted ? <MicOff /> : <Mic />}
                  {muted ? 'Unmute' : 'Mute'}
                </Button>
              )}
              {(mine || ringing) && (
                <Button
                  className="cursor-pointer"
                  variant="destructive"
                  disabled={pending}
                  onClick={() => void end()}
                >
                  <PhoneOff />
                  {ringing ? 'Decline' : 'End call'}
                </Button>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  )
}

function Duration() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000,
    )
    return () => window.clearInterval(timer)
  }, [])
  return (
    <span className="ml-2 tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0']
const letters = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ']
function Dialer({
  initial,
  videoCalls,
  videoProblem,
  device,
  pending,
  problem,
  onDial,
}: {
  initial: string
  videoCalls: boolean
  videoProblem: string
  device: string
  pending: boolean
  problem: string
  onDial: (target: string, video: boolean) => void
}) {
  const [number, setNumber] = useState(displayNumber(initial))
  const target = number.replace(/[\s()-]/g, '')
  const valid = /^(\+?[1-9]\d{4,14}(@s\.whatsapp\.net)?|[1-9]\d{0,19}@lid)$/.test(target)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) dismiss()
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-1rem)] gap-5 overflow-y-auto p-5 sm:max-w-[340px] sm:p-6"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle className="text-xl">{videoCalls ? 'New call' : 'Voice call'}</DialogTitle>
          <DialogDescription className="truncate">Calling from {device}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) onDial(target, false)
          }}
        >
          <Input
            type="tel"
            aria-label="Phone number"
            placeholder="+62 812 3456 7890"
            autoComplete="off"
            value={number}
            disabled={pending}
            onChange={(e) => setNumber(e.target.value)}
            className="h-12 text-center font-medium tabular-nums md:text-xl"
          />
          <div className="grid grid-cols-3 justify-items-center gap-2">
            {digits.map((digit, i) => (
              <Button
                key={digit}
                type="button"
                variant="secondary"
                aria-label={digit}
                className="h-12 w-full max-w-[4.75rem] cursor-pointer flex-col gap-0 rounded-full text-xl"
                disabled={pending}
                onClick={() => setNumber((n) => n + digit)}
              >
                {digit}
                {letters[i] && (
                  <span
                    className="text-muted-foreground text-[9px] font-semibold tracking-widest"
                    aria-hidden
                  >
                    {letters[i]}
                  </span>
                )}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              aria-label="Delete last digit"
              className="h-12 w-16 cursor-pointer"
              disabled={!number || pending}
              onClick={() => setNumber((n) => n.slice(0, -1))}
            >
              <Delete className="size-5" />
            </Button>
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={!valid || pending}
              className="h-11 flex-1 cursor-pointer rounded-full text-base"
            >
              {pending ? <Loader2 className="animate-spin" /> : <Phone />}
              {pending ? 'Preparing call…' : videoCalls ? 'Voice' : 'Call'}
            </Button>
            {videoCalls && !pending && (
              <Button
                type="button"
                variant="outline"
                disabled={!valid || !!videoProblem}
                onClick={() => onDial(target, true)}
                className="h-11 flex-1 cursor-pointer rounded-full text-base"
              >
                <Video />
                Video
              </Button>
            )}
          </div>
          {problem ? (
            <p role="alert" className="text-destructive text-sm">
              {problem}
            </p>
          ) : (
            <p className="text-muted-foreground text-center text-xs">
              Include the country code.{' '}
              {videoCalls
                ? videoProblem || 'Experimental video calls use your camera and microphone.'
                : 'Allow microphone access when prompted.'}
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
