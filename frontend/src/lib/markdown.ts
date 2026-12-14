import {formatDate} from './format';
import {displayName, type EvidenceClaim, type MeetingReport, type StoredRecording} from './types';

const cell = (s: string | null | undefined) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

const segments = (ids?: number[]) =>
  ids?.length ? ` _(segment${ids.length === 1 ? '' : 's'} ${ids.join(', ')})_` : '';

const list = (items: EvidenceClaim[]) =>
  items.length ? items.map(x => `- ${x.text}${segments(x.evidence_segment_ids)}`) : ['- None identified'];

/** The meeting report as a Markdown document (for copy / download). */
export function reportMarkdown(recording: StoredRecording, report: MeetingReport): string {
  const a = report.analysis;
  const actions = a.action_items.length
    ? [
        '| Task | Owner | Deadline | Segments |',
        '|---|---|---|---|',
        ...a.action_items.map(
          x =>
            `| ${cell(x.task)} | ${cell(x.owner ?? 'Unassigned')} | ${cell(x.deadline ?? 'Not stated')} | ${x.evidence_segment_ids.join(', ')} |`,
        ),
      ]
    : ['- None identified'];

  return [
    `# Meeting report: ${displayName(recording)}`,
    '',
    `_Generated ${formatDate(report.created_at)} · ${report.model} · prompt ${report.prompt_version}_`,
    '',
    '## Summary',
    '',
    `${a.summary?.text ?? 'No summary'}${segments(a.summary?.evidence_segment_ids)}`,
    '',
    '## Decisions',
    '',
    ...list(a.decisions),
    '',
    '## Action items',
    '',
    ...actions,
    '',
    '## Risks',
    '',
    ...list(a.risks),
    '',
    '## Open questions',
    '',
    ...list(a.open_questions),
    '',
  ].join('\n');
}
