'use client';

import {useCallback, useEffect, useRef, useState, type KeyboardEvent} from 'react';
import {api, optional} from '@/lib/api';
import {errorMessage, formatBytes, formatDate, formatTime, plural, scrollBehavior} from '@/lib/format';
import {reportMarkdown} from '@/lib/markdown';
import {MAX_SECONDS, startCapture, type CaptureSession} from '@/lib/recorder';
import {AUDIO_EXTENSIONS, displayName, type MeetingReport, type StoredRecording, type Transcript} from '@/lib/types';
import {Assistant, type RunAction} from './Assistant';
import {CaptureDialog} from './CaptureDialog';
import {Icon, type IconName} from './Icon';
import {Library} from './Library';
import {Pipeline, STEPS, type StepKey, type StepState} from './Pipeline';
import {Player, type PlayerHandle} from './Player';
import {ReportView} from './ReportView';
import {Sidebar, type HealthState} from './Sidebar';
import {useToasts} from './Toasts';
import {Topbar} from './Topbar';
import {TranscriptView, type SegmentFocus} from './TranscriptView';

type Tab = 'analysis' | 'transcript';

const INDEX_KEY = 'vi-indexed';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const DEFAULT_SUBTITLE = 'Record, analyze, listen and ask questions about your meetings.';
const STEP_MESSAGES: Record<StepKey, string> = {
  transcribe: 'Transcribing with Azure Speech…',
  analyze: 'Generating meeting intelligence…',
  index: 'Indexing transcript in Pinecone…',
};

function readIndexed(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    return new Set(JSON.parse(sessionStorage.getItem(INDEX_KEY) || '[]') as string[]);
  } catch {
    return new Set();
  }
}

function validateAudio(file: File) {
  const dot = file.name.lastIndexOf('.');
  const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!(AUDIO_EXTENSIONS as readonly string[]).includes(extension))
    throw new Error(`Unsupported file type. Use one of: ${AUDIO_EXTENSIONS.join(', ')}`);
  if (file.size === 0) throw new Error('The selected file is empty.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('The file is larger than 25 MiB. Try a compressed format such as MP3 or M4A.');
}

