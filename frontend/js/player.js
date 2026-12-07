// Custom controls around the <audio id="player"> element, with a waveform seek bar.
import {$, icon, formatTime, reducedMotion} from './ui.js?v=6';

export {formatTime};

const PEAK_BUCKETS = 1200;

export function createPlayer(api) {
  const audio = $('player'), play = $('play'), seek = $('seek');
  const cur = $('time-cur'), dur = $('time-dur'), speed = $('speed');
  const info = $('audio-info'), box = $('player-box');
  const canvas = $('wave-canvas'), wave = $('wave');
  const controls = [play, seek, speed, $('back'), $('fwd')];
  const timeListeners = [];
  let current = '', peaks = null, peakToken = 0;

  const setInfo = text => { info.textContent = text; };
  const enable = on => { for (const c of controls) c.disabled = !on; };

  function setPlaying(playing) {
    play.replaceChildren(icon(playing ? 'pause' : 'play'));
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    box.classList.toggle('is-playing', playing);
  }

  // ---- Waveform ----
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const css = getComputedStyle(wave);
    const played = css.getPropertyValue('--wave-played').trim() || '#3b4fd8';
    const rest = css.getPropertyValue('--wave-rest').trim() || '#cdd2db';
    const total = Number(seek.max) || 0;
    const progressX = total ? (audio.currentTime / total) * w : 0;

    if (!peaks) {
      // No waveform (yet): a simple progress track.
      ctx.fillStyle = rest;
      ctx.fillRect(0, h / 2 - 2, w, 4);
      ctx.fillStyle = played;
      ctx.fillRect(0, h / 2 - 2, progressX, 4);
      return;
    }
    const bar = 2, gap = 1.5, count = Math.max(1, Math.floor(w / (bar + gap)));
    for (let i = 0; i < count; i++) {
      const p = peaks[Math.floor((i / count) * peaks.length)];
      const barH = Math.max(2, p * (h - 6));
      const x = i * (bar + gap);
      ctx.fillStyle = x < progressX ? played : rest;
      ctx.fillRect(x, (h - barH) / 2, bar, barH);
    }
  }

  async function loadPeaks(id) {
    const token = ++peakToken;
    peaks = null; draw();
    if (!id || !window.OfflineAudioContext) return;
    try {
      const res = await fetch(api.audioUrl(id));
      if (!res.ok) return;
      const bytes = await res.arrayBuffer();
      if (token !== peakToken) return;
      // A low sample rate keeps decoding light; it is only used for drawing.
      const decoded = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes);
      if (token !== peakToken) return;
      const data = decoded.getChannelData(0);
      const n = Math.min(PEAK_BUCKETS, data.length);
      const step = data.length / n;
      const out = new Float32Array(n);
      let top = 0;
      for (let i = 0; i < n; i++) {
        let max = 0;
        const end = Math.min(data.length, Math.floor((i + 1) * step));
        for (let j = Math.floor(i * step); j < end; j++) {
          const v = Math.abs(data[j]);
          if (v > max) max = v;
        }
        out[i] = max;
        if (max > top) top = max;
      }
      if (top > 0) for (let i = 0; i < n; i++) out[i] = Math.sqrt(out[i] / top);
      peaks = out;
      draw();
    } catch {
      // The waveform is decoration only; playback still works without it.
    }
  }

  if ('ResizeObserver' in window) new ResizeObserver(draw).observe(canvas);
  new MutationObserver(draw).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});

  // ---- Loading ----
  function load(id) {
    if (id === current) return;
    current = id;
    audio.pause();
    audio.removeAttribute('src');
    if (id) {
      audio.src = api.audioUrl(id);
      audio.playbackRate = Number(speed.value);
    }
    audio.load();
    seek.max = 0; seek.value = 0;
    cur.textContent = '00:00'; dur.textContent = '00:00';
    setPlaying(false); enable(false);
    setInfo(id ? 'Loading saved audio…' : 'Select a saved recording.');
    void loadPeaks(id);
  }

  audio.addEventListener('loadedmetadata', () => {
    if (!current) return;
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.max = total;
    dur.textContent = formatTime(total * 1000);
    audio.playbackRate = Number(speed.value);
    enable(true);
    draw();
    setInfo('Saved audio ready. Press play or click any timestamp.');
  });
  audio.addEventListener('timeupdate', () => {
    seek.value = audio.currentTime;
    seek.setAttribute('aria-valuetext', `${formatTime(audio.currentTime * 1000)} of ${formatTime((Number(seek.max) || 0) * 1000)}`);
    cur.textContent = formatTime(audio.currentTime * 1000);
    draw();
    for (const fn of timeListeners) fn(audio.currentTime * 1000);
  });
  audio.addEventListener('play', () => setPlaying(true));
  audio.addEventListener('pause', () => setPlaying(false));
  audio.addEventListener('ended', () => setPlaying(false));
  audio.addEventListener('error', () => {
    if (!current) return;
    enable(false);
    setInfo('Audio unavailable. Verify saved WAV and audio endpoint.');
  });

  play.onclick = () => {
    if (audio.paused) audio.play().catch(() => setInfo('Playback could not start.'));
    else audio.pause();
  };
  const jump = delta => {
    const end = Number.isFinite(audio.duration) ? audio.duration : 0;
    audio.currentTime = Math.min(end, Math.max(0, audio.currentTime + delta));
  };
  $('back').onclick = () => jump(-10);
  $('fwd').onclick = () => jump(10);
  seek.oninput = () => { audio.currentTime = Number(seek.value); draw(); };
  speed.onchange = () => { audio.playbackRate = Number(speed.value); };

  // Move to a timestamp (ms) and start playing. Waits for metadata if needed.
  function seekTo(ms) {
    if (!audio.getAttribute('src') || audio.error) { setInfo('Audio unavailable.'); return false; }
    if (!Number.isFinite(ms) || ms < 0) { setInfo('Invalid timestamp.'); return false; }
    const id = current;
    const go = () => {
      if (current !== id) return;
      const end = Number.isFinite(audio.duration) ? audio.duration : ms / 1000;
      audio.currentTime = Math.min(ms / 1000, end);
      setInfo(`Playing from ${formatTime(ms)}.`);
      audio.play().catch(() => setInfo(`Moved to ${formatTime(ms)}. Press play to listen.`));
      box.scrollIntoView({block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth'});
    };
    if (audio.readyState < 1) {
      setInfo('Loading audio…');
      audio.addEventListener('loadedmetadata', go, {once: true});
      return true;
    }
    go();
    return true;
  }

  return {load, seekTo, pause: () => audio.pause(), onTime: fn => timeListeners.push(fn)};
}
