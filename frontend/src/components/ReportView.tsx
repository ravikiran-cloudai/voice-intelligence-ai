'use client';

import type {ReactNode} from 'react';
import {formatDate, plural} from '@/lib/format';
import type {ActionItem, EvidenceClaim, MeetingReport} from '@/lib/types';
import {Icon, type IconName} from './Icon';

interface ReportViewProps {
  report: MeetingReport | null;
  loading: boolean;
  onOpenSegment: (segmentId: number) => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
}

export function EmptyPanel({icon, title, text}: {icon: IconName; title: string; text: string}) {
  return (
    <div className="empty-panel">
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      <p className="muted">{text}</p>
    </div>
  );
}

export function SkeletonBlock({lines}: {lines: string[]}) {
  return (
    <div className="skel-block" aria-hidden="true">
      {lines.map((w, i) => (
        <span key={i} className={`skel skel-line ${w}`} />
      ))}
    </div>
  );
}

function Evidence({ids, onOpen}: {ids: number[]; onOpen: (id: number) => void}) {
  return (
    <span className="evidence-chips">
      {ids.map(n => (
        <button key={n} type="button" className="chip-btn" title={`Open segment ${n} in the transcript`} onClick={() => onOpen(n)}>
          <Icon name="text" />
          Seg {n}
        </button>
      ))}
    </span>
  );
}

function Section({title, icon, count, variant = '', children}: {title: string; icon: IconName; count: number; variant?: string; children: ReactNode}) {
  return (
    <section className={`report-section ${variant}`.trim()}>
      <header className="report-head">
        <h3>
          <Icon name={icon} />
          {title}
        </h3>
        <span className="count">{count}</span>
      </header>
      {children}
    </section>
  );
}

function Claims({items, icon, onOpen}: {items: EvidenceClaim[]; icon: IconName; onOpen: (id: number) => void}) {
  if (!items.length) return <p className="muted none">None identified</p>;
  return (
    <ul className="claims">
      {items.map((x, i) => (
        <li key={i}>
          <Icon name={icon} className="claim-icon" />
          <span className="claim-text">{x.text}</span>
          <Evidence ids={x.evidence_segment_ids} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

function ActionsTable({items, onOpen}: {items: ActionItem[]; onOpen: (id: number) => void}) {
  if (!items.length) return <p className="muted none">None identified</p>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {['Task', 'Owner', 'Deadline', 'Evidence'].map(h => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((x, i) => (
            <tr key={i}>
              <td className="task">{x.task}</td>
              <td>
                {x.owner ? (
                  <span className="owner">
                    <span className="avatar" aria-hidden="true">
                      {x.owner.trim().charAt(0).toUpperCase()}
                    </span>
                    {x.owner}
                  </span>
                ) : (
                  <span className="pill pill-warning">Unassigned</span>
                )}
              </td>
              <td>
                {x.deadline ? (
                  <span className="due">
                    <Icon name="clock" />
                    {x.deadline}
                  </span>
                ) : (
                  <span className="muted">Not stated</span>
                )}
              </td>
              <td>
                <Evidence ids={x.evidence_segment_ids} onOpen={onOpen} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportView({report, loading, onOpenSegment, onCopyMarkdown, onDownloadMarkdown}: ReportViewProps) {
  if (loading) {
    return (
      <div id="report">
        <div className="metrics" aria-hidden="true">
          {Array.from({length: 6}, (_, i) => (
            <div key={i} className="metric">
              <span className="skel skel-box" />
              <span className="skel-lines">
                <span className="skel skel-line w40" />
                <span className="skel skel-line w70" />
              </span>
            </div>
          ))}
        </div>
        <SkeletonBlock lines={['w20', 'w95', 'w90', 'w60']} />
        <SkeletonBlock lines={['w20', 'w80', 'w70']} />
      </div>
    );
  }

  if (!report) {
    return (
      <div id="report">
        <EmptyPanel
          icon="chart"
          title="No analysis yet"
          text="Transcribe the recording, then run Analyze (or Process all) to get a summary, decisions, action items, risks and open questions."
        />
      </div>
    );
  }

  const a = report.analysis;
  const m = report.metrics;
  const tiles: [string, number, IconName][] = [
    ['Decisions', m.decisions, 'flag'],
    ['Action items', m.action_items, 'list-check'],
    ['Risks', m.risks, 'triangle'],
    ['Open questions', m.open_questions, 'help'],
    ['Segments', m.segments, 'text'],
    ['Speakers', m.known_speakers, 'user'],
  ];

  const flags: {text: string; tone: 'warning' | 'success'}[] = [];
  if (m.unassigned_actions) flags.push({text: `${plural(m.unassigned_actions, 'action')} without owner`, tone: 'warning'});
  if (m.actions_without_deadline) flags.push({text: `${plural(m.actions_without_deadline, 'action')} without deadline`, tone: 'warning'});
  if (!flags.length && m.action_items) flags.push({text: 'Every action has an owner and a deadline', tone: 'success'});

  return (
    <>
      <div className="panel-toolbar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCopyMarkdown}>
          <Icon name="copy" />
          Copy as Markdown
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDownloadMarkdown}>
          <Icon name="download" />
          Download .md
        </button>
      </div>
      <div id="report">
        <div className="metrics">
          {tiles.map(([label, value, icon]) => (
            <div key={label} className="metric">
              <span className="metric-icon">
                <Icon name={icon} />
              </span>
              <div>
                <div className="metric-value">{value}</div>
                <div className="metric-label">{label}</div>
              </div>
            </div>
          ))}
        </div>

        {flags.length > 0 && (
          <div className="flags">
            {flags.map(f => (
              <span key={f.text} className={`pill pill-${f.tone}`}>
                {f.text}
              </span>
            ))}
          </div>
        )}

        <section className="summary-card">
          <div className="summary-label">
            <Icon name="sparkles" />
            Summary
          </div>
          <p>{a.summary?.text ?? 'No summary'}</p>
          {a.summary && <Evidence ids={a.summary.evidence_segment_ids} onOpen={onOpenSegment} />}
        </section>

        <Section title="Decisions" icon="flag" count={a.decisions.length}>
          <Claims items={a.decisions} icon="check" onOpen={onOpenSegment} />
        </Section>

        <Section title="Action items" icon="list-check" count={a.action_items.length}>
          <ActionsTable items={a.action_items} onOpen={onOpenSegment} />
        </Section>

        <div className="report-pair">
          <Section title="Risks" icon="triangle" count={a.risks.length} variant="is-risk">
            <Claims items={a.risks} icon="triangle" onOpen={onOpenSegment} />
          </Section>
          <Section title="Open questions" icon="help" count={a.open_questions.length}>
            <Claims items={a.open_questions} icon="help" onOpen={onOpenSegment} />
          </Section>
        </div>

        <p className="report-foot muted small">
          Generated {formatDate(report.created_at)} · {report.model} · prompt {report.prompt_version}
        </p>
      </div>
    </>
  );
}
