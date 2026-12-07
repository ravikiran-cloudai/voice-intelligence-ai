import {api, ApiError} from './api.js?v=6';
import {startCapture, MAX_SECONDS} from './recorder.js?v=6';
import {$, el, icon, toast, initTheme, formatTime, formatBytes, formatDate, reducedMotion} from './ui.js?v=6';
import {createPlayer} from './player.js?v=6';
import {createChat} from './chat.js?v=6';

// ---------- State ----------
let records = [], selectedId = '', selectedFile = null;
let capture = null, timer = null, busy = false, runningStep = null;
let transcript = null, report = null, libraryQuery = '';
let libraryLoaded = false, wsLoading = false;

const INDEX_KEY = 'vi-indexed';
const indexed = new Set(readIndexed());
function readIndexed() {
  try { return JSON.parse(sessionStorage.getItem(INDEX_KEY) || '[]'); } catch { return []; }
}
function markIndexed(id) {
  indexed.add(id);
  try { sessionStorage.setItem(INDEX_KEY, JSON.stringify([...indexed])); } catch {}
}

const rid = () => selectedId;
const current = () => records.find(r => r.recording_id === selectedId);
const locked = () => busy || !!capture;
const scrollOpts = block => ({block, behavior: reducedMotion() ? 'auto' : 'smooth'});

// ---------- Status, notifications, progress ----------
function announce(message) { $('status').textContent = message; }

// status(message, type): type is 'success' | 'info' | 'warning' | 'error', or true for error.
function status(message, type = 'success') {
  const kind = type === true ? 'error' : type === false ? 'success' : type;
  announce(message);
  toast(message, kind);
}

function setActivity(message) {
  $('activity').hidden = !message;
  $('progress').hidden = !message;
  $('activity-text').textContent = message || '';
}

function setHealth(state, text) {
  $('health').dataset.state = state;
  $('health-text').textContent = text;
}

async function run(message, action) {
  if (busy) return;
  busy = true; sync(); setActivity(message); announce(message);
  try { await action(); }
  catch (e) { status(e.message || 'Request failed', 'error'); }
  finally { busy = false; runningStep = null; setActivity(null); renderPipeline(); sync(); }
}

// ---------- Modules ----------
const player = createPlayer(api);
const chat = createChat({rid, run, status, api, player, openSegment});

function sync() {
  const lock = locked();
  $('start').disabled = lock;
  $('stop').disabled = busy || !capture;
  $('file').disabled = lock;
  $('file-clear').disabled = lock;
  $('dropzone').classList.toggle('is-disabled', lock);
  $('upload').disabled = lock || !selectedFile;
  $('refresh').disabled = lock;
  for (const b of document.querySelectorAll('.rec-item')) b.disabled = lock;
  for (const id of ['transcribe', 'analyze', 'index']) $(id).disabled = lock || !rid() || wsLoading;
  $('copy-id').disabled = !rid();
  const allDone = !!rid() && STEP_KEYS.every(k => STEPS[k].done());
  $('process-all').disabled = lock || !rid() || wsLoading || allDone;
  $('process-all-label').textContent = allDone ? 'All steps complete' : 'Process all';
  chat.sync(lock);
}

// ---------- New recording dialog ----------
const dialog = $('capture-dialog');
function openCapture() {
  setNav(false);
  if (dialog.open) return;
  dialog.showModal();
  // A modal dialog sits above everything, so move notifications inside it while open.
  dialog.append($('toasts'));
}
function closeCapture() { if (dialog.open) dialog.close(); }
dialog.addEventListener('close', () => document.body.append($('toasts')));

document.addEventListener('click', e => {
  if (e.target.closest('[data-open-capture]')) openCapture();
});
$('capture-close').onclick = closeCapture;
// Click on the dimmed backdrop closes the dialog.
dialog.addEventListener('click', e => { if (e.target === dialog) closeCapture(); });

