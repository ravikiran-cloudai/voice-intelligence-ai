// Microphone capture -> mono 16 kHz, 16-bit PCM WAV, entirely in the browser.

export const MAX_SECONDS = 300;
const RATE = 16000;

/*
 * The AudioWorklet runs on the audio rendering thread and must be loaded as its own
 * script. To keep every source file in TypeScript, its code lives here as a string
 * and is loaded from a Blob URL. It collects mono PCM float blocks and stops at maxFrames.
 */
const WORKLET_SOURCE = `
class PCMCollector extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.remaining = options.processorOptions.maxFrames;
    this.buffer = new Float32Array(4096);
    this.used = 0;
    this.active = true;
    this.port.onmessage = e => { if (e.data === 'stop') this.finish(); };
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
    if (!this.active || !channels || !channels.length) return true;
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
`;

type WorkletMessage = {type: 'pcm'; block: Float32Array} | {type: 'done'};

let workletUrl: string | null = null;
function getWorkletUrl(): string {
  workletUrl ??= URL.createObjectURL(new Blob([WORKLET_SOURCE], {type: 'application/javascript'}));
  return workletUrl;
}

/** RIFF/WAVE PCM, one channel, signed 16-bit little-endian samples. */
export function encodeWav(samples: Float32Array): Blob {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const tag = (offset: number, s: string) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v < 0 ? v * 32768 : v * 32767), true);
  }
  return new Blob([bytes], {type: 'audio/wav'});
}

async function resample(blocks: Float32Array[], sourceRate: number): Promise<Float32Array> {
  const count = blocks.reduce((n, b) => n + b.length, 0);
  if (!count) throw new Error('No audio captured');
  const mono = new Float32Array(count);
  let offset = 0;
  for (const block of blocks) {
    mono.set(block, offset);
    offset += block.length;
  }
  if (sourceRate === RATE) return mono;
  const offline = new OfflineAudioContext(1, Math.max(1, Math.round((count * RATE) / sourceRate)), RATE);
  const buffer = offline.createBuffer(1, count, sourceRate);
  buffer.copyToChannel(mono, 0);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

export interface CaptureSession {
  /** Stop recording and return the encoded WAV file. */
  stop(): Promise<File>;
}

/** Start recording. `onLimit` is called if MAX_SECONDS is reached before stop(). */
export async function startCapture(onLimit: () => void): Promise<CaptureSession> {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
    throw new Error('Microphone needs a supported browser and localhost/HTTPS');

  const stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1}});
  let ctx: AudioContext | undefined;
  try {
    ctx = new AudioContext();
    const audioCtx = ctx;
    await audioCtx.resume();
    await audioCtx.audioWorklet.addModule(getWorkletUrl());

    const source = audioCtx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(audioCtx, 'pcm-collector', {
      processorOptions: {maxFrames: Math.floor(audioCtx.sampleRate * MAX_SECONDS)},
    });
    const mute = audioCtx.createGain();
    mute.gain.value = 0;

    const blocks: Float32Array[] = [];
    let finished = false;
    let stopping = false;
    let resolveDone: () => void = () => {};
    const done = new Promise<void>(resolve => {
      resolveDone = resolve;
    });

    node.port.onmessage = (e: MessageEvent<WorkletMessage>) => {
      if (e.data.type === 'pcm') blocks.push(e.data.block);
      if (e.data.type === 'done') {
        finished = true;
        resolveDone();
        if (!stopping) onLimit();
      }
    };
    source.connect(node);
    node.connect(mute);
    mute.connect(audioCtx.destination);

    return {
      async stop() {
        stopping = true;
        try {
          if (!finished) {
            node.port.postMessage('stop');
            let timer: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                done,
                new Promise<never>((_, reject) => {
                  timer = setTimeout(() => reject(new Error('Audio capture did not stop')), 3000);
                }),
              ]);
            } finally {
              clearTimeout(timer);
            }
          }
          const samples = await resample(blocks, audioCtx.sampleRate);
          return new File([encodeWav(samples)], `meeting-${Date.now()}.wav`, {type: 'audio/wav'});
        } finally {
          stream.getTracks().forEach(t => t.stop());
          await audioCtx.close();
        }
      },
    };
  } catch (error) {
    stream.getTracks().forEach(t => t.stop());
    if (ctx && ctx.state !== 'closed') await ctx.close();
    throw error;
  }
}
