import { isRemoteInsecureHttp } from '@/lib/url'
import { useConnection } from '@/stores/connection'
import { callSocketUrl } from './browser-audio'

const fps = 15
const maxBytes = 180 * 1024
const width = 640
const height = 360
const codec = 'avc1.42E01E' // H.264 constrained baseline, level 3
const encodeConfig: VideoEncoderConfig = {
  codec,
  width,
  height,
  framerate: fps,
  bitrate: 500_000,
  avc: { format: 'annexb' },
  latencyMode: 'realtime',
}
// No AVCDecoderConfigurationRecord. Parameter sets travel in the Annex B stream.
const decodeConfig: VideoDecoderConfig = { codec, optimizeForLatency: true }

export const cameraConstraints: MediaTrackConstraints = {
  facingMode: 'user',
  width: { ideal: width },
  height: { ideal: height },
  frameRate: { ideal: fps, max: fps },
}

// Safe while ringing. This checks browser capabilities without opening a camera.
export async function videoUnavailable(): Promise<string> {
  const { baseUrl } = useConnection.getState()
  if (!window.isSecureContext || !baseUrl || isRemoteInsecureHttp(baseUrl))
    return 'Video calls require HTTPS or localhost.'
  try {
    if (
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof VideoFrame !== 'undefined' &&
      typeof EncodedVideoChunk !== 'undefined'
    ) {
      const [encoder, decoder] = await Promise.all([
        VideoEncoder.isConfigSupported(encodeConfig),
        VideoDecoder.isConfigSupported(decodeConfig),
      ])
      if (encoder.supported && encoder.config?.avc?.format === 'annexb' && decoder.supported)
        return ''
    }
  } catch {
    // Browsers can expose WebCodecs without an H.264 encoder or decoder.
  }
  return 'Video requires a browser with H.264 WebCodecs support.'
}

// One access unit per message. Some peers send SPS and PPS separately before an IDR.
class AnnexB {
  private sps?: Uint8Array<ArrayBuffer>
  private pps?: Uint8Array<ArrayBuffer>

  read(data: Uint8Array<ArrayBuffer>) {
    let start = -1
    let type = 0
    let key = false
    let delta = false
    let hasSps = false
    let hasPps = false
    const finish = (end: number) => {
      if (type === 7) {
        this.sps = data.slice(start, end)
        hasSps = true
      } else if (type === 8) {
        this.pps = data.slice(start, end)
        hasPps = true
      }
    }
    for (let i = 2; i + 1 < data.length; i++) {
      if (data[i] !== 1 || data[i - 1] || data[i - 2]) continue
      const prefix = i >= 3 && data[i - 3] === 0 ? i - 3 : i - 2
      finish(prefix)
      start = prefix
      type = data[++i] & 31
      if (type === 5) key = true
      if (type === 1) delta = true
    }
    finish(data.length)
    if (!key) return delta ? { key, data } : null
    if (hasSps && hasPps) return { key, data }
    if (!this.sps || !this.pps) return null
    const size = this.sps.length + this.pps.length + data.length
    if (size > maxBytes) return null
    const complete = new Uint8Array(size)
    complete.set(this.sps)
    complete.set(this.pps, this.sps.length)
    complete.set(data, this.sps.length + this.pps.length)
    return { key, data: complete }
  }
}

export class BrowserVideo {
  private socket?: WebSocket
  private encoder?: VideoEncoder
  private decoder?: VideoDecoder
  private camera: MediaStreamTrack
  private local?: HTMLVideoElement
  private display?: CanvasRenderingContext2D
  private capture?: CanvasRenderingContext2D
  private onPicture?: (visible: boolean) => void
  private onClose?: (message?: string) => void
  private handshake?: number
  private timer?: number
  private stale?: number
  private closed = false
  private sending = false
  private keyFrame = true
  private lastKey = 0
  private discardBefore = 0
  private annexB = new AnnexB()
  private rotations = new Map<number, number>()
  private sequence = 0
  private asked = -1000

  constructor(camera: MediaStreamTrack) {
    this.camera = camera
  }

