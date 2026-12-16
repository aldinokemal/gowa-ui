import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize, RotateCw, Video, VideoOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { BrowserVideo } from './browser-video'

const stageButton =
  'size-10 cursor-pointer rounded-full bg-black/60 text-white shadow-sm ring-1 ring-white/20 hover:bg-black/85 focus-visible:ring-white [&_svg]:size-5'

interface Props {
  video: BrowserVideo
  cameraOn: boolean
  calling: boolean
  maximized: boolean
  onToggleSize: () => void
}

export function VideoStage({ video, cameraOn, calling, maximized, onToggleSize }: Props) {
  const local = useRef<HTMLVideoElement>(null)
  const remote = useRef<HTMLCanvasElement>(null)
  const [picture, setPicture] = useState(false)
  const [rotated, setRotated] = useState(false)
  useEffect(() => {
    if (local.current && remote.current)
      return video.attach(local.current, remote.current, setPicture)
  }, [video])
  const sizeLabel = maximized ? 'Restore video' : 'Maximize video'
  return (
    <div
      className={cn(
        'relative overflow-hidden bg-zinc-950 text-white',
        maximized
          ? 'min-h-0 flex-1'
          : 'mx-auto mb-3 h-[clamp(10rem,36dvh,25rem)] max-w-5xl rounded-xl',
      )}
    >
      <canvas
        ref={remote}
        className={cn('size-full object-contain', rotated && 'rotate-180')}
        aria-label="Remote video"
        onDoubleClick={onToggleSize}
        hidden={!picture}
      />
      {!picture && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-zinc-300">
          <Video className="size-7 motion-safe:animate-pulse" />
          {calling ? 'Waiting for an answer…' : 'Waiting for video…'}
        </div>
      )}
      <div className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-xs">
        Video · Experimental
      </div>
      <div className="absolute top-3 right-3 z-10 flex gap-2">
        <Button
          type="button"
          size="icon"
          aria-label="Rotate remote video 180°"
          title="Rotate remote video 180°"
          aria-pressed={rotated}
          className={cn(stageButton, 'aria-pressed:bg-white aria-pressed:text-zinc-950')}
          onClick={() => setRotated((value) => !value)}
        >
          <RotateCw />
        </Button>
        <Button
          type="button"
          size="icon"
          aria-label={sizeLabel}
          title={sizeLabel}
          aria-expanded={maximized}
          className={stageButton}
          onClick={onToggleSize}
        >
          {maximized ? <Minimize /> : <Maximize />}
        </Button>
      </div>
      <div className="absolute right-3 bottom-3 grid aspect-video w-[24%] max-w-[min(12rem,32dvh)] place-items-center overflow-hidden rounded-lg bg-zinc-800 shadow-lg ring-1 ring-white/30">
        <video
          ref={local}
          aria-label="Your camera preview"
          muted
          playsInline
          className="absolute inset-0 size-full -scale-x-100 object-cover"
          hidden={!cameraOn}
        />
        {cameraOn ? (
          <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-xs">
            You
          </span>
        ) : (
          <VideoOff className="size-5" aria-label="Camera off" />
        )}
      </div>
    </div>
  )
}
