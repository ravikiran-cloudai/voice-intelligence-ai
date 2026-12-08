'use client';

import {useEffect, useRef, useState} from 'react';
import {api} from '@/lib/api';
import {errorMessage, formatTime} from '@/lib/format';
import {QUESTION_MAX_LENGTH, TOP_K_OPTIONS, type QACitation, type QAResponse} from '@/lib/types';
import {Icon} from './Icon';
import type {Notify} from './Toasts';

export type RunAction = (message: string, action: () => Promise<void>) => Promise<void>;

type Message =
  | {id: number; kind: 'user'; text: string}
  | {id: number; kind: 'thinking'}
  | {id: number; kind: 'answer'; result: QAResponse}
  | {id: number; kind: 'error'; text: string};

/** A message before it gets an id. Distributes over the union so each variant keeps its own fields. */
type NewMessage = Message extends infer M ? (M extends unknown ? Omit<M, 'id'> : never) : never;

const SUGGESTIONS = [
  {label: 'Summarize meeting', question: 'What was discussed in this meeting?'},
  {label: 'Action items', question: 'What action items were discussed?'},
  {label: 'Decisions', question: 'What decisions were made?'},
  {label: 'Technologies', question: 'What technologies were discussed?'},
];

interface AssistantProps {
  /** The selected recording. The parent remounts this component (key) when it changes, which clears the chat. */
  recordingId: string;
  locked: boolean;
  run: RunAction;
  notify: Notify;
  onSeek: (ms: number) => void;
  onOpenSegment: (segmentId: number) => void;
}

function AiAvatar() {
  return (
    <span className="ai-avatar sm" aria-hidden="true">
      <Icon name="sparkles" />
    </span>
  );
}

function CopyButton({text, notify}: {text: string; notify: Notify}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn copy-btn"
      aria-label="Copy answer"
      title="Copy answer"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
          notify('Answer copied.', 'success');
        } catch {
          notify('Copy failed. Select the text to copy it manually.', 'error');
        }
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  );
}

function Citations({items, onSeek, onOpenSegment}: {items: QACitation[]; onSeek: (ms: number) => void; onOpenSegment: (id: number) => void}) {
  return (
    <details className="evidence">
      <summary>
        <Icon name="text" />
        {items.length} evidence source{items.length === 1 ? '' : 's'}
        <Icon name="chevron" className="chev" />
      </summary>
      {items.map((c, i) => (
        <div key={i} className="cite">
          <div className="cite-head">
            <button type="button" className="ts" title="Play from this moment" onClick={() => onSeek(c.start_ms)}>
              <Icon name="play" />
              {formatTime(c.start_ms)} – {formatTime(c.end_ms)}
            </button>
            <span className="muted small">
              Segment {c.segment_id} · Speaker {c.speaker_id ?? 'unknown'}
            </span>
            <button type="button" className="link-btn" onClick={() => onOpenSegment(c.segment_id)}>
              View in transcript
            </button>
          </div>
          <p>{c.text}</p>
        </div>
      ))}
    </details>
  );
}