export function Dashboard() {
  const {notify} = useToasts();

  // ---- Data ----
  const [records, setRecords] = useState<StoredRecording[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [report, setReport] = useState<MeetingReport | null>(null);
  const [wsLoading, setWsLoading] = useState(false);
  const [indexed, setIndexed] = useState<Set<string>>(readIndexed);
  const [health, setHealth] = useState<{state: HealthState; text: string}>({state: 'pending', text: 'Connecting to backend…'});

  // ---- UI ----
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  const [runningStep, setRunningStep] = useState<StepKey | null>(null);
  const [tab, setTab] = useState<Tab>('analysis');
  const [currentSegmentId, setCurrentSegmentId] = useState<number | null>(null);
  const [focus, setFocus] = useState<SegmentFocus | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  // ---- Capture ----
  const [recordingSeconds, setRecordingSeconds] = useState<number | null>(null);
  const [captureInfo, setCaptureInfo] = useState('Microphone is off.');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');            // meeting name for the next upload
  const [renaming, setRenaming] = useState<string | null>(null);   // draft name while renaming

  const busyRef = useRef(false);
  const selectedRef = useRef('');
  const captureRef = useRef<CaptureSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playerRef = useRef<PlayerHandle>(null);
  const workspaceRef = useRef<HTMLElement>(null);

  const recording = recordingSeconds !== null;
  const locked = busy || recording;
  const selected = records.find(r => r.recording_id === selectedId) ?? null;
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);

  // ---- Running actions: one at a time, with progress and error notifications ----
  const run = useCallback<RunAction>(
    async (message, action) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setActivity(message);
      try {
        await action();
      } catch (error) {
        notify(errorMessage(error), 'error');
      } finally {
        busyRef.current = false;
        setBusy(false);
        setActivity(null);
        setRunningStep(null);
      }
    },
    [notify],
  );

  const markIndexed = (id: string) =>
    setIndexed(prev => {
      const next = new Set(prev).add(id);
      try {
        sessionStorage.setItem(INDEX_KEY, JSON.stringify([...next]));
      } catch {
        // The badge only lasts for this tab anyway.
      }
      return next;
    });

  // ---- Loading a recording ----
  const loadRecording = useCallback(async (id: string) => {
    selectedRef.current = id;
    setSelectedId(id);
    setRenaming(null);
    setTranscript(null);
    setReport(null);
    setCurrentSegmentId(null);
    if (!id) return;
    setWsLoading(true);
    try {
      const [t, r] = await Promise.all([optional(api.transcript(id)), optional(api.report(id))]);
      if (selectedRef.current !== id) return;
      setTranscript(t);
      setReport(r);
    } finally {
      if (selectedRef.current === id) setWsLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    const list = await api.list();
    setRecords(list);
    setLibraryLoaded(true);
    const keep = list.some(r => r.recording_id === selectedRef.current) ? selectedRef.current : '';
    await loadRecording(keep);
  }, [loadRecording]);

  // Connect on first load.
  useEffect(() => {
    void run('Connecting to backend…', async () => {
      try {
        await api.health();
        setHealth({state: 'ok', text: 'Backend connected'});
      } catch (error) {
        setHealth({state: 'error', text: 'Backend unreachable'});
        setLibraryLoaded(true);
        throw error;
      }
      await refresh();
    });
  }, [run, refresh]);

  const selectRecording = (id: string) => {
    if (id === selectedId) {
      workspaceRef.current?.scrollIntoView({block: 'start', behavior: scrollBehavior()});
      return;
    }
    void run('Loading saved results…', async () => {
      await loadRecording(id);
      if (window.matchMedia('(max-width: 1680px)').matches)
        workspaceRef.current?.scrollIntoView({block: 'start', behavior: scrollBehavior()});
    });
  };

  // Pencil in the library: select the recording if needed, then open its rename box
  const renameFromLibrary = (id: string) => {
    const record = records.find(r => r.recording_id === id);
    if (!record) return;
    if (id === selectedId) {
      setRenaming(displayName(record));
      workspaceRef.current?.scrollIntoView({block: 'start', behavior: scrollBehavior()});
      return;
    }
    void run('Loading saved results…', async () => {
      await loadRecording(id);
      setRenaming(displayName(record));
      workspaceRef.current?.scrollIntoView({block: 'start', behavior: scrollBehavior()});
    });
  };

  // ---- Pipeline ----
  const stepDone: Record<StepKey, boolean> = {
    transcribe: !!transcript,
    analyze: !!report,
    index: !!selectedId && indexed.has(selectedId),
  };
  const stepState = Object.fromEntries(
    STEPS.map(s => [s.key, runningStep === s.key ? 'running' : stepDone[s.key] ? 'done' : 'todo']),
  ) as Record<StepKey, StepState>;
  const doneText: Record<StepKey, string> = {
    transcribe: transcript ? plural(transcript.segments.length, 'segment') : '',
    analyze: 'Report ready',
    index: 'Indexed this session',
  };
  const allDone = !!selected && STEPS.every(s => stepDone[s.key]);

  /** Run one step against recording `id`. Returns false if the user switched recordings meanwhile. */
  const runStepAction = async (key: StepKey, id: string): Promise<boolean> => {
    if (key === 'transcribe') {
      const t = await api.transcribe(id);
      if (selectedRef.current !== id) return false;
      setTranscript(t);
      return true;
    }
    if (key === 'analyze') {
      const r = await api.analyze(id);
      if (selectedRef.current !== id) return false;
      setReport(r);
      return true;
    }
    const result = await api.index(id);
    markIndexed(id);
    notify(`Index accepted ${result.chunks_accepted} chunks. Search visibility may lag a little.`, 'success');
    return true;
  };

  const runStep = (key: StepKey) => {
    const id = selectedId;
    void run(STEP_MESSAGES[key], async () => {
      setRunningStep(key);
      if (!(await runStepAction(key, id))) return;
      if (key === 'transcribe') {
        setTab('transcript');
        notify('Transcript ready. Next: analyze the meeting.', 'success');
      } else if (key === 'analyze') {
        setTab('analysis');
        notify('Meeting analysis ready.', 'success');
      }
    });
  };

  // Run every step that is not done yet, in order, stopping at the first error.
  const processAll = () => {
    const id = selectedId;
    const todo = STEPS.filter(s => !stepDone[s.key]).map(s => s.key);
    void run('Processing recording…', async () => {
      for (const [i, key] of todo.entries()) {
        setRunningStep(key);
        setActivity(`Step ${i + 1} of ${todo.length} · ${STEP_MESSAGES[key]}`);
        if (!(await runStepAction(key, id))) return;
      }
      setTab('analysis');
      notify('All steps complete. Ask the AI assistant anything about this meeting.', 'success');
    });
  };

  // ---- Transcript and playback ----
  const handleTime = useCallback(
    (ms: number) => {
      const seg = transcript?.segments.find(s => ms >= s.start_ms && ms < s.end_ms);
      const id = seg?.segment_id ?? null;
      setCurrentSegmentId(prev => (prev === id ? prev : id));
    },
    [transcript],
  );

  const openSegment = (id: number) => {
    if (!transcript?.segments.some(s => s.segment_id === id)) {
      notify(`Segment ${id} is not in the saved transcript.`, 'warning');
      return;
    }
    setTab('transcript');
    setFocus({id, nonce: Date.now()});
    workspaceRef.current?.scrollIntoView({block: 'nearest', behavior: scrollBehavior()});
  };

  const seek = (ms: number) => playerRef.current?.seekTo(ms);

  // ---- Export ----
  const copyMarkdown = async () => {
    if (!selected || !report) return;
    try {
      await navigator.clipboard.writeText(reportMarkdown(selected, report));
      notify('Report copied as Markdown.', 'success');
    } catch {
      notify('Copy failed. Use Download .md instead.', 'error');
    }
  };

  const downloadMarkdown = () => {
    if (!selected || !report) return;
    const url = URL.createObjectURL(new Blob([reportMarkdown(selected, report)], {type: 'text/markdown'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${displayName(selected).replace(/[^\w\- ]+/g, '').trim() || 'meeting'}-report.md`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Report downloaded.', 'success');
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(selectedId);
      notify('Recording ID copied.', 'success');
    } catch {
      notify(`Copy failed. Recording ID: ${selectedId}`, 'error');
    }
  };

  // ---- Recording ----
  const stopCapture = async () => {
    const active = captureRef.current;
    if (!active || busyRef.current) return;
    await run('Encoding WAV…', async () => {
      if (timerRef.current) clearInterval(timerRef.current);
      captureRef.current = null;
      setRecordingSeconds(null);
      try {
        const wav = await active.stop();
        setFile(wav);
        setTitle(`Meeting: ${new Date().toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})}`);
        setCaptureInfo('WAV ready. Name it, then click Upload recording.');
        setCaptureOpen(true);
        notify('Recording captured locally. Ready to upload.', 'success');
      } catch (error) {
        setCaptureInfo('Recording stopped.');
        throw error;
      }
    });
  };
  const stopRef = useRef(stopCapture);
  useEffect(() => {
    stopRef.current = stopCapture;
  });

  const startRecording = () =>
    void run('Requesting microphone permission…', async () => {
      captureRef.current = await startCapture(() => void stopRef.current());
      const startedAt = performance.now();
      setRecordingSeconds(0);
      setCaptureInfo('Recording… click Stop when finished.');
      timerRef.current = setInterval(() => {
        const seconds = Math.min(MAX_SECONDS, Math.floor((performance.now() - startedAt) / 1000));
        setRecordingSeconds(seconds);
        if (seconds === MAX_SECONDS) void stopRef.current();
      }, 250);
      notify('Recording started. Click Stop when finished.', 'info');
    });

  // Stop the timer and microphone if the page goes away mid-recording.
  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      void captureRef.current?.stop().catch(() => undefined);
    },
    [],
  );

  // ---- Rename ----
  const saveRename = async () => {
    if (!selected || renaming === null || !renaming.trim()) return;
    const id = selected.recording_id;
    const name = renaming;
    await run('Renaming…', async () => {
      const r = await api.rename(id, name);
      setRecords(prev => prev.map(x => (x.recording_id === r.recording_id ? r : x)));
      setRenaming(null);
      notify('Recording renamed.', 'success');
    });
  };

  // ---- Upload ----
  const pickFiles = (files: FileList | null) => {
    if (!files?.length) return;
    if (files.length > 1) notify('Drop one audio file at a time.', 'warning');
    try {
      validateAudio(files[0]);
      setFile(files[0]);
      setTitle(files[0].name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      setFile(null);
      notify(errorMessage(error), 'error');
    }
  };

  const upload = () => {
    if (!file) return;
    void run('Uploading and converting audio…', async () => {
      const r = await api.upload(file, title);
      setFile(null);
      setTitle('');
      setRecords(prev => [r, ...prev.filter(x => x.recording_id !== r.recording_id)]);
      setCaptureOpen(false);
      setCaptureInfo('Microphone is off.');
      await loadRecording(r.recording_id);
      notify('Upload saved. Next: click Process all to transcribe, analyze and index it.', 'success');
    });
  };

  // Drop an audio file anywhere on the page: show an overlay, then open the dialog with it.
  const lockedRef = useRef(locked);
  const captureOpenRef = useRef(captureOpen);
  const pickRef = useRef(pickFiles);
  useEffect(() => {
    lockedRef.current = locked;
    captureOpenRef.current = captureOpen;
    pickRef.current = pickFiles;
  });
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e) || captureOpenRef.current || lockedRef.current) return;
      depth++;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const onOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (lockedRef.current || !e.dataTransfer?.files.length) return;
      setCaptureOpen(true);
      pickRef.current(e.dataTransfer.files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const openCapture = () => {
    setNavOpen(false);
    setCaptureOpen(true);
  };

  // ---- Tabs (arrow keys move between them) ----
  const TABS: {key: Tab; label: string; icon: 'chart' | 'text'}[] = [
    {key: 'analysis', label: 'Meeting analysis', icon: 'chart'},
    {key: 'transcript', label: 'Transcript', icon: 'text'},
  ];
  const onTabKey = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (i + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    setTab(TABS[next].key);
    tabsRef.current[next]?.focus();
  };

  const md = selected?.metadata;
  const chips: [IconName, string | null][] = selected
    ? [
        ['clock', md?.duration_seconds ? formatTime(md.duration_seconds * 1000) : null],
        ['wave', md?.sample_rate ? `${md.sample_rate / 1000} kHz · ${md.bit_depth}-bit · ${md.channels === 1 ? 'Mono' : `${md.channels} ch`}` : null],
        ['db', md?.file_size_bytes ? formatBytes(md.file_size_bytes) : null],
        ['folder', formatDate(selected.created_at) || null],
      ]
    : [];

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="app">
        <Sidebar
          open={navOpen}
          recordingCount={records.length}
          health={health}
          onClose={() => setNavOpen(false)}
          onNewRecording={openCapture}
        />

        <div className="main-col">
          <Topbar
            subtitle={selected ? displayName(selected) : DEFAULT_SUBTITLE}
            activity={activity}
            recordingSeconds={recordingSeconds}
            navOpen={navOpen}
            onOpenNav={() => setNavOpen(true)}
            onNewRecording={openCapture}
          />
          <p className="sr-only" role="status" aria-live="polite">
            {activity ?? ''}
          </p>

          <main id="main" className="content">
            <div className="main-stack">
              <Library
                records={records}
                loaded={libraryLoaded}
                selectedId={selectedId}
                indexed={indexed}
                locked={locked}
                onSelect={selectRecording}
                onRename={renameFromLibrary}
                onRefresh={() =>
                  void run('Loading recordings…', async () => {
                    await refresh();
                    notify('Recording list refreshed.', 'success');
                  })
                }
                onNewRecording={openCapture}
              />

              <section className="card workspace" id="workspace" aria-labelledby="ws-title" ref={workspaceRef}>
                {!selected ? (
                  <div className="empty-state">
                    <span className="empty-icon">
                      <Icon name="wave" />
                    </span>
                    <h2>No recording selected</h2>
                    <p className="muted">Choose a recording from the library, or record or upload a new one to get started.</p>
                    <button type="button" className="btn btn-primary" onClick={openCapture}>
                      <Icon name="plus" />
                      New recording
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="ws-head">
                      <div className="ws-title">
                        {renaming === null ? (
                          <div className="title-row">
                            <h2 id="ws-title" title={selected.original_filename}>{displayName(selected)}</h2>
                            <button type="button" className="icon-btn" aria-label="Rename recording" disabled={locked} onClick={() => setRenaming(displayName(selected))}>
                              <Icon name="edit" />
                            </button>
                          </div>
                        ) : (
                          <form
                            className="title-row"
                            onSubmit={e => {
                              e.preventDefault();
                              void saveRename();
                            }}
                          >
                            <input
                              className="title-input"
                              aria-label="Recording name"
                              value={renaming}
                              maxLength={100}
                              autoFocus
                              onChange={e => setRenaming(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Escape') setRenaming(null);
                              }}
                            />
                            <button type="submit" className="icon-btn" aria-label="Save name" disabled={locked || !renaming.trim()}>
                              <Icon name="check" />
                            </button>
                            <button type="button" className="icon-btn" aria-label="Cancel rename" onClick={() => setRenaming(null)}>
                              <Icon name="x" />
                            </button>
                          </form>
                        )}
                        <div className="chips">
                          {chips
                            .filter((c): c is [IconName, string] => !!c[1])
                            .map(([icon, text]) => (
                              <span key={icon} className="chip">
                                <Icon name={icon} />
                                {text}
                              </span>
                            ))}
                        </div>
                      </div>
                      <div className="ws-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={copyId}>
                          <Icon name="copy" />
                          Copy ID
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          title="Runs every step that is not done yet: transcribe, analyze, then index"
                          disabled={locked || wsLoading || allDone}
                          onClick={processAll}
                        >
                          <Icon name="zap" />
                          {allDone ? 'All steps complete' : 'Process all'}
                        </button>
                      </div>
                    </div>

                    <Pipeline state={stepState} doneText={doneText} loading={wsLoading} disabled={locked || wsLoading} onRun={runStep} />

                    <Player key={selectedId} ref={playerRef} src={api.audioUrl(selectedId)} onTime={handleTime} />

                    <div className="tabs" role="tablist" aria-label="Recording views">
                      {TABS.map((t, i) => (
                        <button
                          key={t.key}
                          ref={el => {
                            tabsRef.current[i] = el;
                          }}
                          role="tab"
                          type="button"
                          id={`tab-${t.key}`}
                          aria-controls={`panel-${t.key}`}
                          aria-selected={tab === t.key}
                          tabIndex={tab === t.key ? 0 : -1}
                          onClick={() => setTab(t.key)}
                          onKeyDown={e => onTabKey(e, i)}
                        >
                          <Icon name={t.icon} />
                          {t.label}
                          {t.key === 'transcript' && transcript && <span className="tab-count">{transcript.segments.length}</span>}
                        </button>
                      ))}
                    </div>

                    <div role="tabpanel" id="panel-analysis" aria-labelledby="tab-analysis" tabIndex={0} hidden={tab !== 'analysis'}>
                      <ReportView
                        report={report}
                        loading={wsLoading}
                        onOpenSegment={openSegment}
                        onCopyMarkdown={copyMarkdown}
                        onDownloadMarkdown={downloadMarkdown}
                      />
                    </div>
                    <div role="tabpanel" id="panel-transcript" aria-labelledby="tab-transcript" tabIndex={0} hidden={tab !== 'transcript'}>
                      <TranscriptView
                        transcript={transcript}
                        loading={wsLoading}
                        currentSegmentId={currentSegmentId}
                        focus={focus}
                        onSeek={seek}
                      />
                    </div>
                  </div>
                )}
              </section>
            </div>

            <Assistant
              key={selectedId}
              recordingId={selectedId}
              locked={locked}
              run={run}
              notify={notify}
              onSeek={seek}
              onOpenSegment={openSegment}
            />
          </main>
        </div>
      </div>

      <CaptureDialog
        open={captureOpen}
        recordingSeconds={recordingSeconds}
        captureInfo={captureInfo}
        file={file}
        title={title}
        onTitleChange={setTitle}
        locked={locked}
        busy={busy}
        onClose={() => setCaptureOpen(false)}
        onStart={startRecording}
        onStop={() => void stopCapture()}
        onPickFiles={pickFiles}
        onClearFile={() => {
          setFile(null);
          setTitle('');
        }}
        onUpload={upload}
      />

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-overlay-inner">
            <Icon name="upload" />
            <strong>Drop the audio file to upload</strong>
          </div>
        </div>
      )}
    </>
  );
}