// ---------- Library ----------
function skeletonRows(n) {
  return Array.from({length: n}, () => el('li', {cls: 'skel-row', attrs: {'aria-hidden': 'true'}},
    el('span', {cls: 'skel skel-box'}),
    el('span', {cls: 'skel-lines'}, el('span', {cls: 'skel skel-line w70'}), el('span', {cls: 'skel skel-line w45'}))));
}

function renderLibrary() {
  const list = $('rec-list'), emptyBox = $('library-empty');
  if (!libraryLoaded) {
    list.replaceChildren(...skeletonRows(4));
    emptyBox.hidden = true;
    return;
  }
  const q = libraryQuery.trim().toLowerCase();
  const shown = q
    ? records.filter(r => r.original_filename.toLowerCase().includes(q) || r.recording_id.toLowerCase().includes(q))
    : records;

  $('nav-count').textContent = String(records.length);
  $('library-count').textContent = q
    ? `Showing ${shown.length} of ${records.length} recordings`
    : `${records.length} recording${records.length === 1 ? '' : 's'}`;

  list.replaceChildren(...shown.map(r => {
    const md = r.metadata ?? {};
    const on = r.recording_id === selectedId;
    const meta = [
      md.duration_seconds ? formatTime(md.duration_seconds * 1000) : null,
      formatDate(r.created_at)
    ].filter(Boolean).join(' · ');
    const button = el('button', {
      cls: `rec-item${on ? ' is-active' : ''}`,
      attrs: {type: 'button', 'aria-pressed': String(on)}
    },
      el('span', {cls: 'rec-icon'}, icon('wave')),
      el('span', {cls: 'rec-main'},
        el('span', {cls: 'rec-name', text: r.original_filename, attrs: {title: r.original_filename}}),
        el('span', {cls: 'rec-meta', text: meta})),
      indexed.has(r.recording_id) ? el('span', {cls: 'pill pill-primary', text: 'Indexed'}) : null);
    button.disabled = locked();
    button.onclick = () => {
      if (r.recording_id !== selectedId) selectRecording(r.recording_id);
      else $('workspace').scrollIntoView(scrollOpts('start'));
    };
    return el('li', {}, button);
  }));

  emptyBox.hidden = shown.length > 0;
  if (q) {
    emptyBox.replaceChildren(icon('search'), el('p', {text: `No recordings match “${libraryQuery.trim()}”.`}));
  } else {
    emptyBox.replaceChildren(icon('folder'),
      el('p', {text: 'No recordings yet.'}),
      el('button', {cls: 'btn btn-primary btn-sm', attrs: {type: 'button', 'data-open-capture': ''}},
        icon('plus'), 'New recording'));
  }
}

$('search').addEventListener('input', e => { libraryQuery = e.target.value; renderLibrary(); });

function selectRecording(id) {
  return run('Loading saved results…', async () => {
    selectedId = id;
    renderLibrary();
    await loadSelected();
    announce('Recording selected.');
    if (matchMedia('(max-width: 1680px)').matches) $('workspace').scrollIntoView(scrollOpts('start'));
  });
}

async function optional(promise) {
  try { return await promise; }
  catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
}

async function loadSelected() {
  transcript = null; report = null;
  const r = current();
  chat.select(r?.recording_id ?? '');
  player.load(r?.recording_id ?? '');
  wsLoading = !!r;
  renderWorkspace();
  if (!r) return;
  try {
    const [t, rep] = await Promise.all([
      optional(api.transcript(r.recording_id)),
      optional(api.report(r.recording_id))
    ]);
    if (r.recording_id !== selectedId) return;
    transcript = t; report = rep;
  } finally {
    wsLoading = false;
    renderWorkspace();
  }
}

async function refresh(preferred = selectedId) {
  records = await api.list();
  libraryLoaded = true;
  selectedId = records.some(r => r.recording_id === preferred) ? preferred : '';
  renderLibrary();
  await loadSelected();
}

