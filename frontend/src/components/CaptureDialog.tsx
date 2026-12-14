'use client';

import {useEffect, useRef, useState} from 'react';
import {formatBytes, formatTime} from '@/lib/format';
import {MAX_SECONDS} from '@/lib/recorder';
import {AUDIO_ACCEPT} from '@/lib/types';
import {Icon} from './Icon';
import {useToasts} from './Toasts';

interface CaptureDialogProps {
  open: boolean;
  /** Seconds recorded so far, or null when the microphone is off. */
  recordingSeconds: number | null;
  captureInfo: string;
  file: File | null;
  /** Meeting name sent with the upload. */
  title: string;
  onTitleChange: (title: string) => void;
  locked: boolean;
  busy: boolean;
  onClose: () => void;
  onStart: () => void;
  onStop: () => void;
  onPickFiles: (files: FileList | null) => void;
  onClearFile: () => void;
  onUpload: () => void;
}

export function CaptureDialog(props: CaptureDialogProps) {
  const {open, recordingSeconds, captureInfo, file, title, onTitleChange, locked, busy, onClose, onStart, onStop, onPickFiles, onClearFile, onUpload} = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [over, setOver] = useState(false);
  const {setHost} = useToasts();
  const recording = recordingSeconds !== null;

  // Open/close the native modal dialog, and move notifications into it while open
  // (a modal dialog sits in the top layer, above everything else on the page).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setHost(dialog);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, setHost]);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="capture-title"
      onClose={() => {
        setHost(null);
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose(); // click on the backdrop
      }}
    >
      <div className="dialog-head">
        <div>
          <h2 id="capture-title">New recording</h2>
          <p className="muted small">Record from your microphone or upload an audio file.</p>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>

      <div className="dialog-body">
        <article className={`panel record-card${recording ? ' is-recording' : ''}`}>
          <div className="card-head">
            <div>
              <h3>Record a meeting</h3>
              <p className="muted">Mono PCM WAV · 16 kHz · 16-bit · up to 5 minutes</p>
            </div>
            {recording && (
              <span className="rec-badge">
                <span className="rec-dot" aria-hidden="true" />
                REC
              </span>
            )}
          </div>
          <div className="recorder">
            <button type="button" className="mic-btn" aria-label={recording ? 'Recording in progress' : 'Start recording'} disabled={locked} onClick={onStart}>
              <Icon name="mic" />
            </button>
            <div className="recorder-meta">
              <div className="timer">
                <span>{formatTime((recordingSeconds ?? 0) * 1000)}</span>
                <small>/ {formatTime(MAX_SECONDS * 1000)}</small>
              </div>
              <div className="meter" aria-hidden="true">
                <span style={{width: `${((recordingSeconds ?? 0) / MAX_SECONDS) * 100}%`}} />
              </div>
              <p className="muted small" role="status">
                {captureInfo}
              </p>
            </div>
            <button type="button" className="btn btn-danger" disabled={busy || !recording} onClick={onStop}>
              <Icon name="stop" />
              Stop
            </button>
          </div>
        </article>

        <article className="panel">
          <div className="card-head">
            <div>
              <h3>Upload a recording</h3>
              <p className="muted">MP3, M4A, WAV, AAC, OGG, FLAC, WebM and more, up to 25 MiB. Converted to 16 kHz mono WAV automatically. You can also drop a file anywhere on the page.</p>
            </div>
          </div>
          <label
            className={`dropzone${over ? ' is-over' : ''}${locked ? ' is-disabled' : ''}`}
            htmlFor="file"
            onDragEnter={e => {
              e.preventDefault();
              if (!locked) setOver(true);
            }}
            onDragOver={e => {
              e.preventDefault();
              if (!locked) setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={e => {
              e.preventDefault();
              e.stopPropagation();
              setOver(false);
              if (!locked) onPickFiles(e.dataTransfer.files);
            }}
          >
            <span className="dropzone-icon">
              <Icon name="upload" />
            </span>
            <span className="dropzone-text">
              <strong>Drag &amp; drop an audio file</strong>
              <span>
                or <span className="link-like">browse your computer</span>
              </span>
            </span>
            <input
              id="file"
              type="file"
              accept={AUDIO_ACCEPT}
              className="sr-only"
              disabled={locked}
              onChange={e => {
                onPickFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {file && (
            <div className="file-row">
              <span className="file-icon">
                <Icon name="wave" />
              </span>
              <div className="file-text">
                <strong>{file.name}</strong>
                <span className="muted small">{formatBytes(file.size)}</span>
              </div>
              <button type="button" className="icon-btn" aria-label="Remove selected file" disabled={locked} onClick={onClearFile}>
                <Icon name="x" />
              </button>
            </div>
          )}

          {file && (
            <label className="name-field">
              <span>Meeting name</span>
              <input
                type="text"
                value={title}
                maxLength={100}
                placeholder="e.g. Board meeting: water rights"
                disabled={locked}
                onChange={e => onTitleChange(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !locked) onUpload();
                }}
              />
            </label>
          )}

          <button type="button" className="btn btn-primary btn-block" disabled={locked || !file} onClick={onUpload}>
            <Icon name="upload" />
            Upload recording
          </button>
        </article>
      </div>
    </dialog>
  );
}