  connect(deviceId: string, callId: string, token: string, onClose: (message?: string) => void) {
    if (this.closed || this.camera.readyState !== 'live') throw new Error('Camera unavailable.')
    this.onClose = onClose
    this.camera.onended = this.fail
    this.encoder = new VideoEncoder({ output: this.send, error: this.fail })
    this.encoder.configure(encodeConfig)
    const socket = (this.socket = new WebSocket(callSocketUrl('video', deviceId, callId)))
    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      socket.onopen = null
      if (!this.closed) socket.send(token)
    }
    const disconnected = () => {
      if (this.closed) return
      this.close()
      // The server closes both sockets on a normal end. Either one may close first.
      onClose(
        this.timer === undefined
          ? 'Could not connect video. Check the WebSocket connection.'
          : undefined,
      )
    }
    this.handshake = window.setTimeout(disconnected, 10_000)
    socket.onclose = socket.onerror = disconnected
    socket.onmessage = ({ data }) => {
      if (this.closed) return
      if (this.timer === undefined) {
        if (data !== 'ready') return disconnected()
        window.clearTimeout(this.handshake)
        this.timer = window.setInterval(this.encode, Math.round(1000 / fps))
      } else if (data === 'keyframe') this.keyFrame = true
      else if (data instanceof ArrayBuffer) this.receive(data)
    }
  }

  attach(
    local: HTMLVideoElement,
    remote: HTMLCanvasElement,
    onPicture: (visible: boolean) => void,
  ) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    this.capture = canvas.getContext('2d', { alpha: false }) ?? undefined
    this.display = remote.getContext('2d', { alpha: false }) ?? undefined
    if (this.closed || !this.capture || !this.display) return this.fail()
    this.onPicture = onPicture
    this.local = local
    const stream = new MediaStream([this.camera])
    local.srcObject = stream
    void local.play().catch(() => {
      if (local.srcObject === stream) this.fail()
    })
    return () => {
      local.srcObject = null
      this.local = this.display = this.capture = this.onPicture = undefined
    }
  }

  allowSend(enabled: boolean) {
    if (this.sending === enabled) return
    this.sending = enabled
    this.keyFrame = true
  }

  enableCamera(enabled: boolean) {
    this.camera.enabled = enabled
    // Discard any images still in the encoder at the moment of the toggle.
    this.discardBefore = Math.floor(performance.now() * 1000) + 1
    this.keyFrame = true
  }

  private encode = () => {
    const { encoder, local, capture, socket } = this
    if (
      !this.sending ||
      (!this.camera.enabled && !this.keyFrame) ||
      !encoder ||
      !local ||
      !capture ||
      !socket ||
      encoder.encodeQueueSize >= 2 ||
      socket.bufferedAmount > 64 * 1024
    )
      return
    // Clear the peer's last image with a black IDR, then pause until resume or an IDR request.
    try {
      capture.fillStyle = 'black'
      capture.fillRect(0, 0, width, height)
      if (this.camera.enabled) {
        if (local.readyState < 2 || !local.videoWidth || !local.videoHeight) return
        const scale = Math.max(width / local.videoWidth, height / local.videoHeight)
        const w = local.videoWidth * scale
        const h = local.videoHeight * scale
        capture.drawImage(local, (width - w) / 2, (height - h) / 2, w, h)
      }
      const timestamp = Math.floor(performance.now() * 1000)
      const frame = new VideoFrame(capture.canvas, { timestamp })
      try {
        const keyFrame = this.keyFrame || timestamp - this.lastKey >= 900_000
        this.keyFrame = false
        if (keyFrame) this.lastKey = timestamp
        encoder.encode(frame, { keyFrame })
      } finally {
        frame.close()
      }
    } catch {
      this.fail()
    }
  }

  private send = (chunk: EncodedVideoChunk) => {
    const socket = this.socket
    if (
      this.closed ||
      !this.sending ||
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      chunk.timestamp < this.discardBefore
    )
      return
    if (socket.bufferedAmount > 64 * 1024 || chunk.byteLength > maxBytes) {
      this.keyFrame = true
      return
    }
    if (this.keyFrame && chunk.type !== 'key') return
    const packet = new Uint8Array(chunk.byteLength + 1)
    // Canvas capture is already upright, so the first byte (quarter turns) stays zero.
    chunk.copyTo(packet.subarray(1))
    socket.send(packet)
  }

  private receive(buffer: ArrayBuffer) {
    if (buffer.byteLength < 2 || buffer.byteLength > maxBytes + 1) return
    const packet = new Uint8Array(buffer)
    if (packet[0] > 3) return
    const unit = this.annexB.read(packet.subarray(1))
    if (!unit) return
    // Without bitstream_restriction a decoder may hold a full DPB of 16 pictures.
    if (this.decoder && (this.decoder.decodeQueueSize >= 3 || this.rotations.size > 16))
      this.resetDecoder()
    try {
      if (!this.decoder) {
        if (!unit.key) return this.requestKey()
        this.decoder = new VideoDecoder({ output: this.draw, error: this.resetDecoder })
        this.decoder.configure(decodeConfig)
      }
      const timestamp = Math.round((this.sequence++ * 1_000_000) / fps)
      this.rotations.set(timestamp, packet[0])
      this.decoder.decode(
        new EncodedVideoChunk({
          data: unit.data,
          type: unit.key ? 'key' : 'delta',
          timestamp,
        }),
      )
    } catch {
      this.resetDecoder()
    }
  }

  private draw = (frame: VideoFrame) => {
    const context = this.display
    const rotation = this.rotations.get(frame.timestamp)
    this.rotations.delete(frame.timestamp)
    try {
      if (this.closed || !context || rotation === undefined) return
      const { displayWidth: w, displayHeight: h } = frame
      if (w > 4096 || h > 4096) return
      const canvas = context.canvas
      const cw = rotation % 2 ? h : w
      const ch = rotation % 2 ? w : h
      if (canvas.width !== cw) canvas.width = cw
      if (canvas.height !== ch) canvas.height = ch
      context.setTransform(1, 0, 0, 1, cw / 2, ch / 2)
      context.rotate((rotation * Math.PI) / 2)
      context.drawImage(frame, -w / 2, -h / 2)
      this.onPicture?.(true)
      window.clearTimeout(this.stale)
      this.stale = window.setTimeout(() => this.onPicture?.(false), 3000)
    } finally {
      frame.close()
    }
  }

  // Deltas are useless without a decoder. Ask the peer for an IDR, once a second at most.
  private requestKey() {
    const now = performance.now()
    if (this.socket?.readyState !== WebSocket.OPEN || now - this.asked < 1000) return
    this.asked = now
    this.socket.send('keyframe')
  }

  // A lost reference picture invalidates all following deltas. Resume at the next IDR.
  private resetDecoder = () => {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close()
    this.decoder = undefined
    this.rotations.clear()
  }

  private fail = () => {
    if (this.closed) return
    this.close()
    this.onClose?.('Video stopped. Check camera access and browser video support.')
  }

  close() {
    if (this.closed) return
    this.closed = true
    window.clearInterval(this.timer)
    window.clearTimeout(this.handshake)
    window.clearTimeout(this.stale)
    this.camera.stop()
    if (this.local) this.local.srcObject = null
    this.socket?.close()
    if (this.encoder && this.encoder.state !== 'closed') this.encoder.close()
    this.resetDecoder()
  }
}