// ---------- Workspace ----------
function renderWorkspace() {
  const r = current();
  $('ws-empty').hidden = !!r;
  $('ws-body').hidden = !r;
  $('topbar-sub').textContent = r ? r.original_filename : 'Record, analyze, listen and ask questions about your meetings.';
  if (r) {
    const md = r.metadata ?? {};
    $('ws-title').textContent = r.original_filename;
    const chips = [
      ['clock', md.duration_seconds ? formatTime(md.duration_seconds * 1000) : null],
      ['wave', md.sample_rate ? `${md.sample_rate / 1000} kHz · ${md.bit_depth}-bit · ${md.channels === 1 ? 'Mono' : `${md.channels} ch`}` : null],
      ['db', md.file_size_bytes ? formatBytes(md.file_size_bytes) : null],
      ['folder', formatDate(r.created_at) || null]
    ].filter(([, text]) => text);
    $('ws-meta').replaceChildren(...chips.map(([name, text]) => el('span', {cls: 'chip'}, icon(name), text)));
  }
  renderPipeline();
  renderTranscript();
  renderReport();
  sync();
}

const STEPS = {
  transcribe: {
    done: () => !!transcript, label: 'Transcribe', again: 'Run again',
    doneText: () => `${transcript.segments.length} segment${transcript.segments.length === 1 ? '' : 's'}`,
    todo: 'Speech to text', running: 'Transcribing…'
  },
  analyze: {
    done: () => !!report, label: 'Analyze', again: 'Run again',
    doneText: () => 'Report ready', todo: 'Summary, decisions, actions', running: 'Analyzing…'
  },
  index: {
    done: () => indexed.has(selectedId), label: 'Index', again: 'Re-index',
    doneText: () => 'Indexed this session', todo: 'Required before asking', running: 'Indexing…'
  }
};
const STEP_KEYS = Object.keys(STEPS);

function renderPipeline() {
  for (const [key, step] of Object.entries(STEPS)) {
    const li = document.querySelector(`[data-step="${key}"]`);
    const done = !!selectedId && step.done();
    const state = runningStep === key ? 'running' : done ? 'done' : 'todo';
    li.dataset.state = state;
    $(`st-${key}`).textContent = wsLoading ? 'Checking…'
      : state === 'running' ? step.running : done ? step.doneText() : step.todo;
    $(key).textContent = done ? step.again : step.label;
    $(key).classList.toggle('btn-primary', !done);
  }
}

// One step of the pipeline. Returns false if the user switched recordings meanwhile.
const STEP_ACTIONS = {
  async transcribe(id) {
    const t = await api.transcribe(id);
    if (id !== selectedId) return false;
    transcript = t;
    renderWorkspace();
    return true;
  },
  async analyze(id) {
    const rep = await api.analyze(id);
    if (id !== selectedId) return false;
    report = rep;
    renderWorkspace();
    return true;
  },
  async index(id) {
    const result = await api.index(id);
    markIndexed(id);
    renderLibrary();
    renderPipeline();
    return result;
  }
};

$('transcribe').onclick = () => {
  runningStep = 'transcribe';
  void run('Transcribing with Azure Speech…', async () => {
    renderPipeline();
    if (await STEP_ACTIONS.transcribe(rid())) {
      setTab('transcript');
      status('Transcript ready. Next: analyze the meeting.', 'success');
    }
  });
};

$('analyze').onclick = () => {
  runningStep = 'analyze';
  void run('Generating meeting intelligence…', async () => {
    renderPipeline();
    if (await STEP_ACTIONS.analyze(rid())) {
      setTab('analysis');
      status('Meeting analysis ready.', 'success');
    }
  });
};

$('index').onclick = () => {
  runningStep = 'index';
  void run('Indexing transcript in Pinecone…', async () => {
    renderPipeline();
    const result = await STEP_ACTIONS.index(rid());
    status(`Index accepted ${result.chunks_accepted} chunks. Search visibility may lag a little.`, 'success');
  });
};

