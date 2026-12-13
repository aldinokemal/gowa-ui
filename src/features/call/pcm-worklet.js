// Bundled as text in the single HTML file. The AudioContext resamples the
// microphone to 16 kHz. Only peer audio reaches the output.
class VoicePCM extends AudioWorkletProcessor {
  constructor() {
    super()
    this.mic = new Int16Array(960)
    this.offset = 0
    this.playback = new Int16Array(960 * 4)
    this.read = this.write = 0
    this.port.onmessage = ({ data }) => {
      for (const sample of new Int16Array(data)) {
        this.playback[this.write++ % this.playback.length] = sample
      }
      // Skip stale audio if the browser paused the worklet.
      this.read = Math.max(this.read, this.write - this.playback.length)
    }
  }

  process(inputs, outputs) {
    const mic = inputs[0][0]
    const speaker = outputs[0][0]
    for (let i = 0; i < speaker.length; i++) {
      speaker[i] =
        this.read < this.write ? this.playback[this.read++ % this.playback.length] / 32768 : 0
      this.mic[this.offset++] = Math.max(-32768, Math.min(32767, (mic?.[i] ?? 0) * 32768))
      if (this.offset === this.mic.length) {
        this.port.postMessage(this.mic.buffer, [this.mic.buffer])
        this.mic = new Int16Array(960)
        this.offset = 0
      }
    }
    return true
  }
}

registerProcessor('gowa-voice', VoicePCM)
