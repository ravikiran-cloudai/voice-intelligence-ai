export const MAX_SECONDS = 300;
const RATE = 16000;
// RIFF/WAVE PCM, one channel, signed 16-bit little-endian samples.
export function encodeWav(samples) {
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const tag = (offset, s) => [...s].forEach((c,i) =>
    view.setUint8(offset+i,c.charCodeAt(0)));
  tag(0,'RIFF'); view.setUint32(4,bytes.byteLength-8,true);
  tag(8,'WAVE'); tag(12,'fmt '); view.setUint32(16,16,true);
  view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,RATE,true); view.setUint32(28,RATE*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true);
  tag(36,'data'); view.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++) {
    const v=Math.max(-1,Math.min(1,samples[i]));
    view.setInt16(44+i*2,Math.round(v<0?v*32768:v*32767),true);
  }
  return new Blob([bytes],{type:'audio/wav'});
}
async function resample(blocks, sourceRate) {
  const count = blocks.reduce((n,b)=>n+b.length,0);
  if (!count) throw new Error('No audio captured');
  const mono = new Float32Array(count);
  let offset=0;
  for(const block of blocks){mono.set(block,offset);offset+=block.length;}
  if(sourceRate===RATE)return mono;
  const offline=new OfflineAudioContext(1,
    Math.max(1,Math.round(count*RATE/sourceRate)),RATE);
  const buffer=offline.createBuffer(1,count,sourceRate);
  buffer.copyToChannel(mono,0);
  const source=offline.createBufferSource();
  source.buffer=buffer; source.connect(offline.destination); source.start();
  return (await offline.startRendering()).getChannelData(0);
}
export async function startCapture(onLimit) {
  if(!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
    throw new Error('Microphone needs a supported browser and localhost/HTTPS');
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});
  let ctx;
  try {
    ctx=new AudioContext();
    await ctx.resume();
    await ctx.audioWorklet.addModule(new URL('./pcm-worklet.js',import.meta.url));
    const source=ctx.createMediaStreamSource(stream);
    const node=new AudioWorkletNode(ctx,'pcm-collector',{
      processorOptions:{maxFrames:Math.floor(ctx.sampleRate*MAX_SECONDS)}
    });
    const mute=ctx.createGain(); mute.gain.value=0;
    const blocks=[];
    let finished=false, stopping=false, resolveDone;
    const done=new Promise(resolve=>{resolveDone=resolve;});
    node.port.onmessage=e=>{
      if(e.data.type==='pcm') blocks.push(e.data.block);
      if(e.data.type==='done'){
        finished=true;resolveDone();
        if(!stopping)onLimit();
      }
    };
    source.connect(node);node.connect(mute);mute.connect(ctx.destination);
    return {
      async stop(){
        stopping=true;
        try {
          if(!finished){
            node.port.postMessage('stop');
            let timer;
            try {await Promise.race([done,new Promise((_,reject)=>{
              timer=setTimeout(()=>reject(new Error('Audio capture did not stop')),3000);
            })]);} finally {clearTimeout(timer);}
          }
          const rate=ctx.sampleRate;
          const samples=await resample(blocks,rate);
          return new File([encodeWav(samples)],`meeting-${Date.now()}.wav`,{type:'audio/wav'});
        } finally {
          stream.getTracks().forEach(t=>t.stop());
          await ctx.close();
        }
      }
    };
  } catch(error){
    stream.getTracks().forEach(t=>t.stop());
    if(ctx && ctx.state!=='closed')await ctx.close();
    throw error;
  }
}