// Run every step that is not done yet, in order, stopping at the first error.
const STEP_MESSAGES = {
  transcribe: 'Transcribing with Azure Speech…',
  analyze: 'Generating meeting intelligence…',
  index: 'Indexing transcript in Pinecone…'
};
$('process-all').onclick = () => void run('Processing recording…', async () => {
  const id = rid();
  const todo = STEP_KEYS.filter(k => !STEPS[k].done());
  for (const [i, key] of todo.entries()) {
    runningStep = key;
    renderPipeline();
    setActivity(`Step ${i + 1} of ${todo.length} · ${STEP_MESSAGES[key]}`);
    const ok = await STEP_ACTIONS[key](id);
    if (ok === false) return;
  }
  runningStep = null;
  setTab('analysis');
  status('All steps complete. Ask the AI assistant anything about this meeting.', 'success');
});

// ---------- Tabs ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];
function setTab(name) {
  for (const t of tabs) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
}
tabs.forEach((t, i) => {
  t.onclick = () => setTab(t.dataset.tab);
  t.onkeydown = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    setTab(next.dataset.tab);
    next.focus();
  };
});

// ---------- Skeletons and empty panels ----------
function skeletonBlock(lines) {
  return el('div', {cls: 'skel-block', attrs: {'aria-hidden': 'true'}},
    ...lines.map(w => el('span', {cls: `skel skel-line ${w}`})));
}

function emptyPanel(iconName, title, text) {
  return el('div', {cls: 'empty-panel'},
    el('span', {cls: 'empty-icon'}, icon(iconName)),
    el('h3', {text: title}),
    el('p', {cls: 'muted', text}));
}

// ---------- Transcript ----------
let currentSegment = null;

function renderTranscript() {
  const box = $('transcript'), count = $('seg-count');
  currentSegment = null;
  $('transcript-search').value = '';
  $('transcript-tools').hidden = !transcript;
  if (wsLoading) {
    count.hidden = true;
    box.replaceChildren(skeletonBlock(['w30', 'w90', 'w80', 'w30', 'w95', 'w60']));
    return;
  }
  if (!transcript) {
    count.hidden = true;
    box.replaceChildren(emptyPanel('text', 'No transcript yet',
      'Run Transcribe (or Process all) to turn the recording into time-stamped segments.'));
    return;
  }
  count.hidden = false;
  count.textContent = String(transcript.segments.length);
  box.replaceChildren(...transcript.segments.map(s => {
    const stamp = el('button', {cls: 'ts', attrs: {type: 'button', title: 'Play from here'}},
      icon('play'), formatTime(s.start_ms));
    stamp.onclick = () => player.seekTo(s.start_ms);
    const speaker = s.speaker_id ?? null;
    return el('article', {
      cls: 'segment', attrs: {id: `seg-${s.segment_id}`, tabindex: '-1', 'data-text': s.text.toLowerCase()}
    },
      el('div', {cls: 'seg-side'}, stamp),
      el('div', {cls: 'seg-body'},
        el('div', {cls: 'seg-meta'},
          el('span', {cls: `speaker sp-${(speaker ?? 0) % 6}`, text: `Speaker ${speaker ?? 'unknown'}`}),
          el('span', {cls: 'muted small', text: `Segment ${s.segment_id} · ${formatTime(s.start_ms)} – ${formatTime(s.end_ms)}`})),
        el('p', {text: s.text})));
  }));
}

$('transcript-search').addEventListener('input', e => {
  const q = e.target.value.trim().toLowerCase();
  for (const seg of $('transcript').querySelectorAll('.segment')) {
    seg.hidden = !!q && !seg.dataset.text.includes(q);
  }
});

