'use client';

import {useEffect, useImperativeHandle, useRef, useState, type Ref} from 'react';
import {formatTime, scrollBehavior} from '@/lib/format';
import {Icon} from './Icon';

export interface PlayerHandle {
  /** Jump to a timestamp (ms) and start playing. Waits for metadata if needed. */
  seekTo: (ms: number) => boolean;
}

interface PlayerProps {
  src: string | null;
  onTime: (ms: number) => void;
  ref?: Ref<PlayerHandle>;
}

const PEAK_BUCKETS = 1200;
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** Decode the audio at a low sample rate and reduce it to normalised peak heights for drawing. */
async function loadPeaks(src: string, signal: AbortSignal): Promise<Float32Array | null> {
  if (typeof OfflineAudioContext === 'undefined') return null;
  const res = await fetch(src, {signal});
  if (!res.ok) return null;
  const decoded = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await res.arrayBuffer());
  const data = decoded.getChannelData(0);
  const n = Math.min(PEAK_BUCKETS, data.length);
  const step = data.length / n;
  const out = new Float32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) {
    let max = 0;
    const end = Math.min(data.length, Math.floor((i + 1) * step));
    for (let j = Math.floor(i * step); j < end; j++) max = Math.max(max, Math.abs(data[j]));
    out[i] = max;
    top = Math.max(top, max);
  }
  if (top > 0) for (let i = 0; i < n; i++) out[i] = Math.sqrt(out[i] / top);
  return out;
}

