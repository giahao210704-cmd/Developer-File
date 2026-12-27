// AudioWorklet for OCI Speech. Send 100 ms frames of mono signed PCM16.
class StudioPCM extends AudioWorkletProcessor {
  frame = new Int16Array(1600)
  offset = 0
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel) for (const sample of channel) {
      this.frame[this.offset++] = Math.round(Math.max(-1, Math.min(sample, 1)) * 32767)
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame.buffer)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('studio-pcm', StudioPCM)
