import { b64encode, isRemoteInsecureHttp, toWebSocketUrl } from '@/lib/url'
import { useConnection } from '@/stores/connection'
import processor from './pcm-worklet.js?raw'

export function audioUrl(deviceId: string, callId: string) {
  const { baseUrl, username, password } = useConnection.getState()
  if (!baseUrl || isRemoteInsecureHttp(baseUrl))
    throw new Error('Voice calls require HTTPS or localhost.')
  return toWebSocketUrl(
    baseUrl,
    {
      device_id: deviceId,
      call_id: callId,
      authorization: username && password ? b64encode(`${username}:${password}`) : '',
    },
    'call/audio',
  )
}

// One instance per explicit Call or Answer gesture. Never auto-reconnect a mic.
export class BrowserAudio {
  private context?: AudioContext
  private stream?: MediaStream
  private socket?: WebSocket
  private node?: AudioWorkletNode
  private closed = false
  private handshake?: number

  async prepare() {
    const { baseUrl } = useConnection.getState()
    if (
      !window.isSecureContext ||
      !baseUrl ||
      isRemoteInsecureHttp(baseUrl) ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error(
        'Open the dashboard and server over HTTPS or localhost to use your microphone.',
      )
    }
    const context = (this.context = new AudioContext({ sampleRate: 16000 }))
    await context.resume()
    if (context.sampleRate !== 16000 || !context.audioWorklet)
      throw new Error('This browser does not support call audio.')
    const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
    try {
      await context.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    if (this.closed) throw new Error('Call cancelled.')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
    if (this.closed) {
      stream.getTracks().forEach((track) => track.stop())
      throw new Error('Call cancelled.')
    }
    this.stream = stream
    this.node = new AudioWorkletNode(context, 'gowa-voice', {
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    context.createMediaStreamSource(stream).connect(this.node)
  }

  connect(deviceId: string, callId: string, token: string, onClose: (connected: boolean) => void) {
    const context = this.context
    const node = this.node
    if (this.closed || !node || !context || !this.stream) throw new Error('Microphone unavailable.')
    const socket = (this.socket = new WebSocket(audioUrl(deviceId, callId)))
    socket.binaryType = 'arraybuffer'
    let connected = false
    const stop = () => {
      if (this.closed) return
      this.close()
      onClose(connected)
    }
    this.stream.getAudioTracks()[0].onended = stop
    node.onprocessorerror = stop
    this.handshake = window.setTimeout(stop, 10_000)
    socket.onclose = stop
    socket.onopen = () => socket.send(token)
    socket.onmessage = ({ data }) => {
      if (data === 'ready' && !connected) {
        window.clearTimeout(this.handshake)
        connected = true
        node.port.onmessage = ({ data: pcm }) => {
          if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 4 * 1920)
            socket.send(pcm)
        }
        node.connect(context.destination)
      } else if (connected && data instanceof ArrayBuffer && data.byteLength % 2 === 0) {
        node.port.postMessage(data, [data])
      }
    }
  }

  mute(muted: boolean) {
    this.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted
    })
  }

  close() {
    if (this.closed) return
    this.closed = true
    window.clearTimeout(this.handshake)
    this.stream?.getTracks().forEach((track) => track.stop())
    if (this.node) {
      this.node.port.close()
      this.node.disconnect()
    }
    this.socket?.close()
    void this.context?.close()
  }
}