// Scroll inside the transcript box only, so the page itself does not jump.
function scrollTranscriptTo(node) {
  const box = $('transcript');
  const top = node.offsetTop - box.clientHeight / 3;
  box.scrollTo({top: Math.max(0, top), behavior: reducedMotion() ? 'auto' : 'smooth'});
}

// Highlight the segment that is playing right now.
player.onTime(ms => {
  if (!transcript) return;
  const seg = transcript.segments.find(s => ms >= s.start_ms && ms < s.end_ms);
  const node = seg ? document.getElementById(`seg-${seg.segment_id}`) : null;
  if (node === currentSegment) return;
  currentSegment?.classList.remove('is-current');
  currentSegment = node;
  if (!node) return;
  node.classList.add('is-current');
  if ($('follow').checked && !$('panel-transcript').hidden && !node.hidden) scrollTranscriptTo(node);
});

function openSegment(n) {
  setTab('transcript');
  $('transcript-search').value = '';
  for (const seg of $('transcript').querySelectorAll('.segment')) seg.hidden = false;
  const seg = document.getElementById(`seg-${n}`);
  if (!seg) { status(`Segment ${n} is not in the saved transcript.`, 'warning'); return; }
  seg.classList.remove('flash');
  void seg.offsetWidth;
  seg.classList.add('flash');
  $('workspace').scrollIntoView(scrollOpts('nearest'));
  scrollTranscriptTo(seg);
  seg.focus({preventScroll: true});
}

// ---------- Report ----------
function evidence(ids = []) {
  return el('span', {cls: 'evidence-chips'}, ...ids.map(n => {
    const b = el('button', {cls: 'chip-btn', attrs: {type: 'button', title: `Open segment ${n} in the transcript`}},
      icon('text'), `Seg ${n}`);
    b.onclick = () => openSegment(n);
    return b;
  }));
}

function section(title, iconName, count, body, variant = '') {
  return el('section', {cls: `report-section ${variant}`.trim()},
    el('header', {cls: 'report-head'},
      el('h3', {}, icon(iconName), title),
      el('span', {cls: 'count', text: String(count)})),
    body);
}

function claims(items, emptyText, iconName) {
  if (!items.length) return el('p', {cls: 'muted none', text: emptyText});
  return el('ul', {cls: 'claims'}, ...items.map(x =>
    el('li', {}, icon(iconName, 'claim-icon'), el('span', {cls: 'claim-text', text: x.text}), evidence(x.evidence_segment_ids))));
}

function actionsTable(items) {
  if (!items.length) return el('p', {cls: 'muted none', text: 'None identified'});
  const rows = items.map(x => el('tr', {},
    el('td', {cls: 'task', text: x.task}),
    el('td', {}, x.owner
      ? el('span', {cls: 'owner'}, el('span', {cls: 'avatar', text: x.owner.trim().charAt(0).toUpperCase(), attrs: {'aria-hidden': 'true'}}), x.owner)
      : el('span', {cls: 'pill pill-warning', text: 'Unassigned'})),
    el('td', {}, x.deadline
      ? el('span', {cls: 'due'}, icon('clock'), x.deadline)
      : el('span', {cls: 'muted', text: 'Not stated'})),
    el('td', {}, evidence(x.evidence_segment_ids))));
  return el('div', {cls: 'table-wrap'},
    el('table', {cls: 'table'},
      el('thead', {}, el('tr', {}, ...['Task', 'Owner', 'Deadline', 'Evidence'].map(h => el('th', {text: h, attrs: {scope: 'col'}})))),
      el('tbody', {}, ...rows)));
}