export function Assistant({recordingId, locked, run, notify, onSeek, onOpenSegment}: AssistantProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [topK, setTopK] = useState<number>(3);
  const logRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nextId = useRef(0);
  const off = locked || !recordingId;

  // Keep the newest message in view.
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages]);

  // Grow the textarea with its content, up to a limit.
  useEffect(() => {
    const t = textRef.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 168)}px`;
  }, [question]);

  const add = (m: NewMessage) => {
    const id = ++nextId.current;
    setMessages(xs => [...xs, {...m, id} as Message]);
    return id;
  };
  const removeMessage = (id: number) => setMessages(xs => xs.filter(x => x.id !== id));

  const ask = (text: string) => {
    const q = text.trim();
    if (!recordingId || !q || q.length > QUESTION_MAX_LENGTH) return;
    void run('Retrieving evidence and generating answer…', async () => {
      add({kind: 'user', text: q});
      setQuestion('');
      const pending = add({kind: 'thinking'});
      try {
        const result = await api.ask(recordingId, q, topK);
        if (result.recording_id !== recordingId) throw new Error('Recording response mismatch');
        removeMessage(pending);
        add({kind: 'answer', result});
        if (result.status === 'answered') notify('Answer ready.', 'success');
        else notify('No sufficient evidence returned. Check indexing and question.', 'warning');
      } catch (error) {
        removeMessage(pending);
        add({kind: 'error', text: errorMessage(error, 'AI request failed')});
        throw error;
      }
    });
  };

  return (
    <section className="card assistant" id="assistant" aria-labelledby="chat-title">
      <div className="card-head chat-head">
        <div className="chat-title">
          <span className="ai-avatar" aria-hidden="true">
            <Icon name="sparkles" />
          </span>
          <div>
            <h2 id="chat-title">AI assistant</h2>
            <p className="muted small">Answers come from the indexed transcript, with evidence.</p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onClick={() => {
            setMessages([]);
            setQuestion('');
            textRef.current?.focus();
          }}
        >
          Clear chat
        </button>
      </div>

      <div className="chat-body">
        {messages.length === 0 && (
          <div className="chat-empty">
            <span className="empty-icon">
              <Icon name="sparkles" />
            </span>
            <h3>Ask anything about this meeting</h3>
            <p className="muted small">
              Index the recording first. Each question is answered on its own, and the chat clears when you switch recordings or reload.
            </p>
          </div>
        )}
        <div className="chat-log" role="log" aria-live="polite" aria-label="Conversation" ref={logRef}>
          {messages.map(m => {
            if (m.kind === 'user')
              return (
                <div key={m.id} className="msg msg-user">
                  <div className="bubble">
                    <span className="sr-only">You: </span>
                    {m.text}
                  </div>
                </div>
              );
            if (m.kind === 'thinking')
              return (
                <div key={m.id} className="msg msg-ai">
                  <AiAvatar />
                  <div className="bubble typing" aria-label="AI assistant is thinking">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              );
            if (m.kind === 'error')
              return (
                <div key={m.id} className="msg msg-ai">
                  <AiAvatar />
                  <div className="bubble bubble-error">
                    <div className="badge badge-danger">
                      <Icon name="alert" />
                      Request failed
                    </div>
                    <p>{m.text}</p>
                  </div>
                </div>
              );
            const r = m.result;
            return (
              <div key={m.id} className="msg msg-ai">
                <AiAvatar />
                <span className="sr-only">AI assistant: </span>
                <div className="bubble">
                  <div className="bubble-head">
                    {r.status === 'answered' ? (
                      <div className="badge badge-success">
                        <Icon name="check-circle" />
                        Answered from transcript
                      </div>
                    ) : (
                      <div className="badge badge-warning">
                        <Icon name="triangle" />
                        Insufficient evidence
                      </div>
                    )}
                    <CopyButton text={r.answer} notify={notify} />
                  </div>
                  <p className="answer">{r.answer}</p>
                  {r.citations.length > 0 && <Citations items={r.citations} onSeek={onSeek} onOpenSegment={onOpenSegment} />}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="suggestions" aria-label="Suggested questions">
        {SUGGESTIONS.map(s => (
          <button key={s.label} type="button" className="suggestion" disabled={off} onClick={() => ask(s.question)}>
            {s.label}
          </button>
        ))}
      </div>

      <form
        ref={formRef}
        className="composer"
        onSubmit={e => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label htmlFor="question" className="sr-only">
          Question about the selected recording
        </label>
        <textarea
          id="question"
          ref={textRef}
          maxLength={QUESTION_MAX_LENGTH}
          rows={1}
          required
          placeholder="Ask about your recording…"
          disabled={off}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
        />
        <div className="composer-bar">
          <label className="composer-k" htmlFor="top-k">
            Evidence chunks
            <select id="top-k" disabled={off} value={topK} onChange={e => setTopK(Number(e.target.value))}>
              {TOP_K_OPTIONS.map(k => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <span className="char-count">
            {question.length} / {QUESTION_MAX_LENGTH}
          </span>
          <button className="send-btn" type="submit" aria-label="Ask AI" disabled={off}>
            <Icon name="send" />
          </button>
        </div>
      </form>
    </section>
  );
}
