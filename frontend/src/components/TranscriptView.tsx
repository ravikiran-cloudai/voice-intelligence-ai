'use client';

import {useEffect, useRef, useState} from 'react';
import {formatTime, scrollBehavior} from '@/lib/format';
import type {Transcript} from '@/lib/types';
import {Icon} from './Icon';
import {EmptyPanel, SkeletonBlock} from './ReportView';

/** A request to show one segment; `nonce` makes repeated clicks on the same segment re-trigger. */
export interface SegmentFocus {
  id: number;
  nonce: number;
}

interface TranscriptViewProps {
  transcript: Transcript | null;
  loading: boolean;
  currentSegmentId: number | null;
  focus: SegmentFocus | null;
  onSeek: (ms: number) => void;
}

export function TranscriptView({transcript, loading, currentSegmentId, focus, onSeek}: TranscriptViewProps) {
  const [query, setQuery] = useState('');
  const [follow, setFollow] = useState(true);
  const [seenFocus, setSeenFocus] = useState<number | null>(null);

  // A new focus request clears the search so the segment is visible
  // (adjusting state while rendering, as the React docs recommend for prop changes).
  if (focus && focus.nonce !== seenFocus) {
    setSeenFocus(focus.nonce);
    setQuery('');
  }
  const boxRef = useRef<HTMLDivElement>(null);
  const segRefs = useRef(new Map<number, HTMLElement>());

  // Scroll inside the transcript box only, so the page itself does not jump.
  const scrollTo = (node: HTMLElement) => {
    const box = boxRef.current;
    if (!box) return;
    box.scrollTo({top: Math.max(0, node.offsetTop - box.clientHeight / 3), behavior: scrollBehavior()});
  };

  // Follow the segment that is playing.
  useEffect(() => {
    if (!follow || currentSegmentId === null) return;
    const node = segRefs.current.get(currentSegmentId);
    if (node && !node.hidden) scrollTo(node);
  }, [currentSegmentId, follow]);

  // Show a segment requested from the report or a chat citation.
  useEffect(() => {
    if (!focus) return;
    const node = segRefs.current.get(focus.id);
    if (!node) return;
    node.classList.remove('flash');
    void node.offsetWidth; // restart the animation
    node.classList.add('flash');
    scrollTo(node);
    node.focus({preventScroll: true});
  }, [focus]);

  if (loading) {
    return (
      <div id="transcript">
        <SkeletonBlock lines={['w30', 'w90', 'w80', 'w30', 'w95', 'w60']} />
      </div>
    );
  }
  if (!transcript) {
    return (
      <div id="transcript">
        <EmptyPanel icon="text" title="No transcript yet" text="Run Transcribe (or Process all) to turn the recording into time-stamped segments." />
      </div>
    );
  }

  const q = query.trim().toLowerCase();

  return (
    <>
      <div className="panel-toolbar" id="transcript-tools">
        <div className="search search-sm">
          <Icon name="search" />
          <label htmlFor="transcript-search" className="sr-only">
            Search transcript
          </label>
          <input
            id="transcript-search"
            type="search"
            placeholder="Search transcript"
            autoComplete="off"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <label className="switch">
          <input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          Follow playback
        </label>
      </div>

      <div id="transcript" ref={boxRef}>
        {transcript.segments.map(s => {
          const hidden = !!q && !s.text.toLowerCase().includes(q);
          return (
            <article
              key={s.segment_id}
              id={`seg-${s.segment_id}`}
              tabIndex={-1}
              hidden={hidden}
              className={`segment${s.segment_id === currentSegmentId ? ' is-current' : ''}`}
              ref={node => {
                if (node) segRefs.current.set(s.segment_id, node);
                else segRefs.current.delete(s.segment_id);
              }}
            >
              <div className="seg-side">
                <button type="button" className="ts" title="Play from here" onClick={() => onSeek(s.start_ms)}>
                  <Icon name="play" />
                  {formatTime(s.start_ms)}
                </button>
              </div>
              <div className="seg-body">
                <div className="seg-meta">
                  <span className={`speaker sp-${(s.speaker_id ?? 0) % 6}`}>Speaker {s.speaker_id ?? 'unknown'}</span>
                  <span className="muted small">
                    Segment {s.segment_id} · {formatTime(s.start_ms)} – {formatTime(s.end_ms)}
                  </span>
                </div>
                <p>{s.text}</p>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