function renderReport() {
  const box = $('report');
  $('report-toolbar').hidden = !report || wsLoading;
  if (wsLoading) {
    box.replaceChildren(
      el('div', {cls: 'metrics', attrs: {'aria-hidden': 'true'}},
        ...Array.from({length: 6}, () => el('div', {cls: 'metric'}, el('span', {cls: 'skel skel-box'}),
          el('span', {cls: 'skel-lines'}, el('span', {cls: 'skel skel-line w40'}), el('span', {cls: 'skel skel-line w70'}))))),
      skeletonBlock(['w20', 'w95', 'w90', 'w60']),
      skeletonBlock(['w20', 'w80', 'w70']));
    return;
  }
  if (!report) {
    box.replaceChildren(emptyPanel('chart', 'No analysis yet',
      'Transcribe the recording, then run Analyze (or Process all) to get a summary, decisions, action items, risks and open questions.'));
    return;
  }
  const a = report.analysis, m = report.metrics;

  const tiles = [
    ['Decisions', m.decisions, 'flag'],
    ['Action items', m.action_items, 'list-check'],
    ['Risks', m.risks, 'triangle'],
    ['Open questions', m.open_questions, 'help'],
    ['Segments', m.segments, 'text'],
    ['Speakers', m.known_speakers, 'user']
  ].map(([label, value, name]) => el('div', {cls: 'metric'},
    el('span', {cls: 'metric-icon'}, icon(name)),
    el('div', {}, el('div', {cls: 'metric-value', text: String(value)}), el('div', {cls: 'metric-label', text: label}))));

  const flags = [];
  if (m.unassigned_actions) flags.push(el('span', {cls: 'pill pill-warning', text: `${m.unassigned_actions} action${m.unassigned_actions === 1 ? '' : 's'} without owner`}));
  if (m.actions_without_deadline) flags.push(el('span', {cls: 'pill pill-warning', text: `${m.actions_without_deadline} action${m.actions_without_deadline === 1 ? '' : 's'} without deadline`}));
  if (!flags.length && m.action_items) flags.push(el('span', {cls: 'pill pill-success', text: 'Every action has an owner and a deadline'}));

  // replaceChildren() would print null as text, so only add the flags row when there is one.
  box.replaceChildren(...[
    el('div', {cls: 'metrics'}, ...tiles),
    flags.length ? el('div', {cls: 'flags'}, ...flags) : null,
    el('section', {cls: 'summary-card'},
      el('div', {cls: 'summary-label'}, icon('sparkles'), 'Summary'),
      el('p', {text: a.summary?.text ?? 'No summary'}),
      a.summary ? evidence(a.summary.evidence_segment_ids) : null),
    section('Decisions', 'flag', a.decisions.length, claims(a.decisions, 'None identified', 'check')),
    section('Action items', 'list-check', a.action_items.length, actionsTable(a.action_items)),
    el('div', {cls: 'report-pair'},
      section('Risks', 'triangle', a.risks.length, claims(a.risks, 'None identified', 'triangle'), 'is-risk'),
      section('Open questions', 'help', a.open_questions.length, claims(a.open_questions, 'None identified', 'help'))),
    el('p', {cls: 'report-foot muted small',
      text: `Generated ${formatDate(report.created_at)} · ${report.model} · prompt ${report.prompt_version}`})
  ].filter(Boolean));
}

// ---------- Export ----------
function reportMarkdown() {
  const r = current(), a = report.analysis;
  const cell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const segs = ids => ids?.length ? ` _(segment${ids.length === 1 ? '' : 's'} ${ids.join(', ')})_` : '';
  const list = items => items.length ? items.map(x => `- ${x.text}${segs(x.evidence_segment_ids)}`) : ['- None identified'];
  const actions = a.action_items.length
    ? ['| Task | Owner | Deadline | Segments |', '|---|---|---|---|',
       ...a.action_items.map(x => `| ${cell(x.task)} | ${cell(x.owner ?? 'Unassigned')} | ${cell(x.deadline ?? 'Not stated')} | ${x.evidence_segment_ids.join(', ')} |`)]
    : ['- None identified'];
  return [
    `# Meeting report: ${r.original_filename}`, '',
    `_Generated ${formatDate(report.created_at)} · ${report.model} · prompt ${report.prompt_version}_`, '',
    '## Summary', '', `${a.summary?.text ?? 'No summary'}${segs(a.summary?.evidence_segment_ids)}`, '',
    '## Decisions', '', ...list(a.decisions), '',
    '## Action items', '', ...actions, '',
    '## Risks', '', ...list(a.risks), '',
    '## Open questions', '', ...list(a.open_questions), ''
  ].join('\n');
}

