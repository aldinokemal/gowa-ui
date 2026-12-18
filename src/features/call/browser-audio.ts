import { b64encode, isRemoteInsecureHttp, toWebSocketUrl } from '@/lib/url'
import { useConnection } from '@/stores/connection'
import processor from './pcm-worklet.js?raw'

export function callSocketUrl(kind: 'audio' | 'video', deviceId: string, callId: string) {
  const { baseUrl, username, password } = useConnection.getState()
  if (!baseUrl || isRemoteInsecureHttp(baseUrl))
    throw new Error('Calls require HTTPS or localhost.')
  return toWebSocketUrl(
    baseUrl,
    {
      device_id: deviceId,
      call_id: callId,
      authorization: username && password ? b64encode(`${username}:${password}`) : '',
    },
    `call/${kind}`,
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

  async prepare(camera?: MediaTrackConstraints) {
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
      video: camera,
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
    if (stream.getAudioTracks()[0]?.readyState !== 'live')
      throw new Error('Microphone unavailable.')
    if (camera && stream.getVideoTracks()[0]?.readyState !== 'live')
      throw new Error('Camera unavailable.')
    this.node = new AudioWorkletNode(context, 'gowa-voice', {
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    context.createMediaStreamSource(stream).connect(this.node)
    return stream.getVideoTracks()[0]
  }

  connect(deviceId: string, callId: string, token: string, onClose: (connected: boolean) => void) {
    const context = this.context
    const node = this.node
    const mic = this.stream?.getAudioTracks()[0]
    if (this.closed || !node || !context || mic?.readyState !== 'live')
      throw new Error('Microphone unavailable.')
    const socket = (this.socket = new WebSocket(callSocketUrl('audio', deviceId, callId)))
    socket.binaryType = 'arraybuffer'
    let connected = false
    const stop = () => {
      if (this.closed) return
      this.close()
      onClose(connected)
    }
    mic.onended = stop
    node.onprocessorerror = stop
    this.handshake = window.setTimeout(stop, 10_000)
    socket.onclose = stop
    socket.onerror = stop
    socket.onopen = () => {
      socket.onopen = null
      if (!this.closed) socket.send(token)
    }
    socket.onmessage = ({ data }) => {
      if (this.closed) return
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
