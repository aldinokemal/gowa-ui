import { afterEach, describe, expect, it, vi } from 'vitest'
import { useConnection } from '@/stores/connection'
import { audioUrl } from './browser-audio'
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
    const url = new URL(audioUrl('a + b', 'call/1+'))
    expect(url.protocol).toBe('wss:')
    expect(url.pathname).toBe('/gowa/call/audio')
    expect(url.searchParams.get('device_id')).toBe('a + b')
    expect(url.searchParams.get('call_id')).toBe('call/1+')
    expect(url.searchParams.get('authorization')).toBe(btoa('desk:p:ass'))
    expect(url.searchParams.has('audio_token')).toBe(false)
    useConnection.setState({ baseUrl: 'http://remote.example', allowInsecureHttp: true })
    expect(() => audioUrl('desk', 'one')).toThrow(/HTTPS/)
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
