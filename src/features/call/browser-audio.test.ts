import { afterEach, describe, expect, it, vi } from 'vitest'
import { useConnection } from '@/stores/connection'
import { BrowserAudio, callSocketUrl } from './browser-audio'
import processor from './pcm-worklet.js?raw'

describe('browser voice transport', () => {
  const original = useConnection.getState()
  afterEach(() => {
    useConnection.setState(original)
    vi.unstubAllGlobals()
  })
  it('keeps the API prefix and encodes the device and call independently', () => {
    useConnection.setState({
      baseUrl: 'https://server.example/gowa/',
      username: 'desk',
      password: 'p:ass',
    })
    const url = new URL(callSocketUrl('audio', 'a + b', 'call/1+'))
    expect(url.protocol).toBe('wss:')
    expect(url.pathname).toBe('/gowa/call/audio')
    expect(url.searchParams.get('device_id')).toBe('a + b')
    expect(url.searchParams.get('call_id')).toBe('call/1+')
    expect(url.searchParams.get('authorization')).toBe(btoa('desk:p:ass'))
    expect(url.searchParams.has('audio_token')).toBe(false)
    useConnection.setState({ baseUrl: 'http://remote.example', allowInsecureHttp: true })
    expect(() => callSocketUrl('audio', 'desk', 'one')).toThrow(/HTTPS/)
  })

  it.each([false, true])(
    'releases late permission grants on device change (video %s)',
    async (video) => {
      useConnection.setState({ baseUrl: 'https://server.example' })
      vi.stubGlobal('window', { isSecureContext: true, clearTimeout })
      vi.stubGlobal(
        'AudioContext',
        class {
          sampleRate = 16000
          audioWorklet = { addModule: async () => {} }
          async resume() {}
          async close() {}
        },
      )
      const audio = new BrowserAudio()
      const microphone = { stop: vi.fn() }
      const camera = { stop: vi.fn() }
      const getUserMedia = vi.fn(async () => {
        audio.close()
        return { getTracks: () => (video ? [microphone, camera] : [microphone]) }
      })
      vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
      const constraint = video ? { width: { ideal: 640 } } : undefined
      await expect(audio.prepare(constraint)).rejects.toThrow(/cancelled/)
      expect(getUserMedia).toHaveBeenCalledWith({
        audio: expect.objectContaining({ channelCount: 1 }),
        video: constraint,
      })
      expect(microphone.stop).toHaveBeenCalledOnce()
      expect(camera.stop).toHaveBeenCalledTimes(video ? 1 : 0)
    },
  )

  it('rejects a microphone that ended while waiting for the server', async () => {
    useConnection.setState({ baseUrl: 'https://server.example' })
    vi.stubGlobal('window', { isSecureContext: true, clearTimeout })
    const mic = { readyState: 'live', stop: vi.fn() }
    const stream = { getTracks: () => [mic], getAudioTracks: () => [mic], getVideoTracks: () => [] }
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => stream } })
    vi.stubGlobal(
      'AudioContext',
      class {
        sampleRate = 16000
        audioWorklet = { addModule: async () => {} }
        async resume() {}
        async close() {}
        createMediaStreamSource() {
          return { connect: vi.fn() }
        }
      },
    )
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = { close: vi.fn() }
        disconnect() {}
      },
    )
    const audio = new BrowserAudio()
    await audio.prepare()
    mic.readyState = 'ended'
    expect(() => audio.connect('desk', 'one', 'token', vi.fn())).toThrow(/Microphone/)
    audio.close()
    const expired = new BrowserAudio()
    await expect(expired.prepare()).rejects.toThrow(/Microphone/)
    expired.close()
  })

  it('packetizes 16 kHz mic samples, plays only peer audio and drops stale frames', () => {
    const sends: Int16Array[] = []
    class Worklet {
      port = {
        postMessage: (data: ArrayBuffer) => sends.push(new Int16Array(data)),
        onmessage: (_: { data: ArrayBuffer }) => {},
      }
      process(_input: Float32Array[][], _output: Float32Array[][]) {}
    }
    let node!: Worklet
    // Execute the exact inline worklet with a fake port, without opening a microphone.
    const register = (name: string, ctor: typeof Worklet) => {
      expect(name).toBe('gowa-voice')
      node = new ctor()
    }
    new Function('AudioWorkletProcessor', 'registerProcessor', processor)(Worklet, register)
    const frame = new Float32Array(128).fill(0.5)
    const output = new Float32Array(128)
    for (let i = 0; i < 15; i++) node.process([[frame]], [[output]])
    expect(sends.map((block) => block.length)).toEqual([960, 960])
    expect(sends[0][0]).toBe(16384)
    expect(output.every((v) => v === 0)).toBe(true)
    node.port.onmessage({ data: new Int16Array([-32768, 16384]).buffer })
    node.process([[]], [[output]])
    expect(Array.from(output.slice(0, 3))).toEqual([-1, 0.5, 0])
    for (let i = 1; i <= 5; i++) node.port.onmessage({ data: new Int16Array(960).fill(i).buffer })
    node.process([[]], [[output]])
    expect(output[0]).toBe(2 / 32768)
  })
})