$('copy-md').onclick = async () => {
  try {
    await navigator.clipboard.writeText(reportMarkdown());
    status('Report copied as Markdown.', 'success');
  } catch {
    status('Copy failed. Use Download .md instead.', 'error');
  }
};

$('download-md').onclick = () => {
  const blob = new Blob([reportMarkdown()], {type: 'text/markdown'});
  const url = URL.createObjectURL(blob);
  const link = el('a', {attrs: {href: url, download: `${current().original_filename.replace(/\.wav$/i, '')}-report.md`}});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('Report downloaded.', 'success');
};

// ---------- Recording ----------
function setRecordingUI(on) {
  $('rec-badge').hidden = !on;
  $('topbar-rec').hidden = !on;
  $('record-card').classList.toggle('is-recording', on);
  $('start').setAttribute('aria-label', on ? 'Recording in progress' : 'Start recording');
  if (!on) {
    $('timer').textContent = '00:00';
    $('topbar-rec-time').textContent = '00:00';
    $('meter-fill').style.width = '0%';
  }
}
$('timer-limit').textContent = `/ ${formatTime(MAX_SECONDS * 1000)}`;

$('start').onclick = () => run('Requesting microphone permission…', async () => {
  capture = await startCapture(() => void stopCapture());
  const startedAt = performance.now();
  const tick = () => {
    const seconds = Math.min(MAX_SECONDS, Math.floor((performance.now() - startedAt) / 1000));
    $('timer').textContent = formatTime(seconds * 1000);
    $('topbar-rec-time').textContent = formatTime(seconds * 1000);
    $('meter-fill').style.width = `${(seconds / MAX_SECONDS) * 100}%`;
    $('capture-info').textContent = 'Recording… click Stop when finished.';
    if (seconds === MAX_SECONDS) void stopCapture();
  };
  setRecordingUI(true);
  timer = setInterval(tick, 250);
  tick();
  status('Recording started. Click Stop when finished.', 'info');
});

async function stopCapture() {
  if (!capture || busy) return;
  await run('Encoding WAV…', async () => {
    clearInterval(timer);
    const active = capture;
    capture = null;
    setRecordingUI(false);
    try {
      const file = await active.stop();
      $('file').value = '';
      setFile(file);
      $('capture-info').textContent = 'WAV ready. Click Upload recording.';
      openCapture();
      status('Recording captured locally. Ready to upload.', 'success');
    } catch (e) {
      $('capture-info').textContent = 'Recording stopped.';
      throw e;
    }
  });
}
$('stop').onclick = () => void stopCapture();

// ---------- Upload ----------
function setFile(file) {
  selectedFile = null;
  if (file) {
    if (!/\.wav$/i.test(file.name) || file.size < 44 || file.size > 25 * 1024 * 1024)
      throw new Error('Select a WAV file between 44 bytes and 25 MiB');
    selectedFile = file;
  }
  $('file-row').hidden = !file;
  $('file-name').textContent = file ? file.name : '';
  $('file-info').textContent = file ? formatBytes(file.size) : 'No file selected.';
  sync();
}

function pickFile(file) {
  try { setFile(file); announce('File selection updated.'); }
  catch (e) { $('file').value = ''; setFile(null); status(e.message, 'error'); }
}

$('file').onchange = () => pickFile($('file').files[0]);
$('file-clear').onclick = () => { $('file').value = ''; setFile(null); };

