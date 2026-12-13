import { useEffect, useRef, useState } from 'react'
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
} from 'lucide-react'
import { toast } from 'sonner'
import { create } from 'zustand'
import {
  answerVoiceCall,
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
import { useDevices } from '@/hooks/use-devices'
import { toApiError } from '@/lib/api-error'
import { onWsEvent } from '@/lib/events'
import { scopedQueryKey, trackedQueryFn } from '@/lib/private-query'
import { useWsStore } from '@/lib/ws'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'
import { BrowserAudio } from './browser-audio'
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
  if (!info?.voice_calls || !device || (target && !/^\d+@(s\.whatsapp\.net|lid)$/.test(target)))
    return null
  const title = label ?? (target ? 'Call this contact' : 'New voice call')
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
  if (!info?.voice_calls || !device || !connectionId) return null
  return (
    <PhoneSession
      key={JSON.stringify([connectionId, device])}
      device={device}
      connectionId={connectionId}
      mediaControl={!!info.call_media}
    />
  )
}

function ongoing(status?: VoiceStatus) {
  return !!status?.call_id && status.state !== 'idle' && status.state !== 'ended'
}

function displayNumber(value: string) {
  return value.replace(/@s\.whatsapp\.net$/, '')
}

function PhoneSession({
  device,
  connectionId,
  mediaControl,
}: {
  device: string
  connectionId: string
  mediaControl: boolean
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
  const audio = useRef<BrowserAudio | null>(null)
  const [pending, setPending] = useState(false)
  const [muted, setMuted] = useState(false)
  const [mediaGrant, setMediaGrant] = useState<{ id: string; token: string } | null>(null)
  const [owned, setOwned] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const ringing = call?.state === 'ringing'
  const live = ongoing(call)
  const current = () =>
    useConnection.getState().connectionId === connectionId &&
    useDeviceStore.getState().selectedDeviceId === device

  useEffect(() => {
    if (error)
      void client.invalidateQueries({ queryKey: scopedQueryKey(['app-info'], connectionId) })
  }, [error, client, connectionId])

  useEffect(() => {
    const stop = () => {
      audio.current?.close()
      audio.current = null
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
  }, [refetch])

  useEffect(() => {
    if (target !== null) {
      setProblem('')
      void refetch()
    }
  }, [target, refetch])

  useEffect(() => {
    useDialer.setState({ busy: live })
    if (live && target !== null) dismiss()
    if (owned && (call?.call_id !== owned || !live)) {
      audio.current?.close()
      audio.current = null
      setOwned(null)
    }
  }, [live, call?.call_id, owned, target])

  const begin = async (number?: string) => {
    if (pending || audio.current || !current()) return
    const incoming = ringing ? call.call_id : undefined
    if (!incoming && (!number || live)) return
    const media = new BrowserAudio()
    audio.current = media
    setProblem('')
    setPending(true)
    setMuted(false)
    try {
      // Obtain permission before sending any call control request.
      await media.prepare()
      if (!current() || audio.current !== media) {
        media.close()
        return
      }
      const grant = incoming
        ? await answerVoiceCall(device, incoming, mediaControl)
        : await startVoiceCall(device, number!, mediaControl)
      if (!current() || audio.current !== media) {
        media.close()
        return
      }
      const { audio_token, media_token, ...status } = grant
      if (!status.call_id || !audio_token || !ongoing(status))
        throw new Error('The call has already ended.')
      await client.cancelQueries({ queryKey })
      if (!current() || audio.current !== media) {
        media.close()
        return
      }
      client.setQueryData(queryKey, status)
      setMediaGrant(media_token ? { id: status.call_id, token: media_token } : null)
      setOwned(status.call_id)
      dismiss()
      media.connect(device, status.call_id, audio_token, (connected) => {
        if (audio.current !== media || !current()) return
        audio.current = null
        setOwned(null)
        if (!connected) toast.error('Could not connect call audio. Check the WebSocket connection.')
        void refetch()
      })
    } catch (err) {
      media.close()
      if (audio.current !== media || !current()) return
      audio.current = null
      setOwned(null)
      const text =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser, then try again.'
          : toApiError(err).message
      setProblem(text)
      if (incoming || useDialer.getState().target === null) toast.error(text)
      void refetch()
    } finally {
      if (current()) setPending(false)
    }
  }
  const end = async () => {
    if (!current() || !call?.call_id || pending) return
    setPending(true)
    audio.current?.mute(true)
    try {
      if (ringing && call.peer_jid)
        await rejectCall({ caller_jid: call.peer_jid, call_id: call.call_id, deviceId: device })
      else await hangupVoiceCall(device, call.call_id)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      audio.current?.close()
      audio.current = null
      if (current()) {
        setOwned(null)
        setPending(false)
        void refetch()
      }
    }
  }
  const mine = !!owned && call?.call_id === owned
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
          device={deviceName}
          pending={pending}
          problem={problem || (error ? toApiError(error).message : '')}
          onDial={begin}
        />
      )}
      {call?.state === 'ended' && call.recording_ready && controls}
      {live && call && (
        <section
          aria-label="Voice call"
          className="bg-card sticky top-0 z-40 border-b px-4 py-3 shadow-xs"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-full">
                {ringing ? (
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
                    ? 'Incoming voice call'
                    : !mine
                      ? 'Call on another client'
                      : call.state === 'calling'
                        ? 'Calling…'
                        : call.state === 'connecting'
                          ? 'Connecting audio…'
                          : 'In call'}
                  {mine && call.state === 'active' && <Duration />} · {deviceName}
                </p>
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {mine && controls}
              {ringing && (
                <Button className="cursor-pointer" disabled={pending} onClick={() => void begin()}>
                  {pending ? <Loader2 className="animate-spin" /> : <Phone />}Answer
                </Button>
              )}
              {mine && (
                <Button
                  className="cursor-pointer"
                  variant="outline"
                  aria-pressed={muted}
                  onClick={() => {
                    audio.current?.mute(!muted)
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
  device,
  pending,
  problem,
  onDial,
}: {
  initial: string
  device: string
  pending: boolean
  problem: string
  onDial: (target: string) => void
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
          <DialogTitle className="text-xl">Voice call</DialogTitle>
          <DialogDescription className="truncate">Calling from {device}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) onDial(target)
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
          <Button
            type="submit"
            disabled={!valid || pending}
            className="h-11 cursor-pointer rounded-full text-base"
          >
            {pending ? <Loader2 className="animate-spin" /> : <Phone />}
            {pending ? 'Preparing call…' : 'Call'}
          </Button>
          {problem ? (
            <p role="alert" className="text-destructive text-sm">
              {problem}
            </p>
          ) : (
            <p className="text-muted-foreground text-center text-xs">
              Include the country code. Allow microphone access when prompted.
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
