// Custom controls around the <audio id="player"> element.
import {$, icon, formatTime, reducedMotion} from './ui.js';

export {formatTime};

export function createPlayer(api) {
  const audio = $('player'), play = $('play'), seek = $('seek');
  const cur = $('time-cur'), dur = $('time-dur'), speed = $('speed');
  const info = $('audio-info'), box = $('player-box');
  const controls = [play, seek, speed, $('back'), $('fwd')];
  let current = '';

  const setInfo = text => { info.textContent = text; };
  const enable = on => { for (const c of controls) c.disabled = !on; };

  function setPlaying(playing) {
    play.replaceChildren(icon(playing ? 'pause' : 'play'));
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    box.classList.toggle('is-playing', playing);
  }

  function paintSeek() {
    const max = Number(seek.max) || 0;
    const pct = max ? (Number(seek.value) / max) * 100 : 0;
    seek.style.setProperty('--pct', `${pct}%`);
  }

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
    seek.max = 0; seek.value = 0; paintSeek();
    cur.textContent = '00:00'; dur.textContent = '00:00';
    setPlaying(false); enable(false);
    setInfo(id ? 'Loading saved audio…' : 'Select a saved recording.');
  }

  audio.addEventListener('loadedmetadata', () => {
    if (!current) return;
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.max = total;
    dur.textContent = formatTime(total * 1000);
    audio.playbackRate = Number(speed.value);
    enable(true);
    setInfo('Saved audio ready. Press play or click any timestamp.');
  });
  audio.addEventListener('timeupdate', () => {
    seek.value = audio.currentTime;
    cur.textContent = formatTime(audio.currentTime * 1000);
    paintSeek();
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
  seek.oninput = () => { audio.currentTime = Number(seek.value); paintSeek(); };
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

  return {load, seekTo, pause: () => audio.pause()};
}
