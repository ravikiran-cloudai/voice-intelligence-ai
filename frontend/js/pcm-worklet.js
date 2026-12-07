// Runs on the Web Audio rendering thread; sends mono PCM float blocks.
class PCMCollector extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.remaining = options.processorOptions.maxFrames;
    this.buffer = new Float32Array(4096);
    this.used = 0;
    this.active = true;
    this.port.onmessage = e => {
      if (e.data === 'stop') this.finish();
    };
  }
  flush() {
    if (!this.used) return;
    const block = this.buffer.slice(0, this.used);
    this.port.postMessage({type: 'pcm', block}, [block.buffer]);
    this.used = 0;
  }
  finish() {
    if (!this.active) return;
    this.active = false;
    this.flush();
    this.port.postMessage({type: 'done'});
  }
  process(inputs) {
    const channels = inputs[0];
    if (!this.active || !channels?.length) return true;
    for (let i = 0; i < channels[0].length && this.remaining > 0; i++) {
      let sum = 0;
      for (const ch of channels) sum += ch[i];
      this.buffer[this.used++] = sum / channels.length;
      this.remaining--;
      if (this.used === this.buffer.length) this.flush();
    }
    if (this.remaining === 0) this.finish();
    return true;
  }
}
registerProcessor('pcm-collector', PCMCollector);