// Drop zone inside the dialog.
const drop = $('dropzone');
for (const type of ['dragenter', 'dragover']) {
  drop.addEventListener(type, e => {
    e.preventDefault();
    if (!locked()) drop.classList.add('is-over');
  });
}
for (const type of ['dragleave', 'dragend']) drop.addEventListener(type, () => drop.classList.remove('is-over'));

function takeDroppedFiles(files) {
  if (locked() || !files?.length) return;
  if (files.length > 1) status('Drop one WAV file at a time.', 'warning');
  $('file').value = '';
  openCapture();
  pickFile(files[0]);
}
drop.addEventListener('drop', e => {
  e.preventDefault();
  e.stopPropagation();
  drop.classList.remove('is-over');
  overlay(false);
  takeDroppedFiles(e.dataTransfer?.files);
});

// Drop a file anywhere on the page: show an overlay, then open the dialog with it.
let dragDepth = 0;
const overlay = on => { $('drop-overlay').hidden = !on; };
const hasFiles = e => [...(e.dataTransfer?.types ?? [])].includes('Files');
window.addEventListener('dragenter', e => {
  if (!hasFiles(e) || dialog.open || locked()) return;
  dragDepth++;
  overlay(true);
});
window.addEventListener('dragleave', e => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) overlay(false);
});
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault();
  dragDepth = 0;
  overlay(false);
  takeDroppedFiles(e.dataTransfer?.files);
});

$('upload').onclick = () => run('Uploading WAV…', async () => {
  const r = await api.upload(selectedFile);
  $('file').value = '';
  setFile(null);
  records = [r, ...records.filter(x => x.recording_id !== r.recording_id)];
  selectedId = r.recording_id;
  libraryQuery = ''; $('search').value = '';
  renderLibrary();
  closeCapture();
  await loadSelected();
  $('capture-info').textContent = 'Microphone is off.';
  status('Upload saved. Next: click Process all to transcribe, analyze and index it.', 'success');
});

$('refresh').onclick = () => run('Loading recordings…', async () => {
  await refresh();
  status('Recording list refreshed.', 'success');
});

$('copy-id').onclick = async () => {
  try {
    await navigator.clipboard.writeText(rid());
    status('Recording ID copied.', 'success');
  } catch {
    status(`Copy failed. Recording ID: ${rid()}`, 'error');
  }
};

// ---------- Navigation ----------
const sidebar = $('sidebar'), scrim = $('scrim'), navOpen = $('nav-open');
const navLinks = [...document.querySelectorAll('[data-nav]')];
function setNav(open) {
  sidebar.classList.toggle('open', open);
  scrim.hidden = !open;
  navOpen.setAttribute('aria-expanded', String(open));
  if (open) $('nav-close').focus();
}
navOpen.onclick = () => setNav(true);
$('nav-close').onclick = () => { setNav(false); navOpen.focus(); };
scrim.onclick = () => setNav(false);
sidebar.addEventListener('keydown', e => { if (e.key === 'Escape' && sidebar.classList.contains('open')) { setNav(false); navOpen.focus(); } });
for (const link of navLinks) link.addEventListener('click', () => setNav(false));

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const link of navLinks) link.classList.toggle('active', link.getAttribute('href') === `#${entry.target.id}`);
    }
  }, {rootMargin: '-35% 0px -60% 0px'});
  for (const link of navLinks) {
    const target = document.querySelector(link.getAttribute('href'));
    if (target) observer.observe(target);
  }
}

// ---------- Start ----------
initTheme();
setTab('analysis');
renderLibrary();
renderWorkspace();
void run('Connecting to backend…', async () => {
  try {
    await api.health();
    setHealth('ok', 'Backend connected');
  } catch (e) {
    setHealth('error', 'Backend unreachable');
    libraryLoaded = true;
    renderLibrary();
    throw e;
  }
  await refresh();
  announce('Backend connected. Select, record or upload a WAV.');
});
