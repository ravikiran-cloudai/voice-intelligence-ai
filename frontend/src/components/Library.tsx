'use client';

import {useState} from 'react';
import {formatDate, formatTime, plural} from '@/lib/format';
import {displayName, type StoredRecording} from '@/lib/types';
import {Icon} from './Icon';

interface LibraryProps {
  records: StoredRecording[];
  loaded: boolean;
  selectedId: string;
  indexed: ReadonlySet<string>;
  locked: boolean;
  onSelect: (id: string) => void;
  /** Open the rename box for a recording. */
  onRename: (id: string) => void;
  onRefresh: () => void;
  onNewRecording: () => void;
}

function SkeletonRows() {
  return (
    <>
      {Array.from({length: 4}, (_, i) => (
        <li key={i} className="skel-row" aria-hidden="true">
          <span className="skel skel-box" />
          <span className="skel-lines">
            <span className="skel skel-line w70" />
            <span className="skel skel-line w45" />
          </span>
        </li>
      ))}
    </>
  );
}

export function Library({records, loaded, selectedId, indexed, locked, onSelect, onRename, onRefresh, onNewRecording}: LibraryProps) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q
    ? records.filter(r => displayName(r).toLowerCase().includes(q) || r.original_filename.toLowerCase().includes(q) || r.recording_id.toLowerCase().includes(q))
    : records;

  const countText = !loaded
    ? 'Loading recordings…'
    : q
      ? `Showing ${shown.length} of ${plural(records.length, 'recording')}`
      : plural(records.length, 'recording');

  return (
    <section className="card library" id="library" aria-labelledby="library-title">
      <div className="card-head">
        <div>
          <h2 id="library-title">Recording library</h2>
          <p className="muted">{countText}</p>
        </div>
        <button className="icon-btn" type="button" aria-label="Refresh recordings" title="Refresh recordings" disabled={locked} onClick={onRefresh}>
          <Icon name="refresh" />
        </button>
      </div>

      <div className="search">
        <Icon name="search" />
        <label htmlFor="search" className="sr-only">
          Search recordings
        </label>
        <input id="search" type="search" placeholder="Search recordings" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} />
      </div>

      <ul className="rec-list" aria-label="Recordings">
        {!loaded ? (
          <SkeletonRows />
        ) : (
          shown.map(r => {
            const on = r.recording_id === selectedId;
            const meta = [r.metadata?.duration_seconds ? formatTime(r.metadata.duration_seconds * 1000) : null, formatDate(r.created_at)]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={r.recording_id} className="rec-row">
                <button
                  type="button"
                  className={`rec-item${on ? ' is-active' : ''}`}
                  aria-pressed={on}
                  disabled={locked}
                  onClick={() => onSelect(r.recording_id)}
                >
                  <span className="rec-icon">
                    <Icon name="wave" />
                  </span>
                  <span className="rec-main">
                    <span className="rec-name" title={`${displayName(r)} (${r.original_filename})`}>
                      {displayName(r)}
                    </span>
                    <span className="rec-meta">{meta}</span>
                  </span>
                  {indexed.has(r.recording_id) && <span className="pill pill-primary">Indexed</span>}
                </button>
                <button
                  type="button"
                  className="icon-btn rec-edit"
                  aria-label={`Rename ${displayName(r)}`}
                  title="Rename"
                  disabled={locked}
                  onClick={() => onRename(r.recording_id)}
                >
                  <Icon name="edit" />
                </button>
              </li>
            );
          })
        )}
      </ul>

      {loaded && shown.length === 0 && (
        <div className="empty-mini">
          {q ? (
            <>
              <Icon name="search" />
              <p>No recordings match “{query.trim()}”.</p>
            </>
          ) : (
            <>
              <Icon name="folder" />
              <p>No recordings yet.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onNewRecording}>
                <Icon name="plus" />
                New recording
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
