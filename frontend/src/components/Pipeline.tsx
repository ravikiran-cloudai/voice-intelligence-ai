'use client';

import {Icon} from './Icon';

export type StepKey = 'transcribe' | 'analyze' | 'index';
export type StepState = 'todo' | 'running' | 'done';

export interface StepInfo {
  key: StepKey;
  title: string;
  description: string;
  tech: string;
  label: string;
  againLabel: string;
  todoText: string;
  runningText: string;
}

/** What each processing step does, shown on its card so users know what the button will do. */
export const STEPS: readonly StepInfo[] = [
  {
    key: 'transcribe',
    title: 'Transcribe',
    description: 'Converts the speech into text, split into time-stamped segments by speaker.',
    tech: 'Azure Speech-to-Text',
    label: 'Transcribe',
    againLabel: 'Run again',
    todoText: 'Not started',
    runningText: 'Transcribing…',
  },
  {
    key: 'analyze',
    title: 'Analyze',
    description: 'Extracts the summary, decisions, action items, risks and open questions.',
    tech: 'Gemini + LangChain + Pydantic',
    label: 'Analyze',
    againLabel: 'Run again',
    todoText: 'Not started',
    runningText: 'Analyzing…',
  },
  {
    key: 'index',
    title: 'Index for AI chat',
    description: 'Turns transcript chunks into searchable vectors so the AI assistant can answer questions.',
    tech: 'Embeddings + Pinecone',
    label: 'Index',
    againLabel: 'Re-index',
    todoText: 'Not indexed yet · needed for AI chat',
    runningText: 'Indexing…',
  },
];

interface PipelineProps {
  state: Record<StepKey, StepState>;
  doneText: Record<StepKey, string>;
  loading: boolean;
  disabled: boolean;
  onRun: (step: StepKey) => void;
}

export function Pipeline({state, doneText, loading, disabled, onRun}: PipelineProps) {
  return (
    <ol className="pipeline" aria-label="Processing steps">
      <li className="step" data-state="done">
        <span className="step-icon">
          <Icon name="check" className="i-done" />
        </span>
        <div className="step-text">
          <strong>Uploaded</strong>
          <span>Saved to storage</span>
        </div>
        <p className="step-desc">Converts the audio to 16 kHz mono WAV and saves it for playback and processing.</p>
        <span className="step-tech">Local storage + MongoDB Atlas</span>
      </li>

      {STEPS.map((step, i) => {
        const s = state[step.key];
        const status = loading ? 'Checking…' : s === 'running' ? step.runningText : s === 'done' ? doneText[step.key] : step.todoText;
        return (
          <li key={step.key} className="step" data-state={s}>
            <span className="step-icon">
              <Icon name="check" className="i-done" />
              <span className="step-num">{i + 2}</span>
              <span className="spinner" aria-hidden="true" />
            </span>
            <div className="step-text">
              <strong>{step.title}</strong>
              <span>{status}</span>
            </div>
            <p className="step-desc">{step.description}</p>
            <span className="step-tech">{step.tech}</span>
            <button type="button" className={`btn btn-sm${s === 'done' ? '' : ' btn-primary'}`} disabled={disabled} onClick={() => onRun(step.key)}>
              {s === 'done' ? step.againLabel : step.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
