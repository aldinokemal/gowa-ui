import { useEffect, useState } from 'react'
import { AudioLines, Circle, Download, Square, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { controlCallMedia, getCallRecording, type VoiceStatus, type MediaAction } from '@/api/call'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toApiError } from '@/lib/api-error'
import { useConnection } from '@/stores/connection'
import { useDeviceStore } from '@/stores/device'

const prompts = {
  play: {
    title: 'Play audio to the caller',
    description:
      'Choose a WAV or MP3 up to 8 MiB and 2 minutes. It replaces your microphone until playback stops.',
    button: 'Play audio',
  },
  start_recording: {
    title: 'Record both sides?',
    description:
      'Confirm that everyone on this call agrees. Recording stops after 5 minutes or when the call ends. Download the WAV within 10 minutes, before reloading or switching devices.',
    button: 'Everyone agrees. Start recording',
  },
  discard_recording: {
    title: 'Delete this recording?',
    description: 'This removes the temporary WAV from the server. You cannot recover it.',
    button: 'Delete recording',
  },
}

interface Props {
  device: string
  connectionId: string
  call: VoiceStatus
  token: string
  refresh: () => Promise<unknown>
}

export function CallMedia({ device, connectionId, call, token, refresh }: Props) {
  const [dialog, setDialog] = useState<keyof typeof prompts | null>(null)
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const ended = call.state === 'ended'
  const current = () =>
    useConnection.getState().connectionId === connectionId &&
    useDeviceStore.getState().selectedDeviceId === device
  const close = () => {
    setDialog(null)
    setFile(undefined)
  }
  useEffect(() => {
    if (!call.recording_ready) return
    const timer = window.setTimeout(() => void refresh(), 600_000)
    return () => window.clearTimeout(timer)
  }, [call.recording_ready, refresh])

  const run = async (action: MediaAction | 'download') => {
    if (!current() || busy || !call.call_id) return
    setBusy(true)
    try {
      if (action === 'download') {
        const blob = await getCallRecording(device, call.call_id, token)
        if (!current()) return
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = 'voice-call.wav'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
      } else {
        await controlCallMedia(
          device,
          call.call_id,
          token,
          action,
          action === 'play' ? file : undefined,
        )
      }
      close()
    } catch (error) {
      if (current()) toast.error(toApiError(error).message)
    } finally {
      if (current()) await refresh()
      setBusy(false)
    }
  }

  const prompt = dialog && prompts[dialog]
  const buttons = (
    <>
      {!ended && (
        <Button
          variant="outline"
          className="cursor-pointer"
          disabled={busy}
          onClick={() => (call.playing ? void run('stop_playback') : setDialog('play'))}
        >
          {call.playing ? <Square /> : <AudioLines />}
          {call.playing ? 'Stop playback' : 'Play audio'}
        </Button>
      )}
      {call.recording_ready ? (
        <>
          <Button
            variant="outline"
            className="cursor-pointer"
            disabled={busy}
            onClick={() => void run('download')}
          >
            <Download />
            Download WAV
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="cursor-pointer"
            disabled={busy}
            aria-label="Delete recording"
            onClick={() => setDialog('discard_recording')}
          >
            <Trash2 />
          </Button>
        </>
      ) : (
        !ended &&
        call.state !== 'calling' && (
          <Button
            variant={call.recording ? 'destructive' : 'outline'}
            className="cursor-pointer"
            disabled={busy}
            onClick={() =>
              call.recording ? void run('stop_recording') : setDialog('start_recording')
            }
          >
            <Circle className="size-3 fill-current text-red-500" />
            {call.recording ? 'Stop recording' : call.video ? 'Record audio' : 'Record'}
          </Button>
        )
      )}
      {dialog && prompt && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) close()
          }}
        >
          <DialogContent showCloseButton={!busy}>
            <DialogHeader>
              <DialogTitle>
                {call.video && dialog === 'start_recording'
                  ? 'Record audio from both sides?'
                  : prompt.title}
              </DialogTitle>
              <DialogDescription>{prompt.description}</DialogDescription>
            </DialogHeader>
            {dialog === 'play' && (
              <Input
                aria-label="Audio file"
                type="file"
                disabled={busy}
                accept=".mp3,.wav,audio/mpeg,audio/wav"
                onChange={(e) => setFile(e.target.files?.[0])}
              />
            )}
            <DialogFooter>
              <Button variant="outline" className="cursor-pointer" disabled={busy} onClick={close}>
                Cancel
              </Button>
              <Button
                variant={dialog === 'play' ? 'default' : 'destructive'}
                className="cursor-pointer"
                disabled={busy || (dialog === 'play' && !file)}
                onClick={() => void run(dialog)}
              >
                {busy ? 'Working…' : prompt.button}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
  if (!ended) return buttons
  return (
    <div className="bg-card border-b px-4 py-3">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
        <span role="status" className="mr-auto text-sm">
          Call ended. Download your recording within 10 minutes, before the next call.
        </span>
        {buttons}
      </div>
    </div>
  )
}