export function Player({src, onTime, ref}: PlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const peaksRef = useRef<Float32Array | null>(null);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [info, setInfo] = useState('Select a saved recording.');

  // ---- Waveform drawing (canvas; the range input on top handles interaction) ----
  const draw = () => {
    const canvas = canvasRef.current, wave = waveRef.current, audio = audioRef.current;
    if (!canvas || !wave || !audio) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const css = getComputedStyle(wave);
    const played = css.getPropertyValue('--wave-played').trim() || '#3b4fd8';
    const rest = css.getPropertyValue('--wave-rest').trim() || '#cdd2db';
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    const progressX = total ? (audio.currentTime / total) * w : 0;
    const peaks = peaksRef.current;

    if (!peaks) {
      ctx.fillStyle = rest;
      ctx.fillRect(0, h / 2 - 2, w, 4);
      ctx.fillStyle = played;
      ctx.fillRect(0, h / 2 - 2, progressX, 4);
      return;
    }
    const bar = 2, gap = 1.5;
    const count = Math.max(1, Math.floor(w / (bar + gap)));
    for (let i = 0; i < count; i++) {
      const p = peaks[Math.floor((i / count) * peaks.length)];
      const barH = Math.max(2, p * (h - 6));
      const x = i * (bar + gap);
      ctx.fillStyle = x < progressX ? played : rest;
      ctx.fillRect(x, (h - barH) / 2, bar, barH);
    }
  };
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });

  // Redraw on resize and theme change.
  useEffect(() => {
    const redraw = () => drawRef.current();
    const resize = new ResizeObserver(redraw);
    if (canvasRef.current) resize.observe(canvasRef.current);
    const theme = new MutationObserver(redraw);
    theme.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
    return () => {
      resize.disconnect();
      theme.disconnect();
    };
  }, []);

  // Load the waveform whenever the recording changes.
  useEffect(() => {
    peaksRef.current = null;
    drawRef.current();
    if (!src) return;
    const controller = new AbortController();
    loadPeaks(src, controller.signal)
      .then(peaks => {
        if (controller.signal.aborted) return;
        peaksRef.current = peaks;
        drawRef.current();
      })
      .catch(() => {
        // The waveform is decoration only; playback still works without it.
      });
    return () => controller.abort();
  }, [src]);

  // Reset the player when the recording changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    if (src) audio.src = src;
    else audio.removeAttribute('src');
    audio.load();
  }, [src]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  useImperativeHandle(
    ref,
    () => ({
      seekTo(ms) {
        const audio = audioRef.current;
        if (!audio || !audio.getAttribute('src') || audio.error) {
          setInfo('Audio unavailable.');
          return false;
        }
        if (!Number.isFinite(ms) || ms < 0) {
          setInfo('Invalid timestamp.');
          return false;
        }
        const expected = audio.getAttribute('src');
        const go = () => {
          // Ignore if the user switched recordings while the audio was loading.
          if (audio.getAttribute('src') !== expected) return;
          const end = Number.isFinite(audio.duration) ? audio.duration : ms / 1000;
          audio.currentTime = Math.min(ms / 1000, end);
          setInfo(`Playing from ${formatTime(ms)}.`);
          audio.play().catch(() => setInfo(`Moved to ${formatTime(ms)}. Press play to listen.`));
          boxRef.current?.scrollIntoView({block: 'nearest', behavior: scrollBehavior()});
        };
        if (audio.readyState < 1) {
          setInfo('Loading audio…');
          audio.addEventListener('loadedmetadata', go, {once: true});
          return true;
        }
        go();
        return true;
      },
    }),
    [],
  );

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => setInfo('Playback could not start.'));
    else audio.pause();
  };

  const jump = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const end = Number.isFinite(audio.duration) ? audio.duration : 0;
    audio.currentTime = Math.min(end, Math.max(0, audio.currentTime + delta));
  };

  return (
    <>
      <div className={`player${playing ? ' is-playing' : ''}`} ref={boxRef}>
        <audio
          ref={audioRef}
          preload="metadata"
          onLoadStart={() => {
            setReady(false);
            setPlaying(false);
            setCurrent(0);
            setDuration(0);
            setInfo(src ? 'Loading saved audio…' : 'Select a saved recording.');
          }}
          onLoadedMetadata={e => {
            const audio = e.currentTarget;
            setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
            audio.playbackRate = speed;
            setReady(true);
            setInfo('Saved audio ready. Press play or click any timestamp.');
            draw();
          }}
          onTimeUpdate={e => {
            const t = e.currentTarget.currentTime;
            setCurrent(t);
            draw();
            onTime(t * 1000);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => {
            if (!src) return;
            setReady(false);
            setInfo('Audio unavailable. Verify saved WAV and audio endpoint.');
          }}
        />
        <button type="button" className="play-btn" aria-label={playing ? 'Pause' : 'Play'} disabled={!ready} onClick={toggle}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button type="button" className="icon-btn" aria-label="Back 10 seconds" title="Back 10 seconds" disabled={!ready} onClick={() => jump(-10)}>
          <Icon name="back" />
        </button>
        <button type="button" className="icon-btn" aria-label="Forward 10 seconds" title="Forward 10 seconds" disabled={!ready} onClick={() => jump(10)}>
          <Icon name="fwd" />
        </button>
        <span className="time">{formatTime(current * 1000)}</span>
        <div className="wave" ref={waveRef}>
          <canvas ref={canvasRef} aria-hidden="true" />
          <input
            type="range"
            className="seek"
            min={0}
            max={duration}
            step={0.01}
            value={Math.min(current, duration)}
            aria-label="Seek"
            aria-valuetext={`${formatTime(current * 1000)} of ${formatTime(duration * 1000)}`}
            disabled={!ready}
            onChange={e => {
              const audio = audioRef.current;
              if (!audio) return;
              audio.currentTime = Number(e.target.value);
              setCurrent(audio.currentTime);
              draw();
            }}
          />
        </div>
        <span className="time">{formatTime(duration * 1000)}</span>
        <label htmlFor="speed" className="sr-only">
          Playback speed
        </label>
        <select id="speed" className="speed" value={speed} disabled={!ready} onChange={e => setSpeed(Number(e.target.value))}>
          {SPEEDS.map(s => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>
      <p className="muted small player-info" role="status">
        {info}
      </p>
    </>
  );
}
